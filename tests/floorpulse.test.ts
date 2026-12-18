import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import jsQR from 'jsqr';

import {
  calcRoomCutPlan,
  calculateProjectCutting,
  roomNetArea,
  validateRollConfig,
  validateRoomInput,
} from '../src/engines/cutting/cuttingEngine';
import { calculatePricing, validatePricingInput } from '../src/engines/pricing/pricingEngine';
import {
  applyHomography,
  computeHomography,
  isValidQuad,
  sceneToScreen,
  screenToScene,
  ViewportTransform,
} from '../src/engines/visualization/homography';
import {
  buildBackupEnvelope,
  MAX_BACKUP_BYTES,
  parseAndValidateBackup,
  serializeAndValidateBackup,
  validateStudioState,
} from '../src/services/backup/backupService';
import {
  estimateUtf8Bytes,
  getMaxDataUrlLength,
  isAllowedImageSource,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_IMAGE_RAW_BYTES,
} from '../src/services/images/imagePolicy';
import { resolveHydrationState } from '../src/services/storage/hydration';
import { createInitialStudioState, SEED_CATALOG, SEED_FURNITURE, SEED_SCENES } from '../src/data/seed';
import { buildPieceQrText } from '../src/utils/qr';
import { ProjectRecord, RoomInput } from '../src/types';

test('Rect room 6 x 4 m equals 24.00 m2 net area', () => {
  assert.equal(roomNetArea({ shape: 'rect', lengthM: 6, widthM: 4, cutLengthM: 0, cutWidthM: 0 }), 24);
});

test('Rect room 4 x 6 m on 4 m roll fixed direction orders 32.00 m2 with 8.00 m2 (25%) waste', () => {
  const plan = calcRoomCutPlan(
    'p1',
    { id: 'r1', name: 'Test', shape: 'rect', lengthM: 4, widthM: 6, cutLengthM: 0, cutWidthM: 0, status: 'قيد الانتظار' },
    { rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0 },
  );
  assert.equal(plan.netAreaM2, 24);
  assert.equal(plan.orderedAreaM2, 32);
  assert.equal(plan.wasteAreaM2, 8);
  assert.equal(plan.wastePct, 25);
  assert.equal(plan.orientation, 'normal');
});

test('Rect room 4 x 6 m on 4 m roll with auto-rotate orders 24.00 m2 with 0 waste', () => {
  const plan = calcRoomCutPlan(
    'p1',
    { id: 'r1', name: 'Test', shape: 'rect', lengthM: 4, widthM: 6, cutLengthM: 0, cutWidthM: 0, status: 'قيد الانتظار' },
    { rollWidthM: 4, rollLengthM: 25, allowAutoRotate: true, patternRepeatM: 0, cuttingAllowanceM: 0 },
  );
  assert.equal(plan.orderedAreaM2, 24);
  assert.equal(plan.wasteAreaM2, 0);
  assert.equal(plan.wastePct, 0);
  assert.equal(plan.orientation, 'rotated');
});

test('L-shape room 7 x 5 m minus 3.5 x 2.2 m equals 27.30 m2 net area', () => {
  const room: RoomInput = {
    id: 'rl',
    name: 'L Hall',
    shape: 'lshape',
    lengthM: 7,
    widthM: 5,
    cutLengthM: 3.5,
    cutWidthM: 2.2,
    status: 'قيد الانتظار',
  };
  assert.equal(roomNetArea(room), 27.3);
  const plan = calcRoomCutPlan(
    'p1',
    room,
    { rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0 },
  );
  assert.equal(plan.netAreaM2, 27.3);
  assert.equal(plan.strips.length, 2);
  assert.ok(plan.strips.some((s) => s.isLShapeCutout));
});

test('V1/V2 quote scenario totals exactly 3378.70 SAR', () => {
  const pricing = calculatePricing({
    orderedAreaM2: 24,
    netAreaM2: 24,
    materialPricePerM2: 85,
    underlayPricePerM2: 15,
    installPricePerM2: 12,
    transportCost: 250,
    discountAmount: 0,
    vatRatePct: 15,
    hasRooms: true,
  });
  assert.equal(pricing.materialCost, 2040);
  assert.equal(pricing.underlayCost, 360);
  assert.equal(pricing.installCost, 288);
  assert.equal(pricing.subtotalBeforeTax, 2938);
  assert.equal(pricing.vatAmount, 440.7);
  assert.equal(pricing.grandTotal, 3378.7);
});

test('Empty project with transport cost does not quote transport standalone', () => {
  const pricing = calculatePricing({
    orderedAreaM2: 0,
    netAreaM2: 0,
    materialPricePerM2: 85,
    underlayPricePerM2: 15,
    installPricePerM2: 12,
    transportCost: 250,
    discountAmount: 0,
    vatRatePct: 15,
    hasRooms: false,
  });
  assert.equal(pricing.grandTotal, 0);
  assert.equal(pricing.transportCost, 0);
  assert.ok(pricing.warnings.length > 0);
});

test('Validation explicitly rejects negative, NaN, Infinity, and invalid L cutouts', () => {
  assert.equal(validateRoomInput({ name: 'Bad', shape: 'rect', lengthM: -3, widthM: 4, cutLengthM: 0, cutWidthM: 0 }).ok, false);
  assert.equal(validateRoomInput({ name: 'Inf', shape: 'rect', lengthM: Infinity, widthM: 4, cutLengthM: 0, cutWidthM: 0 }).ok, false);
  assert.equal(validateRoomInput({ name: 'LBad', shape: 'lshape', lengthM: 5, widthM: 4, cutLengthM: 5, cutWidthM: 2 }).ok, false);
  assert.equal(validateRollConfig({ rollWidthM: 0, rollLengthM: 25, patternRepeatM: 0, cuttingAllowanceM: 0 }).ok, false);
  assert.equal(
    validatePricingInput({
      materialPricePerM2: -10,
      underlayPricePerM2: 15,
      installPricePerM2: 12,
      transportCost: 250,
      discountAmount: 0,
      vatRatePct: 15,
    }).ok,
    false,
  );
  assert.equal(
    validatePricingInput({
      materialPricePerM2: 85,
      underlayPricePerM2: 15,
      installPricePerM2: 12,
      transportCost: 250,
      discountAmount: 0,
      vatRatePct: 120,
    }).ok,
    false,
  );
});

test('12 rooms produce 12+ visible pieces with unique pieceIds and roll overflow warnings', () => {
  const rooms: RoomInput[] = Array.from({ length: 12 }, (_, i) => ({
    id: `r${i + 1}`,
    name: `Room ${i + 1}`,
    shape: i % 3 === 0 ? 'lshape' : 'rect',
    lengthM: 5 + (i % 4),
    widthM: 4 + (i % 3),
    cutLengthM: i % 3 === 0 ? 1.5 : 0,
    cutWidthM: i % 3 === 0 ? 1.2 : 0,
    status: 'قيد الانتظار',
  }));
  const summary = calculateProjectCutting('p12', rooms, {
    rollWidthM: 4,
    rollLengthM: 20,
    allowAutoRotate: false,
    patternRepeatM: 0,
    cuttingAllowanceM: 0,
  });
  assert.equal(summary.rooms.length, 12);
  assert.ok(summary.allPieces.length >= 12);
  const ids = new Set(summary.allPieces.map((p) => p.pieceId));
  assert.equal(ids.size, summary.allPieces.length);

  // Oversized strip warning
  const over = calcRoomCutPlan(
    'p-over',
    { id: 'big', name: 'Big Hall', shape: 'rect', lengthM: 30, widthM: 4, cutLengthM: 0, cutWidthM: 0, status: 'قيد الانتظار' },
    { rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0 },
  );
  assert.ok(over.warnings.length > 0);
});

test('Homography solver and screenToScene/sceneToScreen round-trip accurately at 100% and 200% zoom', () => {
  const src: [
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
  ] = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ];
  const dst: [
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
  ] = [
    { x: 300, y: 400 },
    { x: 960, y: 400 },
    { x: 1260, y: 720 },
    { x: 20, y: 720 },
  ];
  assert.equal(isValidQuad(dst), true);
  const H = computeHomography(src, dst);
  assert.ok(H !== null);
  for (let i = 0; i < 4; i++) {
    const mapped = applyHomography(H!, src[i]);
    assert.ok(Math.abs(mapped.x - dst[i].x) < 1e-4);
    assert.ok(Math.abs(mapped.y - dst[i].y) < 1e-4);
  }

  for (const zoom of [1, 2]) {
    const vt: ViewportTransform = {
      canvasCssW: 960,
      canvasCssH: 540,
      sceneW: 1280,
      sceneH: 720,
      zoom,
      panX: zoom === 2 ? -140 : 0,
      panY: zoom === 2 ? 65 : 0,
    };
    const sceneOrig = { x: 640, y: 520 };
    const screen = sceneToScreen(sceneOrig.x, sceneOrig.y, vt);
    const back = screenToScene(screen.x, screen.y, vt);
    assert.ok(Math.abs(back.x - sceneOrig.x) < 1e-6);
    assert.ok(Math.abs(back.y - sceneOrig.y) < 1e-6);
  }
});

test('Backup validation accepts valid v2 envelope, migrates V2 HTML export, and rejects corrupt/negative backups', () => {
  const validEnv = buildBackupEnvelope({
    projects: [],
    activeProjectId: null,
    catalog: [...SEED_CATALOG],
    customScenes: [],
    schedules: [],
    studio: createInitialStudioState(),
  });
  const okRes = parseAndValidateBackup(JSON.stringify(validEnv));
  assert.equal(okRes.ok, true);
  assert.equal(okRes.envelope?.schemaVersion, 2);

  // Legacy V2 HTML JSON migration
  const legacyV2 = JSON.stringify({
    rooms: [{ id: 'r1', name: 'Old Room', len: 6, wid: 4, shape: 'rect', cutLen: 0, cutWid: 0, status: 'تم القص' }],
    catalog: [],
    schedules: [],
  });
  const migRes = parseAndValidateBackup(legacyV2);
  assert.equal(migRes.ok, true);
  assert.equal(migRes.migratedFrom, 'v2_legacy');
  assert.equal(migRes.envelope?.data.projects[0].rooms[0].lengthM, 6);

  // Corrupt JSON
  assert.equal(parseAndValidateBackup('{broken json').ok, false);

  // Negative room dimension inside v2 envelope must be rejected
  const badEnv = buildBackupEnvelope({
    projects: [
      {
        id: 'p-bad',
        name: 'Bad',
        clientName: '',
        clientPhone: '',
        status: 'مسودة',
        notes: '',
        config: {
          rollWidthM: 4,
          rollLengthM: 25,
          allowAutoRotate: false,
          patternRepeatM: 0,
          cuttingAllowanceM: 0,
          materialPricePerM2: -50,
          underlayPricePerM2: 15,
          installPricePerM2: 12,
          transportCost: 250,
          discountAmount: 0,
          vatRatePct: 15,
        },
        rooms: [],
        pieceStatuses: {},
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    activeProjectId: 'p-bad',
    catalog: [],
    customScenes: [],
    schedules: [],
    studio: createInitialStudioState(),
  });
  assert.equal(parseAndValidateBackup(JSON.stringify(badEnv)).ok, false);
});

test('Generated QR code matrix decodes cleanly back to the exact cutting piece payload via jsQR', () => {
  const payload = buildPieceQrText({
    app: 'FloorPulse AI',
    pieceId: 'proj-yasmin:r-majlis-1:S1',
    projectId: 'proj-yasmin',
    projectName: 'Majlis Villa',
    roomName: 'Main Majlis',
    strip: '1/1',
    roll: 1,
    cut: '6.00x4.00m',
    status: 'Cut',
  });

  const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const scale = 4;
  const margin = 4;
  const dim = (size + margin * 2) * scale;
  const rgba = new Uint8ClampedArray(dim * dim * 4).fill(255);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (qr.modules.get(r, c)) {
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const px = (c + margin) * scale + dx;
            const py = (r + margin) * scale + dy;
            const idx = (py * dim + px) * 4;
            rgba[idx] = 0;
            rgba[idx + 1] = 0;
            rgba[idx + 2] = 0;
            rgba[idx + 3] = 255;
          }
        }
      }
    }
  }

  const decoded = jsQR(rgba, dim, dim);
  assert.ok(decoded !== null, 'QR code failed to decode');
  assert.equal(decoded.data, payload);
});

// ==================== FP08-R1 Regression Tests ====================

test('F01: Rejects backup with studio: {} or corrupt studio fields and validates complete StudioState', () => {
  const validStudio = createInitialStudioState();
  assert.ok(validateStudioState(validStudio) !== null);
  assert.equal(validateStudioState({}), null);
  assert.equal(validateStudioState(null), null);
  assert.equal(validateStudioState({ ...validStudio, floorPoly: [{ x: 0, y: 0 }] }), null);
  assert.equal(validateStudioState({ ...validStudio, perspectiveQuad: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }), null);
  assert.equal(validateStudioState({ ...validStudio, splitRatio: 1.5 }), null);
  assert.equal(validateStudioState({ ...validStudio, layerA: { ...validStudio.layerA, tileSizeM: 0 } }), null);
  assert.equal(
    validateStudioState({
      ...validStudio,
      props: [
        {
          id: 'p1',
          assetId: 'a1',
          name: 'Bad Prop',
          imageUrl: '/assets/furniture/sofa-beige.png',
          x: NaN,
          y: 100,
          width: 100,
          height: 100,
          scale: 1,
          rotation: 0,
          flipX: false,
          zIndex: 1,
          opacity: 1,
          shadow: 0.5,
          locked: false,
        },
      ],
    }),
    null,
  );

  // Backup containing studio: {} must be rejected completely
  const envWithEmptyStudio = {
    app: 'FloorPulse AI',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    designer: 'عبدالله المخلافي',
    data: {
      projects: [],
      activeProjectId: null,
      catalog: [],
      customScenes: [],
      schedules: [],
      studio: {},
    },
  };
  const res = parseAndValidateBackup(JSON.stringify(envWithEmptyStudio));
  assert.equal(res.ok, false);
  assert.equal(res.envelope, undefined);
});

test('F01: Hydration safely recovers from corrupt stored studio data without overwriting it', () => {
  const resolved = resolveHydrationState({
    projects: { ok: true, data: [] },
    activeProjectId: { ok: true, data: null },
    catalog: { ok: true, data: [] },
    customScenes: { ok: true, data: [] },
    schedules: { ok: true, data: [] },
    studio: { ok: true, data: {} },
  });

  assert.equal(resolved.preserveStoredStudio, true);
  assert.ok(resolved.corruptKeys.includes('studio_v2'));
  assert.ok(resolved.errors.length > 0);
  assert.equal('studio_v2' in resolved.seedWrites, false);
  assert.ok(validateStudioState(resolved.studio) !== null);
});

test('F02: First launch seeds missing keys, while intentionally empty saved arrays stay empty', () => {
  // First launch (all undefined)
  const firstRun = resolveHydrationState({
    projects: { ok: true, data: undefined },
    activeProjectId: { ok: true, data: undefined },
    catalog: { ok: true, data: undefined },
    customScenes: { ok: true, data: undefined },
    schedules: { ok: true, data: undefined },
    studio: { ok: true, data: undefined },
  });
  assert.ok(firstRun.projects.length > 0);
  assert.ok(firstRun.catalog.length > 0);
  assert.ok(firstRun.schedules.length > 0);
  assert.ok('projects_v2' in firstRun.seedWrites);
  assert.ok('catalog_v2' in firstRun.seedWrites);
  assert.ok('schedules_v2' in firstRun.seedWrites);
  assert.ok('studio_v2' in firstRun.seedWrites);

  // After user deletes all projects, catalog items, and schedules and reloads
  const afterDelete = resolveHydrationState({
    projects: { ok: true, data: [] },
    activeProjectId: { ok: true, data: null },
    catalog: { ok: true, data: [] },
    customScenes: { ok: true, data: [] },
    schedules: { ok: true, data: [] },
    studio: { ok: true, data: createInitialStudioState() },
  });
  assert.equal(afterDelete.projects.length, 0);
  assert.equal(afterDelete.activeProjectId, null);
  assert.equal(afterDelete.catalog.length, 0);
  assert.equal(afterDelete.schedules.length, 0);
  assert.equal(Object.keys(afterDelete.seedWrites).length, 0);
  assert.equal(afterDelete.errors.length, 0);

  // Failed read must NOT seed/overwrite IndexedDB
  const failedRead = resolveHydrationState({
    projects: { ok: false, error: 'IDB error' },
    activeProjectId: { ok: false, error: 'IDB error' },
    catalog: { ok: false, error: 'IDB error' },
    customScenes: { ok: false, error: 'IDB error' },
    schedules: { ok: false, error: 'IDB error' },
    studio: { ok: false, error: 'IDB error' },
  });
  assert.equal(Object.keys(failedRead.seedWrites).length, 0);
  assert.equal(failedRead.preserveStoredStudio, true);
  assert.ok(failedRead.errors.length > 0);
});

test('F04: Backup preserves pileDirectionOverride and produces identical cutting/pricing results after restore', () => {
  const proj: ProjectRecord = {
    id: 'proj-pile',
    name: 'اختبار اتجاه الوبرة',
    clientName: 'عميل اختبار',
    clientPhone: '966500000000',
    status: 'مسودة',
    notes: '',
    config: {
      rollWidthM: 4,
      rollLengthM: 25,
      allowAutoRotate: true,
      patternRepeatM: 0,
      cuttingAllowanceM: 0,
      materialPricePerM2: 100,
      underlayPricePerM2: 10,
      installPricePerM2: 15,
      transportCost: 200,
      discountAmount: 0,
      vatRatePct: 15,
    },
    rooms: [
      {
        id: 'r-dir',
        name: 'غرفة اتجاه ثابت',
        shape: 'rect',
        lengthM: 4,
        widthM: 6,
        cutLengthM: 0,
        cutWidthM: 0,
        pileDirectionOverride: 'directional',
        layingMode: 'wall_to_wall',
        sourceSceneId: 'scene-majlis',
        status: 'قيد الانتظار',
      },
      {
        id: 'r-free',
        name: 'غرفة دوران حر',
        shape: 'rect',
        lengthM: 4,
        widthM: 6,
        cutLengthM: 0,
        cutWidthM: 0,
        pileDirectionOverride: 'free',
        layingMode: 'center_rug',
        status: 'قيد الانتظار',
      },
    ],
    pieceStatuses: {},
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-18T10:00:00.000Z',
  };

  const beforeCut = calculateProjectCutting(proj.id, proj.rooms, proj.config, proj.pieceStatuses);
  const beforePrice = calculatePricing({
    orderedAreaM2: beforeCut.totalOrderedAreaM2,
    netAreaM2: beforeCut.totalNetAreaM2,
    materialPricePerM2: proj.config.materialPricePerM2,
    underlayPricePerM2: proj.config.underlayPricePerM2,
    installPricePerM2: proj.config.installPricePerM2,
    transportCost: proj.config.transportCost,
    discountAmount: proj.config.discountAmount,
    vatRatePct: proj.config.vatRatePct,
    hasRooms: proj.rooms.length > 0,
  });

  const env = buildBackupEnvelope({
    projects: [proj],
    activeProjectId: proj.id,
    catalog: [],
    customScenes: [],
    schedules: [],
    studio: createInitialStudioState(),
  });
  const exported = serializeAndValidateBackup(env);
  assert.equal(exported.ok, true);
  const restored = parseAndValidateBackup(exported.json!);
  assert.equal(restored.ok, true);

  const restoredProj = restored.envelope!.data.projects[0];
  assert.equal(restoredProj.rooms[0].pileDirectionOverride, 'directional');
  assert.equal(restoredProj.rooms[0].layingMode, 'wall_to_wall');
  assert.equal(restoredProj.rooms[0].sourceSceneId, 'scene-majlis');
  assert.equal(restoredProj.rooms[1].pileDirectionOverride, 'free');
  assert.equal(restoredProj.rooms[1].layingMode, 'center_rug');

  const afterCut = calculateProjectCutting(restoredProj.id, restoredProj.rooms, restoredProj.config, restoredProj.pieceStatuses);
  const afterPrice = calculatePricing({
    orderedAreaM2: afterCut.totalOrderedAreaM2,
    netAreaM2: afterCut.totalNetAreaM2,
    materialPricePerM2: restoredProj.config.materialPricePerM2,
    underlayPricePerM2: restoredProj.config.underlayPricePerM2,
    installPricePerM2: restoredProj.config.installPricePerM2,
    transportCost: restoredProj.config.transportCost,
    discountAmount: restoredProj.config.discountAmount,
    vatRatePct: restoredProj.config.vatRatePct,
    hasRooms: restoredProj.rooms.length > 0,
  });

  assert.equal(beforeCut.rooms[0].orderedAreaM2, 32);
  assert.equal(beforeCut.rooms[1].orderedAreaM2, 24);
  assert.deepEqual(afterCut, beforeCut);
  assert.deepEqual(afterPrice, beforePrice);

  // Invalid pileDirectionOverride must be rejected
  const badProj = {
    ...proj,
    rooms: [{ ...proj.rooms[0], pileDirectionOverride: 'diagonal' }],
  };
  const badEnv = buildBackupEnvelope({
    projects: [badProj as unknown as ProjectRecord],
    activeProjectId: proj.id,
    catalog: [],
    customScenes: [],
    schedules: [],
    studio: createInitialStudioState(),
  });
  assert.equal(parseAndValidateBackup(JSON.stringify(badEnv)).ok, false);
});

test('F10: Unified upload/Base64/backup limits guarantee export cannot exceed restore limits', () => {
  // Base64 length ceiling MUST accommodate a full MAX_IMAGE_RAW_BYTES binary payload + header
  const base64ForMaxRaw = Math.ceil(MAX_IMAGE_RAW_BYTES / 3) * 4 + 'data:image/png;base64,'.length;
  assert.ok(MAX_IMAGE_DATA_URL_LENGTH >= base64ForMaxRaw);
  assert.equal(getMaxDataUrlLength(MAX_IMAGE_RAW_BYTES), MAX_IMAGE_DATA_URL_LENGTH);

  // Exact UTF-8 byte counter matches TextEncoder on Arabic + ASCII + emoji
  const sample = 'FloorPulse AI — مجلس فيلا الياسمين 🏠';
  assert.equal(estimateUtf8Bytes(sample), new TextEncoder().encode(sample).byteLength);

  // Export refuses oversized backups that exceed MAX_BACKUP_BYTES
  const hugeText = 'x'.repeat(MAX_BACKUP_BYTES + 1024);
  const env = buildBackupEnvelope({
    projects: [],
    activeProjectId: null,
    catalog: [],
    customScenes: [],
    schedules: [],
    studio: {
      ...createInitialStudioState(),
      customSceneName: hugeText,
    },
  });
  const ser = serializeAndValidateBackup(env);
  assert.equal(ser.ok, false);
  assert.ok((ser.byteLength ?? 0) > MAX_BACKUP_BYTES);
});

test('F11: Unified image source policy accepts local assets/valid Base64 and rejects external/unsafe URLs across all entities', () => {
  // All built-in seed assets must pass policy
  for (const s of SEED_SCENES) {
    assert.equal(isAllowedImageSource(s.imageUrl), true, `Scene image rejected: ${s.imageUrl}`);
    assert.equal(isAllowedImageSource(s.thumbUrl), true, `Scene thumb rejected: ${s.thumbUrl}`);
  }
  for (const f of SEED_FURNITURE) {
    assert.equal(isAllowedImageSource(f.imageUrl, { requireAlphaCapable: true }), true, `Furniture rejected: ${f.imageUrl}`);
  }
  for (const c of SEED_CATALOG) {
    assert.equal(isAllowedImageSource(c.imageUrl), true, `Catalog image rejected: ${c.imageUrl}`);
    assert.equal(isAllowedImageSource(c.textureUrl), true, `Catalog texture rejected: ${c.textureUrl}`);
  }

  // Valid Base64 PNG
  const validPng = 'data:image/png;base64,iVBORw0KGgo=';
  assert.equal(isAllowedImageSource(validPng), true);
  assert.equal(isAllowedImageSource(validPng, { requireAlphaCapable: true }), true);
  assert.equal(isAllowedImageSource('data:image/jpeg;base64,/9j/4AAQ', { requireAlphaCapable: true }), false);

  // Disallowed URLs
  const disallowed = [
    'https://evil.example/carpet.png',
    'http://evil.example/carpet.jpg',
    '//cdn.example/carpet.webp',
    'javascript:alert(1)',
    'blob:https://app.local/123',
    'file:///etc/passwd.png',
    'data:text/html;base64,PHNjcmlwdD4=',
    'data:image/svg+xml,<svg onload=alert(1)>',
    'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
    '/assets/../secret.png',
    '/assets/rooms/majlis.jpg?x=1',
    'data:image/png;base64,' + 'A'.repeat(MAX_IMAGE_DATA_URL_LENGTH),
  ];
  for (const bad of disallowed) {
    assert.equal(isAllowedImageSource(bad), false, `Disallowed URL was accepted: ${bad.slice(0, 60)}`);
  }

  const baseStudio = createInitialStudioState();
  const makeEnv = (override: Partial<ReturnType<typeof buildBackupEnvelope>['data']>) =>
    JSON.stringify(
      buildBackupEnvelope({
        projects: [],
        activeProjectId: null,
        catalog: [],
        customScenes: [],
        schedules: [],
        studio: baseStudio,
        ...override,
      }),
    );

  // Reject external URL in catalog
  assert.equal(
    parseAndValidateBackup(
      makeEnv({
        catalog: [{ ...SEED_CATALOG[0], imageUrl: 'https://evil.example/a.jpg' }],
      }),
    ).ok,
    false,
  );
  // Reject external URL in studio layerA textureUrl
  assert.equal(
    parseAndValidateBackup(
      makeEnv({
        studio: { ...baseStudio, layerA: { ...baseStudio.layerA, textureUrl: 'https://evil.example/t.jpg' } },
      }),
    ).ok,
    false,
  );
  // Reject external URL in studio maskUrl
  assert.equal(
    parseAndValidateBackup(
      makeEnv({
        studio: { ...baseStudio, maskUrl: 'https://evil.example/m.png' },
      }),
    ).ok,
    false,
  );
  // Reject external URL in studio prop
  assert.equal(
    parseAndValidateBackup(
      makeEnv({
        studio: {
          ...baseStudio,
          props: [
            {
              id: 'prop-1',
              assetId: 'custom',
              name: 'External Sofa',
              imageUrl: 'https://evil.example/sofa.png',
              x: 100,
              y: 100,
              width: 200,
              height: 150,
              scale: 1,
              rotation: 0,
              flipX: false,
              zIndex: 1,
              opacity: 1,
              shadow: 0.4,
              locked: false,
            },
          ],
        },
      }),
    ).ok,
    false,
  );
  // Reject external URL in project previewImageUrl
  assert.equal(
    parseAndValidateBackup(
      makeEnv({
        projects: [
          {
            id: 'p-img',
            name: 'Proj',
            clientName: '',
            clientPhone: '',
            status: 'مسودة',
            notes: '',
            config: {
              rollWidthM: 4,
              rollLengthM: 25,
              allowAutoRotate: false,
              patternRepeatM: 0,
              cuttingAllowanceM: 0,
              materialPricePerM2: 80,
              underlayPricePerM2: 10,
              installPricePerM2: 10,
              transportCost: 0,
              discountAmount: 0,
              vatRatePct: 15,
            },
            rooms: [],
            pieceStatuses: {},
            previewImageUrl: 'https://evil.example/preview.png',
            createdAt: '2026-12-18T10:00:00.000Z',
            updatedAt: '2026-12-18T10:00:00.000Z',
          },
        ],
      }),
    ).ok,
    false,
  );
  // Reject external URL in customScene
  assert.equal(
    parseAndValidateBackup(
      makeEnv({
        customScenes: [
          {
            ...SEED_SCENES[0],
            id: 'custom-1',
            isCustom: true,
            imageUrl: 'https://evil.example/room.jpg',
          },
        ],
      }),
    ).ok,
    false,
  );
});
