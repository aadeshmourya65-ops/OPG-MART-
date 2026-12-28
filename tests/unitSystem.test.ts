import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_BUSINESS_UNIT_CATEGORIES,
  MASTER_UNITS,
  calculateSellingUnitPricing,
  calculateStockDeduction,
  canonicalizeUnitCode,
  computeInventoryBreakdown,
  convertQuantity,
  formatUnitConversionSummary,
  getEffectiveProductSellingUnits,
  getMasterUnitLabel,
  getUnitsForCategory,
  mergeUniqueUnits,
  resolveBusinessUnitCategory,
  sanitizeProductUnitConfig,
  searchUnits,
  validateCustomUnit,
} from '../src/utils/unitSystem';
import { buildCartItemForProduct, getCartLineKey } from '../src/utils/productVariants';
import { computeCustomerOrderGstSummary } from '../src/utils/gstCalculator';
import { buildOrderInvoiceHtml } from '../src/utils/invoice';
import { validateMaterialPayloadAgainstRules } from '../src/services/firestoreService';
import type { MaterialItem, Order } from '../src/types/opm';

test('Master unit library has zero duplicates across codes and covers all 17 categories', () => {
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

  assert.equal(ALL_BUSINESS_UNIT_CATEGORIES.length, 17);
  for (const cat of ALL_BUSINESS_UNIT_CATEGORIES) {
    const suggestions = getUnitsForCategory(cat);
    assert.ok(suggestions.length >= 2, `Category "${cat}" should have suggested units`);
  }
});

test('Alias normalization and mergeUniqueUnits prevent legacy duplicates', () => {
  assert.equal(canonicalizeUnitCode('Pcs'), 'Piece');
  assert.equal(canonicalizeUnitCode('pcs'), 'Piece');
  assert.equal(canonicalizeUnitCode('pc'), 'Piece');
  assert.equal(canonicalizeUnitCode('kg'), 'Kg');
  assert.equal(canonicalizeUnitCode('KG'), 'Kg');
  assert.equal(canonicalizeUnitCode('Pack'), 'Packet');
  assert.equal(canonicalizeUnitCode('pkt'), 'Packet');
  assert.equal(canonicalizeUnitCode('ltr'), 'Litre');
  assert.equal(canonicalizeUnitCode('gm'), 'Gram');
  assert.equal(canonicalizeUnitCode('cft'), 'Cu.Ft');
  assert.equal(canonicalizeUnitCode('sqft'), 'Sq.Ft');
  assert.equal(canonicalizeUnitCode('qtl'), 'Quintal');
  assert.equal(canonicalizeUnitCode('mt'), 'Ton');
  assert.equal(canonicalizeUnitCode('tab'), 'Tablet');
  assert.equal(canonicalizeUnitCode('cap'), 'Capsule');

  const merged = mergeUniqueUnits(
    ['Pcs', 'Piece', 'kg', 'Kg', 'Pack', 'Packet'],
    ['Box', 'box', 'Dozen', 'dz']
  );
  assert.deepEqual(merged, ['Piece', 'Kg', 'Packet', 'Box', 'Dozen']);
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

test('Custom product-level conversions and custom units calculate accurately and reject duplicates', () => {
  // Custom conversion: 1 Box = 24 Piece, 1 Carton = 120 Piece
  const convOpts = {
    stockUnit: 'Piece',
    conversions: { Box: 24, Carton: 120 },
  };
  assert.equal(convertQuantity(2, 'Box', 'Piece', convOpts), 48);
  assert.equal(convertQuantity(1, 'Carton', 'Box', convOpts), 5);
  assert.equal(convertQuantity(48, 'Piece', 'Box', convOpts), 2);

  // Duplicate against master library must be rejected
  const dupMaster = validateCustomUnit({
    name: 'Box',
    shortCode: 'Bx',
    factor: 10,
    relativeUnit: 'Piece',
  });
  assert.equal(dupMaster.valid, false);

  const dupAlias = validateCustomUnit({
    name: 'Kilo Pack',
    shortCode: 'kg',
    factor: 1,
    relativeUnit: 'Piece',
  });
  assert.equal(dupAlias.valid, false);

  // Valid custom unit
  const created = validateCustomUnit({
    name: 'Peti',
    shortCode: 'Pt',
    nameHi: 'पेटी',
    factor: 36,
    relativeUnit: 'Piece',
  });
  assert.equal(created.valid, true);
  assert.ok(created.normalized);

  // Reject duplicate custom unit
  const dupCustom = validateCustomUnit(
    { name: 'Peti', shortCode: 'Pti', factor: 24, relativeUnit: 'Piece' },
    [created.normalized!]
  );
  assert.equal(dupCustom.valid, false);

  // Convert using custom unit
  assert.equal(
    convertQuantity(2, 'Peti', 'Piece', {
      stockUnit: 'Piece',
      customUnits: [created.normalized!],
    }),
    72
  );
});

test('Stock deduction, insufficient stock detection, and inventory breakdown', () => {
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
  assert.equal(okDeduction.shortageQty, 0);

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
  assert.equal(lowDeduction.remainingStock, 0);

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
});

test('Multi-selling-unit GST pricing, cart line keys, checkout summary, and invoice HTML', () => {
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

  const options = getEffectiveProductSellingUnits(product);
  assert.equal(options.length, 2);

  // Override wholesale box price ₹210 excl. 18% GST => GST ₹37.80, Final ₹247.80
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

  const pcsCart = buildCartItemForProduct(product, 3, null, options[0]);
  const boxCart = buildCartItemForProduct(product, 2, null, options[1]);

  // Same product in different selling units produces distinct cart line keys
  assert.notEqual(getCartLineKey(pcsCart), getCartLineKey(boxCart));
  assert.equal(pcsCart.stockQtyToDeduct, 3);
  assert.equal(boxCart.stockQtyToDeduct, 24);
  assert.equal(boxCart.unit, 'Box');
  assert.equal(boxCart.basePrice, 210);

  const gstSummary = computeCustomerOrderGstSummary({
    cart: [pcsCart, boxCart],
    deliveryCharge: 0,
    sellerState: 'Uttar Pradesh',
    buyerState: 'Uttar Pradesh',
  });
  assert.equal(gstSummary.taxType, 'CGST_SGST');
  assert.equal(gstSummary.subtotal, 480); // 3*20 + 2*210
  assert.equal(gstSummary.gstAmount, 86.4); // 10.8 + 75.6
  assert.equal(gstSummary.cgstAmount, 43.2);
  assert.equal(gstSummary.sgstAmount, 43.2);
  assert.equal(gstSummary.lineItems[1].conversionFactor, 12);
  assert.equal(gstSummary.lineItems[1].baseStockQty, 24);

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

test('EN/HI labels, category resolution, search, and Firestore rule payload validator for unitConfig', () => {
  assert.equal(getMasterUnitLabel('Kg', 'hi'), 'किग्रा');
  assert.equal(getMasterUnitLabel('Kg', 'en'), 'Kg');
  assert.equal(getMasterUnitLabel('Strip', 'hi'), 'पत्ता / स्ट्रिप');
  assert.equal(getMasterUnitLabel('Quintal', 'hi'), 'क्विंटल');
  assert.equal(formatUnitConversionSummary('Box', 12, 'Piece', 'en'), '1 Box = 12 Piece');
  assert.equal(formatUnitConversionSummary('Box', 12, 'Piece', 'hi'), '1 बॉक्स = 12 पीस');

  assert.equal(resolveBusinessUnitCategory('Seeds & Fertilizers'), 'Agriculture');
  assert.equal(resolveBusinessUnitCategory('Pharmacy'), 'Medical & Pharmacy');
  assert.equal(resolveBusinessUnitCategory('Kirana Store'), 'Grocery & FMCG');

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
