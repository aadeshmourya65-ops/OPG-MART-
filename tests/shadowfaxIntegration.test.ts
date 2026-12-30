import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ShadowfaxClient,
  mapShadowfaxError,
  normalizeShadowfaxStatus,
  redactShadowfaxSecrets,
  sanitizeTrackingUrl,
  validateShadowfaxBaseUrl,
  verifyShadowfaxWebhookSecret,
} from '../server/shadowfaxService';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('validateShadowfaxBaseUrl allows official HTTPS *.shadowfax.in hosts and blocks unsafe hosts', () => {
  assert.deepEqual(
    validateShadowfaxBaseUrl('https://dale.staging.shadowfax.in/', 'https://dale.staging.shadowfax.in'),
    { ok: true, url: 'https://dale.staging.shadowfax.in' }
  );
  assert.deepEqual(
    validateShadowfaxBaseUrl('https://dale.shadowfax.in', 'https://dale.shadowfax.in'),
    { ok: true, url: 'https://dale.shadowfax.in' }
  );

  // Disallow HTTP downgrade
  assert.equal(
    validateShadowfaxBaseUrl('http://dale.staging.shadowfax.in', 'https://dale.staging.shadowfax.in').ok,
    false
  );
  // Disallow localhost / metadata SSRF / third-party hosts
  assert.equal(
    validateShadowfaxBaseUrl('https://localhost:3000', 'https://dale.staging.shadowfax.in').ok,
    false
  );
  assert.equal(
    validateShadowfaxBaseUrl('https://169.254.169.254/latest', 'https://dale.staging.shadowfax.in').ok,
    false
  );
  assert.equal(
    validateShadowfaxBaseUrl('https://evil.example.com', 'https://dale.staging.shadowfax.in').ok,
    false
  );
  assert.equal(
    validateShadowfaxBaseUrl('https://shadowfax.in.attacker.net', 'https://dale.staging.shadowfax.in').ok,
    false
  );
});

test('sanitizeTrackingUrl only accepts HTTPS URLs', () => {
  assert.equal(
    sanitizeTrackingUrl('https://track.shadowfax.in/order/SFX123'),
    'https://track.shadowfax.in/order/SFX123'
  );
  assert.equal(sanitizeTrackingUrl('http://track.shadowfax.in/insecure'), undefined);
  assert.equal(sanitizeTrackingUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeTrackingUrl('not-a-url'), undefined);
});

test('redactShadowfaxSecrets strips tokens and Authorization headers', () => {
  const secretToken = 'sfx_secret_token_987654321';
  const raw = `Error calling API with ${secretToken} and Authorization: Token abcdef123456 and api_token="my_tok_999"`;
  const redacted = redactShadowfaxSecrets(raw, [secretToken]);
  assert.equal(redacted.includes(secretToken), false);
  assert.equal(redacted.includes('abcdef123456'), false);
  assert.equal(redacted.includes('my_tok_999'), false);
  assert.match(redacted, /\[REDACTED/);
});

test('verifyShadowfaxWebhookSecret verifies shared secret and HMAC-SHA256 signatures strictly', () => {
  const secret = 'whsec_bareilly_pilot_secret';
  const rawBody = JSON.stringify({ awb_number: 'SFX1001', status: 'picked_up' });
  const goodSig = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');

  assert.equal(
    verifyShadowfaxWebhookSecret({ configuredSecret: secret, rawBody, headerSecret: secret }),
    true
  );
  assert.equal(
    verifyShadowfaxWebhookSecret({ configuredSecret: secret, rawBody, headerSignature: `sha256=${goodSig}` }),
    true
  );
  assert.equal(
    verifyShadowfaxWebhookSecret({ configuredSecret: secret, rawBody, headerSecret: 'wrong_secret' }),
    false
  );
  assert.equal(
    verifyShadowfaxWebhookSecret({ configuredSecret: secret, rawBody, headerSignature: 'sha256=deadbeef' }),
    false
  );
  assert.equal(
    verifyShadowfaxWebhookSecret({ configuredSecret: '', rawBody, headerSecret: '' }),
    false
  );
});

test('normalizeShadowfaxStatus and mapShadowfaxError handle key delivery states and errors', () => {
  assert.equal(normalizeShadowfaxStatus('RIDER_ASSIGNED'), 'rider_assigned');
  assert.equal(normalizeShadowfaxStatus('pickup_complete'), 'picked_up');
  assert.equal(normalizeShadowfaxStatus('Out For Delivery'), 'out_for_delivery');
  assert.equal(normalizeShadowfaxStatus('delivered'), 'delivered');
  assert.equal(normalizeShadowfaxStatus('CANCELLED_BY_CLIENT'), 'cancelled');
  assert.equal(normalizeShadowfaxStatus('ndr_attempted'), 'ndr');
  assert.equal(normalizeShadowfaxStatus('rto_lost'), 'failed');

  assert.equal(mapShadowfaxError(400, 'Pincode not covered / unserviceable', []).code, 'UNSERVICEABLE');
  assert.equal(mapShadowfaxError(503, 'No rider available in this area', []).code, 'NO_RIDERS_AVAILABLE');
  assert.equal(mapShadowfaxError(401, 'Invalid token', ['tok_123456']).code, 'AUTH_FAILED');
  assert.equal(mapShadowfaxError(409, 'Order already exists', []).code, 'DUPLICATE_BOOKING');
});

test('ShadowfaxClient defaults to disabled and blocks Production without token and confirmation', async () => {
  const client = new ShadowfaxClient({});
  const overview = client.getStatusOverview('https://example.com/api/shadowfax/webhook', false);
  assert.equal(overview.activeEnvironment, 'disabled');
  assert.equal(overview.stagingTokenConfigured, false);
  assert.equal(overview.productionTokenConfigured, false);

  const prodWithoutToken = client.updateRuntimeConfig({
    activeEnvironment: 'production',
    confirmProduction: true,
  });
  assert.equal(prodWithoutToken.ok, false);

  const quoteWhileDisabled = await client.getQuote({
    pickupPincode: '243001',
    dropPincode: '243005',
    orderAmount: 500,
    paymentMode: 'COD',
  });
  assert.equal(quoteWhileDisabled.ok, false);
  if (!quoteWhileDisabled.ok) {
    assert.equal(quoteWhileDisabled.code, 'SHADOWFAX_DISABLED');
  }

  const prodClient = new ShadowfaxClient({
    SHADOWFAX_DEFAULT_ENV: 'disabled',
    SHADOWFAX_PROD_API_TOKEN: 'prod_tok_123456',
  });
  const prodWithoutConfirm = prodClient.updateRuntimeConfig({
    activeEnvironment: 'production',
    confirmProduction: false,
  });
  assert.equal(prodWithoutConfirm.ok, false);
  const prodWithConfirm = prodClient.updateRuntimeConfig({
    activeEnvironment: 'production',
    confirmProduction: true,
    bareillyPilotApproved: true,
  });
  assert.equal(prodWithConfirm.ok, true);
});

test('ShadowfaxClient returns PATH_NOT_CONFIGURED when env route paths are blank', async () => {
  const client = new ShadowfaxClient({
    SHADOWFAX_DEFAULT_ENV: 'staging',
    SHADOWFAX_STAGING_API_TOKEN: 'stage_tok_123456',
  });
  const svc = await client.checkServiceability({
    pickupPincode: '243001',
    dropPincode: '243001',
  });
  assert.equal(svc.ok, false);
  if (!svc.ok) {
    assert.equal(svc.code, 'PATH_NOT_CONFIGURED');
  }
});

test('ShadowfaxClient completes mocked quote -> book -> duplicate guard -> track -> webhook dedup -> cancel lifecycle', async () => {
  const webhookSecret = 'whsec_test_12345';
  const client = new ShadowfaxClient({
    SHADOWFAX_DEFAULT_ENV: 'staging',
    SHADOWFAX_STAGING_BASE_URL: 'https://dale.staging.shadowfax.in',
    SHADOWFAX_STAGING_API_TOKEN: 'stage_tok_abcdef',
    SHADOWFAX_WEBHOOK_SECRET: webhookSecret,
    SHADOWFAX_SERVICEABILITY_PATH: '/api/v1/serviceability/',
    SHADOWFAX_QUOTE_PATH: '/api/v1/quote/',
    SHADOWFAX_CREATE_ORDER_PATH: '/api/v1/orders/',
    SHADOWFAX_TRACK_ORDER_PATH: '/api/v1/orders/{awb}/track/',
    SHADOWFAX_CANCEL_ORDER_PATH: '/api/v1/orders/cancel/',
    SHADOWFAX_OTP_ENABLED: 'true',
  });

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('/serviceability/')) {
      return jsonResponse({ serviceable: true, delivery_charge: 55 });
    }
    if (url.includes('/quote/')) {
      return jsonResponse({ delivery_charge: 60 });
    }
    if (url.includes('/orders/cancel/')) {
      return jsonResponse({ status: 'cancelled' });
    }
    if (url.includes('/track/')) {
      return jsonResponse({
        status: 'out_for_delivery',
        rider_name: 'Ravi Kumar',
        rider_phone: '9876543210',
        tracking_url: 'https://track.shadowfax.in/SFX998877',
      });
    }
    if (url.includes('/orders/')) {
      return jsonResponse({
        data: {
          awb_number: 'SFX998877',
          status: 'created',
          delivery_charge: 60,
          tracking_url: 'https://track.shadowfax.in/SFX998877',
        },
      });
    }
    return jsonResponse({ error: 'unexpected url' }, 404);
  };

  // 1. Quote
  const quote = await client.getQuote(
    {
      pickupPincode: '243001',
      dropPincode: '243005',
      orderAmount: 850,
      paymentMode: 'PREPAID',
    },
    mockFetch
  );
  assert.equal(quote.ok, true);
  if (quote.ok) {
    assert.equal(quote.quotedCharge, 60);
    assert.equal(quote.otpEnabled, true);
  }

  // 2. Book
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
  if (book.ok) {
    assert.equal(book.booking.awbNumber, 'SFX998877');
    assert.equal(book.booking.environment, 'staging');
  }

  // 3. Duplicate guard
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
  if (!dup.ok) {
    assert.equal(dup.code, 'DUPLICATE_BOOKING');
  }

  // 4. Track
  const tracked = await client.trackOrder({ awbNumber: 'SFX998877', orderId: 'ORD-BLY-101' }, mockFetch);
  assert.equal(tracked.ok, true);
  if (tracked.ok) {
    assert.equal(tracked.booking?.bookingStatus, 'out_for_delivery');
    assert.equal(tracked.booking?.riderName, 'Ravi Kumar');
  }

  // 5. Webhook & duplicate suppression
  const webhookPayload = {
    awb_number: 'SFX998877',
    order_id: 'ORD-BLY-101',
    status: 'delivered',
    timestamp: '2026-12-30T10:00:00Z',
  };
  const rawBody = JSON.stringify(webhookPayload);
  const wh1 = await client.handleWebhook({
    body: webhookPayload,
    rawBody,
    headerSecret: webhookSecret,
  });
  assert.equal(wh1.ok, true);
  if (wh1.ok) {
    assert.equal(wh1.duplicate, undefined);
    assert.equal(wh1.entry.normalizedStatus, 'delivered');
  }

  const wh2 = await client.handleWebhook({
    body: webhookPayload,
    rawBody,
    headerSecret: webhookSecret,
  });
  assert.equal(wh2.ok, true);
  if (wh2.ok) {
    assert.equal(wh2.duplicate, true);
  }

  const badWh = await client.handleWebhook({
    body: webhookPayload,
    rawBody,
    headerSecret: 'wrong',
  });
  assert.equal(badWh.ok, false);

  // 6. Cancel
  const cancelled = await client.cancelBooking(
    { awbNumber: 'SFX998877', orderId: 'ORD-BLY-101', reason: 'Customer switched to pickup' },
    mockFetch
  );
  assert.equal(cancelled.ok, true);
  if (cancelled.ok) {
    assert.equal(cancelled.booking.bookingStatus, 'cancelled');
  }
});

test('No VITE_SHADOWFAX secrets or tokens leak into src/ or .env.example', () => {
  const envExample = fs.readFileSync(path.resolve('.env.example'), 'utf8');
  assert.equal(/VITE_SHADOWFAX/i.test(envExample), false);
  assert.equal(/dale\.staging\.shadowfax\.in/.test(envExample), true);

  const scanDir = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanDir(full);
      } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        const content = fs.readFileSync(full, 'utf8');
        assert.equal(
          /VITE_SHADOWFAX/i.test(content),
          false,
          `Found forbidden VITE_SHADOWFAX reference in ${full}`
        );
        assert.equal(
          /(?:process\.env|import\.meta\.env)\.[A-Z0-9_]*SHADOWFAX/i.test(content),
          false,
          `Found forbidden backend Shadowfax env read in frontend file ${full}`
        );
      }
    }
  };
  scanDir(path.resolve('src'));
});
