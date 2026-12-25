import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildShopWritePayload } from '../src/services/firestoreService';
import type { Shop } from '../src/types/opm';

function makeBaseShopInput(overrides: Partial<Omit<Shop, 'materials' | 'distanceKm' | 'mapCoords'>> = {}): Omit<Shop, 'materials' | 'distanceKm' | 'mapCoords'> {
  return {
    id: 'shop-1796562762919',
    ownerUid: 'phone_user_uid_12345',
    name: 'Shree Ganesh Building Store',
    handle: 'shree_ganesh_building_store',
    ownerName: 'Mahesh Kumar',
    shopType: 'Building Material',
    bio: 'Cement, Steel & Sand',
    verified: false,
    kycStatus: 'pending',
    rating: 5,
    reviewCount: 0,
    lat: 28.367,
    lng: 79.4304,
    address: 'Plot 14, Fatehganj West, Bareilly, Uttar Pradesh - 243501',
    villageLocality: 'Bhitura',
    town: 'Fatehganj West',
    city: 'Fatehganj West',
    tehsil: 'Meerganj',
    district: 'Bareilly',
    state: 'Uttar Pradesh',
    pincode: '243501',
    country: 'India',
    locationSource: 'gps',
    gstNumber: 'UNREG',
    panNumber: 'ABCDE1234F',
    upiId: 'mahesh@okaxis',
    contact: '+919837001122',
    inStock: true,
    coverageAreaKm: 15,
    deliveryBaseFee: 50,
    deliveryBaseKm: 5,
    deliveryExtraPerKm: 10,
    fare5Km: 50,
    fare10Km: 100,
    fare15Km: 150,
    rentalEnabled: true,
    minCharge: 50,
    maxCharge: 250,
    ...overrides,
  };
}

const SHOP_REQUIRED_KEYS = [
  'id', 'ownerUid', 'name', 'handle', 'ownerName', 'verified', 'kycStatus',
  'lat', 'lng', 'address', 'city', 'state', 'pincode', 'gstNumber',
  'contact', 'inStock', 'coverageAreaKm', 'fare5Km', 'fare10Km', 'fare15Km',
  'rentalEnabled', 'updatedAt',
];

const SHOP_ALLOWED_KEYS = new Set([
  'id', 'ownerUid', 'name', 'handle', 'ownerName', 'shopType', 'ownerPhoto', 'shopPhoto', 'bio',
  'verified', 'kycStatus', 'accountStatus', 'adminNote', 'rating', 'reviewCount', 'lat', 'lng',
  'address', 'villageLocality', 'town', 'city', 'tehsil', 'district', 'state', 'pincode', 'country',
  'locationSource', 'gstNumber', 'panNumber', 'upiId',
  'contact', 'inStock', 'coverageAreaKm', 'deliveryBaseFee', 'deliveryBaseKm',
  'deliveryExtraPerKm', 'fare5Km', 'fare10Km', 'fare15Km', 'rentalEnabled',
  'minCharge', 'maxCharge', 'loadingChargeEnabled', 'loadingCharge',
  'unloadingChargeEnabled', 'unloadingCharge', 'returnChargeEnabled',
  'returnCharge', 'createdAt', 'updatedAt',
]);

const SHOP_OWNER_MUTABLE_KEYS = new Set([
  'name', 'handle', 'ownerName', 'shopType', 'ownerPhoto', 'shopPhoto', 'bio',
  'lat', 'lng', 'address', 'villageLocality', 'town', 'city', 'tehsil',
  'district', 'state', 'pincode', 'country', 'locationSource', 'gstNumber',
  'panNumber', 'upiId', 'contact', 'inStock', 'coverageAreaKm',
  'deliveryBaseFee', 'deliveryBaseKm', 'deliveryExtraPerKm',
  'fare5Km', 'fare10Km', 'fare15Km', 'rentalEnabled',
  'minCharge', 'maxCharge', 'loadingChargeEnabled', 'loadingCharge',
  'unloadingChargeEnabled', 'unloadingCharge', 'returnChargeEnabled',
  'returnCharge', 'createdAt', 'updatedAt',
]);

test('1. Shop create payload satisfies all Firestore Security Rules schema & ownership constraints', () => {
  const uid = 'phoneAuthUid998877';
  const input = makeBaseShopInput({
    ownerUid: 'spoofed_other_uid', // Must be overridden by activeUid on create
    verified: true, // Must be forced to false on create (Pending Approval until Admin approves)
    kycStatus: 'verified', // Must be forced to pending on create
    gstNumber: 'NA', // Must normalize to 'UNREG' (>= 5 chars)
    name: 'राम ट्रेडर्स', // Non-ASCII shop name must produce valid ASCII handle
    handle: '',
  });

  const { safeShopId, body } = buildShopWritePayload(input, uid, true);
  assert.equal(safeShopId, 'shop-1796562762919');
  assert.match(safeShopId, /^[a-zA-Z0-9_\-]+$/);
  assert.equal(body.ownerUid, uid);
  assert.equal(body.verified, false);
  assert.equal(body.kycStatus, 'pending');
  assert.equal(body.accountStatus, 'active');
  assert.equal(body.gstNumber, 'UNREG');
  assert.match(String(body.handle), /^[a-zA-Z0-9_]{1,60}$/);
  assert.equal('adminNote' in body, false);

  for (const reqKey of SHOP_REQUIRED_KEYS) {
    assert.equal(reqKey in body, true, `Missing required shop key: ${reqKey}`);
  }
  for (const key of Object.keys(body)) {
    assert.equal(
      SHOP_ALLOWED_KEYS.has(key) || key === 'accountStatus',
      true,
      `Unexpected shop key: ${key}`
    );
  }
});

test('2. Shop update payload strips admin/immutable fields and blocks non-owner updates', () => {
  const uid = 'ownerUid_abc';
  const input = makeBaseShopInput({
    ownerUid: uid,
    verified: true,
    kycStatus: 'verified',
    city: 'Bareilly',
  });

  const { body } = buildShopWritePayload(input, uid, false);
  for (const immutable of ['id', 'ownerUid', 'verified', 'kycStatus', 'rating', 'reviewCount', 'accountStatus', 'adminNote']) {
    assert.equal(immutable in body, false, `Immutable field leaked into update payload: ${immutable}`);
  }
  for (const key of Object.keys(body)) {
    assert.equal(SHOP_OWNER_MUTABLE_KEYS.has(key), true, `Disallowed key in owner update: ${key}`);
  }

  assert.throws(
    () => buildShopWritePayload(makeBaseShopInput({ ownerUid: 'another_retailer_uid' }), uid, false),
    /Only the shop owner can update this shop/
  );
  assert.throws(
    () => buildShopWritePayload(input, '', true),
    /Authentication required/
  );
});

test('3. firestore.rules safely checks token fields for Phone Auth and enforces strict shop security', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.equal(/allow\s+read\s*,\s*write\s*:\s*if\s+true/.test(rules), false, 'Must never allow global read/write');
  assert.match(rules, /'email_verified' in request\.auth\.token/);
  assert.match(rules, /'email' in request\.auth\.token/);
  assert.match(rules, /'sign_in_provider' in request\.auth\.token\.firebase/);
  assert.match(rules, /incoming\(\)\.ownerUid == request\.auth\.uid/);
  assert.match(rules, /existing\(\)\.ownerUid == request\.auth\.uid/);
});

test('4. match /shops/{shopId} allow update separates Owner and Verified Admin branches safely', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const shopMatch = rules.match(/match \/shops\/\{shopId\} \{([\s\S]*?)\n      match \/materials\/\{materialId\}/);
  assert.ok(shopMatch, 'match /shops/{shopId} block must exist');
  const shopRules = shopMatch[1];

  const updateMatch = shopRules.match(/allow update:([\s\S]*?)\n      allow delete:/);
  assert.ok(updateMatch, 'allow update rule must exist on shops/{shopId}');
  const updateRule = updateMatch[1];

  // Common gate
  assert.match(updateRule, /isValidId\(shopId\)/);
  assert.match(updateRule, /isAuthenticatedUser\(\)/);
  assert.match(updateRule, /incoming\(\)\.updatedAt == request\.time/);

  // Owner branch checks ownership, validity, immutability, active status, and affectedKeys allowlist
  assert.match(updateRule, /\('ownerUid' in existing\(\)\)\s*&&\s*existing\(\)\.ownerUid == request\.auth\.uid/);
  assert.match(updateRule, /isValidShop\(incoming\(\)\)/);
  assert.match(updateRule, /'id' in existing\(\) \? incoming\(\)\.id == existing\(\)\.id : incoming\(\)\.id == shopId/);
  assert.match(updateRule, /!incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasAny\(\['id'\]\) \|\| !\('id' in existing\(\)\)/);
  assert.match(updateRule, /incoming\(\)\.ownerUid == existing\(\)\.ownerUid/);
  assert.match(updateRule, /incoming\(\)\.verified == existing\(\)\.verified/);
  assert.match(updateRule, /!\('accountStatus' in existing\(\)\) \|\| existing\(\)\.accountStatus == 'active'/);

  // Admin branch is decoupled from isValidShop(incoming()) so legacy docs can be repaired/moderated,
  // while still locking id to shopId and strictly allowlisting affectedKeys
  assert.match(updateRule, /isAdmin\(\)/);
  assert.match(updateRule, /!incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasAny\(\['id'\]\) \|\| incoming\(\)\.id == shopId/);
  assert.match(updateRule, /!incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasAny\(\['ownerUid'\]\) \|\| isValidId\(incoming\(\)\.ownerUid\)/);
  assert.match(updateRule, /!incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasAny\(\['verified'\]\) \|\| incoming\(\)\.verified is bool/);
  assert.match(updateRule, /!incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasAny\(\['kycStatus'\]\) \|\| incoming\(\)\.kycStatus in \['verified', 'pending', 'rejected'\]/);
  assert.match(updateRule, /!incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasAny\(\['accountStatus'\]\) \|\| incoming\(\)\.accountStatus in \['active', 'deactivated', 'suspended'\]/);
  assert.match(updateRule, /!incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasAny\(\['adminNote'\]\)/);
  assert.match(updateRule, /!incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasAny\(\['inStock'\]\) \|\| incoming\(\)\.inStock is bool/);

  // Ensure isValidShop is NOT placed before the Owner/Admin disjunction
  const ownerBranchIdx = updateRule.indexOf("('ownerUid' in existing())");
  const isValidShopIdx = updateRule.indexOf('isValidShop(incoming())');
  assert.ok(ownerBranchIdx > 0 && isValidShopIdx > ownerBranchIdx, 'isValidShop must live inside the Owner branch only');

  // Verify adminUpdateShopModeration, adminToggleShopKyc, updateShopCategory, and saveShop backfill legacy id/createdAt
  const adminSvc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/adminFirestoreService.ts'), 'utf8');
  assert.match(adminSvc, /import \{ isFirestoreTimestampLike \} from '\.\/firestoreService'/);
  assert.match(adminSvc, /if \(!existingData\.id\)\s*\{\s*updateBody\.id = safeShopId;/);
  assert.match(adminSvc, /if \(!isFirestoreTimestampLike\(existingData\.createdAt\)\)\s*\{\s*updateBody\.createdAt = serverTimestamp\(\);/);

  const fsSvc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/firestoreService.ts'), 'utf8');
  const idBackfills = fsSvc.match(/if \(!existingData\.id\)\s*\{\s*updateBody\.id = safeShopId;/g) || [];
  assert.ok(idBackfills.length >= 3, 'saveShop, adminToggleShopKyc, and updateShopCategory should backfill missing id');
});

test('5. Material write rules align approved/active shop checks with businessRoleGuards and preserve exact permission reasons', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.match(rules, /function isApprovedActiveShopDataForWrite\(shop\)/);
  assert.match(rules, /shop\.kycStatus\.trim\(\)\.lower\(\) in \['verified', 'approved'\]/);
  assert.match(rules, /shop\.kycStatus\.trim\(\)\.lower\(\) != 'rejected'/);
  assert.match(rules, /shop\.accountStatus == null/);
  assert.match(rules, /shop\.accountStatus\.trim\(\)\.lower\(\) == 'active'/);

  const matBlock = rules.match(/match \/materials\/\{materialId\} \{([\s\S]*?)\n      \}\n    \}/);
  assert.ok(matBlock, 'match /materials/{materialId} block must exist');
  const matWrites = matBlock[1];
  assert.equal(
    (matWrites.match(/isApprovedActiveShopDataForWrite\(get\(\/databases\/\$\(database\)\/documents\/shops\/\$\(shopId\)\)\.data\)/g) || []).length,
    3,
    'create, update, and delete under materials must use isApprovedActiveShopDataForWrite'
  );

  const firebaseSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/firebase.ts'), 'utf8');
  assert.match(firebaseSrc, /pending admin approval/);
  assert.match(firebaseSrc, /rejected by admin/);
  assert.match(firebaseSrc, /suspended by admin/);
  assert.match(firebaseSrc, /deactivated by admin/);
  assert.match(firebaseSrc, /blocked by admin/);
  assert.match(firebaseSrc, /shop status is approved\/active/);

  const fsSvc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/firestoreService.ts'), 'utf8');
  assert.match(fsSvc, /serverShopKycStatus/);
  assert.match(fsSvc, /serverShopAccountStatus/);
  assert.match(fsSvc, /Shop status is approved\/active but Firestore denied/);
});

test('6. Regression: exact shop-1798184724374 / mat-my2p2dhv-3-5651f4a21e41 CREATE rule evaluation & payload parity', async () => {
  const { buildMaterialWritePayload, validateMaterialPayloadAgainstRules } = await import(
    '../src/services/firestoreService'
  );
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  // Verify no conflicting CREATE match statements exist on materials
  const matMatches = rules.match(/match .*materials\/\{materialId\}/g) || [];
  assert.equal(matMatches.length, 2, 'Expected only collectionGroup read match + shops/materials match');
  const cgBlock = rules.match(/match \/\{path=\*\*\}\/materials\/\{materialId\} \{([\s\S]*?)\n    \}/);
  assert.ok(cgBlock);
  assert.equal(/allow\s+(create|write)/.test(cgBlock[1]), false, 'collectionGroup match must not define create/write');

  // Verify owner check precedes isAdmin() in allow create (avoids extra exists(admins) read)
  const createBlock = rules.match(/match \/materials\/\{materialId\}[\s\S]*?allow create:([\s\S]*?);/);
  assert.ok(createBlock);
  assert.ok(
    createBlock[1].indexOf('incoming().ownerUid == request.auth.uid') < createBlock[1].indexOf('isAdmin()'),
    'Owner branch must be evaluated before isAdmin() on material create'
  );
  assert.equal(/resource\.data|existing\(\)/.test(createBlock[1]), false, 'allow create must never reference resource.data/existing()');
  assert.match(createBlock[1], /incoming\(\)\.id == materialId/);
  assert.match(createBlock[1], /incoming\(\)\.shopId == shopId/);
  assert.match(createBlock[1], /incoming\(\)\.createdAt == request\.time/);
  assert.match(createBlock[1], /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rules, /data\.specifications\[0\]\.keys\(\)\.hasAll\(\['label', 'value'\]\)/);
  assert.match(rules, /data\.catalogPhotos\[0\]\.keys\(\)\.hasAll\(\['id', 'angleKey', 'label', 'url', 'approved'\]\)/);
  assert.match(rules, /data\.variants\[0\]\.keys\(\)\.hasAll\(\['id', 'label', 'saleRate', 'stock'\]\)/);

  // Mirror the exact CREATE rule evaluation for shop-1798184724374 / mat-my2p2dhv-3-5651f4a21e41
  const shopId = 'shop-1798184724374';
  const matId = 'mat-my2p2dhv-3-5651f4a21e41';
  const ownerUid = 'verifiedRetailerUid_001';
  const evalCreateRule = (params: {
    authUid: string | null;
    provider?: string;
    shopDoc: Record<string, unknown> | null;
    payload: Record<string, unknown>;
  }) => {
    if (!params.authUid || params.provider === 'anonymous') return { ok: false, reason: 'auth' };
    if (!params.shopDoc) return { ok: false, reason: 'shop_missing' };
    const issues = validateMaterialPayloadAgainstRules(params.payload, shopId, 'create');
    if (issues.length > 0) return { ok: false, reason: `isValidMaterial:${issues.join(',')}` };
    if (params.payload.id !== matId) return { ok: false, reason: 'id_mismatch' };
    if (params.payload.shopId !== shopId) return { ok: false, reason: 'shopId_mismatch' };
    if (params.payload.ownerUid !== params.authUid) return { ok: false, reason: 'payload_ownerUid' };
    if (params.shopDoc.ownerUid !== params.authUid) return { ok: false, reason: 'shop_ownerUid_exact' };
    const kyc = typeof params.shopDoc.kycStatus === 'string' ? params.shopDoc.kycStatus.trim().toLowerCase() : null;
    const approved =
      (kyc !== null && (kyc === 'verified' || kyc === 'approved')) || params.shopDoc.verified === true;
    const notRejected = kyc === null || kyc !== 'rejected';
    const acc = params.shopDoc.accountStatus;
    const active =
      acc === undefined ||
      acc === null ||
      (typeof acc === 'string' && (acc.trim() === '' || acc.trim().toLowerCase() === 'active'));
    if (!(approved && notRejected && active)) return { ok: false, reason: 'shop_status' };
    return { ok: true, reason: 'ok' };
  };

  const { payload } = buildMaterialWritePayload(
    {
      id: matId,
      shopId,
      ownerUid,
      type: 'Building Material',
      name: 'UltraTech Weather Plus Cement 50kg',
      company: 'UltraTech',
      brand: 'UltraTech',
      unit: 'Bag',
      purchaseRate: 350,
      saleRate: 395,
      basePrice: 395,
      gstAmount: 110.6,
      finalPrice: 505.6,
      gstMode: 'exclusive',
      gstInclusive: false,
      gstPercent: 28,
      stock: 40,
      listed: true,
      description: 'Premium PPC cement for all structural needs.',
      additionalInfo: 'BIS certified',
      deliveryAvailable: true,
      confirmedByRetailer: true,
      photoUrl: 'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/p.jpg?alt=media',
      photoUrls: ['https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/p.jpg?alt=media'],
      features: ['High durability'],
      specifications: [{ label: 'Weight', value: '50 kg', confirmed: true }],
      catalogPhotos: [
        {
          id: 'cp-1',
          angleKey: 'studio-front',
          label: 'Front View',
          url: 'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/p.jpg?alt=media',
          approved: true,
          sourceType: 'original-upload',
        },
      ],
      variants: [
        {
          id: 'var-1',
          label: '50kg Bag',
          saleRate: 395,
          basePrice: 395,
          gstAmount: 110.6,
          finalPrice: 505.6,
          stock: 40,
        },
      ],
    },
    'create',
    ownerUid
  );

  // Exact scenario from production diagnostic MUST pass
  assert.deepEqual(
    evalCreateRule({
      authUid: ownerUid,
      provider: 'google.com',
      shopDoc: { ownerUid, kycStatus: 'verified', verified: true, accountStatus: 'active' },
      payload,
    }),
    { ok: true, reason: 'ok' }
  );

  // Negative scenarios MUST fail
  assert.equal(
    evalCreateRule({
      authUid: ownerUid,
      shopDoc: { ownerUid: `${ownerUid} `, kycStatus: 'verified', verified: true, accountStatus: 'active' },
      payload,
    }).reason,
    'shop_ownerUid_exact',
    'Trailing whitespace in shop.ownerUid must be detected as exact-match mismatch'
  );
  assert.equal(
    evalCreateRule({
      authUid: ownerUid,
      shopDoc: { ownerUid, kycStatus: 'pending', verified: 'true', accountStatus: 'active' },
      payload,
    }).reason,
    'shop_status',
    'String "true" instead of boolean true must not pass verified == true'
  );
  assert.equal(
    evalCreateRule({
      authUid: 'otherUserUid',
      shopDoc: { ownerUid, kycStatus: 'verified', verified: true, accountStatus: 'active' },
      payload,
    }).reason,
    'payload_ownerUid'
  );
  assert.equal(
    evalCreateRule({
      authUid: ownerUid,
      shopDoc: { ownerUid, kycStatus: 'verified', verified: true, accountStatus: 'active' },
      payload: { ...payload, unexpectedField: 123 },
    }).ok,
    false
  );
  assert.equal(
    evalCreateRule({
      authUid: ownerUid,
      shopDoc: { ownerUid, kycStatus: 'verified', verified: true, accountStatus: 'active' },
      payload: { ...payload, shopId: 'other-shop' },
    }).ok,
    false
  );

  // Verify rawOwnerMatch & verified type diagnostic are exposed in firestoreService.ts
  const fsSvc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/firestoreService.ts'), 'utf8');
  assert.match(fsSvc, /rawOwnerMatch=/);
  assert.match(fsSvc, /verifiedType/);
});

test('7. Regression: shops/shop-1798202006242 update permissions for Admin, Verified Owner, Pending KYC Owner & Unauthorized User', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const shopMatch = rules.match(/match \/shops\/\{shopId\} \{([\s\S]*?)\n      match \/materials\/\{materialId\}/);
  assert.ok(shopMatch);
  const updateMatch = shopMatch[1].match(/allow update:([\s\S]*?)\n      allow delete:/);
  assert.ok(updateMatch);
  const updateRule = updateMatch[1];

  // Trusted Admin branch MUST precede Owner branch so Admin is never tripped by owner KYC/status or isValidShop()
  const adminIdx = updateRule.indexOf('isAdmin()');
  const ownerIdx = updateRule.indexOf("('ownerUid' in existing())");
  assert.ok(adminIdx > 0 && ownerIdx > adminIdx, 'isAdmin() branch must run before Owner branch on shops/{shopId} update');

  // Sensitive fields explicitly locked in Owner branch
  assert.match(
    updateRule,
    /!incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasAny\(\['ownerUid', 'verified', 'accountStatus', 'adminNote', 'rating', 'reviewCount'\]\)/
  );
  // Owner branch allows legacy missing verified doc safely while still locking verified
  assert.match(updateRule, /!\('verified' in existing\(\)\) \|\| incoming\(\)\.verified == existing\(\)\.verified/);

  // saveShop must NOT re-attach already-valid createdAt or kycStatus on owner update
  const fsSvc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/firestoreService.ts'), 'utf8');
  assert.equal(/updateBody\.createdAt = existingData\.createdAt;/.test(fsSvc), false, 'saveShop must omit unchanged createdAt');
  assert.equal(/updateBody\.kycStatus = existingData\.kycStatus;/.test(fsSvc), false, 'saveShop must omit unchanged kycStatus');

  // Rule mirror evaluator matching firestore.rules match /shops/{shopId} allow update
  const SHOP_ID = 'shop-1798202006242';
  const ADMIN_UID = 'WqmJSog1jPNEEsxg0AasYw2maG72';
  const ADMIN_EMAIL = 'aadeshmourya65@gmail.com';
  const OWNER_UID = 'retailerOwnerUid_7788';
  const OTHER_UID = 'otherUserUid_9900';

  const OWNER_ALLOWED_AFFECTED = new Set([
    'id', 'name', 'handle', 'ownerName', 'shopType', 'ownerPhoto', 'shopPhoto', 'bio',
    'lat', 'lng', 'address', 'villageLocality', 'town', 'city', 'tehsil',
    'district', 'state', 'pincode', 'country', 'locationSource', 'gstNumber',
    'panNumber', 'upiId', 'contact', 'inStock', 'coverageAreaKm',
    'deliveryBaseFee', 'deliveryBaseKm', 'deliveryExtraPerKm',
    'fare5Km', 'fare10Km', 'fare15Km', 'rentalEnabled',
    'minCharge', 'maxCharge', 'loadingChargeEnabled', 'loadingCharge',
    'unloadingChargeEnabled', 'unloadingCharge', 'returnChargeEnabled',
    'returnCharge', 'kycStatus', 'createdAt', 'updatedAt',
  ]);
  const ADMIN_ALLOWED_AFFECTED = new Set([
    ...SHOP_ALLOWED_KEYS,
  ]);
  const PROTECTED_OWNER_FIELDS = new Set([
    'ownerUid', 'ownerId', 'verified', 'accountStatus', 'adminNote',
    'approvalStatus', 'role', 'isAdmin', 'rating', 'reviewCount',
  ]);

  const evalShopUpdate = (params: {
    auth: { uid: string; email?: string; emailVerified?: boolean; provider?: string; inAdminsCol?: boolean; userRoleClaim?: string } | null;
    existingDoc: Record<string, unknown>;
    patch: Record<string, unknown>;
  }): { allowed: boolean; branch?: 'admin' | 'owner'; reason: string } => {
    if (!params.auth || !params.auth.uid || params.auth.provider === 'anonymous') {
      return { allowed: false, reason: 'unauthenticated' };
    }
    if (!/^[a-zA-Z0-9_\-]+$/.test(SHOP_ID)) return { allowed: false, reason: 'invalid_shop_id' };
    if (params.patch.updatedAt !== '__SERVER_TIME__') return { allowed: false, reason: 'updatedAt_must_be_server_time' };

    const incoming: Record<string, unknown> = { ...params.existingDoc, ...params.patch };
    const affectedKeys = Object.keys(params.patch).filter((k) => params.patch[k] !== params.existingDoc[k]);

    // Trusted Admin check: token-verified bootstrap email OR admins/{uid} doc (NEVER frontend role!)
    const isBootstrappedAdmin =
      params.auth.emailVerified === true &&
      typeof params.auth.email === 'string' &&
      params.auth.email.toLowerCase() === ADMIN_EMAIL;
    const isAdmin = isBootstrappedAdmin || params.auth.inAdminsCol === true;

    if (isAdmin) {
      if (affectedKeys.some((k) => !ADMIN_ALLOWED_AFFECTED.has(k))) return { allowed: false, reason: 'admin_disallowed_key' };
      if (affectedKeys.includes('id') && incoming.id !== SHOP_ID) return { allowed: false, reason: 'admin_id_mismatch' };
      if (affectedKeys.includes('verified') && typeof incoming.verified !== 'boolean') return { allowed: false, reason: 'admin_verified_type' };
      if (affectedKeys.includes('kycStatus') && !['verified', 'pending', 'rejected'].includes(String(incoming.kycStatus))) {
        return { allowed: false, reason: 'admin_kyc_enum' };
      }
      if (affectedKeys.includes('accountStatus') && !['active', 'deactivated', 'suspended'].includes(String(incoming.accountStatus))) {
        return { allowed: false, reason: 'admin_account_enum' };
      }
      if (affectedKeys.includes('adminNote') && (typeof incoming.adminNote !== 'string' || incoming.adminNote.length > 300)) {
        return { allowed: false, reason: 'admin_note_invalid' };
      }
      if (affectedKeys.includes('createdAt') && params.existingDoc.createdAt === '__TIMESTAMP__') {
        return { allowed: false, reason: 'admin_createdAt_immutable' };
      }
      return { allowed: true, branch: 'admin', reason: 'ok' };
    }

    // Owner branch
    if (params.existingDoc.ownerUid !== params.auth.uid) return { allowed: false, reason: 'not_owner_or_admin' };
    if ('accountStatus' in params.existingDoc && params.existingDoc.accountStatus !== 'active') {
      return { allowed: false, reason: 'owner_account_not_active' };
    }
    if (affectedKeys.some((k) => PROTECTED_OWNER_FIELDS.has(k))) return { allowed: false, reason: 'owner_protected_field' };
    if (affectedKeys.some((k) => !OWNER_ALLOWED_AFFECTED.has(k))) return { allowed: false, reason: 'owner_disallowed_key' };
    if ('verified' in params.existingDoc && incoming.verified !== params.existingDoc.verified) {
      return { allowed: false, reason: 'owner_verified_immutable' };
    }
    if ('kycStatus' in params.existingDoc && incoming.kycStatus !== params.existingDoc.kycStatus) {
      return { allowed: false, reason: 'owner_kyc_immutable' };
    }
    if (!('kycStatus' in params.existingDoc) && 'kycStatus' in params.patch) {
      const expected = params.existingDoc.verified === true ? 'verified' : 'pending';
      if (incoming.kycStatus !== expected) return { allowed: false, reason: 'owner_kyc_backfill_mismatch' };
    }
    if ('id' in params.existingDoc && affectedKeys.includes('id')) return { allowed: false, reason: 'owner_id_immutable' };
    return { allowed: true, branch: 'owner', reason: 'ok' };
  };

  const pendingShopDoc: Record<string, unknown> = {
    id: SHOP_ID,
    ownerUid: OWNER_UID,
    name: 'Shree Balaji Traders',
    verified: false,
    kycStatus: 'pending',
    accountStatus: 'active',
    inStock: false,
    createdAt: '__TIMESTAMP__',
  };
  const verifiedShopDoc: Record<string, unknown> = {
    ...pendingShopDoc,
    verified: true,
    kycStatus: 'verified',
    inStock: true,
  };
  const suspendedLegacyDoc: Record<string, unknown> = {
    ownerUid: OWNER_UID, // missing id, missing createdAt, missing kycStatus
    name: 'Legacy Shop',
    verified: false,
    accountStatus: 'suspended',
  };

  // 1. Authorized Admin (Google, verified email) can approve pending shop & repair/reactivate suspended legacy shop
  assert.deepEqual(
    evalShopUpdate({
      auth: { uid: ADMIN_UID, email: ADMIN_EMAIL, emailVerified: true, provider: 'google.com' },
      existingDoc: pendingShopDoc,
      patch: { verified: true, kycStatus: 'verified', accountStatus: 'active', inStock: true, adminNote: '', updatedAt: '__SERVER_TIME__' },
    }),
    { allowed: true, branch: 'admin', reason: 'ok' }
  );
  assert.deepEqual(
    evalShopUpdate({
      auth: { uid: ADMIN_UID, email: ADMIN_EMAIL, emailVerified: true, provider: 'google.com' },
      existingDoc: suspendedLegacyDoc,
      patch: { id: SHOP_ID, createdAt: '__SERVER_TIME__', verified: true, kycStatus: 'verified', accountStatus: 'active', inStock: true, adminNote: '', updatedAt: '__SERVER_TIME__' },
    }),
    { allowed: true, branch: 'admin', reason: 'ok' }
  );

  // Admin email with emailVerified: false MUST be denied
  assert.equal(
    evalShopUpdate({
      auth: { uid: ADMIN_UID, email: ADMIN_EMAIL, emailVerified: false, provider: 'google.com' },
      existingDoc: pendingShopDoc,
      patch: { verified: true, kycStatus: 'verified', updatedAt: '__SERVER_TIME__' },
    }).allowed,
    false
  );

  // 2. Verified Owner can update permitted shop profile fields, NOT sensitive fields
  assert.deepEqual(
    evalShopUpdate({
      auth: { uid: OWNER_UID, provider: 'phone' },
      existingDoc: verifiedShopDoc,
      patch: { name: 'Shree Balaji Building Mart', contact: '+919876543210', updatedAt: '__SERVER_TIME__' },
    }),
    { allowed: true, branch: 'owner', reason: 'ok' }
  );
  for (const sensitivePatch of [
    { ownerUid: OTHER_UID },
    { ownerId: OTHER_UID },
    { verified: false },
    { kycStatus: 'pending' },
    { accountStatus: 'suspended' },
    { adminNote: 'self-cleared' },
    { approvalStatus: 'approved' },
    { role: 'admin' },
    { isAdmin: true },
    { rating: 5 },
    { reviewCount: 999 },
  ]) {
    assert.equal(
      evalShopUpdate({
        auth: { uid: OWNER_UID, provider: 'phone' },
        existingDoc: verifiedShopDoc,
        patch: { ...sensitivePatch, updatedAt: '__SERVER_TIME__' },
      }).allowed,
      false,
      `Verified owner must NOT modify sensitive field: ${Object.keys(sensitivePatch).join(',')}`
    );
  }

  // 3. Pending KYC Owner can update own shop info, NOT self-approve
  assert.deepEqual(
    evalShopUpdate({
      auth: { uid: OWNER_UID, provider: 'phone' },
      existingDoc: pendingShopDoc,
      patch: { address: 'Plot 21, Main Road', city: 'Bareilly', updatedAt: '__SERVER_TIME__' },
    }),
    { allowed: true, branch: 'owner', reason: 'ok' }
  );
  assert.equal(
    evalShopUpdate({
      auth: { uid: OWNER_UID, provider: 'phone' },
      existingDoc: pendingShopDoc,
      patch: { verified: true, kycStatus: 'verified', updatedAt: '__SERVER_TIME__' },
    }).allowed,
    false
  );

  // 4. Unauthorized user (wrong UID / spoofed frontend role / anonymous / suspended owner) MUST be denied
  assert.equal(
    evalShopUpdate({
      auth: { uid: OTHER_UID, email: 'attacker@example.com', emailVerified: true, provider: 'google.com', userRoleClaim: 'admin' },
      existingDoc: pendingShopDoc,
      patch: { verified: true, updatedAt: '__SERVER_TIME__' },
    }).allowed,
    false
  );
  assert.equal(
    evalShopUpdate({
      auth: { uid: OWNER_UID, provider: 'anonymous' },
      existingDoc: verifiedShopDoc,
      patch: { name: 'Anon Edit', updatedAt: '__SERVER_TIME__' },
    }).allowed,
    false
  );
  assert.equal(
    evalShopUpdate({
      auth: { uid: OWNER_UID, provider: 'phone' },
      existingDoc: suspendedLegacyDoc,
      patch: { name: 'Suspended Edit', updatedAt: '__SERVER_TIME__' },
    }).allowed,
    false
  );
});



