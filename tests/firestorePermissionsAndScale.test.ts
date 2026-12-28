import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildMaterialWritePayload,
  generateUniqueDocId,
  validateMaterialPayloadAgainstRules,
} from '../src/services/firestoreService';
import { formatFirestorePermissionError } from '../src/lib/firebase';
import type { MaterialItem } from '../src/types/opm';

const MATERIAL_REQUIRED_KEYS = [
  'id',
  'shopId',
  'ownerUid',
  'type',
  'name',
  'company',
  'unit',
  'purchaseRate',
  'saleRate',
  'stock',
  'gstPercent',
  'listed',
  'createdAt',
  'updatedAt',
];

const MATERIAL_ALLOWED_KEYS = new Set([
  'id',
  'shopId',
  'ownerUid',
  'type',
  'subcategory',
  'name',
  'company',
  'brand',
  'model',
  'barcode',
  'sku',
  'barcodeFormat',
  'unit',
  'variant',
  'color',
  'material',
  'size',
  'weight',
  'packagingDetails',
  'additionalInfo',
  'productSourceUrl',
  'quantityLabel',
  'description',
  'features',
  'specifications',
  'aiDetectedCategory',
  'fieldsRequiringConfirmation',
  'deliveryAvailable',
  'aiAssisted',
  'aiPhotoshootUsed',
  'photoshootStatus',
  'bgMode',
  'confirmedByRetailer',
  'searchKeywords',
  'mrp',
  'purchaseRate',
  'saleRate',
  'basePrice',
  'gstAmount',
  'finalPrice',
  'gstMode',
  'gstInclusive',
  'gstClassification',
  'hsnCode',
  'stock',
  'gstPercent',
  'listed',
  'photoUrl',
  'photoUrls',
  'catalogPhotos',
  'variants',
  'createdAt',
  'updatedAt',
]);

const MATERIAL_UPDATE_ALLOWED_KEYS = new Set([
  'type',
  'subcategory',
  'name',
  'company',
  'brand',
  'model',
  'barcode',
  'sku',
  'barcodeFormat',
  'unit',
  'variant',
  'color',
  'material',
  'size',
  'weight',
  'packagingDetails',
  'additionalInfo',
  'productSourceUrl',
  'quantityLabel',
  'description',
  'features',
  'specifications',
  'aiDetectedCategory',
  'fieldsRequiringConfirmation',
  'deliveryAvailable',
  'aiAssisted',
  'aiPhotoshootUsed',
  'photoshootStatus',
  'bgMode',
  'confirmedByRetailer',
  'searchKeywords',
  'mrp',
  'purchaseRate',
  'saleRate',
  'basePrice',
  'gstAmount',
  'finalPrice',
  'gstMode',
  'gstInclusive',
  'gstClassification',
  'hsnCode',
  'stock',
  'gstPercent',
  'listed',
  'photoUrl',
  'photoUrls',
  'catalogPhotos',
  'variants',
  'ownerUid',
  'createdAt',
  'updatedAt',
]);

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

function makeBaseMaterial(overrides: Partial<MaterialItem> = {}): MaterialItem {
  return {
    id: 'mat-1797251658771-754',
    shopId: 'shop-1796637645658',
    ownerUid: 'WqmJSog1jPNEEsxg0AasYw2maG72',
    type: 'बिल्डिंग और कंस्ट्रक्शन सामग्री',
    subcategory: 'सीमेंट और कंक्रीट',
    name: 'अल्ट्राटेक वेदर प्लस सीमेंट ५० किलो बोरी',
    company: 'अल्ट्राटेक सीमेंट लिमिटेड',
    brand: 'UltraTech',
    model: 'Weather Plus 50KG',
    unit: 'किलोग्राम / बोरी',
    color: 'स्लेटी ग्रे',
    size: '५० किलोग्राम स्टैंडर्ड पैक',
    weight: '50 kg',
    packagingDetails: 'वाटरप्रूफ लैमिनेटेड बोरी पैकेजिंग निर्माण कार्य के लिए उपयुक्त',
    additionalInfo: 'आईएसआई प्रमाणित सीमेंट और ताज़ा बैच स्टॉक में उपलब्ध',
    purchaseRate: 360,
    saleRate: 410,
    basePrice: 320.31,
    gstAmount: 89.69,
    finalPrice: 410,
    gstMode: 'inclusive',
    gstInclusive: true,
    gstClassification: 'सीमेंट एवं निर्माण सामग्री (28% GST)',
    hsnCode: '252329',
    stock: 250,
    gstPercent: 28,
    listed: true,
    features: ['उच्च मजबूती और नमी रोधी फॉर्मूला'],
    specifications: [
      { label: 'ग्रेड एवं प्रकार', value: 'पीपीसी वेदर प्लस प्रीमियम ग्रेड', confirmed: true },
    ],
    variants: [
      {
        id: 'var-1',
        label: '५० किलो स्टैंडर्ड बोरी (होम डिलीवरी सहित)',
        saleRate: 410,
        basePrice: 320.31,
        gstAmount: 89.69,
        finalPrice: 410,
        stock: 250,
      },
    ],
    ...overrides,
  };
}

test('1. Owner create material payload matches firestore.rules & keeps Hindi UTF-8 byte limits safe', () => {
  const ownerUid = 'WqmJSog1jPNEEsxg0AasYw2maG72';
  const mat = makeBaseMaterial();
  const { safeShopId, safeMatId, payload } = buildMaterialWritePayload(mat, 'create', ownerUid);

  assert.equal(safeShopId, 'shop-1796637645658');
  assert.equal(safeMatId, 'mat-1797251658771-754');
  assert.equal(payload.ownerUid, ownerUid);
  assert.equal(payload.shopId, 'shop-1796637645658');

  for (const key of MATERIAL_REQUIRED_KEYS) {
    assert.equal(key in payload, true, `Missing required material key: ${key}`);
  }
  for (const key of Object.keys(payload)) {
    assert.equal(MATERIAL_ALLOWED_KEYS.has(key), true, `Disallowed material key on create: ${key}`);
  }

  assert.ok(utf8Bytes(String(payload.type)) <= 120);
  assert.ok(utf8Bytes(String(payload.unit)) <= 48);
  assert.ok(utf8Bytes(String(payload.name)) >= 2 && utf8Bytes(String(payload.name)) <= 240);
  assert.ok(utf8Bytes(String(payload.company)) <= 160);
  assert.ok(utf8Bytes(String(payload.gstClassification)) <= 200);
});

test('2. Unlimited scale (1,000 to 10,000+): unique doc IDs & zero artificial caps in pagination', () => {
  const generated = new Set<string>();
  for (let i = 0; i < 2500; i += 1) {
    const id = generateUniqueDocId('mat');
    assert.match(id, /^[a-zA-Z0-9_-]{8,96}$/);
    generated.add(id);
  }
  assert.equal(generated.size, 2500, 'All generated document IDs must be strictly unique');

  const fsServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8'
  );
  assert.equal(/Math\.min\([^)]*\b1000\b/.test(fsServiceSrc), false, 'Must not cap shop materials at 1000');
  assert.match(fsServiceSrc, /export async function fetchShopMaterialsPage/);
  assert.match(fsServiceSrc, /export async function fetchProjectsPage/);
  assert.match(fsServiceSrc, /startAfter\(/);
  assert.match(fsServiceSrc, /existingSnap\.exists\(\)/);
});

test('3. Owner edit and delete comply with firestore.rules update allow-list and legacy safety', () => {
  const ownerUid = 'WqmJSog1jPNEEsxg0AasYw2maG72';
  const mat = makeBaseMaterial({ saleRate: 425, stock: 120 });
  const { payload } = buildMaterialWritePayload(mat, 'update', ownerUid);

  for (const key of Object.keys(payload)) {
    assert.equal(
      MATERIAL_UPDATE_ALLOWED_KEYS.has(key),
      true,
      `Key "${key}" is not allowed in owner material update rules`
    );
  }
  assert.equal('id' in payload, false);
  assert.equal('shopId' in payload, false);

  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /allow delete: if isValidId\(shopId\)[\s\S]*isAuthenticatedUser\(\)[\s\S]*get\(\/databases\/\$\(database\)\/documents\/shops\/\$\(shopId\)\)\.data\.ownerUid == request\.auth\.uid/);
  assert.match(rules, /\(!\('ownerUid' in existing\(\)\) \|\| existing\(\)\.ownerUid == ''\)/);
});

test('4. Cross-shop unauthorized user / Shop B owner is strictly blocked in rules & client checks', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(
    rules,
    /allow create:[\s\S]*incoming\(\)\.ownerUid == request\.auth\.uid[\s\S]*get\(\/databases\/\$\(database\)\/documents\/shops\/\$\(shopId\)\)\.data\.ownerUid == request\.auth\.uid/
  );
  assert.match(
    rules,
    /allow update:[\s\S]*get\(\/databases\/\$\(database\)\/documents\/shops\/\$\(shopId\)\)\.data\.ownerUid == request\.auth\.uid/
  );

  const fsServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8'
  );
  assert.match(fsServiceSrc, /verifyAuthorizedShopOwnerForMaterialWrite/);
  assert.match(fsServiceSrc, /Only the owner of shop/);

  const permissionHint = formatFirestorePermissionError(
    new Error(
      JSON.stringify({
        error: 'FirebaseError: Missing or insufficient permissions.',
        operationType: 'create',
        path: 'shops/shop-1796637645658/materials/mat-1797251658771-754',
      })
    )
  );
  assert.match(permissionHint, /permission denied/i);
  assert.match(permissionHint, /try again/i);
});

test('5. Logged-out and anonymous users are blocked; pre-create getDoc checks are null-safe', () => {
  assert.throws(
    () => buildMaterialWritePayload(makeBaseMaterial(), 'create', ''),
    /Authenticated owner UID is required/
  );

  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.equal(/allow\s+read\s*,\s*write\s*:\s*if\s+true/.test(rules), false);
  assert.match(
    rules,
    /function isAuthenticatedUser\(\)[\s\S]*sign_in_provider != 'anonymous'/
  );
  assert.match(
    rules,
    /allow get: if isValidId\(shopId\) && isValidId\(materialId\) && isSignedIn\(\) && \([\s\S]*resource != null/
  );
});

test('6. Admin permissions and duplicate-submit / retry UI safeguards remain intact', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/\{path=\*\*\}\/materials\/\{materialId\}/);
  assert.match(rules, /allow get: if isValidId\(materialId\) && isAdmin\(\);/);
  assert.match(rules, /allow list: if isBootstrappedAdmin\(\);/);

  const formSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ProjectsAndMaterials.tsx'),
    'utf8'
  );
  assert.match(formSrc, /savingRef\.current/);
  assert.match(formSrc, /draftMaterialIdRef\.current/);
  assert.match(formSrc, /Retry Save/);
});

test('7. Root-cause regressions: case-insensitive admin email, ownerUid shop priority, and clean create stage isolation', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');
  assert.match(rules, /request\.auth\.token\.email\.lower\(\)\s*==\s*'aadeshmourya65@gmail\.com'/);
  assert.match(storageRules, /request\.auth\.token\.email\.lower\(\)\s*==\s*'aadeshmourya65@gmail\.com'/);

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(
    appSrc,
    /const myRetailerShop = useMemo\(\(\) => \{\s*if \(!authUser \|\| authUser\.isAnonymous\) return undefined;\s*const owned = pickPreferredOwnedShop\(shops, authUser\.uid, activeRetailerShopId\);/
  );
  assert.match(appSrc, /ownerUid=\{myRetailerShop\.ownerUid \|\| authUser\.uid\}/);

  const fsServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8'
  );
  assert.match(fsServiceSrc, /handleFirestoreError\(err,\s*OperationType\.GET,\s*`shops\/\$\{safeShopId\}`\)/);
  assert.match(fsServiceSrc, /await currentUser\.getIdToken\(true\)/);

  // Ensure addShopMaterial create path handles 12 inline fallback photos + variants cleanly inside rules bounds
  const inlineImg = `data:image/webp;base64,${'A'.repeat(1024)}`;
  const richMat = makeBaseMaterial({
    id: generateUniqueDocId('mat'),
    purchaseRate: 0,
    stock: 0,
    mrp: 500,
    photoUrl: inlineImg,
    photoUrls: Array.from({ length: 12 }, (_, idx) => `https://cdn.example.com/p-${idx}.webp`),
    photoshootStatus: 'studio-enhanced',
    bgMode: 'white',
    confirmedByRetailer: true,
    aiAssisted: true,
    aiPhotoshootUsed: true,
    searchKeywords: ['cement', 'ultratech', '50kg'],
  });
  const { payload } = buildMaterialWritePayload(richMat, 'create', richMat.ownerUid!);
  for (const key of MATERIAL_REQUIRED_KEYS) {
    assert.equal(key in payload, true);
  }
  for (const key of Object.keys(payload)) {
    assert.equal(MATERIAL_ALLOWED_KEYS.has(key), true, `Unexpected create payload key: ${key}`);
  }
});

test('8. Material payload handles 1-char Unicode names, catalogPhotos/variants bounds, and idempotent draft retry', () => {
  const ownerUid = 'WqmJSog1jPNEEsxg0AasYw2maG72';
  // Single Unicode code point (3 UTF-8 bytes) must be rejected cleanly before Firestore rule size() >= 2 rejects it
  assert.throws(
    () => buildMaterialWritePayload(makeBaseMaterial({ name: 'अ' }), 'create', ownerUid),
    /at least 2 characters/
  );

  // CatalogPhotos + variants with max optional fields must match firestore.rules nested hasOnly keys & bounds
  const richCatalogAndVariants = makeBaseMaterial({
    id: 'mat-mxq5ux62-1-d4f92e4c3c18',
    photoUrl: 'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/cover.webp?alt=media',
    photoUrls: [
      'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/cover.webp?alt=media',
    ],
    catalogPhotos: [
      {
        id: 'cp-1',
        angleKey: 'studio-front',
        label: 'Main Front Photo',
        url: 'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/cover.webp?alt=media',
        approved: true,
        sourceType: 'studio-enhanced',
      },
    ],
    variants: [
      {
        id: 'var-1',
        sku: 'SKU-UTC-50',
        label: '50 kg Grey Bag',
        color: 'Grey',
        size: '50kg',
        material: 'PPC',
        weight: '50 kg',
        purchaseRate: 350,
        saleRate: 410,
        basePrice: 320.31,
        gstAmount: 89.69,
        finalPrice: 410,
        stock: 100,
        photoUrl: 'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/var1.webp?alt=media',
        photoUrls: [
          'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/var1.webp?alt=media',
        ],
      },
    ],
  });
  const { payload } = buildMaterialWritePayload(richCatalogAndVariants, 'create', ownerUid);
  const catalogPhotos = payload.catalogPhotos as Array<Record<string, unknown>>;
  assert.equal(catalogPhotos.length, 1);
  assert.deepEqual(Object.keys(catalogPhotos[0]).sort(), [
    'angleKey',
    'approved',
    'id',
    'label',
    'sourceType',
    'url',
  ]);

  const variants = payload.variants as Array<Record<string, unknown>>;
  assert.equal(variants.length, 1);
  const allowedVariantKeys = new Set([
    'id', 'sku', 'label', 'color', 'size', 'ram', 'storage', 'material', 'weight',
    'purchaseRate', 'saleRate', 'basePrice', 'gstAmount', 'finalPrice', 'stock',
    'photoUrl', 'photoUrls',
  ]);
  for (const k of Object.keys(variants[0])) {
    assert.equal(allowedVariantKeys.has(k), true, `Disallowed variant key: ${k}`);
  }

  const fsServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8'
  );
  assert.match(fsServiceSrc, /switchToIdempotentUpdateIfExists/);
  assert.match(fsServiceSrc, /getDocFromServer\(shopRef\)/);

  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/materials\/\{materialId\}[\s\S]*allow update:[\s\S]*isAdmin\(\)\s*\|\|/);
});

test('9. Preflight rules validator passes for mat-mxres77e-1-2c1b98a9dc51 and catches schema violations', () => {
  const ownerUid = 'WqmJSog1jPNEEsxg0AasYw2maG72';
  const mat = makeBaseMaterial({
    id: 'mat-mxres77e-1-2c1b98a9dc51',
    shopId: 'shop-1796637645658',
    ownerUid,
  });

  const { safeShopId, payload: createPayload } = buildMaterialWritePayload(mat, 'create', ownerUid);
  assert.deepEqual(validateMaterialPayloadAgainstRules(createPayload, safeShopId, 'create'), []);

  const { payload: updatePayload } = buildMaterialWritePayload(mat, 'update', ownerUid);
  assert.deepEqual(validateMaterialPayloadAgainstRules(updatePayload, safeShopId, 'update'), []);

  const invalidPayload = { ...createPayload, unexpectedShadowField: true };
  const issues = validateMaterialPayloadAgainstRules(invalidPayload, safeShopId, 'create');
  assert.equal(issues.includes('disallowed key: unexpectedShadowField'), true);
});

test('10. Extended validator matches nested firestore.rules isValidMaterial checks and passes full Google-owner payload', () => {
  const ownerUid = 'pXiryHfbBYhPUb1MZuxtd0XYoz43';
  const shopId = 'shop-1798119831422';
  const matId = 'mat-my1m58e7-1-00e20fcc4667';
  const mat = makeBaseMaterial({
    id: matId,
    shopId,
    ownerUid,
    photoUrl: 'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/front.webp?alt=media',
    photoUrls: [
      'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/front.webp?alt=media',
    ],
    catalogPhotos: [
      {
        id: 'cp-1',
        angleKey: 'studio-front',
        label: 'Main Front Photo',
        url: 'https://firebasestorage.googleapis.com/v0/b/opg-marts.firebasestorage.app/o/front.webp?alt=media',
        approved: true,
        sourceType: 'studio-enhanced',
      },
    ],
    deliveryAvailable: true,
    aiAssisted: true,
    aiPhotoshootUsed: true,
    confirmedByRetailer: true,
    gstInclusive: true,
    searchKeywords: ['cement', 'ultratech', '50kg'],
    fieldsRequiringConfirmation: [],
  });

  const { safeShopId, payload } = buildMaterialWritePayload(mat, 'create', ownerUid);
  assert.deepEqual(validateMaterialPayloadAgainstRules(payload, safeShopId, 'create'), []);

  // Nested violations that older validator missed must now be caught before Firestore write
  assert.ok(
    validateMaterialPayloadAgainstRules({ ...payload, ownerUid: 'bad uid!' }, safeShopId, 'create').some((i) =>
      i.includes('ownerUid')
    )
  );
  assert.ok(
    validateMaterialPayloadAgainstRules(
      { ...payload, specifications: [{ label: 'Grade', value: 'PPC', extraKey: 'nope' }] },
      safeShopId,
      'create'
    ).some((i) => i.includes('specifications[0] disallowed key: extraKey'))
  );
  assert.ok(
    validateMaterialPayloadAgainstRules(
      { ...payload, catalogPhotos: [{ id: 'cp-1', angleKey: 'front', label: 'Main', url: 'https://x.com/a.jpg' }] },
      safeShopId,
      'create'
    ).some((i) => i.includes('catalogPhotos[0] missing required key: approved'))
  );
  assert.ok(
    validateMaterialPayloadAgainstRules(
      { ...payload, variants: [{ id: 'v1', label: '50kg', saleRate: -10, stock: 5 }] },
      safeShopId,
      'create'
    ).some((i) => i.includes('variants[0].saleRate invalid'))
  );
  assert.ok(
    validateMaterialPayloadAgainstRules(
      { ...payload, deliveryAvailable: 'yes' },
      safeShopId,
      'create'
    ).some((i) => i.includes('deliveryAvailable must be boolean'))
  );
  assert.ok(
    validateMaterialPayloadAgainstRules(
      { ...payload, features: ['ok', 'x'.repeat(300)] },
      safeShopId,
      'create'
    ).some((i) => i.includes('features[1] byte length'))
  );
  assert.ok(
    validateMaterialPayloadAgainstRules(
      { ...payload, photoUrls: Array.from({ length: 13 }, (_, i) => `https://x.com/${i}.jpg`) },
      safeShopId,
      'create'
    ).some((i) => i.includes('photoUrls length 13 exceeds 12'))
  );
});

test('11. Material idempotent update repairs legacy non-timestamp createdAt & tracks exact write op', () => {
  const fsServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8'
  );
  assert.match(
    fsServiceSrc,
    /updatePayload\.createdAt = isFirestoreTimestampLike\(existingData\.createdAt\)\s*\?\s*existingData\.createdAt\s*:\s*serverTimestamp\(\);/
  );
  assert.match(
    fsServiceSrc,
    /payload\.createdAt = isFirestoreTimestampLike\(existingData\.createdAt\)\s*\?\s*existingData\.createdAt\s*:\s*serverTimestamp\(\);/
  );
  assert.match(fsServiceSrc, /const trimmedExistingOwnerUid = String\(existingData\.ownerUid \|\| ''\)\.trim\(\);/);
  assert.match(fsServiceSrc, /validateMaterialPayloadAgainstRules\(updatePayload,\s*safeShopId,\s*'update'\)/);
  assert.match(fsServiceSrc, /handleFirestoreError\((err|errorToReport),\s*lastWriteOp,\s*path\);/);
  assert.match(fsServiceSrc, /ownerUidMatchesServerShop:/);
});

test('12. Material and distributor product update rules allow unitConfig and match schema keys strictly', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const fsServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8'
  );

  const extractList = (src: string, marker: string): string[] => {
    const i = src.indexOf(marker);
    assert.notEqual(i, -1, `Marker not found: ${marker}`);
    const start = src.indexOf('[', i);
    const stop = src.indexOf(']', start);
    return [...src.slice(start, stop).matchAll(/'([^']+)'/g)].map((m) => m[1]);
  };

  // Exact create & update key parity for shops/{shopId}/materials/{materialId}
  const matRuleCreate = new Set(extractList(rules.slice(rules.indexOf('isValidMaterial')), 'hasOnly('));
  const shopMatIdx = rules.indexOf('match /materials/{materialId}', rules.indexOf('match /shops/{shopId}'));
  const shopMatBlock = rules.slice(shopMatIdx, rules.indexOf('// Orders', shopMatIdx));
  const matRuleUpdate = new Set(extractList(shopMatBlock, 'affectedKeys().hasOnly('));
  const svcCreate = new Set(extractList(fsServiceSrc, 'MATERIAL_RULE_ALLOWED_KEYS = new Set'));
  const svcUpdate = new Set(extractList(fsServiceSrc, 'MATERIAL_RULE_UPDATE_ALLOWED_KEYS = new Set'));

  assert.deepEqual([...svcCreate].filter((k) => !matRuleCreate.has(k)), []);
  assert.deepEqual([...matRuleCreate].filter((k) => !svcCreate.has(k)), []);
  assert.deepEqual([...svcUpdate].filter((k) => !matRuleUpdate.has(k)), []);
  assert.deepEqual([...matRuleUpdate].filter((k) => !svcUpdate.has(k)), []);
  assert.equal(matRuleUpdate.has('unitConfig'), true);
  // id and shopId may only be backfilled on legacy docs where the field is missing;
  // whenever present they must remain strictly immutable.
  assert.equal(matRuleUpdate.has('id'), true);
  assert.equal(matRuleUpdate.has('shopId'), true);
  assert.match(shopMatBlock, /\('id' in existing\(\) \? incoming\(\)\.id == existing\(\)\.id : incoming\(\)\.id == materialId\)/);
  assert.match(shopMatBlock, /\('shopId' in existing\(\) \? incoming\(\)\.shopId == existing\(\)\.shopId : incoming\(\)\.shopId == shopId\)/);
  assert.match(shopMatBlock, /\(!incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasAny\(\['id'\]\) \|\| !\('id' in existing\(\)\)\)/);
  assert.match(shopMatBlock, /\(!incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasAny\(\['shopId'\]\) \|\| !\('shopId' in existing\(\)\)\)/);

  // Distributor product update rule must also allow unitConfig
  const distRuleCreate = new Set(extractList(rules.slice(rules.indexOf('isValidDistributorProduct')), 'hasOnly('));
  const distProdIdx = rules.indexOf('match /products/{productId}', rules.indexOf('match /distributors/{distributorId}'));
  const distProdBlock = rules.slice(distProdIdx, rules.indexOf('// Wholesale Orders', distProdIdx));
  const distRuleUpdate = new Set(extractList(distProdBlock, 'affectedKeys().hasOnly('));
  assert.deepEqual(
    [...distRuleCreate].filter((k) => !['id', 'distributorId', 'ownerUid'].includes(k) && !distRuleUpdate.has(k)),
    []
  );
  assert.equal(distRuleUpdate.has('unitConfig'), true);

  // Exact regression payload for reported live production document update
  const ownerUid = 'WqmJSog1jPNEEsxg0AasYw2maG72';
  const mat = makeBaseMaterial({
    id: 'mat-my2z8yef-4-da87885cc5dc',
    shopId: 'shop-1798202006242',
    ownerUid,
    unit: 'Kg',
    unitConfig: {
      purchaseUnit: 'Bag',
      stockUnit: 'Kg',
      sellingUnit: 'Kg',
      wholesaleUnit: 'Bag',
      retailUnit: 'Kg',
      conversions: { Bag: 50 },
      sellingUnits: [
        { id: 'su-1', unit: 'Bag', conversionFactor: 50, price: 380, channel: 'both' },
      ],
    },
  });
  const { safeShopId, payload } = buildMaterialWritePayload(mat, 'update', ownerUid);
  assert.equal('unitConfig' in payload, true);
  assert.deepEqual(validateMaterialPayloadAgainstRules(payload, safeShopId, 'update'), []);
  for (const k of Object.keys(payload)) {
    assert.equal(matRuleUpdate.has(k), true, `firestore.rules update missing key: ${k}`);
  }

  // Ownership & approval security guards remain strictly enforced
  assert.match(shopMatBlock, /get\(\/databases\/\$\(database\)\/documents\/shops\/\$\(shopId\)\)\.data\.ownerUid == request\.auth\.uid/);
  assert.match(shopMatBlock, /isApprovedActiveShopDataForWrite\(get\(\/databases\/\$\(database\)\/documents\/shops\/\$\(shopId\)\)\.data\)/);
  assert.equal(rules.includes('allow write: if true'), false);
  assert.equal(rules.includes('allow read, write: if true'), false);
});

test('13. Material update hardens legacy docs, plain-map createdAt, all 18 category unit configs, and diagnostic reporting', () => {
  const fsServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreService.ts'),
    'utf8'
  );
  const firebaseLibSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/firebase.ts'),
    'utf8'
  );

  // updateShopMaterial & switchToIdempotentUpdateIfExists guard plain-map createdAt and backfill missing id/shopId
  assert.match(fsServiceSrc, /if \(!trimmedExistingId\) updatePayload\.id = safeMatId;/);
  assert.match(fsServiceSrc, /if \(!trimmedExistingShopId\) updatePayload\.shopId = safeShopId;/);
  assert.match(fsServiceSrc, /if \(!existingId\) \{\s*payload\.id = safeMatId;\s*\}/);
  assert.match(fsServiceSrc, /if \(!existingShopId\) \{\s*payload\.shopId = safeShopId;\s*\}/);
  assert.match(fsServiceSrc, /typeof \(existingData\.createdAt as \{ toMillis\?: unknown \}\)\?\.toMillis !== 'function'/);
  assert.match(fsServiceSrc, /diagnoseMaterialUpdatePermissionDenial/);
  assert.match(firebaseLibSrc, /material update denied by firestore rules/);
  assert.match(firebaseLibSrc, /material create denied by firestore rules/);

  // New mat-my71ye3a-8-41243f3880f2 payload across all 18 business categories validates cleanly for create & update
  const ownerUid = 'ownerUid_12345';
  const shopId = 'shop-1798202006242';
  const matId = 'mat-my71ye3a-8-41243f3880f2';
  const categories = [
    'Grocery', 'Clothing', 'Building Material', 'Paint', 'Hardware & Sanitary',
    'Restaurant', 'Vegetables', 'Fruits', 'Electronics', 'Electrical', 'Mobile',
    'Footwear', 'Furniture', 'Medical', 'Stationery', 'Cosmetics', 'Dairy', 'Other',
  ];
  for (const cat of categories) {
    const item = makeBaseMaterial({
      id: matId,
      shopId,
      ownerUid,
      type: cat,
      name: `${cat} Test Item`,
      unit: cat === 'Paint' ? 'Litre' : cat === 'Footwear' ? 'Pair' : 'Piece',
      unitConfig: {
        purchaseUnit: 'Box',
        stockUnit: 'Piece',
        sellingUnit: 'Piece',
        wholesaleUnit: 'Box',
        retailUnit: 'Piece',
        conversions: { Box: 10 },
        sellingUnits: [{ id: 'su-1', unit: 'Box', conversionFactor: 10, price: 250, channel: 'both' }],
      },
    });
    const { payload: createPayload } = buildMaterialWritePayload(item, 'create', ownerUid);
    const { payload: updatePayload } = buildMaterialWritePayload(item, 'update', ownerUid);
    assert.deepEqual(validateMaterialPayloadAgainstRules(createPayload, shopId, 'create'), [], `create failed for ${cat}`);
    assert.deepEqual(validateMaterialPayloadAgainstRules(updatePayload, shopId, 'update'), [], `update failed for ${cat}`);
  }
});
