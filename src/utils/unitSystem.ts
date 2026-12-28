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

export type BusinessUnitCategory =
  | 'Grocery & FMCG'
  | 'Fruits & Vegetables'
  | 'Dairy & Bakery'
  | 'Building Materials'
  | 'Hardware & Sanitary'
  | 'Paint & Chemicals'
  | 'Clothing & Garments'
  | 'Electronics & Electrical'
  | 'Mobile & Accessories'
  | 'Medical & Pharmacy'
  | 'Furniture'
  | 'Footwear'
  | 'Restaurant & Food'
  | 'Agriculture'
  | 'Stationery'
  | 'Cosmetics'
  | 'Other';

export const ALL_BUSINESS_UNIT_CATEGORIES: readonly BusinessUnitCategory[] = [
  'Grocery & FMCG',
  'Fruits & Vegetables',
  'Dairy & Bakery',
  'Building Materials',
  'Hardware & Sanitary',
  'Paint & Chemicals',
  'Clothing & Garments',
  'Electronics & Electrical',
  'Mobile & Accessories',
  'Medical & Pharmacy',
  'Furniture',
  'Footwear',
  'Restaurant & Food',
  'Agriculture',
  'Stationery',
  'Cosmetics',
  'Other',
] as const;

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
  /** Business categories where this unit is recommended. */
  categories: BusinessUnitCategory[];
  /** True if this unit existed in OPM MART before the upgrade. */
  legacyExisting?: boolean;
}

export interface CustomUnitDefinition {
  code: string;
  name: string;
  shortCode: string;
  nameHi?: string;
  /** 1 custom unit = factor × relativeUnit */
  factor: number;
  relativeUnit: string;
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

const ALL_CATS: BusinessUnitCategory[] = [...ALL_BUSINESS_UNIT_CATEGORIES];

/**
 * Single standardized master unit library for OPM MART.
 * Zero duplicate entries: legacy aliases (Pcs/Piece, kg/Kg, Pack/Packet) are
 * normalized through `aliases` instead of duplicating records.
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
    categories: ['Medical & Pharmacy', 'Cosmetics'],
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
      'Grocery & FMCG',
      'Fruits & Vegetables',
      'Dairy & Bakery',
      'Cosmetics',
      'Medical & Pharmacy',
      'Restaurant & Food',
      'Agriculture',
      'Paint & Chemicals',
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
    categories: ['Grocery & FMCG', 'Fruits & Vegetables', 'Dairy & Bakery'],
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
    categories: ['Grocery & FMCG', 'Fruits & Vegetables', 'Dairy & Bakery'],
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
      'Grocery & FMCG',
      'Fruits & Vegetables',
      'Dairy & Bakery',
      'Building Materials',
      'Hardware & Sanitary',
      'Paint & Chemicals',
      'Restaurant & Food',
      'Agriculture',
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
    categories: ['Agriculture', 'Grocery & FMCG', 'Building Materials'],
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
    aliases: ['ton', 'tons', 'tonne', 'tonnes', 'mt', 'metric ton', 'टन'],
    categories: ['Building Materials', 'Agriculture', 'Hardware & Sanitary'],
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
    categories: [
      'Grocery & FMCG',
      'Dairy & Bakery',
      'Paint & Chemicals',
      'Medical & Pharmacy',
      'Cosmetics',
      'Restaurant & Food',
      'Agriculture',
    ],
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
    categories: ['Dairy & Bakery', 'Grocery & FMCG', 'Paint & Chemicals', 'Cosmetics'],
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
    categories: [
      'Grocery & FMCG',
      'Dairy & Bakery',
      'Paint & Chemicals',
      'Agriculture',
      'Cosmetics',
      'Medical & Pharmacy',
      'Restaurant & Food',
      'Other',
    ],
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
    categories: ['Paint & Chemicals'],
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
    categories: ['Paint & Chemicals'],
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
    categories: ['Paint & Chemicals', 'Agriculture'],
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
    categories: ['Paint & Chemicals', 'Agriculture'],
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
    categories: ['Paint & Chemicals', 'Building Materials', 'Agriculture'],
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
    categories: ['Hardware & Sanitary', 'Building Materials', 'Electronics & Electrical'],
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
    categories: ['Hardware & Sanitary', 'Clothing & Garments', 'Stationery', 'Furniture'],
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
    categories: ['Hardware & Sanitary', 'Furniture', 'Clothing & Garments', 'Electronics & Electrical'],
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
    categories: ['Building Materials', 'Hardware & Sanitary', 'Furniture', 'Electronics & Electrical'],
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
    categories: ['Building Materials', 'Hardware & Sanitary', 'Furniture'],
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
    categories: ['Clothing & Garments', 'Building Materials'],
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
    categories: [
      'Clothing & Garments',
      'Hardware & Sanitary',
      'Electronics & Electrical',
      'Building Materials',
      'Furniture',
    ],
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
    categories: ['Electronics & Electrical', 'Hardware & Sanitary'],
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
    categories: ['Building Materials', 'Hardware & Sanitary', 'Furniture', 'Paint & Chemicals'],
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
    categories: ['Building Materials', 'Hardware & Sanitary', 'Paint & Chemicals'],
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
    categories: ['Building Materials', 'Agriculture'],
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
    categories: ['Building Materials', 'Furniture'],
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
    categories: ['Building Materials'],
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
    categories: ['Building Materials'],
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
    aliases: ['pc', 'pcs', 'piece', 'pieces', 'nos', 'no', 'ea', 'each', 'unit', 'पीस', 'नग'],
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
      'Footwear',
      'Clothing & Garments',
      'Hardware & Sanitary',
      'Electronics & Electrical',
      'Mobile & Accessories',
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
      'Clothing & Garments',
      'Furniture',
      'Hardware & Sanitary',
      'Electronics & Electrical',
      'Mobile & Accessories',
      'Stationery',
      'Cosmetics',
      'Other',
    ],
    legacyExisting: true,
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
    categories: ['Fruits & Vegetables', 'Dairy & Bakery', 'Grocery & FMCG', 'Stationery'],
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
      'Fruits & Vegetables',
      'Dairy & Bakery',
      'Grocery & FMCG',
      'Stationery',
      'Clothing & Garments',
      'Hardware & Sanitary',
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
    categories: ['Building Materials', 'Hardware & Sanitary', 'Stationery'],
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
    categories: ['Hardware & Sanitary', 'Stationery', 'Clothing & Garments'],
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
    categories: ['Building Materials', 'Hardware & Sanitary'],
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
    categories: ['Mobile & Accessories', 'Electronics & Electrical', 'Cosmetics', 'Restaurant & Food', 'Other'],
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
    categories: [
      'Grocery & FMCG',
      'Dairy & Bakery',
      'Medical & Pharmacy',
      'Stationery',
      'Cosmetics',
      'Agriculture',
      'Hardware & Sanitary',
      'Other',
    ],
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
    categories: ['Grocery & FMCG', 'Dairy & Bakery', 'Cosmetics', 'Agriculture'],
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
    categories: ['Cosmetics', 'Grocery & FMCG', 'Medical & Pharmacy'],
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
      'Grocery & FMCG',
      'Dairy & Bakery',
      'Building Materials',
      'Hardware & Sanitary',
      'Electronics & Electrical',
      'Medical & Pharmacy',
      'Cosmetics',
      'Stationery',
      'Footwear',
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
    categories: ['Building Materials', 'Agriculture', 'Grocery & FMCG', 'Hardware & Sanitary', 'Other'],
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
      'Building Materials',
      'Hardware & Sanitary',
      'Fruits & Vegetables',
      'Clothing & Garments',
      'Stationery',
      'Agriculture',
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
    categories: ['Fruits & Vegetables', 'Agriculture'],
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
      'Hardware & Sanitary',
      'Electronics & Electrical',
      'Building Materials',
      'Clothing & Garments',
      'Stationery',
      'Agriculture',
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
    categories: ['Electronics & Electrical', 'Hardware & Sanitary', 'Building Materials'],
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
    aliases: ['rod', 'rods', 'bar', 'रॉड', 'सरिया', 'छड़'],
    categories: ['Building Materials', 'Hardware & Sanitary'],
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
    categories: ['Building Materials', 'Hardware & Sanitary', 'Stationery', 'Furniture'],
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
    categories: ['Dairy & Bakery', 'Grocery & FMCG', 'Fruits & Vegetables', 'Restaurant & Food'],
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
    categories: ['Fruits & Vegetables', 'Dairy & Bakery', 'Grocery & FMCG', 'Agriculture'],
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
    categories: ['Building Materials', 'Agriculture'],
    legacyExisting: true,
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
    categories: ['Medical & Pharmacy'],
    legacyExisting: true,
  },
  {
    code: 'Tablet',
    name: 'Tablet',
    shortCode: 'Tab',
    nameHi: 'टैबलेट / गोली',
    dimension: 'count',
    baseUnitCode: 'Tablet',
    toBaseFactor: 1,
    aliases: ['tab', 'tabs', 'tablet', 'tablets', 'टैबलेट', 'गोली'],
    categories: ['Medical & Pharmacy'],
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
    categories: ['Medical & Pharmacy'],
  },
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
    categories: [
      'Medical & Pharmacy',
      'Cosmetics',
      'Grocery & FMCG',
      'Dairy & Bakery',
      'Paint & Chemicals',
      'Agriculture',
      'Restaurant & Food',
    ],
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
    categories: ['Grocery & FMCG', 'Cosmetics', 'Dairy & Bakery'],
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
    categories: ['Paint & Chemicals', 'Grocery & FMCG', 'Agriculture', 'Restaurant & Food'],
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
    categories: ['Grocery & FMCG', 'Paint & Chemicals', 'Dairy & Bakery'],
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
    categories: ['Paint & Chemicals', 'Hardware & Sanitary', 'Agriculture'],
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
    categories: ['Paint & Chemicals', 'Agriculture', 'Building Materials'],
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
    categories: ['Paint & Chemicals', 'Agriculture'],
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
    categories: ['Medical & Pharmacy', 'Cosmetics', 'Paint & Chemicals', 'Hardware & Sanitary'],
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
    categories: ['Medical & Pharmacy'],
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
    categories: ['Medical & Pharmacy'],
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
    categories: ['Medical & Pharmacy'],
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
    categories: ['Stationery', 'Electronics & Electrical', 'Hardware & Sanitary'],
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
    categories: ['Stationery'],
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
    categories: ['Stationery'],
  },

  // ── FOOD & SERVING ────────────────────────────────────────────────────────
  {
    code: 'Plate',
    name: 'Plate',
    shortCode: 'Plate',
    nameHi: 'प्लेट',
    dimension: 'food',
    aliases: ['plate', 'plates', 'प्लेट'],
    categories: ['Restaurant & Food'],
    legacyExisting: true,
  },
  {
    code: 'Half',
    name: 'Half',
    shortCode: 'Half',
    nameHi: 'हाफ',
    dimension: 'food',
    aliases: ['half', 'हाफ'],
    categories: ['Restaurant & Food'],
    legacyExisting: true,
  },
  {
    code: 'Full',
    name: 'Full',
    shortCode: 'Full',
    nameHi: 'फुल',
    dimension: 'food',
    aliases: ['full', 'फुल'],
    categories: ['Restaurant & Food'],
    legacyExisting: true,
  },
  {
    code: 'Cup',
    name: 'Cup',
    shortCode: 'Cup',
    nameHi: 'कप',
    dimension: 'food',
    aliases: ['cup', 'cups', 'कप'],
    categories: ['Restaurant & Food', 'Dairy & Bakery'],
    legacyExisting: true,
  },
  {
    code: 'Glass',
    name: 'Glass',
    shortCode: 'Glass',
    nameHi: 'गिलास',
    dimension: 'food',
    aliases: ['glass', 'गिलास'],
    categories: ['Restaurant & Food', 'Dairy & Bakery'],
  },
  {
    code: 'Bowl',
    name: 'Bowl',
    shortCode: 'Bowl',
    nameHi: 'कटोरा / बाउल',
    dimension: 'food',
    aliases: ['bowl', 'बाउल', 'कटोरा'],
    categories: ['Restaurant & Food'],
  },
  {
    code: 'Serving',
    name: 'Serving',
    shortCode: 'Srv',
    nameHi: 'सर्विंग',
    dimension: 'food',
    aliases: ['serving', 'servings', 'सर्विंग'],
    categories: ['Restaurant & Food'],
  },
  {
    code: 'Slice',
    name: 'Slice',
    shortCode: 'Slice',
    nameHi: 'स्लाइस',
    dimension: 'food',
    aliases: ['slice', 'slices', 'स्लाइस'],
    categories: ['Dairy & Bakery', 'Restaurant & Food'],
  },
  {
    code: 'Loaf',
    name: 'Loaf',
    shortCode: 'Loaf',
    nameHi: 'लोफ (पाव)',
    dimension: 'food',
    aliases: ['loaf', 'loaves', 'लोफ'],
    categories: ['Dairy & Bakery'],
  },

  // ── AGRICULTURE ───────────────────────────────────────────────────────────
  {
    code: 'Acre',
    name: 'Acre',
    shortCode: 'Acre',
    nameHi: 'एकड़',
    dimension: 'agriculture',
    baseUnitCode: 'Sq.Ft',
    toBaseFactor: 43_560,
    aliases: ['acre', 'acres', 'एकड़'],
    categories: ['Agriculture'],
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
    categories: ['Agriculture'],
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
    categories: ['Agriculture'],
  },
];

// Fast lookup maps built once at module initialization
const MASTER_BY_LOWER_CODE = new Map<string, MasterUnitDefinition>();
const ALIAS_TO_CANONICAL = new Map<string, string>();

for (const def of MASTER_UNITS) {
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

export function normalizeUnitKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Resolves any unit string or alias (`pcs`, `Pcs`, `kg`, `Pack`, `ltr`, etc.)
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
 * Maps any free-text shop category / product category string to one of the 17
 * standardized BusinessUnitCategory buckets.
 */
export function resolveBusinessUnitCategory(raw?: string): BusinessUnitCategory {
  const norm = String(raw || '').trim().toLowerCase();
  if (!norm) return 'Other';
  if (/(grocery|kirana|fmcg|grain|flour|spice|oil|snack|provision|supermarket)/.test(norm)) {
    return 'Grocery & FMCG';
  }
  if (/(fruit|vegetable|veggie|sabzi|sabji|produce|organic)/.test(norm)) {
    return 'Fruits & Vegetables';
  }
  if (/(dairy|milk|bakery|bread|cake|sweet|paneer|cheese|butter|curd)/.test(norm)) {
    return 'Dairy & Bakery';
  }
  if (/(building|cement|brick|sand|steel|tmt|aggregate|tile|plywood|marble|granite|construction)/.test(norm)) {
    return 'Building Materials';
  }
  if (/(hardware|sanitary|plumb|pipe|bath|tool|lock|fitting|faucet)/.test(norm)) {
    return 'Hardware & Sanitary';
  }
  if (/(paint|chemical|primer|putty|varnish|enamel|distemper|coat|solvent)/.test(norm)) {
    return 'Paint & Chemicals';
  }
  if (/(cloth|garment|apparel|fashion|saree|shirt|wear|textile|fabric|tailor)/.test(norm)) {
    return 'Clothing & Garments';
  }
  if (/(mobile|phone|smartphone|charger|earbud|accessory|accessories|cover|screen guard)/.test(norm)) {
    return 'Mobile & Accessories';
  }
  if (/(electronic|electrical|wire|switch|led|fan|appliance|battery|inverter|bulb|cable)/.test(norm)) {
    return 'Electronics & Electrical';
  }
  if (/(medical|pharmacy|chemist|medicine|health|pharma|clinic|surgical|drug)/.test(norm)) {
    return 'Medical & Pharmacy';
  }
  if (/(furniture|sofa|bed|chair|table|desk|wardrobe|mattress|wood|decor)/.test(norm)) {
    return 'Furniture';
  }
  if (/(footwear|shoe|sandal|slipper|chappal|boot)/.test(norm)) {
    return 'Footwear';
  }
  if (/(restaurant|food|cafe|hotel|meal|tiffin|fast food|dhaba|kitchen|catering|beverage)/.test(norm)) {
    return 'Restaurant & Food';
  }
  if (/(agri|farm|seed|fertilizer|pesticide|tractor|kisan|kheti|crop|fodder|feed)/.test(norm)) {
    return 'Agriculture';
  }
  if (/(stationery|book|pen|notebook|paper|office|school|art)/.test(norm)) {
    return 'Stationery';
  }
  if (/(cosmetic|beauty|salon|skincare|skin care|makeup|hair care|perfume|parlour)/.test(norm)) {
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
 * (so `Pcs` and `Piece`, `kg` and `Kg`, `Pack` and `Packet` never repeat).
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

export function getUnitsForCategory(
  category?: string,
  customUnits?: CustomUnitDefinition[]
): MasterUnitDefinition[] {
  const resolved = resolveBusinessUnitCategory(category);
  const matching = MASTER_UNITS.filter((u) => u.categories.includes(resolved));
  if (customUnits?.length) {
    const extras: MasterUnitDefinition[] = customUnits.map((c) => ({
      code: c.code,
      name: c.name,
      shortCode: c.shortCode,
      nameHi: c.nameHi || c.name,
      dimension: 'packaging',
      configurable: true,
      defaultPackFactor: c.factor,
      defaultInnerUnit: c.relativeUnit,
      categories: [resolved],
    }));
    return [...extras, ...matching];
  }
  return matching;
}

export function searchUnits(
  query: string,
  options?: {
    category?: string;
    dimension?: UnitDimension | 'all';
    customUnits?: CustomUnitDefinition[];
  }
): MasterUnitDefinition[] {
  const norm = normalizeUnitKey(query);
  const customDefs: MasterUnitDefinition[] = (options?.customUnits || []).map((c) => ({
    code: c.code,
    name: c.name,
    shortCode: c.shortCode,
    nameHi: c.nameHi || c.name,
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: c.factor,
    defaultInnerUnit: c.relativeUnit,
    categories: options?.category ? [resolveBusinessUnitCategory(options.category)] : ALL_CATS,
  }));

  const pool = [...customDefs, ...MASTER_UNITS];
  const category = options?.category ? resolveBusinessUnitCategory(options.category) : undefined;

  const filtered = pool.filter((u) => {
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

  if (!category) return filtered;

  return filtered.sort((a, b) => {
    const aMatch = a.categories.includes(category) ? 0 : 1;
    const bMatch = b.categories.includes(category) ? 0 : 1;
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

  // Prevent duplicates against Master Units & aliases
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
    },
  };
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

  // Normalized map of per-product conversions relative to stockUnit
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

  // Direct conversion via product customUnits
  const tryCustomFactor = (unitCode: string): { relative: string; factor: number } | undefined => {
    const u = customUnits.find(
      (c) => c.code.toLowerCase() === unitCode.toLowerCase()
    );
    if (!u || !Number.isFinite(u.factor) || u.factor <= 0) return undefined;
    return { relative: canonicalizeUnitCode(u.relativeUnit, customUnits), factor: u.factor };
  };

  // Helper for deterministic standard dimensional conversion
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

  // Resolve to stock unit if possible via customConversions / customUnits / standard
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

  // Fallback: handle custom unit <-> its relativeUnit (or standard compatible)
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
    .filter(
      (entry): entry is NonNullable<typeof entry> => entry !== null
    );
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
