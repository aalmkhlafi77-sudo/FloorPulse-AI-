import {
  CatalogItem,
  ProjectRecord,
  RollGalleryState,
  RoomScene,
  ScheduleRecord,
  StudioState,
} from '../../types';
import { createInitialRollGalleryState } from '../../engines/gallery/rollGalleryMath';
import {
  createInitialStudioState,
  createSeedProjects,
  createSeedSchedules,
  SEED_CATALOG,
} from '../../data/seed';
import {
  validateCatalogObj,
  validateCustomSceneObj,
  validateProjectObj,
  validateRollGalleryState,
  validateScheduleObj,
  validateStudioState,
} from '../backup/backupService';
import { STORAGE_KEYS } from './indexedDb';

export interface RawStorageEntry {
  ok: boolean;
  data?: unknown;
  error?: string;
}

export interface RawHydrationResults {
  projects: RawStorageEntry;
  activeProjectId: RawStorageEntry;
  catalog: RawStorageEntry;
  customScenes: RawStorageEntry;
  schedules: RawStorageEntry;
  studio: RawStorageEntry;
  gallery?: RawStorageEntry;
}

export interface ResolvedHydrationState {
  projects: ProjectRecord[];
  activeProjectId: string | null;
  catalog: CatalogItem[];
  customScenes: RoomScene[];
  schedules: ScheduleRecord[];
  studio: StudioState;
  gallery: RollGalleryState;
  /** Keys to persist on genuine first launch only (never overwrites existing [] or corrupt data). */
  seedWrites: Record<string, unknown>;
  /** Keys whose stored value failed validation and was preserved untouched in IndexedDB. */
  corruptKeys: string[];
  /** Human-readable errors from read failures or corrupt stored records. */
  errors: string[];
  /** When true, debounced studio auto-save must NOT overwrite the existing stored studio record. */
  preserveStoredStudio: boolean;
  /** When true, debounced gallery auto-save must NOT overwrite the existing stored gallery record. */
  preserveStoredGallery: boolean;
}

function resolveArrayCollection<T>(
  label: string,
  storageKey: string,
  entry: RawStorageEntry,
  validateItem: (item: unknown) => T | null,
  makeSeed: () => T[],
  seedWrites: Record<string, unknown>,
  corruptKeys: string[],
  errors: string[],
): T[] {
  if (!entry.ok) {
    errors.push(entry.error ?? `تعذر قراءة ${label} من التخزين المحلي.`);
    return [];
  }

  // Genuine first launch: key has never been written (undefined)
  if (entry.data === undefined) {
    const seeded = makeSeed();
    seedWrites[storageKey] = seeded;
    return seeded;
  }

  if (!Array.isArray(entry.data)) {
    corruptKeys.push(storageKey);
    errors.push(`تم رصد بيانات تالفة في "${label}". تم إيقاف اعتمادها مع الاحتفاظ بالسجل الأصلي دون حذف.`);
    return [];
  }

  // Intentionally saved empty array stays empty (never re-seed)
  if (entry.data.length === 0) {
    return [];
  }

  const validated: T[] = [];
  for (const item of entry.data) {
    const valid = validateItem(item);
    if (!valid) {
      corruptKeys.push(storageKey);
      errors.push(`تحتوي بيانات "${label}" المخزنة على عناصر تالفة أو غير صالحة. تم تشغيل وضع آمن دون حذف السجل الأصلي.`);
      return [];
    }
    validated.push(valid);
  }

  return validated;
}

/**
 * Pure, DOM-free hydration resolver ensuring:
 * - F01: Corrupt stored StudioState (or collections) are rejected cleanly and recovered in memory
 *        without crashing, hanging at loading, or silently deleting stored user data.
 * - F02: Missing keys (`undefined`) seed demo data on first launch only; intentionally saved
 *        empty arrays (`[]`) stay empty across reloads.
 */
export function resolveHydrationState(raw: RawHydrationResults): ResolvedHydrationState {
  const seedWrites: Record<string, unknown> = {};
  const corruptKeys: string[] = [];
  const errors: string[] = [];

  const projects = resolveArrayCollection<ProjectRecord>(
    'المشاريع',
    STORAGE_KEYS.projects,
    raw.projects,
    validateProjectObj,
    createSeedProjects,
    seedWrites,
    corruptKeys,
    errors,
  );

  const catalog = resolveArrayCollection<CatalogItem>(
    'الكتالوج',
    STORAGE_KEYS.catalog,
    raw.catalog,
    validateCatalogObj,
    () => [...SEED_CATALOG],
    seedWrites,
    corruptKeys,
    errors,
  );

  const customScenes = resolveArrayCollection<RoomScene>(
    'المشاهد المخصصة',
    STORAGE_KEYS.customScenes,
    raw.customScenes,
    validateCustomSceneObj,
    () => [],
    seedWrites,
    corruptKeys,
    errors,
  );

  const schedules = resolveArrayCollection<ScheduleRecord>(
    'المواعيد',
    STORAGE_KEYS.schedules,
    raw.schedules,
    validateScheduleObj,
    createSeedSchedules,
    seedWrites,
    corruptKeys,
    errors,
  );

  let activeProjectId: string | null = null;
  if (!raw.activeProjectId.ok) {
    errors.push(raw.activeProjectId.error ?? 'تعذر قراءة المشروع النشط من التخزين المحلي.');
  } else if (typeof raw.activeProjectId.data === 'string' && projects.some((p) => p.id === raw.activeProjectId.data)) {
    activeProjectId = raw.activeProjectId.data;
  } else {
    activeProjectId = projects[0]?.id ?? null;
    if (raw.activeProjectId.data === undefined && STORAGE_KEYS.projects in seedWrites) {
      seedWrites[STORAGE_KEYS.activeProjectId] = activeProjectId;
    }
  }

  let studio: StudioState;
  let preserveStoredStudio = false;

  if (!raw.studio.ok) {
    errors.push(raw.studio.error ?? 'تعذر قراءة حالة الاستوديو من التخزين المحلي.');
    studio = createInitialStudioState();
    preserveStoredStudio = true;
  } else if (raw.studio.data === undefined) {
    studio = createInitialStudioState();
    seedWrites[STORAGE_KEYS.studio] = studio;
  } else {
    const validatedStudio = validateStudioState(raw.studio.data);
    if (validatedStudio) {
      studio = validatedStudio;
    } else {
      corruptKeys.push(STORAGE_KEYS.studio);
      errors.push('بيانات الاستوديو المخزنة مسبقاً تالفة أو غير صالحة. تم تشغيل حالة آمنة مؤقتة دون حذف السجل الأصلي من المتصفح.');
      studio = createInitialStudioState();
      preserveStoredStudio = true;
    }
  }

  let gallery: RollGalleryState;
  let preserveStoredGallery = false;
  if (!raw.gallery) {
    gallery = createInitialRollGalleryState(5);
  } else if (!raw.gallery.ok) {
    errors.push(raw.gallery.error ?? 'تعذر قراءة معرض الرولات من التخزين المحلي.');
    gallery = createInitialRollGalleryState(5);
    preserveStoredGallery = true;
  } else if (raw.gallery.data === undefined) {
    gallery = createInitialRollGalleryState(5);
    seedWrites[STORAGE_KEYS.gallery] = gallery;
  } else {
    const validatedGallery = validateRollGalleryState(raw.gallery.data);
    if (validatedGallery) {
      gallery = validatedGallery;
    } else {
      corruptKeys.push(STORAGE_KEYS.gallery);
      errors.push('بيانات معرض الرولات المخزنة مسبقاً تالفة أو غير صالحة. تم تشغيل حالة آمنة مؤقتة دون حذف السجل الأصلي.');
      gallery = createInitialRollGalleryState(5);
      preserveStoredGallery = true;
    }
  }

  return {
    projects,
    activeProjectId,
    catalog,
    customScenes,
    schedules,
    studio,
    gallery,
    seedWrites,
    corruptKeys,
    errors,
    preserveStoredStudio,
    preserveStoredGallery,
  };
}
