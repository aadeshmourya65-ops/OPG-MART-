import type { LanguageCode } from '../i18n';
import { calculateProductGstPricing } from './gstCalculator';

export type UnitDimension =
  | 'weight'
  | 'volume'
  | 'length'
  | 'area'
  | 'cubic'
  | 'count'
  | 'packaging'
  | 'food'
  | 'agriculture';

/**
 * Exact 18 OPM MART business categories for category-wise selling unit management.
 */
export type BusinessUnitCategory =
  | 'Grocery'
  | 'Clothing'
  | 'Building Material'
  | 'Paint'
  | 'Hardware & Sanitary'
  | 'Restaurant'
  | 'Vegetables'
  | 'Fruits'
  | 'Electronics'
  | 'Electrical'
  | 'Mobile'
  | 'Footwear'
  | 'Furniture'
  | 'Medical'
  | 'Stationery'
  | 'Cosmetics'
  | 'Dairy'
  | 'Other';

export const ALL_BUSINESS_UNIT_CATEGORIES: readonly BusinessUnitCategory[] = [
  'Grocery',
  'Clothing',
  'Building Material',
  'Paint',
  'Hardware & Sanitary',
  'Restaurant',
  'Vegetables',
  'Fruits',
  'Electronics',
  'Electrical',
  'Mobile',
  'Footwear',
  'Furniture',
  'Medical',
  'Stationery',
  'Cosmetics',
  'Dairy',
  'Other',
] as const;

export const BUSINESS_UNIT_CATEGORY_HI: Record<BusinessUnitCategory, string> = {
  Grocery: 'किराना (Grocery)',
  Clothing: 'कपड़े (Clothing)',
  'Building Material': 'भवन निर्माण सामग्री (Building Material)',
  Paint: 'पेंट (Paint)',
  'Hardware & Sanitary': 'हार्डवेयर व सैनिटरी (Hardware & Sanitary)',
  Restaurant: 'रेस्टोरेंट (Restaurant)',
  Vegetables: 'सब्ज़ियाँ (Vegetables)',
  Fruits: 'फल (Fruits)',
  Electronics: 'इलेक्ट्रॉनिक्स (Electronics)',
  Electrical: 'इलेक्ट्रिकल (Electrical)',
  Mobile: 'मोबाइल (Mobile)',
  Footwear: 'फ़ुटवियर (Footwear)',
  Furniture: 'फ़र्नीचर (Furniture)',
  Medical: 'मेडिकल (Medical)',
  Stationery: 'स्टेशनरी (Stationery)',
  Cosmetics: 'कॉस्मेटिक्स (Cosmetics)',
  Dairy: 'डेयरी (Dairy)',
  Other: 'अन्य (Other)',
};

export const UNIT_DIMENSION_META: Record<
  UnitDimension,
  { labelEn: string; labelHi: string }
> = {
  weight: { labelEn: 'Weight', labelHi: 'वज़न' },
  volume: { labelEn: 'Volume', labelHi: 'मात्रा / तरल' },
  length: { labelEn: 'Length', labelHi: 'लंबाई' },
  area: { labelEn: 'Area', labelHi: 'क्षेत्रफल' },
  cubic: { labelEn: 'Cubic / Dimensions', labelHi: 'घन / आयतन' },
  count: { labelEn: 'Quantity / Count', labelHi: 'संख्या / गिनती' },
  packaging: { labelEn: 'Packaging', labelHi: 'पैकेजिंग' },
  food: { labelEn: 'Food / Serving', labelHi: 'भोजन / सर्विंग' },
  agriculture: { labelEn: 'Agriculture / Land', labelHi: 'कृषि / भूमि' },
};

export interface MasterUnitDefinition {
  /** Canonical standardized name stored in DB (matches existing OPM MART values). */
  code: string;
  /** English display name. */
  name: string;
  /** Short abbreviation / symbol. */
  shortCode: string;
  /** Hindi localized display label. */
  nameHi: string;
  dimension: UnitDimension;
  /** Standard base unit code within same dimension (if deterministic). */
  baseUnitCode?: string;
  /** Multiply by this factor to convert 1 unit -> baseUnitCode. */
  toBaseFactor?: number;
  /** True when conversion depends on product (e.g. Box, Bag, Packet, Carton). */
  configurable?: boolean;
  /** Default suggested conversion count when configurable. */
  defaultPackFactor?: number;
  /** Suggested unit inside the pack (e.g. Piece, Kg, Tablet). */
  defaultInnerUnit?: string;
  /** Known alternate spellings / duplicates mapped to this canonical code. */
  aliases?: string[];
  /** Business categories where this unit is assigned and shown. */
  categories: BusinessUnitCategory[];
  /** True if this unit existed in OPM MART before the 18-category upgrade. */
  legacyExisting?: boolean;
  /** True if admin disabled this obsolete unit (hidden from pickers, preserved for old orders/products). */
  disabled?: boolean;
  /** Origin of unit definition when loaded dynamically from Firestore. */
  source?: 'master' | 'admin' | 'custom';
  /** Optional Firestore document ID for dynamic overrides/custom units. */
  docId?: string;
  /** Owner UID when `source === 'custom'`. */
  createdByUid?: string;
  /** Optional shop ID scope for retailer-created custom units. */
  shopId?: string;
}

export interface CustomUnitDefinition {
  code: string;
  name: string;
  shortCode: string;
  nameHi?: string;
  /** 1 custom unit = factor × relativeUnit */
  factor: number;
  relativeUnit: string;
  /** Optional category this custom unit belongs to. */
  category?: BusinessUnitCategory;
}

/**
 * Persisted Firestore schema for `sellingUnits/{unitId}` documents.
 */
export interface DynamicSellingUnitRecord {
  id: string;
  code: string;
  name: string;
  shortCode: string;
  nameHi: string;
  dimension: UnitDimension;
  baseUnitCode?: string;
  toBaseFactor?: number;
  configurable?: boolean;
  defaultPackFactor?: number;
  defaultInnerUnit?: string;
  aliases?: string[];
  categories: BusinessUnitCategory[];
  source: 'master' | 'admin' | 'custom';
  disabled: boolean;
  createdByUid?: string;
  shopId?: string;
}

export interface ProductSellingUnitOption {
  id: string;
  /** Canonical unit code (or custom unit code). */
  unit: string;
  /** Optional friendly label e.g. "Box (12 Pcs)". */
  label?: string;
  /** 1 selling unit = conversionFactor × stockUnit. */
  conversionFactor: number;
  /** Optional override price (entered according to product gstInclusive mode). */
  price?: number;
  basePrice?: number;
  gstAmount?: number;
  finalPrice?: number;
  /** Whether this selling unit is wholesale or retail or both. */
  channel?: 'retail' | 'wholesale' | 'both';
  /** Minimum order quantity for this unit (e.g. MOQ 1 Box). */
  minQty?: number;
  isDefault?: boolean;
}

export interface ProductUnitConfig {
  /** Unit in which retailer buys from distributor / supplier. */
  purchaseUnit?: string;
  /** Primary unit shown to buyers. */
  sellingUnit?: string;
  /** Base unit used for tracking actual inventory stock. */
  stockUnit?: string;
  /** Preferred wholesale bulk unit. */
  wholesaleUnit?: string;
  /** Preferred retail counter unit. */
  retailUnit?: string;
  /**
   * Custom per-product conversion factors relative to `stockUnit`.
   * Example: { Box: 24, Carton: 120, Bag: 50 } means 1 Box = 24 × stockUnit.
   */
  conversions?: Record<string, number>;
  /** Multiple selling units with independent prices and conversions. */
  sellingUnits?: ProductSellingUnitOption[];
  /** Custom user-created units scoped to this product. */
  customUnits?: CustomUnitDefinition[];
}

/**
 * Explicit log of spelling variants and duplicate names normalized to a single
 * canonical entry so no dropdown ever displays duplicate options.
 */
export const UNIT_DUPLICATE_RESOLUTION_LOG: ReadonlyArray<{
  variant: string;
  canonical: string;
  reason: string;
}> = [
  { variant: 'Pack', canonical: 'Packet', reason: 'Same packaging unit requested across Grocery, Hardware, Restaurant, Electronics, Electrical, Mobile, Furniture, Medical, Stationery, Cosmetics, Paint, Clothing & Dairy.' },
  { variant: 'Metric Ton', canonical: 'Ton', reason: 'Metric Ton (1000 Kg) is identical to Ton in Indian Building Material trade.' },
  { variant: 'Unit', canonical: 'Piece', reason: 'Single-item count unit requested in Electronics, Mobile & Furniture; standardized to canonical Piece.' },
  { variant: 'Pcs / pc', canonical: 'Piece', reason: 'Legacy OPM MART abbreviation normalized to canonical Piece.' },
  { variant: 'kg / KG', canonical: 'Kg', reason: 'Legacy casing duplicate normalized to canonical Kg.' },
  { variant: 'Centimeter', canonical: 'Centimetre', reason: 'US/UK spelling variant normalized to canonical Centimetre.' },
  { variant: 'Millimeter', canonical: 'Millimetre', reason: 'US/UK spelling variant normalized to canonical Millimetre.' },
  { variant: 'Running Feet', canonical: 'Rft', reason: 'Full name normalized to standard Indian trade code Rft.' },
  { variant: 'Square Feet', canonical: 'Sq.Ft', reason: 'Full name normalized to canonical Sq.Ft.' },
  { variant: 'Square Meter', canonical: 'Sq.M', reason: 'Full name normalized to canonical Sq.M.' },
  { variant: 'Cubic Feet', canonical: 'Cu.Ft', reason: 'Full name normalized to canonical Cu.Ft.' },
  { variant: 'Cubic Meter', canonical: 'Cu.M', reason: 'Full name normalized to canonical Cu.M.' },
];

const ALL_CATS: BusinessUnitCategory[] = [...ALL_BUSINESS_UNIT_CATEGORIES];

const ALL_SPECIFIC_CATS_EXCEPT_MEDICAL: BusinessUnitCategory[] = ALL_CATS.filter(
  (c) => c !== 'Medical'
);

/**
 * Single standardized master unit library for OPM MART (zero duplicate entries).
 * Strictly mapped across the exact 18 business categories.
 */
export const MASTER_UNITS: readonly MasterUnitDefinition[] = [
  // ── WEIGHT ────────────────────────────────────────────────────────────────
  {
    code: 'Milligram',
    name: 'Milligram',
    shortCode: 'mg',
    nameHi: 'मिलीग्राम',
    dimension: 'weight',
    baseUnitCode: 'Gram',
    toBaseFactor: 0.001,
    aliases: ['mg', 'milligram', 'milligrams', 'मिलीग्राम'],
    categories: ['Grocery', 'Other'],
  },
  {
    code: 'Gram',
    name: 'Gram',
    shortCode: 'g',
    nameHi: 'ग्राम',
    dimension: 'weight',
    baseUnitCode: 'Gram',
    toBaseFactor: 1,
    aliases: ['g', 'gm', 'gms', 'gram', 'grams', 'ग्राम'],
    categories: [
      'Grocery',
      'Building Material',
      'Paint',
      'Hardware & Sanitary',
      'Restaurant',
      'Vegetables',
      'Fruits',
      'Dairy',
      'Other',
    ],
  },
  {
    code: '250g',
    name: '250 Gram Pack',
    shortCode: '250g',
    nameHi: '२५० ग्राम',
    dimension: 'weight',
    baseUnitCode: 'Gram',
    toBaseFactor: 250,
    aliases: ['250gm', '250 g', '250 gram', '250ग्राम'],
    categories: ['Grocery', 'Vegetables', 'Fruits', 'Dairy', 'Other'],
    legacyExisting: true,
  },
  {
    code: '500g',
    name: '500 Gram Pack',
    shortCode: '500g',
    nameHi: '५०० ग्राम',
    dimension: 'weight',
    baseUnitCode: 'Gram',
    toBaseFactor: 500,
    aliases: ['500gm', '500 g', '500 gram', 'half kg', '500ग्राम'],
    categories: ['Grocery', 'Vegetables', 'Fruits', 'Dairy', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Kg',
    name: 'Kilogram',
    shortCode: 'Kg',
    nameHi: 'किग्रा',
    dimension: 'weight',
    baseUnitCode: 'Gram',
    toBaseFactor: 1000,
    aliases: ['kg', 'kgs', 'kilo', 'kilogram', 'kilograms', 'किग्रा', 'किलो', 'किलोग्राम'],
    categories: [
      'Grocery',
      'Building Material',
      'Paint',
      'Hardware & Sanitary',
      'Restaurant',
      'Vegetables',
      'Fruits',
      'Dairy',
      'Other',
    ],
    legacyExisting: true,
  },
  {
    code: 'Quintal',
    name: 'Quintal',
    shortCode: 'Qtl',
    nameHi: 'क्विंटल',
    dimension: 'weight',
    baseUnitCode: 'Gram',
    toBaseFactor: 100_000,
    aliases: ['qtl', 'quintal', 'quintals', 'क्विंटल'],
    categories: ['Grocery', 'Building Material', 'Vegetables', 'Fruits', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Ton',
    name: 'Ton',
    shortCode: 'Ton',
    nameHi: 'टन',
    dimension: 'weight',
    baseUnitCode: 'Gram',
    toBaseFactor: 1_000_000,
    aliases: ['ton', 'tons', 'tonne', 'tonnes', 'mt', 'metric ton', 'metric tonne', 'टन', 'मीट्रिक टन'],
    categories: ['Grocery', 'Building Material', 'Vegetables', 'Fruits', 'Other'],
    legacyExisting: true,
  },

  // ── VOLUME ────────────────────────────────────────────────────────────────
  {
    code: 'Millilitre',
    name: 'Millilitre',
    shortCode: 'ml',
    nameHi: 'मिलीलीटर',
    dimension: 'volume',
    baseUnitCode: 'Millilitre',
    toBaseFactor: 1,
    aliases: ['ml', 'milliliter', 'millilitre', 'millilitres', 'मिली', 'मिलीलीटर'],
    categories: ['Grocery', 'Paint', 'Restaurant', 'Dairy', 'Other'],
  },
  {
    code: '500ml',
    name: '500 ml Pack',
    shortCode: '500ml',
    nameHi: '५०० मिली',
    dimension: 'volume',
    baseUnitCode: 'Millilitre',
    toBaseFactor: 500,
    aliases: ['500 ml', 'half litre', '500मिली'],
    categories: ['Grocery', 'Paint', 'Dairy', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Litre',
    name: 'Litre',
    shortCode: 'L',
    nameHi: 'लीटर',
    dimension: 'volume',
    baseUnitCode: 'Millilitre',
    toBaseFactor: 1000,
    aliases: ['l', 'ltr', 'lt', 'liter', 'litre', 'litres', 'liters', 'ली', 'लीटर'],
    categories: ['Grocery', 'Paint', 'Restaurant', 'Dairy', 'Other'],
    legacyExisting: true,
  },
  {
    code: '4L Bucket',
    name: '4L Bucket',
    shortCode: '4L Bkt',
    nameHi: '४ ली. बाल्टी',
    dimension: 'volume',
    baseUnitCode: 'Millilitre',
    toBaseFactor: 4000,
    aliases: ['4l', '4l bucket', '4 litre bucket'],
    categories: ['Paint', 'Other'],
    legacyExisting: true,
  },
  {
    code: '10L Bucket',
    name: '10L Bucket',
    shortCode: '10L Bkt',
    nameHi: '१० ली. बाल्टी',
    dimension: 'volume',
    baseUnitCode: 'Millilitre',
    toBaseFactor: 10_000,
    aliases: ['10l', '10l bucket', '10 litre bucket'],
    categories: ['Paint', 'Other'],
    legacyExisting: true,
  },
  {
    code: '20L Drum',
    name: '20L Drum',
    shortCode: '20L Drum',
    nameHi: '२० ली. ड्रम',
    dimension: 'volume',
    baseUnitCode: 'Millilitre',
    toBaseFactor: 20_000,
    aliases: ['20l', '20l drum', '20 litre drum'],
    categories: ['Paint', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Gallon',
    name: 'Gallon',
    shortCode: 'Gal',
    nameHi: 'गैलन',
    dimension: 'volume',
    baseUnitCode: 'Millilitre',
    toBaseFactor: 3785.41,
    aliases: ['gal', 'gallon', 'गैलन'],
    categories: ['Paint', 'Other'],
  },
  {
    code: 'Kilolitre',
    name: 'Kilolitre',
    shortCode: 'KL',
    nameHi: 'किलोलीटर',
    dimension: 'volume',
    baseUnitCode: 'Millilitre',
    toBaseFactor: 1_000_000,
    aliases: ['kl', 'kiloliter', 'kilolitre', 'किलोलीटर'],
    categories: ['Other'],
  },

  // ── LENGTH ────────────────────────────────────────────────────────────────
  {
    code: 'Millimetre',
    name: 'Millimetre',
    shortCode: 'mm',
    nameHi: 'मिलीमीटर',
    dimension: 'length',
    baseUnitCode: 'Meter',
    toBaseFactor: 0.001,
    aliases: ['mm', 'millimeter', 'millimetre', 'मिलीमीटर'],
    categories: ['Building Material', 'Other'],
  },
  {
    code: 'Centimetre',
    name: 'Centimetre',
    shortCode: 'cm',
    nameHi: 'सेंटीमीटर',
    dimension: 'length',
    baseUnitCode: 'Meter',
    toBaseFactor: 0.01,
    aliases: ['cm', 'centimeter', 'centimetre', 'सेंमी', 'सेंटीमीटर'],
    categories: ['Clothing', 'Other'],
  },
  {
    code: 'Inch',
    name: 'Inch',
    shortCode: 'in',
    nameHi: 'इंच',
    dimension: 'length',
    baseUnitCode: 'Meter',
    toBaseFactor: 0.0254,
    aliases: ['in', 'inch', 'inches', 'इंच'],
    categories: ['Building Material', 'Hardware & Sanitary', 'Other'],
  },
  {
    code: 'Feet',
    name: 'Feet',
    shortCode: 'Ft',
    nameHi: 'फुट',
    dimension: 'length',
    baseUnitCode: 'Meter',
    toBaseFactor: 0.3048,
    aliases: ['ft', 'foot', 'feet', 'फुट', 'फीट'],
    categories: ['Building Material', 'Hardware & Sanitary', 'Electrical', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Rft',
    name: 'Running Feet',
    shortCode: 'Rft',
    nameHi: 'रनिंग फुट',
    dimension: 'length',
    baseUnitCode: 'Meter',
    toBaseFactor: 0.3048,
    aliases: ['rft', 'r.ft', 'running feet', 'running foot', 'रनिंग फुट'],
    categories: ['Building Material', 'Other'],
  },
  {
    code: 'Yard',
    name: 'Yard',
    shortCode: 'Yd',
    nameHi: 'गज',
    dimension: 'length',
    baseUnitCode: 'Meter',
    toBaseFactor: 0.9144,
    aliases: ['yd', 'yard', 'yards', 'gaj', 'गज'],
    categories: ['Clothing', 'Other'],
  },
  {
    code: 'Meter',
    name: 'Meter',
    shortCode: 'm',
    nameHi: 'मीटर',
    dimension: 'length',
    baseUnitCode: 'Meter',
    toBaseFactor: 1,
    aliases: ['m', 'mtr', 'mtrs', 'meter', 'metre', 'meters', 'मीटर'],
    categories: ['Clothing', 'Building Material', 'Hardware & Sanitary', 'Electrical', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Kilometre',
    name: 'Kilometre',
    shortCode: 'km',
    nameHi: 'किलोमीटर',
    dimension: 'length',
    baseUnitCode: 'Meter',
    toBaseFactor: 1000,
    aliases: ['km', 'kilometer', 'kilometre', 'किमी', 'किलोमीटर'],
    categories: ['Other'],
  },

  // ── AREA ──────────────────────────────────────────────────────────────────
  {
    code: 'Sq.Ft',
    name: 'Square Feet',
    shortCode: 'Sq.Ft',
    nameHi: 'वर्ग फुट',
    dimension: 'area',
    baseUnitCode: 'Sq.Ft',
    toBaseFactor: 1,
    aliases: ['sqft', 'sq ft', 'sq.ft', 'square feet', 'square foot', 'ft2', 'वर्ग फुट'],
    categories: ['Building Material', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Sq.M',
    name: 'Square Meter',
    shortCode: 'Sq.M',
    nameHi: 'वर्ग मीटर',
    dimension: 'area',
    baseUnitCode: 'Sq.Ft',
    toBaseFactor: 10.7639,
    aliases: ['sqm', 'sq m', 'sq.m', 'square meter', 'square metre', 'm2', 'वर्ग मीटर'],
    categories: ['Building Material', 'Other'],
  },
  {
    code: 'Sq.Yd',
    name: 'Square Yard',
    shortCode: 'Sq.Yd',
    nameHi: 'वर्ग गज',
    dimension: 'area',
    baseUnitCode: 'Sq.Ft',
    toBaseFactor: 9,
    aliases: ['sqyd', 'sq yd', 'sq.yd', 'square yard', 'sq gaj', 'वर्ग गज'],
    categories: ['Other'],
  },

  // ── CUBIC / DIMENSIONS ────────────────────────────────────────────────────
  {
    code: 'Cu.Ft',
    name: 'Cubic Feet',
    shortCode: 'Cu.Ft',
    nameHi: 'घन फुट',
    dimension: 'cubic',
    baseUnitCode: 'Cu.Ft',
    toBaseFactor: 1,
    aliases: ['cuft', 'cu ft', 'cu.ft', 'cft', 'cubic feet', 'cubic foot', 'ft3', 'घन फुट'],
    categories: ['Building Material', 'Other'],
  },
  {
    code: 'Cu.M',
    name: 'Cubic Meter',
    shortCode: 'Cu.M',
    nameHi: 'घन मीटर',
    dimension: 'cubic',
    baseUnitCode: 'Cu.Ft',
    toBaseFactor: 35.3147,
    aliases: ['cum', 'cu m', 'cu.m', 'cubic meter', 'cubic metre', 'm3', 'घन मीटर'],
    categories: ['Building Material', 'Other'],
  },
  {
    code: 'Brass',
    name: 'Brass',
    shortCode: 'Brass',
    nameHi: 'ब्रास',
    dimension: 'cubic',
    baseUnitCode: 'Cu.Ft',
    toBaseFactor: 100,
    aliases: ['brass', 'ब्रास'],
    categories: ['Building Material', 'Other'],
  },

  // ── COUNT / QUANTITY ──────────────────────────────────────────────────────
  {
    code: 'Piece',
    name: 'Piece',
    shortCode: 'Pcs',
    nameHi: 'पीस',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 1,
    aliases: ['pc', 'pcs', 'piece', 'pieces', 'nos', 'no', 'ea', 'each', 'unit', 'units', 'पीस', 'नग', 'यूनिट'],
    categories: ALL_CATS,
    legacyExisting: true,
  },
  {
    code: 'Pair',
    name: 'Pair',
    shortCode: 'Pair',
    nameHi: 'जोड़ी',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 2,
    aliases: ['pair', 'pairs', 'pr', 'जोड़ी'],
    categories: [
      'Clothing',
      'Hardware & Sanitary',
      'Electronics',
      'Electrical',
      'Mobile',
      'Footwear',
      'Furniture',
      'Medical',
      'Other',
    ],
    legacyExisting: true,
  },
  {
    code: 'Set',
    name: 'Set',
    shortCode: 'Set',
    nameHi: 'सेट',
    dimension: 'count',
    baseUnitCode: 'Piece',
    configurable: true,
    defaultPackFactor: 2,
    defaultInnerUnit: 'Piece',
    aliases: ['set', 'sets', 'सेट'],
    categories: [
      'Clothing',
      'Hardware & Sanitary',
      'Electronics',
      'Electrical',
      'Mobile',
      'Footwear',
      'Furniture',
      'Stationery',
      'Cosmetics',
      'Other',
    ],
    legacyExisting: true,
  },
  {
    code: 'Kit',
    name: 'Kit',
    shortCode: 'Kit',
    nameHi: 'किट',
    dimension: 'count',
    baseUnitCode: 'Piece',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['kit', 'kits', 'किट'],
    categories: [
      'Hardware & Sanitary',
      'Electronics',
      'Electrical',
      'Mobile',
      'Furniture',
      'Medical',
      'Cosmetics',
      'Other',
    ],
  },
  {
    code: 'Half Dozen',
    name: 'Half Dozen',
    shortCode: '6 Pcs',
    nameHi: 'आधा दर्जन',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 6,
    aliases: ['half dozen', '6 pcs', 'आधा दर्जन'],
    categories: ['Other'],
  },
  {
    code: 'Dozen',
    name: 'Dozen',
    shortCode: 'Dz',
    nameHi: 'दर्जन',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 12,
    aliases: ['dz', 'doz', 'dozen', 'दर्जन'],
    categories: [
      'Grocery',
      'Clothing',
      'Hardware & Sanitary',
      'Vegetables',
      'Fruits',
      'Electronics',
      'Footwear',
      'Stationery',
      'Cosmetics',
      'Other',
    ],
    legacyExisting: true,
  },
  {
    code: '100 Pcs',
    name: '100 Pieces',
    shortCode: '100 Pcs',
    nameHi: '१०० पीस',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 100,
    aliases: ['100 pcs', '100pcs', 'hundred pcs'],
    categories: ['Other'],
  },
  {
    code: 'Gross',
    name: 'Gross',
    shortCode: 'Gr',
    nameHi: 'ग्रॉस (१४४)',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 144,
    aliases: ['gross', '144 pcs', 'ग्रॉस'],
    categories: ['Other'],
  },
  {
    code: '1000 Pcs',
    name: '1000 Pieces',
    shortCode: '1000 Pcs',
    nameHi: '१००० पीस',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 1000,
    aliases: ['1000 pcs', '1000pcs', 'thousand pcs', '1000 पीस'],
    categories: ['Building Material', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Combo',
    name: 'Combo',
    shortCode: 'Combo',
    nameHi: 'कॉम्बो',
    dimension: 'count',
    configurable: true,
    defaultPackFactor: 2,
    defaultInnerUnit: 'Piece',
    aliases: ['combo', 'कॉम्बो'],
    categories: ['Other'],
    legacyExisting: true,
  },

  // ── PACKAGING & INDUSTRY-SPECIFIC ─────────────────────────────────────────
  {
    code: 'Packet',
    name: 'Packet',
    shortCode: 'Pkt',
    nameHi: 'पैकेट',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['pkt', 'pkts', 'pack', 'packs', 'packet', 'packets', 'पैकेट', 'पैक'],
    categories: ALL_SPECIFIC_CATS_EXCEPT_MEDICAL.filter(
      (c) => c !== 'Vegetables' && c !== 'Fruits' && c !== 'Footwear'
    ).concat(['Medical']),
    legacyExisting: true,
  },
  {
    code: 'Pouch',
    name: 'Pouch',
    shortCode: 'Pouch',
    nameHi: 'पाउच',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['pouch', 'pouches', 'पाउच'],
    categories: ['Grocery', 'Paint', 'Cosmetics', 'Dairy', 'Other'],
  },
  {
    code: 'Sachet',
    name: 'Sachet',
    shortCode: 'Sachet',
    nameHi: 'सैशे / पाउच',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['sachet', 'sachets', 'सैशे'],
    categories: ['Medical', 'Cosmetics', 'Other'],
  },
  {
    code: 'Box',
    name: 'Box',
    shortCode: 'Box',
    nameHi: 'बॉक्स',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 12,
    defaultInnerUnit: 'Piece',
    aliases: ['box', 'boxes', 'bx', 'बॉक्स', 'डिब्बा'],
    categories: ALL_CATS,
    legacyExisting: true,
  },
  {
    code: 'Carton',
    name: 'Carton',
    shortCode: 'Ctn',
    nameHi: 'कार्टन',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 24,
    defaultInnerUnit: 'Piece',
    aliases: ['ctn', 'carton', 'cartons', 'कार्टन', 'पेटी'],
    categories: [
      'Grocery',
      'Hardware & Sanitary',
      'Fruits',
      'Electronics',
      'Mobile',
      'Footwear',
      'Stationery',
      'Cosmetics',
      'Dairy',
      'Other',
    ],
    legacyExisting: true,
  },
  {
    code: 'Bag',
    name: 'Bag',
    shortCode: 'Bag',
    nameHi: 'बोरी / बैग',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 50,
    defaultInnerUnit: 'Kg',
    aliases: ['bag', 'bags', 'bora', 'bori', 'sack', 'बोरी', 'बैग'],
    categories: ['Grocery', 'Building Material', 'Vegetables', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Bundle',
    name: 'Bundle',
    shortCode: 'Bdl',
    nameHi: 'गट्ठा / बंडल',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 10,
    defaultInnerUnit: 'Piece',
    aliases: ['bdl', 'bundle', 'bundles', 'बंडल', 'गट्ठा'],
    categories: [
      'Grocery',
      'Clothing',
      'Building Material',
      'Hardware & Sanitary',
      'Vegetables',
      'Electrical',
      'Stationery',
      'Other',
    ],
    legacyExisting: true,
  },
  {
    code: 'Bunch',
    name: 'Bunch',
    shortCode: 'Bunch',
    nameHi: 'गुच्छा',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['bunch', 'bunches', 'गुच्छा'],
    categories: ['Vegetables', 'Fruits', 'Other'],
  },
  {
    code: 'Roll',
    name: 'Roll',
    shortCode: 'Roll',
    nameHi: 'रोल',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 100,
    defaultInnerUnit: 'Meter',
    aliases: ['roll', 'rolls', 'रोल'],
    categories: [
      'Clothing',
      'Building Material',
      'Hardware & Sanitary',
      'Electrical',
      'Stationery',
      'Other',
    ],
  },
  {
    code: 'Coil',
    name: 'Coil',
    shortCode: 'Coil',
    nameHi: 'कॉइल',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 90,
    defaultInnerUnit: 'Meter',
    aliases: ['coil', 'coils', 'कॉइल'],
    categories: ['Building Material', 'Hardware & Sanitary', 'Electrical', 'Other'],
  },
  {
    code: 'Rod',
    name: 'Rod',
    shortCode: 'Rod',
    nameHi: 'रॉड / छड़',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['rod', 'rods', 'रॉड', 'सरिया', 'छड़'],
    categories: ['Building Material', 'Other'],
  },
  {
    code: 'Bar',
    name: 'Bar',
    shortCode: 'Bar',
    nameHi: 'बार / सरिया',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['bar', 'bars', 'tmt bar', 'बार'],
    categories: ['Building Material', 'Other'],
  },
  {
    code: 'Sheet',
    name: 'Sheet',
    shortCode: 'Sheet',
    nameHi: 'शीट',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['sheet', 'sheets', 'शीट'],
    categories: ['Building Material', 'Other'],
  },
  {
    code: 'Brick',
    name: 'Brick',
    shortCode: 'Brick',
    nameHi: 'ईंट',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 1,
    aliases: ['brick', 'bricks', 'eent', 'ईंट'],
    categories: ['Building Material', 'Other'],
  },
  {
    code: 'Tile',
    name: 'Tile',
    shortCode: 'Tile',
    nameHi: 'टाइल',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 1,
    aliases: ['tile', 'tiles', 'टाइल', 'टाइल्स'],
    categories: ['Building Material', 'Other'],
  },
  {
    code: 'Load',
    name: 'Load',
    shortCode: 'Load',
    nameHi: 'लोड',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Ton',
    aliases: ['load', 'loads', 'लोड'],
    categories: ['Building Material', 'Other'],
  },
  {
    code: 'Tractor Load',
    name: 'Tractor Load',
    shortCode: 'Tr. Load',
    nameHi: 'ट्रैक्टर लोड',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 100,
    defaultInnerUnit: 'Cu.Ft',
    aliases: ['tractor load', 'tractor', 'ट्रैक्टर लोड'],
    categories: ['Building Material', 'Other'],
  },
  {
    code: 'Truck Load',
    name: 'Truck Load',
    shortCode: 'Tk. Load',
    nameHi: 'ट्रक लोड',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 500,
    defaultInnerUnit: 'Cu.Ft',
    aliases: ['truck load', 'truck', 'dumper load', 'ट्रक लोड'],
    categories: ['Building Material', 'Other'],
  },
  {
    code: 'Panel',
    name: 'Panel',
    shortCode: 'Panel',
    nameHi: 'पैनल',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 1,
    aliases: ['panel', 'panels', 'पैनल'],
    categories: ['Electrical', 'Other'],
  },
  {
    code: 'Board',
    name: 'Board',
    shortCode: 'Board',
    nameHi: 'बोर्ड',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 1,
    aliases: ['board', 'boards', 'switch board', 'बोर्ड'],
    categories: ['Electrical', 'Other'],
  },
  {
    code: 'Tray',
    name: 'Tray',
    shortCode: 'Tray',
    nameHi: 'ट्रे',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 30,
    defaultInnerUnit: 'Piece',
    aliases: ['tray', 'trays', 'ट्रे'],
    categories: ['Vegetables', 'Fruits', 'Dairy', 'Other'],
  },
  {
    code: 'Crate',
    name: 'Crate',
    shortCode: 'Crate',
    nameHi: 'क्रेट',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 20,
    defaultInnerUnit: 'Kg',
    aliases: ['crate', 'crates', 'क्रेट'],
    categories: ['Vegetables', 'Fruits', 'Other'],
  },
  {
    code: 'Tub',
    name: 'Tub',
    shortCode: 'Tub',
    nameHi: 'टब',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Kg',
    aliases: ['tub', 'tubs', 'टब'],
    categories: ['Dairy', 'Other'],
  },
  {
    code: 'Trolley',
    name: 'Trolley',
    shortCode: 'Trolley',
    nameHi: 'ट्रॉली',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 100,
    defaultInnerUnit: 'Cu.Ft',
    aliases: ['trolley', 'trolly', 'ट्रॉली'],
    categories: ['Building Material', 'Other'],
    legacyExisting: true,
  },

  // ── MEDICAL / PHARMA ──────────────────────────────────────────────────────
  {
    code: 'Tablet',
    name: 'Tablet',
    shortCode: 'Tab',
    nameHi: 'टैबलेट / गोली',
    dimension: 'count',
    baseUnitCode: 'Tablet',
    toBaseFactor: 1,
    aliases: ['tab', 'tabs', 'tablet', 'tablets', 'टैबलेट', 'गोली'],
    categories: ['Medical', 'Other'],
  },
  {
    code: 'Capsule',
    name: 'Capsule',
    shortCode: 'Cap',
    nameHi: 'कैप्सूल',
    dimension: 'count',
    baseUnitCode: 'Capsule',
    toBaseFactor: 1,
    aliases: ['cap', 'caps', 'capsule', 'capsules', 'कैप्सूल'],
    categories: ['Medical', 'Other'],
  },
  {
    code: 'Strip',
    name: 'Strip',
    shortCode: 'Strip',
    nameHi: 'पत्ता / स्ट्रिप',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 10,
    defaultInnerUnit: 'Tablet',
    aliases: ['strip', 'strips', 'पत्ता', 'स्ट्रिप'],
    categories: ['Medical', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Blister',
    name: 'Blister',
    shortCode: 'Blstr',
    nameHi: 'ब्लिस्टर पैक',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 10,
    defaultInnerUnit: 'Tablet',
    aliases: ['blister', 'blisters', 'blister pack', 'ब्लिस्टर'],
    categories: ['Medical', 'Other'],
  },
  {
    code: 'Syrup Bottle',
    name: 'Syrup Bottle',
    shortCode: 'Syr Btl',
    nameHi: 'सिरप बोतल',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['syrup bottle', 'syrup', 'सिरप बोतल'],
    categories: ['Medical', 'Other'],
  },
  {
    code: 'Vial',
    name: 'Vial',
    shortCode: 'Vial',
    nameHi: 'शीशी / वायल',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['vial', 'vials', 'वायल', 'शीशी'],
    categories: ['Medical', 'Other'],
  },
  {
    code: 'Ampoule',
    name: 'Ampoule',
    shortCode: 'Amp',
    nameHi: 'एम्प्यूल',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['amp', 'ampoule', 'ampoules', 'एम्प्यूल'],
    categories: ['Medical', 'Other'],
  },
  {
    code: 'Injection',
    name: 'Injection',
    shortCode: 'Inj',
    nameHi: 'इंजेक्शन',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 1,
    aliases: ['inj', 'injection', 'injections', 'इंजेक्शन'],
    categories: ['Medical', 'Other'],
  },
  {
    code: 'Cream',
    name: 'Cream',
    shortCode: 'Cream',
    nameHi: 'क्रीम',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['cream', 'creams', 'क्रीम'],
    categories: ['Medical', 'Other'],
  },
  {
    code: 'Ointment',
    name: 'Ointment',
    shortCode: 'Oint',
    nameHi: 'मलहम / ऑइंटमेंट',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['ointment', 'ointments', 'मलहम', 'ऑइंटमेंट'],
    categories: ['Medical', 'Other'],
  },
  {
    code: 'Drop',
    name: 'Drop',
    shortCode: 'Drop',
    nameHi: 'ड्रॉप / बूँद',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['drop', 'drops', 'eye drop', 'ear drop', 'ड्रॉप'],
    categories: ['Medical', 'Other'],
  },
  {
    code: 'Syringe',
    name: 'Syringe',
    shortCode: 'Syr',
    nameHi: 'सिरिंज',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 1,
    aliases: ['syringe', 'syringes', 'सिरिंज'],
    categories: ['Medical', 'Other'],
  },
  {
    code: 'Medical Device Unit',
    name: 'Medical Device Unit',
    shortCode: 'Med Unit',
    nameHi: 'मेडिकल डिवाइस यूनिट',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 1,
    aliases: ['medical device', 'medical device unit', 'device unit', 'मेडिकल डिवाइस'],
    categories: ['Medical', 'Other'],
  },

  // ── CONTAINERS / LIQUIDS / STATIONERY ─────────────────────────────────────
  {
    code: 'Bottle',
    name: 'Bottle',
    shortCode: 'Btl',
    nameHi: 'बोतल',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Litre',
    aliases: ['btl', 'bottle', 'bottles', 'बोतल'],
    categories: ['Grocery', 'Paint', 'Restaurant', 'Medical', 'Cosmetics', 'Dairy', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Jar',
    name: 'Jar',
    shortCode: 'Jar',
    nameHi: 'जार',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Kg',
    aliases: ['jar', 'jars', 'जार'],
    categories: ['Grocery', 'Cosmetics', 'Other'],
  },
  {
    code: 'Can',
    name: 'Can',
    shortCode: 'Can',
    nameHi: 'कैन',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Litre',
    aliases: ['can', 'cans', 'कैन'],
    categories: ['Paint', 'Other'],
  },
  {
    code: 'Tin',
    name: 'Tin',
    shortCode: 'Tin',
    nameHi: 'टिन / पीपा',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 15,
    defaultInnerUnit: 'Kg',
    aliases: ['tin', 'tins', 'टिन', 'पीपा'],
    categories: ['Paint', 'Other'],
  },
  {
    code: 'Bucket',
    name: 'Bucket',
    shortCode: 'Bkt',
    nameHi: 'बाल्टी',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 20,
    defaultInnerUnit: 'Litre',
    aliases: ['bkt', 'bucket', 'buckets', 'बाल्टी'],
    categories: ['Paint', 'Other'],
  },
  {
    code: 'Drum',
    name: 'Drum',
    shortCode: 'Drum',
    nameHi: 'ड्रम',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 200,
    defaultInnerUnit: 'Litre',
    aliases: ['drum', 'drums', 'ड्रम'],
    categories: ['Paint', 'Electrical', 'Other'],
  },
  {
    code: 'Barrel',
    name: 'Barrel',
    shortCode: 'Bbl',
    nameHi: 'बैरल',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 200,
    defaultInnerUnit: 'Litre',
    aliases: ['bbl', 'barrel', 'barrels', 'बैरल'],
    categories: ['Other'],
  },
  {
    code: 'Tube',
    name: 'Tube',
    shortCode: 'Tube',
    nameHi: 'ट्यूब',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['tube', 'tubes', 'ट्यूब'],
    categories: ['Medical', 'Cosmetics', 'Other'],
  },
  {
    code: 'Cartridge',
    name: 'Cartridge',
    shortCode: 'Ctg',
    nameHi: 'कार्ट्रिज',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 1,
    defaultInnerUnit: 'Piece',
    aliases: ['cartridge', 'cartridges', 'कार्ट्रिज'],
    categories: ['Stationery', 'Other'],
  },
  {
    code: 'Ream',
    name: 'Ream',
    shortCode: 'Ream',
    nameHi: 'रिम (५०० शीट)',
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: 500,
    defaultInnerUnit: 'Sheet',
    aliases: ['ream', 'reams', 'रिम'],
    categories: ['Stationery', 'Other'],
  },
  {
    code: 'Book',
    name: 'Book',
    shortCode: 'Book',
    nameHi: 'किताब / कॉपी',
    dimension: 'count',
    baseUnitCode: 'Piece',
    toBaseFactor: 1,
    aliases: ['book', 'books', 'किताब'],
    categories: ['Stationery', 'Other'],
  },

  // ── FOOD & SERVING ────────────────────────────────────────────────────────
  {
    code: 'Plate',
    name: 'Plate',
    shortCode: 'Plate',
    nameHi: 'प्लेट',
    dimension: 'food',
    aliases: ['plate', 'plates', 'प्लेट'],
    categories: ['Restaurant', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Portion',
    name: 'Portion',
    shortCode: 'Portion',
    nameHi: 'पोर्शन',
    dimension: 'food',
    aliases: ['portion', 'portions', 'पोर्शन'],
    categories: ['Restaurant', 'Other'],
  },
  {
    code: 'Thali',
    name: 'Thali',
    shortCode: 'Thali',
    nameHi: 'थाली',
    dimension: 'food',
    aliases: ['thali', 'thalis', 'थाली'],
    categories: ['Restaurant', 'Other'],
  },
  {
    code: 'Half',
    name: 'Half',
    shortCode: 'Half',
    nameHi: 'हाफ',
    dimension: 'food',
    aliases: ['half', 'हाफ'],
    categories: ['Restaurant', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Full',
    name: 'Full',
    shortCode: 'Full',
    nameHi: 'फुल',
    dimension: 'food',
    aliases: ['full', 'फुल'],
    categories: ['Restaurant', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Cup',
    name: 'Cup',
    shortCode: 'Cup',
    nameHi: 'कप',
    dimension: 'food',
    aliases: ['cup', 'cups', 'कप'],
    categories: ['Restaurant', 'Other'],
    legacyExisting: true,
  },
  {
    code: 'Glass',
    name: 'Glass',
    shortCode: 'Glass',
    nameHi: 'गिलास',
    dimension: 'food',
    aliases: ['glass', 'गिलास'],
    categories: ['Restaurant', 'Other'],
  },
  {
    code: 'Bowl',
    name: 'Bowl',
    shortCode: 'Bowl',
    nameHi: 'कटोरा / बाउल',
    dimension: 'food',
    aliases: ['bowl', 'बाउल', 'कटोरा'],
    categories: ['Restaurant', 'Other'],
  },
  {
    code: 'Serving',
    name: 'Serving',
    shortCode: 'Srv',
    nameHi: 'सर्विंग',
    dimension: 'food',
    aliases: ['serving', 'servings', 'सर्विंग'],
    categories: ['Restaurant', 'Other'],
  },
  {
    code: 'Slice',
    name: 'Slice',
    shortCode: 'Slice',
    nameHi: 'स्लाइस',
    dimension: 'food',
    aliases: ['slice', 'slices', 'स्लाइस'],
    categories: ['Restaurant', 'Other'],
  },
  {
    code: 'Loaf',
    name: 'Loaf',
    shortCode: 'Loaf',
    nameHi: 'लोफ (पाव)',
    dimension: 'food',
    aliases: ['loaf', 'loaves', 'लोफ'],
    categories: ['Other'],
  },

  // ── AGRICULTURE (Retained in Other for legacy products) ───────────────────
  {
    code: 'Acre',
    name: 'Acre',
    shortCode: 'Acre',
    nameHi: 'एकड़',
    dimension: 'agriculture',
    baseUnitCode: 'Sq.Ft',
    toBaseFactor: 43_560,
    aliases: ['acre', 'acres', 'एकड़'],
    categories: ['Other'],
  },
  {
    code: 'Bigha',
    name: 'Bigha',
    shortCode: 'Bigha',
    nameHi: 'बीघा',
    dimension: 'agriculture',
    baseUnitCode: 'Sq.Ft',
    toBaseFactor: 27_225,
    aliases: ['bigha', 'बीघा'],
    categories: ['Other'],
  },
  {
    code: 'Hectare',
    name: 'Hectare',
    shortCode: 'Ha',
    nameHi: 'हेक्टेयर',
    dimension: 'agriculture',
    baseUnitCode: 'Sq.Ft',
    toBaseFactor: 107_639.1,
    aliases: ['ha', 'hectare', 'hectares', 'हेक्टेयर'],
    categories: ['Other'],
  },
];

export function normalizeUnitKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Pure merge helper: overlays Firestore dynamic records (admin edits, new master units,
 * disabled flags, and retailer custom units) onto the static baseline MASTER_UNITS
 * without creating duplicates.
 */
export function mergeDynamicMasterUnits(
  baseUnits: readonly MasterUnitDefinition[],
  dynamicRecords: readonly DynamicSellingUnitRecord[] = []
): MasterUnitDefinition[] {
  const byLowerCode = new Map<string, MasterUnitDefinition>();
  for (const unit of baseUnits) {
    byLowerCode.set(unit.code.toLowerCase(), {
      ...unit,
      categories: [...unit.categories],
      aliases: unit.aliases ? [...unit.aliases] : undefined,
      source: unit.source || 'master',
      disabled: Boolean(unit.disabled),
    });
  }

  for (const rec of dynamicRecords) {
    if (!rec || !rec.code?.trim()) continue;
    const key = rec.code.trim().toLowerCase();
    const existing = byLowerCode.get(key);
    const cleanCats = Array.isArray(rec.categories)
      ? rec.categories.filter((c): c is BusinessUnitCategory =>
          (ALL_BUSINESS_UNIT_CATEGORIES as readonly string[]).includes(c)
        )
      : [];
    const merged: MasterUnitDefinition = {
      ...(existing || {
        code: rec.code.trim(),
        name: rec.name.trim(),
        shortCode: rec.shortCode.trim(),
        nameHi: rec.nameHi.trim(),
        dimension: rec.dimension || 'packaging',
        categories: cleanCats.length > 0 ? cleanCats : ['Other'],
      }),
      code: existing ? existing.code : rec.code.trim(),
      name: rec.name?.trim() || existing?.name || rec.code.trim(),
      shortCode: rec.shortCode?.trim() || existing?.shortCode || rec.code.trim(),
      nameHi: rec.nameHi?.trim() || existing?.nameHi || rec.name?.trim() || rec.code.trim(),
      dimension: rec.dimension || existing?.dimension || 'packaging',
      baseUnitCode: rec.baseUnitCode ?? existing?.baseUnitCode,
      toBaseFactor:
        typeof rec.toBaseFactor === 'number' && Number.isFinite(rec.toBaseFactor) && rec.toBaseFactor > 0
          ? rec.toBaseFactor
          : existing?.toBaseFactor,
      configurable: typeof rec.configurable === 'boolean' ? rec.configurable : existing?.configurable,
      defaultPackFactor:
        typeof rec.defaultPackFactor === 'number' && rec.defaultPackFactor > 0
          ? rec.defaultPackFactor
          : existing?.defaultPackFactor,
      defaultInnerUnit: rec.defaultInnerUnit ?? existing?.defaultInnerUnit,
      aliases:
        Array.isArray(rec.aliases) && rec.aliases.length > 0
          ? Array.from(new Set([...(existing?.aliases || []), ...rec.aliases]))
          : existing?.aliases,
      categories: cleanCats.length > 0 ? cleanCats : existing?.categories || ['Other'],
      disabled: Boolean(rec.disabled),
      source: rec.source || existing?.source || 'admin',
      docId: rec.id,
      createdByUid: rec.createdByUid,
      shopId: rec.shopId,
    };
    byLowerCode.set(key, merged);
  }

  return Array.from(byLowerCode.values());
}

// Live runtime registry (initialized to static MASTER_UNITS, overlaid when Firestore loads)
let activeDynamicRecords: DynamicSellingUnitRecord[] = [];
let activeUnits: MasterUnitDefinition[] = mergeDynamicMasterUnits(MASTER_UNITS, []);
let MASTER_BY_LOWER_CODE = new Map<string, MasterUnitDefinition>();
let ALIAS_TO_CANONICAL = new Map<string, string>();

function rebuildLookupMaps() {
  MASTER_BY_LOWER_CODE = new Map<string, MasterUnitDefinition>();
  ALIAS_TO_CANONICAL = new Map<string, string>();
  for (const def of activeUnits) {
    MASTER_BY_LOWER_CODE.set(def.code.toLowerCase(), def);
    ALIAS_TO_CANONICAL.set(def.code.toLowerCase(), def.code);
    ALIAS_TO_CANONICAL.set(def.name.toLowerCase(), def.code);
    ALIAS_TO_CANONICAL.set(def.shortCode.toLowerCase(), def.code);
    ALIAS_TO_CANONICAL.set(def.nameHi.toLowerCase(), def.code);
    if (def.aliases) {
      for (const alias of def.aliases) {
        ALIAS_TO_CANONICAL.set(alias.trim().toLowerCase(), def.code);
      }
    }
  }
}

rebuildLookupMaps();

/**
 * Updates the active unit registry from Firestore `sellingUnits` records.
 */
export function setDynamicSellingUnits(records: readonly DynamicSellingUnitRecord[]): void {
  activeDynamicRecords = Array.isArray(records) ? [...records] : [];
  activeUnits = mergeDynamicMasterUnits(MASTER_UNITS, activeDynamicRecords);
  rebuildLookupMaps();
}

/**
 * Immediately registers or updates a single selling unit (e.g., a newly created
 * custom unit) in the live in-memory registry so it is remembered right away
 * before a Firestore refresh completes.
 */
export function upsertDynamicSellingUnitLocal(record: DynamicSellingUnitRecord): void {
  if (!record || !record.code?.trim()) return;
  const codeKey = record.code.trim().toLowerCase();
  const next = activeDynamicRecords.filter(
    (r) => r.id !== record.id && r.code.trim().toLowerCase() !== codeKey
  );
  next.push({ ...record, categories: [...record.categories] });
  activeDynamicRecords = next;
  activeUnits = mergeDynamicMasterUnits(MASTER_UNITS, activeDynamicRecords);
  rebuildLookupMaps();
}

export function getActiveMasterUnits(options?: {
  includeDisabled?: boolean;
}): MasterUnitDefinition[] {
  if (options?.includeDisabled) return [...activeUnits];
  return activeUnits.filter((u) => !u.disabled);
}

/**
 * Resolves any unit string or alias (`pcs`, `Pcs`, `kg`, `Pack`, `Metric Ton`, `Unit`, etc.)
 * to the canonical OPM MART unit code (or returns cleaned original for custom units).
 */
export function canonicalizeUnitCode(
  raw: string | undefined | null,
  customUnits?: CustomUnitDefinition[]
): string {
  const clean = String(raw || '').trim();
  if (!clean) return 'Piece';
  const norm = normalizeUnitKey(clean);
  const hit = ALIAS_TO_CANONICAL.get(norm);
  if (hit) return hit;

  if (customUnits?.length) {
    const customHit = customUnits.find(
      (c) =>
        normalizeUnitKey(c.code) === norm ||
        normalizeUnitKey(c.name) === norm ||
        normalizeUnitKey(c.shortCode) === norm
    );
    if (customHit) return customHit.code;
  }

  return clean;
}

export function findMasterUnit(
  raw: string | undefined | null
): MasterUnitDefinition | undefined {
  if (!raw) return undefined;
  const canonical = canonicalizeUnitCode(raw);
  return MASTER_BY_LOWER_CODE.get(canonical.toLowerCase());
}

/**
 * Maps any free-text shop category / product category string to one of the exact 18
 * standardized BusinessUnitCategory buckets.
 */
export function resolveBusinessUnitCategory(raw?: string): BusinessUnitCategory {
  const norm = String(raw || '').trim().toLowerCase();
  if (!norm) return 'Other';

  // Exact canonical match first (case-insensitive)
  const exact = ALL_BUSINESS_UNIT_CATEGORIES.find((c) => c.toLowerCase() === norm);
  if (exact) return exact;

  // Separate Fruits vs Vegetables cleanly
  if (/\b(vegetable|vegetables|veggie|veggies|sabzi|sabji|leafy|root veg|organic veg|tomato|onion|potato)\b/.test(norm)) {
    return 'Vegetables';
  }
  if (/\b(fruit|fruits|mango|apple|banana|dry fruit|dry fruits|seasonal fruit|imported fruit|juice)\b/.test(norm)) {
    return 'Fruits';
  }
  if (/\b(grocery|kirana|fmcg|grain|grains|flour|flours|spice|spices|cooking oil|snack|snacks|provision|supermarket|general store|staple|staples)\b/.test(norm)) {
    return 'Grocery';
  }
  if (/\b(dairy|milk|paneer|cheese|butter|curd|yogurt|ghee|ice cream)\b/.test(norm)) {
    return 'Dairy';
  }
  if (/\b(building|cement|brick|bricks|sand|steel|tmt|aggregate|tile|tiles|plywood|marble|granite|construction|sariya|morang|gitti)\b/.test(norm)) {
    return 'Building Material';
  }
  if (/\b(hardware|sanitary|sanitaryware|plumbing|plumb|pipe|pipes|bath|tool|tools|lock|locks|fitting|fittings|faucet|nut|bolt|screw)\b/.test(norm)) {
    return 'Hardware & Sanitary';
  }
  if (/\b(paint|paints|chemical|chemicals|primer|putty|varnish|enamel|distemper|coat|coating|solvent|polish)\b/.test(norm)) {
    return 'Paint';
  }
  if (/\b(cloth|clothes|clothing|garment|garments|apparel|fashion|saree|shirt|wear|textile|fabric|tailor|kurti|jeans|readymade)\b/.test(norm)) {
    return 'Clothing';
  }
  if (/\b(mobile|phone|smartphone|smartphones|charger|earbud|earbuds|tempered|cover|screen guard|sim|recharge)\b/.test(norm)) {
    return 'Mobile';
  }
  // Separate Electrical vs Electronics cleanly
  if (/\b(electrical|electricals|electrician|wire|wires|cable|cables|switch|switches|mcb|coil|panel|board|conduit|socket|plug|holder|distribution box)\b/.test(norm)) {
    return 'Electrical';
  }
  if (/\b(electronic|electronics|appliance|appliances|tv|fridge|washing|cooler|inverter|gadget|gadgets|laptop|speaker|led|fan|fans|bulb|ac)\b/.test(norm)) {
    return 'Electronics';
  }
  if (/\b(medical|pharmacy|chemist|medicine|medicines|health|pharma|clinic|surgical|drug|drugs|tablet|syrup|capsule|injection|otc)\b/.test(norm)) {
    return 'Medical';
  }
  if (/\b(furniture|sofa|bed|beds|chair|chairs|table|tables|desk|wardrobe|mattress|wood|woodwork|carpenter)\b/.test(norm)) {
    return 'Furniture';
  }
  if (/\b(footwear|shoe|shoes|sandal|sandals|slipper|slippers|chappal|boot|boots|sneaker|sneakers)\b/.test(norm)) {
    return 'Footwear';
  }
  if (/\b(restaurant|food|cafe|hotel|meal|meals|tiffin|fast food|dhaba|kitchen|catering|dish|thali|beverage|beverages|sweet|sweets|bakery)\b/.test(norm)) {
    return 'Restaurant';
  }
  if (/\b(stationery|stationary|book|books|pen|pens|notebook|notebooks|paper|office|school|art|register|pencil)\b/.test(norm)) {
    return 'Stationery';
  }
  if (/\b(cosmetic|cosmetics|beauty|salon|skincare|skin care|makeup|hair care|perfume|parlour|lipstick|shampoo|jewellery|bangles)\b/.test(norm)) {
    return 'Cosmetics';
  }
  return 'Other';
}

export function getMasterUnitLabel(
  unit: string | undefined | null,
  lang: LanguageCode = 'en',
  customUnits?: CustomUnitDefinition[]
): string {
  const clean = String(unit || '').trim();
  if (!clean) return lang === 'hi' ? 'पीस' : 'Piece';

  const master = findMasterUnit(clean);
  if (master) {
    return lang === 'hi' ? master.nameHi : master.code;
  }

  if (customUnits?.length) {
    const norm = normalizeUnitKey(clean);
    const custom = customUnits.find(
      (c) => normalizeUnitKey(c.code) === norm || normalizeUnitKey(c.name) === norm
    );
    if (custom) {
      return lang === 'hi' ? custom.nameHi || custom.name : custom.name;
    }
  }

  return clean;
}

export function getUnitShortCode(
  unit: string | undefined | null,
  customUnits?: CustomUnitDefinition[]
): string {
  const clean = String(unit || '').trim();
  if (!clean) return 'Pcs';
  const master = findMasterUnit(clean);
  if (master) return master.shortCode;
  if (customUnits?.length) {
    const norm = normalizeUnitKey(clean);
    const custom = customUnits.find(
      (c) => normalizeUnitKey(c.code) === norm || normalizeUnitKey(c.name) === norm
    );
    if (custom) return custom.shortCode;
  }
  return clean;
}

/**
 * Deduplicates any combination of unit strings by canonical identity
 * (so `Pcs` and `Piece`, `kg` and `Kg`, `Pack` and `Packet`, `Metric Ton` and `Ton` never repeat).
 */
export function mergeUniqueUnits(...lists: Array<Array<string | undefined | null>>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const raw of list) {
      if (!raw || !String(raw).trim()) continue;
      const canonical = canonicalizeUnitCode(raw);
      const key = canonical.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(canonical);
      }
    }
  }
  return out;
}

/**
 * Returns ONLY enabled units assigned to the given category (for `'Other'`, returns
 * the full searchable master unit library), plus any custom units scoped to that category.
 */
export function getUnitsForCategory(
  category?: string,
  customUnits?: CustomUnitDefinition[],
  options?: { includeDisabled?: boolean }
): MasterUnitDefinition[] {
  const resolved = resolveBusinessUnitCategory(category);
  const basePool = options?.includeDisabled
    ? activeUnits
    : activeUnits.filter((u) => !u.disabled);

  const matching =
    resolved === 'Other'
      ? basePool
      : basePool.filter((u) => u.categories.includes(resolved));

  if (customUnits?.length) {
    const seen = new Set(matching.map((u) => u.code.toLowerCase()));
    const extras: MasterUnitDefinition[] = customUnits
      .filter((c) => {
        if (!c || !c.name?.trim()) return false;
        if (seen.has(c.code.toLowerCase())) return false;
        if (resolved !== 'Other' && c.category && c.category !== resolved) return false;
        return true;
      })
      .map((c) => ({
        code: c.code,
        name: c.name,
        shortCode: c.shortCode,
        nameHi: c.nameHi || c.name,
        dimension: 'packaging',
        configurable: true,
        defaultPackFactor: c.factor,
        defaultInnerUnit: c.relativeUnit,
        categories: [c.category || resolved],
        source: 'custom',
      }));
    return [...extras, ...matching];
  }
  return matching;
}

/**
 * Centralized default selling unit for each of the exact 18 OPM MART categories.
 */
export const CATEGORY_DEFAULT_UNIT: Record<BusinessUnitCategory, string> = {
  Grocery: 'Kg',
  Clothing: 'Piece',
  'Building Material': 'Bag',
  Paint: 'Litre',
  'Hardware & Sanitary': 'Piece',
  Restaurant: 'Plate',
  Vegetables: 'Kg',
  Fruits: 'Kg',
  Electronics: 'Piece',
  Electrical: 'Piece',
  Mobile: 'Piece',
  Footwear: 'Pair',
  Furniture: 'Piece',
  Medical: 'Strip',
  Stationery: 'Piece',
  Cosmetics: 'Piece',
  Dairy: 'Litre',
  Other: 'Piece',
};

/**
 * Returns the canonical enabled default unit for the given category.
 * If the preferred default was disabled by Admin, falls back to the first
 * enabled unit in that category.
 */
export function getDefaultUnitForCategory(category?: string): string {
  const resolved = resolveBusinessUnitCategory(category);
  const preferred = CATEGORY_DEFAULT_UNIT[resolved] || 'Piece';
  const available = getUnitsForCategory(resolved);
  const hit = available.find((u) => u.code.toLowerCase() === preferred.toLowerCase());
  if (hit) return hit.code;
  return available[0]?.code || 'Piece';
}

/**
 * Detects the closest specific business category from a product name when the
 * retailer has chosen the general `Other` category, so relevant units float to
 * the top automatically without restricting the full master library.
 */
export function detectCategoryFromProductName(productName?: string): BusinessUnitCategory {
  const norm = String(productName || '').trim().toLowerCase();
  if (!norm) return 'Other';
  const direct = resolveBusinessUnitCategory(norm);
  if (direct !== 'Other') return direct;

  if (/\b(rice|basmati|dal|lentil|atta|wheat|sugar|salt|tea|coffee|poha|suji|besan|mustard|turmeric|masala|biscuit|noodle|pasta|maggi|chips|soya|rajma|chana|jaggery|gur)\b/.test(norm)) {
    return 'Grocery';
  }
  if (/\b(tomato|potato|onion|carrot|cabbage|cauliflower|brinjal|spinach|palak|bhindi|ginger|garlic|chilli|mirch|lemon|cucumber|beans|peas|matar|gobhi|lauki)\b/.test(norm)) {
    return 'Vegetables';
  }
  if (/\b(apple|mango|banana|orange|grape|papaya|guava|pomegranate|watermelon|muskmelon|kiwi|strawberry|pineapple|pear|peach|lychee|coconut|dates|almond|cashew|kaju|badam)\b/.test(norm)) {
    return 'Fruits';
  }
  if (/\b(milk|paneer|dahi|curd|ghee|butter|lassi|chaas|khoya|mawa|cream|cheese|icecream|kulfi|toned|full cream)\b/.test(norm)) {
    return 'Dairy';
  }
  if (/\b(paracetamol|crocin|dolo|ibuprofen|aspirin|cough|antibiotic|vitamin|calcium|zinc|sanitizer|bandage|gauze|ors|thermometer|bp|oximeter|insulin|ointment|balm|eye drop|ear drop)\b/.test(norm)) {
    return 'Medical';
  }
  if (/\b(biryani|pizza|burger|momos|chowmein|samosa|dosa|idli|paratha|roti|naan|paneer tikka|dal makhani|noodles|sandwich|roll|shake|lassi|chai)\b/.test(norm)) {
    return 'Restaurant';
  }
  if (/\b(jeans|trouser|pant|tshirt|t-shirt|kurta|kurti|lehenga|dupatta|salwar|legging|blouse|jacket|sweater|hoodie|uniform|bedsheet|curtain|towel|cotton)\b/.test(norm)) {
    return 'Clothing';
  }
  if (/\b(cement|sariya|tmt|rod|bar|balu|morang|gitti|brick|tile|granite|marble|ply|plywood|putty|concrete|iron rod|ms pipe|steel sheet)\b/.test(norm)) {
    return 'Building Material';
  }
  if (/\b(asian paints|berger|nerolac|dulux|emulsion|primer|enamel|distemper|varnish|thinner|turpentine|wood polish|waterproof|paint)\b/.test(norm)) {
    return 'Paint';
  }
  if (/\b(wrench|hammer|drill|screwdriver|pliers|hinge|handle|padlock|tap|faucet|shower|commode|wash basin|cpvc|upvc|pvc pipe|elbow|tee|valve|clamp|sealant|teflon)\b/.test(norm)) {
    return 'Hardware & Sanitary';
  }
  if (/\b(mcb|rccb|wire|cable|switchboard|modular switch|regulator|socket|plug|extension|batten|conduit|junction box|distribution|copper wire|inverter battery)\b/.test(norm)) {
    return 'Electrical';
  }
  if (/\b(bulb|led|tube light|ceiling fan|table fan|tv|television|fridge|refrigerator|cooler|geyser|mixer|grinder|iron|toaster|heater|oven|microwave|trimmer|headphone|bluetooth speaker)\b/.test(norm)) {
    return 'Electronics';
  }
  if (/\b(iphone|samsung|redmi|realme|vivo|oppo|oneplus|pixel|charger|power bank|earphone|earbuds|neckband|usb|type-c|back cover|tempered glass|mobile stand)\b/.test(norm)) {
    return 'Mobile';
  }
  if (/\b(shoes|shoe|sandal|slipper|chappal|flip flop|loafer|sneaker|heel|crocs|floaters|mojari|jutti)\b/.test(norm)) {
    return 'Footwear';
  }
  if (/\b(sofa|bed|almirah|cupboard|wardrobe|dining table|study table|office chair|recliner|mattress|bookshelf|tv unit|stool|bench)\b/.test(norm)) {
    return 'Furniture';
  }
  if (/\b(notebook|register|diary|ball pen|gel pen|pencil|eraser|sharpener|ruler|geometry|chart paper|a4 paper|ream|stapler|marker|highlighter|crayon|glue|scissor|file folder)\b/.test(norm)) {
    return 'Stationery';
  }
  if (/\b(lipstick|foundation|kajal|eyeliner|mascara|compact|serum|moisturizer|sunscreen|face wash|facewash|shampoo|conditioner|hair oil|perfume|deo|deodorant|lotion|body wash|nail polish)\b/.test(norm)) {
    return 'Cosmetics';
  }
  return 'Other';
}

/**
 * Returns the full master unit library with units matching the product name's
 * detected category ranked first (used when category is `'Other'`).
 */
export function suggestUnitsForOtherCategory(
  productName?: string,
  customUnits?: CustomUnitDefinition[]
): { detectedCategory: BusinessUnitCategory; units: MasterUnitDefinition[] } {
  const detectedCategory = detectCategoryFromProductName(productName);
  const allUnits = getUnitsForCategory('Other', customUnits);
  if (detectedCategory === 'Other') {
    return { detectedCategory, units: allUnits };
  }
  const sorted = [...allUnits].sort((a, b) => {
    const aMatch = a.categories.includes(detectedCategory) ? 0 : 1;
    const bMatch = b.categories.includes(detectedCategory) ? 0 : 1;
    return aMatch - bMatch;
  });
  return { detectedCategory, units: sorted };
}

/**
 * Strictly checks whether a unit code is valid (enabled & assigned) for the given
 * business category.
 * - For the 17 specific categories: returns `true` only if the unit belongs to
 *   that category (or is a custom unit scoped to that category / unscoped).
 * - For `'Other'`: returns `true` for any enabled master unit or custom unit.
 * - Empty/whitespace units always return `false`.
 */
export function isUnitValidForCategory(
  unit: string | undefined | null,
  category?: string,
  customUnits?: CustomUnitDefinition[]
): boolean {
  const raw = String(unit || '').trim();
  if (!raw) return false;

  const resolved = resolveBusinessUnitCategory(category);
  const canonical = canonicalizeUnitCode(raw, customUnits);
  const norm = normalizeUnitKey(canonical);

  // Check product-level custom units first
  if (customUnits?.length) {
    const cu = customUnits.find(
      (c) =>
        normalizeUnitKey(c.code) === norm ||
        normalizeUnitKey(c.name) === norm ||
        normalizeUnitKey(c.shortCode) === norm
    );
    if (cu) {
      if (resolved === 'Other') return true;
      if (!cu.category || cu.category === resolved) return true;
      return false;
    }
  }

  const def = MASTER_BY_LOWER_CODE.get(canonical.toLowerCase());
  if (!def || def.disabled) return false;
  if (resolved === 'Other') return true;
  return def.categories.includes(resolved);
}

/**
 * Cleans stale incompatible unit role selections, selling unit rows, and conversion
 * factors when switching to a new category, while preserving product `customUnits`.
 */
export function sanitizeUnitConfigForCategory(
  unitConfig: ProductUnitConfig | undefined,
  nextCategory?: string
): { nextConfig: ProductUnitConfig | undefined; clearedRoles: string[] } {
  if (!unitConfig) return { nextConfig: undefined, clearedRoles: [] };
  const customUnits = unitConfig.customUnits;
  const clearedRoles: string[] = [];
  const next: ProductUnitConfig = {};

  const roleKeys: Array<
    'purchaseUnit' | 'sellingUnit' | 'stockUnit' | 'wholesaleUnit' | 'retailUnit'
  > = ['purchaseUnit', 'sellingUnit', 'stockUnit', 'wholesaleUnit', 'retailUnit'];

  for (const key of roleKeys) {
    const val = unitConfig[key];
    if (val && String(val).trim()) {
      if (isUnitValidForCategory(val, nextCategory, customUnits)) {
        next[key] = canonicalizeUnitCode(val, customUnits);
      } else {
        clearedRoles.push(key);
      }
    }
  }

  if (Array.isArray(unitConfig.sellingUnits) && unitConfig.sellingUnits.length > 0) {
    const keptRows = unitConfig.sellingUnits.filter((row) =>
      isUnitValidForCategory(row.unit, nextCategory, customUnits)
    );
    if (keptRows.length > 0) next.sellingUnits = keptRows;
    if (keptRows.length < unitConfig.sellingUnits.length) clearedRoles.push('sellingUnits');
  }

  if (unitConfig.conversions && Object.keys(unitConfig.conversions).length > 0) {
    const keptConversions: Record<string, number> = {};
    for (const [k, v] of Object.entries(unitConfig.conversions)) {
      if (isUnitValidForCategory(k, nextCategory, customUnits)) {
        keptConversions[k] = v;
      }
    }
    if (Object.keys(keptConversions).length > 0) next.conversions = keptConversions;
  }

  if (customUnits && customUnits.length > 0) {
    next.customUnits = customUnits;
  }

  return {
    nextConfig: Object.keys(next).length > 0 ? next : undefined,
    clearedRoles,
  };
}

/**
 * Category-strict unit search:
 * - For any of the 17 specific business categories, `strictCategoryFilter` defaults to `true`,
 *   ensuring unrelated units (e.g., Building Material units inside Medical, or Medical units inside Electrical)
 *   are NEVER shown.
 * - For `'Other'` (or omitted category), the full comprehensive master library is searchable.
 */
export function searchUnits(
  query: string,
  options?: {
    category?: string;
    productName?: string;
    dimension?: UnitDimension | 'all';
    customUnits?: CustomUnitDefinition[];
    strictCategoryFilter?: boolean;
    includeDisabled?: boolean;
  }
): MasterUnitDefinition[] {
  const norm = normalizeUnitKey(query);
  const resolvedCategory = options?.category
    ? resolveBusinessUnitCategory(options.category)
    : undefined;

  const useStrict =
    resolvedCategory && resolvedCategory !== 'Other'
      ? options?.strictCategoryFilter !== false
      : false;

  const basePool = options?.includeDisabled
    ? activeUnits
    : activeUnits.filter((u) => !u.disabled);

  const customDefs: MasterUnitDefinition[] = (options?.customUnits || [])
    .filter((c) => {
      if (!c || !c.name?.trim()) return false;
      if (useStrict && resolvedCategory && c.category && c.category !== resolvedCategory) {
        return false;
      }
      return true;
    })
    .map((c) => ({
      code: c.code,
      name: c.name,
      shortCode: c.shortCode,
      nameHi: c.nameHi || c.name,
      dimension: 'packaging',
      configurable: true,
      defaultPackFactor: c.factor,
      defaultInnerUnit: c.relativeUnit,
      categories: [c.category || resolvedCategory || 'Other'],
      source: 'custom',
    }));

  // Deduplicate pool by canonical lowercase code (custom entries take priority only if new)
  const seenCodes = new Set<string>();
  const pool: MasterUnitDefinition[] = [];
  for (const u of [...customDefs, ...basePool]) {
    const k = u.code.toLowerCase();
    if (!seenCodes.has(k)) {
      seenCodes.add(k);
      pool.push(u);
    }
  }

  const filtered = pool.filter((u) => {
    if (useStrict && resolvedCategory) {
      if (!u.categories.includes(resolvedCategory)) {
        return false;
      }
    }
    if (options?.dimension && options.dimension !== 'all' && u.dimension !== options.dimension) {
      return false;
    }
    if (!norm) return true;
    if (u.code.toLowerCase().includes(norm)) return true;
    if (u.name.toLowerCase().includes(norm)) return true;
    if (u.shortCode.toLowerCase().includes(norm)) return true;
    if (u.nameHi.toLowerCase().includes(norm)) return true;
    if (u.aliases?.some((a) => a.toLowerCase().includes(norm))) return true;
    return false;
  });

  if (useStrict) return filtered;

  const rankCategory =
    resolvedCategory && resolvedCategory !== 'Other'
      ? resolvedCategory
      : detectCategoryFromProductName(options?.productName);

  if (!rankCategory || rankCategory === 'Other') return filtered;

  return filtered.sort((a, b) => {
    const aMatch = a.categories.includes(rankCategory) ? 0 : 1;
    const bMatch = b.categories.includes(rankCategory) ? 0 : 1;
    return aMatch - bMatch;
  });
}

export interface CustomUnitValidationResult {
  valid: boolean;
  error?: string;
  errorHi?: string;
  normalized?: CustomUnitDefinition;
}

export function validateCustomUnit(
  input: {
    name: string;
    shortCode: string;
    nameHi?: string;
    factor: number;
    relativeUnit: string;
    category?: BusinessUnitCategory;
  },
  existingCustomUnits: CustomUnitDefinition[] = []
): CustomUnitValidationResult {
  const name = String(input.name || '').trim();
  const shortCode = String(input.shortCode || '').trim();
  const relativeUnit = canonicalizeUnitCode(input.relativeUnit, existingCustomUnits);
  const factor = Number(input.factor);

  if (name.length < 2 || name.length > 32) {
    return {
      valid: false,
      error: 'Unit name must be between 2 and 32 characters.',
      errorHi: 'इकाई का नाम २ से ३२ अक्षरों के बीच होना चाहिए।',
    };
  }
  if (shortCode.length < 1 || shortCode.length > 12) {
    return {
      valid: false,
      error: 'Short code must be between 1 and 12 characters.',
      errorHi: 'संक्षिप्त कोड १ से १२ अक्षरों के बीच होना चाहिए।',
    };
  }
  if (!Number.isFinite(factor) || factor <= 0 || factor > 1_000_000) {
    return {
      valid: false,
      error: 'Conversion factor must be a positive number.',
      errorHi: 'रूपांतरण मान ० से अधिक संख्या होना चाहिए।',
    };
  }

  const nameKey = normalizeUnitKey(name);
  const shortKey = normalizeUnitKey(shortCode);

  // Prevent duplicates against active Master Units & aliases
  if (ALIAS_TO_CANONICAL.has(nameKey) || ALIAS_TO_CANONICAL.has(shortKey)) {
    const existingCode = ALIAS_TO_CANONICAL.get(nameKey) || ALIAS_TO_CANONICAL.get(shortKey);
    return {
      valid: false,
      error: `"${existingCode}" already exists in the master unit library.`,
      errorHi: `"${existingCode}" पहले से मास्टर यूनिट सूची में मौजूद है।`,
    };
  }

  // Prevent duplicates against existing custom units
  const dupCustom = existingCustomUnits.find(
    (c) =>
      normalizeUnitKey(c.code) === nameKey ||
      normalizeUnitKey(c.name) === nameKey ||
      normalizeUnitKey(c.shortCode) === shortKey
  );
  if (dupCustom) {
    return {
      valid: false,
      error: `Custom unit "${dupCustom.name}" already exists.`,
      errorHi: `कस्टम यूनिट "${dupCustom.name}" पहले से मौजूद है।`,
    };
  }

  return {
    valid: true,
    normalized: {
      code: name,
      name,
      shortCode,
      ...(input.nameHi?.trim() ? { nameHi: input.nameHi.trim().slice(0, 32) } : {}),
      factor: Math.round(factor * 10000) / 10000,
      relativeUnit,
      ...(input.category ? { category: input.category } : {}),
    },
  };
}

/**
 * Generates a Firestore-safe document ID for a selling unit record.
 */
export function buildSellingUnitDocId(code: string, scopePrefix = 'unit'): string {
  const slug = String(code || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const prefix = String(scopePrefix || 'unit')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 24);
  return `${prefix}-${slug || 'custom'}`.slice(0, 120);
}

/**
 * Converts a quantity from `fromUnit` to `toUnit`.
 * Priority:
 *  1. Identity match (`canonical(from) === canonical(to)`).
 *  2. Product-level `customConversions` (defined relative to `stockUnit`).
 *  3. Product-level `customUnits` (`1 custom = factor × relativeUnit`).
 *  4. Deterministic standard dimension conversion (`Kg↔Gram`, `Litre↔ml`, `Dozen↔Piece`, `Sq.Ft↔Sq.M`, etc.).
 * Returns `null` if units are incompatible and no conversion factor is configured.
 */
export function convertQuantity(
  quantity: number,
  fromUnit: string,
  toUnit: string,
  options?: {
    stockUnit?: string;
    conversions?: Record<string, number>;
    customUnits?: CustomUnitDefinition[];
  }
): number | null {
  const qty = Number(quantity);
  if (!Number.isFinite(qty)) return null;

  const customUnits = options?.customUnits || [];
  const from = canonicalizeUnitCode(fromUnit, customUnits);
  const to = canonicalizeUnitCode(toUnit, customUnits);

  if (from.toLowerCase() === to.toLowerCase()) {
    return qty;
  }

  const factorToStock = new Map<string, number>();
  const stockCode = options?.stockUnit
    ? canonicalizeUnitCode(options.stockUnit, customUnits)
    : undefined;

  if (stockCode) {
    factorToStock.set(stockCode.toLowerCase(), 1);
  }

  if (options?.conversions) {
    for (const [k, rawVal] of Object.entries(options.conversions)) {
      const val = Number(rawVal);
      if (Number.isFinite(val) && val > 0) {
        const canonK = canonicalizeUnitCode(k, customUnits).toLowerCase();
        factorToStock.set(canonK, val);
      }
    }
  }

  const tryCustomFactor = (unitCode: string): { relative: string; factor: number } | undefined => {
    const u = customUnits.find(
      (c) => c.code.toLowerCase() === unitCode.toLowerCase()
    );
    if (!u || !Number.isFinite(u.factor) || u.factor <= 0) return undefined;
    return { relative: canonicalizeUnitCode(u.relativeUnit, customUnits), factor: u.factor };
  };

  const convertStandard = (amount: number, uFrom: string, uTo: string): number | null => {
    if (uFrom.toLowerCase() === uTo.toLowerCase()) return amount;
    const mFrom = findMasterUnit(uFrom);
    const mTo = findMasterUnit(uTo);
    if (
      mFrom &&
      mTo &&
      mFrom.baseUnitCode &&
      mTo.baseUnitCode &&
      mFrom.baseUnitCode === mTo.baseUnitCode &&
      typeof mFrom.toBaseFactor === 'number' &&
      typeof mTo.toBaseFactor === 'number' &&
      mTo.toBaseFactor > 0
    ) {
      return (amount * mFrom.toBaseFactor) / mTo.toBaseFactor;
    }
    return null;
  };

  const toStockFactor = (unitCode: string): number | null => {
    const key = unitCode.toLowerCase();
    const mapped = factorToStock.get(key);
    if (mapped !== undefined) return mapped;

    const custom = tryCustomFactor(unitCode);
    if (custom && stockCode) {
      if (custom.relative.toLowerCase() === stockCode.toLowerCase()) return custom.factor;
      const stdRel = convertStandard(custom.factor, custom.relative, stockCode);
      if (stdRel !== null) return stdRel;
    }

    if (stockCode) {
      const std = convertStandard(1, unitCode, stockCode);
      if (std !== null) return std;
    }

    return null;
  };

  if (stockCode) {
    const fFrom = toStockFactor(from);
    const fTo = toStockFactor(to);
    if (fFrom !== null && fTo !== null && fTo > 0) {
      return roundConversion((qty * fFrom) / fTo);
    }
  }

  const customFrom = tryCustomFactor(from);
  if (customFrom) {
    const via = convertStandard(qty * customFrom.factor, customFrom.relative, to);
    if (via !== null) return roundConversion(via);
  }
  const customTo = tryCustomFactor(to);
  if (customTo) {
    const via = convertStandard(qty, from, customTo.relative);
    if (via !== null && customTo.factor > 0) return roundConversion(via / customTo.factor);
  }

  const direct = convertStandard(qty, from, to);
  return direct !== null ? roundConversion(direct) : null;
}

function roundConversion(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function getConversionFactor(
  fromUnit: string,
  toUnit: string,
  options?: {
    stockUnit?: string;
    conversions?: Record<string, number>;
    customUnits?: CustomUnitDefinition[];
  }
): number | null {
  return convertQuantity(1, fromUnit, toUnit, options);
}

export interface StockDeductionResult {
  canFulfill: boolean;
  stockUnit: string;
  soldQty: number;
  soldUnit: string;
  conversionFactor: number;
  deductQtyInStockUnit: number;
  previousStock: number;
  remainingStock: number;
  shortageQty: number;
}

/**
 * Calculates exact inventory deduction in `stockUnit` when a buyer orders `soldQty`
 * of `soldUnit`. Uses explicit `conversionFactor` first, then unitConfig conversions,
 * then standard unit conversion.
 */
export function calculateStockDeduction(params: {
  availableStock: number;
  stockUnit: string;
  soldQty: number;
  soldUnit: string;
  conversionFactor?: number;
  unitConfig?: ProductUnitConfig;
}): StockDeductionResult {
  const previousStock = Math.max(0, Number(params.availableStock) || 0);
  const soldQty = Math.max(0, Number(params.soldQty) || 0);
  const stockUnit = canonicalizeUnitCode(
    params.unitConfig?.stockUnit || params.stockUnit,
    params.unitConfig?.customUnits
  );
  const soldUnit = canonicalizeUnitCode(params.soldUnit, params.unitConfig?.customUnits);

  let factor =
    typeof params.conversionFactor === 'number' &&
    Number.isFinite(params.conversionFactor) &&
    params.conversionFactor > 0
      ? params.conversionFactor
      : convertQuantity(1, soldUnit, stockUnit, {
          stockUnit,
          conversions: params.unitConfig?.conversions,
          customUnits: params.unitConfig?.customUnits,
        });

  if (factor === null || !Number.isFinite(factor) || factor <= 0) {
    factor = 1;
  }

  const deductQty = Math.round(soldQty * factor * 10000) / 10000;
  const rawRemaining = Math.round((previousStock - deductQty) * 10000) / 10000;
  const canFulfill = rawRemaining >= -0.0001;
  return {
    canFulfill,
    stockUnit,
    soldQty,
    soldUnit,
    conversionFactor: factor,
    deductQtyInStockUnit: deductQty,
    previousStock,
    remainingStock: Math.max(0, rawRemaining),
    shortageQty: canFulfill ? 0 : Math.round((deductQty - previousStock) * 10000) / 10000,
  };
}

/**
 * Computes GST-aware selling unit pricing from either an explicit override price
 * or the base stock-unit price multiplied by `conversionFactor`.
 */
export function calculateSellingUnitPricing(params: {
  baseUnitEnteredPrice: number;
  conversionFactor: number;
  overrideEnteredPrice?: number;
  gstPercent: number;
  gstInclusive: boolean;
}) {
  const factor = Math.max(0.0001, Number(params.conversionFactor) || 1);
  const hasOverride =
    typeof params.overrideEnteredPrice === 'number' &&
    Number.isFinite(params.overrideEnteredPrice) &&
    params.overrideEnteredPrice >= 0;
  const rawPrice = hasOverride
    ? params.overrideEnteredPrice!
    : Math.max(0, Number(params.baseUnitEnteredPrice) || 0) * factor;

  return calculateProductGstPricing({
    enteredPrice: Math.round(rawPrice * 100) / 100,
    gstPercent: params.gstPercent,
    gstInclusive: params.gstInclusive,
  });
}

export function formatUnitConversionSummary(
  fromUnit: string,
  factor: number,
  toUnit: string,
  lang: LanguageCode = 'en',
  customUnits?: CustomUnitDefinition[]
): string {
  const cleanFactor = Number.isInteger(factor)
    ? String(factor)
    : Number(factor.toFixed(4)).toString();
  return `1 ${getMasterUnitLabel(fromUnit, lang, customUnits)} = ${cleanFactor} ${getMasterUnitLabel(
    toUnit,
    lang,
    customUnits
  )}`;
}

/**
 * Resolves the effective selling units array for a product.
 * Backward compatible: if a product has no `unitConfig.sellingUnits`, returns a
 * single option representing its existing `unit` field.
 */
export function getEffectiveProductSellingUnits(product: {
  unit: string;
  saleRate: number;
  basePrice?: number;
  gstAmount?: number;
  finalPrice?: number;
  gstPercent?: number;
  gstInclusive?: boolean;
  unitConfig?: ProductUnitConfig;
}): ProductSellingUnitOption[] {
  const gstPercent = Number.isFinite(product.gstPercent) ? Number(product.gstPercent) : 0;
  const gstInclusive = Boolean(product.gstInclusive);
  const baseUnitEntered = gstInclusive
    ? product.finalPrice ?? product.saleRate
    : product.basePrice ?? product.saleRate;

  const configured = product.unitConfig?.sellingUnits;
  if (Array.isArray(configured) && configured.length > 0) {
    return configured.map((opt, idx) => {
      const factor =
        typeof opt.conversionFactor === 'number' &&
        Number.isFinite(opt.conversionFactor) &&
        opt.conversionFactor > 0
          ? opt.conversionFactor
          : 1;
      const pricing = calculateSellingUnitPricing({
        baseUnitEnteredPrice: baseUnitEntered,
        conversionFactor: factor,
        overrideEnteredPrice: opt.price,
        gstPercent,
        gstInclusive,
      });
      return {
        ...opt,
        id: opt.id || `unit-${idx + 1}`,
        unit: canonicalizeUnitCode(opt.unit, product.unitConfig?.customUnits),
        conversionFactor: factor,
        basePrice: Number.isFinite(opt.basePrice) ? opt.basePrice : pricing.basePrice,
        gstAmount: Number.isFinite(opt.gstAmount) ? opt.gstAmount : pricing.gstAmount,
        finalPrice: Number.isFinite(opt.finalPrice) ? opt.finalPrice : pricing.finalPrice,
      };
    });
  }

  const fallbackPricing = calculateSellingUnitPricing({
    baseUnitEnteredPrice: baseUnitEntered,
    conversionFactor: 1,
    gstPercent,
    gstInclusive,
  });

  return [
    {
      id: 'default',
      unit: canonicalizeUnitCode(product.unit, product.unitConfig?.customUnits),
      conversionFactor: 1,
      basePrice: Number.isFinite(product.basePrice) ? product.basePrice : fallbackPricing.basePrice,
      gstAmount: Number.isFinite(product.gstAmount) ? product.gstAmount : fallbackPricing.gstAmount,
      finalPrice: Number.isFinite(product.finalPrice)
        ? product.finalPrice
        : fallbackPricing.finalPrice,
      channel: 'both',
      isDefault: true,
    },
  ];
}

/**
 * Computes human-readable stock equivalents across configured selling units.
 * Example: 50 Pieces with Box=12 => ["50 Piece", "4.16 Box"]
 */
export function computeInventoryBreakdown(params: {
  stockInStockUnit: number;
  stockUnit: string;
  unitConfig?: ProductUnitConfig;
  lang?: LanguageCode;
}): Array<{ unit: string; label: string; qty: number; fullPacks: number; remainder: number }> {
  const stock = Math.max(0, Number(params.stockInStockUnit) || 0);
  const stockUnit = canonicalizeUnitCode(
    params.unitConfig?.stockUnit || params.stockUnit,
    params.unitConfig?.customUnits
  );
  const lang = params.lang || 'en';
  const units = mergeUniqueUnits(
    [stockUnit],
    params.unitConfig?.sellingUnits?.map((u) => u.unit) || [],
    Object.keys(params.unitConfig?.conversions || {})
  );

  return units
    .map((u) => {
      const factor = convertQuantity(1, u, stockUnit, {
        stockUnit,
        conversions: params.unitConfig?.conversions,
        customUnits: params.unitConfig?.customUnits,
      });
      if (factor === null || factor <= 0) return null;
      const qty = Math.round((stock / factor) * 100) / 100;
      const fullPacks = Math.floor(stock / factor + 0.000001);
      const remainder = Math.round((stock - fullPacks * factor) * 100) / 100;
      return {
        unit: u,
        label: getMasterUnitLabel(u, lang, params.unitConfig?.customUnits),
        qty,
        fullPacks,
        remainder,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
}

/**
 * Sanitizes a `ProductUnitConfig` before saving to Firestore so no `undefined`
 * values, invalid numbers, or excessive array entries ever reach Firestore rules.
 */
export function sanitizeProductUnitConfig(
  raw: ProductUnitConfig | undefined | null
): ProductUnitConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;

  const customUnits: CustomUnitDefinition[] = Array.isArray(raw.customUnits)
    ? raw.customUnits
        .filter((c) => c && typeof c.name === 'string' && c.name.trim() && Number(c.factor) > 0)
        .slice(0, 12)
        .map((c) => {
          const entry: CustomUnitDefinition = {
            code: String(c.code || c.name).trim().slice(0, 32),
            name: String(c.name).trim().slice(0, 32),
            shortCode: String(c.shortCode || c.name).trim().slice(0, 12),
            factor: Math.round(Math.max(0.0001, Number(c.factor)) * 10000) / 10000,
            relativeUnit: canonicalizeUnitCode(c.relativeUnit || 'Piece').slice(0, 32),
          };
          if (c.nameHi && String(c.nameHi).trim()) {
            entry.nameHi = String(c.nameHi).trim().slice(0, 32);
          }
          if (c.category && (ALL_BUSINESS_UNIT_CATEGORIES as readonly string[]).includes(c.category)) {
            entry.category = c.category;
          }
          return entry;
        })
    : [];

  const conversions: Record<string, number> = {};
  if (raw.conversions && typeof raw.conversions === 'object') {
    for (const [k, v] of Object.entries(raw.conversions).slice(0, 20)) {
      const cleanKey = canonicalizeUnitCode(k, customUnits).slice(0, 32);
      const num = Number(v);
      if (cleanKey && Number.isFinite(num) && num > 0 && num <= 1_000_000) {
        conversions[cleanKey] = Math.round(num * 10000) / 10000;
      }
    }
  }

  const sellingUnits: ProductSellingUnitOption[] = Array.isArray(raw.sellingUnits)
    ? raw.sellingUnits
        .filter((u) => u && typeof u.unit === 'string' && u.unit.trim())
        .slice(0, 12)
        .map((u, idx) => {
          const entry: ProductSellingUnitOption = {
            id: String(u.id || `su-${idx + 1}`).trim().slice(0, 48),
            unit: canonicalizeUnitCode(u.unit, customUnits).slice(0, 32),
            conversionFactor:
              Number.isFinite(Number(u.conversionFactor)) && Number(u.conversionFactor) > 0
                ? Math.round(Number(u.conversionFactor) * 10000) / 10000
                : 1,
          };
          if (u.label && String(u.label).trim()) {
            entry.label = String(u.label).trim().slice(0, 80);
          }
          if (typeof u.price === 'number' && Number.isFinite(u.price) && u.price >= 0) {
            entry.price = Math.round(u.price * 100) / 100;
          }
          if (typeof u.basePrice === 'number' && Number.isFinite(u.basePrice) && u.basePrice >= 0) {
            entry.basePrice = Math.round(u.basePrice * 100) / 100;
          }
          if (typeof u.gstAmount === 'number' && Number.isFinite(u.gstAmount) && u.gstAmount >= 0) {
            entry.gstAmount = Math.round(u.gstAmount * 100) / 100;
          }
          if (typeof u.finalPrice === 'number' && Number.isFinite(u.finalPrice) && u.finalPrice >= 0) {
            entry.finalPrice = Math.round(u.finalPrice * 100) / 100;
          }
          if (u.channel === 'retail' || u.channel === 'wholesale' || u.channel === 'both') {
            entry.channel = u.channel;
          }
          if (typeof u.minQty === 'number' && Number.isFinite(u.minQty) && u.minQty >= 1) {
            entry.minQty = Math.floor(u.minQty);
          }
          if (typeof u.isDefault === 'boolean') {
            entry.isDefault = u.isDefault;
          }
          return entry;
        })
    : [];

  const out: ProductUnitConfig = {};
  if (raw.purchaseUnit?.trim()) {
    out.purchaseUnit = canonicalizeUnitCode(raw.purchaseUnit, customUnits).slice(0, 32);
  }
  if (raw.sellingUnit?.trim()) {
    out.sellingUnit = canonicalizeUnitCode(raw.sellingUnit, customUnits).slice(0, 32);
  }
  if (raw.stockUnit?.trim()) {
    out.stockUnit = canonicalizeUnitCode(raw.stockUnit, customUnits).slice(0, 32);
  }
  if (raw.wholesaleUnit?.trim()) {
    out.wholesaleUnit = canonicalizeUnitCode(raw.wholesaleUnit, customUnits).slice(0, 32);
  }
  if (raw.retailUnit?.trim()) {
    out.retailUnit = canonicalizeUnitCode(raw.retailUnit, customUnits).slice(0, 32);
  }
  if (Object.keys(conversions).length > 0) out.conversions = conversions;
  if (sellingUnits.length > 0) out.sellingUnits = sellingUnits;
  if (customUnits.length > 0) out.customUnits = customUnits;

  return Object.keys(out).length > 0 ? out : undefined;
}
