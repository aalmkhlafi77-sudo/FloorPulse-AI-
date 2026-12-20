import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import jsQR from 'jsqr';

import {
  calcRoomCutPlan,
  calculateProjectCutting,
  CUTTING_LIMITS,
  roomNetArea,
  validateRollConfig,
  validateRoomInput,
} from '../src/engines/cutting/cuttingEngine';
import { calculatePricing, roundCurrency, validatePricingInput } from '../src/engines/pricing/pricingEngine';
import {
  applyHomography,
  applyPerspectiveHandleDrag,
  applyValidatedPerspectiveHandleDrag,
  computeExpandedUvBounds,
  computeHomography,
  findClosestPolygonEdge,
  getPerspectiveHandles,
  getPropHandlePositions,
  hitTestPerspectiveHandle,
  insertPointOnClosestEdge,
  invertHomography,
  isPointInRotatedProp,
  isSimplePolygon,
  isValidPolygon,
  isValidQuad,
  normalizeAngleDeg,
  PerspectiveQuad,
  sceneToScreen,
  screenToScene,
  ViewportTransform,
} from '../src/engines/visualization/homography';
import {
  calculateAreaRugSystem,
  calculateMosqueSystem,
  calculateProjectExtras,
  calculateTileSystem,
} from '../src/engines/flooring/flooringSystemsEngine';
import {
  buildProjectQuoteMessage,
  calculateProjectUnified,
  resolveUnitStatus,
} from '../src/engines/project/projectCalculationEngine';
import {
  applyStudioSnapshot,
  createInitialStudioHistory,
  pushStudioHistory,
  stepStudioHistory,
} from '../src/engines/studio/studioHistory';
import { parseStrictNumber } from '../src/engines/cutting/cuttingEngine';
import { generateQuoteNumber, toEnDigits } from '../src/utils/format';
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
import { resolveLayerRepeatMeters } from '../src/engines/visualization/floorRenderer';
import {
  applyBulkRollUpdate,
  applyMaterialSourceToRoll,
  applyRollCropUpdate,
  applyRollOrientationUpdate,
  applyRollRepeatUpdate,
  computeGalleryRowLayout,
  computeRollUvMetrics,
  createInitialRollGalleryState,
  normalizeCropRect,
  reorderGalleryRolls,
} from '../src/engines/gallery/rollGalleryMath';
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

// ==================== FP08-R2 Regression Tests ====================

test('F03: Room 30 x 4 m on roll 25 x 4 m splits across 2 rolls when seams allowed and rejects when disallowed', () => {
  const room: RoomInput = {
    id: 'r-long-30',
    name: 'Long Corridor',
    shape: 'rect',
    lengthM: 30,
    widthM: 4,
    cutLengthM: 0,
    cutWidthM: 0,
    status: 'قيد الانتظار',
  };

  // Seams allowed (default) -> 2 rolls: 25m on Roll 1, 5m on Roll 2
  const splitPlan = calcRoomCutPlan(
    'p-f03',
    room,
    { rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0 },
  );
  assert.equal(splitPlan.isValid, true);
  assert.equal(splitPlan.rollsNeeded, 2);
  assert.equal(splitPlan.orderedAreaM2, 120);
  assert.equal(splitPlan.netAreaM2, 120);
  assert.equal(splitPlan.strips.length, 2);
  assert.equal(splitPlan.strips[0].rollNumber, 1);
  assert.equal(splitPlan.strips[0].cutLengthM, 25);
  assert.equal(splitPlan.strips[1].rollNumber, 2);
  assert.equal(splitPlan.strips[1].cutLengthM, 5);
  assert.equal(new Set(splitPlan.strips.map((s) => s.pieceId)).size, 2);
  assert.equal(
    splitPlan.strips.reduce((sum, s) => sum + s.stripAreaM2, 0),
    splitPlan.orderedAreaM2,
  );
  // Every roll must respect actual roll length capacity
  const lengthByRoll = new Map<number, number>();
  for (const s of splitPlan.strips) {
    lengthByRoll.set(s.rollNumber, (lengthByRoll.get(s.rollNumber) ?? 0) + s.cutLengthM);
  }
  for (const usedLen of lengthByRoll.values()) {
    assert.ok(usedLen <= 25 + 1e-9, `Roll exceeded capacity: ${usedLen}`);
  }
  assert.ok(splitPlan.warnings.length > 0);

  // Respect pattern repeat when splitting: 28m with 2m repeat on 25m roll -> 24m + 4m
  const repeatSplit = calcRoomCutPlan(
    'p-f03-rep',
    { ...room, lengthM: 28 },
    { rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 2, cuttingAllowanceM: 0 },
  );
  assert.equal(repeatSplit.isValid, true);
  assert.equal(repeatSplit.rollsNeeded, 2);
  assert.equal(repeatSplit.strips[0].cutLengthM, 24);
  assert.equal(repeatSplit.strips[1].cutLengthM, 4);

  // Seams disallowed -> rejected safely with zero rolls and clear reason
  const rejectedPlan = calcRoomCutPlan(
    'p-f03-noseam',
    room,
    { rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, allowSeams: false, patternRepeatM: 0, cuttingAllowanceM: 0 },
  );
  assert.equal(rejectedPlan.isValid, false);
  assert.equal(rejectedPlan.rollsNeeded, 0);
  assert.equal(rejectedPlan.orderedAreaM2, 0);
  assert.equal(rejectedPlan.strips.length, 0);
  assert.ok(rejectedPlan.warnings.length > 0);
});

test('F03: Prefers executable orientation over invalid orientation and never rotates restricted directional pile', () => {
  const roomFree: RoomInput = {
    id: 'r-rot-ok',
    name: 'Hall',
    shape: 'rect',
    lengthM: 26,
    widthM: 20,
    cutLengthM: 0,
    cutWidthM: 0,
    status: 'قيد الانتظار',
  };

  // Normal (26m run) fails on 25m roll without seams; rotated (20m run) succeeds -> must pick rotated
  const chosen = calcRoomCutPlan(
    'p-pref',
    roomFree,
    { rollWidthM: 4, rollLengthM: 25, allowAutoRotate: true, allowSeams: false, patternRepeatM: 0, cuttingAllowanceM: 0 },
  );
  assert.equal(chosen.isValid, true);
  assert.equal(chosen.orientation, 'rotated');
  assert.ok(chosen.strips.every((s) => s.cutLengthM <= 25));

  // Same room with restricted directional pile MUST NOT rotate contrary to pile direction
  const restrictedNoSeam = calcRoomCutPlan(
    'p-dir-block',
    { ...roomFree, pileDirectionOverride: 'directional' },
    { rollWidthM: 4, rollLengthM: 25, allowAutoRotate: true, allowSeams: false, patternRepeatM: 0, cuttingAllowanceM: 0 },
  );
  assert.equal(restrictedNoSeam.isValid, false);
  assert.equal(restrictedNoSeam.orientation, 'normal');

  const restrictedWithSeam = calcRoomCutPlan(
    'p-dir-split',
    { ...roomFree, pileDirectionOverride: 'directional' },
    { rollWidthM: 4, rollLengthM: 25, allowAutoRotate: true, allowSeams: true, patternRepeatM: 0, cuttingAllowanceM: 0 },
  );
  assert.equal(restrictedWithSeam.isValid, true);
  assert.equal(restrictedWithSeam.orientation, 'normal');
  assert.ok(restrictedWithSeam.strips.every((s) => !s.isRotated));
});

test('F09: Financial Half-Up rounding produces 2.06 SAR VAT and 15.76 SAR total on 13.70 SAR subtotal', () => {
  assert.equal(roundCurrency(13.7 * 0.15), 2.06);
  const pricing = calculatePricing({
    orderedAreaM2: 1,
    netAreaM2: 1,
    materialPricePerM2: 13.7,
    underlayPricePerM2: 0,
    installPricePerM2: 0,
    transportCost: 0,
    discountAmount: 0,
    vatRatePct: 15,
    hasRooms: true,
  });
  assert.equal(pricing.subtotalBeforeTax, 13.7);
  assert.equal(pricing.vatAmount, 2.06);
  assert.equal(pricing.grandTotal, 15.76);
});

test('F09: Geometric precision keeps room 4.004 x 4 m at full required area (16.016 m2) without rounding down', () => {
  const room: RoomInput = {
    id: 'r-4004',
    name: 'Precision Room',
    shape: 'rect',
    lengthM: 4.004,
    widthM: 4,
    cutLengthM: 0,
    cutWidthM: 0,
    status: 'قيد الانتظار',
  };
  const exactRequired = 4.004 * 4; // 16.016
  assert.equal(roomNetArea(room), 16.016);

  const plan = calcRoomCutPlan(
    'p-prec',
    room,
    { rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0 },
  );
  assert.equal(plan.isValid, true);
  assert.equal(plan.strips[0].cutLengthM, 4.004);
  assert.ok(plan.orderedAreaM2 >= exactRequired, `Ordered area ${plan.orderedAreaM2} < required ${exactRequired}`);
  assert.equal(plan.orderedAreaM2, 16.016);
  assert.equal(plan.netAreaM2, 16.016);
  assert.equal(plan.wasteAreaM2, 0);
});

test('F06: Excessive dimensions, room counts, or generated piece counts are safely rejected without freezing', () => {
  // Excessive room dimension
  assert.equal(
    validateRoomInput({
      name: 'Too Big',
      shape: 'rect',
      lengthM: CUTTING_LIMITS.MAX_ROOM_DIMENSION_M + 1,
      widthM: 4,
      cutLengthM: 0,
      cutWidthM: 0,
    }).ok,
    false,
  );

  // Excessive roll dimension
  assert.equal(
    validateRollConfig({
      rollWidthM: CUTTING_LIMITS.MAX_ROLL_WIDTH_M + 1,
      rollLengthM: 25,
      patternRepeatM: 0,
      cuttingAllowanceM: 0,
    }).ok,
    false,
  );

  // Extreme piece count inside nominally valid dimensions (500 x 500 on 1 x 1 roll -> 250,000 pieces)
  const extremeSummary = calculateProjectCutting(
    'p-extreme',
    [
      {
        id: 'r-ext',
        name: 'Extreme Hall',
        shape: 'rect',
        lengthM: 500,
        widthM: 500,
        cutLengthM: 0,
        cutWidthM: 0,
        status: 'قيد الانتظار',
      },
    ],
    { rollWidthM: 1, rollLengthM: 1, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0 },
  );
  assert.equal(extremeSummary.isValid, false);
  assert.equal(extremeSummary.allPieces.length, 0);
  assert.equal(extremeSummary.totalRollsNeeded, 0);
  assert.ok(extremeSummary.warnings.length > 0);

  // Excessive room count (> MAX_ROOMS_PER_PROJECT)
  const tooManyRooms: RoomInput[] = Array.from({ length: CUTTING_LIMITS.MAX_ROOMS_PER_PROJECT + 1 }, (_, idx) => ({
    id: `r-${idx}`,
    name: `Room ${idx}`,
    shape: 'rect',
    lengthM: 4,
    widthM: 4,
    cutLengthM: 0,
    cutWidthM: 0,
    status: 'قيد الانتظار',
  }));
  const countRes = calculateProjectCutting(
    'p-many',
    tooManyRooms,
    { rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0 },
  );
  assert.equal(countRes.isValid, false);
  assert.equal(countRes.allPieces.length, 0);

  // Backup restore also rejects excessive roll/room counts
  const badBackup = JSON.stringify(
    buildBackupEnvelope({
      projects: [
        {
          id: 'p-bad-limit',
          name: 'Limit Fail',
          clientName: '',
          clientPhone: '',
          status: 'مسودة',
          notes: '',
          config: {
            rollWidthM: CUTTING_LIMITS.MAX_ROLL_WIDTH_M + 5,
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
          createdAt: '2026-12-18T10:00:00.000Z',
          updatedAt: '2026-12-18T10:00:00.000Z',
        },
      ],
      activeProjectId: 'p-bad-limit',
      catalog: [],
      customScenes: [],
      schedules: [],
      studio: createInitialStudioState(),
    }),
  );
  assert.equal(parseAndValidateBackup(badBackup).ok, false);
});

test('Studio 8-handle perspective geometry moves corners and full edges accurately', () => {
  const quad: PerspectiveQuad = [
    { x: 200, y: 300 }, // 0 TL
    { x: 1000, y: 300 }, // 1 TR
    { x: 1100, y: 700 }, // 2 BR
    { x: 100, y: 700 }, // 3 BL
  ];
  const handles = getPerspectiveHandles(quad);
  assert.equal(handles.length, 8);
  assert.deepEqual(handles[4].point, { x: 600, y: 300 }); // top mid
  assert.deepEqual(handles[5].point, { x: 1050, y: 500 }); // right mid
  assert.deepEqual(handles[6].point, { x: 600, y: 700 }); // bottom mid
  assert.deepEqual(handles[7].point, { x: 150, y: 500 }); // left mid

  // Hit-testing corners & midpoints
  assert.equal(hitTestPerspectiveHandle(quad, { x: 202, y: 301 }, 24), 0);
  assert.equal(hitTestPerspectiveHandle(quad, { x: 604, y: 302 }, 24), 4);
  assert.equal(hitTestPerspectiveHandle(quad, { x: 150, y: 500 }, 24), 7);
  assert.equal(hitTestPerspectiveHandle(quad, { x: 600, y: 500 }, 24), -1);

  // Dragging corner 0 moves only corner 0
  const afterCorner = applyPerspectiveHandleDrag(quad, 0, 50, -40, { maxX: 1500, maxY: 840 });
  assert.deepEqual(afterCorner[0], { x: 250, y: 260 });
  assert.deepEqual(afterCorner[1], quad[1]);
  assert.deepEqual(afterCorner[2], quad[2]);
  assert.deepEqual(afterCorner[3], quad[3]);

  // Dragging top edge midpoint 4 moves both TL (0) and TR (1)
  const afterTopEdge = applyPerspectiveHandleDrag(quad, 4, 20, 40, { maxX: 1500, maxY: 840 });
  assert.deepEqual(afterTopEdge[0], { x: 220, y: 340 });
  assert.deepEqual(afterTopEdge[1], { x: 1020, y: 340 });
  assert.deepEqual(afterTopEdge[2], quad[2]);
  assert.deepEqual(afterTopEdge[3], quad[3]);

  // Angle normalization wraps into (-180, 180]
  assert.equal(normalizeAngleDeg(0), 0);
  assert.equal(normalizeAngleDeg(195), -165);
  assert.equal(normalizeAngleDeg(-195), 165);
  assert.equal(normalizeAngleDeg(180), 180);
  assert.equal(normalizeAngleDeg(-180), 180);
});

test('Arabic-Indic and Persian digits normalize cleanly to English ASCII digits', () => {
  assert.equal(toEnDigits('٣٠٫٥'), '30.5');
  assert.equal(toEnDigits('١٬٢٥٠٫٧٥'), '1250.75');
  assert.equal(toEnDigits('۴۲٫۰'), '42.0');
  assert.equal(parseStrictNumber('٣٠٫٥'), 30.5);
  assert.equal(parseStrictNumber('١٢'), 12);
  assert.match(generateQuoteNumber(7), /^QT-\d{4}-007$/);
});

test('Rotated prop OBB hit-testing and rotate/scale handle positions match transform', () => {
  const prop = {
    x: 500,
    y: 400,
    width: 200,
    height: 100,
    scale: 1,
    rotation: 90,
    flipX: false,
    yawDeg: 0,
  };
  const handles = getPropHandlePositions(prop);
  // prop.x, prop.y is top-left (500,400), so center of 200x100 is (600,450)
  assert.deepEqual(handles.center, { x: 600, y: 450 });
  // When rotated +90 deg, top (0,-50-32) moves right (+82,0) from center -> (682, 450)
  assert.ok(handles.rotate.x > 650);
  assert.ok(Math.abs(handles.rotate.y - 450) < 1e-4);
  // Point along rotated height (600, 530) is inside rotated 100x200 box, outside unrotated 200x100 box
  assert.equal(isPointInRotatedProp(prop, { x: 600, y: 530 }), true);
  assert.equal(isPointInRotatedProp(prop, { x: 680, y: 450 }), false);
  // Center is always inside
  assert.equal(isPointInRotatedProp(prop, { x: 600, y: 450 }), true);
});

test('Carpet tiles engine rounds UP to full boxes and applies pattern waste defaults', () => {
  const rooms: RoomInput[] = [
    { id: 'rt', name: 'Office', shape: 'rect', lengthM: 10, widthM: 5, cutLengthM: 0, cutWidthM: 0, status: 'قيد الانتظار' },
  ];
  const qt = calculateTileSystem(rooms, {
    rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0,
    materialPricePerM2: 75, underlayPricePerM2: 0, installPricePerM2: 12, transportCost: 0, discountAmount: 0, vatRatePct: 15,
    flooringSystem: 'tiles', tileWidthCm: 50, tileLengthCm: 50, piecesPerBox: 20, boxCoverageM2: 5, tilePattern: 'quarter_turn',
  });
  // 50 m2 * 1.07 = 53.5 m2 -> ceil(53.5 / 5) = 11 boxes (55 m2 ordered)
  assert.equal(qt.totalNetAreaM2, 50);
  assert.equal(qt.wastePct, 7);
  assert.equal(qt.boxesNeeded, 11);
  assert.equal(qt.totalOrderedAreaM2, 55);
  assert.ok(qt.spareTiles > 0);

  const hb = calculateTileSystem(rooms, {
    rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0,
    materialPricePerM2: 75, underlayPricePerM2: 0, installPricePerM2: 12, transportCost: 0, discountAmount: 0, vatRatePct: 15,
    flooringSystem: 'tiles', tileWidthCm: 50, tileLengthCm: 50, piecesPerBox: 20, boxCoverageM2: 5, tilePattern: 'herringbone',
  });
  // 50 m2 * 1.15 = 57.5 m2 -> ceil(57.5 / 5) = 12 boxes (60 m2 ordered)
  assert.equal(hb.wastePct, 15);
  assert.equal(hb.boxesNeeded, 12);
  assert.equal(hb.totalOrderedAreaM2, 60);
  assert.ok(hb.warnings.length > 0);
});

test('Mosque engine deducts internal columns and computes worshipper capacity at 0.60m', () => {
  const rooms: RoomInput[] = [
    {
      id: 'rm',
      name: 'Main Hall',
      shape: 'rect',
      lengthM: 12.5,
      widthM: 12,
      cutLengthM: 0,
      cutWidthM: 0,
      columnCount: 4,
      columnAreaM2: 0.5,
      status: 'قيد الانتظار',
    },
  ];
  const res = calculateMosqueSystem(rooms, {
    rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0,
    materialPricePerM2: 110, underlayPricePerM2: 15, installPricePerM2: 12, transportCost: 0, discountAmount: 0, vatRatePct: 15,
    flooringSystem: 'mosque', mosqueRowWidthM: 1.25, qiblaAngleDeg: 5,
  });
  assert.equal(res.totalGrossAreaM2, 150);
  assert.equal(res.totalColumnDeductionM2, 2);
  assert.equal(res.totalNetAreaM2, 148);
  assert.equal(res.totalRowCount, 10);
  assert.equal(res.totalRowLinearM, 120);
  // usableLinear = 120 - (2 / 1.25) = 118.4 -> floor(118.4 / 0.6) = 197
  assert.equal(res.totalEstimatedWorshippers, 197);
  assert.ok(res.warnings.length > 0);
});

test('Area rug engine computes rect/round/oval areas, perimeters, finishing cost, and extras pricing', () => {
  const rooms: RoomInput[] = [
    { id: 'r1', name: 'Rect', shape: 'rect', lengthM: 3, widthM: 2, cutLengthM: 0, cutWidthM: 0, rugShape: 'rect', quantity: 2, status: 'قيد الانتظار' },
    { id: 'r2', name: 'Round', shape: 'rect', lengthM: 2, widthM: 2, cutLengthM: 0, cutWidthM: 0, rugShape: 'round', quantity: 1, status: 'قيد الانتظار' },
  ];
  const config = {
    rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0,
    materialPricePerM2: 100, underlayPricePerM2: 0, installPricePerM2: 0, transportCost: 0, discountAmount: 0, vatRatePct: 15,
    flooringSystem: 'area_rug' as const, rugFinishingType: 'overlock' as const, rugFinishingRatePerM: 10,
    skirtingLinearM: 10, skirtingRatePerM: 20, removalRatePerM2: 0, adhesiveRatePerM2: 0,
  };
  const rugRes = calculateAreaRugSystem(rooms, config);
  assert.equal(rugRes.totalPieces, 3);
  assert.ok(Math.abs(rugRes.totalNetAreaM2 - (12 + Math.PI)) < 0.01);
  assert.ok(Math.abs(rugRes.totalPerimeterM - (20 + Math.PI * 2)) < 0.02);
  assert.ok(Math.abs(rugRes.finishingCost - roundCurrency(rugRes.totalPerimeterM * 10)) < 0.01);

  const extras = calculateProjectExtras(rugRes.totalNetAreaM2, rugRes.finishingCost, config, true);
  assert.equal(extras.skirtingCost, 200);
  assert.equal(extras.totalExtrasCost, roundCurrency(200 + rugRes.finishingCost));

  const price = calculatePricing({
    orderedAreaM2: 10,
    netAreaM2: 10,
    materialPricePerM2: 100,
    underlayPricePerM2: 0,
    installPricePerM2: 0,
    transportCost: 0,
    discountAmount: 0,
    vatRatePct: 15,
    hasRooms: true,
    extraFixedCost: extras.totalExtrasCost,
  });
  assert.equal(price.extrasCost, extras.totalExtrasCost);
  assert.equal(price.subtotalBeforeTax, roundCurrency(1000 + extras.totalExtrasCost));
});

test('Backup round-trip preserves yawDeg, flooringSystem, tilePattern, and quote metadata while remaining v2 compatible', () => {
  const baseStudio = createInitialStudioState();
  const studioWithYaw = {
    ...baseStudio,
    props: [
      {
        id: 'prop-yaw',
        assetId: 'sofa-beige',
        name: 'Sofa',
        imageUrl: '/assets/furniture/sofa-beige.png',
        x: 400,
        y: 400,
        width: 240,
        height: 120,
        scale: 1,
        rotation: 12,
        yawDeg: -28,
        flipX: false,
        zIndex: 1,
        opacity: 1,
        shadow: 0.4,
        locked: false,
      },
    ],
  };
  const proj: ProjectRecord = {
    id: 'p-meta',
    name: 'Tile Office',
    clientName: 'Client',
    clientPhone: '966500000000',
    status: 'مسودة',
    quoteNumber: 'QT-2026-099',
    validityDays: 21,
    paymentTerms: '100% مقدم',
    notes: '',
    config: {
      flooringSystem: 'tiles',
      tilePattern: 'herringbone',
      tileWidthCm: 50,
      tileLengthCm: 50,
      piecesPerBox: 20,
      boxCoverageM2: 5,
      rollWidthM: 4,
      rollLengthM: 25,
      allowAutoRotate: true,
      allowSeams: false,
      patternRepeatM: 0,
      cuttingAllowanceM: 0,
      materialPricePerM2: 80,
      underlayPricePerM2: 0,
      installPricePerM2: 12,
      transportCost: 200,
      discountAmount: 0,
      vatRatePct: 15,
    },
    rooms: [],
    pieceStatuses: {},
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-18T10:00:00.000Z',
  };
  const env = buildBackupEnvelope({
    projects: [proj],
    activeProjectId: proj.id,
    catalog: [],
    customScenes: [],
    schedules: [],
    studio: studioWithYaw,
  });
  const parsed = parseAndValidateBackup(JSON.stringify(env));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.envelope!.data.studio.props[0].yawDeg, -28);
  assert.equal(parsed.envelope!.data.projects[0].quoteNumber, 'QT-2026-099');
  assert.equal(parsed.envelope!.data.projects[0].validityDays, 21);
  assert.equal(parsed.envelope!.data.projects[0].config.flooringSystem, 'tiles');
  assert.equal(parsed.envelope!.data.projects[0].config.tilePattern, 'herringbone');
});

test('Wall-to-wall expanded UV bounds cover full floorPoly outside perspectiveQuad without horizon flip', () => {
  const src: PerspectiveQuad = [
    { x: 0, y: 0 },
    { x: 1024, y: 0 },
    { x: 1024, y: 1024 },
    { x: 0, y: 1024 },
  ];
  const emptyScene = SEED_SCENES.find((s) => s.id === 'scene-empty')!;
  const H = computeHomography(src, emptyScene.perspectiveQuad);
  assert.ok(H);
  const Hinv = invertHomography(H!);
  assert.ok(Hinv);

  // Round-trip inverse check on center point
  const fwd = applyHomography(H!, { x: 512, y: 512 });
  const back = applyHomography(Hinv!, fwd);
  assert.ok(Math.abs(back.x - 512) < 1e-3);
  assert.ok(Math.abs(back.y - 512) < 1e-3);

  // Expanding over a floorPoly wider than perspectiveQuad MUST push uMin < 0 and uMax > 1
  const bounds = computeExpandedUvBounds(H!, emptyScene.floorPoly, 1024, 1024);
  assert.ok(bounds.uMin < 0, `Expected uMin < 0 to cover left bare triangle, got ${bounds.uMin}`);
  assert.ok(bounds.uMax > 1, `Expected uMax > 1 to cover right bare triangle, got ${bounds.uMax}`);
  assert.ok(bounds.vMax >= 1, `Expected vMax >= 1, got ${bounds.vMax}`);

  // All 4 projected corners of expanded UV bounds must stay safely in front of horizon (w > 0.1)
  const testCorners = [
    [bounds.uMin, bounds.vMin],
    [bounds.uMax, bounds.vMin],
    [bounds.uMin, bounds.vMax],
    [bounds.uMax, bounds.vMax],
  ];
  for (const [uc, vc] of testCorners) {
    const w = H![6] * (uc * 1024) + H![7] * (vc * 1024) + H![8];
    assert.ok(w >= 0.12, `Corner (${uc}, ${vc}) flipped near horizon with w=${w}`);
  }
});

test('Polygon edge hit-testing inserts a new corner directly on the closest segment', () => {
  const poly = [
    { x: 100, y: 400 },
    { x: 900, y: 400 },
    { x: 1100, y: 700 },
    { x: 0, y: 700 },
  ];
  const hit = findClosestPolygonEdge(poly, { x: 500, y: 412 });
  assert.equal(hit.edgeIndex, 0);
  assert.ok(hit.distance < 15);
  const next = insertPointOnClosestEdge(poly, { x: 500, y: 400 });
  assert.equal(next.length, 5);
  assert.deepEqual(next[1], { x: 500, y: 400 });
  assert.equal(toEnDigits('٠١٢٣٤٥٦٧٨٩٫٥'), '0123456789.5');
});

// ==================== FP09 Engineering Integrity Tests ====================

function makeTestProject(override: Partial<ProjectRecord> = {}): ProjectRecord {
  return {
    id: 'proj-fp09',
    name: 'FP09 Test Project',
    clientName: 'Test Client',
    clientPhone: '966500000000',
    status: 'مسودة',
    notes: '',
    config: {
      rollWidthM: 4,
      rollLengthM: 25,
      allowAutoRotate: false,
      allowSeams: true,
      patternRepeatM: 0,
      cuttingAllowanceM: 0,
      materialPricePerM2: 100,
      underlayPricePerM2: 0,
      installPricePerM2: 0,
      transportCost: 0,
      discountAmount: 0,
      vatRatePct: 15,
    },
    rooms: [],
    pieceStatuses: {},
    createdAt: '2026-12-18T12:00:00.000Z',
    updatedAt: '2026-12-18T12:00:00.000Z',
    ...override,
  };
}

test('FP09-02: Commercial quote blocking disables invalid multi-room roll projects and surfaces fix hint', () => {
  const blockedProject = makeTestProject({
    config: {
      rollWidthM: 4,
      rollLengthM: 25,
      allowAutoRotate: false,
      allowSeams: false,
      patternRepeatM: 0,
      cuttingAllowanceM: 0,
      materialPricePerM2: 100,
      underlayPricePerM2: 0,
      installPricePerM2: 0,
      transportCost: 200,
      discountAmount: 0,
      vatRatePct: 15,
    },
    rooms: [
      { id: 'r1', name: 'Corridor 30m', shape: 'rect', lengthM: 30, widthM: 4, cutLengthM: 0, cutWidthM: 0, status: 'قيد الانتظار' },
      { id: 'r2', name: 'Valid 4x4', shape: 'rect', lengthM: 4, widthM: 4, cutLengthM: 0, cutWidthM: 0, status: 'قيد الانتظار' },
    ],
  });

  const calc = calculateProjectUnified(blockedProject);
  assert.equal(calc.hasBlockingError, true);
  assert.equal(calc.isValid, false);
  assert.ok(calc.blockingErrors.some((e) => e.roomName === 'Corridor 30m' && e.fixHint.length > 0));
  assert.equal(calc.pricing.grandTotal, 0);
  assert.equal(calc.trackableUnits.length, 0);
  const msg = buildProjectQuoteMessage(blockedProject, calc, (n) => n.toFixed(2), (n) => `${n.toFixed(2)} SAR`);
  assert.ok(msg.includes('لا يمكن اعتماد عرض السعر'));
});

test('FP09-03: Carpet tiles geometry enforces boxCoverageM2 parity and never rounds boxes down', () => {
  const baseTileConfig = {
    rollWidthM: 4,
    rollLengthM: 25,
    allowAutoRotate: false,
    patternRepeatM: 0,
    cuttingAllowanceM: 0,
    materialPricePerM2: 80,
    underlayPricePerM2: 0,
    installPricePerM2: 0,
    transportCost: 0,
    discountAmount: 0,
    vatRatePct: 15,
    flooringSystem: 'tiles' as const,
    tileWidthCm: 50,
    tileLengthCm: 50,
    piecesPerBox: 4,
    boxCoverageM2: 1,
    tileWasteOverridePct: 0,
  };

  // 4 m2 -> 16 tiles, 4 boxes, 4 m2 ordered
  const exact4 = calculateTileSystem(
    [{ id: 't1', name: '4m2', shape: 'rect', lengthM: 2, widthM: 2, cutLengthM: 0, cutWidthM: 0, status: 'قيد الانتظار' }],
    baseTileConfig,
  );
  assert.equal(exact4.isValid, true);
  assert.equal(exact4.tilesNeeded, 16);
  assert.equal(exact4.boxesNeeded, 4);
  assert.equal(exact4.purchasedTiles, 16);
  assert.equal(exact4.totalOrderedAreaM2, 4);
  assert.equal(exact4.spareTiles, 0);

  // 4.1 m2 -> 17 tiles -> ceil(17/4) = 5 boxes, 20 purchased tiles, 5 m2 ordered
  const frac41 = calculateTileSystem(
    [{ id: 't2', name: '4.1m2', shape: 'rect', lengthM: 4.1, widthM: 1, cutLengthM: 0, cutWidthM: 0, status: 'قيد الانتظار' }],
    baseTileConfig,
  );
  assert.equal(frac41.isValid, true);
  assert.equal(frac41.tilesNeeded, 17);
  assert.equal(frac41.boxesNeeded, 5);
  assert.equal(frac41.purchasedTiles, 20);
  assert.equal(frac41.totalOrderedAreaM2, 5);
  assert.equal(frac41.spareTiles, 3);

  // Contradictory boxCoverageM2=5 when 50x50cm x 4 pieces = 1 m2 -> rejected & blocks quote
  const badTileProject = makeTestProject({
    config: { ...baseTileConfig, boxCoverageM2: 5 },
    rooms: [{ id: 't3', name: 'Mismatch', shape: 'rect', lengthM: 2, widthM: 2, cutLengthM: 0, cutWidthM: 0, status: 'قيد الانتظار' }],
  });
  const badCalc = calculateProjectUnified(badTileProject);
  assert.equal(badCalc.tileSummary.isValid, false);
  assert.equal(badCalc.hasBlockingError, true);
  assert.ok(badCalc.blockingErrors.some((e) => e.fields.includes('boxCoverageM2')));
});

test('FP09-04: Mosque engine separates install strips from full prayable rows, deducts L-shape wing, and marks estimates', () => {
  const shallowRoom: RoomInput = {
    id: 'm-shallow',
    name: 'Shallow Strip',
    shape: 'rect',
    lengthM: 0.5,
    widthM: 6,
    cutLengthM: 0,
    cutWidthM: 0,
    status: 'قيد الانتظار',
  };
  const shallowRes = calculateMosqueSystem([shallowRoom], {
    rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0,
    materialPricePerM2: 100, underlayPricePerM2: 0, installPricePerM2: 0, transportCost: 0, discountAmount: 0, vatRatePct: 15,
    flooringSystem: 'mosque', mosqueRowWidthM: 1.25, qiblaAngleDeg: 0,
  });
  assert.equal(shallowRes.isValid, true);
  assert.equal(shallowRes.rooms[0].installRowCount, 1);
  assert.equal(shallowRes.rooms[0].usableRowCount, 0);
  assert.equal(shallowRes.rooms[0].estimatedWorshippers, 0);

  // L-shape: 12.5m depth (10 rows x 1.25m), 12m width minus 5m x 4m cutout -> 6 rows x 12m + 4 rows x 8m = 104m linear
  const lMosque: RoomInput = {
    id: 'm-l',
    name: 'L Hall',
    shape: 'lshape',
    lengthM: 12.5,
    widthM: 12,
    cutLengthM: 5,
    cutWidthM: 4,
    status: 'قيد الانتظار',
  };
  const lRes = calculateMosqueSystem([lMosque], {
    rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0,
    materialPricePerM2: 100, underlayPricePerM2: 0, installPricePerM2: 0, transportCost: 0, discountAmount: 0, vatRatePct: 15,
    flooringSystem: 'mosque', mosqueRowWidthM: 1.25, qiblaAngleDeg: 0,
  });
  assert.equal(lRes.isValid, true);
  assert.equal(lRes.totalUsableRowCount, 10);
  assert.equal(lRes.totalRowLinearM, 104);
  assert.equal(lRes.isEstimated, false);

  // Tilted Qibla marks isEstimated
  const tiltedRes = calculateMosqueSystem([lMosque], {
    rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0,
    materialPricePerM2: 100, underlayPricePerM2: 0, installPricePerM2: 0, transportCost: 0, discountAmount: 0, vatRatePct: 15,
    flooringSystem: 'mosque', mosqueRowWidthM: 1.25, qiblaAngleDeg: 7.5,
  });
  assert.equal(tiltedRes.isEstimated, true);

  // Columns >= gross area must be rejected
  const badColProject = makeTestProject({
    config: {
      rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0,
      materialPricePerM2: 100, underlayPricePerM2: 0, installPricePerM2: 0, transportCost: 0, discountAmount: 0, vatRatePct: 15,
      flooringSystem: 'mosque', mosqueRowWidthM: 1.25, qiblaAngleDeg: 0,
    },
    rooms: [{
      id: 'm-badcol', name: 'All Columns', shape: 'rect', lengthM: 6, widthM: 4, cutLengthM: 0, cutWidthM: 0,
      columnCount: 4, columnAreaM2: 6, status: 'قيد الانتظار',
    }],
  });
  const colCalc = calculateProjectUnified(badColProject);
  assert.equal(colCalc.mosqueSummary.isValid, false);
  assert.equal(colCalc.hasBlockingError, true);
});

test('FP09-05: Area rugs validate integer quantities and compute 3 x (2x3m) = 18 m2, 30m perimeter, 3 pieces', () => {
  const validProj = makeTestProject({
    config: {
      rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0,
      materialPricePerM2: 120, underlayPricePerM2: 0, installPricePerM2: 0, transportCost: 0, discountAmount: 0, vatRatePct: 15,
      flooringSystem: 'area_rug', rugFinishingType: 'overlock', rugFinishingRatePerM: 10,
    },
    rooms: [{
      id: 'rug1', name: 'Salon Rug', shape: 'rect', lengthM: 3, widthM: 2, cutLengthM: 0, cutWidthM: 0,
      rugShape: 'rect', quantity: 3, status: 'قيد الانتظار',
    }],
  });
  const res = calculateProjectUnified(validProj);
  assert.equal(res.isValid, true);
  assert.equal(res.areaRugSummary.totalPieces, 3);
  assert.equal(res.effectiveAreas.netAreaM2, 18);
  assert.equal(res.areaRugSummary.totalPerimeterM, 30);
  assert.equal(res.trackableUnits.length, 3);

  for (const badQty of [0, -1, 1.5, 10001]) {
    const bad = calculateAreaRugSystem(
      [{ id: 'rbad', name: 'Bad Qty', shape: 'rect', lengthM: 3, widthM: 2, cutLengthM: 0, cutWidthM: 0, rugShape: 'rect', quantity: badQty, status: 'قيد الانتظار' }],
      validProj.config,
    );
    assert.equal(bad.isValid, false, `Expected invalid quantity ${badQty} to fail`);
  }
});

test('FP09-06: Multi-system QR TrackableUnits and fingerprint stale-status detection work across all systems', () => {
  const tileProj = makeTestProject({
    config: {
      rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0,
      materialPricePerM2: 80, underlayPricePerM2: 0, installPricePerM2: 0, transportCost: 0, discountAmount: 0, vatRatePct: 15,
      flooringSystem: 'tiles', tileWidthCm: 50, tileLengthCm: 50, piecesPerBox: 4, boxCoverageM2: 1, tileWasteOverridePct: 0,
    },
    rooms: [{ id: 'tr1', name: 'Tile Room', shape: 'rect', lengthM: 2, widthM: 2, cutLengthM: 0, cutWidthM: 0, status: 'قيد الانتظار' }],
  });
  const c1 = calculateProjectUnified(tileProj);
  assert.equal(c1.trackableUnits.length, 4);
  assert.equal(c1.trackableUnits[0].unitKind, 'tile_box');

  const firstUnit = c1.trackableUnits[0];
  const updatedProj: ProjectRecord = {
    ...tileProj,
    pieceStatuses: { [firstUnit.pieceId]: 'تم التركيب' },
    pieceFingerprints: { [firstUnit.pieceId]: firstUnit.fingerprint },
    // Change room dimension so box count / fingerprint changes
    rooms: [{ ...tileProj.rooms[0], lengthM: 3, widthM: 2 }],
  };
  const c2 = calculateProjectUnified(updatedProj);
  assert.equal(c2.trackableUnits.length, 6);
  assert.equal(c2.trackableUnits[0].status, 'قيد الانتظار');
  assert.equal(c2.trackableUnits[0].isStaleStatus, true);

  // Legacy status without stored fingerprint stays backward-compatible
  const legacyRes = resolveUnitStatus({ pieceStatuses: { 'id1': 'تم القص' } }, 'id1', 'new-fp');
  assert.equal(legacyRes.status, 'تم القص');
  assert.equal(legacyRes.isStaleStatus, false);
});

test('FP09-07: Studio Undo/Redo restores scene, dimensions, shape, compareMode, activeSide, and geometry cleanly', () => {
  const majlis = createInitialStudioState(); // 6 x 4 Majlis
  let hist = createInitialStudioHistory(majlis);

  const mosque = {
    ...majlis,
    sceneId: 'scene-mosque',
    customSceneName: 'جامع النور',
    roomShape: 'lshape' as const,
    roomLengthM: 18,
    roomWidthM: 14,
    cutLengthM: 4,
    cutWidthM: 3,
    compareMode: 'two_models' as const,
    activeSide: 'B' as const,
  };
  hist = pushStudioHistory(hist, mosque);

  const undoStep = stepStudioHistory(hist, mosque, -1);
  assert.ok(undoStep !== null);
  const afterUndo = undoStep!.state;
  assert.equal(afterUndo.sceneId, majlis.sceneId);
  assert.equal(afterUndo.roomLengthM, 6);
  assert.equal(afterUndo.roomWidthM, 4);
  assert.equal(afterUndo.roomShape, 'rect');
  assert.equal(afterUndo.compareMode, 'before_after');
  assert.equal(afterUndo.activeSide, 'A');

  const redoStep = stepStudioHistory(undoStep!.stack, afterUndo, 1);
  assert.ok(redoStep !== null);
  const afterRedo = redoStep!.state;
  assert.equal(afterRedo.sceneId, 'scene-mosque');
  assert.equal(afterRedo.customSceneName, 'جامع النور');
  assert.equal(afterRedo.roomShape, 'lshape');
  assert.equal(afterRedo.roomLengthM, 18);
  assert.equal(afterRedo.roomWidthM, 14);
  assert.equal(afterRedo.compareMode, 'two_models');
  assert.equal(afterRedo.activeSide, 'B');
});

test('FP09-08: Geometry validators accept concave L-shape floor polygons and all SEED_SCENES, while rejecting bowties & concave quads', () => {
  for (const scene of SEED_SCENES) {
    assert.equal(isSimplePolygon(scene.floorPoly), true, `Seed scene polygon invalid: ${scene.id}`);
    assert.equal(isValidQuad(scene.perspectiveQuad), true, `Seed scene quad invalid: ${scene.id}`);
  }

  // Concave L-shape polygon MUST be valid
  const lPoly = [
    { x: 100, y: 300 },
    { x: 600, y: 300 },
    { x: 600, y: 450 },
    { x: 900, y: 450 },
    { x: 900, y: 680 },
    { x: 100, y: 680 },
  ];
  assert.equal(isValidPolygon(lPoly), true);

  // Self-intersecting bowtie polygon MUST be rejected
  const bowtiePoly = [
    { x: 100, y: 300 },
    { x: 600, y: 600 },
    { x: 600, y: 300 },
    { x: 100, y: 600 },
  ];
  assert.equal(isValidPolygon(bowtiePoly), false);

  // Duplicate vertices rejected
  assert.equal(isSimplePolygon([{ x: 100, y: 300 }, { x: 100, y: 300 }, { x: 400, y: 600 }, { x: 100, y: 600 }]), false);

  // Concave quad rejected & handle drag guard preserves startQuad
  const startQuad: PerspectiveQuad = [
    { x: 300, y: 350 },
    { x: 900, y: 350 },
    { x: 1100, y: 700 },
    { x: 100, y: 700 },
  ];
  // Drag corner 0 inside triangle (1,2,3) -> concave -> invalid!
  const invalidDrag = applyValidatedPerspectiveHandleDrag(startQuad, 0, 350, 260, { minX: -200, maxX: 1400, minY: 80, maxY: 800 });
  assert.equal(invalidDrag.valid, false);
  assert.deepEqual(invalidDrag.quad, startQuad);
});

test('FP09-11: Strict backup validation rejects corrupted optional fields instead of silently stripping them', () => {
  const validStudio = createInitialStudioState();
  const makeJson = (override: Partial<ReturnType<typeof buildBackupEnvelope>['data']>) =>
    JSON.stringify(
      buildBackupEnvelope({
        projects: [],
        activeProjectId: null,
        catalog: [],
        customScenes: [],
        schedules: [],
        studio: validStudio,
        ...override,
      }),
    );

  // Invalid optional prop yawDeg
  assert.equal(
    parseAndValidateBackup(
      makeJson({
        studio: {
          ...validStudio,
          props: [
            {
              id: 'p1', assetId: 'a1', name: 'Sofa', imageUrl: '/assets/furniture/sofa-beige.png',
              x: 100, y: 100, width: 200, height: 100, scale: 1, rotation: 0, yawDeg: 999,
              flipX: false, zIndex: 1, opacity: 1, shadow: 0.4, locked: false,
            },
          ],
        },
      }),
    ).ok,
    false,
  );

  // Invalid optional rugMarginRatio
  assert.equal(
    parseAndValidateBackup(
      makeJson({
        studio: {
          ...validStudio,
          layerA: { ...validStudio.layerA, rugMarginRatio: -0.5 },
        },
      }),
    ).ok,
    false,
  );

  // Self-intersecting studio floorPoly
  assert.equal(
    parseAndValidateBackup(
      makeJson({
        studio: {
          ...validStudio,
          floorPoly: [
            { x: 100, y: 300 },
            { x: 600, y: 600 },
            { x: 600, y: 300 },
            { x: 100, y: 600 },
          ],
        },
      }),
    ).ok,
    false,
  );

  // Invalid optional catalog tile boxCoverageM2 parity
  assert.equal(
    parseAndValidateBackup(
      makeJson({
        catalog: [
          {
            ...SEED_CATALOG[0],
            flooringSystem: 'tiles',
            tileWidthCm: 50,
            tileLengthCm: 50,
            piecesPerBox: 4,
            boxCoverageM2: 5,
          },
        ],
      }),
    ).ok,
    false,
  );

  // Valid pieceFingerprints preserved on round-trip
  const projWithFp = makeTestProject({
    pieceStatuses: { 'proj-fp09:r1:S1': 'تم القص' },
    pieceFingerprints: { 'proj-fp09:r1:S1': 'fp-abc-123' },
  });
  const parsed = parseAndValidateBackup(makeJson({ projects: [projWithFp], activeProjectId: projWithFp.id }));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.envelope?.data.projects[0].pieceFingerprints?.['proj-fp09:r1:S1'], 'fp-abc-123');
});

// ============================================================================
// FP10 Tests — Cutting precision, cross-room packing, multi-material pricing,
// pattern alignment, studio exact repeats, 3D roll gallery math & backups.
// ============================================================================

test('FP10-01: L-shape cutout across longitudinal seam splits cutout area and offset accurately', () => {
  const room: RoomInput = {
    id: 'r-lseam',
    name: 'صالة L',
    shape: 'lshape',
    lengthM: 6,
    widthM: 4,
    cutLengthM: 2,
    cutWidthM: 2,
    status: 'قيد الانتظار',
  };
  const plan = calcRoomCutPlan(
    'p-lseam',
    room,
    {
      rollWidthM: 4,
      rollLengthM: 5,
      allowAutoRotate: false,
      allowSeams: true,
      patternRepeatM: 0,
      cuttingAllowanceM: 0,
    },
    {},
    1,
  );

  assert.equal(plan.isValid, true);
  assert.equal(plan.strips.length, 2);
  assert.equal(plan.strips[0].cutLengthM, 5);
  assert.equal(plan.strips[0].cutWidthM, 4);
  assert.equal(plan.strips[0].cutoutLengthM, 1);
  assert.equal(plan.strips[0].cutoutWidthM, 2);
  assert.equal(plan.strips[0].cutoutOffsetRunM, 4);
  assert.equal(plan.strips[0].cutoutOffsetSpanM, 2);
  assert.equal(plan.strips[0].netAreaM2, 18);
  assert.equal(plan.strips[0].wasteAreaM2, 2);

  assert.equal(plan.strips[1].cutLengthM, 1);
  assert.equal(plan.strips[1].cutWidthM, 4);
  assert.equal(plan.strips[1].cutoutLengthM, 1);
  assert.equal(plan.strips[1].cutoutWidthM, 2);
  assert.equal(plan.strips[1].cutoutOffsetRunM, 0);
  assert.equal(plan.strips[1].cutoutOffsetSpanM, 2);
  assert.equal(plan.strips[1].netAreaM2, 2);
  assert.equal(plan.strips[1].wasteAreaM2, 2);

  assert.equal(plan.netAreaM2, 20);
  assert.equal(plan.orderedAreaM2, 24);
  assert.equal(plan.wasteAreaM2, 4);
});

test('FP10-02: Cross-room roll packing packs two 6x4 rooms on 1x25m roll while separating distinct materials', () => {
  const baseConfig = {
    rollWidthM: 4,
    rollLengthM: 25,
    allowAutoRotate: false,
    allowSeams: true,
    patternRepeatM: 0,
    cuttingAllowanceM: 0,
    materialPricePerM2: 85,
    underlayPricePerM2: 0,
    installPricePerM2: 0,
    transportCost: 0,
    discountAmount: 0,
    vatRatePct: 0,
  };

  const r1: RoomInput = {
    id: 'r1',
    name: 'غرفة 1',
    shape: 'rect',
    lengthM: 6,
    widthM: 4,
    cutLengthM: 0,
    cutWidthM: 0,
    catalogItemId: 'mat-a',
    materialName: 'موكيت أ',
    materialPricePerM2: 85,
    status: 'قيد الانتظار',
  };
  const r2: RoomInput = { ...r1, id: 'r2', name: 'غرفة 2' };

  const sameMaterialSummary = calculateProjectCutting('p-same', [r1, r2], baseConfig);
  assert.equal(sameMaterialSummary.isValid, true);
  assert.equal(sameMaterialSummary.totalRollsNeeded, 1);
  assert.equal(sameMaterialSummary.rollPacks?.length, 1);
  assert.equal(sameMaterialSummary.rollPacks?.[0].usedLengthM, 12);
  assert.equal(sameMaterialSummary.rollPacks?.[0].tailLengthM, 13);

  const mixedRoom2: RoomInput = {
    ...r2,
    catalogItemId: 'mat-b',
    materialName: 'موكيت ب',
    materialPricePerM2: 115,
  };
  const mixedSummary = calculateProjectCutting('p-mixed', [r1, mixedRoom2], baseConfig);
  assert.equal(mixedSummary.isValid, true);
  assert.equal(mixedSummary.materialGroups?.length, 2);
  assert.equal(mixedSummary.totalRollsNeeded, 2);
});

test('FP10-03: Multi-material pricing calculates independent room costs and emits breakdown in quote', () => {
  const proj = makeTestProject({
    id: 'p-multi-price',
    config: {
      flooringSystem: 'roll',
      rollWidthM: 4,
      rollLengthM: 25,
      allowAutoRotate: false,
      allowSeams: true,
      patternRepeatM: 0,
      cuttingAllowanceM: 0,
      materialPricePerM2: 85,
      underlayPricePerM2: 0,
      installPricePerM2: 0,
      transportCost: 0,
      discountAmount: 0,
      vatRatePct: 0,
    },
    rooms: [
      {
        id: 'ra',
        name: 'غرفة 1',
        shape: 'rect',
        lengthM: 6,
        widthM: 4,
        cutLengthM: 0,
        cutWidthM: 0,
        catalogItemId: 'mat-a',
        materialName: 'موكيت أ',
        materialPricePerM2: 85,
        status: 'قيد الانتظار',
      },
      {
        id: 'rb',
        name: 'غرفة 2',
        shape: 'rect',
        lengthM: 6,
        widthM: 4,
        cutLengthM: 0,
        cutWidthM: 0,
        catalogItemId: 'mat-b',
        materialName: 'موكيت ب',
        materialPricePerM2: 115,
        status: 'قيد الانتظار',
      },
    ],
  });

  const calc = calculateProjectUnified(proj);
  assert.equal(calc.isValid, true);
  assert.equal(calc.pricing.materialCost, 4800);
  assert.equal(calc.pricing.grandTotal, 4800);

  const msg = buildProjectQuoteMessage(
    proj,
    calc,
    (n, d = 2) => n.toFixed(d),
    (n) => `${n.toFixed(2)} SAR`,
  );
  assert.equal(msg.includes('موكيت أ'), true);
  assert.equal(msg.includes('موكيت ب'), true);
});

test('FP10-04: Pattern phase alignment flags missing offset on seamed repeat and blocks disallowed seams', () => {
  const roomNoOffset: RoomInput = {
    id: 'r-pat',
    name: 'صالة بنقشة',
    shape: 'rect',
    lengthM: 6,
    widthM: 4,
    cutLengthM: 0,
    cutWidthM: 0,
    status: 'قيد الانتظار',
  };
  const planNeedsCheck = calcRoomCutPlan(
    'p-pat',
    roomNoOffset,
    {
      rollWidthM: 4,
      rollLengthM: 5,
      allowAutoRotate: false,
      allowSeams: true,
      patternRepeatM: 1,
      cuttingAllowanceM: 0,
    },
    {},
    1,
  );
  assert.equal(planNeedsCheck.patternMatchStatus, 'needs_field_check');
  assert.equal(
    planNeedsCheck.warnings.some((w) => w.includes('مطابقة النقشة تحتاج تحققًا ميدانيًا')),
    true,
  );

  const planMatched = calcRoomCutPlan(
    'p-pat',
    { ...roomNoOffset, patternStartOffsetM: 0.4 },
    {
      rollWidthM: 4,
      rollLengthM: 5,
      allowAutoRotate: false,
      allowSeams: true,
      patternRepeatM: 1,
      cuttingAllowanceM: 0,
    },
    {},
    1,
  );
  assert.equal(planMatched.patternMatchStatus, 'matched');
  assert.equal(planMatched.strips[0].patternPhaseStartM, 0.4);
  assert.equal(planMatched.strips[0].patternMatchStatus, 'matched');

  const blockedProj = makeTestProject({
    config: {
      flooringSystem: 'roll',
      rollWidthM: 4,
      rollLengthM: 5,
      allowAutoRotate: false,
      allowSeams: false,
      patternRepeatM: 0,
      cuttingAllowanceM: 0,
      materialPricePerM2: 85,
      underlayPricePerM2: 0,
      installPricePerM2: 0,
      transportCost: 0,
      discountAmount: 0,
      vatRatePct: 15,
    },
    rooms: [{ ...roomNoOffset, allowSeams: false }],
  });
  const blockedCalc = calculateProjectUnified(blockedProj);
  assert.equal(blockedCalc.hasBlockingError, true);
  assert.equal(blockedCalc.pricing.grandTotal, 0);
  assert.equal(
    blockedCalc.blockingErrors.some((e) => e.code === 'LONGITUDINAL_SEAM_DISALLOWED'),
    true,
  );
});

test('FP10-05: QR payload & status survive room reordering, while cut geometry edits mark status stale', () => {
  const roomA: RoomInput = {
    id: 'ra',
    name: 'الأولى',
    shape: 'rect',
    lengthM: 6,
    widthM: 4,
    cutLengthM: 0,
    cutWidthM: 0,
    status: 'قيد الانتظار',
  };
  const roomB: RoomInput = {
    id: 'rb',
    name: 'الثانية',
    shape: 'rect',
    lengthM: 5,
    widthM: 4,
    cutLengthM: 0,
    cutWidthM: 0,
    status: 'قيد الانتظار',
  };
  const baseProj = makeTestProject({ id: 'p-qr-order', rooms: [roomA, roomB] });
  const initialCalc = calculateProjectUnified(baseProj);
  const unitB = initialCalc.trackableUnits.find((u) => u.roomId === 'rb')!;

  const trackedProj: ProjectRecord = {
    ...baseProj,
    pieceStatuses: { [unitB.pieceId]: 'تم القص' },
    pieceFingerprints: { [unitB.pieceId]: unitB.fingerprint },
  };

  // Reorder rooms -> pieceB moves to roll#1 or different pack position, status remains valid and not stale
  const reorderedCalc = calculateProjectUnified({
    ...trackedProj,
    rooms: [roomB, roomA],
  });
  const reorderedB = reorderedCalc.trackableUnits.find((u) => u.pieceId === unitB.pieceId)!;
  assert.equal(reorderedB.status, 'تم القص');
  assert.equal(reorderedB.isStaleStatus, false);

  // Edit roomB geometry -> status resets with isStaleStatus = true
  const editedCalc = calculateProjectUnified({
    ...trackedProj,
    rooms: [roomA, { ...roomB, lengthM: 7 }],
  });
  const editedB = editedCalc.trackableUnits.find((u) => u.pieceId === unitB.pieceId)!;
  assert.equal(editedB.isStaleStatus, true);
  assert.equal(editedB.status, 'قيد الانتظار');
});

test('FP10-06: Studio resolveLayerRepeatMeters preserves exact arbitrary cm repeat without integer snapping', () => {
  const studio = createInitialStudioState();
  const rectRepeat = resolveLayerRepeatMeters({
    ...studio.layerA,
    repeatWidthCm: 200,
    repeatLengthCm: 100,
  });
  assert.equal(rectRepeat.repeatWidthM, 2);
  assert.equal(rectRepeat.repeatLengthM, 1);

  const nonIntRepeat = resolveLayerRepeatMeters({
    ...studio.layerA,
    repeatWidthCm: 135,
    repeatLengthCm: 135,
  });
  assert.equal(nonIntRepeat.repeatWidthM, 1.35);
  assert.equal(nonIntRepeat.repeatLengthM, 1.35);
});

test('FP10-07: Roll Gallery UV math links repeat_cm <=> repeat_count independently per roll & lays out 1-16 rolls', () => {
  const state = createInitialRollGalleryState(5);
  assert.equal(state.rolls.length, 5);

  const roll4 = { ...state.rolls[0], heightM: 4, scaleMode: 'repeat_count' as const, repeatCountVertical: 4 };
  const roll8 = applyRollRepeatUpdate(roll4, { repeatCountVertical: 8 });
  const m4 = computeRollUvMetrics(roll4);
  const m8 = computeRollUvMetrics(roll8);

  assert.equal(m4.verticalRepeats, 4);
  assert.equal(m4.repeatLengthCmDisplay, 100);
  assert.equal(m8.verticalRepeats, 8);
  assert.equal(m8.repeatLengthCmDisplay, 50);

  const threeRepeats = applyRollRepeatUpdate(roll4, { repeatCountVertical: 3 });
  assert.equal(threeRepeats.repeatLengthCm, 133.33);

  const reordered = reorderGalleryRolls(state.rolls, 0, 3);
  assert.equal(reordered[3].id, state.rolls[0].id);

  const manyRolls = createInitialRollGalleryState(16).rolls;
  const layout = computeGalleryRowLayout(manyRolls, 34, 34, 16 / 9);
  assert.equal(layout.positionsX.length, 16);
  for (let i = 1; i < layout.positionsX.length; i++) {
    assert.equal(layout.positionsX[i] > layout.positionsX[i - 1], true);
  }
  const crop = normalizeCropRect({ x: 0.1, y: 0.2, width: 0.5, height: 0.6 });
  assert.deepEqual(crop, { x: 0.1, y: 0.2, width: 0.5, height: 0.6 });
});

test('FP10-08: Backup v2 accepts legacy backups without gallery, preserves gallery round-trip, and rejects corrupt gallery', () => {
  const validStudio = createInitialStudioState();
  const legacyNoGallery = JSON.stringify(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: [],
      customScenes: [],
      schedules: [],
      studio: validStudio,
    }),
  );
  const legacyParsed = parseAndValidateBackup(legacyNoGallery);
  assert.equal(legacyParsed.ok, true);
  assert.equal(legacyParsed.envelope?.data.gallery, undefined);

  const validGallery = createInitialRollGalleryState(4);
  const withGalleryJson = JSON.stringify(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: [],
      customScenes: [],
      schedules: [],
      studio: validStudio,
      gallery: validGallery,
    }),
  );
  const galleryParsed = parseAndValidateBackup(withGalleryJson);
  assert.equal(galleryParsed.ok, true);
  assert.equal(galleryParsed.envelope?.data.gallery?.rolls.length, 4);

  const corruptGalleryJson = JSON.stringify(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: [],
      customScenes: [],
      schedules: [],
      studio: validStudio,
      gallery: {
        ...validGallery,
        rolls: [{ ...validGallery.rolls[0], imageUrl: 'https://evil.example.com/bad.png' }],
      },
    }),
  );
  const corruptParsed = parseAndValidateBackup(corruptGalleryJson);
  assert.equal(corruptParsed.ok, false);
});

test('FP10-09: Unified roll material swap resets cropRect, preserves geometry, and swaps width/length on 90/270 rotation', () => {
  const initial = createInitialRollGalleryState(5);
  const roll0 = {
    ...initial.rolls[0],
    heightM: 4.5,
    diameterCm: 56,
    wrapStartAngleDeg: 35,
    cropRect: { x: 0.2, y: 0.25, width: 0.5, height: 0.4 },
  };

  // Swap to a 2:1 rectangular design (800x400) via unified material pipeline
  const swapped2to1 = applyMaterialSourceToRoll(roll0, {
    name: 'موج مستطيل 2:1',
    imageUrl: '/assets/aistudio/_______05_b1d9631e.png',
    catalogItemId: 'cat-rect',
    naturalWidth: 800,
    naturalHeight: 400,
  });

  // Crop is cleared to full bounds while placement/roll sizing stays intact
  assert.equal(swapped2to1.cropRect, undefined);
  assert.deepEqual(normalizeCropRect(swapped2to1.cropRect), { x: 0, y: 0, width: 1, height: 1 });
  assert.equal(swapped2to1.heightM, 4.5);
  assert.equal(swapped2to1.diameterCm, 56);
  assert.equal(swapped2to1.wrapStartAngleDeg, 35);
  assert.equal(swapped2to1.id, roll0.id);

  // At 0 deg, effective repeat preserves 2:1 natural aspect ratio (200 x 100 cm)
  const uv0 = computeRollUvMetrics(swapped2to1);
  assert.equal(uv0.repeatWidthCmDisplay, 200);
  assert.equal(uv0.repeatLengthCmDisplay, 100);

  // Rotate 90 deg -> swaps effective width & length cleanly (100 x 200 cm)
  const rotated90 = applyRollOrientationUpdate(swapped2to1, 90);
  const uv90 = computeRollUvMetrics(rotated90);
  assert.equal(uv90.repeatWidthCmDisplay, 100);
  assert.equal(uv90.repeatLengthCmDisplay, 200);
  assert.equal(uv90.verticalRepeats, 2.25); // 4.5m / 2.0m

  // Rotate 270 deg -> also swaps effective width & length cleanly
  const rotated270 = applyRollOrientationUpdate(swapped2to1, 270);
  const uv270 = computeRollUvMetrics(rotated270);
  assert.equal(uv270.repeatWidthCmDisplay, 100);
  assert.equal(uv270.repeatLengthCmDisplay, 200);

  // Crop a 1:1 region out of the 800x400 design (width: 0.5, height: 1.0 => 400x400)
  const croppedSquare = applyRollCropUpdate(swapped2to1, { x: 0.25, y: 0, width: 0.5, height: 1 }, 800, 400);
  const uvCrop = computeRollUvMetrics(croppedSquare);
  assert.equal(uvCrop.repeatWidthCmDisplay, uvCrop.repeatLengthCmDisplay);

  // Replacing cropped material resets crop back to full image & derives new aspect ratio
  const replacedAfterCrop = applyMaterialSourceToRoll(croppedSquare, {
    name: 'تصميم 3:2',
    imageUrl: '/assets/aistudio/_______02_59e1d506.png',
    naturalWidth: 900,
    naturalHeight: 600,
  });
  assert.equal(replacedAfterCrop.cropRect, undefined);
  const uvReplaced = computeRollUvMetrics(replacedAfterCrop);
  assert.equal(
    Math.round((uvReplaced.repeatWidthCmDisplay / uvReplaced.repeatLengthCmDisplay) * 100) / 100,
    1.5,
  );
});

test('FP10-10: Backup v2 preserves showSideDecorRolls & neutralLighting and rejects non-boolean values', () => {
  const validStudio = createInitialStudioState();
  const g = {
    ...createInitialRollGalleryState(5),
    showSideDecorRolls: false,
    neutralLighting: true,
  };
  const validJson = JSON.stringify(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: [],
      customScenes: [],
      schedules: [],
      studio: validStudio,
      gallery: g,
    }),
  );
  const parsed = parseAndValidateBackup(validJson);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.envelope?.data.gallery?.showSideDecorRolls, false);
  assert.equal(parsed.envelope?.data.gallery?.neutralLighting, true);

  const invalidFlagJson = JSON.stringify(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: [],
      customScenes: [],
      schedules: [],
      studio: validStudio,
      gallery: {
        ...g,
        showSideDecorRolls: 'yes' as unknown as boolean,
      },
    }),
  );
  assert.equal(parseAndValidateBackup(invalidFlagJson).ok, false);
});

test('FP10-11: Showroom floor carpet repeat syncs with selected roll scale, count, and rotation, and persists in backups', async () => {
  const { computeShowroomFloorUvRepeat } = await import('../src/engines/gallery/rollGalleryMath');
  const initial = createInitialRollGalleryState(5);
  const r0 = {
    ...initial.rolls[0],
    heightM: 4,
    scaleMode: 'repeat_count' as const,
    repeatCountVertical: 4,
    repeatWidthCm: 100,
    repeatLengthCm: 100,
    aspectLocked: true,
    orientationDeg: 0 as const,
  };

  // 1:1 roll at 100x100cm repeat across 52x38m showroom floor -> 52 x 38 repeats
  const uvFloor1 = computeShowroomFloorUvRepeat(r0, 52, 38);
  assert.equal(uvFloor1.repeatX, 52);
  assert.equal(uvFloor1.repeatY, 38);

  // Doubling vertical repeat count to 8 shrinks unit to 50x50cm -> 104 x 76 repeats
  const r8 = applyRollRepeatUpdate(r0, { repeatCountVertical: 8 });
  const uvFloor8 = computeShowroomFloorUvRepeat(r8, 52, 38);
  assert.equal(uvFloor8.repeatX, 104);
  assert.equal(uvFloor8.repeatY, 76);

  // 2:1 material (200x100cm) rotated 90 deg swaps to 100x200cm -> 52 x 19 repeats on floor
  const rectRoll = applyMaterialSourceToRoll(r0, {
    name: '2:1 Carpet',
    imageUrl: '/assets/aistudio/_______05_b1d9631e.png',
    naturalWidth: 800,
    naturalHeight: 400,
  });
  const rect0 = computeShowroomFloorUvRepeat(rectRoll, 52, 38);
  assert.equal(rect0.repeatX, 26);
  assert.equal(rect0.repeatY, 38);

  const rect90 = applyRollOrientationUpdate(rectRoll, 90);
  const uvFloor90 = computeShowroomFloorUvRepeat(rect90, 52, 38);
  assert.equal(uvFloor90.repeatX, 52);
  assert.equal(uvFloor90.repeatY, 19);

  // Backup round-trip + invalid type guard
  const validStudio = createInitialStudioState();
  const withFloorOn = { ...initial, carpetFloorFromSelectedRoll: true };
  const validJson = JSON.stringify(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: [],
      customScenes: [],
      schedules: [],
      studio: validStudio,
      gallery: withFloorOn,
    }),
  );
  const parsed = parseAndValidateBackup(validJson);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.envelope?.data.gallery?.carpetFloorFromSelectedRoll, true);

  const invalidJson = JSON.stringify(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: [],
      customScenes: [],
      schedules: [],
      studio: validStudio,
      gallery: { ...withFloorOn, carpetFloorFromSelectedRoll: 'bad' as unknown as boolean },
    }),
  );
  assert.equal(parseAndValidateBackup(invalidJson).ok, false);
});

test('FP12-01: Single area rug metric sizing supports unconstrained dimensions (1x0.8, 3x4, 5x6 overflow) and all 6 shapes', async () => {
  const {
    checkRugInsideFloorAndClear,
    computeRugPerimeterM,
    computeRugSingleAreaM2,
    computeCoverageUnionStats,
  } = await import('../src/engines/areaRug/rugGeometry');
  const { createDefaultAreaRugItem } = await import('../src/engines/areaRug/rugPlacement');

  const studio = createInitialStudioState();
  const layer = studio.layerA;

  // Small 1.0 x 0.8 m rug in 6 x 4 m room
  const smallRug = createDefaultAreaRugItem(layer, { lengthM: 1.0, widthM: 0.8, shape: 'rect' });
  assert.equal(computeRugSingleAreaM2(smallRug.shape, smallRug.lengthM, smallRug.widthM), 0.8);
  assert.equal(computeRugPerimeterM(smallRug.shape, smallRug.lengthM, smallRug.widthM), 3.6);
  const smallStats = computeCoverageUnionStats([smallRug], {
    roomShape: 'rect',
    roomLengthM: 6,
    roomWidthM: 4,
    cutLengthM: 0,
    cutWidthM: 0,
  });
  assert.equal(smallStats.soldAreaM2, 0.8);
  assert.equal(smallStats.coveredUnionAreaM2, 0.8);
  assert.equal(smallStats.hasOverflow, false);

  // Oversized 5 x 6 m rug inside 6 x 4 m room -> width exceeds room (6 > 4) and triggers overflow warning flag
  const overflowRug = createDefaultAreaRugItem(layer, { lengthM: 5, widthM: 6, shape: 'rect' });
  const overflowCheck = checkRugInsideFloorAndClear(overflowRug, {
    roomShape: 'rect',
    roomLengthM: 6,
    roomWidthM: 4,
    cutLengthM: 0,
    cutWidthM: 0,
  });
  assert.equal(overflowCheck.exceedsRoom, true);
  assert.equal(overflowCheck.fitsInsideRoom, false);

  // Square, round, oval, runner, free_alpha exact math
  assert.equal(computeRugSingleAreaM2('square', 2.5, 9.9), 6.25);
  assert.equal(computeRugPerimeterM('square', 2.5, 9.9), 10);
  assert.equal(Math.round(computeRugSingleAreaM2('round', 2.0, 2.0) * 10000) / 10000, Math.round(Math.PI * 10000) / 10000);
  assert.equal(Math.round(computeRugSingleAreaM2('oval', 3.0, 2.0) * 10000) / 10000, Math.round(Math.PI * 1.5 * 10000) / 10000);
  assert.equal(computeRugSingleAreaM2('runner', 4.0, 0.8), 3.2);
  assert.equal(computeRugSingleAreaM2('free_alpha', 3.0, 2.0), 6.0);
});

test('FP12-02: Rug footprint transforms accurately under rotation (0/45/90), skew, and free_quad offsets', async () => {
  const {
    getRugFloorUvQuad,
    getRugFootprintCornersMeters,
    isPointInRugMeters,
  } = await import('../src/engines/areaRug/rugGeometry');
  const { createDefaultAreaRugItem } = await import('../src/engines/areaRug/rugPlacement');

  const studio = createInitialStudioState();
  const rug = createDefaultAreaRugItem(studio.layerA, {
    shape: 'rect',
    widthM: 2.0,
    lengthM: 4.0,
    centerXNorm: 0.5,
    centerYNorm: 0.5,
    rotationDeg: 90,
  });

  // Inside 8 x 6 m room, center is (4, 3). At 90 deg rotation, lengthM=4 spans X [2..6], widthM=2 spans Y [2..4]
  const corners = getRugFootprintCornersMeters(rug, 8, 6);
  const xs = corners.map((c) => Math.round(c.x * 1000) / 1000);
  const ys = corners.map((c) => Math.round(c.y * 1000) / 1000);
  assert.equal(Math.min(...xs), 2);
  assert.equal(Math.max(...xs), 6);
  assert.equal(Math.min(...ys), 2);
  assert.equal(Math.max(...ys), 4);

  // Hit-testing rotated rect & round shape
  assert.equal(isPointInRugMeters(5.8, 3.0, rug, 8, 6), true);
  assert.equal(isPointInRugMeters(4.0, 4.5, rug, 8, 6), false);

  const roundRug = { ...rug, shape: 'round' as const, lengthM: 2.0, widthM: 2.0, rotationDeg: 45 };
  assert.equal(isPointInRugMeters(4.0, 3.0, roundRug, 8, 6), true);
  assert.equal(isPointInRugMeters(4.95, 3.95, roundRug, 8, 6), false); // outside radius 1.0 diagonally (sqrt(0.95^2+0.95^2)=1.34)

  // free_quad corner offset adjusts floor UV corner
  const quadRug = {
    ...rug,
    rotationDeg: 0,
    perspectiveMode: 'free_quad' as const,
    perspectiveQuadOffset: [
      { x: 0.05, y: 0.02 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ] as [
      { x: number; y: number },
      { x: number; y: number },
      { x: number; y: number },
      { x: number; y: number },
    ],
  };
  const baseUv = getRugFloorUvQuad({ ...rug, rotationDeg: 0, perspectiveMode: 'floor_aligned' }, 8, 6);
  const freeUv = getRugFloorUvQuad(quadRug, 8, 6);
  assert.equal(Math.round((freeUv[0].x - baseUv[0].x) * 1000) / 1000, 0.05);
  assert.equal(Math.round((freeUv[0].y - baseUv[0].y) * 1000) / 1000, 0.02);
});

test('FP12-03: Projective perspective rectification maps skewed source quad + crop margins to clean flat output', async () => {
  const { warpRgbaProjective } = await import('../src/engines/areaRug/rugGeometry');

  // Create synthetic 64x64 image with a bright white square inside an angled inner trapezoid [0.25..0.75]
  const W = 64;
  const H = 64;
  const src = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const inCenter = x >= 20 && x <= 44 && y >= 20 && y <= 44;
      src[i] = inCenter ? 240 : 15;
      src[i + 1] = inCenter ? 180 : 15;
      src[i + 2] = inCenter ? 60 : 15;
      src[i + 3] = 255;
    }
  }

  // Rectify the inner region [20..44] back to full 32x32 output
  const q: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] = [
    { x: 22 / 63, y: 22 / 63 },
    { x: 42 / 63, y: 22 / 63 },
    { x: 42 / 63, y: 42 / 63 },
    { x: 22 / 63, y: 42 / 63 },
  ];
  const out = warpRgbaProjective(src, W, H, 32, 32, q, { top: 0.05, right: 0.05, bottom: 0.05, left: 0.05 });
  assert.ok(out);
  assert.equal(out!.length, 32 * 32 * 4);
  // Top-left and center pixels of rectified output should all be inside the bright center rug region
  assert.ok(out![0] >= 220);
  const midIdx = (16 * 32 + 16) * 4;
  assert.ok(out![midIdx] >= 230);
});

test('FP12-04: Multi-rug overlapping layout computes exact union floor coverage without double-counting', async () => {
  const { computeCoverageUnionStats } = await import('../src/engines/areaRug/rugGeometry');
  const { createDefaultAreaRugItem } = await import('../src/engines/areaRug/rugPlacement');

  const layer = createInitialStudioState().layerA;
  // Room 6 x 4 m = 24 m². Place two identical 3 x 2 m rugs stacked at exact same center -> sold 12 m², union 6 m²!
  const rug1 = createDefaultAreaRugItem(layer, { id: 'r1', widthM: 3, lengthM: 2, centerXNorm: 0.5, centerYNorm: 0.5 });
  const rug2 = createDefaultAreaRugItem(layer, { id: 'r2', widthM: 3, lengthM: 2, centerXNorm: 0.5, centerYNorm: 0.5 });
  const stats = computeCoverageUnionStats([rug1, rug2], {
    roomShape: 'rect',
    roomLengthM: 6,
    roomWidthM: 4,
    cutLengthM: 0,
    cutWidthM: 0,
  });
  assert.equal(stats.totalPieces, 2);
  assert.equal(stats.soldAreaM2, 12);
  assert.equal(stats.hasOverlap, true);
  assert.ok(Math.abs(stats.coveredUnionAreaM2 - 6) < 0.25);
  assert.ok(Math.abs(stats.overlapAreaM2 - 6) < 0.25);
  assert.ok(stats.coveredUnionAreaM2 <= stats.roomNetAreaM2);
});

test('FP12-05: Multi-rug alignment, distribution, and duplication helpers behave deterministically', async () => {
  const { alignRugInRoom, distributeRugsEvenly, duplicateRugItem, centerRugInRoom } = await import(
    '../src/engines/areaRug/rugPlacement'
  );
  const { createDefaultAreaRugItem } = await import('../src/engines/areaRug/rugPlacement');

  const layer = createInitialStudioState().layerA;
  const r1 = createDefaultAreaRugItem(layer, { id: 'a', widthM: 1, lengthM: 1, centerXNorm: 0.1, centerYNorm: 0.5 });
  const r2 = createDefaultAreaRugItem(layer, { id: 'b', widthM: 1, lengthM: 1, centerXNorm: 0.2, centerYNorm: 0.5 });
  const r3 = createDefaultAreaRugItem(layer, { id: 'c', widthM: 1, lengthM: 1, centerXNorm: 0.9, centerYNorm: 0.5 });

  const dist = distributeRugsEvenly([r1, r2, r3], 'horizontal');
  assert.equal(Math.round(dist[1].centerXNorm * 100) / 100, 0.5);

  const alignedLeft = alignRugInRoom(r3, 'left', 10, 8, 0.5);
  // center = (0.5 + 1.0 / 2) / 10 = 0.1
  assert.equal(Math.round(alignedLeft.centerXNorm * 1000) / 1000, 0.1);

  const centered = centerRugInRoom(alignedLeft);
  assert.equal(centered.centerXNorm, 0.5);
  assert.equal(centered.centerYNorm, 0.5);

  const dup = duplicateRugItem(r1, [r1, r2, r3]);
  assert.notEqual(dup.id, r1.id);
  assert.ok(dup.zIndex > 1);
});

test('FP12-06: Hall auto-layout calculates exact non-clipped rug grid (12x10m hall, 2x1.5m rug, 0.2m gap, 0.3m margins -> 25 pcs)', async () => {
  const { computeMaxRugsFittingSpan, generateHallRugLayout } = await import('../src/engines/areaRug/rugLayoutEngine');
  const { createDefaultHallConfig } = await import('../src/engines/areaRug/rugPlacement');

  // Available width = 10 - 0.3 - 0.3 = 9.4m. floor((9.4 + 0.2) / (1.5 + 0.2)) = floor(9.6 / 1.7) = 5
  // Available length = 12 - 0.3 - 0.3 = 11.4m. floor((11.4 + 0.2) / (2.0 + 0.2)) = floor(11.6 / 2.2) = 5
  assert.equal(computeMaxRugsFittingSpan(9.4, 1.5, 0.2), 5);
  assert.equal(computeMaxRugsFittingSpan(11.4, 2.0, 0.2), 5);

  const hallConfig = {
    ...createDefaultHallConfig(),
    pattern: 'grid' as const,
    rugLengthM: 2.0,
    rugWidthM: 1.5,
    gapX_M: 0.2,
    gapY_M: 0.2,
    marginFrontM: 0.3,
    marginBackM: 0.3,
    marginLeftM: 0.3,
    marginRightM: 0.3,
  };
  const layer = createInitialStudioState().layerA;
  const res = generateHallRugLayout(
    hallConfig,
    { roomShape: 'rect', roomLengthM: 12, roomWidthM: 10, cutLengthM: 0, cutWidthM: 0 },
    layer,
  );
  assert.equal(res.cols, 5);
  assert.equal(res.rows, 5);
  assert.equal(res.totalPieces, 25);
  assert.equal(res.coveredAreaM2, 75);
  assert.equal(res.coveragePct, 62.5);
  assert.equal(res.remainingAreaM2, 45);
});

test('FP12-07: Hall patterns (center_aisle, alternating A/B, exclusionZones, L-shape clipping) & 0 vs 90 orientation comparison', async () => {
  const { compareHallOrientations, generateHallRugLayout } = await import('../src/engines/areaRug/rugLayoutEngine');
  const { createDefaultHallConfig } = await import('../src/engines/areaRug/rugPlacement');

  const layer = createInitialStudioState().layerA;

  // Center aisle removes center corridor cleanly
  const aisleCfg = {
    ...createDefaultHallConfig(),
    pattern: 'center_aisle' as const,
    centerAisleWidthM: 2.0,
    rugWidthM: 1.5,
    rugLengthM: 2.0,
    gapX_M: 0.2,
    gapY_M: 0.2,
  };
  const aisleRes = generateHallRugLayout(
    aisleCfg,
    { roomShape: 'rect', roomLengthM: 12, roomWidthM: 10, cutLengthM: 0, cutWidthM: 0 },
    layer,
  );
  assert.ok(aisleRes.totalPieces > 0 && aisleRes.totalPieces < 25);
  // Ensure no rug intersects the central 2m corridor [4..6m] in X
  for (const r of aisleRes.rugs) {
    const cxM = r.centerXNorm * 10;
    assert.ok(Math.abs(cxM - 5) >= 1.0 + r.widthM / 2 - 0.01);
  }

  // Alternating design A / B + exclusion zone drops colliding rug(s)
  const altCfg = {
    ...createDefaultHallConfig(),
    pattern: 'alternating' as const,
    altCatalogItemId: 'alt-id',
    altTextureUrl: '/assets/aistudio/_______02_59e1d506.png',
    altName: 'بديل ذهبي',
    exclusionZones: [{ id: 'col-1', label: 'عمود أوسط', xNorm: 0.5, yNorm: 0.5, widthM: 1.2, lengthM: 1.2 }],
  };
  const altRes = generateHallRugLayout(
    altCfg,
    { roomShape: 'rect', roomLengthM: 12, roomWidthM: 10, cutLengthM: 0, cutWidthM: 0 },
    layer,
  );
  assert.ok(altRes.rejectedByBoundaryOrObstacle >= 1);
  assert.ok(altRes.rugs.some((r) => r.designGroup === 'A'));
  assert.ok(altRes.rugs.some((r) => r.designGroup === 'B'));

  // 0 deg vs 90 deg comparison selects higher-capacity orientation cleanly
  const asymCfg = {
    ...createDefaultHallConfig(),
    rugLengthM: 3.0,
    rugWidthM: 1.2,
    gapX_M: 0.1,
    gapY_M: 0.1,
    marginFrontM: 0.1,
    marginBackM: 0.1,
    marginLeftM: 0.1,
    marginRightM: 0.1,
  };
  const cmp = compareHallOrientations(
    asymCfg,
    { roomShape: 'rect', roomLengthM: 6.4, roomWidthM: 4.0, cutLengthM: 0, cutWidthM: 0 },
    layer,
  );
  // 0 deg: W=4.0 avail 3.8 -> 1.2 fits 2 cols? (3.8+0.1)/1.3 = 3 cols; L=6.4 avail 6.2 -> 3.0 fits 2 rows => 6 pcs
  // 90 deg: W=3.8 -> 3.0 fits 1 col; L=6.2 -> 1.2 fits 4 rows => 4 pcs
  assert.equal(cmp.deg0.totalPieces, 6);
  assert.equal(cmp.deg90.totalPieces, 4);
  assert.equal(cmp.recommendedDeg, 0);
});

test('FP12-08: Area rug calculator & unified project support per_m2 / per_piece pricing & reference room coverage', () => {
  const rooms: RoomInput[] = [
    {
      id: 'rug-grp-1',
      name: 'سجادة المجلس',
      shape: 'rect',
      lengthM: 3.0,
      widthM: 2.0,
      cutLengthM: 0,
      cutWidthM: 0,
      flooringSystem: 'area_rug',
      rugShape: 'rect',
      quantity: 2,
      pricingMode: 'per_piece',
      piecePrice: 950,
      referenceRoomLengthM: 6.0,
      referenceRoomWidthM: 5.0,
      referenceRoomAreaM2: 30,
      coveredUnionAreaM2: 12,
      status: 'قيد الانتظار',
    },
  ];
  const cfg: ProjectRecord['config'] = {
    rollWidthM: 4,
    rollLengthM: 25,
    allowAutoRotate: false,
    patternRepeatM: 0,
    cuttingAllowanceM: 0,
    materialPricePerM2: 120,
    underlayPricePerM2: 0,
    installPricePerM2: 0,
    transportCost: 0,
    discountAmount: 0,
    vatRatePct: 15,
    flooringSystem: 'area_rug',
    rugFinishingType: 'none',
    rugFinishingRatePerM: 0,
  };
  const areaRes = calculateAreaRugSystem(rooms, cfg);
  assert.equal(areaRes.isValid, true);
  assert.equal(areaRes.totalPieces, 2);
  assert.equal(areaRes.totalNetAreaM2, 12);
  assert.equal(areaRes.totalMaterialCostOverride, 1900);
  assert.equal(areaRes.referenceRoomAreaM2, 30);
  assert.equal(areaRes.coveredUnionAreaM2, 12);
  assert.equal(areaRes.coveragePct, 40);

  const proj: ProjectRecord = {
    id: 'p-rug-fp12',
    name: 'اختبار قطع',
    clientName: 'عميل',
    clientPhone: '',
    status: 'مسودة',
    notes: '',
    config: cfg,
    rooms,
    pieceStatuses: {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const unified = calculateProjectUnified(proj);
  assert.equal(unified.pricing.materialCost, 1900);
  assert.equal(unified.pricing.vatAmount, 285);
  assert.equal(unified.pricing.grandTotal, 2185);
  assert.equal(unified.trackableUnits.length, 2);
  assert.equal(unified.trackableUnits[0].unitKind, 'area_rug');
  assert.equal(unified.trackableUnits[1].unitKind, 'area_rug');

  // Verify per_m2 mode also works seamlessly using materialPricePerM2 * area
  const perM2Room: RoomInput = {
    ...rooms[0],
    pricingMode: 'per_m2',
    materialPricePerM2: 150,
  };
  const m2Res = calculateAreaRugSystem([perM2Room], cfg);
  assert.equal(m2Res.totalMaterialCostOverride, 1800);
});

test('FP12-09: Studio undo/redo history preserves areaRugLayout deep state (rugs, quads, cropMargins, exclusionZones)', async () => {
  const { createInitialAreaRugLayout } = await import('../src/engines/areaRug/rugPlacement');
  const initial = createInitialStudioState();
  const layout0 = createInitialAreaRugLayout(initial.layerA);
  const s0 = { ...initial, areaRugLayout: layout0 };

  let stack = createInitialStudioHistory(s0);

  const s1 = {
    ...s0,
    areaRugLayout: {
      ...layout0,
      mode: 'hall' as const,
      rugs: [
        {
          ...layout0.rugs[0],
          lengthM: 3.5,
          widthM: 2.5,
          rotationDeg: 45,
          rectifyQuad: [
            { x: 0.1, y: 0.1 },
            { x: 0.9, y: 0.1 },
            { x: 0.9, y: 0.9 },
            { x: 0.1, y: 0.9 },
          ] as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }],
        },
      ],
      hallConfig: {
        ...layout0.hallConfig,
        exclusionZones: [{ id: 'ez-1', label: 'منصة', xNorm: 0.5, yNorm: 0.2, widthM: 2, lengthM: 1.5 }],
      },
    },
  };
  stack = pushStudioHistory(stack, s1);

  const undone = stepStudioHistory(stack, s1, -1);
  assert.ok(undone);
  assert.equal(undone!.state.areaRugLayout?.mode, 'single');
  assert.equal(undone!.state.areaRugLayout?.rugs[0].rotationDeg, 0);
  assert.equal(undone!.state.areaRugLayout?.hallConfig.exclusionZones.length, 0);

  const redone = stepStudioHistory(undone!.stack, undone!.state, 1);
  assert.ok(redone);
  assert.equal(redone!.state.areaRugLayout?.mode, 'hall');
  assert.equal(redone!.state.areaRugLayout?.rugs[0].rotationDeg, 45);
  assert.equal(redone!.state.areaRugLayout?.hallConfig.exclusionZones.length, 1);
});

test('FP12-10: Backup v2 round-trips FP12 areaRugLayout & room coverage fields while remaining backward-compatible with legacy backups', async () => {
  const { createInitialAreaRugLayout } = await import('../src/engines/areaRug/rugPlacement');
  const studio = createInitialStudioState();
  const layout = createInitialAreaRugLayout(studio.layerA);
  layout.mode = 'multi';
  layout.viewMode = 'side_by_side';
  layout.rugs[0] = {
    ...layout.rugs[0],
    shape: 'runner',
    lengthM: 4.5,
    widthM: 0.9,
    pricingMode: 'per_piece',
    piecePrice: 780,
    fringeEnabled: true,
    neutralColorPreview: true,
  };
  layout.hallConfig.exclusionZones.push({
    id: 'z-1',
    label: 'عمود',
    xNorm: 0.5,
    yNorm: 0.5,
    widthM: 0.8,
    lengthM: 0.8,
  });

  const studioWithLayout = { ...studio, areaRugLayout: layout };
  const json = JSON.stringify(
    buildBackupEnvelope({
      projects: [
        {
          id: 'p-fp12-bk',
          name: 'مشروع قطع',
          clientName: 'خالد',
          clientPhone: '',
          status: 'مسودة',
          notes: '',
          config: {
            rollWidthM: 4,
            rollLengthM: 25,
            allowAutoRotate: false,
            patternRepeatM: 0,
            cuttingAllowanceM: 0,
            materialPricePerM2: 100,
            underlayPricePerM2: 0,
            installPricePerM2: 0,
            transportCost: 0,
            discountAmount: 0,
            vatRatePct: 15,
            flooringSystem: 'area_rug',
          },
          rooms: [
            {
              id: 'r-1',
              name: 'مشاية 0.9×4.5',
              shape: 'rect',
              lengthM: 4.5,
              widthM: 0.9,
              cutLengthM: 0,
              cutWidthM: 0,
              flooringSystem: 'area_rug',
              rugShape: 'runner',
              quantity: 2,
              pricingMode: 'per_piece',
              piecePrice: 780,
              referenceRoomLengthM: 8,
              referenceRoomWidthM: 5,
              referenceRoomAreaM2: 40,
              coveredUnionAreaM2: 8.1,
              sourceRugIds: ['rug-primary-1'],
              status: 'قيد الانتظار',
            },
          ],
          pieceStatuses: {},
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      activeProjectId: 'p-fp12-bk',
      catalog: [
        {
          ...SEED_CATALOG[0],
          pricingMode: 'per_piece',
          piecePrice: 900,
          defaultRugLengthM: 3,
          defaultRugWidthM: 2,
          defaultRugShape: 'oval',
        },
      ],
      customScenes: [],
      schedules: [],
      studio: studioWithLayout,
    }),
  );

  const parsed = parseAndValidateBackup(json);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.envelope?.data.studio.areaRugLayout?.mode, 'multi');
  assert.equal(parsed.envelope?.data.studio.areaRugLayout?.rugs[0].shape, 'runner');
  assert.equal(parsed.envelope?.data.studio.areaRugLayout?.hallConfig.exclusionZones.length, 1);
  assert.equal(parsed.envelope?.data.projects[0].rooms[0].coveredUnionAreaM2, 8.1);
  assert.equal(parsed.envelope?.data.catalog[0].defaultRugShape, 'oval');

  // Legacy v2 studio without areaRugLayout must still validate cleanly
  const legacyParsed = validateStudioState(studio);
  assert.ok(legacyParsed);
  assert.equal(legacyParsed!.areaRugLayout, undefined);
});

test('FP12-11: Backup validator strictly rejects invalid rug shapes, modes, and negative pricing', async () => {
  const { createInitialAreaRugLayout } = await import('../src/engines/areaRug/rugPlacement');
  const studio = createInitialStudioState();
  const layout = createInitialAreaRugLayout(studio.layerA);
  const badStudio = {
    ...studio,
    areaRugLayout: {
      ...layout,
      mode: 'unknown_mode' as unknown as 'single',
    },
  };
  assert.equal(validateStudioState(badStudio), null);

  const badShapeStudio = {
    ...studio,
    areaRugLayout: {
      ...layout,
      rugs: [{ ...layout.rugs[0], shape: 'hexagon' as unknown as 'rect' }],
    },
  };
  assert.equal(validateStudioState(badShapeStudio), null);
});

// ═══════════════════════════════════════════════════════════════════════════
// FP13 — Studio State Corrections & Professional Plain Carpet System Tests
// ═══════════════════════════════════════════════════════════════════════════

test('FP13-01: Unified effective active side rules across all 4 CompareModes & non-destructive layerB/areaRugLayoutB preservation', async () => {
  const {
    canEditSecondarySide,
    resolveEffectiveLayerKey,
    resolveEffectiveStudioLayer,
    resolveEffectiveStudioSide,
  } = await import('../src/engines/studio/studioSide');
  const { createInitialAreaRugLayout, resolveEffectiveAreaRugLayout } = await import(
    '../src/engines/areaRug/rugPlacement'
  );

  assert.equal(canEditSecondarySide('single'), false);
  assert.equal(canEditSecondarySide('before_after'), false);
  assert.equal(canEditSecondarySide('two_models'), true);
  assert.equal(canEditSecondarySide('side_by_side'), true);

  const base = createInitialStudioState();
  const layoutA = createInitialAreaRugLayout({ ...base.layerA, name: 'سجادة A', textureUrl: '/assets/a.png' });
  const layoutB = createInitialAreaRugLayout({ ...base.layerB, name: 'سجادة B', textureUrl: '/assets/b.png' });
  layoutA.rugs[0].id = 'rug-a-only';
  layoutB.rugs[0].id = 'rug-b-only';

  const stSingle = {
    ...base,
    compareMode: 'single' as const,
    activeSide: 'B' as const, // stale B while in single mode
    layerA: { ...base.layerA, name: 'A-primary' },
    layerB: { ...base.layerB, name: 'B-preserved' },
    areaRugLayout: layoutA,
    areaRugLayoutB: layoutB,
  };
  assert.equal(resolveEffectiveStudioSide(stSingle), 'A');
  assert.equal(resolveEffectiveLayerKey(stSingle), 'layerA');
  assert.equal(resolveEffectiveStudioLayer(stSingle).name, 'A-primary');
  assert.equal(resolveEffectiveAreaRugLayout(stSingle).rugs[0].id, 'rug-a-only');
  // B remains untouched in state
  assert.equal(stSingle.layerB.name, 'B-preserved');
  assert.equal(stSingle.areaRugLayoutB?.rugs[0].id, 'rug-b-only');

  const stBeforeAfter = { ...stSingle, compareMode: 'before_after' as const };
  assert.equal(resolveEffectiveStudioSide(stBeforeAfter), 'A');
  assert.equal(resolveEffectiveAreaRugLayout(stBeforeAfter).rugs[0].id, 'rug-a-only');

  const stTwoModels = { ...stSingle, compareMode: 'two_models' as const };
  assert.equal(resolveEffectiveStudioSide(stTwoModels), 'B');
  assert.equal(resolveEffectiveLayerKey(stTwoModels), 'layerB');
  assert.equal(resolveEffectiveStudioLayer(stTwoModels).name, 'B-preserved');
  assert.equal(resolveEffectiveAreaRugLayout(stTwoModels).rugs[0].id, 'rug-b-only');

  const stSideBySide = { ...stSingle, compareMode: 'side_by_side' as const };
  assert.equal(resolveEffectiveStudioSide(stSideBySide), 'B');
  assert.equal(resolveEffectiveAreaRugLayout(stSideBySide).rugs[0].id, 'rug-b-only');
  // Explicit side override still accesses A cleanly
  assert.equal(resolveEffectiveAreaRugLayout(stSideBySide, 'A').rugs[0].id, 'rug-a-only');
});

test('FP13-02: Hall layout inherits selected rug dims & properties (20x12m room + 4x3m rug + 0 gaps/margins -> 20 pcs, 240 m², 100%)', async () => {
  const {
    createDefaultAreaRugItem,
    createDefaultHallConfig,
    inheritRugIntoHallConfig,
  } = await import('../src/engines/areaRug/rugPlacement');
  const { generateHallRugLayout } = await import('../src/engines/areaRug/rugLayoutEngine');

  const layer = createInitialStudioState().layerA;
  const quad: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] = [
    { x: 0.05, y: 0.04 },
    { x: 0.96, y: 0.03 },
    { x: 0.95, y: 0.96 },
    { x: 0.04, y: 0.95 },
  ];
  const selectedRug = createDefaultAreaRugItem(layer, {
    id: 'rug-hero',
    name: 'سجادة ملكية 4×3',
    catalogItemId: 'cat-royal',
    textureUrl: '/assets/textures/royal.jpg',
    lengthM: 4,
    widthM: 3,
    shape: 'rect',
    rotationDeg: 0,
    aspectLocked: true,
    pricingMode: 'per_piece',
    piecePrice: 1250,
    pricePerM2: 140,
    rectifyQuad: quad,
    cropMargins: { top: 0.02, right: 0.03, bottom: 0.02, left: 0.03 },
    fringeEnabled: true,
    neutralColorPreview: true,
  });

  // Case A: zero gaps/margins -> exact 20 rugs, 240 m², 100% coverage
  const zeroHall = {
    ...createDefaultHallConfig(),
    pattern: 'grid' as const,
    gapX_M: 0,
    gapY_M: 0,
    marginFrontM: 0,
    marginBackM: 0,
    marginLeftM: 0,
    marginRightM: 0,
  };
  const inheritedBoth = inheritRugIntoHallConfig(zeroHall, selectedRug, {
    includeDimensions: true,
    includeDesign: true,
  });
  const res = generateHallRugLayout(
    inheritedBoth,
    { roomShape: 'rect', roomLengthM: 20, roomWidthM: 12, cutLengthM: 0, cutWidthM: 0 },
    layer,
  );
  assert.equal(res.totalPieces, 20);
  assert.equal(res.coveredAreaM2, 240);
  assert.equal(res.coveragePct, 100);
  assert.equal(res.rugs[0].catalogItemId, 'cat-royal');
  assert.equal(res.rugs[0].piecePrice, 1250);
  assert.equal(res.rugs[0].pricingMode, 'per_piece');
  assert.deepEqual(res.rugs[0].cropMargins, selectedRug.cropMargins);
  assert.deepEqual(res.rugs[0].rectifyQuad, quad);
  assert.equal(res.rugs[0].fringeEnabled, true);
  assert.equal(res.rugs[0].neutralColorPreview, true);

  // Case B: explicit inherit dims preserves user-customized gaps, margins, aisles & exclusion zones
  const customHall = {
    ...createDefaultHallConfig(),
    hallCustomized: true,
    gapX_M: 0.5,
    gapY_M: 0.4,
    marginFrontM: 0.6,
    marginBackM: 0.6,
    marginLeftM: 0.5,
    marginRightM: 0.5,
    centerAisleWidthM: 1.8,
    exclusionZones: [{ id: 'col-a', label: 'عمود', xNorm: 0.5, yNorm: 0.5, widthM: 1, lengthM: 1 }],
  };
  const inheritedDimsOnly = inheritRugIntoHallConfig(customHall, selectedRug, {
    includeDimensions: true,
    includeDesign: false,
  });
  assert.equal(inheritedDimsOnly.rugLengthM, 4);
  assert.equal(inheritedDimsOnly.rugWidthM, 3);
  assert.equal(inheritedDimsOnly.inheritedAspectLocked, true);
  assert.equal(inheritedDimsOnly.gapX_M, 0.5);
  assert.equal(inheritedDimsOnly.gapY_M, 0.4);
  assert.equal(inheritedDimsOnly.marginFrontM, 0.6);
  assert.equal(inheritedDimsOnly.centerAisleWidthM, 1.8);
  assert.equal(inheritedDimsOnly.exclusionZones.length, 1);
  assert.equal(inheritedDimsOnly.inheritedTextureUrl, undefined);
});

test('FP13-03: Plain carpet config defaults, pile angle resolution, and rgbToHex formatting', async () => {
  const {
    createDefaultPlainCarpetConfig,
    resolvePlainCarpetPileAngleDeg,
    rgbToHex,
  } = await import('../src/engines/visualization/plainCarpetRenderer');

  const def = createDefaultPlainCarpetConfig();
  assert.equal(def.stretchMode, 'texture_preserving');
  assert.equal(def.stretchFit, 'cover');
  assert.equal(def.colorFidelityMode, 'original_color');
  assert.equal(def.pileMode, 'longitudinal');
  assert.equal(def.brightness, 1);
  assert.equal(def.contrast, 1);
  assert.equal(def.saturation, 1);

  assert.equal(resolvePlainCarpetPileAngleDeg({ ...def, pileMode: 'longitudinal' }), 0);
  assert.equal(resolvePlainCarpetPileAngleDeg({ ...def, pileMode: 'transverse' }), 90);
  assert.equal(resolvePlainCarpetPileAngleDeg({ ...def, pileMode: 'rot90' }), 90);
  assert.equal(resolvePlainCarpetPileAngleDeg({ ...def, pileMode: 'rot180' }), 180);
  assert.equal(resolvePlainCarpetPileAngleDeg({ ...def, pileMode: 'rot270' }), 270);
  assert.equal(resolvePlainCarpetPileAngleDeg({ ...def, pileMode: 'free', pileAngleDeg: 37 }), 37);

  assert.equal(rgbToHex(0, 128, 255), '#0080FF');
  assert.equal(rgbToHex(300, -10, 15.6), '#FF0010');
});

test('FP13-04: isRollPlainCarpet resolves explicit flag and linked catalog category accurately', async () => {
  const { isRollPlainCarpet } = await import('../src/engines/gallery/rollGalleryMath');
  const cat = [
    { id: 'c-plain', category: 'موكيت سادة' as const, isPlainCarpet: true },
    { id: 'c-plain-cat-only', category: 'موكيت سادة' as const },
    { id: 'c-pat', category: 'موكيت' as const, isPlainCarpet: false },
  ];

  assert.equal(isRollPlainCarpet({ isPlainCarpet: true, catalogItemId: 'c-pat' }, cat), true);
  assert.equal(isRollPlainCarpet({ isPlainCarpet: false, catalogItemId: 'c-plain' }, cat), false);
  assert.equal(isRollPlainCarpet({ catalogItemId: 'c-plain' }, cat), true);
  assert.equal(isRollPlainCarpet({ catalogItemId: 'c-plain-cat-only' }, cat), true);
  assert.equal(isRollPlainCarpet({ catalogItemId: 'c-pat' }, cat), false);
  assert.equal(isRollPlainCarpet({ catalogItemId: null }, cat), false);
});

test('FP13-05: Roll Gallery plain carpet creation & source switch preserves geometry and clamps scale', async () => {
  const { createRollGalleryItem } = await import('../src/engines/gallery/rollGalleryMath');
  const roll = createRollGalleryItem(0, {
    id: 'r-plain-1',
    heightM: 4,
    diameterCm: 52,
    isPlainCarpet: true,
    plainCarpetScale: 10, // should clamp to 4
  });
  assert.equal(roll.isPlainCarpet, true);
  assert.equal(roll.plainCarpetScale, 4);

  const updated = applyMaterialSourceToRoll(
    {
      ...roll,
      cropRect: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
    },
    {
      name: 'رمادي حجري سادة',
      imageUrl: '/assets/textures/stone.jpg',
      catalogItemId: 'cat-stone',
      naturalWidth: 800,
      naturalHeight: 1600,
      isPlainCarpet: true,
      plainCarpetScale: 0.1, // clamps to 0.25
    },
  );
  assert.equal(updated.heightM, 4);
  assert.equal(updated.diameterCm, 52);
  assert.equal(updated.cropRect, undefined);
  assert.equal(updated.isPlainCarpet, true);
  assert.equal(updated.plainCarpetScale, 0.25);
});

test('FP13-06: Plain carpet roll calculator on 6x4, 6x5, and L-shape rooms with patternRepeatM=0 & unified pile direction', () => {
  const baseCfg = { rollWidthM: 4, rollLengthM: 25, allowAutoRotate: false, patternRepeatM: 0, cuttingAllowanceM: 0 };

  const p6x4 = calcRoomCutPlan(
    'plain',
    { id: 'r1', name: '6×4', shape: 'rect', lengthM: 6, widthM: 4, cutLengthM: 0, cutWidthM: 0, isPlainCarpet: true, status: 'قيد الانتظار' },
    baseCfg,
  );
  assert.equal(p6x4.netAreaM2, 24);
  assert.equal(p6x4.orderedAreaM2, 24);
  assert.equal(p6x4.wasteAreaM2, 0);

  const p6x5 = calcRoomCutPlan(
    'plain',
    { id: 'r2', name: '6×5', shape: 'rect', lengthM: 6, widthM: 5, cutLengthM: 0, cutWidthM: 0, isPlainCarpet: true, status: 'قيد الانتظار' },
    baseCfg,
  );
  assert.equal(p6x5.netAreaM2, 30);
  assert.ok(p6x5.orderedAreaM2 >= 30);
  assert.equal(p6x5.orientation, 'normal');
  assert.equal(p6x5.strips.every((st) => (st.allowanceLengthM ?? 0) === 0 && !st.isRotated), true);

  const pL = calcRoomCutPlan(
    'plain',
    { id: 'r3', name: 'L-shape', shape: 'lshape', lengthM: 7, widthM: 6, cutLengthM: 2, cutWidthM: 2, isPlainCarpet: true, status: 'قيد الانتظار' },
    baseCfg,
  );
  assert.equal(pL.netAreaM2, 38);
  assert.ok(pL.orderedAreaM2 >= 38);
  assert.equal(pL.orientation, 'normal');
  assert.equal(pL.strips.every((st) => !st.isRotated), true);
});

test('FP13-07: Studio undo/redo deep-clones plainCarpet config (cropMargins, rectifyQuad) and areaRugLayoutB', async () => {
  const { createInitialAreaRugLayout } = await import('../src/engines/areaRug/rugPlacement');
  const { createDefaultPlainCarpetConfig } = await import('../src/engines/visualization/plainCarpetRenderer');

  const initial = createInitialStudioState();
  const s0 = {
    ...initial,
    layerA: {
      ...initial.layerA,
      layingMode: 'plain_carpet' as const,
      plainCarpet: createDefaultPlainCarpetConfig({ brightness: 1.0, pileMode: 'longitudinal' }),
    },
    areaRugLayoutB: createInitialAreaRugLayout(initial.layerB),
  };
  let stack = createInitialStudioHistory(s0);

  const q: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] = [
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.1 },
    { x: 0.9, y: 0.9 },
    { x: 0.1, y: 0.9 },
  ];
  const s1 = {
    ...s0,
    layerA: {
      ...s0.layerA,
      plainCarpet: {
        ...s0.layerA.plainCarpet!,
        brightness: 1.18,
        pileMode: 'rot90' as const,
        pileAngleDeg: 90,
        cropMargins: { top: 0.05, right: 0.04, bottom: 0.05, left: 0.04 },
        rectifyQuad: q,
      },
    },
    areaRugLayoutB: {
      ...s0.areaRugLayoutB!,
      rugs: [{ ...s0.areaRugLayoutB!.rugs[0], lengthM: 4.2 }],
    },
  };
  stack = pushStudioHistory(stack, s1);

  // Mutating original quad after push must not affect snapshot
  q[0].x = 0.49;

  const undone = stepStudioHistory(stack, s1, -1);
  assert.ok(undone);
  assert.equal(undone!.state.layerA.plainCarpet?.brightness, 1.0);
  assert.equal(undone!.state.layerA.plainCarpet?.pileMode, 'longitudinal');
  assert.notEqual(undone!.state.areaRugLayoutB?.rugs[0].lengthM, 4.2);

  const redone = stepStudioHistory(undone!.stack, undone!.state, 1);
  assert.ok(redone);
  assert.equal(redone!.state.layerA.plainCarpet?.brightness, 1.18);
  assert.equal(redone!.state.layerA.plainCarpet?.pileMode, 'rot90');
  assert.equal(redone!.state.layerA.plainCarpet?.rectifyQuad?.[0].x, 0.1);
  assert.equal(redone!.state.areaRugLayoutB?.rugs[0].lengthM, 4.2);
});

test('FP13-08: Backup preserves "موكيت سادة" category (not demoted to "موكيت") & optional technical specs', () => {
  const studio = createInitialStudioState();
  const plainItem = {
    ...SEED_CATALOG[0],
    id: 'mat-plain-1',
    name: 'موكيت بيج سادة فاخر',
    category: 'موكيت سادة' as const,
    flooringSystem: 'roll' as const,
    isPlainCarpet: true,
    patternRepeatM: 0,
    colorCode: 'RAL-1015',
    yarnType: 'Nylon 6.6',
    pileType: 'Cut Pile',
    pileHeightMm: 9.5,
    totalThicknessMm: 12,
    installPricePerM2: 18,
    underlayPricePerM2: 14,
  };

  const ser = serializeAndValidateBackup(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: [plainItem],
      customScenes: [],
      schedules: [],
      studio,
    }),
  );
  assert.equal(ser.ok, true);
  const parsed = parseAndValidateBackup(ser.json!);
  assert.equal(parsed.ok, true);
  const item = parsed.envelope!.data.catalog[0];
  assert.equal(item.category, 'موكيت سادة');
  assert.equal(item.isPlainCarpet, true);
  assert.equal(item.colorCode, 'RAL-1015');
  assert.equal(item.yarnType, 'Nylon 6.6');
  assert.equal(item.pileType, 'Cut Pile');
  assert.equal(item.pileHeightMm, 9.5);
  assert.equal(item.totalThicknessMm, 12);
  assert.equal(item.installPricePerM2, 18);
  assert.equal(item.underlayPricePerM2, 14);
});

test('FP13-09: Backup round-trips StudioState plainCarpet, areaRugLayoutB & hall inherited* fields', async () => {
  const { createInitialAreaRugLayout } = await import('../src/engines/areaRug/rugPlacement');
  const { createDefaultPlainCarpetConfig } = await import('../src/engines/visualization/plainCarpetRenderer');

  const studio = createInitialStudioState();
  const layoutA = createInitialAreaRugLayout(studio.layerA);
  layoutA.hallConfig.hallCustomized = true;
  layoutA.hallConfig.inheritedFromRugId = 'rug-hero-1';
  layoutA.hallConfig.inheritedName = 'سجادة التراث';
  layoutA.hallConfig.inheritedAspectLocked = true;
  layoutA.hallConfig.inheritedPricingMode = 'per_piece';
  layoutA.hallConfig.inheritedPiecePrice = 1100;
  layoutA.hallConfig.inheritedCropMargins = { top: 0.02, right: 0.02, bottom: 0.02, left: 0.02 };

  const layoutB = createInitialAreaRugLayout(studio.layerB);
  layoutB.mode = 'multi';

  const studioFull = {
    ...studio,
    layerA: {
      ...studio.layerA,
      layingMode: 'plain_carpet' as const,
      plainCarpet: createDefaultPlainCarpetConfig({
        stretchMode: 'direct_stretch',
        stretchFit: 'free',
        pileMode: 'rot180',
        pileAngleDeg: 180,
        flipPileVisual: true,
        colorFidelityMode: 'realistic_lighting',
        disableExtractedLighting: true,
        brightness: 1.08,
        yarnType: 'Polypropylene',
      }),
    },
    areaRugLayout: layoutA,
    areaRugLayoutB: layoutB,
  };

  const ser = serializeAndValidateBackup(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: SEED_CATALOG,
      customScenes: [],
      schedules: [],
      studio: studioFull,
    }),
  );
  assert.equal(ser.ok, true);
  const parsed = parseAndValidateBackup(ser.json!);
  assert.equal(parsed.ok, true);
  const restored = parsed.envelope!.data.studio;
  assert.equal(restored.layerA.layingMode, 'plain_carpet');
  assert.equal(restored.layerA.plainCarpet?.stretchMode, 'direct_stretch');
  assert.equal(restored.layerA.plainCarpet?.stretchFit, 'free');
  assert.equal(restored.layerA.plainCarpet?.pileMode, 'rot180');
  assert.equal(restored.layerA.plainCarpet?.flipPileVisual, true);
  assert.equal(restored.layerA.plainCarpet?.disableExtractedLighting, true);
  assert.equal(restored.layerA.plainCarpet?.yarnType, 'Polypropylene');
  assert.equal(restored.areaRugLayout?.hallConfig.hallCustomized, true);
  assert.equal(restored.areaRugLayout?.hallConfig.inheritedPiecePrice, 1100);
  assert.equal(restored.areaRugLayoutB?.mode, 'multi');
});

test('FP13-10: Backup round-trips ProjectRecord plain carpet flags (isPlainCarpetMode, unifyPileDirection, room.isPlainCarpet)', () => {
  const proj: ProjectRecord = {
    id: 'p-plain-fp13',
    name: 'مشروع موكيت سادة',
    clientName: 'عميل سادة',
    clientPhone: '',
    status: 'مسودة',
    notes: '',
    config: {
      rollWidthM: 4,
      rollLengthM: 25,
      allowAutoRotate: false,
      patternRepeatM: 0,
      cuttingAllowanceM: 0,
      materialPricePerM2: 95,
      underlayPricePerM2: 15,
      installPricePerM2: 12,
      transportCost: 200,
      discountAmount: 0,
      vatRatePct: 15,
      flooringSystem: 'roll',
      isPlainCarpetMode: true,
      unifyPileDirection: true,
    },
    rooms: [
      {
        id: 'rm-plain',
        name: 'الصالة الرئيسية',
        shape: 'rect',
        lengthM: 6,
        widthM: 4,
        cutLengthM: 0,
        cutWidthM: 0,
        isPlainCarpet: true,
        status: 'قيد الانتظار',
      },
    ],
    pieceStatuses: {},
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const ser = serializeAndValidateBackup(
    buildBackupEnvelope({
      projects: [proj],
      activeProjectId: proj.id,
      catalog: SEED_CATALOG,
      customScenes: [],
      schedules: [],
      studio: createInitialStudioState(),
    }),
  );
  assert.equal(ser.ok, true);
  const parsed = parseAndValidateBackup(ser.json!);
  assert.equal(parsed.ok, true);
  const rp = parsed.envelope!.data.projects[0];
  assert.equal(rp.config.isPlainCarpetMode, true);
  assert.equal(rp.config.unifyPileDirection, true);
  assert.equal(rp.rooms[0].isPlainCarpet, true);
});

test('FP13-11: Backup round-trips RollGallery plain carpet flags (isPlainCarpet, plainCarpetScale)', () => {
  const gallery = createInitialRollGalleryState();
  gallery.rolls[0] = {
    ...gallery.rolls[0],
    isPlainCarpet: true,
    plainCarpetScale: 1.45,
  };

  const ser = serializeAndValidateBackup(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: SEED_CATALOG,
      customScenes: [],
      schedules: [],
      studio: createInitialStudioState(),
      gallery,
    }),
  );
  assert.equal(ser.ok, true);
  const parsed = parseAndValidateBackup(ser.json!);
  assert.equal(parsed.ok, true);
  const restoredRoll = parsed.envelope!.data.gallery?.rolls[0];
  assert.equal(restoredRoll?.isPlainCarpet, true);
  assert.equal(restoredRoll?.plainCarpetScale, 1.45);
});

test('FP13-12: Legacy v2 backup without FP13 fields validates cleanly (full backward compatibility)', () => {
  const studio = createInitialStudioState();
  const legacyJson = JSON.stringify(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: SEED_CATALOG,
      customScenes: [],
      schedules: [],
      studio,
    }),
  );
  const parsed = parseAndValidateBackup(legacyJson);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.envelope?.data.studio.layerA.plainCarpet, undefined);
  assert.equal(parsed.envelope?.data.studio.areaRugLayoutB, undefined);
});

test('FP13-13: Backup validator rejects invalid plainCarpet enum values and out-of-range numeric fields', async () => {
  const { createDefaultPlainCarpetConfig } = await import('../src/engines/visualization/plainCarpetRenderer');
  const studio = createInitialStudioState();
  const basePlain = createDefaultPlainCarpetConfig();

  const badMode = {
    ...studio,
    layerA: {
      ...studio.layerA,
      layingMode: 'plain_carpet' as const,
      plainCarpet: { ...basePlain, stretchMode: 'warp_magic' as unknown as 'texture_preserving' },
    },
  };
  assert.equal(validateStudioState(badMode), null);

  const badBrightness = {
    ...studio,
    layerA: {
      ...studio.layerA,
      layingMode: 'plain_carpet' as const,
      plainCarpet: { ...basePlain, brightness: 99 },
    },
  };
  assert.equal(validateStudioState(badBrightness), null);

  const badGallery = createInitialRollGalleryState();
  badGallery.rolls[0] = { ...badGallery.rolls[0], plainCarpetScale: 10 };
  const badSer = serializeAndValidateBackup(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: SEED_CATALOG,
      customScenes: [],
      schedules: [],
      studio,
      gallery: badGallery,
    }),
  );
  assert.equal(badSer.ok, false);
});

// ============================================================================
// FP14 Tests — Color Fidelity (CIEDE2000), Asset Manager, Templates, Labels,
// Export Dimensions, Plain Carpet Physical Swatch & Backup Integrity.
// ============================================================================

test('FP14-01: CIEDE2000 color difference, Kelvin tint & lighting clamp behave accurately', async () => {
  const {
    buildColorProbeResult,
    clampLightingSettings,
    deltaE2000,
    kelvinToRgbTint,
    rgbToHexString,
  } = await import('../src/engines/gallery/colorFidelity');

  // Identity & symmetry
  assert.equal(deltaE2000([120, 140, 160], [120, 140, 160]), 0);
  const d1 = deltaE2000([200, 100, 80], [210, 110, 88]);
  const d2 = deltaE2000([210, 110, 88], [200, 100, 80]);
  assert.equal(d1, d2);
  assert.ok(d1 > 2 && d1 < 12, `Expected moderate deltaE00, got ${d1}`);

  // Black vs white is near 100
  const bw = deltaE2000([0, 0, 0], [255, 255, 255]);
  assert.ok(bw >= 95 && bw <= 105, `Expected black/white ΔE00 ~100, got ${bw}`);

  // Neutral D65-ish tint keeps channels balanced
  const cool = kelvinToRgbTint(6500);
  assert.ok(cool[0] >= 245 && cool[1] >= 245 && cool[2] >= 245);
  const warm = kelvinToRgbTint(3500);
  assert.ok(warm[0] > warm[2], 'Warm Kelvin must emphasize red over blue');

  // Clamp lighting settings
  const clamped = clampLightingSettings({
    displayMode: 'accurate',
    exposure: 99,
    envIntensity: -5,
    temperatureK: 1000,
    contrast: 5,
  });
  assert.equal(clamped.displayMode, 'accurate');
  assert.equal(clamped.exposure, 1.6);
  assert.equal(clamped.envIntensity, 0);
  assert.equal(clamped.temperatureK, 3000);
  assert.equal(clamped.contrast, 1.5);

  const probe = buildColorProbeResult(0.5, 0.5, [100, 120, 140], [100, 120, 140], [105, 122, 138]);
  assert.equal(probe.hexOriginal, rgbToHexString([100, 120, 140]));
  assert.equal(probe.deltaEProcessed, 0);
  assert.ok(probe.deltaERendered !== null && probe.deltaERendered > 0);
});

test('FP14-02: MaterialAssetManager tracks failed assets cleanly and deduplicates requests', async () => {
  const { MaterialAssetManager } = await import('../src/engines/gallery/materialAssetManager');
  const mgr = new MaterialAssetManager();
  const res = await mgr.loadBatch([
    { url: '/assets/aistudio/nonexistent-a.png', label: 'A' },
    { url: '/assets/aistudio/nonexistent-a.png', label: 'A' },
    { url: '/assets/aistudio/nonexistent-b.png', label: 'B' },
  ]);
  assert.equal(res.failedLabels.length, 2);
  assert.equal(mgr.hasReady('/assets/aistudio/nonexistent-a.png'), false);
  assert.equal(mgr.getStatus('/assets/aistudio/nonexistent-b.png'), 'error');
});

test('FP14-03: Four templates, spacing presets (default 2cm), floral designs & anti-overlap projected labels', async () => {
  const {
    GALLERY_FLORAL_DESIGNS,
    GALLERY_SPACING_PRESETS,
    GALLERY_TEMPLATES,
    computeProjectedLabelLayout,
    createInitialRollGalleryState,
  } = await import('../src/engines/gallery/rollGalleryMath');

  assert.equal(GALLERY_TEMPLATES.length, 4);
  assert.ok(GALLERY_TEMPLATES.some((t) => t.id === 'premium_gallery'));
  assert.deepEqual(
    GALLERY_SPACING_PRESETS.map((p) => p.cm),
    [2, 4, 8, 24],
  );
  assert.equal(GALLERY_FLORAL_DESIGNS.length, 5);

  const initial = createInitialRollGalleryState(5);
  assert.equal(initial.spacingCm, 2);

  // 10 dense rolls trigger compact numbered badges without horizontal clipping
  const denseInputs = Array.from({ length: 10 }, (_, i) => ({
    rollId: `r-${i}`,
    index: i,
    name: `تصميم أوراق رقم ${i + 1}`,
    screenX: 140 + i * 62,
    screenY: 420,
  }));
  const densePlaced = computeProjectedLabelLayout(denseInputs, 960, 2);
  assert.equal(densePlaced.compactMode, true);
  assert.equal(densePlaced.labels.length, 10);
  for (const lbl of densePlaced.labels) {
    assert.ok(lbl.clampedX >= 18 && lbl.clampedX <= 942);
  }
});

test('FP14-04: Export dimension resolver & dynamic texture cap handle HD/FHD/2K/4K and aspect ratios', async () => {
  const {
    resolveEffectiveTexMaxDim,
    resolveExportDimensions,
  } = await import('../src/engines/gallery/rollGalleryMath');

  const fhd = resolveExportDimensions(1920, 16 / 9, 4096);
  assert.deepEqual(fhd, { width: 1920, height: 1080, clamped: false });

  const sq = resolveExportDimensions(1080, 1, 4096);
  assert.deepEqual(sq, { width: 1080, height: 1080, clamped: false });

  const portrait = resolveExportDimensions(1350, 4 / 5, 4096);
  assert.deepEqual(portrait, { width: 1080, height: 1350, clamped: false });

  const clamped4k = resolveExportDimensions(3840, 16 / 9, 2048);
  assert.equal(clamped4k.clamped, true);
  assert.equal(clamped4k.width, 2048);
  assert.ok(clamped4k.height <= 2048);

  assert.equal(resolveEffectiveTexMaxDim('ultra', false, false, true, 4096), 4096);
  assert.ok(resolveEffectiveTexMaxDim('performance', true, false, false, 4096) <= 1024);
});

test('FP14-05: Plain carpet physical swatch defaults & direct-stretch inflation warning', async () => {
  const {
    createDefaultPlainCarpetConfig,
    detectDirectStretchInflation,
  } = await import('../src/engines/visualization/plainCarpetRenderer');

  const natural = createDefaultPlainCarpetConfig();
  assert.equal(natural.stretchMode, 'texture_preserving');
  assert.ok((natural.swatchWidthCm ?? 0) > 0);
  assert.ok((natural.swatchLengthCm ?? 0) > 0);
  assert.equal(natural.preserveStippling, true);
  assert.equal(natural.preserveFineLines, true);
  assert.equal(detectDirectStretchInflation(natural, 6, 5).inflated, false);

  const direct = createDefaultPlainCarpetConfig({
    stretchMode: 'direct_stretch',
    swatchWidthCm: 60,
    swatchLengthCm: 60,
  });
  const warn = detectDirectStretchInflation(direct, 6, 5);
  assert.equal(warn.inflated, true);
  assert.ok(warn.maxAxisFactor >= 8);
});

test('FP14-06: Backup v2 round-trips all FP14 gallery & plain carpet fields and rejects invalid FP14 enums', async () => {
  const { createDefaultPlainCarpetConfig } = await import('../src/engines/visualization/plainCarpetRenderer');
  const studio = createInitialStudioState();
  studio.layerA = {
    ...studio.layerA,
    layingMode: 'plain_carpet',
    plainCarpet: createDefaultPlainCarpetConfig({
      swatchWidthCm: 80,
      swatchLengthCm: 60,
      detailScale: 1.25,
      colorUniformity: 0.4,
      preserveStippling: true,
      preserveFineLines: false,
    }),
  };

  const g = createInitialRollGalleryState(5);
  g.template = 'premium_gallery';
  g.displayMode = 'commercial';
  g.floorMode = 'unrolled';
  g.floorRotationDeg = 90;
  g.qualityPreset = 'high';
  g.labelMode = 'numbers';
  g.sideDecorCount = 4;
  g.sideDecorLightIntensity = 0.85;
  g.sideDecorPaletteMode = 'catalog';
  g.cameraFovDeg = 38;
  g.lighting = {
    displayMode: 'commercial',
    exposure: 1.02,
    ambientIntensity: 0.36,
    directIntensity: 1.15,
    envIntensity: 0.16,
    temperatureK: 4200,
    contrast: 1.1,
    preserveOriginalColor: false,
  };
  g.customCamera = { position: [1, 2, 7], target: [0, 2, 0], fov: 36 };
  g.rolls[0] = {
    ...g.rolls[0],
    sku: 'FL-201',
    colorCode: 'OLV-01',
    verticalOffset: 0.15,
    pileIntensity: 0.75,
    edgeShadeIntensity: 0.5,
    detailSharpness: 0.3,
  };

  const ser = serializeAndValidateBackup(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: SEED_CATALOG,
      customScenes: [],
      schedules: [],
      studio,
      gallery: g,
    }),
  );
  assert.equal(ser.ok, true);
  const parsed = parseAndValidateBackup(ser.json!);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.envelope?.data.gallery?.template, 'premium_gallery');
  assert.equal(parsed.envelope?.data.gallery?.floorMode, 'unrolled');
  assert.equal(parsed.envelope?.data.gallery?.lighting?.temperatureK, 4200);
  assert.equal(parsed.envelope?.data.gallery?.rolls[0].sku, 'FL-201');
  assert.equal(parsed.envelope?.data.studio.layerA.plainCarpet?.swatchWidthCm, 80);

  // Reject invalid FP14 enum / out-of-range fields
  const badFloor = { ...g, floorMode: 'flying_carpet' as unknown as 'showroom' };
  assert.equal(
    serializeAndValidateBackup(
      buildBackupEnvelope({
        projects: [],
        activeProjectId: null,
        catalog: SEED_CATALOG,
        customScenes: [],
        schedules: [],
        studio,
        gallery: badFloor,
      }),
    ).ok,
    false,
  );
  const badTemp = {
    ...g,
    lighting: { ...g.lighting!, temperatureK: 99999 },
  };
  assert.equal(
    serializeAndValidateBackup(
      buildBackupEnvelope({
        projects: [],
        activeProjectId: null,
        catalog: SEED_CATALOG,
        customScenes: [],
        schedules: [],
        studio,
        gallery: badTemp,
      }),
    ).ok,
    false,
  );
});

test('FP15-01: OKLab round-trip accuracy and chrominance-weighted shadow distance', async () => {
  const {
    srgbToOklab,
    oklabToSrgb,
    weightedDyeDistance,
  } = await import('../src/engines/visualization/carpetPaletteEngine');

  const samples: [number, number, number][] = [
    [255, 255, 255],
    [0, 0, 0],
    [18, 52, 86],
    [194, 152, 102],
    [45, 118, 84],
    [142, 62, 48],
  ];
  for (const [r, g, b] of samples) {
    const lab = srgbToOklab(r, g, b);
    const out = oklabToSrgb(lab.L, lab.a, lab.b);
    assert.ok(Math.abs(out.r - r) <= 1 && Math.abs(out.g - g) <= 1 && Math.abs(out.b - b) <= 1);
  }

  // Sunlit olive vs shadowed olive must be closer than sunlit olive vs sunlit navy
  const oliveLight = srgbToOklab(132, 146, 98);
  const oliveShadow = srgbToOklab(86, 96, 62);
  const navyLight = srgbToOklab(68, 98, 146);
  assert.ok(
    weightedDyeDistance(oliveLight, oliveShadow, 2.8) <
      weightedDyeDistance(oliveLight, navyLight, 2.8),
  );
});

test('FP15-02: Shadow-resistant extraction merges folds of the same hue into <=8 swatches summing to 100%', async () => {
  const { extractCarpetPalette } = await import('../src/engines/visualization/carpetPaletteEngine');
  const W = 40;
  const H = 30;
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const shade = 0.72 + 0.28 * Math.sin((x / W) * Math.PI * 2); // simulates folds/shadows
      if (y < 15) {
        // Warm beige/sand dye with strong shadow wave
        rgba[i] = Math.round(212 * shade);
        rgba[i + 1] = Math.round(186 * shade);
        rgba[i + 2] = Math.round(142 * shade);
      } else {
        // Deep royal navy dye with strong shadow wave
        rgba[i] = Math.round(38 * shade);
        rgba[i + 1] = Math.round(68 * shade);
        rgba[i + 2] = Math.round(118 * shade);
      }
      rgba[i + 3] = 255;
    }
  }

  const swatches = extractCarpetPalette(rgba, W, H, {
    maxColors: 6,
    mergeThreshold: 0.12,
    chromaWeight: 2.8,
  });
  assert.ok(swatches.length >= 2 && swatches.length <= 3, `Expected 2-3 merged hues, got ${swatches.length}`);
  const totalPct = Math.round(swatches.reduce((acc, s) => acc + s.sharePct, 0) * 10) / 10;
  assert.equal(totalPct, 100);
});

test('FP15-03: Swatch merge, lock, replace, preset, and reset helpers work deterministically', async () => {
  const {
    applyPalettePreset,
    formatPaletteRecipeText,
    mergePaletteSwatches,
    replacePaletteSwatchColor,
    resetAllPaletteSwatches,
    resetPaletteSwatch,
    togglePaletteSwatchLock,
  } = await import('../src/engines/visualization/carpetPaletteEngine');

  const base = [
    { id: 'sw-1', originalHex: '#D8C7A4', targetHex: '#D8C7A4', sharePct: 50, locked: false },
    { id: 'sw-2', originalHex: '#1A2942', targetHex: '#1A2942', sharePct: 30, locked: false },
    { id: 'sw-3', originalHex: '#B6955A', targetHex: '#B6955A', sharePct: 20, locked: false },
  ];

  // Replace + lock sw-1, then apply preset -> sw-1 must stay locked at originalHex!
  const replaced = replacePaletteSwatchColor(base, 'sw-2', '#164438');
  assert.equal(replaced[1].targetHex, '#164438');
  const locked = togglePaletteSwatchLock(replaced, 'sw-1');
  const withPreset = applyPalettePreset(locked, 'royal_navy');
  assert.equal(withPreset[0].targetHex, '#D8C7A4');
  assert.notEqual(withPreset[1].targetHex, '#164438');

  // Reset single & all
  assert.equal(resetPaletteSwatch(replaced, 'sw-2')[1].targetHex, '#1A2942');
  assert.equal(resetAllPaletteSwatches(withPreset)[2].targetHex, '#B6955A');

  // Merge sw-3 into sw-2 keeps total 100% and tracks mergedOriginalHexes
  const merged = mergePaletteSwatches(base, 'sw-3', 'sw-2');
  assert.equal(merged.length, 2);
  assert.equal(merged[1].sharePct, 50);
  assert.deepEqual(merged[1].mergedOriginalHexes, ['#B6955A']);

  const txt = formatPaletteRecipeText('مجلس فاخر', merged);
  assert.ok(txt.includes('مجلس فاخر') && txt.includes('50.0%'));
});

test('FP15-04: Non-destructive recoloring preserves tuft luminance relief and respects locked colors', async () => {
  const { recolorPixelsWithPalette } = await import('../src/engines/visualization/carpetPaletteEngine');

  // 2 pixels of blue dye at different brightness (tuft shadow vs peak) + 1 cream pixel (locked)
  const src = new Uint8ClampedArray([
    35, 65, 130, 255,   // dark blue tuft
    65, 105, 185, 255,  // bright blue tuft
    230, 220, 200, 255, // cream background (locked)
  ]);
  const swatches = [
    { id: 'sw-1', originalHex: '#3355A0', targetHex: '#187050', sharePct: 67, locked: false },
    { id: 'sw-2', originalHex: '#E6DCC8', targetHex: '#AA2222', sharePct: 33, locked: true },
  ];

  const out = recolorPixelsWithPalette(src, swatches, { intensity: 1, shadowPreserve: 0.9 });
  // Blue shifted clearly toward green (G > B)
  assert.ok(out[1] > out[2], 'Dark blue tuft should recolor toward green');
  assert.ok(out[5] > out[6], 'Bright blue tuft should recolor toward green');
  // Tuft luminance order MUST remain preserved (pixel 1 brighter than pixel 0)
  const lum0 = out[0] + out[1] + out[2];
  const lum1 = out[4] + out[5] + out[6];
  assert.ok(lum1 > lum0, 'Local tuft brightness shading must stay intact after recoloring');
  // Locked cream pixel stays exact original color
  assert.equal(out[8], 230);
  assert.equal(out[9], 220);
  assert.equal(out[10], 200);
});

test('FP15-05: Studio undo/redo deep-clones paletteConfig and mergedOriginalHexes', async () => {
  const {
    createInitialStudioHistory,
    pushStudioHistory,
    stepStudioHistory,
  } = await import('../src/engines/studio/studioHistory');
  const baseStudio = createInitialStudioState();
  const s1 = {
    ...baseStudio,
    layerA: {
      ...baseStudio.layerA,
      paletteConfig: {
        enabled: true,
        sourceTextureUrl: '/assets/textures/emerald-classic-rug.jpg',
        maxColors: 4,
        mergeThreshold: 0.1,
        chromaWeight: 2.6,
        shadowPreserve: 0.88,
        intensity: 1,
        swatches: [
          { id: 'sw-1', originalHex: '#164438', targetHex: '#164438', sharePct: 60, locked: false, mergedOriginalHexes: ['#0F332A'] },
          { id: 'sw-2', originalHex: '#D8C7A4', targetHex: '#D8C7A4', sharePct: 40, locked: false },
        ],
      },
    },
  };
  let stack = createInitialStudioHistory(s1);
  const s2 = {
    ...s1,
    layerA: {
      ...s1.layerA,
      paletteConfig: {
        ...s1.layerA.paletteConfig!,
        swatches: [
          { ...s1.layerA.paletteConfig!.swatches[0], targetHex: '#8E2A2A' },
          s1.layerA.paletteConfig!.swatches[1],
        ],
      },
    },
  };
  stack = pushStudioHistory(stack, s2);
  const undone = stepStudioHistory(stack, s2, -1);
  assert.ok(undone);
  assert.equal(undone!.state.layerA.paletteConfig?.swatches[0].targetHex, '#164438');
  assert.deepEqual(undone!.state.layerA.paletteConfig?.swatches[0].mergedOriginalHexes, ['#0F332A']);
});

test('FP15-06: Backup v2 round-trips paletteConfig & Catalog colorRecipe and rejects invalid values', () => {
  const studio = createInitialStudioState();
  const recipe = [
    { id: 'sw-1', originalHex: '#164438', targetHex: '#1A2942', sharePct: 55.5, locked: false },
    { id: 'sw-2', originalHex: '#D8C7A4', targetHex: '#EFEAE0', sharePct: 44.5, locked: true },
  ];
  studio.layerA.paletteConfig = {
    enabled: true,
    sourceTextureUrl: '/assets/textures/emerald-classic-rug.jpg',
    maxColors: 6,
    mergeThreshold: 0.095,
    chromaWeight: 2.6,
    shadowPreserve: 0.88,
    intensity: 1,
    swatches: recipe,
  };
  const customCatalog = [
    {
      ...SEED_CATALOG[0],
      id: 'mat-pal-1',
      sku: 'CL-101',
      colorRecipe: recipe,
    },
    ...SEED_CATALOG,
  ];
  const ser = serializeAndValidateBackup(
    buildBackupEnvelope({
      projects: [],
      activeProjectId: null,
      catalog: customCatalog,
      customScenes: [],
      schedules: [],
      studio,
    }),
  );
  assert.equal(ser.ok, true);
  const parsed = parseAndValidateBackup(ser.json!);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.envelope?.data.studio.layerA.paletteConfig?.swatches[0].targetHex, '#1A2942');
  assert.equal(parsed.envelope?.data.catalog[0].colorRecipe?.[1].sharePct, 44.5);

  // Reject invalid HEX or >8 swatches
  const badHexStudio = {
    ...studio,
    layerA: {
      ...studio.layerA,
      paletteConfig: {
        ...studio.layerA.paletteConfig!,
        swatches: [{ ...recipe[0], targetHex: 'NOTHEX' }],
      },
    },
  };
  assert.equal(
    serializeAndValidateBackup(
      buildBackupEnvelope({
        projects: [],
        activeProjectId: null,
        catalog: SEED_CATALOG,
        customScenes: [],
        schedules: [],
        studio: badHexStudio,
      }),
    ).ok,
    false,
  );
});

test('FP16-01: applyBulkRollUpdate edits selected subset or all rolls, clamps bounds, syncs repeat cm/count, and guards no-ops', () => {
  const state = createInitialRollGalleryState(5);
  const original = state.rolls.map((r) => ({ ...r }));
  const targetIds = [original[0].id, original[2].id];

  // (a) Update subset of 2 out of 5 rolls
  const updatedSubset = applyBulkRollUpdate(original, targetIds, {
    heightM: 5,
    diameterCm: 64,
    repeatCountVertical: 5,
  });
  for (const idx of [0, 2]) {
    assert.equal(updatedSubset[idx].heightM, 5);
    assert.equal(updatedSubset[idx].diameterCm, 64);
    assert.equal(updatedSubset[idx].scaleMode, 'repeat_count');
    assert.equal(updatedSubset[idx].repeatCountVertical, 5);
    assert.equal(updatedSubset[idx].repeatLengthCm, 100);
  }
  for (const idx of [1, 3, 4]) {
    assert.deepEqual(updatedSubset[idx], original[idx]);
  }

  // (b) Partial patch clamps diameterCm to 120 without touching heightM or repeatCountVertical
  const clampedDiameter = applyBulkRollUpdate(updatedSubset, [original[0].id], {
    diameterCm: 200,
  });
  assert.equal(clampedDiameter[0].diameterCm, 120);
  assert.equal(clampedDiameter[0].heightM, 5);
  assert.equal(clampedDiameter[0].repeatCountVertical, 5);
  assert.deepEqual(clampedDiameter[2], updatedSubset[2]);

  // (c) Empty targetIds or empty patch returns exact same array reference
  assert.equal(applyBulkRollUpdate(original, [], { heightM: 6 }), original);
  assert.equal(applyBulkRollUpdate(original, targetIds, {}), original);

  // (d) Select-all updates every roll cleanly
  const allIds = original.map((r) => r.id);
  const updatedAll = applyBulkRollUpdate(original, allIds, {
    heightM: 6,
    diameterCm: 40,
    repeatCountVertical: 6,
  });
  for (const r of updatedAll) {
    assert.equal(r.heightM, 6);
    assert.equal(r.diameterCm, 40);
    assert.equal(r.scaleMode, 'repeat_count');
    assert.equal(r.repeatCountVertical, 6);
    assert.equal(r.repeatLengthCm, 100);
  }
});

test('FP17-01: Multi-language i18n supports ar (RTL), en (LTR), tr (LTR) and preserves dynamic user strings', async () => {
  const { formatSideLabel, getLocaleDir, normalizeLocale, trText } = await import('../src/i18n/translations');

  assert.equal(normalizeLocale('ar'), 'ar');
  assert.equal(normalizeLocale('en'), 'en');
  assert.equal(normalizeLocale('tr'), 'tr');
  assert.equal(normalizeLocale('fr'), 'ar');
  assert.equal(normalizeLocale(undefined), 'ar');

  assert.equal(getLocaleDir('ar'), 'rtl');
  assert.equal(getLocaleDir('en'), 'ltr');
  assert.equal(getLocaleDir('tr'), 'ltr');

  assert.equal(trText('ar', 'استوديو المعاينة'), 'استوديو المعاينة');
  assert.equal(trText('en', 'استوديو المعاينة'), 'Preview Studio');
  assert.equal(trText('tr', 'استوديو المعاينة'), 'Önizleme Stüdyosu');

  assert.equal(trText('en', 'أعلى 90°'), 'Top 90°');
  assert.equal(trText('tr', 'أعلى 90°'), 'Üstten 90°');

  // Dynamic project/material names must remain untouched
  assert.equal(trText('en', 'فيلا الياسمين - مجلس خاص'), 'فيلا الياسمين - مجلس خاص');
  assert.equal(trText('tr', 'فيلا الياسمين - مجلس خاص'), 'فيلا الياسمين - مجلس خاص');

  assert.equal(formatSideLabel('ar', 'B'), 'الجانب B');
  assert.equal(formatSideLabel('en', 'B'), 'Side B');
  assert.equal(formatSideLabel('tr', 'B'), 'Taraf B');
});

test('FP17-02: Extended EN/TR dictionaries and dynamic rules cover all pages while keeping user data intact', async () => {
  const { trText } = await import('../src/i18n/translations');

  // Secondary pages & studio inner panels
  assert.equal(trText('en', 'المشاريع الحديثة'), 'Recent Projects');
  assert.equal(trText('tr', 'المشاريع الحديثة'), 'Son Projeler');
  assert.equal(trText('en', 'إضافة منتج / خامة جديدة'), 'Add New Material / Product');
  assert.equal(trText('tr', 'إضافة منتج / خامة جديدة'), 'Yeni Malzeme / Ürün Ekle');
  assert.equal(trText('en', 'مخطط قص الرولات والشرائح والبواقي'), 'Roll Cutting Plan, Strips & Offcuts');
  assert.equal(trText('tr', 'مخطط قص الرولات والشرائح والبواقي'), 'Rulo Kesim Planı, Şeritler ve Fireler');
  assert.equal(trText('en', 'لوحة الألوان وإعادة التلوين'), 'Color Palette & Recoloring');
  assert.equal(trText('tr', 'لوحة الألوان وإعادة التلوين'), 'Renk Paleti ve Yeniden Renklendirme');
  assert.equal(trText('en', 'بطاقة دقة لون الموكيت السادة'), 'Plain Carpet Color Accuracy');
  assert.equal(trText('tr', 'بطاقة دقة لون الموكيت السادة'), 'Düz Halıfleks Renk Doğruluğu');
  assert.equal(trText('en', 'تحديث حالة الوحدة'), 'Update Unit Status');
  assert.equal(trText('tr', 'تحديث حالة الوحدة'), 'Birim Durumunu Güncelle');
  assert.equal(trText('en', 'جدولة موعد تركيب وشهادة ضمان'), 'Schedule Installation & Warranty');
  assert.equal(trText('tr', 'جدولة موعد تركيب وشهادة ضمان'), 'Kurulum ve Garanti Planla');
  assert.equal(trText('en', 'المظهر والتخزين المحلي'), 'Appearance & Local Storage');
  assert.equal(trText('tr', 'المظهر والتخزين المحلي'), 'Görünüm ve Yerel Depolama');
  assert.equal(trText('en', 'صالة عرض مشرقة'), 'Bright Showroom');
  assert.equal(trText('tr', 'صالة عرض مشرقة'), 'Aydınlık Galeri');

  // Dynamic templated rules
  assert.equal(trText('en', 'محدد: 3'), 'Selected: 3');
  assert.equal(trText('tr', 'محدد: 3'), 'Seçili: 3');
  assert.equal(trText('en', 'تخصيص المحدد (4)'), 'Bulk Edit (4)');
  assert.equal(trText('tr', 'تخصيص المحدد (4)'), 'Toplu Düzenle (4)');
  assert.equal(trText('en', 'ترتيب الرولات على المنصة (10 / 16)'), 'Roll Rack Lineup (10 / 16)');
  assert.equal(trText('tr', 'ترتيب الرولات على المنصة (10 / 16)'), 'Platformdaki Rulo Sırası (10 / 16)');
  assert.equal(trText('en', 'التعديل على الجانب B'), 'Editing Side B');
  assert.equal(trText('tr', 'التعديل على الجانب B'), 'Düzenlenen: Taraf B');
  assert.equal(trText('en', 'متر 4.00'), '4.00 m');
  assert.equal(trText('tr', 'تباين 1.04'), 'Kontrast: 1.04');
  assert.equal(trText('en', 'تم تجهيز 5 من 10 رولات'), 'Prepared 5 of 10 rolls');
  assert.equal(trText('tr', 'تم تجهيز 5 من 10 رولات'), '10 rulodan 5 hazırlandı');

  // User data preserved verbatim
  assert.equal(trText('en', 'مجلس فيلا الياسمين'), 'مجلس فيلا الياسمين');
  assert.equal(trText('tr', 'أوراق زيتوني وفحمي 01'), 'أوراق زيتوني وفحمي 01');
});






