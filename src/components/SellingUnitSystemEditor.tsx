import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Layers,
  Plus,
  Scale,
  Search,
  Trash2,
  Check,
  AlertCircle,
} from 'lucide-react';
import type { LanguageCode } from '../i18n';
import {
  type CustomUnitDefinition,
  type ProductSellingUnitOption,
  type ProductUnitConfig,
  type UnitDimension,
  UNIT_DIMENSION_META,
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
  validateCustomUnit,
} from '../utils/unitSystem';

interface SearchableUnitPickerProps {
  value: string;
  onChange: (unitCode: string) => void;
  category?: string;
  customUnits?: CustomUnitDefinition[];
  language: LanguageCode;
  placeholder?: string;
  compact?: boolean;
  label?: string;
  id?: string;
}

/**
 * Compact mobile-friendly searchable unit selector with EN/HI labels,
 * category suggestions, dimension filtering, and zero duplicate units.
 */
export const SearchableUnitPicker: React.FC<SearchableUnitPickerProps> = ({
  value,
  onChange,
  category,
  customUnits,
  language,
  placeholder,
  compact = false,
  label,
  id,
}) => {
  const isHi = language === 'hi';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [dimension, setDimension] = useState<UnitDimension | 'all'>('all');

  const resolvedCategory = useMemo(() => resolveBusinessUnitCategory(category), [category]);
  const suggestedUnits = useMemo(
    () => getUnitsForCategory(category, customUnits),
    [category, customUnits]
  );

  const filteredUnits = useMemo(
    () =>
      searchUnits(query, {
        category,
        dimension,
        customUnits,
      }),
    [query, category, dimension, customUnits]
  );

  const currentCanonical = canonicalizeUnitCode(value, customUnits);
  const currentLabel = getMasterUnitLabel(currentCanonical, language, customUnits);
  const currentShort = getUnitShortCode(currentCanonical, customUnits);

  const handleSelect = (code: string) => {
    onChange(code);
    setOpen(false);
    setQuery('');
  };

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
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 rounded-xl border bg-slate-50 text-left font-bold text-slate-900 transition-colors cursor-pointer ${
          open ? 'border-[#1565C0] ring-2 ring-[#1565C0]/15 bg-white' : 'border-slate-300 hover:border-slate-400'
        } ${compact ? 'min-h-[40px] px-2.5 text-xs' : 'min-h-[44px] px-3 text-sm'}`}
      >
        <span className="truncate flex items-center gap-1.5">
          <span>{currentLabel}</span>
          {currentShort.toLowerCase() !== currentLabel.toLowerCase() && (
            <span className="text-[10px] font-semibold text-slate-500">({currentShort})</span>
          )}
        </span>
        {open ? (
          <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
        )}
      </button>

      {open && (
        <div className="mt-1.5 rounded-2xl border border-slate-200 bg-white shadow-xl p-2.5 space-y-2 z-30 relative">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                placeholder || (isHi ? 'यूनिट खोजें (Kg, पैकेट, बॉक्स, लीटर...)' : 'Search unit (Kg, Box, Litre, Strip...)')
              }
              autoFocus
              className="w-full min-h-[38px] pl-8 pr-3 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#1565C0] focus:bg-white"
            />
          </div>

          {/* Dimension Filter Strip */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
            <button
              type="button"
              onClick={() => setDimension('all')}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer ${
                dimension === 'all'
                  ? 'bg-[#1565C0] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {isHi ? 'सभी' : 'All'}
            </button>
            {(Object.keys(UNIT_DIMENSION_META) as UnitDimension[]).map((dim) => (
              <button
                key={dim}
                type="button"
                onClick={() => setDimension(dim)}
                className={`px-2 py-1 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer ${
                  dimension === dim
                    ? 'bg-[#1565C0] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {isHi ? UNIT_DIMENSION_META[dim].labelHi : UNIT_DIMENSION_META[dim].labelEn}
              </button>
            ))}
          </div>

          {/* Suggested Chips */}
          {!query.trim() && dimension === 'all' && suggestedUnits.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-extrabold text-[#1565C0] px-0.5">
                {isHi ? `${resolvedCategory} के लिए सुझाव` : `Suggested for ${resolvedCategory}`}
              </div>
              <div className="flex flex-wrap gap-1">
                {suggestedUnits.slice(0, 10).map((u) => {
                  const active = u.code.toLowerCase() === currentCanonical.toLowerCase();
                  return (
                    <button
                      key={`sug-${u.code}`}
                      type="button"
                      onClick={() => handleSelect(u.code)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1565C0] text-white border-[#1565C0]'
                          : 'bg-[#EAF3FF] text-[#0D47A1] border-[#CFE2FF] hover:bg-blue-100'
                      }`}
                    >
                      {isHi ? u.nameHi : u.code}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Scrollable List */}
          <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-100">
            {filteredUnits.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-500">
                {isHi ? 'कोई यूनिट नहीं मिली।' : 'No matching unit found.'}
              </div>
            ) : (
              filteredUnits.map((u) => {
                const active = u.code.toLowerCase() === currentCanonical.toLowerCase();
                return (
                  <button
                    key={u.code}
                    type="button"
                    onClick={() => handleSelect(u.code)}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                      active ? 'bg-[#EAF3FF] text-[#0D47A1] font-extrabold' : 'hover:bg-slate-50 text-slate-800 font-semibold'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="truncate">
                        {isHi ? u.nameHi : u.name}
                      </span>
                      <span className="ml-1.5 text-[10px] font-semibold text-slate-500">
                        {isHi ? u.code : u.nameHi} · {u.shortCode}
                      </span>
                    </div>
                    {active && <Check className="w-3.5 h-3.5 text-[#1565C0] shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface SellingUnitSystemEditorProps {
  primaryUnit: string;
  onPrimaryUnitChange: (nextUnit: string) => void;
  unitConfig: ProductUnitConfig | undefined;
  onUnitConfigChange: (next: ProductUnitConfig | undefined) => void;
  category?: string;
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
 * - Custom unit creation with duplicate prevention
 * - Live inventory conversion breakdown
 */
export const SellingUnitSystemEditor: React.FC<SellingUnitSystemEditorProps> = ({
  primaryUnit,
  onPrimaryUnitChange,
  unitConfig,
  onUnitConfigChange,
  category,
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
    const result = validateCustomUnit(
      {
        name: customName,
        shortCode: customShort,
        nameHi: customNameHi,
        factor: Number(customFactor),
        relativeUnit: stockUnit,
      },
      customUnits
    );
    if (!result.valid || !result.normalized) {
      setCustomError(isHi ? result.errorHi || result.error || 'त्रुटि' : result.error || 'Invalid custom unit');
      return;
    }
    const created = result.normalized;
    setCustomError(null);
    updateConfig({
      customUnits: [...customUnits, created],
      conversions: { ...conversions, [created.code]: created.factor },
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
                customUnits={customUnits}
                language={language}
                compact
              />
              <SearchableUnitPicker
                label={isHi ? 'स्टॉक यूनिट (Stock Unit)' : 'Stock Unit (Base)'}
                value={stockUnit}
                onChange={(u) => handleRoleChange('stockUnit', u)}
                category={category}
                customUnits={customUnits}
                language={language}
                compact
              />
              <SearchableUnitPicker
                label={isHi ? 'बिक्री यूनिट (Selling Unit)' : 'Primary Selling Unit'}
                value={sellingUnit}
                onChange={(u) => handleRoleChange('sellingUnit', u)}
                category={category}
                customUnits={customUnits}
                language={language}
                compact
              />
              <SearchableUnitPicker
                label={isHi ? 'थोक यूनिट (Wholesale Unit)' : 'Wholesale Unit'}
                value={wholesaleUnit}
                onChange={(u) => handleRoleChange('wholesaleUnit', u)}
                category={category}
                customUnits={customUnits}
                language={language}
                compact
              />
              <SearchableUnitPicker
                label={isHi ? 'खुदरा यूनिट (Retail Unit)' : 'Retail Unit'}
                value={retailUnit}
                onChange={(u) => handleRoleChange('retailUnit', u)}
                category={category}
                customUnits={customUnits}
                language={language}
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
                            customUnits={customUnits}
                            language={language}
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
