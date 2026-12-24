import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { GoogleGenAI } from '@google/genai';
import { createApiApp, validateGeminiApiKeyValue } from '../server/apiApp';
import { lookupProductByBarcode } from '../server/barcodeLookupService';

async function startTempServer() {
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

test('POST /api/ai/autofill-product-by-name rejects unauthenticated requests with 401', async () => {
  const srv = await startTempServer();
  try {
    const res = await fetch(`${srv.baseUrl}/api/ai/autofill-product-by-name`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productName: 'Amul Taaza Milk 1 Litre', role: 'retailer' }),
    });
    assert.equal(res.status, 401);
  } finally {
    await srv.close();
  }
});

test('POST /api/ai/autofill-product-by-name is mounted and never crashes /api/health', async () => {
  const srv = await startTempServer();
  try {
    const health = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(health.status, 200);
    const json = (await health.json()) as {
      status?: string;
      ok?: boolean;
      diagnostics?: { ai?: { envVarName?: string; primaryModel?: string; status?: string } };
    };
    assert.equal(json.ok, true);
    assert.equal(json.diagnostics?.ai?.envVarName, 'GEMINI_API_KEY');
    assert.equal(json.diagnostics?.ai?.primaryModel, 'gemini-3.5-flash-lite');
  } finally {
    await srv.close();
  }
});

test('validateGeminiApiKeyValue rejects missing, placeholder, and malformed keys and accepts valid keys', () => {
  assert.deepEqual(validateGeminiApiKeyValue(''), { valid: false, key: '', status: 'missing' });
  assert.deepEqual(validateGeminiApiKeyValue(undefined), { valid: false, key: '', status: 'missing' });
  assert.deepEqual(validateGeminiApiKeyValue('MY_GEMINI_API_KEY'), {
    valid: false,
    key: '',
    status: 'placeholder',
  });
  assert.deepEqual(validateGeminiApiKeyValue('<paste-key-here>'), {
    valid: false,
    key: '',
    status: 'placeholder',
  });
  assert.deepEqual(validateGeminiApiKeyValue('short'), {
    valid: false,
    key: '',
    status: 'invalid_format',
  });
  assert.deepEqual(validateGeminiApiKeyValue('invalid key with spaces 123456'), {
    valid: false,
    key: '',
    status: 'invalid_format',
  });
  const ok = validateGeminiApiKeyValue('  GEMINI_API_KEY="AIzaTestDummyFormatKey1234567890"  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.status, 'configured');
  assert.equal(ok.key, 'AIzaTestDummyFormatKey1234567890');
});

test('/api/health updates aiConfigured dynamically when GEMINI_API_KEY changes at runtime', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const srv = await startTempServer();
  try {
    delete process.env.GEMINI_API_KEY;
    const hMissing = (await (await fetch(`${srv.baseUrl}/api/health`)).json()) as {
      aiConfigured?: boolean;
      diagnostics?: { ai?: { status?: string } };
    };
    assert.equal(hMissing.aiConfigured, false);
    assert.equal(hMissing.diagnostics?.ai?.status, 'missing');

    process.env.GEMINI_API_KEY = 'MY_GEMINI_API_KEY';
    const hPlaceholder = (await (await fetch(`${srv.baseUrl}/api/health`)).json()) as {
      aiConfigured?: boolean;
      diagnostics?: { ai?: { status?: string } };
    };
    assert.equal(hPlaceholder.aiConfigured, false);
    assert.equal(hPlaceholder.diagnostics?.ai?.status, 'placeholder');

    process.env.GEMINI_API_KEY = 'AIzaTestDynamicRuntimeKey1234567890';
    const hConfigured = (await (await fetch(`${srv.baseUrl}/api/health`)).json()) as {
      aiConfigured?: boolean;
      diagnostics?: { ai?: { status?: string } };
    };
    assert.equal(hConfigured.aiConfigured, true);
    assert.equal(hConfigured.diagnostics?.ai?.status, 'configured');
  } finally {
    if (prevKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevKey;
    }
    await srv.close();
  }
});

test('lookupProductByBarcode returns honest not-found for unknown barcode and validates short codes', async () => {
  const invalid = await lookupProductByBarcode({ barcode: '12' });
  assert.equal(invalid.found, false);
  assert.equal(invalid.source, 'validation');

  const unknown = await lookupProductByBarcode({ barcode: '9999999999991' });
  assert.equal(unknown.found, false);
  assert.equal(unknown.source, 'not-found');
  assert.equal(unknown.barcode, '9999999999991');
});

test('Firestore rules allowed-keys guard matches Retailer & Distributor Smart Auto-Fill save shapes', () => {
  // Allowed keys copied verbatim from firestore.rules isValidDistributorProduct
  const distributorAllowed = new Set([
    'id', 'distributorId', 'ownerUid', 'categoryId', 'categoryLabel',
    'name', 'brand', 'barcode', 'sku', 'barcodeFormat', 'unit', 'minOrderQty', 'wholesalePrice',
    'basePrice', 'gstAmount', 'finalPrice', 'gstMode', 'gstInclusive',
    'gstClassification', 'hsnCode',
    'stock', 'gstPercent', 'description', 'photoUrl', 'photoUrls',
    'bgMode', 'aiPhotoshootUsed', 'photoshootStatus',
    'listed', 'createdAt', 'updatedAt',
  ]);
  const sampleDistDoc = {
    id: 'wp-1',
    distributorId: 'dist-1',
    ownerUid: 'uid-1',
    categoryId: 'dairy',
    categoryLabel: 'Dairy & Milk Shop',
    name: 'Amul Taaza Toned Milk 1 Litre',
    brand: 'Amul',
    unit: 'Litre',
    minOrderQty: 10,
    wholesalePrice: 68,
    stock: 200,
    gstPercent: 0,
    description: 'UHT Toned Milk.\nWeight/Volume: 1 Litre · Manufacturer: GCMMF (Amul) · Origin: India',
    listed: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  for (const key of Object.keys(sampleDistDoc)) {
    assert.ok(distributorAllowed.has(key), `Distributor doc has disallowed key: ${key}`);
  }

  // Allowed keys from firestore.rules isValidMaterial
  const materialAllowed = new Set([
    'id', 'shopId', 'ownerUid', 'type', 'subcategory', 'name', 'company', 'brand', 'model',
    'barcode', 'sku', 'barcodeFormat', 'unit',
    'variant', 'color', 'material', 'size', 'weight', 'packagingDetails', 'additionalInfo', 'productSourceUrl',
    'quantityLabel', 'description',
    'features', 'specifications', 'aiDetectedCategory', 'fieldsRequiringConfirmation',
    'deliveryAvailable', 'aiAssisted', 'aiPhotoshootUsed', 'photoshootStatus', 'bgMode', 'confirmedByRetailer', 'searchKeywords',
    'mrp', 'purchaseRate', 'saleRate', 'basePrice', 'gstAmount', 'finalPrice',
    'gstMode', 'gstInclusive', 'gstClassification', 'hsnCode',
    'stock', 'gstPercent', 'listed', 'photoUrl', 'photoUrls', 'catalogPhotos', 'variants',
    'createdAt', 'updatedAt',
  ]);
  const sampleMaterialDoc = {
    id: 'mat-1',
    shopId: 'shop-1',
    ownerUid: 'uid-1',
    type: 'Dairy & Milk Shop',
    subcategory: 'Toned Milk',
    name: 'Amul Taaza Milk 1 Litre',
    company: 'Amul',
    brand: 'Amul',
    unit: 'Litre',
    weight: '1 Litre',
    packagingDetails: 'Tetra Pak',
    specifications: [
      { label: 'Manufacturer', value: 'GCMMF (Amul)', confirmed: false },
      { label: 'Country of Origin', value: 'India', confirmed: false },
    ],
    purchaseRate: 0,
    saleRate: 74,
    stock: 25,
    gstPercent: 0,
    listed: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  for (const key of Object.keys(sampleMaterialDoc)) {
    assert.ok(materialAllowed.has(key), `Material doc has disallowed key: ${key}`);
  }
  for (const spec of sampleMaterialDoc.specifications) {
    assert.deepEqual(Object.keys(spec).sort(), ['confirmed', 'label', 'value']);
  }
});

test('Live Gemini Smart Auto-Fill recognizes English, Hindi, typo, and rejects gibberish without inventing prices/barcodes', async (t) => {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    t.skip('GEMINI_API_KEY not set in environment');
    return;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const schema: Record<string, unknown> = {
    type: 'object',
    properties: {
      identified: { type: 'boolean' },
      productName: { type: 'string' },
      brand: { type: 'string' },
      category: { type: 'string' },
      weightOrVolume: { type: 'string' },
      unit: { type: 'string' },
      barcode: { type: 'string' },
      mrp: { type: 'number', nullable: true },
      sellingPrice: { type: 'number', nullable: true },
      manufacturer: { type: 'string' },
      countryOfOrigin: { type: 'string' },
    },
    required: ['identified', 'productName', 'brand', 'category', 'weightOrVolume', 'unit', 'barcode', 'manufacturer', 'countryOfOrigin'],
  };

  const runProbe = async (query: string) => {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: `User entered product name: "${query}"\nNo barcode supplied. Leave barcode as "".`,
      system_instruction:
        'Understand English, Hindi, Hinglish, and spelling mistakes for Indian products. Never invent barcode, MRP, or sellingPrice (return "" for barcode and null for mrp/sellingPrice). If input is gibberish or unrecognizable, set identified=false and leave uncertain fields as "".',
      generation_config: { thinking_level: 'minimal' },
      response_format: { type: 'text', mime_type: 'application/json', schema },
      store: false,
    });
    return JSON.parse((interaction.output_text || '{}').trim()) as Record<string, unknown>;
  };

  const en = await runProbe('Amul Taaza Milk 1 Litre');
  assert.equal(en.identified, true);
  assert.match(String(en.brand), /amul/i);
  assert.equal(en.barcode, '');
  assert.ok(en.mrp === null || en.mrp === undefined);
  assert.ok(en.sellingPrice === null || en.sellingPrice === undefined);

  const hi = await runProbe('अमूल ताज़ा दूध 1 लीटर');
  assert.equal(hi.identified, true);
  assert.match(String(hi.brand), /amul|अमूल/i);
  assert.equal(hi.barcode, '');

  const typo = await runProbe('Ultratek siment 50kg');
  assert.equal(typo.identified, true);
  assert.match(String(typo.brand), /ultratech/i);

  const unknown = await runProbe('zxqvblorp 99999 qwerty');
  assert.equal(unknown.identified, false);
});
