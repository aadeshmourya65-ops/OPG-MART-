import type express from 'express';
import { z } from 'zod';
import type { Firestore } from 'firebase-admin/firestore';
import {
  defaultShadowfaxClient,
  extractPincodeFromAddress,
  type ShadowfaxClient,
} from './shadowfaxService.ts';

export interface ShadowfaxAuthedRequest extends express.Request {
  uid?: string;
  email?: string;
  emailVerified?: boolean;
}

type AsyncRouteHandler = (
  req: ShadowfaxAuthedRequest,
  res: express.Response,
  next: express.NextFunction
) => Promise<void> | void;

const AdminConfigSchema = z.object({
  activeEnvironment: z.enum(['disabled', 'staging', 'production']),
  bareillyPilotApproved: z.boolean().optional(),
  confirmProduction: z.boolean().optional(),
});

const AdminTestConnSchema = z.object({
  environment: z.enum(['staging', 'production']).optional(),
});

const ServiceabilitySchema = z.object({
  pickupPincode: z.string().regex(/^[1-9][0-9]{5}$/, 'Valid 6-digit pickup pincode required'),
  dropPincode: z.string().regex(/^[1-9][0-9]{5}$/, 'Valid 6-digit drop pincode required'),
  pickupLat: z.number().min(-90).max(90).optional(),
  pickupLng: z.number().min(-180).max(180).optional(),
  dropLat: z.number().min(-90).max(90).optional(),
  dropLng: z.number().min(-180).max(180).optional(),
  environment: z.enum(['staging', 'production']).optional(),
});

const QuoteSchema = z.object({
  orderId: z.string().min(2).max(100),
  retailerUid: z.string().min(1).max(128),
  pickupAddress: z.string().min(3).max(300),
  pickupPincode: z.string().max(12).optional().default(''),
  pickupLat: z.number().min(-90).max(90),
  pickupLng: z.number().min(-180).max(180),
  dropAddress: z.string().min(3).max(300),
  dropPincode: z.string().max(12).optional().default(''),
  dropLat: z.number().min(-90).max(90),
  dropLng: z.number().min(-180).max(180),
  orderAmount: z.number().min(0),
  paymentMethod: z.enum(['stripe', 'cod']),
});

const BookSchema = z.object({
  orderId: z.string().min(2).max(100),
  shopId: z.string().min(1).max(128),
  shopName: z.string().min(1).max(120),
  retailerUid: z.string().min(1).max(128),
  customerUid: z.string().min(1).max(128),
  pickupContactName: z.string().min(1).max(100),
  pickupPhone: z.string().min(6).max(24),
  pickupAddress: z.string().min(3).max(300),
  pickupCity: z.string().max(80).optional(),
  pickupState: z.string().max(80).optional(),
  pickupPincode: z.string().max(12).optional().default(''),
  pickupLat: z.number().min(-90).max(90),
  pickupLng: z.number().min(-180).max(180),
  dropName: z.string().min(1).max(100),
  dropPhone: z.string().min(6).max(24),
  dropAddress: z.string().min(3).max(300),
  dropCity: z.string().max(80).optional(),
  dropState: z.string().max(80).optional(),
  dropPincode: z.string().max(12).optional().default(''),
  dropLat: z.number().min(-90).max(90),
  dropLng: z.number().min(-180).max(180),
  orderAmount: z.number().min(0),
  paymentMethod: z.enum(['stripe', 'cod']),
  quotedCharge: z.number().min(0).optional(),
  items: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        quantity: z.number().min(0.01).max(10000),
        price: z.number().min(0),
      })
    )
    .min(1)
    .max(30),
});

const TrackSchema = z.object({
  orderId: z.string().min(2).max(100).optional(),
  awbNumber: z.string().min(2).max(120),
});

const CancelSchema = z.object({
  orderId: z.string().min(2).max(100),
  awbNumber: z.string().min(2).max(120),
  reason: z.string().max(200).optional(),
});

function isCallerAdmin(req: ShadowfaxAuthedRequest, adminEmail: string): boolean {
  return (
    Boolean(req.email) &&
    req.email!.trim().toLowerCase() === adminEmail.trim().toLowerCase() &&
    req.emailVerified === true
  );
}

function deriveWebhookUrl(req: express.Request): string {
  const configuredAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configuredAppUrl.startsWith('https://')) {
    return `${configuredAppUrl}/api/shadowfax/webhook`;
  }
  const fwdProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const fwdHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (fwdHost) {
    return `${fwdProto}://${fwdHost}/api/shadowfax/webhook`;
  }
  return '/api/shadowfax/webhook';
}

export function registerShadowfaxRoutes(
  app: express.Express,
  deps: {
    requireFirebaseAuth: AsyncRouteHandler;
    requireAdminAuth: express.RequestHandler;
    getAdminDb: () => Firestore | null;
    adminEmail: string;
    client?: ShadowfaxClient;
  }
): void {
  const client = deps.client || defaultShadowfaxClient;

  // Lightweight safe status for signed-in retailers/customers (exposes NO secrets or URLs)
  app.get('/api/shadowfax/public-status', deps.requireFirebaseAuth, (_req, res) => {
    const cfg = client.getConfig();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      enabled: cfg.activeEnvironment !== 'disabled',
      environment: cfg.activeEnvironment,
      otpEnabled: cfg.otpEnabled,
      bareillyPilotApproved: cfg.bareillyPilotApproved,
      tokenReady:
        cfg.activeEnvironment === 'production'
          ? Boolean(cfg.prodToken)
          : cfg.activeEnvironment === 'staging'
            ? Boolean(cfg.stagingToken)
            : false,
      quotePathReady: Boolean(cfg.paths.quote || cfg.paths.serviceability),
      createPathReady: Boolean(cfg.paths.createOrder),
    });
  });

  // ADMIN: Full integration status, env checklist & webhook health (no raw secrets ever returned)
  app.get(
    '/api/admin/shadowfax/status',
    deps.requireFirebaseAuth,
    deps.requireAdminAuth,
    (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json(client.getStatusOverview(deriveWebhookUrl(req), Boolean(deps.getAdminDb())));
    }
  );

  // ADMIN: Safely update environment mode (disabled / staging / production)
  app.post(
    '/api/admin/shadowfax/config',
    deps.requireFirebaseAuth,
    deps.requireAdminAuth,
    async (req: ShadowfaxAuthedRequest, res) => {
      const parsed = AdminConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid Shadowfax config payload.', details: parsed.error.flatten() });
        return;
      }
      const updated = client.updateRuntimeConfig(parsed.data);
      if (!updated.ok) {
        res.status(400).json({ ok: false, error: updated.error });
        return;
      }
      const adminDb = deps.getAdminDb();
      if (adminDb) {
        try {
          await adminDb.collection('integrationConfig').doc('shadowfax').set(
            {
              activeEnvironment: updated.state.activeEnvironment,
              bareillyPilotApproved: updated.state.bareillyPilotApproved,
              updatedByUid: req.uid || '',
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
        } catch (err) {
          console.error('[Shadowfax Config Persist Warning]', err instanceof Error ? err.message : String(err));
        }
      }
      res.json({
        ok: true,
        status: client.getStatusOverview(deriveWebhookUrl(req), Boolean(adminDb)),
      });
    }
  );

  // ADMIN: Test API connectivity against Staging or Production
  app.post(
    '/api/admin/shadowfax/test-connection',
    deps.requireFirebaseAuth,
    deps.requireAdminAuth,
    async (req: ShadowfaxAuthedRequest, res) => {
      const parsed = AdminTestConnSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid test-connection payload.' });
        return;
      }
      const result = await client.testConnection(parsed.data.environment);
      res.status(result.ok ? 200 : 502).json(result);
    }
  );

  // ADMIN: Test pin-code serviceability (e.g., Bareilly 243001)
  app.post(
    '/api/admin/shadowfax/check-serviceability',
    deps.requireFirebaseAuth,
    deps.requireAdminAuth,
    async (req: ShadowfaxAuthedRequest, res) => {
      const parsed = ServiceabilitySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid serviceability payload.', details: parsed.error.flatten() });
        return;
      }
      const result = await client.checkServiceability({
        pickupPincode: parsed.data.pickupPincode,
        dropPincode: parsed.data.dropPincode,
        pickupLat: parsed.data.pickupLat,
        pickupLng: parsed.data.pickupLng,
        dropLat: parsed.data.dropLat,
        dropLng: parsed.data.dropLng,
        overrideEnv: parsed.data.environment,
      });
      res.status(result.ok ? 200 : result.code === 'PATH_NOT_CONFIGURED' || result.code === 'TOKEN_NOT_CONFIGURED' || result.code === 'SHADOWFAX_DISABLED' ? 400 : 502).json(result);
    }
  );

  // ADMIN: View all Shadowfax bookings & charges
  app.get(
    '/api/admin/shadowfax/bookings',
    deps.requireFirebaseAuth,
    deps.requireAdminAuth,
    async (_req, res) => {
      const adminDb = deps.getAdminDb();
      const merged = new Map<string, Record<string, unknown>>();
      for (const b of client.listBookings()) {
        merged.set(b.awbNumber || b.orderId, b as unknown as Record<string, unknown>);
      }
      if (adminDb) {
        try {
          const snap = await adminDb.collection('shadowfaxBookings').limit(100).get();
          for (const d of snap.docs) {
            merged.set(d.id, d.data());
          }
        } catch (err) {
          console.error('[Shadowfax Bookings Read Warning]', err instanceof Error ? err.message : String(err));
        }
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, bookings: Array.from(merged.values()) });
    }
  );

  // RETAILER / ADMIN: Check serviceability & delivery charge quote before booking
  app.post(
    '/api/shadowfax/quote',
    deps.requireFirebaseAuth,
    async (req: ShadowfaxAuthedRequest, res) => {
      const parsed = QuoteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ ok: false, code: 'INVALID_INPUT', message: 'Invalid delivery quote payload.' });
        return;
      }
      const isAdmin = isCallerAdmin(req, deps.adminEmail);
      if (!isAdmin && req.uid !== parsed.data.retailerUid) {
        res.status(403).json({ ok: false, code: 'AUTH_FAILED', message: 'Only the order retailer or Admin can request a delivery quote.' });
        return;
      }
      const adminDb = deps.getAdminDb();
      if (adminDb && !isAdmin) {
        try {
          const snap = await adminDb.collection('orders').doc(parsed.data.orderId).get();
          if (snap.exists && snap.data()?.retailerUid !== req.uid) {
            res.status(403).json({ ok: false, code: 'AUTH_FAILED', message: 'Order ownership mismatch.' });
            return;
          }
        } catch {
          // Non-fatal fallback
        }
      }
      const pickupPincode =
        parsed.data.pickupPincode.trim() || extractPincodeFromAddress(parsed.data.pickupAddress);
      const dropPincode =
        parsed.data.dropPincode.trim() || extractPincodeFromAddress(parsed.data.dropAddress);
      if (!/^[1-9][0-9]{5}$/.test(pickupPincode) || !/^[1-9][0-9]{5}$/.test(dropPincode)) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_INPUT',
          message:
            'Valid 6-digit pickup and drop pin codes are required to check Shadowfax serviceability.',
        });
        return;
      }
      const result = await client.getQuote({
        pickupPincode,
        dropPincode,
        pickupLat: parsed.data.pickupLat,
        pickupLng: parsed.data.pickupLng,
        dropLat: parsed.data.dropLat,
        dropLng: parsed.data.dropLng,
        orderAmount: parsed.data.orderAmount,
        paymentMode: parsed.data.paymentMethod === 'stripe' ? 'PREPAID' : 'COD',
      });
      res.status(result.ok ? 200 : 400).json(result);
    }
  );

  // RETAILER / ADMIN: Create delivery booking & save AWB
  app.post(
    '/api/shadowfax/book',
    deps.requireFirebaseAuth,
    async (req: ShadowfaxAuthedRequest, res) => {
      const parsed = BookSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ ok: false, code: 'INVALID_INPUT', message: 'Invalid Shadowfax booking payload.' });
        return;
      }
      const isAdmin = isCallerAdmin(req, deps.adminEmail);
      if (!isAdmin && req.uid !== parsed.data.retailerUid) {
        res.status(403).json({ ok: false, code: 'AUTH_FAILED', message: 'Only the order retailer or Admin can book Shadowfax delivery.' });
        return;
      }
      const adminDb = deps.getAdminDb();
      if (adminDb && !isAdmin) {
        try {
          const snap = await adminDb.collection('orders').doc(parsed.data.orderId).get();
          if (snap.exists && snap.data()?.retailerUid !== req.uid) {
            res.status(403).json({ ok: false, code: 'AUTH_FAILED', message: 'Order ownership mismatch.' });
            return;
          }
        } catch {
          // Non-fatal fallback
        }
      }
      const pickupPincode =
        parsed.data.pickupPincode.trim() || extractPincodeFromAddress(parsed.data.pickupAddress);
      const dropPincode =
        parsed.data.dropPincode.trim() || extractPincodeFromAddress(parsed.data.dropAddress);
      if (!/^[1-9][0-9]{5}$/.test(pickupPincode) || !/^[1-9][0-9]{5}$/.test(dropPincode)) {
        res.status(400).json({
          ok: false,
          code: 'INVALID_INPUT',
          message: 'Valid 6-digit pickup and drop pin codes are required before creating a booking.',
        });
        return;
      }

      const result = await client.createBooking({
        orderId: parsed.data.orderId,
        shopId: parsed.data.shopId,
        shopName: parsed.data.shopName,
        retailerUid: parsed.data.retailerUid,
        customerUid: parsed.data.customerUid,
        pickupContactName: parsed.data.pickupContactName,
        pickupPhone: parsed.data.pickupPhone,
        pickupAddress: parsed.data.pickupAddress,
        pickupCity: parsed.data.pickupCity,
        pickupState: parsed.data.pickupState,
        pickupPincode,
        pickupLat: parsed.data.pickupLat,
        pickupLng: parsed.data.pickupLng,
        dropName: parsed.data.dropName,
        dropPhone: parsed.data.dropPhone,
        dropAddress: parsed.data.dropAddress,
        dropCity: parsed.data.dropCity,
        dropState: parsed.data.dropState,
        dropPincode,
        dropLat: parsed.data.dropLat,
        dropLng: parsed.data.dropLng,
        orderAmount: parsed.data.orderAmount,
        paymentMode: parsed.data.paymentMethod === 'stripe' ? 'PREPAID' : 'COD',
        items: parsed.data.items,
        quotedCharge: parsed.data.quotedCharge,
        adminDb,
      });

      res.status(result.ok ? 200 : result.code === 'DUPLICATE_BOOKING' ? 409 : 400).json(result);
    }
  );

  // CUSTOMER / RETAILER / ADMIN: Refresh live tracking status for an AWB
  app.post(
    '/api/shadowfax/track',
    deps.requireFirebaseAuth,
    async (req: ShadowfaxAuthedRequest, res) => {
      const parsed = TrackSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ ok: false, code: 'INVALID_INPUT', message: 'Valid AWB number required.' });
        return;
      }
      const isAdmin = isCallerAdmin(req, deps.adminEmail);
      const cached =
        client.getBookingByAwb(parsed.data.awbNumber) ||
        (parsed.data.orderId ? client.getBookingByOrderId(parsed.data.orderId) : null);
      if (
        !isAdmin &&
        cached &&
        cached.retailerUid &&
        cached.customerUid &&
        req.uid !== cached.retailerUid &&
        req.uid !== cached.customerUid
      ) {
        res.status(403).json({ ok: false, code: 'AUTH_FAILED', message: 'Not authorized to track this shipment.' });
        return;
      }
      const result = await client.trackOrder({
        awbNumber: parsed.data.awbNumber,
        orderId: parsed.data.orderId,
        adminDb: deps.getAdminDb(),
      });
      res.status(result.ok ? 200 : 400).json(result);
    }
  );

  // RETAILER / ADMIN: Cancel active booking before pickup
  app.post(
    '/api/shadowfax/cancel',
    deps.requireFirebaseAuth,
    async (req: ShadowfaxAuthedRequest, res) => {
      const parsed = CancelSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ ok: false, code: 'INVALID_INPUT', message: 'Invalid cancellation payload.' });
        return;
      }
      const isAdmin = isCallerAdmin(req, deps.adminEmail);
      const cached =
        client.getBookingByAwb(parsed.data.awbNumber) ||
        client.getBookingByOrderId(parsed.data.orderId);
      if (!isAdmin && cached && cached.retailerUid && req.uid !== cached.retailerUid) {
        res.status(403).json({ ok: false, code: 'AUTH_FAILED', message: 'Only the order retailer or Admin can cancel this booking.' });
        return;
      }
      const result = await client.cancelBooking({
        awbNumber: parsed.data.awbNumber,
        orderId: parsed.data.orderId,
        reason: parsed.data.reason,
        adminDb: deps.getAdminDb(),
      });
      res.status(result.ok ? 200 : 400).json(result);
    }
  );

  // PUBLIC HTTPS WEBHOOK RECEIVER (Protected by shared secret / HMAC-SHA256 verification)
  app.post('/api/shadowfax/webhook', async (req, res) => {
    const rawBody = JSON.stringify(req.body || {});
    const headerSecret = String(
      req.headers['x-shadowfax-secret'] ||
        req.headers['x-webhook-secret'] ||
        req.headers['x-sfx-secret'] ||
        ''
    );
    const headerSignature = String(
      req.headers['x-shadowfax-signature'] ||
        req.headers['x-sfx-signature'] ||
        req.headers['x-hub-signature-256'] ||
        ''
    );
    const result = await client.handleWebhook({
      body: (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>,
      rawBody,
      headerSecret: headerSecret || undefined,
      headerSignature: headerSignature || undefined,
      adminDb: deps.getAdminDb(),
    });
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.status(200).json({ ok: true, duplicate: Boolean(result.duplicate), status: result.entry.normalizedStatus });
  });
}
