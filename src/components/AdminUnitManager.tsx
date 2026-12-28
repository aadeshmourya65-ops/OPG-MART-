import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Edit3,
  EyeOff,
  Loader2,
  Plus,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { LanguageCode } from '../i18n';
import {
  ALL_BUSINESS_UNIT_CATEGORIES,
  BUSINESS_UNIT_CATEGORY_HI,
  type BusinessUnitCategory,
  type DynamicSellingUnitRecord,
  type MasterUnitDefinition,
  UNIT_DIMENSION_META,
  UNIT_DUPLICATE_RESOLUTION_LOG,
  type UnitDimension,
  buildSellingUnitDocId,
  getActiveMasterUnits,
  normalizeUnitKey,
} from '../utils/unitSystem';
import {
  adminToggleSellingUnitDisabled,
  adminUpsertSellingUnit,
  deleteSellingUnitDoc,
  subscribeSellingUnits,
} from '../services/unitFirestoreService';

interface AdminUnitManagerProps {
  language: LanguageCode;
  isAuthorizedAdmin: boolean;
}

interface UnitFormState {
  docId?: string;
  isNew: boolean;
  code: string;
  name: string;
  shortCode: string;
  nameHi: string;
  dimension: UnitDimension;
  baseUnitCode: string;
  toBaseFactor: string;
  configurable: boolean;
  defaultPackFactor: string;
  defaultInnerUnit: string;
  aliasesText: string;
  categories: BusinessUnitCategory[];
  source: 'master' | 'admin' | 'custom';
  disabled: boolean;
}

const EMPTY_FORM: UnitFormState = {
  isNew: true,
  code: '',
  name: '',
  shortCode: '',
  nameHi: '',
  dimension: 'packaging',
  baseUnitCode: '',
  toBaseFactor: '',
  configurable: true,
  defaultPackFactor: '1',
  defaultInnerUnit: 'Piece',
  aliasesText: '',
  categories: ['Grocery'],
  source: 'admin',
  disabled: false,
};

export const AdminUnitManager: React.FC<AdminUnitManagerProps> = ({
  language,
  isAuthorizedAdmin,
}) => {
  const isHi = language === 'hi';
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | BusinessUnitCategory>('ALL');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'master' | 'admin' | 'custom' | 'disabled'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dynamicRecords, setDynamicRecords] = useState<DynamicSellingUnitRecord[]>([]);
  const [unitsVersion, setUnitsVersion] = useState(0);
  const [formState, setFormState] = useState<UnitFormState | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeSellingUnits(
      (recs) => {
        setDynamicRecords(recs);
        setUnitsVersion((v) => v + 1);
      },
      () => {
        // Fallback gracefully to static MASTER_UNITS if offline
      }
    );
    return () => unsub();
  }, []);

  const allUnits = useMemo<MasterUnitDefinition[]>(
    () => getActiveMasterUnits({ includeDisabled: true }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [unitsVersion, dynamicRecords]
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<BusinessUnitCategory, number>();
    for (const cat of ALL_BUSINESS_UNIT_CATEGORIES) {
      counts.set(
        cat,
        cat === 'Other'
          ? allUnits.filter((u) => !u.disabled).length
          : allUnits.filter((u) => !u.disabled && u.categories.includes(cat)).length
      );
    }
    return counts;
  }, [allUnits]);

  const filteredUnits = useMemo(() => {
    const norm = normalizeUnitKey(searchQuery);
    return allUnits.filter((u) => {
      if (selectedCategory !== 'ALL' && selectedCategory !== 'Other') {
        if (!u.categories.includes(selectedCategory)) return false;
      }
      if (sourceFilter === 'disabled' && !u.disabled) return false;
      if (sourceFilter === 'master' && (u.source || 'master') !== 'master') return false;
      if (sourceFilter === 'admin' && u.source !== 'admin') return false;
      if (sourceFilter === 'custom' && u.source !== 'custom') return false;
      if (!norm) return true;
      return (
        u.code.toLowerCase().includes(norm) ||
        u.name.toLowerCase().includes(norm) ||
        u.shortCode.toLowerCase().includes(norm) ||
        u.nameHi.toLowerCase().includes(norm) ||
        Boolean(u.aliases?.some((a) => a.toLowerCase().includes(norm)))
      );
    });
  }, [allUnits, selectedCategory, sourceFilter, searchQuery]);

  const customCount = useMemo(
    () => allUnits.filter((u) => u.source === 'custom').length,
    [allUnits]
  );
  const disabledCount = useMemo(
    () => allUnits.filter((u) => u.disabled).length,
    [allUnits]
  );

  const openCreateForm = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setFormState({
      ...EMPTY_FORM,
      categories:
        selectedCategory !== 'ALL' ? [selectedCategory] : ['Grocery', 'Other'],
    });
  };

  const openEditForm = (u: MasterUnitDefinition) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setFormState({
      docId: u.docId || buildSellingUnitDocId(u.code, u.source === 'custom' ? 'custom' : 'master'),
      isNew: false,
      code: u.code,
      name: u.name,
      shortCode: u.shortCode,
      nameHi: u.nameHi,
      dimension: u.dimension,
      baseUnitCode: u.baseUnitCode || '',
      toBaseFactor: u.toBaseFactor ? String(u.toBaseFactor) : '',
      configurable: Boolean(u.configurable),
      defaultPackFactor: u.defaultPackFactor ? String(u.defaultPackFactor) : '1',
      defaultInnerUnit: u.defaultInnerUnit || 'Piece',
      aliasesText: (u.aliases || []).join(', '),
      categories: [...u.categories],
      source: u.source || 'master',
      disabled: Boolean(u.disabled),
    });
  };

  const toggleCategoryInForm = (cat: BusinessUnitCategory) => {
    setFormState((prev) => {
      if (!prev) return prev;
      const exists = prev.categories.includes(cat);
      const next = exists
        ? prev.categories.filter((c) => c !== cat)
        : [...prev.categories, cat];
      return { ...prev, categories: next };
    });
  };

  const handleSaveUnit = async () => {
    if (!formState || !isAuthorizedAdmin) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const code = formState.code.trim();
    const name = formState.name.trim() || code;
    const shortCode = formState.shortCode.trim() || code;
    const nameHi = formState.nameHi.trim() || name;

    if (code.length < 1 || code.length > 32) {
      setErrorMsg(isHi ? 'यूनिट कोड १-३२ अक्षर होना चाहिए।' : 'Unit code must be 1–32 characters.');
      return;
    }
    if (formState.categories.length === 0) {
      setErrorMsg(isHi ? 'कम से कम १ श्रेणी चुनें।' : 'Assign at least 1 business category.');
      return;
    }

    // Duplicate prevention on create
    if (formState.isNew) {
      const codeKey = normalizeUnitKey(code);
      const shortKey = normalizeUnitKey(shortCode);
      const dup = allUnits.find(
        (u) =>
          normalizeUnitKey(u.code) === codeKey ||
          normalizeUnitKey(u.name) === normalizeUnitKey(name) ||
          normalizeUnitKey(u.shortCode) === shortKey ||
          u.aliases?.some((a) => normalizeUnitKey(a) === codeKey)
      );
      if (dup) {
        setErrorMsg(
          isHi
            ? `डुप्लिकेट रोका गया: "${dup.code}" पहले से मौजूद है।`
            : `Duplicate prevented: "${dup.code}" already exists in the unit library.`
        );
        return;
      }
    }

    const parsedAliases = formState.aliasesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 16);

    setSaving(true);
    try {
      await adminUpsertSellingUnit({
        id: formState.docId,
        code,
        name,
        shortCode,
        nameHi,
        dimension: formState.dimension,
        baseUnitCode: formState.baseUnitCode.trim() || undefined,
        toBaseFactor: formState.toBaseFactor ? Number(formState.toBaseFactor) : undefined,
        configurable: formState.configurable,
        defaultPackFactor: formState.defaultPackFactor ? Number(formState.defaultPackFactor) : undefined,
        defaultInnerUnit: formState.defaultInnerUnit.trim() || undefined,
        aliases: parsedAliases.length > 0 ? parsedAliases : undefined,
        categories: formState.categories,
        source: formState.isNew ? 'admin' : formState.source,
        disabled: formState.disabled,
        isNew: formState.isNew,
      });
      setSuccessMsg(
        isHi
          ? `"${name}" सफलतापूर्वक सहेजी गई।`
          : `"${name}" saved to category unit registry.`
      );
      setFormState(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : isHi ? 'सहेजने में त्रुटि।' : 'Failed to save unit.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDisabled = async (u: MasterUnitDefinition) => {
    if (!isAuthorizedAdmin) return;
    setBusyId(u.code);
    setErrorMsg(null);
    setSuccessMsg(null);
    const nextDisabled = !u.disabled;
    try {
      await adminToggleSellingUnitDisabled(
        {
          id: u.docId || buildSellingUnitDocId(u.code, u.source === 'custom' ? 'custom' : 'master'),
          code: u.code,
          name: u.name,
          shortCode: u.shortCode,
          nameHi: u.nameHi,
          dimension: u.dimension,
          baseUnitCode: u.baseUnitCode,
          toBaseFactor: u.toBaseFactor,
          configurable: u.configurable,
          defaultPackFactor: u.defaultPackFactor,
          defaultInnerUnit: u.defaultInnerUnit,
          aliases: u.aliases,
          categories: u.categories,
          source: u.source || 'master',
          disabled: Boolean(u.disabled),
        },
        nextDisabled
      );
      setSuccessMsg(
        isHi
          ? `"${u.code}" ${nextDisabled ? 'अक्षम (Disabled)' : 'सक्रिय (Enabled)'} की गई।`
          : `"${u.code}" ${nextDisabled ? 'disabled for new products (legacy preserved)' : 're-enabled'}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update unit status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUnit = async (u: MasterUnitDefinition) => {
    if (!isAuthorizedAdmin || !u.docId) return;
    setBusyId(u.code);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await deleteSellingUnitDoc(u.docId);
      setConfirmDeleteId(null);
      setSuccessMsg(
        isHi ? `"${u.code}" हटा दी गई।` : `"${u.code}" removed from Firestore overrides.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete unit.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Summary */}
      <section className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Scale className="w-5 h-5 text-[#1565C0]" />
              <h2 className="text-base font-extrabold text-slate-900">
                {isHi
                  ? '१८ श्रेणी-आधारित सेलिंग यूनिट प्रबंधन'
                  : '18 Category-Wise Selling Unit Manager'}
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              {isHi
                ? 'मास्टर यूनिट जोड़ें, हिंदी/अंग्रेज़ी नाम संपादित करें, श्रेणियाँ आवंटित करें, पुरानी यूनिट बंद करें व डुप्लिकेट रोकें।'
                : 'Add master units, edit EN/HI names, assign units to categories, disable obsolete units, and manage retailer custom units.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAuditLog((v) => !v)}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {isHi
                  ? `डुप्लिकेट लॉग (${UNIT_DUPLICATE_RESOLUTION_LOG.length})`
                  : `Duplicates Handled (${UNIT_DUPLICATE_RESOLUTION_LOG.length})`}
              </span>
            </button>
            <button
              type="button"
              onClick={openCreateForm}
              className="min-h-[38px] px-3.5 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isHi ? 'नई मास्टर यूनिट' : 'Add Master Unit'}</span>
            </button>
          </div>
        </div>

        {/* Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="rounded-xl bg-[#EAF3FF] border border-[#CFE2FF] p-2.5">
            <div className="text-[10px] font-bold text-[#0D47A1]">
              {isHi ? 'कुल श्रेणियाँ' : 'Categories'}
            </div>
            <div className="text-lg font-extrabold text-slate-900 tabular-nums">18</div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
            <div className="text-[10px] font-bold text-slate-600">
              {isHi ? 'कुल यूनिट' : 'Total Master Units'}
            </div>
            <div className="text-lg font-extrabold text-slate-900 tabular-nums">
              {allUnits.length}
            </div>
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5">
            <div className="text-[10px] font-bold text-emerald-700">
              {isHi ? 'कस्टम यूनिट' : 'Custom Units'}
            </div>
            <div className="text-lg font-extrabold text-emerald-900 tabular-nums">
              {customCount}
            </div>
          </div>
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5">
            <div className="text-[10px] font-bold text-amber-800">
              {isHi ? 'अक्षम / पुरानी' : 'Disabled / Obsolete'}
            </div>
            <div className="text-lg font-extrabold text-amber-900 tabular-nums">
              {disabledCount}
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Duplicate Audit Log */}
        {showAuditLog && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2">
            <div className="text-xs font-extrabold text-emerald-900">
              {isHi
                ? 'मानकीकृत डुप्लिकेट / उपनाम (Canonical Normalization Log)'
                : 'Detected Duplicate Variants Normalized to Single Canonical Units'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto">
              {UNIT_DUPLICATE_RESOLUTION_LOG.map((item) => (
                <div
                  key={item.variant}
                  className="rounded-lg bg-white border border-emerald-100 px-2.5 py-1.5 text-[11px]"
                >
                  <div className="font-extrabold text-slate-900">
                    {item.variant} → <span className="text-[#1565C0]">{item.canonical}</span>
                  </div>
                  <div className="text-slate-600 text-[10px]">{item.reason}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Create / Edit Unit Modal Form */}
      {formState && (
        <section className="rounded-2xl bg-white border-2 border-[#1565C0] p-4 shadow-md space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-slate-900">
              {formState.isNew
                ? isHi
                  ? 'नई मास्टर यूनिट जोड़ें'
                  : 'Create New Master Unit'
                : isHi
                ? `यूनिट संपादित करें: ${formState.code}`
                : `Edit Unit: ${formState.code}`}
            </h3>
            <button
              type="button"
              onClick={() => setFormState(null)}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <label className="block">
              <span className="text-[11px] font-bold text-slate-600">
                {isHi ? 'कोड (Code) *' : 'Canonical Code *'}
              </span>
              <input
                type="text"
                value={formState.code}
                disabled={!formState.isNew}
                onChange={(e) => setFormState({ ...formState, code: e.target.value })}
                placeholder="e.g. Peti"
                className="mt-1 w-full min-h-[38px] px-2.5 rounded-xl border border-slate-300 bg-slate-50 disabled:opacity-60 text-xs font-bold text-slate-900"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-slate-600">
                {isHi ? 'अंग्रेज़ी नाम *' : 'English Name *'}
              </span>
              <input
                type="text"
                value={formState.name}
                onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                placeholder="e.g. Wooden Crate"
                className="mt-1 w-full min-h-[38px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-slate-600">
                {isHi ? 'संक्षिप्त कोड *' : 'Short Code *'}
              </span>
              <input
                type="text"
                value={formState.shortCode}
                onChange={(e) => setFormState({ ...formState, shortCode: e.target.value })}
                placeholder="e.g. WCrt"
                className="mt-1 w-full min-h-[38px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-slate-600">
                {isHi ? 'हिंदी नाम *' : 'Hindi Name *'}
              </span>
              <input
                type="text"
                value={formState.nameHi}
                onChange={(e) => setFormState({ ...formState, nameHi: e.target.value })}
                placeholder="जैसे लकड़ी क्रेट"
                className="mt-1 w-full min-h-[38px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <label className="block">
              <span className="text-[11px] font-bold text-slate-600">
                {isHi ? 'प्रकार (Dimension)' : 'Dimension'}
              </span>
              <select
                value={formState.dimension}
                onChange={(e) =>
                  setFormState({ ...formState, dimension: e.target.value as UnitDimension })
                }
                className="mt-1 w-full min-h-[38px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
              >
                {(Object.keys(UNIT_DIMENSION_META) as UnitDimension[]).map((dim) => (
                  <option key={dim} value={dim}>
                    {isHi ? UNIT_DIMENSION_META[dim].labelHi : UNIT_DIMENSION_META[dim].labelEn}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-slate-600">
                {isHi ? 'डिफ़ॉल्ट पैक मान' : 'Default Pack Factor'}
              </span>
              <input
                type="number"
                min={0.0001}
                step="any"
                value={formState.defaultPackFactor}
                onChange={(e) => setFormState({ ...formState, defaultPackFactor: e.target.value })}
                className="mt-1 w-full min-h-[38px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900 tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-slate-600">
                {isHi ? 'उपनाम (कॉमा से अलग)' : 'Aliases (comma-separated)'}
              </span>
              <input
                type="text"
                value={formState.aliasesText}
                onChange={(e) => setFormState({ ...formState, aliasesText: e.target.value })}
                placeholder="e.g. pkt, pack"
                className="mt-1 w-full min-h-[38px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-extrabold text-slate-700">
              {isHi
                ? 'श्रेणियाँ आवंटित करें (१८ व्यावसायिक श्रेणियाँ)'
                : 'Assign to Categories (18 Business Categories)'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_BUSINESS_UNIT_CATEGORIES.map((cat) => {
                const active = formState.categories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleCategoryInForm(cat)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#1565C0] text-white border-[#1565C0]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {active && <Check className="w-3 h-3" />}
                    <span>{cat}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={formState.disabled}
                onChange={(e) => setFormState({ ...formState, disabled: e.target.checked })}
                className="rounded border-slate-300"
              />
              <span>
                {isHi
                  ? 'अक्षम रखें (नई लिस्टिंग से छुपाएँ)'
                  : 'Disable (hide from pickers, keep old order labels)'}
              </span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFormState(null)}
                className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 cursor-pointer"
              >
                {isHi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveUnit}
                className="min-h-[38px] px-4 rounded-xl bg-[#1565C0] hover:bg-[#0D47A1] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isHi ? 'सहेजें' : 'Save Unit'}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 18 Category Filter Strip */}
      <section className="rounded-2xl bg-white border border-slate-200 p-3.5 shadow-xs space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
              selectedCategory === 'ALL'
                ? 'bg-[#1565C0] text-white border-[#1565C0]'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {isHi ? 'सभी श्रेणियाँ' : 'All 18 Categories'} ({allUnits.length})
          </button>
          {ALL_BUSINESS_UNIT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-[#1565C0] text-white border-[#1565C0]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {isHi ? BUSINESS_UNIT_CATEGORY_HI[cat].split(' (')[0] : cat} (
              {categoryCounts.get(cat) ?? 0})
            </button>
          ))}
        </div>

        {/* Search & Source Filter */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                selectedCategory === 'ALL'
                  ? isHi
                    ? 'यूनिट खोजें (Kg, Tablet, Brick, Coil...)'
                    : 'Search any unit (Kg, Tablet, Brick, Coil...)'
                  : isHi
                  ? `${selectedCategory} में यूनिट खोजें...`
                  : `Search units in ${selectedCategory}...`
              }
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-900 focus:outline-none focus:bg-white focus:border-[#1565C0]"
            />
          </div>
          <select
            value={sourceFilter}
            onChange={(e) =>
              setSourceFilter(e.target.value as typeof sourceFilter)
            }
            className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
          >
            <option value="all">{isHi ? 'सभी स्रोत' : 'All Sources'}</option>
            <option value="master">{isHi ? 'मास्टर' : 'Master Library'}</option>
            <option value="admin">{isHi ? 'एडमिन जोड़े गए' : 'Admin Added'}</option>
            <option value="custom">{isHi ? 'रिटेलर कस्टम' : 'Retailer Custom'}</option>
            <option value="disabled">{isHi ? 'अक्षम (Disabled)' : 'Disabled Only'}</option>
          </select>
        </div>

        {/* Units Table / List */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-extrabold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">{isHi ? 'यूनिट (EN / HI)' : 'Unit (EN / HI)'}</th>
                <th className="px-3 py-2.5">{isHi ? 'कोड' : 'Short'}</th>
                <th className="px-3 py-2.5">{isHi ? 'प्रकार' : 'Dimension'}</th>
                <th className="px-3 py-2.5">{isHi ? 'श्रेणियाँ' : 'Categories'}</th>
                <th className="px-3 py-2.5 text-right">{isHi ? 'कार्य' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUnits.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-slate-500 font-semibold">
                    {isHi ? 'इस फ़िल्टर में कोई यूनिट नहीं मिली।' : 'No matching units found.'}
                  </td>
                </tr>
              ) : (
                filteredUnits.map((u) => {
                  const busy = busyId === u.code;
                  return (
                    <tr
                      key={u.code}
                      className={u.disabled ? 'bg-slate-50/70 opacity-65' : 'bg-white hover:bg-slate-50/60'}
                    >
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-extrabold text-slate-900 flex flex-wrap items-center gap-1.5">
                          <span>{u.code}</span>
                          {u.source === 'custom' && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-extrabold">
                              CUSTOM
                            </span>
                          )}
                          {u.source === 'admin' && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[9px] font-extrabold">
                              ADMIN
                            </span>
                          )}
                          {u.disabled && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-extrabold">
                              DISABLED
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">{u.nameHi}</div>
                      </td>
                      <td className="px-3 py-2.5 align-top font-bold text-slate-700 whitespace-nowrap">
                        {u.shortCode}
                      </td>
                      <td className="px-3 py-2.5 align-top text-slate-600 whitespace-nowrap">
                        {isHi
                          ? UNIT_DIMENSION_META[u.dimension].labelHi
                          : UNIT_DIMENSION_META[u.dimension].labelEn}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="flex flex-wrap gap-1 max-w-md">
                          {u.categories.slice(0, 5).map((cat) => (
                            <span
                              key={`${u.code}-${cat}`}
                              className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold"
                            >
                              {cat}
                            </span>
                          ))}
                          {u.categories.length > 5 && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#1565C0] text-[10px] font-bold">
                              +{u.categories.length - 5}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openEditForm(u)}
                            title={isHi ? 'संपादित करें' : 'Edit unit'}
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-blue-50 text-[#1565C0] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleDisabled(u)}
                            title={u.disabled ? 'Enable unit' : 'Disable obsolete unit'}
                            className={`p-1.5 rounded-lg border cursor-pointer ${
                              u.disabled
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-amber-200 bg-amber-50 text-amber-700'
                            }`}
                          >
                            {busy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : u.disabled ? (
                              <RotateCcw className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {u.docId && u.source !== 'master' && (
                            confirmDeleteId === u.docId ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeleteUnit(u)}
                                className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-extrabold cursor-pointer"
                              >
                                {isHi ? 'हटाएँ?' : 'Confirm'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmDeleteId(u.docId || null)}
                                title="Delete custom/admin unit"
                                className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
