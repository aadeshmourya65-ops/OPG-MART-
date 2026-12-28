import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Layers,
  Plus,
  Scale,
  Search,
  Trash2,
  X,
  AlertCircle,
} from 'lucide-react';
import type { LanguageCode } from '../i18n';
import {
  type BusinessUnitCategory,
  type CustomUnitDefinition,
  type ProductSellingUnitOption,
  type ProductUnitConfig,
  type UnitDimension,
  ALL_BUSINESS_UNIT_CATEGORIES,
  BUSINESS_UNIT_CATEGORY_HI,
  UNIT_DIMENSION_META,
  buildSellingUnitDocId,
  calculateSellingUnitPricing,
  canonicalizeUnitCode,
  computeInventoryBreakdown,
  convertQuantity,
  findMasterUnit,
  formatUnitConversionSummary,
  getMasterUnitLabel,
  getUnitShortCode,
  getUnitsForCategory,
  mergeUniqueUnits,
  resolveBusinessUnitCategory,
  searchUnits,
  suggestUnitsForOtherCategory,
  upsertDynamicSellingUnitLocal,
  validateCustomUnit,
} from '../utils/unitSystem';
import { saveCustomUnitToFirestore } from '../services/unitFirestoreService';

interface SearchableUnitPickerProps {
  value: string;
  onChange: (unitCode: string) => void;
  category?: string;
  productName?: string;
  customUnits?: CustomUnitDefinition[];
  language: LanguageCode;
  placeholder?: string;
  compact?: boolean;
  label?: string;
  id?: string;
  notice?: string | null;
  registryVersion?: number;
}

/**
 * Mobile-app-style full-screen bottom-sheet unit selector modal with dimmed backdrop,
 * search bar, category/dimension filter tabs, wide single-row list items with thin
 * horizontal dividers, large readable unit labels, and circular radio buttons.
 */
export const SearchableUnitPicker: React.FC<SearchableUnitPickerProps> = ({
  value,
  onChange,
  category,
  productName,
  customUnits,
  language,
  placeholder,
  compact = false,
  label,
  id,
  notice,
  registryVersion = 0,
}) => {
  const isHi = language === 'hi';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [dimension, setDimension] = useState<UnitDimension | 'all'>('all');
  const [modalCategoryFilter, setModalCategoryFilter] = useState<BusinessUnitCategory | 'all'>('all');

  const resolvedCategory = useMemo(() => resolveBusinessUnitCategory(category), [category]);
  const resolvedCategoryLabel = isHi
    ? BUSINESS_UNIT_CATEGORY_HI[resolvedCategory] || resolvedCategory
    : resolvedCategory;
  const isStrictCategory = resolvedCategory !== 'Other';

  // Reset transient modal filters each time the sheet opens
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setDimension('all');
    setModalCategoryFilter('all');
  }, [open]);

  // Close on Escape and lock background scrolling while modal is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const effectiveModalCategory = isStrictCategory
    ? category
    : modalCategoryFilter === 'all'
    ? 'Other'
    : modalCategoryFilter;

  const { suggestedUnits, detectedOtherCategory } = useMemo(() => {
    void registryVersion;
    if (!isStrictCategory && modalCategoryFilter === 'all') {
      const smart = suggestUnitsForOtherCategory(productName, customUnits);
      return {
        suggestedUnits: smart.units,
        detectedOtherCategory: smart.detectedCategory,
      };
    }
    return {
      suggestedUnits: getUnitsForCategory(effectiveModalCategory, customUnits),
      detectedOtherCategory: 'Other' as const,
    };
  }, [effectiveModalCategory, customUnits, isStrictCategory, modalCategoryFilter, productName, registryVersion]);

  // Only show dimension tabs that actually contain units in the active scope
  const availableDimensions = useMemo(() => {
    const present = new Set<UnitDimension>(suggestedUnits.map((u) => u.dimension));
    return (Object.keys(UNIT_DIMENSION_META) as UnitDimension[]).filter((d) => present.has(d));
  }, [suggestedUnits]);

  const activeDimension =
    dimension === 'all' || availableDimensions.includes(dimension) ? dimension : 'all';

  const filteredUnits = useMemo(() => {
    void registryVersion;
    const list = searchUnits(query, {
      category: effectiveModalCategory,
      productName,
      dimension: activeDimension,
      customUnits,
      strictCategoryFilter: isStrictCategory || modalCategoryFilter !== 'all',
    });
    return list;
  }, [query, effectiveModalCategory, productName, activeDimension, customUnits, isStrictCategory, modalCategoryFilter, registryVersion]);

  const hasValue = Boolean(String(value || '').trim());
  const currentCanonical = hasValue ? canonicalizeUnitCode(value, customUnits) : '';
  const currentLabel = hasValue ? getMasterUnitLabel(currentCanonical, language, customUnits) : '';
  const currentShort = hasValue ? getUnitShortCode(currentCanonical, customUnits) : '';
  const needsSelection = !hasValue;

  const emptyPlaceholder =
    placeholder ||
    (isHi
      ? `${resolvedCategoryLabel} के लिए सही यूनिट चुनें...`
      : `Select ${resolvedCategoryLabel} unit...`);

  const handleSelect = (code: string) => {
    onChange(code);
    setOpen(false);
    setQuery('');
  };

  const modalCategories = useMemo(
    () => ALL_BUSINESS_UNIT_CATEGORIES.filter((c) => c !== 'Other'),
    []
  );

  const modalContent =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={isHi ? 'बिक्री यूनिट चुनें' : 'Select Selling Unit'}
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div className="w-full sm:max-w-lg h-[92dvh] sm:h-[85vh] max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
              {/* Mobile Bottom-Sheet Drag Handle */}
              <div className="flex justify-center pt-2.5 pb-1 sm:hidden shrink-0">
                <div className="w-10 h-1.5 rounded-full bg-slate-300" />
              </div>

              {/* Header */}
              <div className="px-5 pt-2 sm:pt-4 pb-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-lg font-extrabold text-slate-900 leading-tight truncate">
                    {label || (isHi ? 'बिक्री यूनिट चुनें' : 'Select Selling Unit')}
                  </h3>
                  <p className="text-xs font-semibold text-slate-500 mt-0.5 truncate">
                    {isStrictCategory
                      ? isHi
                        ? `${resolvedCategoryLabel} श्रेणी · ${filteredUnits.length} यूनिट`
                        : `${resolvedCategoryLabel} · ${filteredUnits.length} units`
                      : modalCategoryFilter !== 'all'
                      ? isHi
                        ? `${BUSINESS_UNIT_CATEGORY_HI[modalCategoryFilter]} · ${filteredUnits.length} यूनिट`
                        : `${modalCategoryFilter} · ${filteredUnits.length} units`
                      : detectedOtherCategory !== 'Other'
                      ? isHi
                        ? `सुझाव: ${BUSINESS_UNIT_CATEGORY_HI[detectedOtherCategory]} · कुल ${filteredUnits.length} यूनिट`
                        : `Suggested: ${detectedOtherCategory} · ${filteredUnits.length} units`
                      : isHi
                      ? `सभी श्रेणियाँ · ${filteredUnits.length} यूनिट`
                      : `All categories · ${filteredUnits.length} units`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={isHi ? 'बंद करें' : 'Close'}
                  className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Search Bar & Filter Tabs */}
              <div className="px-5 pt-3 pb-2.5 border-b border-slate-200 bg-white space-y-2.5 shrink-0">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      isHi
                        ? 'यूनिट खोजें (Kg, Gram, Litre, Piece, Strip...)'
                        : 'Search unit (Kg, Gram, Litre, Piece, Strip...)'
                    }
                    className="w-full min-h-[44px] pl-10 pr-10 rounded-xl border border-slate-300 bg-slate-50 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#1565C0] focus:ring-2 focus:ring-[#1565C0]/15 focus:bg-white"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label={isHi ? 'खोज साफ़ करें' : 'Clear search'}
                      className="w-7 h-7 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 absolute right-2 top-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Category Filter Tabs (shown when browsing full `Other` library) */}
                {!isStrictCategory && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setModalCategoryFilter('all')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 border transition-colors cursor-pointer ${
                        modalCategoryFilter === 'all'
                          ? 'bg-[#1565C0] text-white border-[#1565C0]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {isHi ? 'सभी' : 'All'}
                    </button>
                    {modalCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setModalCategoryFilter(cat)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 border transition-colors cursor-pointer ${
                          modalCategoryFilter === cat
                            ? 'bg-[#1565C0] text-white border-[#1565C0]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {isHi ? BUSINESS_UNIT_CATEGORY_HI[cat] : cat}
                      </button>
                    ))}
                  </div>
                )}

                {/* Dimension Filter Tabs (for specific category or narrow view) */}
                {availableDimensions.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setDimension('all')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 border transition-colors cursor-pointer ${
                        activeDimension === 'all'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {isHi ? 'सभी माप' : 'All Types'}
                    </button>
                    {availableDimensions.map((dim) => (
                      <button
                        key={dim}
                        type="button"
                        onClick={() => setDimension(dim)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 border transition-colors cursor-pointer ${
                          activeDimension === dim
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {isHi ? UNIT_DIMENSION_META[dim].labelHi : UNIT_DIMENSION_META[dim].labelEn}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Wide Single-Row Radio List */}
              <div className="flex-1 overflow-y-auto bg-white overscroll-contain">
                {filteredUnits.length === 0 ? (
                  <div className="px-5 py-16 text-center text-sm font-semibold text-slate-500">
                    {isHi ? 'कोई मेल खाने वाली यूनिट नहीं मिली।' : 'No matching unit found.'}
                  </div>
                ) : (
                  <div role="radiogroup" className="divide-y divide-slate-200 pb-6">
                    {filteredUnits.map((u) => {
                      const active =
                        hasValue && u.code.toLowerCase() === currentCanonical.toLowerCase();
                      const primaryText = isHi ? u.nameHi : u.name;
                      const showShort =
                        u.shortCode && u.shortCode.toLowerCase() !== primaryText.toLowerCase();
                      return (
                        <button
                          key={u.code}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => handleSelect(u.code)}
                          className={`w-full px-5 py-4 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer active:bg-slate-100 ${
                            active ? 'bg-[#EAF3FF]/60' : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0 flex items-baseline gap-2">
                            <span
                              className={`text-base leading-snug truncate ${
                                active
                                  ? 'font-extrabold text-[#0D47A1]'
                                  : 'font-semibold text-slate-900'
                              }`}
                            >
                              {primaryText}
                              {showShort ? ` (${u.shortCode})` : ''}
                            </span>
                            <span className="text-xs font-medium text-slate-500 shrink-0">
                              {isHi ? u.code : u.nameHi}
                            </span>
                          </div>
                          <span
                            aria-hidden="true"
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                              active ? 'border-[#1565C0] bg-white' : 'border-slate-300 bg-white'
                            }`}
                          >
                            {active && (
                              <span className="w-2.5 h-2.5 rounded-full bg-[#1565C0]" />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative">
      {label && (
        <label
          htmlFor={id}
          className="block text-[11px] font-bold text-slate-600 mb-1"
        >
          {label}
        </label>
      )}
      <button
        id={id}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2 rounded-xl border text-left font-bold transition-colors cursor-pointer ${
          open
            ? 'border-[#1565C0] ring-2 ring-[#1565C0]/15 bg-white text-slate-900'
            : needsSelection
            ? 'border-amber-400 ring-2 ring-amber-200/70 bg-amber-50 text-amber-900 hover:border-amber-500'
            : 'border-slate-300 bg-slate-50 text-slate-900 hover:border-slate-400'
        } ${compact ? 'min-h-[40px] px-2.5 text-xs' : 'min-h-[44px] px-3 text-sm'}`}
      >
        <span className="truncate flex items-center gap-1.5">
          {hasValue ? (
            <>
              <span>{currentLabel}</span>
              {currentShort.toLowerCase() !== currentLabel.toLowerCase() && (
                <span className="text-[10px] font-semibold text-slate-500">({currentShort})</span>
              )}
            </>
          ) : (
            <span className="text-amber-800 font-bold truncate">{emptyPlaceholder}</span>
          )}
        </span>
        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
      </button>

      {notice && (
        <div className="mt-1 flex items-start gap-1 text-[10.5px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 leading-snug">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
          <span>{notice}</span>
        </div>
      )}

      {modalContent}
    </div>
  );
};

interface SellingUnitSystemEditorProps {
  primaryUnit: string;
  onPrimaryUnitChange: (nextUnit: string) => void;
  unitConfig: ProductUnitConfig | undefined;
  onUnitConfigChange: (next: ProductUnitConfig | undefined) => void;
  category?: string;
  productName?: string;
  shopId?: string;
  registryVersion?: number;
  onCustomUnitCreated?: () => void;
  saleRate: number;
  stock: number;
  gstPercent: number;
  gstInclusive: boolean;
  language: LanguageCode;
  mode?: 'retail' | 'wholesale';
}

/**
 * Expandable Advanced Selling Unit System editor supporting:
 * - Separate Purchase, Selling, Stock, Wholesale & Retail units
 * - Product-specific custom conversion factors (Box/Carton/Bag/Packet/Strip/etc.)
 * - Multiple selling units with independent prices & live GST preview
 * - Custom unit creation with duplicate prevention & immediate category recall
 * - Live inventory conversion breakdown
 */
export const SellingUnitSystemEditor: React.FC<SellingUnitSystemEditorProps> = ({
  primaryUnit,
  onPrimaryUnitChange,
  unitConfig,
  onUnitConfigChange,
  category,
  productName,
  shopId,
  registryVersion = 0,
  onCustomUnitCreated,
  saleRate,
  stock,
  gstPercent,
  gstInclusive,
  language,
  mode = 'retail',
}) => {
  const isHi = language === 'hi';
  const [expanded, setExpanded] = useState(() =>
    Boolean(
      unitConfig?.sellingUnits?.length ||
        unitConfig?.customUnits?.length ||
        (unitConfig?.conversions && Object.keys(unitConfig.conversions).length > 0) ||
        (unitConfig?.purchaseUnit && unitConfig.purchaseUnit !== primaryUnit) ||
        (unitConfig?.stockUnit && unitConfig.stockUnit !== primaryUnit)
    )
  );
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customShort, setCustomShort] = useState('');
  const [customNameHi, setCustomNameHi] = useState('');
  const [customFactor, setCustomFactor] = useState('12');
  const [customError, setCustomError] = useState<string | null>(null);

  const customUnits = unitConfig?.customUnits || [];
  const stockUnit = canonicalizeUnitCode(unitConfig?.stockUnit || primaryUnit, customUnits);
  const sellingUnit = canonicalizeUnitCode(unitConfig?.sellingUnit || primaryUnit, customUnits);
  const purchaseUnit = canonicalizeUnitCode(unitConfig?.purchaseUnit || stockUnit, customUnits);
  const wholesaleUnit = canonicalizeUnitCode(
    unitConfig?.wholesaleUnit || (mode === 'wholesale' ? primaryUnit : sellingUnit),
    customUnits
  );
  const retailUnit = canonicalizeUnitCode(unitConfig?.retailUnit || sellingUnit, customUnits);
  const conversions = unitConfig?.conversions || {};
  const sellingUnits = unitConfig?.sellingUnits || [];

  const updateConfig = (patch: Partial<ProductUnitConfig>) => {
    const next: ProductUnitConfig = {
      purchaseUnit,
      sellingUnit,
      stockUnit,
      wholesaleUnit,
      retailUnit,
      ...(Object.keys(conversions).length > 0 ? { conversions } : {}),
      ...(sellingUnits.length > 0 ? { sellingUnits } : {}),
      ...(customUnits.length > 0 ? { customUnits } : {}),
      ...patch,
    };
    onUnitConfigChange(next);
  };

  const handleRoleChange = (
    role: 'purchaseUnit' | 'sellingUnit' | 'stockUnit' | 'wholesaleUnit' | 'retailUnit',
    nextCode: string
  ) => {
    const canonical = canonicalizeUnitCode(nextCode, customUnits);
    if (role === 'sellingUnit') {
      onPrimaryUnitChange(canonical);
    }
    const nextConversions = { ...conversions };
    const def = findMasterUnit(canonical);
    if (
      def?.configurable &&
      canonical.toLowerCase() !== stockUnit.toLowerCase() &&
      !nextConversions[canonical]
    ) {
      const autoFactor = convertQuantity(1, canonical, stockUnit, {
        stockUnit,
        conversions: nextConversions,
        customUnits,
      });
      nextConversions[canonical] = autoFactor ?? def.defaultPackFactor ?? 1;
    }
    updateConfig({
      [role]: canonical,
      conversions: Object.keys(nextConversions).length > 0 ? nextConversions : undefined,
    });
  };

  const configurableRoleUnits = useMemo(() => {
    const candidates = mergeUniqueUnits(
      [purchaseUnit, sellingUnit, wholesaleUnit, retailUnit],
      Object.keys(conversions),
      sellingUnits.map((s) => s.unit)
    );
    return candidates.filter((u) => u.toLowerCase() !== stockUnit.toLowerCase());
  }, [purchaseUnit, sellingUnit, wholesaleUnit, retailUnit, conversions, sellingUnits, stockUnit]);

  const setUnitConversionFactor = (unitCode: string, factorValue: number) => {
    const cleanCode = canonicalizeUnitCode(unitCode, customUnits);
    const factor = Number(factorValue);
    if (!Number.isFinite(factor) || factor <= 0) return;
    const nextConversions = { ...conversions, [cleanCode]: factor };
    const nextSellingUnits = sellingUnits.map((su) =>
      su.unit.toLowerCase() === cleanCode.toLowerCase()
        ? { ...su, conversionFactor: factor }
        : su
    );
    updateConfig({
      conversions: nextConversions,
      sellingUnits: nextSellingUnits.length > 0 ? nextSellingUnits : undefined,
    });
  };

  const handleAddSellingUnit = () => {
    const suggested = getUnitsForCategory(category, customUnits)
      .map((u) => u.code)
      .find(
        (code) =>
          code.toLowerCase() !== stockUnit.toLowerCase() &&
          !sellingUnits.some((s) => s.unit.toLowerCase() === code.toLowerCase())
      );
    const unitToAdd = suggested || 'Box';
    const def = findMasterUnit(unitToAdd);
    const autoFactor =
      conversions[unitToAdd] ||
      convertQuantity(1, unitToAdd, stockUnit, { stockUnit, conversions, customUnits }) ||
      def?.defaultPackFactor ||
      12;
    const nextRow: ProductSellingUnitOption = {
      id: `su-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      unit: unitToAdd,
      conversionFactor: autoFactor,
      channel: mode === 'wholesale' ? 'wholesale' : 'both',
      minQty: 1,
      isDefault: sellingUnits.length === 0,
    };
    const nextConversions =
      unitToAdd.toLowerCase() !== stockUnit.toLowerCase()
        ? { ...conversions, [unitToAdd]: autoFactor }
        : conversions;
    updateConfig({
      conversions: Object.keys(nextConversions).length > 0 ? nextConversions : undefined,
      sellingUnits: [...sellingUnits, nextRow],
    });
  };

  const updateSellingUnitRow = (
    rowId: string,
    patch: Partial<ProductSellingUnitOption>
  ) => {
    const nextRows = sellingUnits.map((row) => {
      if (row.id !== rowId) {
        return patch.isDefault ? { ...row, isDefault: false } : row;
      }
      return { ...row, ...patch };
    });
    const nextConversions = { ...conversions };
    const updatedRow = nextRows.find((r) => r.id === rowId);
    if (
      updatedRow &&
      updatedRow.unit.toLowerCase() !== stockUnit.toLowerCase() &&
      updatedRow.conversionFactor > 0
    ) {
      nextConversions[updatedRow.unit] = updatedRow.conversionFactor;
    }
    updateConfig({
      conversions: Object.keys(nextConversions).length > 0 ? nextConversions : undefined,
      sellingUnits: nextRows,
    });
  };

  const removeSellingUnitRow = (rowId: string) => {
    const nextRows = sellingUnits.filter((r) => r.id !== rowId);
    updateConfig({ sellingUnits: nextRows.length > 0 ? nextRows : undefined });
  };

  const handleAddCustomUnit = () => {
    const resolvedCat = resolveBusinessUnitCategory(category);
    const result = validateCustomUnit(
      {
        name: customName,
        shortCode: customShort,
        nameHi: customNameHi,
        factor: Number(customFactor),
        relativeUnit: stockUnit,
        category: resolvedCat,
      },
      customUnits
    );
    if (!result.valid || !result.normalized) {
      setCustomError(isHi ? result.errorHi || result.error || 'त्रुटि' : result.error || 'Invalid custom unit');
      return;
    }
    const created = result.normalized;
    setCustomError(null);

    // Immediately register locally so it is remembered for this category across switches & products
    upsertDynamicSellingUnitLocal({
      id: buildSellingUnitDocId(created.name, shopId ? `custom-${shopId.slice(0, 8)}` : 'custom'),
      code: created.code,
      name: created.name,
      shortCode: created.shortCode,
      nameHi: created.nameHi || created.name,
      dimension: 'packaging',
      configurable: true,
      defaultPackFactor: created.factor,
      defaultInnerUnit: created.relativeUnit,
      categories: [resolvedCat],
      source: 'custom',
      disabled: false,
      ...(shopId ? { shopId } : {}),
    });

    updateConfig({
      customUnits: [...customUnits, created],
      conversions: { ...conversions, [created.code]: created.factor },
    });
    onCustomUnitCreated?.();

    // Persist custom unit against this business category in Firestore (non-blocking)
    void saveCustomUnitToFirestore({
      name: created.name,
      shortCode: created.shortCode,
      nameHi: created.nameHi,
      factor: created.factor,
      relativeUnit: created.relativeUnit,
      category: resolvedCat,
      shopId,
    })
      .then((saved) => {
        if (saved) {
          upsertDynamicSellingUnitLocal(saved);
          onCustomUnitCreated?.();
        }
      })
      .catch((err) => {
        console.warn('[unitSystem] Custom unit saved on product; Firestore registry sync skipped:', err);
      });
    setCustomName('');
    setCustomShort('');
    setCustomNameHi('');
    setCustomFactor('12');
    setShowCustomForm(false);
  };

  const inventoryBreakdown = useMemo(
    () =>
      computeInventoryBreakdown({
        stockInStockUnit: stock,
        stockUnit,
        unitConfig,
        lang: language,
      }),
    [stock, stockUnit, unitConfig, language]
  );

  const summaryBadgeCount =
    (sellingUnits.length > 0 ? sellingUnits.length : 0) +
    (customUnits.length > 0 ? customUnits.length : 0);

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-100/80 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Scale className="w-4 h-4 text-[#1565C0] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-900 truncate">
              {isHi
                ? 'उन्नत यूनिट, कन्वर्जन व मल्टी-प्राइस सेटिंग'
                : 'Advanced Units, Conversions & Multi-Price'}
            </div>
            <div className="text-[10px] font-semibold text-slate-500 truncate">
              {isHi
                ? `स्टॉक: ${getMasterUnitLabel(stockUnit, language, customUnits)} · खरीद: ${getMasterUnitLabel(purchaseUnit, language, customUnits)}`
                : `Stock: ${stockUnit} · Purchase: ${purchaseUnit} · Sell: ${sellingUnit}`}
              {summaryBadgeCount > 0 ? ` · +${summaryBadgeCount}` : ''}
            </div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="p-3.5 pt-1 border-t border-slate-200 bg-white space-y-4">
          {/* 1. Separate Unit Roles */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-700">
              <Layers className="w-3.5 h-3.5 text-[#1565C0]" />
              <span>
                {isHi
                  ? 'अलग-अलग यूनिट भूमिका (खरीद / स्टॉक / बिक्री / थोक / खुदरा)'
                  : 'Separate Unit Roles (Purchase / Stock / Selling / Wholesale / Retail)'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <SearchableUnitPicker
                label={isHi ? 'खरीद यूनिट (Purchase Unit)' : 'Purchase Unit'}
                value={purchaseUnit}
                onChange={(u) => handleRoleChange('purchaseUnit', u)}
                category={category}
                productName={productName}
                customUnits={customUnits}
                language={language}
                registryVersion={registryVersion}
                compact
              />
              <SearchableUnitPicker
                label={isHi ? 'स्टॉक यूनिट (Stock Unit)' : 'Stock Unit (Base)'}
                value={stockUnit}
                onChange={(u) => handleRoleChange('stockUnit', u)}
                category={category}
                productName={productName}
                customUnits={customUnits}
                language={language}
                registryVersion={registryVersion}
                compact
              />
              <SearchableUnitPicker
                label={isHi ? 'बिक्री यूनिट (Selling Unit)' : 'Primary Selling Unit'}
                value={sellingUnit}
                onChange={(u) => handleRoleChange('sellingUnit', u)}
                category={category}
                productName={productName}
                customUnits={customUnits}
                language={language}
                registryVersion={registryVersion}
                compact
              />
              <SearchableUnitPicker
                label={isHi ? 'थोक यूनिट (Wholesale Unit)' : 'Wholesale Unit'}
                value={wholesaleUnit}
                onChange={(u) => handleRoleChange('wholesaleUnit', u)}
                category={category}
                productName={productName}
                customUnits={customUnits}
                language={language}
                registryVersion={registryVersion}
                compact
              />
              <SearchableUnitPicker
                label={isHi ? 'खुदरा यूनिट (Retail Unit)' : 'Retail Unit'}
                value={retailUnit}
                onChange={(u) => handleRoleChange('retailUnit', u)}
                category={category}
                productName={productName}
                customUnits={customUnits}
                language={language}
                registryVersion={registryVersion}
                compact
              />
            </div>
          </div>

          {/* 2. Configurable Unit Conversions */}
          {configurableRoleUnits.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-700">
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#1565C0]" />
                <span>
                  {isHi
                    ? `कस्टम यूनिट कन्वर्जन (${getMasterUnitLabel(stockUnit, language, customUnits)} के अनुसार)`
                    : `Custom Conversion Factors (relative to ${stockUnit})`}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {configurableRoleUnits.map((u) => {
                  const auto =
                    conversions[u] ??
                    convertQuantity(1, u, stockUnit, { stockUnit, conversions, customUnits }) ??
                    findMasterUnit(u)?.defaultPackFactor ??
                    1;
                  return (
                    <div
                      key={`conv-${u}`}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-bold text-slate-800 whitespace-nowrap">
                        1 {getMasterUnitLabel(u, language, customUnits)} =
                      </span>
                      <input
                        type="number"
                        min={0.0001}
                        step="any"
                        value={auto}
                        onChange={(e) => setUnitConversionFactor(u, Number(e.target.value))}
                        className="w-20 min-h-[34px] px-2 rounded-lg border border-slate-300 bg-white font-extrabold text-slate-900 text-xs tabular-nums"
                      />
                      <span className="font-semibold text-slate-600 truncate">
                        {getMasterUnitLabel(stockUnit, language, customUnits)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Multiple Selling Units with Different Prices */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-extrabold text-slate-700">
                {isHi
                  ? 'मल्टीपल सेलिंग यूनिट और अलग मूल्य (जैसे पीस ₹20, बॉक्स ₹420)'
                  : 'Multiple Selling Units & Prices (e.g. Piece ₹20, Box ₹420)'}
              </div>
              <button
                type="button"
                onClick={handleAddSellingUnit}
                className="min-h-[32px] px-2.5 rounded-lg bg-[#EAF3FF] hover:bg-blue-100 border border-[#CFE2FF] text-[#1565C0] text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isHi ? 'यूनिट जोड़ें' : 'Add Selling Unit'}</span>
              </button>
            </div>

            {sellingUnits.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                {isHi
                  ? 'वैकल्पिक: एक ही प्रोडक्ट को पीस, दर्जन, बॉक्स या बोरी में अलग-अलग दाम पर बेचने के लिए यूनिट जोड़ें।'
                  : 'Optional: Add extra units to sell the same product by Piece, Dozen, Box, Bag, etc. with different prices.'}
              </p>
            ) : (
              <div className="space-y-2">
                {sellingUnits.map((row) => {
                  const previewPricing = calculateSellingUnitPricing({
                    baseUnitEnteredPrice: saleRate,
                    conversionFactor: row.conversionFactor,
                    overrideEnteredPrice: row.price,
                    gstPercent,
                    gstInclusive,
                  });
                  return (
                    <div
                      key={row.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                        <div className="sm:col-span-4">
                          <SearchableUnitPicker
                            label={isHi ? 'यूनिट' : 'Unit'}
                            value={row.unit}
                            onChange={(nextU) => {
                              const def = findMasterUnit(nextU);
                              const nextFactor =
                                conversions[nextU] ||
                                convertQuantity(1, nextU, stockUnit, {
                                  stockUnit,
                                  conversions,
                                  customUnits,
                                }) ||
                                def?.defaultPackFactor ||
                                row.conversionFactor ||
                                1;
                              updateSellingUnitRow(row.id, {
                                unit: canonicalizeUnitCode(nextU, customUnits),
                                conversionFactor: nextFactor,
                              });
                            }}
                            category={category}
                            productName={productName}
                            customUnits={customUnits}
                            language={language}
                            registryVersion={registryVersion}
                            compact
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold text-slate-600 mb-1">
                            {isHi ? `1 = ? ${getMasterUnitLabel(stockUnit, language, customUnits)}` : `Qty per ${stockUnit}`}
                          </label>
                          <input
                            type="number"
                            min={0.0001}
                            step="any"
                            value={row.conversionFactor}
                            onChange={(e) =>
                              updateSellingUnitRow(row.id, {
                                conversionFactor: Math.max(0.0001, Number(e.target.value) || 1),
                              })
                            }
                            className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-extrabold text-slate-900 tabular-nums"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold text-slate-600 mb-1">
                            {isHi ? 'कीमत (₹, खाली = ऑटो)' : 'Price (₹, blank = auto)'}
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            placeholder={String(Math.round(saleRate * row.conversionFactor * 100) / 100)}
                            value={row.price ?? ''}
                            onChange={(e) =>
                              updateSellingUnitRow(row.id, {
                                price: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-extrabold text-slate-900 tabular-nums"
                          />
                        </div>
                        <div className="sm:col-span-2 flex items-center gap-1 justify-end">
                          <select
                            value={row.channel || 'both'}
                            onChange={(e) =>
                              updateSellingUnitRow(row.id, {
                                channel: e.target.value as 'retail' | 'wholesale' | 'both',
                              })
                            }
                            className="min-h-[40px] px-1.5 rounded-xl border border-slate-300 bg-white text-[10px] font-bold text-slate-700"
                          >
                            <option value="both">{isHi ? 'दोनों' : 'Both'}</option>
                            <option value="retail">{isHi ? 'खुदरा' : 'Retail'}</option>
                            <option value="wholesale">{isHi ? 'थोक' : 'Wholesale'}</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => removeSellingUnitRow(row.id)}
                            aria-label="Remove selling unit"
                            className="min-h-[40px] w-9 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600 font-semibold px-0.5 tabular-nums">
                        <span>
                          {formatUnitConversionSummary(row.unit, row.conversionFactor, stockUnit, language, customUnits)}
                        </span>
                        <span className="text-[#0D47A1] font-extrabold">
                          {isHi ? 'अंतिम मूल्य' : 'Final'}: ₹{previewPricing.finalPrice.toLocaleString('en-IN')}{' '}
                          ({isHi ? 'मूल' : 'Base'} ₹{previewPricing.basePrice.toLocaleString('en-IN')} + {gstPercent}% GST)
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4. Custom Unit Creator */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-slate-700">
                {isHi ? 'कस्टम यूनिट बनाएँ (डुप्लिकेट रोकथाम सहित)' : 'Create Custom Unit (Duplicate-Protected)'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowCustomForm((prev) => !prev);
                  setCustomError(null);
                }}
                className="text-[11px] font-extrabold text-[#1565C0] hover:underline cursor-pointer"
              >
                {showCustomForm ? (isHi ? 'बंद करें' : 'Cancel') : (isHi ? '+ नई कस्टम यूनिट' : '+ New Custom Unit')}
              </button>
            </div>

            {showCustomForm && (
              <div className="rounded-xl border border-[#CFE2FF] bg-[#EAF3FF]/50 p-3 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder={isHi ? 'यूनिट नाम (जैसे Peti)' : 'Unit Name (e.g. Peti)'}
                    className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                  />
                  <input
                    type="text"
                    value={customShort}
                    onChange={(e) => setCustomShort(e.target.value)}
                    placeholder={isHi ? 'शॉर्ट कोड (जैसे Pt)' : 'Short Code (e.g. Pt)'}
                    className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                  />
                  <input
                    type="text"
                    value={customNameHi}
                    onChange={(e) => setCustomNameHi(e.target.value)}
                    placeholder={isHi ? 'हिंदी नाम (वैकल्पिक)' : 'Hindi Label (optional)'}
                    className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                  />
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={0.0001}
                      step="any"
                      value={customFactor}
                      onChange={(e) => setCustomFactor(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900 tabular-nums"
                    />
                    <span className="text-[10px] font-bold text-slate-600 shrink-0">
                      {getUnitShortCode(stockUnit, customUnits)}
                    </span>
                  </div>
                </div>
                {customError && (
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-700">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{customError}</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleAddCustomUnit}
                  className="min-h-[36px] px-3.5 rounded-lg bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-extrabold cursor-pointer"
                >
                  {isHi ? 'कस्टम यूनिट जोड़ें' : 'Add Custom Unit'}
                </button>
              </div>
            )}

            {customUnits.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {customUnits.map((cu) => (
                  <span
                    key={cu.code}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-800"
                  >
                    <span>
                      {isHi ? cu.nameHi || cu.name : cu.name} ({cu.shortCode}) = {cu.factor}{' '}
                      {getUnitShortCode(cu.relativeUnit, customUnits)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextCustom = customUnits.filter((c) => c.code !== cu.code);
                        const nextConv = { ...conversions };
                        delete nextConv[cu.code];
                        updateConfig({
                          customUnits: nextCustom.length > 0 ? nextCustom : undefined,
                          conversions: Object.keys(nextConv).length > 0 ? nextConv : undefined,
                        });
                      }}
                      className="text-rose-500 hover:text-rose-700 cursor-pointer"
                      aria-label={`Delete ${cu.name}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* 5. Live Inventory Breakdown Preview */}
          {stock > 0 && inventoryBreakdown.length > 1 && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-900">
              <div className="font-extrabold mb-1">
                {isHi ? 'इन्वेंट्री स्टॉक रूपांतरण पूर्वावलोकन:' : 'Live Inventory Equivalent:'}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 font-semibold tabular-nums">
                {inventoryBreakdown.map((b) => (
                  <span key={b.unit}>
                    {b.qty} {b.label}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
