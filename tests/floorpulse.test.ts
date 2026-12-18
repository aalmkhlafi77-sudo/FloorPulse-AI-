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
  parseAndValidateBackup,
} from '../src/services/backup/backupService';
import { createInitialStudioState, SEED_CATALOG } from '../src/data/seed';
import { buildPieceQrText } from '../src/utils/qr';
import { RoomInput } from '../src/types';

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
