import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_BUSINESS_UNIT_CATEGORIES,
  MASTER_UNITS,
  UNIT_DUPLICATE_RESOLUTION_LOG,
  calculateSellingUnitPricing,
  calculateStockDeduction,
  canonicalizeUnitCode,
  computeInventoryBreakdown,
  convertQuantity,
  formatUnitConversionSummary,
  getDefaultUnitForCategory,
  getEffectiveProductSellingUnits,
  getMasterUnitLabel,
  getUnitsForCategory,
  isUnitValidForCategory,
  mergeDynamicMasterUnits,
  mergeUniqueUnits,
  resolveBusinessUnitCategory,
  sanitizeProductUnitConfig,
  sanitizeUnitConfigForCategory,
  searchUnits,
  setDynamicSellingUnits,
  suggestUnitsForOtherCategory,
  upsertDynamicSellingUnitLocal,
  validateCustomUnit,
} from '../src/utils/unitSystem';
import { buildCartItemForProduct, getCartLineKey } from '../src/utils/productVariants';
import { computeCustomerOrderGstSummary } from '../src/utils/gstCalculator';
import { buildOrderInvoiceHtml } from '../src/utils/invoice';
import { validateMaterialPayloadAgainstRules } from '../src/services/firestoreService';
import { sanitizeSellingUnitDocPayload } from '../src/services/unitFirestoreService';
import type { MaterialItem, Order } from '../src/types/opm';

test('Master unit library has zero duplicates across codes and covers exact 18 categories', () => {
  const seenCodes = new Set<string>();
  const seenNames = new Set<string>();
  for (const unit of MASTER_UNITS) {
    const codeKey = unit.code.toLowerCase();
    assert.equal(seenCodes.has(codeKey), false, `Duplicate code: ${unit.code}`);
    seenCodes.add(codeKey);

    const nameKey = unit.name.toLowerCase();
    assert.equal(seenNames.has(nameKey), false, `Duplicate name: ${unit.name}`);
    seenNames.add(nameKey);

    assert.ok(unit.nameHi && unit.nameHi.trim().length > 0, `Missing Hindi label for ${unit.code}`);
    assert.ok(unit.shortCode && unit.shortCode.trim().length > 0, `Missing shortCode for ${unit.code}`);
  }

  assert.equal(ALL_BUSINESS_UNIT_CATEGORIES.length, 18);
  assert.ok(UNIT_DUPLICATE_RESOLUTION_LOG.length >= 10);
  for (const cat of ALL_BUSINESS_UNIT_CATEGORIES) {
    const suggestions = getUnitsForCategory(cat);
    assert.ok(suggestions.length >= 5, `Category "${cat}" should have assigned units`);
  }
});

test('Every single one of the 18 categories contains its exact required canonical units', () => {
  const expectedByCategory: Record<string, string[]> = {
    Grocery: ['Kg', 'Gram', 'Milligram', 'Quintal', 'Ton', 'Litre', 'Millilitre', 'Packet', 'Pouch', 'Bag', 'Bottle', 'Jar', 'Box', 'Carton', 'Piece', 'Dozen', 'Bundle'],
    Clothing: ['Piece', 'Meter', 'Centimetre', 'Yard', 'Roll', 'Bundle', 'Set', 'Pair', 'Dozen', 'Packet', 'Box'],
    'Building Material': ['Bag', 'Piece', 'Kg', 'Quintal', 'Ton', 'Gram', 'Rod', 'Bar', 'Bundle', 'Meter', 'Feet', 'Rft', 'Inch', 'Millimetre', 'Sq.Ft', 'Sq.M', 'Cu.Ft', 'Cu.M', 'Sheet', 'Coil', 'Roll', 'Brick', 'Tile', 'Box', 'Packet', 'Load', 'Tractor Load', 'Truck Load'],
    Paint: ['Litre', 'Millilitre', 'Kg', 'Gram', 'Bucket', 'Tin', 'Can', 'Drum', 'Gallon', 'Bottle', 'Packet', 'Box', 'Pouch'],
    'Hardware & Sanitary': ['Piece', 'Set', 'Pair', 'Box', 'Packet', 'Kg', 'Gram', 'Meter', 'Feet', 'Inch', 'Bundle', 'Roll', 'Coil', 'Carton', 'Kit', 'Dozen'],
    Restaurant: ['Plate', 'Portion', 'Thali', 'Piece', 'Packet', 'Kg', 'Gram', 'Litre', 'Millilitre', 'Glass', 'Cup', 'Bottle', 'Serving'],
    Vegetables: ['Kg', 'Gram', 'Quintal', 'Ton', 'Piece', 'Dozen', 'Bunch', 'Bundle', 'Bag', 'Crate', 'Tray', 'Box'],
    Fruits: ['Kg', 'Gram', 'Quintal', 'Ton', 'Piece', 'Dozen', 'Bunch', 'Box', 'Crate', 'Tray', 'Carton'],
    Electronics: ['Piece', 'Set', 'Pair', 'Box', 'Packet', 'Kit', 'Carton', 'Dozen'],
    Electrical: ['Piece', 'Meter', 'Feet', 'Roll', 'Coil', 'Bundle', 'Box', 'Packet', 'Set', 'Pair', 'Kit', 'Drum', 'Panel', 'Board'],
    Mobile: ['Piece', 'Box', 'Packet', 'Set', 'Pair', 'Kit', 'Carton'],
    Footwear: ['Pair', 'Piece', 'Box', 'Carton', 'Set', 'Dozen'],
    Furniture: ['Piece', 'Set', 'Pair', 'Box', 'Kit', 'Packet'],
    Medical: ['Tablet', 'Capsule', 'Strip', 'Blister', 'Bottle', 'Syrup Bottle', 'Vial', 'Ampoule', 'Injection', 'Tube', 'Cream', 'Ointment', 'Drop', 'Sachet', 'Box', 'Packet', 'Piece', 'Pair', 'Kit', 'Medical Device Unit'],
    Stationery: ['Piece', 'Packet', 'Box', 'Bundle', 'Dozen', 'Ream', 'Set', 'Roll', 'Carton'],
    Cosmetics: ['Piece', 'Bottle', 'Jar', 'Tube', 'Sachet', 'Pouch', 'Packet', 'Box', 'Set', 'Kit', 'Dozen', 'Carton'],
    Dairy: ['Litre', 'Millilitre', 'Kg', 'Gram', 'Piece', 'Packet', 'Pouch', 'Bottle', 'Carton', 'Box', 'Tray', 'Tub'],
  };

  for (const [cat, requiredUnits] of Object.entries(expectedByCategory)) {
    const codes = new Set(getUnitsForCategory(cat).map((u) => u.code));
    for (const req of requiredUnits) {
      assert.ok(codes.has(req), `Category "${cat}" is missing required unit "${req}"`);
    }
  }

  // "Other" exposes the full searchable comprehensive master unit library
  const otherUnits = searchUnits('', { category: 'Other' });
  assert.equal(otherUnits.length, MASTER_UNITS.length);
});

test('Strict category isolation prevents unrelated units from leaking across categories', () => {
  const medicalUnits = new Set(searchUnits('', { category: 'Medical' }).map((u) => u.code));
  const forbiddenInMedical = ['Brick', 'Tile', 'Tractor Load', 'Truck Load', 'Rod', 'Bar', 'Sq.Ft', 'Cu.Ft', 'Brass', 'Trolley', 'Thali', 'Portion', 'Ream'];
  for (const u of forbiddenInMedical) {
    assert.equal(medicalUnits.has(u), false, `Medical must NEVER show Building Material/unrelated unit "${u}"`);
  }
  // Search inside Medical for "Brick" returns zero results
  assert.equal(searchUnits('Brick', { category: 'Medical' }).length, 0);

  const electricalUnits = new Set(searchUnits('', { category: 'Electrical' }).map((u) => u.code));
  const forbiddenInElectrical = ['Tablet', 'Capsule', 'Strip', 'Blister', 'Syrup Bottle', 'Injection', 'Cream', 'Ointment', 'Drop', 'Vial', 'Ampoule', 'Medical Device Unit', 'Thali'];
  for (const u of forbiddenInElectrical) {
    assert.equal(electricalUnits.has(u), false, `Electrical must NEVER show Medical/unrelated unit "${u}"`);
  }
  assert.equal(searchUnits('Tablet', { category: 'Electrical' }).length, 0);

  const buildingUnits = new Set(searchUnits('', { category: 'Building Material' }).map((u) => u.code));
  assert.ok(buildingUnits.has('Brick'));
  assert.ok(buildingUnits.has('Tractor Load'));
  assert.ok(buildingUnits.has('Truck Load'));
  assert.ok(buildingUnits.has('Cu.Ft'));
  assert.equal(buildingUnits.has('Tablet'), false);
  assert.equal(buildingUnits.has('Thali'), false);

  const footwearUnits = new Set(searchUnits('', { category: 'Footwear' }).map((u) => u.code));
  assert.equal(footwearUnits.has('Litre'), false);
  assert.equal(footwearUnits.has('Syrup Bottle'), false);
  assert.equal(footwearUnits.has('Brick'), false);

  // Separate Fruits vs Vegetables
  assert.equal(resolveBusinessUnitCategory('Vegetable Shop'), 'Vegetables');
  assert.equal(resolveBusinessUnitCategory('Fruit Shop'), 'Fruits');
  // Separate Electrical vs Electronics
  assert.equal(resolveBusinessUnitCategory('Electrical Wire & Switch Store'), 'Electrical');
  assert.equal(resolveBusinessUnitCategory('Electronics Appliances'), 'Electronics');
});

test('Alias normalization and mergeUniqueUnits prevent legacy and prompt duplicates', () => {
  assert.equal(canonicalizeUnitCode('Pcs'), 'Piece');
  assert.equal(canonicalizeUnitCode('pcs'), 'Piece');
  assert.equal(canonicalizeUnitCode('pc'), 'Piece');
  assert.equal(canonicalizeUnitCode('Unit'), 'Piece');
  assert.equal(canonicalizeUnitCode('kg'), 'Kg');
  assert.equal(canonicalizeUnitCode('KG'), 'Kg');
  assert.equal(canonicalizeUnitCode('Pack'), 'Packet');
  assert.equal(canonicalizeUnitCode('pkt'), 'Packet');
  assert.equal(canonicalizeUnitCode('Metric Ton'), 'Ton');
  assert.equal(canonicalizeUnitCode('Centimeter'), 'Centimetre');
  assert.equal(canonicalizeUnitCode('Millimeter'), 'Millimetre');
  assert.equal(canonicalizeUnitCode('Running Feet'), 'Rft');
  assert.equal(canonicalizeUnitCode('Square Feet'), 'Sq.Ft');
  assert.equal(canonicalizeUnitCode('Square Meter'), 'Sq.M');
  assert.equal(canonicalizeUnitCode('Cubic Feet'), 'Cu.Ft');
  assert.equal(canonicalizeUnitCode('Cubic Meter'), 'Cu.M');
  assert.equal(canonicalizeUnitCode('ltr'), 'Litre');
  assert.equal(canonicalizeUnitCode('gm'), 'Gram');
  assert.equal(canonicalizeUnitCode('cft'), 'Cu.Ft');
  assert.equal(canonicalizeUnitCode('sqft'), 'Sq.Ft');
  assert.equal(canonicalizeUnitCode('qtl'), 'Quintal');
  assert.equal(canonicalizeUnitCode('mt'), 'Ton');
  assert.equal(canonicalizeUnitCode('tab'), 'Tablet');
  assert.equal(canonicalizeUnitCode('cap'), 'Capsule');

  const merged = mergeUniqueUnits(
    ['Pcs', 'Piece', 'Unit', 'kg', 'Kg', 'Pack', 'Packet', 'Metric Ton', 'Ton'],
    ['Box', 'box', 'Dozen', 'dz']
  );
  assert.deepEqual(merged, ['Piece', 'Kg', 'Packet', 'Ton', 'Box', 'Dozen']);
});

test('Standard dimensional conversions work accurately across weight, volume, length, area, cubic & count', () => {
  assert.equal(convertQuantity(1, 'Kg', 'Gram'), 1000);
  assert.equal(convertQuantity(250, 'Gram', 'Kg'), 0.25);
  assert.equal(convertQuantity(1, 'Quintal', 'Kg'), 100);
  assert.equal(convertQuantity(1, 'Ton', 'Quintal'), 10);
  assert.equal(convertQuantity(1, 'Ton', 'Kg'), 1000);

  assert.equal(convertQuantity(1, 'Litre', 'Millilitre'), 1000);
  assert.equal(convertQuantity(500, 'Millilitre', 'Litre'), 0.5);
  assert.equal(convertQuantity(1, 'Kilolitre', 'Litre'), 1000);

  assert.equal(convertQuantity(1, 'Dozen', 'Piece'), 12);
  assert.equal(convertQuantity(2, 'Half Dozen', 'Piece'), 12);
  assert.equal(convertQuantity(1, 'Gross', 'Dozen'), 12);
  assert.equal(convertQuantity(1, '1000 Pcs', '100 Pcs'), 10);
  assert.equal(convertQuantity(1, 'Pair', 'Piece'), 2);

  assert.equal(convertQuantity(1, 'Meter', 'Centimetre'), 100);
  assert.equal(convertQuantity(1, 'Kilometre', 'Meter'), 1000);
  assert.equal(convertQuantity(1, 'Sq.Yd', 'Sq.Ft'), 9);
  assert.equal(convertQuantity(1, 'Brass', 'Cu.Ft'), 100);
  assert.equal(convertQuantity(1, 'Acre', 'Sq.Ft'), 43560);
});

test('Custom category-bound units, duplicate rejection, and dynamic Admin override merging', () => {
  // Duplicate against master library must be rejected
  const dupMaster = validateCustomUnit({
    name: 'Box',
    shortCode: 'Bx',
    factor: 10,
    relativeUnit: 'Piece',
    category: 'Medical',
  });
  assert.equal(dupMaster.valid, false);

  const dupAlias = validateCustomUnit({
    name: 'Kilo Pack',
    shortCode: 'kg',
    factor: 1,
    relativeUnit: 'Piece',
  });
  assert.equal(dupAlias.valid, false);

  // Valid custom unit scoped to Grocery
  const created = validateCustomUnit({
    name: 'Peti',
    shortCode: 'Pt',
    nameHi: 'पेटी',
    factor: 36,
    relativeUnit: 'Piece',
    category: 'Grocery',
  });
  assert.equal(created.valid, true);
  assert.ok(created.normalized);

  // Appears inside Grocery search but NOT inside Medical
  assert.ok(searchUnits('Peti', { category: 'Grocery', customUnits: [created.normalized!] }).some((u) => u.code === 'Peti'));
  assert.equal(searchUnits('Peti', { category: 'Medical', customUnits: [created.normalized!] }).length, 0);

  // Reject duplicate custom unit
  const dupCustom = validateCustomUnit(
    { name: 'Peti', shortCode: 'Pti', factor: 24, relativeUnit: 'Piece' },
    [created.normalized!]
  );
  assert.equal(dupCustom.valid, false);

  // Firestore payload sanitization
  const docPayload = sanitizeSellingUnitDocPayload({
    id: 'admin-wooden-pallet',
    code: 'Pallet',
    name: 'Wooden Pallet',
    shortCode: 'Plt',
    nameHi: 'पैलेट',
    dimension: 'packaging',
    categories: ['Building Material', 'Hardware & Sanitary'],
    source: 'admin',
    disabled: false,
  });
  assert.equal(docPayload.id, 'admin-wooden-pallet');
  assert.deepEqual(docPayload.categories, ['Building Material', 'Hardware & Sanitary']);

  // Merge dynamic admin overrides: add new unit + disable obsolete unit while preserving label lookup
  const merged = mergeDynamicMasterUnits(MASTER_UNITS, [
    docPayload,
    sanitizeSellingUnitDocPayload({
      id: 'master-brass',
      code: 'Brass',
      name: 'Brass',
      shortCode: 'Brass',
      nameHi: 'ब्रास (पुराना)',
      dimension: 'cubic',
      categories: ['Building Material'],
      source: 'master',
      disabled: true,
    }),
  ]);
  assert.ok(merged.some((u) => u.code === 'Pallet'));
  assert.equal(merged.find((u) => u.code === 'Brass')?.disabled, true);

  // Apply dynamically then verify disabled unit hides from picker while label lookup still works
  setDynamicSellingUnits([
    docPayload,
    { ...docPayload, id: 'master-brass', code: 'Brass', name: 'Brass', shortCode: 'Brass', nameHi: 'ब्रास', dimension: 'cubic', categories: ['Building Material'], source: 'master', disabled: true },
  ]);
  try {
    assert.ok(searchUnits('', { category: 'Building Material' }).some((u) => u.code === 'Pallet'));
    assert.equal(searchUnits('', { category: 'Building Material' }).some((u) => u.code === 'Brass'), false);
    assert.equal(getMasterUnitLabel('Brass', 'hi'), 'ब्रास');
  } finally {
    setDynamicSellingUnits([]);
  }
});

test('Stock deduction, multi-selling-unit pricing (1 Bag ₹400, 1 Kg ₹40, 1 Piece ₹10), cart & invoice', () => {
  const cementLike: MaterialItem = {
    id: 'mat-mix-1',
    shopId: 'shop-1',
    ownerUid: 'owner-1',
    type: 'Building Material',
    name: 'White Putty',
    company: 'BuildPro',
    unit: 'Piece',
    purchaseRate: 7,
    saleRate: 10,
    basePrice: 10,
    gstAmount: 0,
    finalPrice: 10,
    gstMode: 'exclusive',
    gstInclusive: false,
    gstPercent: 0,
    stock: 200,
    listed: true,
    unitConfig: {
      purchaseUnit: 'Bag',
      stockUnit: 'Piece',
      sellingUnit: 'Piece',
      wholesaleUnit: 'Bag',
      retailUnit: 'Kg',
      conversions: { Kg: 4, Bag: 40 },
      sellingUnits: [
        { id: 'su-bag', unit: 'Bag', conversionFactor: 40, price: 400, channel: 'wholesale' },
        { id: 'su-kg', unit: 'Kg', conversionFactor: 4, price: 40, channel: 'both' },
        { id: 'su-pcs', unit: 'Piece', conversionFactor: 1, price: 10, channel: 'retail', isDefault: true },
      ],
    },
  };

  const options = getEffectiveProductSellingUnits(cementLike);
  assert.equal(options.length, 3);
  assert.equal(options[0].finalPrice, 400);
  assert.equal(options[1].finalPrice, 40);
  assert.equal(options[2].finalPrice, 10);

  const okDeduction = calculateStockDeduction({
    availableStock: 100,
    stockUnit: 'Piece',
    soldQty: 2,
    soldUnit: 'Box',
    unitConfig: {
      stockUnit: 'Piece',
      conversions: { Box: 24 },
    },
  });
  assert.equal(okDeduction.canFulfill, true);
  assert.equal(okDeduction.deductQtyInStockUnit, 48);
  assert.equal(okDeduction.remainingStock, 52);

  const lowDeduction = calculateStockDeduction({
    availableStock: 30,
    stockUnit: 'Piece',
    soldQty: 2,
    soldUnit: 'Box',
    unitConfig: {
      stockUnit: 'Piece',
      conversions: { Box: 24 },
    },
  });
  assert.equal(lowDeduction.canFulfill, false);
  assert.equal(lowDeduction.shortageQty, 18);

  const breakdown = computeInventoryBreakdown({
    stockInStockUnit: 50,
    stockUnit: 'Piece',
    unitConfig: {
      stockUnit: 'Piece',
      conversions: { Box: 24 },
      sellingUnits: [
        { id: 'u1', unit: 'Piece', conversionFactor: 1 },
        { id: 'u2', unit: 'Box', conversionFactor: 24 },
      ],
    },
    lang: 'en',
  });
  const boxEntry = breakdown.find((b) => b.unit === 'Box');
  assert.ok(boxEntry);
  assert.equal(boxEntry.fullPacks, 2);
  assert.equal(boxEntry.remainder, 2);

  // Multi-selling-unit GST pricing, cart line keys, checkout summary, and invoice HTML
  const product: MaterialItem = {
    id: 'mat-soap-1',
    shopId: 'shop-1',
    ownerUid: 'owner-1',
    type: 'Grocery',
    name: 'Neem Soap',
    company: 'FreshCo',
    unit: 'Piece',
    purchaseRate: 15,
    saleRate: 20,
    basePrice: 20,
    gstAmount: 3.6,
    finalPrice: 23.6,
    gstMode: 'exclusive',
    gstInclusive: false,
    gstPercent: 18,
    hsnCode: '3401',
    stock: 120,
    listed: true,
    unitConfig: {
      purchaseUnit: 'Carton',
      stockUnit: 'Piece',
      sellingUnit: 'Piece',
      wholesaleUnit: 'Box',
      retailUnit: 'Piece',
      conversions: { Box: 12, Carton: 120 },
      sellingUnits: [
        { id: 'su-pcs', unit: 'Piece', conversionFactor: 1, price: 20, channel: 'retail', isDefault: true },
        { id: 'su-box', unit: 'Box', conversionFactor: 12, price: 210, channel: 'wholesale' },
      ],
    },
  };

  const soapOptions = getEffectiveProductSellingUnits(product);
  const boxPricing = calculateSellingUnitPricing({
    baseUnitEnteredPrice: 20,
    conversionFactor: 12,
    overrideEnteredPrice: 210,
    gstPercent: 18,
    gstInclusive: false,
  });
  assert.equal(boxPricing.basePrice, 210);
  assert.equal(boxPricing.gstAmount, 37.8);
  assert.equal(boxPricing.finalPrice, 247.8);

  const pcsCart = buildCartItemForProduct(product, 3, null, soapOptions[0]);
  const boxCart = buildCartItemForProduct(product, 2, null, soapOptions[1]);
  assert.notEqual(getCartLineKey(pcsCart), getCartLineKey(boxCart));
  assert.equal(pcsCart.stockQtyToDeduct, 3);
  assert.equal(boxCart.stockQtyToDeduct, 24);

  const gstSummary = computeCustomerOrderGstSummary({
    cart: [pcsCart, boxCart],
    deliveryCharge: 0,
    sellerState: 'Uttar Pradesh',
    buyerState: 'Uttar Pradesh',
  });
  assert.equal(gstSummary.taxType, 'CGST_SGST');
  assert.equal(gstSummary.subtotal, 480);
  assert.equal(gstSummary.gstAmount, 86.4);

  const order: Order = {
    id: 'ORD-UNIT-1',
    customerUid: 'cust-1',
    retailerUid: 'owner-1',
    shopId: 'shop-1',
    shopName: 'Test Kirana',
    shopDistanceKm: 2,
    shopRating: 4.8,
    customerName: 'Rahul',
    projectName: 'Home',
    deliveryAddress: 'Kanpur, Uttar Pradesh',
    customerLat: 26.4,
    customerLng: 80.3,
    shopLat: 26.4,
    shopLng: 80.3,
    deliveryMode: 'standard',
    items: gstSummary.lineItems,
    subtotal: gstSummary.subtotal,
    gstAmount: gstSummary.gstAmount,
    cgstAmount: gstSummary.cgstAmount,
    sgstAmount: gstSummary.sgstAmount,
    taxType: gstSummary.taxType,
    deliveryCharge: 0,
    totalAmount: gstSummary.totalAmount,
    paymentMethod: 'cod',
    paymentStatus: 'cod_due',
    status: 'Order Placed',
    createdAt: 'Just now',
    deliveryPartnerName: 'Self',
    deliveryPartnerPhone: '9999999999',
    vehicleNumber: 'NA',
    liveTrackingActive: false,
    timeline: [],
  };

  const html = buildOrderInvoiceHtml(order);
  assert.ok(html.includes('2 Box'));
  assert.ok(html.includes('(= 24 Piece)'));
});

test('EN/HI labels, category resolution, Hindi search, and Firestore material rule payload validator', () => {
  assert.equal(getMasterUnitLabel('Kg', 'hi'), 'किग्रा');
  assert.equal(getMasterUnitLabel('Kg', 'en'), 'Kg');
  assert.equal(getMasterUnitLabel('Strip', 'hi'), 'पत्ता / स्ट्रिप');
  assert.equal(getMasterUnitLabel('Thali', 'hi'), 'थाली');
  assert.equal(getMasterUnitLabel('Brick', 'hi'), 'ईंट');
  assert.equal(getMasterUnitLabel('Tub', 'hi'), 'टब');
  assert.equal(formatUnitConversionSummary('Box', 12, 'Piece', 'en'), '1 Box = 12 Piece');
  assert.equal(formatUnitConversionSummary('Box', 12, 'Piece', 'hi'), '1 बॉक्स = 12 पीस');

  assert.equal(resolveBusinessUnitCategory('Pharmacy'), 'Medical');
  assert.equal(resolveBusinessUnitCategory('Kirana Store'), 'Grocery');
  assert.equal(resolveBusinessUnitCategory('Paint & Polish Shop'), 'Paint');
  assert.equal(resolveBusinessUnitCategory('Dairy & Milk Shop'), 'Dairy');
  assert.equal(resolveBusinessUnitCategory('Stationery & Books'), 'Stationery');
  assert.equal(resolveBusinessUnitCategory('Cosmetic & Beauty Store'), 'Cosmetics');

  const hindiSearch = searchUnits('बोरी');
  assert.ok(hindiSearch.some((u) => u.code === 'Bag'));

  const cleanCfg = sanitizeProductUnitConfig({
    purchaseUnit: 'kg',
    stockUnit: 'gram',
    sellingUnit: 'Pack',
    wholesaleUnit: 'Carton',
    retailUnit: 'pcs',
    conversions: { Pack: 500, Carton: 10000 },
    sellingUnits: [{ id: 's1', unit: 'pcs', conversionFactor: 1, price: undefined }],
  });
  assert.equal(cleanCfg?.purchaseUnit, 'Kg');
  assert.equal(cleanCfg?.stockUnit, 'Gram');
  assert.equal(cleanCfg?.sellingUnit, 'Packet');
  assert.equal(cleanCfg?.retailUnit, 'Piece');
  assert.equal('price' in (cleanCfg?.sellingUnits?.[0] || {}), false);

  const issues = validateMaterialPayloadAgainstRules(
    {
      id: 'mat-1',
      shopId: 'shop-1',
      ownerUid: 'owner-1',
      type: 'Grocery',
      name: 'Basmati Rice',
      company: 'Brand',
      unit: 'Kg',
      unitConfig: cleanCfg,
      purchaseRate: 70,
      saleRate: 90,
      stock: 500,
      gstPercent: 5,
      listed: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    'shop-1',
    'create'
  );
  assert.deepEqual(issues, []);
});

test('Automatic category-based selling unit rules across all 18 categories', () => {
  // 1. Every one of the 18 categories has an enabled default unit that validates cleanly
  assert.equal(ALL_BUSINESS_UNIT_CATEGORIES.length, 18);
  for (const cat of ALL_BUSINESS_UNIT_CATEGORIES) {
    const defUnit = getDefaultUnitForCategory(cat);
    assert.ok(defUnit.length > 0, `Category ${cat} must have a default unit`);
    assert.equal(
      isUnitValidForCategory(defUnit, cat),
      true,
      `Default unit ${defUnit} must be valid for ${cat}`
    );
    assert.equal(isUnitValidForCategory('', cat), false, `Empty unit must be invalid for ${cat}`);
    assert.equal(isUnitValidForCategory('   ', cat), false, `Blank unit must be invalid for ${cat}`);

    // Every unit returned by getUnitsForCategory must validate as true
    for (const u of getUnitsForCategory(cat)) {
      assert.equal(
        isUnitValidForCategory(u.code, cat),
        true,
        `Unit ${u.code} listed in ${cat} must validate true`
      );
    }
  }

  // 2. Strict cross-category leak prevention
  assert.equal(isUnitValidForCategory('Brick', 'Medical'), false);
  assert.equal(isUnitValidForCategory('Tablet', 'Electrical'), false);
  assert.equal(isUnitValidForCategory('Litre', 'Footwear'), false);
  assert.equal(isUnitValidForCategory('Thali', 'Building Material'), false);
  assert.equal(isUnitValidForCategory('Sq.Ft', 'Grocery'), false);
  assert.equal(isUnitValidForCategory('Injection', 'Vegetables'), false);
  assert.equal(isUnitValidForCategory('Ream', 'Dairy'), false);

  // 3. Category switch sanitizes incompatible roles & rows while preserving customUnits
  const switched = sanitizeUnitConfigForCategory(
    {
      purchaseUnit: 'Truck Load',
      stockUnit: 'Piece',
      sellingUnit: 'Brick',
      wholesaleUnit: 'Load',
      retailUnit: 'Brick',
      conversions: { Brick: 1, 'Truck Load': 5000, Piece: 1 },
      sellingUnits: [
        { id: 'r1', unit: 'Brick', conversionFactor: 1, price: 8 },
        { id: 'r2', unit: 'Piece', conversionFactor: 1, price: 10 },
      ],
      customUnits: [
        {
          code: 'MedBundle',
          name: 'MedBundle',
          shortCode: 'MBd',
          factor: 10,
          relativeUnit: 'Strip',
          category: 'Medical',
        },
      ],
    },
    'Medical'
  );
  assert.equal(switched.nextConfig?.purchaseUnit, undefined);
  assert.equal(switched.nextConfig?.sellingUnit, undefined);
  assert.equal(switched.nextConfig?.wholesaleUnit, undefined);
  assert.equal(switched.nextConfig?.retailUnit, undefined);
  assert.equal(switched.nextConfig?.stockUnit, 'Piece');
  assert.equal(switched.nextConfig?.sellingUnits?.length, 1);
  assert.equal(switched.nextConfig?.sellingUnits?.[0].unit, 'Piece');
  assert.equal(switched.nextConfig?.customUnits?.length, 1);
  assert.equal(switched.nextConfig?.customUnits?.[0].code, 'MedBundle');
  assert.ok(switched.clearedRoles.includes('sellingUnit'));
  assert.ok(switched.clearedRoles.includes('purchaseUnit'));
  assert.ok(switched.clearedRoles.includes('sellingUnits'));

  // 4. Other category keeps full library and auto-ranks by product name
  const riceSmart = suggestUnitsForOtherCategory('India Gate Basmati Rice');
  assert.equal(riceSmart.detectedCategory, 'Grocery');
  assert.ok(riceSmart.units[0].categories.includes('Grocery'));
  assert.ok(riceSmart.units.length >= MASTER_UNITS.filter((u) => !u.disabled).length);

  const medSmart = suggestUnitsForOtherCategory('Paracetamol Syrup 100ml');
  assert.equal(medSmart.detectedCategory, 'Medical');
  assert.ok(medSmart.units[0].categories.includes('Medical'));

  const elecSmart = suggestUnitsForOtherCategory('Philips LED Bulb 9W');
  assert.equal(elecSmart.detectedCategory, 'Electronics');
  assert.ok(elecSmart.units[0].categories.includes('Electronics'));

  const steelSmart = suggestUnitsForOtherCategory('Tata TMT Steel Bar 12mm');
  assert.equal(steelSmart.detectedCategory, 'Building Material');
  assert.ok(steelSmart.units[0].categories.includes('Building Material'));

  const otherSearch = searchUnits('', { category: 'Other', productName: 'Paracetamol Syrup' });
  assert.ok(otherSearch[0].categories.includes('Medical'));

  // 5. Immediate local registration recalls custom unit strictly inside its category
  try {
    upsertDynamicSellingUnitLocal({
      id: 'custom-test-peti',
      code: 'GrocPeti',
      name: 'GrocPeti',
      shortCode: 'GPt',
      nameHi: 'किराना पेटी',
      dimension: 'packaging',
      configurable: true,
      defaultPackFactor: 24,
      defaultInnerUnit: 'Packet',
      categories: ['Grocery'],
      source: 'custom',
      disabled: false,
    });
    assert.equal(isUnitValidForCategory('GrocPeti', 'Grocery'), true);
    assert.equal(isUnitValidForCategory('GrocPeti', 'Medical'), false);
    assert.equal(isUnitValidForCategory('GrocPeti', 'Electrical'), false);
    assert.equal(isUnitValidForCategory('GrocPeti', 'Other'), true);
    assert.ok(getUnitsForCategory('Grocery').some((u) => u.code === 'GrocPeti'));
    assert.equal(getUnitsForCategory('Medical').some((u) => u.code === 'GrocPeti'), false);
  } finally {
    setDynamicSellingUnits([]);
  }
});

