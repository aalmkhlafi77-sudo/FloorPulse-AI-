import { UiPreferences } from '../../types';

const DB_NAME = 'FloorPulseAI_DB';
const DB_VERSION = 2;
const STORE_NAME = 'kv_store';

const UI_PREFS_KEY = 'floorpulse_ui_prefs_v2';

export interface StorageResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

let cachedDb: IDBDatabase | null = null;
let openPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (cachedDb) return Promise.resolve(cachedDb);
  if (openPromise) return openPromise;

  openPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('المتصفح الحالي لا يدعم قاعدة البيانات المحلية IndexedDB.'));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      cachedDb = req.result;
      cachedDb.onclose = () => {
        cachedDb = null;
        openPromise = null;
      };
      resolve(cachedDb);
    };
    req.onerror = () => {
      openPromise = null;
      reject(req.error ?? new Error('تعذر فتح قاعدة البيانات المحلية IndexedDB.'));
    };
    req.onblocked = () => {
      openPromise = null;
      reject(new Error('تم حجب فتح IndexedDB بسبب تبويب آخر مفتوح.'));
    };
  });

  return openPromise;
}

export async function idbGet<T>(key: string): Promise<StorageResult<T | undefined>> {
  try {
    const db = await openDatabase();
    return await new Promise<StorageResult<T | undefined>>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve({ ok: true, data: req.result as T | undefined });
      req.onerror = () =>
        resolve({
          ok: false,
          error: `تعذر قراءة البيانات (${key}): ${req.error?.message ?? 'خطأ غير معروف'}`,
        });
    });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'فشل الاتصال بالتخزين المحلي IndexedDB.',
    };
  }
}

export async function idbSet<T>(key: string, value: T): Promise<StorageResult<void>> {
  try {
    const db = await openDatabase();
    return await new Promise<StorageResult<void>>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve({ ok: true });
      tx.onerror = () =>
        resolve({
          ok: false,
          error: `تعذر حفظ البيانات (${key}): ${tx.error?.message ?? 'قد تكون مساحة التخزين ممتلئة.'}`,
        });
      tx.onabort = () =>
        resolve({
          ok: false,
          error: `أُلغيت عملية حفظ البيانات (${key}): ${tx.error?.message ?? 'تحقق من مساحة التخزين.'}`,
        });
    });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'فشل الكتابة في IndexedDB.',
    };
  }
}

/**
 * Atomic multi-key write inside a single IndexedDB readwrite transaction.
 * Either ALL keys commit together, or the entire transaction aborts with zero partial overwrite.
 */
export async function idbSetBatch(entries: Record<string, unknown>): Promise<StorageResult<void>> {
  try {
    const db = await openDatabase();
    return await new Promise<StorageResult<void>>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const [key, val] of Object.entries(entries)) {
        store.put(val, key);
      }
      tx.oncomplete = () => resolve({ ok: true });
      tx.onerror = () =>
        resolve({
          ok: false,
          error: `فشل التحديث الذري للبيانات: ${tx.error?.message ?? 'تم الحفاظ على البيانات السابقة.'}`,
        });
      tx.onabort = () =>
        resolve({
          ok: false,
          error: `تم التراجع عن التحديث الذري لحماية البيانات السابقة: ${tx.error?.message ?? ''}`,
        });
    });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'فشل فتح معاملة الحفظ الذري.',
    };
  }
}

export async function idbClearAll(): Promise<StorageResult<void>> {
  try {
    const db = await openDatabase();
    return await new Promise<StorageResult<void>>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve({ ok: true });
      tx.onerror = () =>
        resolve({ ok: false, error: tx.error?.message ?? 'تعذر مسح قاعدة البيانات.' });
    });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر الوصول للتخزين المحلي.',
    };
  }
}

const DEFAULT_PREFS: UiPreferences = {
  theme: 'dark',
  locale: 'ar',
  sidebarCollapsed: false,
  studioSplitPct: 70,
  studioPanelVisible: true,
};

export function loadUiPrefs(): UiPreferences {
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      locale: parsed.locale === 'en' || parsed.locale === 'tr' ? parsed.locale : 'ar',
      sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
      studioSplitPct:
        typeof parsed.studioSplitPct === 'number' && parsed.studioSplitPct >= 55 && parsed.studioSplitPct <= 82
          ? parsed.studioSplitPct
          : 70,
      studioPanelVisible: parsed.studioPanelVisible !== false,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveUiPrefs(prefs: UiPreferences): void {
  try {
    localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Non-fatal UI preference error
  }
}

/** Detects legacy V1 localStorage keys (floorpulse_*_v4) if present in this browser origin. */
export function detectLegacyV1LocalStorage(): { foundKeys: string[]; summary: string } {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('floorpulse_') && k.endsWith('_v4')) {
        keys.push(k);
      }
    }
    return {
      foundKeys: keys,
      summary: keys.length > 0 ? `تم العثور على ${keys.length} مفتاحاً من الإصدار V1.` : 'لا توجد بيانات V1 محلية في هذا المتصفح.',
    };
  } catch {
    return { foundKeys: [], summary: 'تعذر فحص LocalStorage.' };
  }
}

export const STORAGE_KEYS = {
  projects: 'projects_v2',
  activeProjectId: 'active_project_id_v2',
  catalog: 'catalog_v2',
  customScenes: 'custom_scenes_v2',
  schedules: 'schedules_v2',
  studio: 'studio_v2',
  gallery: 'gallery_v2',
} as const;
