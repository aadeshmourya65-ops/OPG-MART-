import crypto from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';

export type ShadowfaxEnvMode = 'disabled' | 'staging' | 'production';
export type ShadowfaxLiveEnv = 'staging' | 'production';
export type ShadowfaxNormalizedStatus =
  | 'quote_checked'
  | 'requested'
  | 'rider_assigned'
  | 'picked_up'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'failed'
  | 'ndr';

export interface ShadowfaxErrorPayload {
  ok: false;
  code:
    | 'SHADOWFAX_DISABLED'
    | 'TOKEN_NOT_CONFIGURED'
    | 'PATH_NOT_CONFIGURED'
    | 'INVALID_BASE_URL'
    | 'ENDPOINT_NOT_FOUND'
    | 'UNSERVICEABLE'
    | 'NO_RIDERS_AVAILABLE'
    | 'AUTH_FAILED'
    | 'DUPLICATE_BOOKING'
    | 'TIMEOUT'
    | 'INVALID_INPUT'
    | 'PROVIDER_ERROR';
  message: string;
  retryable: boolean;
  upstreamStatus?: number;
  endpoint?: string;
}

export interface ShadowfaxBookingStoreRecord {
  id: string;
  orderId: string;
  shopId: string;
  shopName: string;
  retailerUid: string;
  customerUid: string;
  environment: ShadowfaxLiveEnv;
  awbNumber: string;
  bookingStatus: ShadowfaxNormalizedStatus;
  rawStatus?: string;
  quotedCharge: number;
  finalCharge?: number;
  otpEnabled: boolean;
  pickupAddress: string;
  pickupPincode?: string;
  dropAddress: string;
  dropPincode?: string;
  riderName?: string;
  riderPhone?: string;
  liveLat?: number;
  liveLng?: number;
  trackingUrl?: string;
  lastWebhookAt?: string;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShadowfaxWebhookLog {
  id: string;
  receivedAt: string;
  awbNumber: string;
  orderId: string;
  rawStatus: string;
  normalizedStatus: ShadowfaxNormalizedStatus;
  verified: boolean;
  persistedToFirestore: boolean;
  note?: string;
}

export interface ShadowfaxRuntimeState {
  activeEnvironment: ShadowfaxEnvMode;
  bareillyPilotApproved: boolean;
  lastConnectionCheckAt: string | null;
  lastConnectionOk: boolean | null;
  lastConnectionMessage: string | null;
  lastWebhookAt: string | null;
}

export interface ShadowfaxConfigSnapshot {
  defaultEnvironment: ShadowfaxEnvMode;
  activeEnvironment: ShadowfaxEnvMode;
  bareillyPilotApproved: boolean;
  stagingBaseUrl: string;
  prodBaseUrl: string;
  stagingToken: string;
  prodToken: string;
  authHeaderPrefix: string;
  webhookSecret: string;
  otpEnabled: boolean;
  paths: {
    serviceability: string;
    quote: string;
    createOrder: string;
    trackOrder: string;
    cancelOrder: string;
  };
}

export const DEFAULT_STAGING_HOST = 'https://dale.staging.shadowfax.in/api';
export const DEFAULT_PROD_HOST = 'https://dale.shadowfax.in/api';
const MAX_IN_MEMORY_BOOKINGS = 250;
const MAX_IN_MEMORY_WEBHOOKS = 80;
const MAX_DEDUP_KEYS = 500;
const SHADOWFAX_FETCH_TIMEOUT_MS = 12000;

function parseEnvMode(raw: string | undefined): ShadowfaxEnvMode {
  const v = (raw || '').trim().toLowerCase();
  if (v === 'production' || v === 'prod' || v === 'live') return 'production';
  if (v === 'staging' || v === 'stage' || v === 'test') return 'staging';
  return 'disabled';
}

function normalizeRoutePath(raw: string | undefined): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return '';
  if (/^https?:\/\//i.test(cleaned)) {
    throw new Error('Route path env var must be a relative path starting with /.');
  }
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

/**
 * Validates that outbound Shadowfax calls only target official HTTPS *.shadowfax.in hosts.
 * Blocks loopback, private IPs, HTTP downgrade, and arbitrary external domains.
 */
export function validateShadowfaxBaseUrl(rawUrl: string, fallback: string): { ok: true; url: string } | { ok: false; error: string } {
  const candidate = (rawUrl || fallback).trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: `Invalid Shadowfax base URL format.` };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Shadowfax base URL must use HTTPS.' };
  }
  const host = parsed.hostname.toLowerCase();
  const isOfficialShadowfaxHost =
    host === 'shadowfax.in' || host.endsWith('.shadowfax.in');
  if (!isOfficialShadowfaxHost) {
    return {
      ok: false,
      error: `Blocked non-Shadowfax host (${host}). Only official *.shadowfax.in hosts are permitted.`,
    };
  }
  let normalizedPath = parsed.pathname.replace(/\/+$/, '');
  // Official Forward Logistics base URLs live under /api on dale[.staging].shadowfax.in
  if (!normalizedPath && (host === 'dale.staging.shadowfax.in' || host === 'dale.shadowfax.in')) {
    normalizedPath = '/api';
  }
  return { ok: true, url: `${parsed.protocol}//${parsed.host}${normalizedPath}` };
}

/**
 * Joins a validated Shadowfax base URL with a relative route path while preventing
 * accidental /api/api duplication (a common cause of HTTP 404 responses).
 */
export function joinShadowfaxUrl(baseUrl: string, routePath: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  let cleanPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
  if (cleanBase.toLowerCase().endsWith('/api') && /^\/api(?=\/|$)/i.test(cleanPath)) {
    cleanPath = cleanPath.replace(/^\/api/i, '') || '/';
  }
  return `${cleanBase}${cleanPath}`;
}

export function isHtmlResponse(contentType: string | null | undefined, bodyText: string): boolean {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml')) return true;
  const head = String(bodyText || '').trimStart().slice(0, 120).toLowerCase();
  return (
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.startsWith('<head') ||
    head.startsWith('<body') ||
    /^<\?xml[\s\S]{0,80}<html/i.test(head)
  );
}

function summarizeHtmlDiagnostic(bodyText: string, secrets: string[]): string {
  const titleMatch = String(bodyText || '').match(/<title[^>]*>([\s\S]{1,120}?)<\/title>/i);
  const rawSummary = titleMatch
    ? titleMatch[1].replace(/\s+/g, ' ').trim()
    : 'HTML error page returned';
  return redactShadowfaxSecrets(rawSummary.slice(0, 100), secrets);
}

export function sanitizeTrackingUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function redactShadowfaxSecrets(input: string, secrets: string[] = []): string {
  let out = String(input || '');
  for (const s of secrets) {
    if (s && s.length >= 6) {
      out = out.split(s).join('[REDACTED_SHADOWFAX_TOKEN]');
    }
  }
  out = out.replace(/(Authorization["']?\s*[:=]\s*["']?(?:Token|Bearer)\s+)[^\s"',}]+/gi, '$1[REDACTED]');
  out = out.replace(/(api[_-]?token["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1[REDACTED]');
  return out;
}

export function normalizeShadowfaxStatus(rawStatus: unknown): ShadowfaxNormalizedStatus {
  const s = String(rawStatus || '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, '_');
  if (!s) return 'requested';
  if (s.includes('cancel')) return 'cancelled';
  if (s === 'delivered' || s.includes('delivery_complete') || s.includes('drop_complete')) return 'delivered';
  if (s.includes('out_for_delivery') || s === 'ofd' || s.includes('dispatched')) return 'out_for_delivery';
  if (s.includes('pickup_complete') || s.includes('picked_up') || s.includes('in_transit') || s.includes('collected')) {
    return 'picked_up';
  }
  if (
    s.includes('rider_assigned') ||
    s.includes('driver_assigned') ||
    s.includes('allotted') ||
    s.includes('assigned') ||
    s.includes('accepted')
  ) {
    return 'rider_assigned';
  }
  if (s.includes('ndr') || s.includes('attempted') || s.includes('on_hold') || s.includes('reattempt')) {
    return 'ndr';
  }
  if (s.includes('fail') || s.includes('lost') || s.includes('rto') || s.includes('reject')) {
    return 'failed';
  }
  return 'requested';
}

export function verifyShadowfaxWebhookSecret(params: {
  configuredSecret: string;
  rawBody: string;
  headerSecret?: string;
  headerSignature?: string;
}): boolean {
  const secret = (params.configuredSecret || '').trim();
  if (!secret) return false;
  const expectedBuf = Buffer.from(secret, 'utf8');

  if (params.headerSecret) {
    const providedBuf = Buffer.from(params.headerSecret.trim(), 'utf8');
    if (
      providedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return true;
    }
  }

  if (params.headerSignature) {
    const sigClean = params.headerSignature.trim().replace(/^sha256=/i, '');
    const computedHex = crypto
      .createHmac('sha256', secret)
      .update(params.rawBody, 'utf8')
      .digest('hex');
    const providedBuf = Buffer.from(sigClean, 'utf8');
    const computedBuf = Buffer.from(computedHex, 'utf8');
    if (
      providedBuf.length === computedBuf.length &&
      crypto.timingSafeEqual(providedBuf, computedBuf)
    ) {
      return true;
    }
  }

  return false;
}

export function mapShadowfaxError(
  status: number,
  bodyText: string,
  secrets: string[],
  options?: { contentType?: string | null; endpoint?: string }
): ShadowfaxErrorPayload {
  const isHtml = isHtmlResponse(options?.contentType, bodyText);
  const endpoint = options?.endpoint;
  const endpointHint = endpoint ? ` (${endpoint})` : '';
  const lower = (bodyText || '').toLowerCase();
  const safeSnippet = isHtml
    ? summarizeHtmlDiagnostic(bodyText, secrets)
    : redactShadowfaxSecrets(String(bodyText || '').replace(/\s+/g, ' ').trim().slice(0, 180), secrets);

  if (status === 404) {
    return {
      ok: false,
      code: 'ENDPOINT_NOT_FOUND',
      message: isHtml
        ? `Shadowfax returned HTTP 404 HTML${endpointHint}. Verify the base URL uses /api and the endpoint path matches your Shadowfax Forward Logistics API documentation.`
        : `Shadowfax endpoint not found (HTTP 404)${endpointHint}.${safeSnippet ? ` ${safeSnippet}` : ''} Verify the endpoint path in your Shadowfax API docs.`,
      retryable: false,
      upstreamStatus: 404,
      endpoint,
    };
  }
  if (status === 401 || status === 403) {
    return {
      ok: false,
      code: 'AUTH_FAILED',
      message: 'Shadowfax rejected the API token or access is not yet approved for this environment.',
      retryable: false,
      upstreamStatus: status,
      endpoint,
    };
  }
  if (
    !isHtml &&
    (lower.includes('not serviceable') ||
      lower.includes('unserviceable') ||
      lower.includes('pincode not covered') ||
      lower.includes('area not covered'))
  ) {
    return {
      ok: false,
      code: 'UNSERVICEABLE',
      message: 'This pickup/drop location is currently not serviceable by Shadowfax. Please use Self Delivery.',
      retryable: false,
      upstreamStatus: status,
      endpoint,
    };
  }
  if (
    !isHtml &&
    (lower.includes('no rider') ||
      lower.includes('rider unavailable') ||
      lower.includes('no fleet') ||
      lower.includes('capacity') ||
      lower.includes('no delivery partner'))
  ) {
    return {
      ok: false,
      code: 'NO_RIDERS_AVAILABLE',
      message: 'No Shadowfax riders are available nearby right now. Please retry shortly or switch to Self Delivery.',
      retryable: true,
      upstreamStatus: status,
      endpoint,
    };
  }
  if (status === 409 || (!isHtml && (lower.includes('already exists') || lower.includes('duplicate')))) {
    return {
      ok: false,
      code: 'DUPLICATE_BOOKING',
      message: 'A Shadowfax delivery booking already exists for this order.',
      retryable: false,
      upstreamStatus: status,
      endpoint,
    };
  }
  return {
    ok: false,
    code: 'PROVIDER_ERROR',
    message: isHtml
      ? `Shadowfax returned an unexpected HTML response (HTTP ${status})${endpointHint} — ${safeSnippet}.`
      : safeSnippet
        ? `Shadowfax API error (${status})${endpointHint}: ${safeSnippet}`
        : `Shadowfax API returned HTTP ${status}${endpointHint}.`,
    retryable: status >= 500 || status === 429,
    upstreamStatus: status,
    endpoint,
  };
}

export function extractPincodeFromAddress(address: string): string {
  const match = String(address || '').match(/\b([1-9][0-9]{5})\b/);
  return match ? match[1] : '';
}

export class ShadowfaxClient {
  private runtime: ShadowfaxRuntimeState;
  private bookingsByOrderId = new Map<string, ShadowfaxBookingStoreRecord>();
  private bookingsByAwb = new Map<string, ShadowfaxBookingStoreRecord>();
  private webhookLogs: ShadowfaxWebhookLog[] = [];
  private processedEventKeys = new Set<string>();
  private inFlightOrderIds = new Set<string>();
  private envSource: NodeJS.ProcessEnv;

  constructor(envSource: NodeJS.ProcessEnv = process.env) {
    this.envSource = envSource;
    const requestedDefault = parseEnvMode(envSource.SHADOWFAX_DEFAULT_ENV);
    this.runtime = {
      activeEnvironment: 'disabled',
      bareillyPilotApproved: false,
      lastConnectionCheckAt: null,
      lastConnectionOk: null,
      lastConnectionMessage: null,
      lastWebhookAt: null,
    };
    if (requestedDefault === 'production') {
      const readiness = this.getProductionReadiness();
      if (readiness.ready) {
        this.runtime.activeEnvironment = 'production';
      } else {
        // Never auto-activate Production without valid, separate credentials and paths
        this.runtime.activeEnvironment = 'disabled';
        this.runtime.lastConnectionOk = false;
        this.runtime.lastConnectionMessage = `Production auto-activation blocked: ${readiness.blockers.join(' ')}`;
      }
    } else if (requestedDefault === 'staging') {
      this.runtime.activeEnvironment = 'staging';
    }
  }

  getConfig(): ShadowfaxConfigSnapshot {
    const e = this.envSource;
    const safePath = (val: string | undefined) => {
      try {
        return normalizeRoutePath(val);
      } catch {
        return '';
      }
    };
    return {
      defaultEnvironment: parseEnvMode(e.SHADOWFAX_DEFAULT_ENV),
      activeEnvironment: this.runtime.activeEnvironment,
      bareillyPilotApproved: this.runtime.bareillyPilotApproved,
      stagingBaseUrl: (e.SHADOWFAX_STAGING_BASE_URL || DEFAULT_STAGING_HOST).trim(),
      prodBaseUrl: (e.SHADOWFAX_PROD_BASE_URL || DEFAULT_PROD_HOST).trim(),
      stagingToken: (e.SHADOWFAX_STAGING_API_TOKEN || '').trim(),
      prodToken: (e.SHADOWFAX_PROD_API_TOKEN || '').trim(),
      authHeaderPrefix: (e.SHADOWFAX_AUTH_HEADER_PREFIX || 'Token').trim() || 'Token',
      webhookSecret: (e.SHADOWFAX_WEBHOOK_SECRET || '').trim(),
      otpEnabled: String(e.SHADOWFAX_OTP_ENABLED || '').trim().toLowerCase() === 'true',
      paths: {
        serviceability: safePath(e.SHADOWFAX_SERVICEABILITY_PATH),
        quote: safePath(e.SHADOWFAX_QUOTE_PATH),
        createOrder: safePath(e.SHADOWFAX_CREATE_ORDER_PATH),
        trackOrder: safePath(e.SHADOWFAX_TRACK_ORDER_PATH),
        cancelOrder: safePath(e.SHADOWFAX_CANCEL_ORDER_PATH),
      },
    };
  }

  private getSecrets(cfg: ShadowfaxConfigSnapshot): string[] {
    return [cfg.stagingToken, cfg.prodToken, cfg.webhookSecret].filter(Boolean);
  }

  resolveActiveTarget(overrideEnv?: ShadowfaxLiveEnv):
    | { ok: true; env: ShadowfaxLiveEnv; baseUrl: string; token: string; authHeaderPrefix: string }
    | ShadowfaxErrorPayload {
    const cfg = this.getConfig();
    const chosen: ShadowfaxEnvMode = overrideEnv || cfg.activeEnvironment;
    if (chosen === 'disabled') {
      return {
        ok: false,
        code: 'SHADOWFAX_DISABLED',
        message: 'Shadowfax delivery integration is currently disabled by Admin. Please use Self Delivery.',
        retryable: false,
      };
    }
    const rawBase = chosen === 'production' ? cfg.prodBaseUrl : cfg.stagingBaseUrl;
    const fallback = chosen === 'production' ? DEFAULT_PROD_HOST : DEFAULT_STAGING_HOST;
    const validBase = validateShadowfaxBaseUrl(rawBase, fallback);
    if (!validBase.ok) {
      return {
        ok: false,
        code: 'INVALID_BASE_URL',
        message: validBase.error,
        retryable: false,
      };
    }
    const token = chosen === 'production' ? cfg.prodToken : cfg.stagingToken;
    if (!token) {
      const varName =
        chosen === 'production' ? 'SHADOWFAX_PROD_API_TOKEN' : 'SHADOWFAX_STAGING_API_TOKEN';
      return {
        ok: false,
        code: 'TOKEN_NOT_CONFIGURED',
        message: `${chosen === 'production' ? 'Production' : 'Staging'} API token is not set on the backend (${varName}).`,
        retryable: false,
      };
    }
    return {
      ok: true,
      env: chosen,
      baseUrl: validBase.url,
      token,
      authHeaderPrefix: cfg.authHeaderPrefix,
    };
  }

  getProductionReadiness() {
    const cfg = this.getConfig();
    const blockers: string[] = [];
    const prodBaseValid = validateShadowfaxBaseUrl(cfg.prodBaseUrl, DEFAULT_PROD_HOST);
    if (!prodBaseValid.ok) {
      blockers.push(`Invalid Production base URL: ${prodBaseValid.error}`);
    }
    if (!cfg.prodToken) {
      blockers.push('SHADOWFAX_PROD_API_TOKEN is missing on the backend server.');
    }
    const credentialsSeparated =
      !cfg.prodToken || !cfg.stagingToken || cfg.prodToken !== cfg.stagingToken;
    if (!credentialsSeparated) {
      blockers.push(
        'SHADOWFAX_PROD_API_TOKEN matches SHADOWFAX_STAGING_API_TOKEN. Use separate Staging and Production credentials.'
      );
    }
    const missingPaths: string[] = [];
    if (!cfg.paths.serviceability) missingPaths.push('SHADOWFAX_SERVICEABILITY_PATH');
    if (!cfg.paths.createOrder) missingPaths.push('SHADOWFAX_CREATE_ORDER_PATH');
    const requiredPathsReady = missingPaths.length === 0;
    if (!requiredPathsReady) {
      blockers.push(`Missing required endpoint path(s): ${missingPaths.join(', ')}.`);
    }
    return {
      ready: blockers.length === 0,
      prodBaseUrlValid: prodBaseValid.ok,
      credentialsSeparated,
      requiredPathsReady,
      blockers,
    };
  }

  updateRuntimeConfig(params: {
    activeEnvironment: ShadowfaxEnvMode;
    bareillyPilotApproved?: boolean;
    confirmProduction?: boolean;
  }): { ok: true; state: ShadowfaxRuntimeState } | { ok: false; error: string } {
    if (params.activeEnvironment === 'production') {
      const readiness = this.getProductionReadiness();
      const blockers = [...readiness.blockers];
      if (!params.confirmProduction) {
        blockers.push(
          'Check the Production & Bareilly approval confirmation box before activating Live mode.'
        );
      }
      if (blockers.length > 0) {
        return {
          ok: false,
          error: `Cannot activate Production (Live Riders): ${blockers.join(' ')}`,
        };
      }
    }
    this.runtime.activeEnvironment = params.activeEnvironment;
    if (typeof params.bareillyPilotApproved === 'boolean') {
      this.runtime.bareillyPilotApproved = params.bareillyPilotApproved;
    }
    return { ok: true, state: { ...this.runtime } };
  }

  getStatusOverview(webhookUrl: string, adminDbPersistent: boolean) {
    const cfg = this.getConfig();
    const prodBase = validateShadowfaxBaseUrl(cfg.prodBaseUrl, DEFAULT_PROD_HOST);
    const stageBase = validateShadowfaxBaseUrl(cfg.stagingBaseUrl, DEFAULT_STAGING_HOST);
    return {
      activeEnvironment: cfg.activeEnvironment,
      defaultEnvironment: cfg.defaultEnvironment,
      bareillyPilotApproved: cfg.bareillyPilotApproved,
      stagingHost: stageBase.ok ? stageBase.url : cfg.stagingBaseUrl,
      productionHost: prodBase.ok ? prodBase.url : cfg.prodBaseUrl,
      stagingTokenConfigured: Boolean(cfg.stagingToken),
      productionTokenConfigured: Boolean(cfg.prodToken),
      webhookSecretConfigured: Boolean(cfg.webhookSecret),
      webhookUrl,
      otpEnabled: cfg.otpEnabled,
      configuredPaths: {
        serviceability: Boolean(cfg.paths.serviceability),
        quote: Boolean(cfg.paths.quote),
        createOrder: Boolean(cfg.paths.createOrder),
        trackOrder: Boolean(cfg.paths.trackOrder),
        cancelOrder: Boolean(cfg.paths.cancelOrder),
      },
      productionReadiness: this.getProductionReadiness(),
      adminDbPersistent,
      lastConnectionCheckAt: this.runtime.lastConnectionCheckAt,
      lastConnectionOk: this.runtime.lastConnectionOk,
      lastConnectionMessage: this.runtime.lastConnectionMessage,
      lastWebhookAt: this.runtime.lastWebhookAt,
      recentWebhooks: this.webhookLogs.slice(0, 20),
      bookingsCount: this.bookingsByOrderId.size,
    };
  }

  listBookings(): ShadowfaxBookingStoreRecord[] {
    return Array.from(this.bookingsByOrderId.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
  }

  getBookingByOrderId(orderId: string): ShadowfaxBookingStoreRecord | null {
    return this.bookingsByOrderId.get(orderId) || null;
  }

  getBookingByAwb(awbNumber: string): ShadowfaxBookingStoreRecord | null {
    return this.bookingsByAwb.get(awbNumber) || null;
  }

  private saveBookingInMemory(rec: ShadowfaxBookingStoreRecord) {
    this.bookingsByOrderId.set(rec.orderId, rec);
    if (rec.awbNumber) {
      this.bookingsByAwb.set(rec.awbNumber, rec);
    }
    if (this.bookingsByOrderId.size > MAX_IN_MEMORY_BOOKINGS) {
      const oldestKey = this.bookingsByOrderId.keys().next().value;
      if (oldestKey) {
        const old = this.bookingsByOrderId.get(oldestKey);
        this.bookingsByOrderId.delete(oldestKey);
        if (old?.awbNumber) this.bookingsByAwb.delete(old.awbNumber);
      }
    }
  }

  private async persistBookingIfPossible(
    adminDb: Firestore | null,
    rec: ShadowfaxBookingStoreRecord
  ): Promise<boolean> {
    if (!adminDb) return false;
    try {
      await adminDb.collection('shadowfaxBookings').doc(rec.id).set(rec, { merge: true });
      await adminDb.collection('orders').doc(rec.orderId).set(
        {
          deliveryProvider: 'shadowfax',
          shadowfax: {
            environment: rec.environment,
            awbNumber: rec.awbNumber,
            bookingStatus: rec.bookingStatus,
            rawStatus: rec.rawStatus || '',
            quotedCharge: rec.quotedCharge,
            currency: 'INR',
            otpEnabled: rec.otpEnabled,
            riderName: rec.riderName || '',
            riderPhone: rec.riderPhone || '',
            trackingUrl: rec.trackingUrl || '',
            pickupAddress: rec.pickupAddress,
            dropAddress: rec.dropAddress,
            failureReason: rec.failureReason || '',
            lastSyncedAt: rec.updatedAt,
          },
        },
        { merge: true }
      );
      return true;
    } catch (err) {
      console.error('[Shadowfax Firestore Persist Warning]', err instanceof Error ? err.message : String(err));
      return false;
    }
  }

  private async requestJson(params: {
    method: 'GET' | 'POST' | 'PUT';
    path: string;
    body?: Record<string, unknown>;
    query?: Record<string, string>;
    overrideEnv?: ShadowfaxLiveEnv;
    fetchImpl?: typeof fetch;
  }): Promise<{ ok: true; env: ShadowfaxLiveEnv; data: Record<string, unknown> } | ShadowfaxErrorPayload> {
    const cfg = this.getConfig();
    const target = this.resolveActiveTarget(params.overrideEnv);
    if (!target.ok) return target;

    const url = new URL(joinShadowfaxUrl(target.baseUrl, params.path));
    if (params.query) {
      for (const [k, v] of Object.entries(params.query)) {
        if (v !== undefined && v !== '') url.searchParams.set(k, v);
      }
    }
    const safeEndpoint = `${params.method} ${url.pathname}`;
    const secrets = this.getSecrets(cfg);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SHADOWFAX_FETCH_TIMEOUT_MS);
    const fetcher = params.fetchImpl || fetch;

    try {
      const authHeaderValue =
        target.authHeaderPrefix.toUpperCase() === 'RAW'
          ? target.token
          : `${target.authHeaderPrefix} ${target.token}`;
      const resp = await fetcher(url.toString(), {
        method: params.method,
        headers: {
          Authorization: authHeaderValue,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: params.body ? JSON.stringify(params.body) : undefined,
        signal: controller.signal,
      });
      const contentType = resp.headers?.get?.('content-type') || '';
      const text = await resp.text();
      const htmlBody = isHtmlResponse(contentType, text);

      if (!resp.ok) {
        console.warn('[Shadowfax API]', {
          env: target.env,
          endpoint: safeEndpoint,
          status: resp.status,
          contentType: contentType.split(';')[0] || 'unknown',
          diagnostic: htmlBody
            ? summarizeHtmlDiagnostic(text, secrets)
            : redactShadowfaxSecrets(text.replace(/\s+/g, ' ').slice(0, 120), secrets),
        });
        return mapShadowfaxError(resp.status, text, secrets, {
          contentType,
          endpoint: safeEndpoint,
        });
      }

      if (htmlBody) {
        console.warn('[Shadowfax API]', {
          env: target.env,
          endpoint: safeEndpoint,
          status: resp.status,
          contentType: contentType.split(';')[0] || 'text/html',
          diagnostic: summarizeHtmlDiagnostic(text, secrets),
        });
        return {
          ok: false,
          code: 'PROVIDER_ERROR',
          message: `Shadowfax returned HTML instead of JSON (${safeEndpoint}) — verify the endpoint path and API token.`,
          retryable: false,
          upstreamStatus: resp.status,
          endpoint: safeEndpoint,
        };
      }

      const trimmed = text.trim();
      if (!trimmed) {
        return { ok: true, env: target.env, data: {} };
      }
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return { ok: true, env: target.env, data: { value: parsed } };
        }
        return { ok: true, env: target.env, data: parsed as Record<string, unknown> };
      } catch {
        console.warn('[Shadowfax API]', {
          env: target.env,
          endpoint: safeEndpoint,
          status: resp.status,
          diagnostic: 'Invalid JSON response body',
        });
        return {
          ok: false,
          code: 'PROVIDER_ERROR',
          message: `Shadowfax returned an invalid JSON response (${safeEndpoint}).`,
          retryable: false,
          upstreamStatus: resp.status,
          endpoint: safeEndpoint,
        };
      }
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        code: isAbort ? 'TIMEOUT' : 'PROVIDER_ERROR',
        message: isAbort
          ? 'Shadowfax API request timed out. Please retry or use Self Delivery.'
          : redactShadowfaxSecrets(
              err instanceof Error ? err.message : 'Unable to reach Shadowfax API.',
              secrets
            ),
        retryable: true,
        endpoint: safeEndpoint,
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  async testConnection(
    overrideEnv?: ShadowfaxLiveEnv,
    fetchImpl?: typeof fetch
  ): Promise<{ ok: boolean; environment: string; message: string; checkedAt: string; latencyMs?: number }> {
    const checkedAt = new Date().toISOString();
    const target = this.resolveActiveTarget(overrideEnv);
    if (!target.ok) {
      this.runtime.lastConnectionCheckAt = checkedAt;
      this.runtime.lastConnectionOk = false;
      this.runtime.lastConnectionMessage = target.message;
      return {
        ok: false,
        environment: overrideEnv || this.runtime.activeEnvironment,
        message: target.message,
        checkedAt,
      };
    }

    const cfg = this.getConfig();
    if (!cfg.paths.serviceability) {
      const msg = `${target.env === 'production' ? 'Production' : 'Staging'} token is configured on ${target.baseUrl}. Add SHADOWFAX_SERVICEABILITY_PATH from your SFX 360 API docs to run live endpoint pings.`;
      this.runtime.lastConnectionCheckAt = checkedAt;
      this.runtime.lastConnectionOk = true;
      this.runtime.lastConnectionMessage = msg;
      return { ok: true, environment: target.env, message: msg, checkedAt };
    }

    const start = Date.now();
    const res = await this.requestJson({
      method: 'GET',
      path: cfg.paths.serviceability,
      query: { service: 'hyperlocal', pincode: '243001' },
      overrideEnv: target.env,
      fetchImpl,
    });
    const latencyMs = Date.now() - start;
    this.runtime.lastConnectionCheckAt = checkedAt;
    if (!res.ok) {
      this.runtime.lastConnectionOk = false;
      this.runtime.lastConnectionMessage = res.message;
      return { ok: false, environment: target.env, message: res.message, checkedAt, latencyMs };
    }
    const msg = `Connected to Shadowfax ${target.env.toUpperCase()} (${latencyMs} ms).`;
    this.runtime.lastConnectionOk = true;
    this.runtime.lastConnectionMessage = msg;
    return { ok: true, environment: target.env, message: msg, checkedAt, latencyMs };
  }

  async checkServiceability(
    params: {
      pickupPincode: string;
      dropPincode: string;
      pickupLat?: number;
      pickupLng?: number;
      dropLat?: number;
      dropLng?: number;
      overrideEnv?: ShadowfaxLiveEnv;
    },
    fetchImpl?: typeof fetch
  ) {
    const target = this.resolveActiveTarget(params.overrideEnv);
    if (!target.ok) return target;
    const cfg = this.getConfig();
    if (!cfg.paths.serviceability) {
      return {
        ok: false as const,
        code: 'PATH_NOT_CONFIGURED' as const,
        message:
          'SHADOWFAX_SERVICEABILITY_PATH is not configured yet. Please paste the exact serviceability route from your Shadowfax 360 documentation before checking live Bareilly serviceability.',
        retryable: false,
      };
    }

    const query: Record<string, string> = {
      pickup_pincode: params.pickupPincode,
      delivery_pincode: params.dropPincode,
      pincode: params.dropPincode,
    };
    if (typeof params.pickupLat === 'number' && typeof params.pickupLng === 'number') {
      query.pickup_lat = String(params.pickupLat);
      query.pickup_lng = String(params.pickupLng);
    }
    if (typeof params.dropLat === 'number' && typeof params.dropLng === 'number') {
      query.drop_lat = String(params.dropLat);
      query.drop_lng = String(params.dropLng);
    }

    const res = await this.requestJson({
      method: 'GET',
      path: cfg.paths.serviceability,
      query,
      overrideEnv: params.overrideEnv,
      fetchImpl,
    });
    if (!res.ok) return res;

    const d = res.data;
    const explicitBool =
      typeof d.serviceable === 'boolean'
        ? d.serviceable
        : typeof d.is_serviceable === 'boolean'
          ? d.is_serviceable
          : typeof d.available === 'boolean'
            ? d.available
            : true;
    const quoteRaw = d.delivery_charge ?? d.estimated_charge ?? d.price ?? d.fare;
    const quotedCharge =
      quoteRaw !== undefined && Number.isFinite(Number(quoteRaw))
        ? Math.max(0, Math.round(Number(quoteRaw) * 100) / 100)
        : undefined;

    return {
      ok: true as const,
      environment: res.env,
      serviceable: explicitBool,
      quotedCharge,
      message: explicitBool
        ? 'Serviceability check passed.'
        : 'Location is currently not serviceable by Shadowfax.',
      raw: d,
    };
  }

  async getQuote(
    params: {
      pickupPincode: string;
      dropPincode: string;
      pickupLat?: number;
      pickupLng?: number;
      dropLat?: number;
      dropLng?: number;
      orderAmount: number;
      paymentMode: 'PREPAID' | 'COD';
    },
    fetchImpl?: typeof fetch
  ) {
    const svc = await this.checkServiceability(params, fetchImpl);
    if (!svc.ok) return svc;
    if (!svc.serviceable) {
      return {
        ok: false as const,
        code: 'UNSERVICEABLE' as const,
        message: 'Location is currently not serviceable by Shadowfax. Please use Self Delivery.',
        retryable: false,
      };
    }

    const cfg = this.getConfig();
    if (!cfg.paths.quote) {
      return {
        ok: true as const,
        environment: svc.environment,
        serviceable: true,
        quoteAvailable: svc.quotedCharge !== undefined,
        quotedCharge: svc.quotedCharge ?? 0,
        otpEnabled: cfg.otpEnabled,
        message:
          svc.quotedCharge !== undefined
            ? `Estimated Shadowfax charge: ₹${svc.quotedCharge}`
            : 'Serviceable. Live quote endpoint (SHADOWFAX_QUOTE_PATH) is not configured — confirm final charge in Shadowfax 360.',
      };
    }

    const quoteRes = await this.requestJson({
      method: 'POST',
      path: cfg.paths.quote,
      body: {
        pickup_pincode: params.pickupPincode,
        drop_pincode: params.dropPincode,
        pickup_lat: params.pickupLat,
        pickup_lng: params.pickupLng,
        drop_lat: params.dropLat,
        drop_lng: params.dropLng,
        order_value: params.orderAmount,
        payment_mode: params.paymentMode,
      },
      fetchImpl,
    });
    if (!quoteRes.ok) return quoteRes;
    const rawFee =
      quoteRes.data.delivery_charge ??
      quoteRes.data.total_charge ??
      quoteRes.data.estimated_charge ??
      quoteRes.data.price ??
      quoteRes.data.fare;
    const quotedCharge =
      rawFee !== undefined && Number.isFinite(Number(rawFee))
        ? Math.max(0, Math.round(Number(rawFee) * 100) / 100)
        : 0;

    return {
      ok: true as const,
      environment: quoteRes.env,
      serviceable: true,
      quoteAvailable: rawFee !== undefined && Number.isFinite(Number(rawFee)),
      quotedCharge,
      otpEnabled: cfg.otpEnabled,
      message: `Estimated Shadowfax delivery charge: ₹${quotedCharge}`,
    };
  }

  async createBooking(
    params: {
      orderId: string;
      shopId: string;
      shopName: string;
      retailerUid: string;
      customerUid: string;
      pickupContactName: string;
      pickupPhone: string;
      pickupAddress: string;
      pickupCity?: string;
      pickupState?: string;
      pickupPincode: string;
      pickupLat: number;
      pickupLng: number;
      dropName: string;
      dropPhone: string;
      dropAddress: string;
      dropCity?: string;
      dropState?: string;
      dropPincode: string;
      dropLat: number;
      dropLng: number;
      orderAmount: number;
      paymentMode: 'PREPAID' | 'COD';
      items: Array<{ name: string; quantity: number; price: number }>;
      quotedCharge?: number;
      adminDb?: Firestore | null;
    },
    fetchImpl?: typeof fetch
  ): Promise<{ ok: true; booking: ShadowfaxBookingStoreRecord; persistedToFirestore: boolean } | ShadowfaxErrorPayload> {
    const existing = this.bookingsByOrderId.get(params.orderId);
    if (existing && existing.bookingStatus !== 'cancelled' && existing.bookingStatus !== 'failed') {
      return {
        ok: false,
        code: 'DUPLICATE_BOOKING',
        message: `Order ${params.orderId} already has active Shadowfax AWB ${existing.awbNumber}.`,
        retryable: false,
      };
    }

    const target = this.resolveActiveTarget();
    if (!target.ok) return target;
    const cfg = this.getConfig();
    if (!cfg.paths.createOrder) {
      return {
        ok: false,
        code: 'PATH_NOT_CONFIGURED',
        message:
          'SHADOWFAX_CREATE_ORDER_PATH is not configured yet. Please add the exact order creation route from your Shadowfax 360 documentation before booking.',
        retryable: false,
      };
    }

    const payload = {
      order_details: {
        order_id: params.orderId,
        client_order_id: params.orderId,
        payment_mode: params.paymentMode,
        total_amount: params.orderAmount,
        cod_amount: params.paymentMode === 'COD' ? params.orderAmount : 0,
        otp_verification: cfg.otpEnabled,
        items: params.items.slice(0, 30).map((it) => ({
          item_name: it.name,
          quantity: Math.max(1, Math.round(it.quantity || 1)),
          item_price: Math.max(0, Number(it.price || 0)),
        })),
      },
      pickup_details: {
        store_id: params.shopId,
        name: params.shopName || params.pickupContactName,
        contact_name: params.pickupContactName,
        phone: params.pickupPhone,
        address_line_1: params.pickupAddress,
        city: params.pickupCity || 'Bareilly',
        state: params.pickupState || 'Uttar Pradesh',
        pincode: params.pickupPincode,
        country: 'IN',
        latitude: params.pickupLat,
        longitude: params.pickupLng,
      },
      drop_details: {
        name: params.dropName,
        phone: params.dropPhone,
        address_line_1: params.dropAddress,
        city: params.dropCity || 'Bareilly',
        state: params.dropState || 'Uttar Pradesh',
        pincode: params.dropPincode,
        country: 'IN',
        latitude: params.dropLat,
        longitude: params.dropLng,
      },
    };

    if (this.inFlightOrderIds.has(params.orderId)) {
      return {
        ok: false,
        code: 'DUPLICATE_BOOKING',
        message: `A Shadowfax booking request for order ${params.orderId} is already in progress. Please wait.`,
        retryable: false,
      };
    }
    this.inFlightOrderIds.add(params.orderId);
    let res: { ok: true; env: ShadowfaxLiveEnv; data: Record<string, unknown> } | ShadowfaxErrorPayload;
    try {
      res = await this.requestJson({
        method: 'POST',
        path: cfg.paths.createOrder,
        body: payload,
        fetchImpl,
      });
    } finally {
      this.inFlightOrderIds.delete(params.orderId);
    }
    if (!res.ok) return res;

    const d = res.data;
    const nested = (typeof d.data === 'object' && d.data !== null
      ? (d.data as Record<string, unknown>)
      : d) as Record<string, unknown>;
    const explicitFailure =
      d.success === false ||
      nested.success === false ||
      /^(?:error|failed|rejected)$/i.test(String(d.status || nested.status || ''));
    if (explicitFailure) {
      return {
        ok: false,
        code: 'PROVIDER_ERROR',
        message: redactShadowfaxSecrets(
          String(d.message || nested.message || d.error || 'Shadowfax rejected the booking request.'),
          this.getSecrets(cfg)
        ),
        retryable: false,
      };
    }

    const rawAwb = String(
      nested.awb_number ||
        nested.awb ||
        d.awb_number ||
        d.awb ||
        nested.sfx_order_id ||
        ''
    ).trim();
    const isValidAwb =
      rawAwb.length >= 3 && !/^(?:null|undefined|n\/a|none|false)$/i.test(rawAwb);
    if (!isValidAwb) {
      return {
        ok: false,
        code: 'PROVIDER_ERROR',
        message: 'Shadowfax did not confirm a valid AWB number. Order was NOT marked as booked.',
        retryable: false,
      };
    }
    const awb = rawAwb;

    const nowIso = new Date().toISOString();
    const rawCharge =
      nested.delivery_charge ?? nested.charge ?? d.delivery_charge ?? params.quotedCharge ?? 0;
    const booking: ShadowfaxBookingStoreRecord = {
      id: awb,
      orderId: params.orderId,
      shopId: params.shopId,
      shopName: params.shopName,
      retailerUid: params.retailerUid,
      customerUid: params.customerUid,
      environment: res.env,
      awbNumber: awb,
      bookingStatus: normalizeShadowfaxStatus(nested.status || d.status || 'requested'),
      rawStatus: String(nested.status || d.status || 'created'),
      quotedCharge: Math.max(0, Number(rawCharge || 0)),
      otpEnabled: cfg.otpEnabled,
      pickupAddress: params.pickupAddress,
      pickupPincode: params.pickupPincode,
      dropAddress: params.dropAddress,
      dropPincode: params.dropPincode,
      riderName: nested.rider_name ? String(nested.rider_name) : undefined,
      riderPhone: nested.rider_phone ? String(nested.rider_phone) : undefined,
      trackingUrl: sanitizeTrackingUrl(nested.tracking_url || d.tracking_url),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.saveBookingInMemory(booking);
    const persistedToFirestore = await this.persistBookingIfPossible(params.adminDb || null, booking);
    return { ok: true, booking, persistedToFirestore };
  }

  async trackOrder(
    params: { awbNumber: string; orderId?: string; adminDb?: Firestore | null },
    fetchImpl?: typeof fetch
  ): Promise<{ ok: true; booking: ShadowfaxBookingStoreRecord | null; raw?: Record<string, unknown> } | ShadowfaxErrorPayload> {
    const cached =
      this.bookingsByAwb.get(params.awbNumber) ||
      (params.orderId ? this.bookingsByOrderId.get(params.orderId) : undefined) ||
      null;

    const cfg = this.getConfig();
    if (!cfg.paths.trackOrder) {
      if (cached) return { ok: true, booking: cached };
      return {
        ok: false,
        code: 'PATH_NOT_CONFIGURED',
        message: 'SHADOWFAX_TRACK_ORDER_PATH is not configured yet.',
        retryable: false,
      };
    }

    const trackPath = cfg.paths.trackOrder.includes('{awb}')
      ? cfg.paths.trackOrder.replace('{awb}', encodeURIComponent(params.awbNumber))
      : cfg.paths.trackOrder;

    const res = await this.requestJson({
      method: 'GET',
      path: trackPath,
      query: cfg.paths.trackOrder.includes('{awb}')
        ? undefined
        : { awb_number: params.awbNumber, awb: params.awbNumber },
      overrideEnv: cached?.environment,
      fetchImpl,
    });
    if (!res.ok) {
      if (cached) return { ok: true, booking: cached };
      return res;
    }

    const d = res.data;
    const rawStatus = String(d.status || d.current_status || d.sub_status || cached?.rawStatus || '');
    const normalized = normalizeShadowfaxStatus(rawStatus);
    const updated: ShadowfaxBookingStoreRecord = {
      id: cached?.id || params.awbNumber,
      orderId: cached?.orderId || params.orderId || String(d.order_id || d.client_order_id || ''),
      shopId: cached?.shopId || '',
      shopName: cached?.shopName || '',
      retailerUid: cached?.retailerUid || '',
      customerUid: cached?.customerUid || '',
      environment: cached?.environment || res.env,
      awbNumber: params.awbNumber,
      bookingStatus: normalized,
      rawStatus,
      quotedCharge: cached?.quotedCharge ?? 0,
      finalCharge:
        d.final_charge !== undefined && Number.isFinite(Number(d.final_charge))
          ? Number(d.final_charge)
          : cached?.finalCharge,
      otpEnabled: cached?.otpEnabled ?? cfg.otpEnabled,
      pickupAddress: cached?.pickupAddress || '',
      dropAddress: cached?.dropAddress || '',
      riderName: d.rider_name ? String(d.rider_name) : cached?.riderName,
      riderPhone: d.rider_phone ? String(d.rider_phone) : cached?.riderPhone,
      liveLat:
        typeof d.rider_lat === 'number' && Number.isFinite(d.rider_lat) ? d.rider_lat : cached?.liveLat,
      liveLng:
        typeof d.rider_lng === 'number' && Number.isFinite(d.rider_lng) ? d.rider_lng : cached?.liveLng,
      trackingUrl: sanitizeTrackingUrl(d.tracking_url) || cached?.trackingUrl,
      lastWebhookAt: cached?.lastWebhookAt,
      createdAt: cached?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.saveBookingInMemory(updated);
    if (updated.orderId && params.adminDb) {
      await this.persistBookingIfPossible(params.adminDb, updated);
    }
    return { ok: true, booking: updated, raw: d };
  }

  async cancelBooking(
    params: { awbNumber: string; orderId: string; reason?: string; adminDb?: Firestore | null },
    fetchImpl?: typeof fetch
  ): Promise<{ ok: true; booking: ShadowfaxBookingStoreRecord } | ShadowfaxErrorPayload> {
    const cached = this.bookingsByAwb.get(params.awbNumber) || this.bookingsByOrderId.get(params.orderId);
    const target = this.resolveActiveTarget(cached?.environment);
    if (!target.ok) return target;
    const cfg = this.getConfig();
    if (!cfg.paths.cancelOrder) {
      return {
        ok: false,
        code: 'PATH_NOT_CONFIGURED',
        message: 'SHADOWFAX_CANCEL_ORDER_PATH is not configured yet.',
        retryable: false,
      };
    }

    const res = await this.requestJson({
      method: 'POST',
      path: cfg.paths.cancelOrder,
      body: {
        awb_number: params.awbNumber,
        order_id: params.orderId,
        reason: (params.reason || 'Cancelled by retailer').slice(0, 200),
      },
      overrideEnv: cached?.environment,
      fetchImpl,
    });
    if (!res.ok) return res;

    const updated: ShadowfaxBookingStoreRecord = {
      id: cached?.id || params.awbNumber,
      orderId: params.orderId,
      shopId: cached?.shopId || '',
      shopName: cached?.shopName || '',
      retailerUid: cached?.retailerUid || '',
      customerUid: cached?.customerUid || '',
      environment: cached?.environment || res.env,
      awbNumber: params.awbNumber,
      bookingStatus: 'cancelled',
      rawStatus: 'cancelled',
      quotedCharge: cached?.quotedCharge ?? 0,
      otpEnabled: cached?.otpEnabled ?? cfg.otpEnabled,
      pickupAddress: cached?.pickupAddress || '',
      dropAddress: cached?.dropAddress || '',
      failureReason: params.reason || 'Cancelled by retailer',
      createdAt: cached?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.saveBookingInMemory(updated);
    await this.persistBookingIfPossible(params.adminDb || null, updated);
    return { ok: true, booking: updated };
  }

  async handleWebhook(params: {
    body: Record<string, unknown>;
    rawBody: string;
    headerSecret?: string;
    headerSignature?: string;
    adminDb?: Firestore | null;
  }): Promise<{ ok: true; duplicate?: boolean; entry: ShadowfaxWebhookLog } | { ok: false; status: number; error: string }> {
    const cfg = this.getConfig();
    if (!cfg.webhookSecret) {
      return {
        ok: false,
        status: 503,
        error: 'SHADOWFAX_WEBHOOK_SECRET is not configured on the backend server.',
      };
    }

    const verified = verifyShadowfaxWebhookSecret({
      configuredSecret: cfg.webhookSecret,
      rawBody: params.rawBody,
      headerSecret: params.headerSecret,
      headerSignature: params.headerSignature,
    });
    if (!verified) {
      return { ok: false, status: 401, error: 'Invalid webhook signature or secret.' };
    }

    const b = params.body;
    const awbNumber = String(b.awb || b.awb_number || '').trim();
    const orderId = String(b.order_id || b.client_order_id || '').trim();
    const rawStatus = String(b.status || b.current_status || b.event || 'updated').trim();
    const eventTs = String(b.timestamp || b.event_time || '').trim();
    const dedupKey = `${awbNumber}|${orderId}|${rawStatus}|${eventTs}`;

    const normalizedStatus = normalizeShadowfaxStatus(rawStatus);
    const nowIso = new Date().toISOString();
    this.runtime.lastWebhookAt = nowIso;

    if (eventTs && this.processedEventKeys.has(dedupKey)) {
      return {
        ok: true,
        duplicate: true,
        entry: {
          id: crypto.randomUUID(),
          receivedAt: nowIso,
          awbNumber,
          orderId,
          rawStatus,
          normalizedStatus,
          verified: true,
          persistedToFirestore: false,
          note: 'Duplicate event ignored',
        },
      };
    }
    if (eventTs) {
      this.processedEventKeys.add(dedupKey);
      if (this.processedEventKeys.size > MAX_DEDUP_KEYS) {
        const first = this.processedEventKeys.values().next().value;
        if (first) this.processedEventKeys.delete(first);
      }
    }

    const existing =
      (awbNumber ? this.bookingsByAwb.get(awbNumber) : undefined) ||
      (orderId ? this.bookingsByOrderId.get(orderId) : undefined);

    let persisted = false;
    if (existing || awbNumber || orderId) {
      const updated: ShadowfaxBookingStoreRecord = {
        id: existing?.id || awbNumber || orderId,
        orderId: existing?.orderId || orderId,
        shopId: existing?.shopId || '',
        shopName: existing?.shopName || '',
        retailerUid: existing?.retailerUid || '',
        customerUid: existing?.customerUid || '',
        environment: existing?.environment || (cfg.activeEnvironment === 'production' ? 'production' : 'staging'),
        awbNumber: awbNumber || existing?.awbNumber || '',
        bookingStatus: normalizedStatus,
        rawStatus,
        quotedCharge: existing?.quotedCharge ?? 0,
        finalCharge: existing?.finalCharge,
        otpEnabled: existing?.otpEnabled ?? cfg.otpEnabled,
        pickupAddress: existing?.pickupAddress || '',
        dropAddress: existing?.dropAddress || '',
        riderName: b.rider_name ? String(b.rider_name) : existing?.riderName,
        riderPhone: b.rider_phone ? String(b.rider_phone) : existing?.riderPhone,
        liveLat: typeof b.rider_lat === 'number' && Number.isFinite(b.rider_lat) ? b.rider_lat : existing?.liveLat,
        liveLng: typeof b.rider_lng === 'number' && Number.isFinite(b.rider_lng) ? b.rider_lng : existing?.liveLng,
        trackingUrl: sanitizeTrackingUrl(b.tracking_url) || existing?.trackingUrl,
        lastWebhookAt: nowIso,
        failureReason:
          normalizedStatus === 'failed' || normalizedStatus === 'ndr'
            ? String(b.remarks || b.reason || '').slice(0, 200)
            : existing?.failureReason,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      this.saveBookingInMemory(updated);
      persisted = await this.persistBookingIfPossible(params.adminDb || null, updated);
    }

    const entry: ShadowfaxWebhookLog = {
      id: crypto.randomUUID(),
      receivedAt: nowIso,
      awbNumber,
      orderId,
      rawStatus,
      normalizedStatus,
      verified: true,
      persistedToFirestore: persisted,
      note: typeof b.remarks === 'string' ? b.remarks.slice(0, 140) : undefined,
    };
    this.webhookLogs.unshift(entry);
    if (this.webhookLogs.length > MAX_IN_MEMORY_WEBHOOKS) {
      this.webhookLogs.length = MAX_IN_MEMORY_WEBHOOKS;
    }
    return { ok: true, entry };
  }
}

export const defaultShadowfaxClient = new ShadowfaxClient();
