import {
  BackupEnvelope,
  CatalogItem,
  PieceStatus,
  ProjectRecord,
  RoomInput,
  RoomScene,
  ScheduleRecord,
  StudioState,
} from '../../types';
import { createInitialStudioState, SEED_CATALOG } from '../../data/seed';
import { isFiniteNonNegative, isFinitePositive, validateRoomInput } from '../../engines/cutting/cuttingEngine';
import { idbSetBatch, STORAGE_KEYS } from '../storage/indexedDb';

const MAX_BACKUP_BYTES = 45 * 1024 * 1024; // 45MB soft safety ceiling

const VALID_PIECE_STATUSES: PieceStatus[] = [
  'قيد الانتظار',
  'تم القص',
  'جاهز للتحميل',
  'تم التحميل',
  'وصل إلى الموقع',
  'تم التركيب',
  'تم التسليم',
];

export interface ParsedBackupResult {
  ok: boolean;
  envelope?: BackupEnvelope;
  migratedFrom?: 'v2_legacy' | 'v1_export' | null;
  error?: string;
}

export function buildBackupEnvelope(data: BackupEnvelope['data']): BackupEnvelope {
  return {
    app: 'FloorPulse AI',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    designer: 'عبدالله المخلافي',
    data,
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isSafeString(v: unknown, maxLen = 4000): v is string {
  return typeof v === 'string' && v.length <= maxLen;
}

function isSafeImageRef(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  if (v === '') return true;
  if (v.startsWith('/assets/')) return true;
  if (v.startsWith('data:image/')) return v.length <= 12 * 1024 * 1024;
  return false;
}

function validateRoomObj(raw: unknown): RoomInput | null {
  if (!isObject(raw)) return null;
  const id = isSafeString(raw.id, 120) && raw.id ? raw.id : null;
  const name = isSafeString(raw.name, 200) && raw.name.trim() ? raw.name.trim() : null;
  const shape = raw.shape === 'lshape' ? 'lshape' : raw.shape === 'rect' ? 'rect' : null;
  const lengthM = typeof raw.lengthM === 'number' ? raw.lengthM : typeof raw.len === 'number' ? raw.len : NaN;
  const widthM = typeof raw.widthM === 'number' ? raw.widthM : typeof raw.wid === 'number' ? raw.wid : NaN;
  const cutLengthM = typeof raw.cutLengthM === 'number' ? raw.cutLengthM : typeof raw.cutLen === 'number' ? raw.cutLen : 0;
  const cutWidthM = typeof raw.cutWidthM === 'number' ? raw.cutWidthM : typeof raw.cutWid === 'number' ? raw.cutWid : 0;

  if (!id || !name || !shape) return null;
  const check = validateRoomInput({ name, shape, lengthM, widthM, cutLengthM, cutWidthM });
  if (!check.ok) return null;

  const statusRaw = raw.status;
  const status: PieceStatus = VALID_PIECE_STATUSES.includes(statusRaw as PieceStatus)
    ? (statusRaw as PieceStatus)
    : 'قيد الانتظار';

  return {
    id,
    name,
    shape,
    lengthM,
    widthM,
    cutLengthM,
    cutWidthM,
    catalogItemId: isSafeString(raw.catalogItemId, 120) ? raw.catalogItemId : null,
    materialName: isSafeString(raw.materialName, 200) ? raw.materialName : undefined,
    status,
  };
}

function validateCatalogObj(raw: unknown): CatalogItem | null {
  if (!isObject(raw)) return null;
  const id = isSafeString(raw.id, 120) && raw.id ? raw.id : null;
  const name = isSafeString(raw.name, 200) && raw.name.trim() ? raw.name.trim() : null;
  const pricePerM2 =
    typeof raw.pricePerM2 === 'number' ? raw.pricePerM2 : typeof raw.price === 'number' ? raw.price : NaN;
  const rollWidthM =
    typeof raw.rollWidthM === 'number' ? raw.rollWidthM : typeof raw.rollWidth === 'number' ? raw.rollWidth : NaN;
  const rollLengthM = typeof raw.rollLengthM === 'number' ? raw.rollLengthM : 25;

  if (!id || !name || !isFiniteNonNegative(pricePerM2) || !isFinitePositive(rollWidthM) || !isFinitePositive(rollLengthM)) {
    return null;
  }

  const imageUrl = isSafeImageRef(raw.imageUrl)
    ? raw.imageUrl
    : isSafeImageRef(raw.image)
      ? raw.image
      : '';
  const textureUrl = isSafeImageRef(raw.textureUrl) ? raw.textureUrl : imageUrl;

  const catStr = String(raw.category ?? 'سجاد');
  const category: CatalogItem['category'] = catStr.includes('باركيه')
    ? 'باركيه'
    : catStr.includes('فينيل')
      ? 'فينيل'
      : catStr.includes('عشب')
        ? 'عشب صناعي'
        : catStr.includes('موكيت')
          ? 'موكيت'
          : 'سجاد';

  return {
    id,
    sku: isSafeString(raw.sku, 80) ? raw.sku : '',
    name,
    collection: isSafeString(raw.collection, 120) ? raw.collection : 'عام',
    color: isSafeString(raw.color, 120) ? raw.color : '-',
    category,
    pricePerM2,
    rollWidthM,
    rollLengthM,
    patternRepeatM: isFiniteNonNegative(raw.patternRepeatM) ? raw.patternRepeatM : 0,
    pileDirection:
      raw.pileDirection === 'bidirectional' || raw.pileDirection === 'free' ? raw.pileDirection : 'directional',
    specs: isSafeString(raw.specs, 600) ? raw.specs : '',
    imageUrl,
    textureUrl,
    createdAt: isSafeString(raw.createdAt, 60) ? raw.createdAt : new Date().toISOString(),
  };
}

function validateScheduleObj(raw: unknown): ScheduleRecord | null {
  if (!isObject(raw)) return null;
  const id = isSafeString(raw.id, 120) && raw.id ? raw.id : null;
  const clientName =
    isSafeString(raw.clientName, 200) && raw.clientName.trim()
      ? raw.clientName.trim()
      : isSafeString(raw.client, 200) && raw.client.trim()
        ? raw.client.trim()
        : null;
  const installDate =
    isSafeString(raw.installDate, 40) && raw.installDate
      ? raw.installDate
      : isSafeString(raw.date, 40) && raw.date
        ? raw.date
        : null;

  if (!id || !clientName || !installDate) return null;

  const wRaw = Number(raw.warrantyYears ?? raw.warranty ?? 5);
  const warrantyYears = Number.isFinite(wRaw) && wRaw >= 0 && wRaw <= 50 ? wRaw : 5;

  return {
    id,
    projectId: isSafeString(raw.projectId, 120) ? raw.projectId : null,
    projectName: isSafeString(raw.projectName, 200) ? raw.projectName : 'مشروع مستورد',
    clientName,
    clientPhone: isSafeString(raw.clientPhone ?? raw.phone, 40) ? String(raw.clientPhone ?? raw.phone) : '',
    address: isSafeString(raw.address, 400) ? raw.address : '',
    installDate,
    installTime: isSafeString(raw.installTime, 20) ? raw.installTime : '10:00',
    teamName: isSafeString(raw.teamName ?? raw.team, 120) ? String(raw.teamName ?? raw.team) : 'Team A',
    warrantyYears,
    warrantyTerms: isSafeString(raw.warrantyTerms, 1000) ? raw.warrantyTerms : 'ضمان قياسي على عيوب التصنيع والتركيب.',
    status:
      raw.status === 'في الموقع' || raw.status === 'مكتمل' || raw.status === 'مؤجل' ? raw.status : 'مجدول',
    createdAt: isSafeString(raw.createdAt, 60) ? raw.createdAt : new Date().toISOString(),
  };
}

function validateProjectObj(raw: unknown): ProjectRecord | null {
  if (!isObject(raw)) return null;
  const id = isSafeString(raw.id, 120) && raw.id ? raw.id : null;
  const name = isSafeString(raw.name, 200) && raw.name.trim() ? raw.name.trim() : null;
  if (!id || !name || !isObject(raw.config) || !Array.isArray(raw.rooms)) return null;

  const cfg = raw.config;
  const rollWidthM = Number(cfg.rollWidthM);
  const rollLengthM = Number(cfg.rollLengthM);
  const materialPricePerM2 = Number(cfg.materialPricePerM2);
  const underlayPricePerM2 = Number(cfg.underlayPricePerM2);
  const installPricePerM2 = Number(cfg.installPricePerM2);
  const transportCost = Number(cfg.transportCost);
  const discountAmount = Number(cfg.discountAmount);
  const vatRatePct = Number(cfg.vatRatePct);

  if (
    !isFinitePositive(rollWidthM) ||
    !isFinitePositive(rollLengthM) ||
    !isFiniteNonNegative(materialPricePerM2) ||
    !isFiniteNonNegative(underlayPricePerM2) ||
    !isFiniteNonNegative(installPricePerM2) ||
    !isFiniteNonNegative(transportCost) ||
    !isFiniteNonNegative(discountAmount) ||
    !isFiniteNonNegative(vatRatePct) ||
    vatRatePct > 100
  ) {
    return null;
  }

  const rooms: RoomInput[] = [];
  for (const r of raw.rooms) {
    const valid = validateRoomObj(r);
    if (!valid) return null;
    rooms.push(valid);
  }

  const pieceStatuses: Record<string, PieceStatus> = {};
  if (isObject(raw.pieceStatuses)) {
    for (const [k, v] of Object.entries(raw.pieceStatuses)) {
      if (isSafeString(k, 200) && VALID_PIECE_STATUSES.includes(v as PieceStatus)) {
        pieceStatuses[k] = v as PieceStatus;
      }
    }
  }

  return {
    id,
    name,
    clientName: isSafeString(raw.clientName, 200) ? raw.clientName : '',
    clientPhone: isSafeString(raw.clientPhone, 40) ? raw.clientPhone : '',
    status:
      raw.status === 'مُرسل للعميل' ||
      raw.status === 'معتمد' ||
      raw.status === 'قيد التنفيذ' ||
      raw.status === 'مكتمل'
        ? raw.status
        : 'مسودة',
    notes: isSafeString(raw.notes, 2000) ? raw.notes : '',
    config: {
      rollWidthM,
      rollLengthM,
      allowAutoRotate: Boolean(cfg.allowAutoRotate),
      patternRepeatM: isFiniteNonNegative(cfg.patternRepeatM) ? cfg.patternRepeatM : 0,
      cuttingAllowanceM: isFiniteNonNegative(cfg.cuttingAllowanceM) ? cfg.cuttingAllowanceM : 0,
      materialPricePerM2,
      underlayPricePerM2,
      installPricePerM2,
      transportCost,
      discountAmount,
      vatRatePct,
    },
    rooms,
    pieceStatuses,
    previewImageUrl: isSafeImageRef(raw.previewImageUrl) ? raw.previewImageUrl : null,
    linkedStudioSceneId: isSafeString(raw.linkedStudioSceneId, 120) ? raw.linkedStudioSceneId : undefined,
    createdAt: isSafeString(raw.createdAt, 60) ? raw.createdAt : new Date().toISOString(),
    updatedAt: isSafeString(raw.updatedAt, 60) ? raw.updatedAt : new Date().toISOString(),
  };
}

function validateCustomSceneObj(raw: unknown): RoomScene | null {
  if (!isObject(raw)) return null;
  if (!isSafeString(raw.id, 120) || !raw.id) return null;
  if (!isSafeString(raw.name, 200) || !raw.name.trim()) return null;
  if (!isSafeImageRef(raw.imageUrl) || !raw.imageUrl) return null;
  if (!Array.isArray(raw.floorPoly) || raw.floorPoly.length < 3) return null;
  if (!Array.isArray(raw.perspectiveQuad) || raw.perspectiveQuad.length !== 4) return null;

  const isPt = (p: unknown) =>
    isObject(p) && typeof p.x === 'number' && Number.isFinite(p.x) && typeof p.y === 'number' && Number.isFinite(p.y);

  if (!raw.floorPoly.every(isPt) || !raw.perspectiveQuad.every(isPt)) return null;

  return {
    id: raw.id,
    name: raw.name.trim(),
    category: isSafeString(raw.category, 80) ? raw.category : 'مشاهد مخصصة',
    imageUrl: raw.imageUrl,
    thumbUrl: isSafeImageRef(raw.thumbUrl) && raw.thumbUrl ? raw.thumbUrl : raw.imageUrl,
    maskUrl: isSafeImageRef(raw.maskUrl) && raw.maskUrl ? raw.maskUrl : undefined,
    isCustom: true,
    defaultLengthM: isFinitePositive(raw.defaultLengthM) ? raw.defaultLengthM : 6,
    defaultWidthM: isFinitePositive(raw.defaultWidthM) ? raw.defaultWidthM : 4,
    floorPoly: raw.floorPoly.map((p) => ({ x: p.x, y: p.y })),
    perspectiveQuad: raw.perspectiveQuad.map((p) => ({ x: p.x, y: p.y })) as RoomScene['perspectiveQuad'],
    createdAt: isSafeString(raw.createdAt, 60) ? raw.createdAt : new Date().toISOString(),
  };
}

/**
 * Strictly validates JSON backups (v2 full envelope, legacy V2 HTML export, or V1 export).
 * Never mutates app state on invalid input.
 */
export function parseAndValidateBackup(jsonText: string): ParsedBackupResult {
  if (jsonText.length > MAX_BACKUP_BYTES) {
    return { ok: false, error: 'حجم ملف النسخة الاحتياطية يتجاوز الحد المسموح به (45 MB).' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'ملف JSON غير صالح أو تالف ولا يمكن قراءته. لم يتم تعديل بياناتك الحالية.' };
  }

  if (!isObject(parsed)) {
    return { ok: false, error: 'بنية النسخة الاحتياطية غير صالحة (المتوقع كائن JSON).' };
  }

  // Case 1: New FloorPulse AI schemaVersion === 2
  if (parsed.schemaVersion === 2 && isObject(parsed.data)) {
    const d = parsed.data;
    if (!Array.isArray(d.projects) || !Array.isArray(d.catalog) || !Array.isArray(d.schedules)) {
      return { ok: false, error: 'ملف النسخة الاحتياطية يفتقر إلى الجداول الأساسية المطلوبة (projects / catalog / schedules).' };
    }

    const projects: ProjectRecord[] = [];
    for (const p of d.projects) {
      const valid = validateProjectObj(p);
      if (!valid) {
        return { ok: false, error: 'يحتوي ملف النسخة على بيانات مشروع غير صالحة أو أرقام مالية/هندسية مرفوضة. أُلغيت الاستعادة.' };
      }
      projects.push(valid);
    }

    const catalog: CatalogItem[] = [];
    for (const c of d.catalog) {
      const valid = validateCatalogObj(c);
      if (!valid) {
        return { ok: false, error: 'يحتوي ملف النسخة على صنف خامة غير صالح. أُلغيت الاستعادة لحماية البيانات.' };
      }
      catalog.push(valid);
    }

    const schedules: ScheduleRecord[] = [];
    for (const s of d.schedules) {
      const valid = validateScheduleObj(s);
      if (!valid) {
        return { ok: false, error: 'يحتوي ملف النسخة على سجل موعد تركيب غير صالح. أُلغيت الاستعادة.' };
      }
      schedules.push(valid);
    }

    const customScenes: RoomScene[] = [];
    if (Array.isArray(d.customScenes)) {
      for (const sc of d.customScenes) {
        const valid = validateCustomSceneObj(sc);
        if (!valid) {
          return { ok: false, error: 'يحتوي ملف النسخة على مشهد مخصص تالف أو غير صالح.' };
        }
        customScenes.push(valid);
      }
    }

    const studio = isObject(d.studio) ? (d.studio as unknown as StudioState) : createInitialStudioState();
    const activeProjectId =
      isSafeString(d.activeProjectId, 120) && projects.some((p) => p.id === d.activeProjectId)
        ? d.activeProjectId
        : projects[0]?.id ?? null;

    return {
      ok: true,
      migratedFrom: null,
      envelope: {
        app: 'FloorPulse AI',
        schemaVersion: 2,
        exportedAt: isSafeString(parsed.exportedAt, 60) ? parsed.exportedAt : new Date().toISOString(),
        designer: 'عبدالله المخلافي',
        data: {
          projects,
          activeProjectId,
          catalog,
          customScenes,
          schedules,
          studio,
        },
      },
    };
  }

  // Case 2: Legacy FloorPulse-AI-V2 HTML export: { rooms, catalog, schedules }
  if (Array.isArray(parsed.rooms) && Array.isArray(parsed.catalog) && Array.isArray(parsed.schedules)) {
    const rooms: RoomInput[] = [];
    for (const r of parsed.rooms) {
      const valid = validateRoomObj(r);
      if (!valid) {
        return { ok: false, error: 'ملف V2 المرفق يحتوي على غرفة بأبعاد غير صالحة. أُلغي الترحيل.' };
      }
      rooms.push(valid);
    }

    const catalog: CatalogItem[] = [];
    for (const c of parsed.catalog) {
      const valid = validateCatalogObj(c);
      if (valid) catalog.push(valid);
    }

    const schedules: ScheduleRecord[] = [];
    for (const s of parsed.schedules) {
      const valid = validateScheduleObj(s);
      if (valid) schedules.push(valid);
    }

    const importedProject: ProjectRecord = {
      id: `migrated-v2-${Date.now()}`,
      name: 'مشروع مستورد من V2',
      clientName: 'ترحيل محلي',
      clientPhone: '',
      status: 'مسودة',
      notes: 'تم الترحيل من نسخة FloorPulse AI V2 (مع الاحتفاظ بالإعدادات الافتراضية للتسعير).',
      config: {
        rollWidthM: 4,
        rollLengthM: 25,
        allowAutoRotate: false,
        patternRepeatM: 0,
        cuttingAllowanceM: 0,
        materialPricePerM2: 85,
        underlayPricePerM2: 15,
        installPricePerM2: 12,
        transportCost: 250,
        discountAmount: 0,
        vatRatePct: 15,
      },
      rooms,
      pieceStatuses: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    return {
      ok: true,
      migratedFrom: 'v2_legacy',
      envelope: buildBackupEnvelope({
        projects: [importedProject],
        activeProjectId: importedProject.id,
        catalog: catalog.length > 0 ? catalog : [...SEED_CATALOG],
        customScenes: [],
        schedules,
        studio: createInitialStudioState(),
      }),
    };
  }

  return {
    ok: false,
    error: 'صيغة الملف غير مدعومة أو ناقصة الحقول المطلوبة. تأكد من رفع نسخة احتياطية خاصة بـ FloorPulse AI.',
  };
}

/**
 * Atomically persists a validated backup into IndexedDB inside a single transaction.
 * Existing data remains completely untouched if validation or commit fails.
 */
export async function commitBackupAtomically(envelope: BackupEnvelope): Promise<{ ok: boolean; error?: string }> {
  const res = await idbSetBatch({
    [STORAGE_KEYS.projects]: envelope.data.projects,
    [STORAGE_KEYS.activeProjectId]: envelope.data.activeProjectId,
    [STORAGE_KEYS.catalog]: envelope.data.catalog,
    [STORAGE_KEYS.customScenes]: envelope.data.customScenes,
    [STORAGE_KEYS.schedules]: envelope.data.schedules,
    [STORAGE_KEYS.studio]: envelope.data.studio,
  });
  return res;
}
