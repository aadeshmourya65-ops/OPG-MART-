import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  DEFAULT_PROD_HOST,
  DEFAULT_STAGING_HOST,
  ShadowfaxClient,
  isHtmlResponse,
  joinShadowfaxUrl,
  mapShadowfaxError,
  normalizeShadowfaxStatus,
  redactShadowfaxSecrets,
  sanitizeTrackingUrl,
  validateShadowfaxBaseUrl,
  verifyShadowfaxWebhookSecret,
} from '../server/shadowfaxService';
import {
  SELF_DELIVERY_STAGES,
  buildSelfDeliveryAssignmentFields,
  buildSelfDeliveryTransition,
  canSwitchDeliveryMode,
  isActiveShadowfaxBooking,
  resolveCurrentSelfDeliveryStage,
} from '../src/utils/deliveryMode';
import type { Order } from '../src/types/opm';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function htmlResponse(html: string, status = 404): Response {
  return new Response(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ORD-BLY-TEST-1',
    customerUid: 'cust-1',
    retailerUid: 'ret-1',
    shopId: 'shop-1',
    shopName: 'Bareilly Mart',
    shopDistanceKm: 2.5,
    shopRating: 4.5,
    customerName: 'Priya',
    customerPhone: '9000000002',
    projectName: 'Home Order',
    deliveryAddress: 'Civil Lines, Bareilly 243001',
    customerLat: 28.367,
    customerLng: 79.4304,
    shopLat: 28.37,
    shopLng: 79.42,
    deliveryMode: 'standard',
    items: [
      {
        name: 'Atta 5kg',
        quantityLabel: '1 Bag',
        amount: 250,
        gstPercent: 0,
        gstAmount: 0,
        finalAmount: 250,
      },
    ],
    subtotal: 250,
    gstAmount: 0,
    deliveryCharge: 30,
    totalAmount: 280,
    paymentMethod: 'cod',
    paymentStatus: 'cod_due',
    status: 'Accepted by Retailer',
    createdAt: 'Just now',
    deliveryPartnerName: 'Bareilly Mart Dispatch',
    deliveryPartnerPhone: '9000000001',
    vehicleNumber: 'Assigned at Dispatch',
    liveTrackingActive: false,
    timeline: [
      { key: 'placed', label: 'Order Placed', timestamp: '10:00 AM', completed: true, active: false },
      { key: 'accepted', label: 'Accepted by Retailer', timestamp: '10:05 AM', completed: true, active: true },
      { key: 'ready', label: 'Material Ready', timestamp: 'Pending', completed: false, active: false },
      { key: 'out', label: 'Out for Delivery', timestamp: 'Pending', completed: false, active: false },
      { key: 'delivered', label: 'Delivered', timestamp: 'Pending', completed: false, active: false },
    ],
    ...overrides,
  };
}

test('Forward Logistics defaults use /api and validateShadowfaxBaseUrl normalizes bare official hosts', () => {
  assert.equal(DEFAULT_STAGING_HOST, 'https://dale.staging.shadowfax.in/api');
  assert.equal(DEFAULT_PROD_HOST, 'https://dale.shadowfax.in/api');

  assert.deepEqual(
    validateShadowfaxBaseUrl('https://dale.staging.shadowfax.in/', DEFAULT_STAGING_HOST),
    { ok: true, url: 'https://dale.staging.shadowfax.in/api' }
  );
  assert.deepEqual(
    validateShadowfaxBaseUrl('https://dale.staging.shadowfax.in/api/', DEFAULT_STAGING_HOST),
    { ok: true, url: 'https://dale.staging.shadowfax.in/api' }
  );
  assert.deepEqual(
    validateShadowfaxBaseUrl('https://dale.shadowfax.in', DEFAULT_PROD_HOST),
    { ok: true, url: 'https://dale.shadowfax.in/api' }
  );
  assert.deepEqual(
    validateShadowfaxBaseUrl('https://dale.shadowfax.in/api', DEFAULT_PROD_HOST),
    { ok: true, url: 'https://dale.shadowfax.in/api' }
  );

  // Disallow HTTP downgrade, localhost, metadata IP, attacker domains
  assert.equal(validateShadowfaxBaseUrl('http://dale.staging.shadowfax.in/api', DEFAULT_STAGING_HOST).ok, false);
  assert.equal(validateShadowfaxBaseUrl('https://localhost:3000/api', DEFAULT_STAGING_HOST).ok, false);
  assert.equal(validateShadowfaxBaseUrl('https://169.254.169.254/latest', DEFAULT_STAGING_HOST).ok, false);
  assert.equal(validateShadowfaxBaseUrl('https://evil.example.com/api', DEFAULT_STAGING_HOST).ok, false);
  assert.equal(validateShadowfaxBaseUrl('https://shadowfax.in.attacker.net/api', DEFAULT_STAGING_HOST).ok, false);
});

test('joinShadowfaxUrl prevents accidental /api/api duplication', () => {
  assert.equal(
    joinShadowfaxUrl('https://dale.staging.shadowfax.in/api', '/v1/clients/serviceability/'),
    'https://dale.staging.shadowfax.in/api/v1/clients/serviceability/'
  );
  assert.equal(
    joinShadowfaxUrl('https://dale.staging.shadowfax.in/api', '/api/v3/clients/orders/'),
    'https://dale.staging.shadowfax.in/api/v3/clients/orders/'
  );
  assert.equal(
    joinShadowfaxUrl('https://dale.shadowfax.in/api/', 'v3/clients/orders/'),
    'https://dale.shadowfax.in/api/v3/clients/orders/'
  );
});

test('HTML 404 and HTML 200 responses return concise diagnostics instead of raw HTML or fake success', async () => {
  assert.equal(isHtmlResponse('text/html; charset=utf-8', '<html></html>'), true);
  assert.equal(isHtmlResponse('text/plain', '<!DOCTYPE html><title>Not Found</title>'), true);
  assert.equal(isHtmlResponse('application/json', '{"ok":true}'), false);

  const err404 = mapShadowfaxError(
    404,
    '<!DOCTYPE html><html><head><title>404 Not Found</title></head><body><h1>Big page</h1></body></html>',
    [],
    { contentType: 'text/html', endpoint: 'GET /api/v1/clients/serviceability/' }
  );
  assert.equal(err404.code, 'ENDPOINT_NOT_FOUND');
  assert.equal(err404.upstreamStatus, 404);
  assert.equal(err404.message.includes('<html>'), false);
  assert.equal(err404.message.includes('GET /api/v1/clients/serviceability/'), true);

  const client = new ShadowfaxClient({
    SHADOWFAX_DEFAULT_ENV: 'staging',
    SHADOWFAX_STAGING_API_TOKEN: 'stage_tok_123456',
    SHADOWFAX_SERVICEABILITY_PATH: '/v1/clients/serviceability/',
    SHADOWFAX_CREATE_ORDER_PATH: '/v3/clients/orders/',
  });

  // 404 HTML on serviceability
  const svc = await client.checkServiceability(
    { pickupPincode: '243001', dropPincode: '243005' },
    async () => htmlResponse('<!DOCTYPE html><html><title>404 Not Found</title><body>Nope</body></html>', 404)
  );
  assert.equal(svc.ok, false);
  if (!svc.ok) {
    assert.equal(svc.code, 'ENDPOINT_NOT_FOUND');
    assert.equal(svc.message.includes('<body>'), false);
  }

  // 200 HTML should NEVER succeed
  const svc200Html = await client.checkServiceability(
    { pickupPincode: '243001', dropPincode: '243005' },
    async () => htmlResponse('<!DOCTYPE html><html><title>Login Required</title></html>', 200)
  );
  assert.equal(svc200Html.ok, false);

  // Invalid JSON on 200 should NEVER succeed
  const svcBadJson = await client.checkServiceability(
    { pickupPincode: '243001', dropPincode: '243005' },
    async () => new Response('not-json{{{', { status: 200, headers: { 'Content-Type': 'application/json' } })
  );
  assert.equal(svcBadJson.ok, false);
});

test('createBooking rejects missing/invalid AWB and blocks concurrent duplicate bookings', async () => {
  const client = new ShadowfaxClient({
    SHADOWFAX_DEFAULT_ENV: 'staging',
    SHADOWFAX_STAGING_API_TOKEN: 'stage_tok_123456',
    SHADOWFAX_CREATE_ORDER_PATH: '/v3/clients/orders/',
  });

  const basePayload = {
    orderId: 'ORD-AWB-CHECK',
    shopId: 'shop-1',
    shopName: 'Bareilly Mart',
    retailerUid: 'ret-1',
    customerUid: 'cust-1',
    pickupContactName: 'Amit',
    pickupPhone: '9000000001',
    pickupAddress: 'Civil Lines, Bareilly 243001',
    pickupPincode: '243001',
    pickupLat: 28.367,
    pickupLng: 79.4304,
    dropName: 'Priya',
    dropPhone: '9000000002',
    dropAddress: 'Rajendra Nagar, Bareilly 243005',
    dropPincode: '243005',
    dropLat: 28.374,
    dropLng: 79.42,
    orderAmount: 500,
    paymentMode: 'COD' as const,
    items: [{ name: 'Rice', quantity: 1, price: 500 }],
  };

  // No AWB -> MUST fail
  const noAwb = await client.createBooking(basePayload, async () =>
    jsonResponse({ success: true, message: 'ok' })
  );
  assert.equal(noAwb.ok, false);

  // Explicit failure even with AWB -> MUST fail
  const failedBody = await client.createBooking(basePayload, async () =>
    jsonResponse({ success: false, awb_number: 'SFX12345', message: 'Rejected by server' })
  );
  assert.equal(failedBody.ok, false);

  // Literal "null" AWB -> MUST fail
  const nullAwb = await client.createBooking(basePayload, async () =>
    jsonResponse({ awb_number: 'null' })
  );
  assert.equal(nullAwb.ok, false);

  // Concurrent duplicate submission -> second call gets DUPLICATE_BOOKING immediately
  let releaseFirst!: () => void;
  const slowFetch: typeof fetch = () =>
    new Promise((resolve) => {
      releaseFirst = () =>
        resolve(jsonResponse({ data: { awb_number: 'SFX778899', status: 'created' } }));
    });
  const firstPromise = client.createBooking(
    { ...basePayload, orderId: 'ORD-CONCURRENT-1' },
    slowFetch
  );
  const secondResult = await client.createBooking(
    { ...basePayload, orderId: 'ORD-CONCURRENT-1' },
    async () => jsonResponse({ data: { awb_number: 'SFX999999' } })
  );
  assert.equal(secondResult.ok, false);
  if (!secondResult.ok) {
    assert.equal(secondResult.code, 'DUPLICATE_BOOKING');
  }
  releaseFirst();
  const firstResult = await firstPromise;
  assert.equal(firstResult.ok, true);
});

test('Self Delivery mode switching, active-AWB guard, seller assignment, and 5-stage status updates work independently', () => {
  assert.deepEqual(
    SELF_DELIVERY_STAGES.map((s) => s.stage),
    ['accepted', 'preparing', 'ready', 'out_for_delivery', 'delivered']
  );

  // Unbooked order switching requires explicit confirmation
  const openOrder = makeOrder({ deliveryProvider: 'self' });
  assert.deepEqual(canSwitchDeliveryMode(openOrder, 'shadowfax'), {
    allowed: true,
    requiresConfirmation: true,
  });

  // Active booked Shadowfax order MUST NOT be switched to Self Delivery silently
  const bookedOrder = makeOrder({
    deliveryProvider: 'shadowfax',
    shadowfax: {
      environment: 'staging',
      awbNumber: 'SFX123456',
      bookingStatus: 'rider_assigned',
    },
  });
  assert.equal(isActiveShadowfaxBooking(bookedOrder), true);
  assert.equal(canSwitchDeliveryMode(bookedOrder, 'self').allowed, false);

  // Cancelled Shadowfax order CAN switch back to Self Delivery with confirmation
  const cancelledSfxOrder = makeOrder({
    deliveryProvider: 'shadowfax',
    shadowfax: {
      environment: 'staging',
      awbNumber: 'SFX123456',
      bookingStatus: 'cancelled',
    },
  });
  assert.equal(isActiveShadowfaxBooking(cancelledSfxOrder), false);
  assert.deepEqual(canSwitchDeliveryMode(cancelledSfxOrder, 'self'), {
    allowed: true,
    requiresConfirmation: true,
  });

  // Seller-managed assignment works with zero Shadowfax credentials
  const sellerAssigned = buildSelfDeliveryAssignmentFields(
    {
      assignedMode: 'seller_managed',
      shopOwnerName: 'Amit Store Owner',
      shopContact: '9876500001',
    },
    'accepted',
    '2026-12-30T10:00:00Z'
  );
  assert.equal(sellerAssigned.deliveryPartnerName, 'Amit Store Owner');
  assert.equal(sellerAssigned.selfDelivery.assignedMode, 'seller_managed');

  // Step through all 5 stages and ensure timeline stays length 5 (matches firestore.rules)
  let current = openOrder;
  for (const stage of SELF_DELIVERY_STAGES) {
    const tr = buildSelfDeliveryTransition(current, stage.stage, '10:15 AM', '2026-12-30T10:15:00Z');
    assert.equal(tr.nextTimeline.length, 5);
    assert.equal(tr.selfDelivery.stage, stage.stage);
    current = {
      ...current,
      status: tr.nextStatus,
      timeline: tr.nextTimeline,
      selfDelivery: tr.selfDelivery,
      liveTrackingActive: tr.liveTrackingActive,
    };
    assert.equal(resolveCurrentSelfDeliveryStage(current), stage.stage);
  }
  assert.equal(current.status, 'Delivered');
  assert.equal(current.liveTrackingActive, false);
});

test('ShadowfaxClient missing token, invalid URL, webhook verification, and full mocked lifecycle', async () => {
  const missingTokenClient = new ShadowfaxClient({
    SHADOWFAX_DEFAULT_ENV: 'staging',
  });
  const missingTokenRes = await missingTokenClient.checkServiceability({
    pickupPincode: '243001',
    dropPincode: '243005',
  });
  assert.equal(missingTokenRes.ok, false);
  if (!missingTokenRes.ok) {
    assert.equal(missingTokenRes.code, 'TOKEN_NOT_CONFIGURED');
  }

  const badUrlClient = new ShadowfaxClient({
    SHADOWFAX_DEFAULT_ENV: 'staging',
    SHADOWFAX_STAGING_BASE_URL: 'https://evil.example.com/api',
    SHADOWFAX_STAGING_API_TOKEN: 'tok_123456',
    SHADOWFAX_SERVICEABILITY_PATH: '/v1/clients/serviceability/',
  });
  const badUrlRes = await badUrlClient.checkServiceability({
    pickupPincode: '243001',
    dropPincode: '243005',
  });
  assert.equal(badUrlRes.ok, false);
  if (!badUrlRes.ok) {
    assert.equal(badUrlRes.code, 'INVALID_BASE_URL');
  }

  const secret = 'whsec_bareilly_pilot_secret';
  const rawBody = JSON.stringify({ awb_number: 'SFX1001', status: 'picked_up' });
  const goodSig = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  assert.equal(verifyShadowfaxWebhookSecret({ configuredSecret: secret, rawBody, headerSecret: secret }), true);
  assert.equal(
    verifyShadowfaxWebhookSecret({ configuredSecret: secret, rawBody, headerSignature: `sha256=${goodSig}` }),
    true
  );
  assert.equal(verifyShadowfaxWebhookSecret({ configuredSecret: secret, rawBody, headerSecret: 'wrong' }), false);

  assert.equal(sanitizeTrackingUrl('https://track.shadowfax.in/order/SFX123'), 'https://track.shadowfax.in/order/SFX123');
  assert.equal(sanitizeTrackingUrl('http://track.shadowfax.in/insecure'), undefined);
  assert.equal(redactShadowfaxSecrets('token sfx_secret_123456', ['sfx_secret_123456']).includes('sfx_secret_123456'), false);
  assert.equal(normalizeShadowfaxStatus('Out For Delivery'), 'out_for_delivery');

  // Mocked full staging lifecycle against https://dale.staging.shadowfax.in/api
  const requestedUrls: string[] = [];
  const client = new ShadowfaxClient({
    SHADOWFAX_DEFAULT_ENV: 'staging',
    SHADOWFAX_STAGING_BASE_URL: 'https://dale.staging.shadowfax.in/api',
    SHADOWFAX_STAGING_API_TOKEN: 'stage_tok_abcdef',
    SHADOWFAX_WEBHOOK_SECRET: secret,
    SHADOWFAX_SERVICEABILITY_PATH: '/v1/clients/serviceability/',
    SHADOWFAX_QUOTE_PATH: '/v1/quote/',
    SHADOWFAX_CREATE_ORDER_PATH: '/v3/clients/orders/',
    SHADOWFAX_TRACK_ORDER_PATH: '/v3/clients/orders/{awb}/track/',
    SHADOWFAX_CANCEL_ORDER_PATH: '/v3/clients/orders/cancel/',
    SHADOWFAX_OTP_ENABLED: 'true',
  });
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url.includes('/serviceability/')) return jsonResponse({ serviceable: true, delivery_charge: 55 });
    if (url.includes('/quote/')) return jsonResponse({ delivery_charge: 60 });
    if (url.includes('/cancel/')) return jsonResponse({ status: 'cancelled' });
    if (url.includes('/track/')) {
      return jsonResponse({ status: 'out_for_delivery', rider_name: 'Ravi Kumar', rider_phone: '9876543210' });
    }
    if (url.includes('/clients/orders/')) {
      return jsonResponse({ data: { awb_number: 'SFX998877', status: 'created', delivery_charge: 60 } });
    }
    return jsonResponse({ error: 'unexpected' }, 404);
  };

  const quote = await client.getQuote(
    { pickupPincode: '243001', dropPincode: '243005', orderAmount: 850, paymentMode: 'PREPAID' },
    mockFetch
  );
  assert.equal(quote.ok, true);
  assert.equal(requestedUrls[0].startsWith('https://dale.staging.shadowfax.in/api/v1/clients/serviceability/'), true);

  const book = await client.createBooking(
    {
      orderId: 'ORD-BLY-101',
      shopId: 'shop-1',
      shopName: 'Bareilly Mart',
      retailerUid: 'ret-1',
      customerUid: 'cust-1',
      pickupContactName: 'Amit',
      pickupPhone: '9000000001',
      pickupAddress: 'Civil Lines, Bareilly 243001',
      pickupPincode: '243001',
      pickupLat: 28.367,
      pickupLng: 79.4304,
      dropName: 'Priya',
      dropPhone: '9000000002',
      dropAddress: 'Rajendra Nagar, Bareilly 243005',
      dropPincode: '243005',
      dropLat: 28.374,
      dropLng: 79.42,
      orderAmount: 850,
      paymentMode: 'PREPAID',
      items: [{ name: 'Atta 5kg', quantity: 2, price: 425 }],
      quotedCharge: 60,
    },
    mockFetch
  );
  assert.equal(book.ok, true);
  const dup = await client.createBooking(
    {
      orderId: 'ORD-BLY-101',
      shopId: 'shop-1',
      shopName: 'Bareilly Mart',
      retailerUid: 'ret-1',
      customerUid: 'cust-1',
      pickupContactName: 'Amit',
      pickupPhone: '9000000001',
      pickupAddress: 'Civil Lines, Bareilly 243001',
      pickupPincode: '243001',
      pickupLat: 28.367,
      pickupLng: 79.4304,
      dropName: 'Priya',
      dropPhone: '9000000002',
      dropAddress: 'Rajendra Nagar, Bareilly 243005',
      dropPincode: '243005',
      dropLat: 28.374,
      dropLng: 79.42,
      orderAmount: 850,
      paymentMode: 'PREPAID',
      items: [{ name: 'Atta 5kg', quantity: 2, price: 425 }],
    },
    mockFetch
  );
  assert.equal(dup.ok, false);
  const track = await client.trackOrder({ awbNumber: 'SFX998877', orderId: 'ORD-BLY-101' }, mockFetch);
  assert.equal(track.ok, true);
  const wh1 = await client.handleWebhook({
    body: { awb_number: 'SFX998877', order_id: 'ORD-BLY-101', status: 'delivered', timestamp: '2026-12-30T10:00:00Z' },
    rawBody: '{}',
    headerSecret: secret,
  });
  const wh2 = await client.handleWebhook({
    body: { awb_number: 'SFX998877', order_id: 'ORD-BLY-101', status: 'delivered', timestamp: '2026-12-30T10:00:00Z' },
    rawBody: '{}',
    headerSecret: secret,
  });
  assert.equal(wh1.ok && !wh1.duplicate, true);
  assert.equal(wh2.ok && wh2.duplicate, true);
  const cancel = await client.cancelBooking({ awbNumber: 'SFX998877', orderId: 'ORD-BLY-101' }, mockFetch);
  assert.equal(cancel.ok, true);
  assert.equal(requestedUrls.some((u) => u.includes('/api/api/')), false);
});

test('Production activation enforces separate credentials, required paths, confirmation, and never auto-activates', () => {
  // Even if SHADOWFAX_DEFAULT_ENV="production", missing token MUST stay disabled
  const autoBlocked = new ShadowfaxClient({
    SHADOWFAX_DEFAULT_ENV: 'production',
  });
  const autoOverview = autoBlocked.getStatusOverview('/api/shadowfax/webhook', false);
  assert.equal(autoOverview.activeEnvironment, 'disabled');
  assert.equal(autoOverview.productionReadiness?.ready, false);
  assert.match(autoOverview.productionReadiness?.blockers.join(' ') || '', /SHADOWFAX_PROD_API_TOKEN/);

  // Reusing staging token as production token MUST be blocked
  const reusedCreds = new ShadowfaxClient({
    SHADOWFAX_DEFAULT_ENV: 'staging',
    SHADOWFAX_STAGING_API_TOKEN: 'same_shared_token_12345',
    SHADOWFAX_PROD_API_TOKEN: 'same_shared_token_12345',
    SHADOWFAX_SERVICEABILITY_PATH: '/v1/clients/serviceability/',
    SHADOWFAX_CREATE_ORDER_PATH: '/v3/clients/orders/',
  });
  const reusedRes = reusedCreds.updateRuntimeConfig({
    activeEnvironment: 'production',
    confirmProduction: true,
  });
  assert.equal(reusedRes.ok, false);
  if (!reusedRes.ok) {
    assert.match(reusedRes.error, /separate Staging and Production credentials/i);
  }

  // Valid separate token but missing required paths MUST be blocked
  const missingPaths = new ShadowfaxClient({
    SHADOWFAX_STAGING_API_TOKEN: 'stage_only_token_111',
    SHADOWFAX_PROD_API_TOKEN: 'prod_only_token_222',
  });
  const missingPathsRes = missingPaths.updateRuntimeConfig({
    activeEnvironment: 'production',
    confirmProduction: true,
  });
  assert.equal(missingPathsRes.ok, false);
  if (!missingPathsRes.ok) {
    assert.match(missingPathsRes.error, /SHADOWFAX_SERVICEABILITY_PATH/);
    assert.match(missingPathsRes.error, /SHADOWFAX_CREATE_ORDER_PATH/);
  }

  // Valid separate credentials + paths + explicit confirmation succeeds
  const readyClient = new ShadowfaxClient({
    SHADOWFAX_STAGING_API_TOKEN: 'stage_only_token_111',
    SHADOWFAX_PROD_API_TOKEN: 'prod_only_token_222',
    SHADOWFAX_PROD_BASE_URL: 'https://dale.shadowfax.in/api',
    SHADOWFAX_SERVICEABILITY_PATH: '/v1/clients/serviceability/',
    SHADOWFAX_CREATE_ORDER_PATH: '/v3/clients/orders/',
  });
  assert.equal(readyClient.updateRuntimeConfig({ activeEnvironment: 'production', confirmProduction: false }).ok, false);
  const okRes = readyClient.updateRuntimeConfig({
    activeEnvironment: 'production',
    confirmProduction: true,
    bareillyPilotApproved: true,
  });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.state.activeEnvironment, 'production');
  }
});

test('No VITE_SHADOWFAX secrets or backend env reads leak into src/ or .env.example', () => {
  const envExample = fs.readFileSync(path.resolve('.env.example'), 'utf8');
  assert.equal(/VITE_SHADOWFAX/i.test(envExample), false);
  assert.equal(/dale\.staging\.shadowfax\.in\/api/.test(envExample), true);
  assert.equal(/dale\.shadowfax\.in\/api/.test(envExample), true);

  const scanDir = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) scanDir(full);
      else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        const content = fs.readFileSync(full, 'utf8');
        assert.equal(/VITE_SHADOWFAX/i.test(content), false, `Forbidden VITE_SHADOWFAX in ${full}`);
        assert.equal(
          /(?:process\.env|import\.meta\.env)\.[A-Z0-9_]*SHADOWFAX/i.test(content),
          false,
          `Forbidden backend Shadowfax env read in ${full}`
        );
      }
    }
  };
  scanDir(path.resolve('src'));
});
