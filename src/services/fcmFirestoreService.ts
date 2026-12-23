import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  executeFirestoreWithRetry,
  formatFirestorePermissionError,
  getAuthHeader,
  handleFirestoreError,
  OperationType,
  subscribeResilientSnapshot,
} from '../lib/firebase';
import { fetchApiJson } from '../utils/apiClient';
import type {
  FcmPlatform,
  FcmPushDeliveryResult,
  FcmTokenRecord,
  UserRole,
} from '../types/opm';

const cleanString = (val: unknown, maxLen: number): string =>
  String(val ?? '').trim().slice(0, maxLen);

const cleanId = (val: string): string => {
  const sanitized = String(val || '').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return sanitized || `id_${Date.now()}`;
};

export function buildFcmTokenDocId(uid: string, deviceId: string): string {
  return cleanId(`${cleanId(uid)}_${cleanId(deviceId)}`);
}

export async function upsertFcmTokenRecord(params: {
  uid: string;
  deviceId: string;
  role: UserRole;
  token: string;
  platform: FcmPlatform;
  userName?: string;
  email?: string;
  userAgent?: string;
}): Promise<FcmTokenRecord> {
  const safeUid = cleanId(params.uid);
  const docId = buildFcmTokenDocId(safeUid, params.deviceId);
  const path = `fcmTokens/${docId}`;
  const docRef = doc(db, 'fcmTokens', docId);
  const cleanToken = cleanString(params.token, 512);
  const safeUserName = cleanString(params.userName || '', 100);
  const safeEmail = cleanString(params.email || '', 120);
  const safeUserAgent = cleanString(params.userAgent || '', 240);

  try {
    await executeFirestoreWithRetry(
      async () => {
        const existing = await getDoc(docRef);
        if (!existing.exists()) {
          const payload: Record<string, unknown> = {
            id: docId,
            uid: safeUid,
            role: params.role,
            token: cleanToken,
            platform: params.platform,
            active: true,
            lastRefreshedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (safeUserName) payload.userName = safeUserName;
          if (safeEmail) payload.email = safeEmail;
          if (safeUserAgent) payload.userAgent = safeUserAgent;
          await setDoc(docRef, payload);
        } else {
          const existingData = existing.data();
          const updatePayload: Record<string, unknown> = {
            role: params.role,
            token: cleanToken,
            platform: params.platform,
            active: true,
            lastRefreshedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (!existingData?.createdAt) {
            updatePayload.createdAt = serverTimestamp();
          }
          if (safeUserName) updatePayload.userName = safeUserName;
          if (safeEmail) updatePayload.email = safeEmail;
          if (safeUserAgent) updatePayload.userAgent = safeUserAgent;
          await updateDoc(docRef, updatePayload);
        }
      },
      {
        operationKey: `upsertFcmToken:${docId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 14000,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }

  return {
    id: docId,
    uid: safeUid,
    role: params.role,
    userName: safeUserName || undefined,
    email: safeEmail || undefined,
    token: cleanToken,
    platform: params.platform,
    userAgent: safeUserAgent || undefined,
    active: true,
    lastRefreshedLabel: 'Just now',
    updatedAtMs: Date.now(),
  };
}

export async function syncDeviceTokenToServerRegistry(record: FcmTokenRecord): Promise<void> {
  if (!auth.currentUser || !record?.token) return;
  try {
    const authHeaders = await getAuthHeader();
    if (!authHeaders.Authorization) return;
    await fetchApiJson('/api/fcm/register-device', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      timeoutMs: 8000,
      body: JSON.stringify({
        id: cleanId(record.id),
        role: record.role,
        token: cleanString(record.token, 512),
        platform: record.platform,
        userName: cleanString(record.userName || '', 100),
      }),
    });
  } catch (err) {
    console.warn('[OPM FCM] Server device registry sync warning:', err);
  }
}

export async function getMyFcmTokens(uid: string): Promise<FcmTokenRecord[]> {
  const safeUid = cleanId(uid);
  const path = 'fcmTokens';
  try {
    const q = query(collection(db, path), where('uid', '==', safeUid), limit(20));
    const snap = await executeFirestoreWithRetry(
      () => getDocs(q),
      {
        operationKey: `getMyFcmTokens:${safeUid}`,
        maxRetries: 3,
        timeoutMs: 12000,
      }
    );
    return snap.docs.map((d) => mapFcmDoc(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeToAllFcmTokensAdmin(
  onTokens: (tokens: FcmTokenRecord[]) => void,
  onError?: (errMsg: string) => void
): Unsubscribe {
  const path = 'fcmTokens';
  const q = query(collection(db, path), limit(250));
  return subscribeResilientSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapFcmDoc(d.id, d.data()))
        .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      onError?.('');
      onTokens(list);
    },
    (err) => {
      const msg = formatFirestorePermissionError(err);
      if (onError) onError(msg);
      else console.error('FCM admin listener error:', err);
    }
  );
}

export async function deleteFcmTokenRecord(docId: string): Promise<void> {
  const safeDocId = cleanId(docId);
  const path = `fcmTokens/${safeDocId}`;
  try {
    await executeFirestoreWithRetry(
      () => deleteDoc(doc(db, 'fcmTokens', safeDocId)),
      {
        operationKey: `deleteFcmToken:${safeDocId}`,
        requireAuth: true,
        confirmServerWrite: true,
        maxRetries: 3,
        timeoutMs: 12000,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deactivateOrDeleteFcmTokenOnSignOut(params: {
  uid: string;
  deviceId: string;
  token?: string | null;
}): Promise<void> {
  const safeUid = cleanId(params.uid);
  const docId = buildFcmTokenDocId(safeUid, params.deviceId);
  try {
    if (auth.currentUser) {
      const authHeaders = await getAuthHeader();
      if (authHeaders.Authorization) {
        await fetchApiJson('/api/fcm/unregister-device', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          timeoutMs: 4000,
          body: JSON.stringify({
            id: docId,
            token: params.token || undefined,
          }),
        }).catch(() => undefined);
      }
    }
  } catch {
    // Non-blocking unregister during sign-out
  }
  await deleteDoc(doc(db, 'fcmTokens', docId)).catch(() => undefined);
}

function mapFcmDoc(docId: string, data: Record<string, unknown>): FcmTokenRecord {
  const ts = (data.lastRefreshedAt || data.updatedAt) as
    | { toDate?: () => Date; toMillis?: () => number }
    | undefined;
  const ms = ts?.toMillis ? ts.toMillis() : 0;
  const roleVal = String(data.role || 'customer');
  const role: UserRole =
    roleVal === 'retailer' || roleVal === 'distributor' || roleVal === 'admin'
      ? roleVal
      : 'customer';
  const platVal = String(data.platform || 'web');
  const platform: FcmPlatform =
    platVal === 'android-pwa' || platVal === 'android-web' || platVal === 'ios-web'
      ? platVal
      : 'web';

  return {
    id: cleanId(String(data.id || docId)),
    uid: cleanId(String(data.uid || '')),
    role,
    userName: data.userName ? String(data.userName) : undefined,
    email: data.email ? String(data.email) : undefined,
    token: String(data.token || ''),
    platform,
    userAgent: data.userAgent ? String(data.userAgent) : undefined,
    active: Boolean(data.active),
    lastRefreshedLabel: ts?.toDate
      ? ts.toDate().toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Recently',
    updatedAtMs: ms,
  };
}

export async function dispatchOrderPushNotification(params: {
  recipientUid: string;
  recipientRole: UserRole;
  title: string;
  body: string;
  orderId?: string;
  shopId?: string;
  targetUrl?: string;
  imageUrl?: string;
  orderType?: 'customer_to_retailer' | 'retailer_to_distributor';
  senderName?: string;
  productName?: string;
  productQty?: string;
  productPrice?: number;
  totalAmount?: number;
  type: 'new_order' | 'status_update' | 'payment' | 'kyc' | 'complaint' | 'registration' | 'subscription' | 'test_push';
}): Promise<FcmPushDeliveryResult | null> {
  if (!auth.currentUser || !params.recipientUid) return null;
  try {
    const authHeaders = await getAuthHeader();
    if (!authHeaders.Authorization) return null;
    const safePushImg =
      typeof params.imageUrl === 'string' &&
      /^https:\/\//i.test(params.imageUrl.trim()) &&
      params.imageUrl.trim().length <= 1500
        ? params.imageUrl.trim()
        : undefined;
    const { res, data } = await fetchApiJson<FcmPushDeliveryResult>('/api/notifications/send-push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      timeoutMs: 12000,
      body: JSON.stringify({
        recipientUid: cleanId(params.recipientUid),
        recipientRole: params.recipientRole,
        title: cleanString(params.title, 120),
        body: cleanString(params.body, 300),
        orderId: params.orderId ? cleanId(params.orderId) : undefined,
        shopId: params.shopId ? cleanId(params.shopId) : undefined,
        targetUrl: params.targetUrl ? cleanString(params.targetUrl, 240) : undefined,
        imageUrl: safePushImg,
        orderType: params.orderType,
        senderName: params.senderName ? cleanString(params.senderName, 120) : undefined,
        productName: params.productName ? cleanString(params.productName, 140) : undefined,
        productQty: params.productQty ? cleanString(params.productQty, 60) : undefined,
        productPrice:
          typeof params.productPrice === 'number' && Number.isFinite(params.productPrice) && params.productPrice >= 0
            ? params.productPrice
            : undefined,
        totalAmount:
          typeof params.totalAmount === 'number' && Number.isFinite(params.totalAmount) && params.totalAmount >= 0
            ? params.totalAmount
            : undefined,
        type: params.type,
      }),
    });
    if (!res.ok) {
      return null;
    }
    return data ?? null;
  } catch (err) {
    console.warn('[OPM FCM] Push dispatch warning:', err);
    return null;
  }
}

export async function sendAdminTestPushNotification(params: {
  targetRole: UserRole | 'all';
  tokens: Array<{
    id?: string;
    uid: string;
    role: UserRole;
    userName?: string;
    token: string;
    platform: FcmPlatform;
  }>;
  title: string;
  body: string;
  orderId?: string;
  createInAppNotifications?: boolean;
}): Promise<FcmPushDeliveryResult> {
  if (!auth.currentUser) {
    throw new Error('Admin authentication required. Please sign in again.');
  }

  const nowIso = new Date().toISOString();
  const seenTokens = new Set<string>();
  const targets = params.tokens.filter((t) => {
    const cleanTok = String(t.token || '').trim();
    if (!t.uid || !cleanTok || seenTokens.has(cleanTok)) return false;
    seenTokens.add(cleanTok);
    return true;
  });

  if (targets.length === 0) {
    return {
      attempted: 0,
      successCount: 0,
      failureCount: 0,
      results: [],
      checkedAt: nowIso,
      iamOrCredentialError: 'No active FCM device tokens found in Firestore for the selected role.',
    };
  }

  const authHeaders = await getAuthHeader();
  if (!authHeaders.Authorization) {
    throw new Error('Admin Firebase ID token unavailable. Please sign in again.');
  }

  const safeOrderId = params.orderId ? cleanId(params.orderId) : `TEST_${Date.now()}`;
  const { data } = await fetchApiJson<FcmPushDeliveryResult & { error?: string }>(
    '/api/admin/notifications/test-push',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      timeoutMs: 15000,
      body: JSON.stringify({
        targetRole: params.targetRole,
        tokens: targets.slice(0, 100).map((t) => ({
          id: t.id ? cleanId(t.id) : undefined,
          uid: cleanId(t.uid),
          role: t.role,
          userName: t.userName ? cleanString(t.userName, 100) : undefined,
          platform: t.platform,
          token: cleanString(t.token, 512),
        })),
        title: cleanString(params.title, 120),
        body: cleanString(params.body, 300),
        orderId: safeOrderId,
      }),
    }
  );

  const deliveryResult: FcmPushDeliveryResult = {
    attempted: Number(data?.attempted ?? 0),
    successCount: Number(data?.successCount ?? 0),
    failureCount: Number(data?.failureCount ?? 0),
    iamOrCredentialError: data?.iamOrCredentialError || data?.error || undefined,
    results: Array.isArray(data?.results) ? data.results : [],
    checkedAt: data?.checkedAt || nowIso,
  };

  // Safely clean up invalid/expired tokens from Firestore when FCM explicitly reports them unregistered
  const invalidTokenKeys = new Set(
    deliveryResult.results
      .filter((r) => Boolean(r?.shouldRemoveToken))
      .map((r) => `${r.uid}:${r.role}:${r.tokenPreview}`)
  );
  const cleanupTargets = targets.filter((t) => {
    if (!t.id) return false;
    const masked = t.token.length <= 16 ? '***' : `${t.token.slice(0, 8)}…${t.token.slice(-8)}`;
    return invalidTokenKeys.has(`${cleanId(t.uid)}:${t.role}:${masked}`);
  });
  if (cleanupTargets.length > 0) {
    await Promise.all(
      cleanupTargets.map((t) =>
        t.id ? deleteDoc(doc(db, 'fcmTokens', cleanId(t.id))).catch(() => undefined) : Promise.resolve()
      )
    );
  }

  // Only log in-app bell feed entries for recipients whose real FCM push succeeded
  if (params.createInAppNotifications !== false && deliveryResult.successCount > 0) {
    const succeededUids = new Set<string>();
    for (const r of deliveryResult.results) {
      if (r.success && r.uid) succeededUids.add(cleanId(r.uid));
    }
    await Promise.all(
      Array.from(succeededUids).map(async (recipientUid) => {
        const notifId = cleanId(`notif_test_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
        try {
          await setDoc(doc(db, 'notifications', notifId), {
            id: notifId,
            recipientUid,
            senderUid: cleanId(auth.currentUser!.uid),
            orderId: safeOrderId,
            shopId: 'platform',
            title: cleanString(params.title, 118),
            body: cleanString(params.body, 295),
            type: 'test_push',
            read: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          console.warn('[OPM FCM] In-app test notification log warning:', err);
        }
      })
    );
  }

  return deliveryResult;
}
