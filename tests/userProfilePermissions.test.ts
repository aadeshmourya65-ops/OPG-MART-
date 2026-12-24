import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertAuthorizedUserProfileUid,
  buildUserProfileUpdatePatch,
  isFirestoreTimestampLike,
  resolveSafeUserWriteRole,
} from '../src/services/firestoreService';

test('1. Auth UID and Firestore Document UID must strictly match (blocks anonymous & cross-user writes)', () => {
  assert.equal(
    assertAuthorizedUserProfileUid('uid_user_a', { uid: 'uid_user_a', isAnonymous: false }, false),
    'uid_user_a'
  );

  // Anonymous user blocked
  assert.throws(
    () => assertAuthorizedUserProfileUid('uid_anon', { uid: 'uid_anon', isAnonymous: true }, false),
    /Authentication required/i
  );

  // Logged-out user blocked
  assert.throws(
    () => assertAuthorizedUserProfileUid('uid_user_a', null, false),
    /Authentication required/i
  );

  // Cross-user write blocked for non-admin
  assert.throws(
    () => assertAuthorizedUserProfileUid('uid_user_b', { uid: 'uid_user_a', isAnonymous: false }, false),
    /permission-denied/i
  );

  // Verified admin allowed to manage target user doc
  assert.equal(
    assertAuthorizedUserProfileUid('uid_user_b', { uid: 'uid_admin', isAnonymous: false }, true),
    'uid_user_b'
  );
});

test('2. Safe role resolution allows valid registrations and blocks downgrades or privilege escalation', () => {
  // Customer Registration (new doc)
  assert.equal(
    resolveSafeUserWriteRole('customer', null, {
      hasOwnedShopLink: false,
      hasOwnedDistributorLink: false,
      isCreate: true,
    }),
    'customer'
  );

  // Retailer Registration (new doc WITH shopId)
  assert.equal(
    resolveSafeUserWriteRole('retailer', null, {
      hasOwnedShopLink: true,
      hasOwnedDistributorLink: false,
      isCreate: true,
    }),
    'retailer'
  );

  // Retailer request WITHOUT shopId safely falls back to customer (never triggers rules deny)
  assert.equal(
    resolveSafeUserWriteRole('retailer', null, {
      hasOwnedShopLink: false,
      hasOwnedDistributorLink: false,
      isCreate: true,
    }),
    'customer'
  );

  // Distributor Registration (new doc WITH distributorId)
  assert.equal(
    resolveSafeUserWriteRole('distributor', null, {
      hasOwnedShopLink: false,
      hasOwnedDistributorLink: true,
      isCreate: true,
    }),
    'distributor'
  );

  // Existing Customer upgrading to Retailer WITH shopId
  assert.equal(
    resolveSafeUserWriteRole('retailer', 'customer', {
      hasOwnedShopLink: true,
      hasOwnedDistributorLink: false,
      isCreate: false,
    }),
    'retailer'
  );

  // Existing Customer upgrading to Distributor WITH distributorId
  assert.equal(
    resolveSafeUserWriteRole('distributor', 'customer', {
      hasOwnedShopLink: false,
      hasOwnedDistributorLink: true,
      isCreate: false,
    }),
    'distributor'
  );

  // Existing Admin NEVER downgraded even when saving profile in Customer/Retailer/Distributor portal
  assert.equal(
    resolveSafeUserWriteRole('customer', 'admin', {
      hasOwnedShopLink: false,
      hasOwnedDistributorLink: false,
      isCreate: false,
    }),
    'admin'
  );

  // Existing Retailer NEVER downgraded to customer or flipped to distributor
  assert.equal(
    resolveSafeUserWriteRole('customer', 'retailer', {
      hasOwnedShopLink: false,
      hasOwnedDistributorLink: false,
      isCreate: false,
    }),
    'retailer'
  );
  assert.equal(
    resolveSafeUserWriteRole('distributor', 'retailer', {
      hasOwnedShopLink: true,
      hasOwnedDistributorLink: true,
      isCreate: false,
    }),
    'retailer'
  );

  // Existing Distributor NEVER downgraded to customer or flipped to retailer
  assert.equal(
    resolveSafeUserWriteRole('customer', 'distributor', {
      hasOwnedShopLink: false,
      hasOwnedDistributorLink: false,
      isCreate: false,
    }),
    'distributor'
  );
});

test('3. Timestamp detection and legacy user profile repair patch prevent permission-denied updates', () => {
  assert.equal(isFirestoreTimestampLike(null), false);
  assert.equal(isFirestoreTimestampLike('2025-01-01T00:00:00Z'), false);
  assert.equal(isFirestoreTimestampLike(1735689600000), false);
  assert.equal(isFirestoreTimestampLike({ seconds: 1735689600, nanoseconds: 0 }), true);
  assert.equal(isFirestoreTimestampLike({ toMillis: () => 1735689600000 }), true);

  // Repairs blank uid and non-timestamp createdAt while preserving existing retailer role and omitting untouched optional fields
  const patch = buildUserProfileUpdatePatch(
    'uid_ret_1',
    {
      role: 'customer',
      fullName: 'Ramesh Sharma',
      mobile: '9837001122',
      email: 'ramesh@example.com',
      lat: 28.367,
      lng: 79.4304,
      locationConfirmed: true,
    },
    {
      uid: '',
      role: 'retailer',
      shopId: 'shop-123',
      createdAt: '2025-01-01T00:00:00Z',
    },
    { safeLat: 28.367, safeLng: 79.4304, hasValidCoords: true }
  );

  assert.equal(patch.uid, 'uid_ret_1');
  assert.equal(patch.role, 'retailer');
  assert.ok(patch.createdAt, 'Non-timestamp createdAt must be repaired with serverTimestamp()');
  assert.equal('bankAccount' in patch, false, 'Partial update must not wipe bankAccount');
  assert.equal('accountStatus' in patch, false, 'User update must never touch accountStatus');
  assert.equal('adminNote' in patch, false, 'User update must never touch adminNote');

  // Valid existing uid and timestamp createdAt are left untouched
  const cleanPatch = buildUserProfileUpdatePatch(
    'uid_cust_1',
    {
      role: 'customer',
      fullName: 'Amit Kumar',
      mobile: '9837112233',
      email: 'amit@example.com',
      lat: 28.367,
      lng: 79.4304,
      locationConfirmed: true,
    },
    {
      uid: 'uid_cust_1',
      role: 'customer',
      createdAt: { seconds: 1735689600, nanoseconds: 0 },
    },
    { safeLat: 28.367, safeLng: 79.4304, hasValidCoords: true }
  );
  assert.equal('uid' in cleanPatch, false);
  assert.equal('createdAt' in cleanPatch, false);

  // Mismatched non-empty existing UID is strictly rejected
  assert.throws(
    () =>
      buildUserProfileUpdatePatch(
        'uid_user_a',
        {
          role: 'customer',
          fullName: 'Test',
          mobile: '9837000000',
          email: 'a@example.com',
          lat: 0,
          lng: 0,
          locationConfirmed: false,
        },
        {
          uid: 'uid_user_b',
          role: 'customer',
          createdAt: { seconds: 1735689600, nanoseconds: 0 },
        },
        { safeLat: 0, safeLng: 0, hasValidCoords: false }
      ),
    /permission-denied/i
  );
});

test('4. firestore.rules & storage.rules never allow open read/write and keep strict owner/admin boundaries', () => {
  const firestoreRules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');

  assert.doesNotMatch(
    firestoreRules,
    /allow\s+(read|write|get|list|create|update|delete)[^;]*:\s*if\s+true\b/
  );
  assert.doesNotMatch(
    storageRules,
    /allow\s+(read|write|get|list|create|update|delete)[^;]*:\s*if\s+true\b/
  );

  // Users collection allows owner repairing empty uid while blocking cross-user & admin escalation
  assert.match(
    firestoreRules,
    /match \/users\/\{userId\}[\s\S]*incoming\(\)\.uid == userId[\s\S]*existing\(\)\.uid == '' \|\| incoming\(\)\.uid == existing\(\)\.uid/
  );
  assert.match(
    firestoreRules,
    /match \/users\/\{userId\}[\s\S]*allow update:[\s\S]*request\.auth\.uid == userId[\s\S]*existing\(\)\.role != 'admin'[\s\S]*existing\(\)\.accountStatus == 'active'/
  );
  assert.match(
    firestoreRules,
    /match \/shops\/\{shopId\}[\s\S]*allow update:[\s\S]*existing\(\)\.ownerUid == request\.auth\.uid/
  );
  assert.match(
    firestoreRules,
    /match \/distributors\/\{distributorId\}[\s\S]*allow update:[\s\S]*existing\(\)\.ownerUid == request\.auth\.uid/
  );
});
