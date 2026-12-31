import { getAuthHeader } from '../lib/firebase';
import { fetchApiJson } from '../utils/apiClient';
import type {
  Order,
  ShadowfaxBookingRecord,
  ShadowfaxEnvironment,
  ShadowfaxStatusOverview,
  Shop,
} from '../types/opm';

export interface ShadowfaxPublicStatus {
  enabled: boolean;
  environment: ShadowfaxEnvironment;
  otpEnabled: boolean;
  bareillyPilotApproved: boolean;
  tokenReady: boolean;
  quotePathReady: boolean;
  createPathReady: boolean;
}

export interface ShadowfaxQuoteResult {
  ok: boolean;
  environment?: 'staging' | 'production';
  serviceable?: boolean;
  quoteAvailable?: boolean;
  quotedCharge?: number;
  otpEnabled?: boolean;
  code?: string;
  endpoint?: string;
  message: string;
}

export interface ShadowfaxBookResult {
  ok: boolean;
  booking?: ShadowfaxBookingRecord;
  persistedToFirestore?: boolean;
  code?: string;
  endpoint?: string;
  message?: string;
  retryable?: boolean;
}

export async function fetchShadowfaxPublicStatus(): Promise<ShadowfaxPublicStatus | null> {
  const headers = await getAuthHeader();
  const { res, data } = await fetchApiJson<ShadowfaxPublicStatus>('/api/shadowfax/public-status', {
    headers,
    timeoutMs: 8000,
  });
  return res.ok && data ? data : null;
}

export async function fetchAdminShadowfaxStatus(): Promise<ShadowfaxStatusOverview> {
  const headers = await getAuthHeader();
  const { res, data } = await fetchApiJson<ShadowfaxStatusOverview & { error?: string }>(
    '/api/admin/shadowfax/status',
    { headers, timeoutMs: 10000 }
  );
  if (!res.ok || !data) {
    throw new Error(data?.error || 'Unable to load Shadowfax settings status.');
  }
  return data;
}

export async function updateAdminShadowfaxConfig(params: {
  activeEnvironment: ShadowfaxEnvironment;
  bareillyPilotApproved?: boolean;
  confirmProduction?: boolean;
}): Promise<ShadowfaxStatusOverview> {
  const headers = { ...(await getAuthHeader()), 'Content-Type': 'application/json' };
  const { res, data } = await fetchApiJson<{
    ok?: boolean;
    status?: ShadowfaxStatusOverview;
    error?: string;
  }>('/api/admin/shadowfax/config', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
    timeoutMs: 10000,
  });
  if (!res.ok || !data?.status) {
    throw new Error(data?.error || 'Unable to update Shadowfax environment.');
  }
  return data.status;
}

export async function testAdminShadowfaxConnection(environment?: 'staging' | 'production') {
  const headers = { ...(await getAuthHeader()), 'Content-Type': 'application/json' };
  const { data } = await fetchApiJson<{
    ok: boolean;
    environment: string;
    message: string;
    checkedAt: string;
    latencyMs?: number;
  }>('/api/admin/shadowfax/test-connection', {
    method: 'POST',
    headers,
    body: JSON.stringify({ environment }),
    timeoutMs: 15000,
  });
  return (
    data || {
      ok: false,
      environment: environment || 'disabled',
      message: 'No response from backend server.',
      checkedAt: new Date().toISOString(),
    }
  );
}

export async function checkAdminShadowfaxServiceability(params: {
  pickupPincode: string;
  dropPincode: string;
  environment?: 'staging' | 'production';
}) {
  const headers = { ...(await getAuthHeader()), 'Content-Type': 'application/json' };
  const { data } = await fetchApiJson<{
    ok: boolean;
    environment?: string;
    serviceable?: boolean;
    quotedCharge?: number;
    code?: string;
    message: string;
  }>('/api/admin/shadowfax/check-serviceability', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
    timeoutMs: 15000,
  });
  return (
    data || {
      ok: false,
      message: 'Serviceability request failed.',
    }
  );
}

export async function fetchAdminShadowfaxBookings(): Promise<ShadowfaxBookingRecord[]> {
  const headers = await getAuthHeader();
  const { res, data } = await fetchApiJson<{
    ok?: boolean;
    bookings?: ShadowfaxBookingRecord[];
    error?: string;
  }>('/api/admin/shadowfax/bookings', { headers, timeoutMs: 10000 });
  if (!res.ok) {
    throw new Error(data?.error || 'Unable to load Shadowfax bookings.');
  }
  return Array.isArray(data?.bookings) ? data.bookings : [];
}

function extractPin(text: string): string {
  const m = String(text || '').match(/\b([1-9][0-9]{5})\b/);
  return m ? m[1] : '';
}

export async function requestShadowfaxQuoteForOrder(
  order: Order,
  shop?: Shop | null
): Promise<ShadowfaxQuoteResult> {
  const pickupAddress = shop?.address || order.shopName;
  const pickupPincode = shop?.pincode || extractPin(pickupAddress);
  const dropPincode = extractPin(order.deliveryAddress);

  const headers = { ...(await getAuthHeader()), 'Content-Type': 'application/json' };
  const { data } = await fetchApiJson<ShadowfaxQuoteResult>('/api/shadowfax/quote', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      orderId: order.id,
      retailerUid: order.retailerUid,
      pickupAddress,
      pickupPincode,
      pickupLat: shop?.lat ?? order.shopLat,
      pickupLng: shop?.lng ?? order.shopLng,
      dropAddress: order.deliveryAddress,
      dropPincode,
      dropLat: order.customerLat,
      dropLng: order.customerLng,
      orderAmount: order.totalAmount,
      paymentMethod: order.paymentMethod,
    }),
    timeoutMs: 15000,
  });
  return data || { ok: false, message: 'Unable to fetch Shadowfax delivery quote.' };
}

export async function bookShadowfaxDeliveryForOrder(
  order: Order,
  shop: Shop | null | undefined,
  quotedCharge?: number
): Promise<ShadowfaxBookResult> {
  const pickupAddress = shop?.address || order.shopName;
  const pickupPincode = shop?.pincode || extractPin(pickupAddress);
  const dropPincode = extractPin(order.deliveryAddress);

  const headers = { ...(await getAuthHeader()), 'Content-Type': 'application/json' };
  const { data } = await fetchApiJson<ShadowfaxBookResult>('/api/shadowfax/book', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      orderId: order.id,
      shopId: order.shopId,
      shopName: shop?.name || order.shopName,
      retailerUid: order.retailerUid,
      customerUid: order.customerUid,
      pickupContactName: shop?.ownerName || shop?.name || order.shopName,
      pickupPhone: shop?.contact || order.deliveryPartnerPhone || '9999999999',
      pickupAddress,
      pickupCity: shop?.city || shop?.district || 'Bareilly',
      pickupState: shop?.state || 'Uttar Pradesh',
      pickupPincode,
      pickupLat: shop?.lat ?? order.shopLat,
      pickupLng: shop?.lng ?? order.shopLng,
      dropName: order.customerName,
      dropPhone: order.customerPhone || '9999999999',
      dropAddress: order.deliveryAddress,
      dropCity: order.buyerState ? undefined : 'Bareilly',
      dropState: order.buyerState || 'Uttar Pradesh',
      dropPincode,
      dropLat: order.customerLat,
      dropLng: order.customerLng,
      orderAmount: order.totalAmount,
      paymentMethod: order.paymentMethod,
      quotedCharge,
      items: order.items.map((it) => ({
        name: it.name,
        quantity: 1,
        price: it.finalAmount ?? it.amount,
      })),
    }),
    timeoutMs: 20000,
  });
  return data || { ok: false, message: 'Shadowfax booking request failed.' };
}

export async function refreshShadowfaxTracking(awbNumber: string, orderId?: string) {
  const headers = { ...(await getAuthHeader()), 'Content-Type': 'application/json' };
  const { data } = await fetchApiJson<{
    ok: boolean;
    booking?: ShadowfaxBookingRecord | null;
    message?: string;
    code?: string;
  }>('/api/shadowfax/track', {
    method: 'POST',
    headers,
    body: JSON.stringify({ awbNumber, orderId }),
    timeoutMs: 15000,
  });
  return data || { ok: false, message: 'Unable to refresh tracking status.' };
}

export async function cancelShadowfaxDelivery(
  awbNumber: string,
  orderId: string,
  reason?: string
) {
  const headers = { ...(await getAuthHeader()), 'Content-Type': 'application/json' };
  const { data } = await fetchApiJson<{
    ok: boolean;
    booking?: ShadowfaxBookingRecord;
    message?: string;
    code?: string;
  }>('/api/shadowfax/cancel', {
    method: 'POST',
    headers,
    body: JSON.stringify({ awbNumber, orderId, reason }),
    timeoutMs: 15000,
  });
  return data || { ok: false, message: 'Unable to cancel Shadowfax booking.' };
}
