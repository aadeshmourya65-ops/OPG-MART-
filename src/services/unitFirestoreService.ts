import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ALL_BUSINESS_UNIT_CATEGORIES,
  type BusinessUnitCategory,
  type DynamicSellingUnitRecord,
  type UnitDimension,
  buildSellingUnitDocId,
  setDynamicSellingUnits,
} from '../utils/unitSystem';

const SELLING_UNITS_COLLECTION = 'sellingUnits';

const VALID_DIMENSIONS: readonly UnitDimension[] = [
  'weight',
  'volume',
  'length',
  'area',
  'cubic',
  'count',
  'packaging',
  'food',
  'agriculture',
];

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function sanitizeSellingUnitDocPayload(input: {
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
}): DynamicSellingUnitRecord {
  const safeId = String(input.id || buildSellingUnitDocId(input.code)).trim().slice(0, 120);
  const cleanCode = String(input.code || input.name).trim().slice(0, 32);
  const cleanName = String(input.name || cleanCode).trim().slice(0, 48);
  const cleanShort = String(input.shortCode || cleanCode).trim().slice(0, 16);
  const cleanHi = String(input.nameHi || cleanName).trim().slice(0, 48);
  const cleanDim: UnitDimension = VALID_DIMENSIONS.includes(input.dimension)
    ? input.dimension
    : 'packaging';
  const cleanCats = Array.from(
    new Set(
      (input.categories || []).filter((c): c is BusinessUnitCategory =>
        (ALL_BUSINESS_UNIT_CATEGORIES as readonly string[]).includes(c)
      )
    )
  ).slice(0, 18);

  const rec: DynamicSellingUnitRecord = {
    id: safeId,
    code: cleanCode,
    name: cleanName,
    shortCode: cleanShort,
    nameHi: cleanHi,
    dimension: cleanDim,
    categories: cleanCats.length > 0 ? cleanCats : ['Other'],
    source: input.source,
    disabled: Boolean(input.disabled),
  };

  if (input.baseUnitCode?.trim()) {
    rec.baseUnitCode = input.baseUnitCode.trim().slice(0, 32);
  }
  if (
    typeof input.toBaseFactor === 'number' &&
    Number.isFinite(input.toBaseFactor) &&
    input.toBaseFactor > 0 &&
    input.toBaseFactor <= 10_000_000
  ) {
    rec.toBaseFactor = Math.round(input.toBaseFactor * 1_000_000) / 1_000_000;
  }
  if (typeof input.configurable === 'boolean') {
    rec.configurable = input.configurable;
  }
  if (
    typeof input.defaultPackFactor === 'number' &&
    Number.isFinite(input.defaultPackFactor) &&
    input.defaultPackFactor > 0 &&
    input.defaultPackFactor <= 1_000_000
  ) {
    rec.defaultPackFactor = Math.round(input.defaultPackFactor * 10000) / 10000;
  }
  if (input.defaultInnerUnit?.trim()) {
    rec.defaultInnerUnit = input.defaultInnerUnit.trim().slice(0, 32);
  }
  if (Array.isArray(input.aliases) && input.aliases.length > 0) {
    rec.aliases = Array.from(
      new Set(
        input.aliases
          .map((a) => String(a || '').trim().slice(0, 32))
          .filter(Boolean)
      )
    ).slice(0, 16);
  }
  if (input.createdByUid?.trim()) {
    rec.createdByUid = input.createdByUid.trim().slice(0, 128);
  }
  if (input.shopId?.trim()) {
    rec.shopId = input.shopId.trim().slice(0, 128);
  }
  return rec;
}

function parseSellingUnitSnapshot(id: string, raw: Record<string, unknown>): DynamicSellingUnitRecord {
  const cats = Array.isArray(raw.categories)
    ? raw.categories.filter((c): c is BusinessUnitCategory =>
        typeof c === 'string' && (ALL_BUSINESS_UNIT_CATEGORIES as readonly string[]).includes(c)
      )
    : ['Other' as BusinessUnitCategory];

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : id,
    code: String(raw.code || raw.name || id),
    name: String(raw.name || raw.code || id),
    shortCode: String(raw.shortCode || raw.code || id),
    nameHi: String(raw.nameHi || raw.name || raw.code || id),
    dimension:
      typeof raw.dimension === 'string' &&
      VALID_DIMENSIONS.includes(raw.dimension as UnitDimension)
        ? (raw.dimension as UnitDimension)
        : 'packaging',
    ...(typeof raw.baseUnitCode === 'string' ? { baseUnitCode: raw.baseUnitCode } : {}),
    ...(typeof raw.toBaseFactor === 'number' ? { toBaseFactor: raw.toBaseFactor } : {}),
    ...(typeof raw.configurable === 'boolean' ? { configurable: raw.configurable } : {}),
    ...(typeof raw.defaultPackFactor === 'number' ? { defaultPackFactor: raw.defaultPackFactor } : {}),
    ...(typeof raw.defaultInnerUnit === 'string' ? { defaultInnerUnit: raw.defaultInnerUnit } : {}),
    ...(Array.isArray(raw.aliases)
      ? { aliases: raw.aliases.filter((a): a is string => typeof a === 'string') }
      : {}),
    categories: cats.length > 0 ? cats : ['Other'],
    source:
      raw.source === 'master' || raw.source === 'admin' || raw.source === 'custom'
        ? raw.source
        : 'admin',
    disabled: Boolean(raw.disabled),
    ...(typeof raw.createdByUid === 'string' ? { createdByUid: raw.createdByUid } : {}),
    ...(typeof raw.shopId === 'string' ? { shopId: raw.shopId } : {}),
  };
}

/**
 * One-time bounded fetch of dynamic selling units & admin overrides.
 * Updates the runtime master unit registry automatically.
 */
export async function fetchSellingUnits(): Promise<DynamicSellingUnitRecord[]> {
  if (!auth.currentUser) return [];
  const path = SELLING_UNITS_COLLECTION;
  try {
    const q = query(collection(db, SELLING_UNITS_COLLECTION), limit(250));
    const snap = await getDocs(q);
    const records = snap.docs.map((d) =>
      parseSellingUnitSnapshot(d.id, d.data() as Record<string, unknown>)
    );
    setDynamicSellingUnits(records);
    return records;
  } catch (err) {
    console.warn('[sellingUnits] fetch skipped:', err);
    return [];
  }
}

/**
 * Live subscription to `sellingUnits` (gated on signed-in auth; bounded with `limit(250)`).
 */
export function subscribeSellingUnits(
  onUpdate: (records: DynamicSellingUnitRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  if (!auth.currentUser) {
    return () => {};
  }
  const q = query(collection(db, SELLING_UNITS_COLLECTION), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const records = snap.docs.map((d) =>
        parseSellingUnitSnapshot(d.id, d.data() as Record<string, unknown>)
      );
      setDynamicSellingUnits(records);
      onUpdate(records);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, SELLING_UNITS_COLLECTION);
      onError?.(err);
    }
  );
}

/**
 * Saves a retailer-created custom unit bound to the active business category.
 * Persists in `sellingUnits/{docId}` so it reloads across products in that category.
 */
export async function saveCustomUnitToFirestore(params: {
  name: string;
  shortCode: string;
  nameHi?: string;
  factor: number;
  relativeUnit: string;
  category: BusinessUnitCategory;
  shopId?: string;
}): Promise<DynamicSellingUnitRecord | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;

  const docId = buildSellingUnitDocId(params.name, `custom-${uid.slice(0, 8)}`);
  const clean = sanitizeSellingUnitDocPayload({
    id: docId,
    code: params.name,
    name: params.name,
    shortCode: params.shortCode,
    nameHi: params.nameHi || params.name,
    dimension: 'packaging',
    configurable: true,
    defaultPackFactor: params.factor,
    defaultInnerUnit: params.relativeUnit,
    categories: [params.category],
    source: 'custom',
    disabled: false,
    createdByUid: uid,
    ...(params.shopId ? { shopId: params.shopId } : {}),
  });

  const path = `${SELLING_UNITS_COLLECTION}/${clean.id}`;
  try {
    await setDoc(
      doc(db, SELLING_UNITS_COLLECTION, clean.id),
      stripUndefined({
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

/**
 * Admin: Creates or updates a master/admin unit definition or category assignment override.
 */
export async function adminUpsertSellingUnit(params: {
  id?: string;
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
  isNew?: boolean;
}): Promise<DynamicSellingUnitRecord> {
  const docId = params.id || buildSellingUnitDocId(params.code, params.source === 'master' ? 'master' : 'admin');
  const clean = sanitizeSellingUnitDocPayload({
    ...params,
    id: docId,
    createdByUid: auth.currentUser?.uid,
  });

  const ref = doc(db, SELLING_UNITS_COLLECTION, clean.id);
  const path = `${SELLING_UNITS_COLLECTION}/${clean.id}`;
  try {
    if (params.isNew) {
      await setDoc(
        ref,
        stripUndefined({
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      await setDoc(
        ref,
        stripUndefined({
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        { merge: true }
      );
    }
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    throw err;
  }
}

/**
 * Admin: Toggles whether an obsolete unit is disabled (hidden from new pickers while
 * remaining readable for existing products & orders).
 */
export async function adminToggleSellingUnitDisabled(
  unitRecord: DynamicSellingUnitRecord,
  nextDisabled: boolean
): Promise<void> {
  const ref = doc(db, SELLING_UNITS_COLLECTION, unitRecord.id);
  const path = `${SELLING_UNITS_COLLECTION}/${unitRecord.id}`;
  try {
    await updateDoc(ref, {
      disabled: nextDisabled,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Doc might not exist in Firestore yet (static master override); upsert it cleanly.
    await adminUpsertSellingUnit({
      ...unitRecord,
      disabled: nextDisabled,
      isNew: true,
    });
  }
}

/**
 * Admin (or custom-unit owner): Deletes a custom/override selling unit document.
 */
export async function deleteSellingUnitDoc(unitId: string): Promise<void> {
  const path = `${SELLING_UNITS_COLLECTION}/${unitId}`;
  try {
    await deleteDoc(doc(db, SELLING_UNITS_COLLECTION, unitId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
    throw err;
  }
}
