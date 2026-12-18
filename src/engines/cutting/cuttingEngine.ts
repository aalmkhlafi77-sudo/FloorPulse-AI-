import {
  CutStripPiece,
  PieceStatus,
  ProjectConfig,
  ProjectCuttingSummary,
  RoomCutPlan,
  RoomInput,
} from '../../types';

export interface ValidationResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function isFinitePositive(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

export function isFiniteNonNegative(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

export function parseStrictNumber(raw: string | number): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function validateRoomInput(input: {
  name: string;
  shape: 'rect' | 'lshape';
  lengthM: number;
  widthM: number;
  cutLengthM: number;
  cutWidthM: number;
}): ValidationResult<void> {
  if (!isFinitePositive(input.lengthM)) {
    return { ok: false, error: 'الطول الكلي للغرفة يجب أن يكون رقماً موجباً أكبر من الصفر.' };
  }
  if (!isFinitePositive(input.widthM)) {
    return { ok: false, error: 'العرض الكلي للغرفة يجب أن يكون رقماً موجباً أكبر من الصفر.' };
  }
  if (input.shape === 'lshape') {
    if (!isFiniteNonNegative(input.cutLengthM) || !isFiniteNonNegative(input.cutWidthM)) {
      return { ok: false, error: 'أبعاد الجزء المقتطع يجب أن تكون أرقاماً صالحة غير سالبة.' };
    }
    if (input.cutLengthM <= 0 || input.cutWidthM <= 0) {
      return { ok: false, error: 'لغرفة حرف L يجب إدخال طول وعرض الجزء المقتطع بأكبر من الصفر.' };
    }
    if (input.cutLengthM >= input.lengthM || input.cutWidthM >= input.widthM) {
      return {
        ok: false,
        error: 'أبعاد الجزء المقتطع يجب أن تكون أصغر من الطول والعرض الكليين للغرفة.',
      };
    }
  }
  return { ok: true };
}

export function validateRollConfig(config: {
  rollWidthM: number;
  rollLengthM: number;
  patternRepeatM: number;
  cuttingAllowanceM: number;
}): ValidationResult<void> {
  if (!isFinitePositive(config.rollWidthM)) {
    return { ok: false, error: 'عرض الرول يجب أن يكون أكبر من الصفر.' };
  }
  if (!isFinitePositive(config.rollLengthM)) {
    return { ok: false, error: 'طول الرول يجب أن يكون أكبر من الصفر.' };
  }
  if (!isFiniteNonNegative(config.patternRepeatM)) {
    return { ok: false, error: 'تكرار النقشة لا يمكن أن يكون سالباً.' };
  }
  if (!isFiniteNonNegative(config.cuttingAllowanceM)) {
    return { ok: false, error: 'سماحية القص لا يمكن أن تكون سالبة.' };
  }
  return { ok: true };
}

/** Exact net floor area in square meters (no approximation for L-shape cutouts). */
export function roomNetArea(room: Pick<RoomInput, 'shape' | 'lengthM' | 'widthM' | 'cutLengthM' | 'cutWidthM'>): number {
  const gross = room.lengthM * room.widthM;
  if (room.shape === 'lshape') {
    const cutout = Math.max(0, room.cutLengthM) * Math.max(0, room.cutWidthM);
    return round2(Math.max(0, gross - cutout));
  }
  return round2(gross);
}

/** Align a strip length upward to a pattern repeat step when patternRepeatM > 0. */
function applyPatternAndAllowance(rawLengthM: number, patternRepeatM: number, allowanceM: number): number {
  let len = rawLengthM + allowanceM;
  if (patternRepeatM > 0) {
    const steps = Math.ceil(len / patternRepeatM - 1e-9);
    len = steps * patternRepeatM;
  }
  return round2(len);
}

interface OrientationPlan {
  orientation: 'normal' | 'rotated';
  stripCount: number;
  stripRunLengthM: number;
  stripSpanWidthM: number;
  orderedAreaM2: number;
  strips: CutStripPiece[];
  rollsNeeded: number;
  warnings: string[];
}

function buildOrientationPlan(
  projectId: string,
  room: RoomInput,
  rollWidthM: number,
  rollLengthM: number,
  patternRepeatM: number,
  cuttingAllowanceM: number,
  orientation: 'normal' | 'rotated',
  pieceStatuses: Record<string, PieceStatus>,
  startRollNumber: number,
): OrientationPlan {
  const isRotated = orientation === 'rotated';
  // Normal: roll width covers room.widthM, strip length runs along room.lengthM.
  // Rotated: roll width covers room.lengthM, strip length runs along room.widthM.
  const spanTotalM = isRotated ? room.lengthM : room.widthM;
  const runTotalM = isRotated ? room.widthM : room.lengthM;
  const cutSpanM = isRotated ? room.cutLengthM : room.cutWidthM;
  const cutRunM = isRotated ? room.cutWidthM : room.cutLengthM;

  const stripCount = Math.max(1, Math.ceil(spanTotalM / rollWidthM - 1e-9));
  const warnings: string[] = [];
  const strips: CutStripPiece[] = [];

  let currentRoll = startRollNumber;
  let remainingOnRoll = rollLengthM;
  let totalOrdered = 0;

  for (let i = 0; i < stripCount; i++) {
    const spanStart = i * rollWidthM;
    const spanEnd = Math.min(spanTotalM, spanStart + rollWidthM);
    const usedWidthM = round2(spanEnd - spanStart);
    const remnantWidthM = round2(Math.max(0, rollWidthM - usedWidthM));

    // L-shape cutout lies at the back-right corner: span in [spanTotalM - cutSpanM, spanTotalM], run in [runTotalM - cutRunM, runTotalM]
    let effectiveRunM = runTotalM;
    let stripCutoutSpan = 0;
    let stripCutoutRun = 0;
    let isLShapeCutout = false;

    if (room.shape === 'lshape' && cutSpanM > 0 && cutRunM > 0) {
      const cutStartSpan = spanTotalM - cutSpanM;
      const overlapStart = Math.max(spanStart, cutStartSpan);
      const overlapEnd = Math.min(spanEnd, spanTotalM);
      if (overlapEnd > overlapStart + 1e-6) {
        isLShapeCutout = true;
        stripCutoutSpan = round2(overlapEnd - overlapStart);
        stripCutoutRun = round2(cutRunM);
        // If this entire strip's used span sits inside the cutout region, we can shorten the cut piece cleanly
        if (overlapStart <= spanStart + 1e-6 && overlapEnd >= spanEnd - 1e-6) {
          effectiveRunM = round2(Math.max(0.01, runTotalM - cutRunM));
          // The full notch was removed from cut length, so within the trimmed strip there is no internal void
          stripCutoutSpan = 0;
          stripCutoutRun = 0;
        }
      }
    }

    const finalCutLenM = applyPatternAndAllowance(effectiveRunM, patternRepeatM, cuttingAllowanceM);
    const stripAreaM2 = round2(finalCutLenM * rollWidthM);
    const grossUsedRect = usedWidthM * effectiveRunM;
    const innerCutoutArea = stripCutoutSpan * stripCutoutRun;
    const stripNetAreaM2 = round2(Math.max(0, grossUsedRect - innerCutoutArea));
    const stripWasteM2 = round2(Math.max(0, stripAreaM2 - stripNetAreaM2));

    if (finalCutLenM > rollLengthM) {
      warnings.push(
        `طول الشريحة ${i + 1} (${finalCutLenM.toFixed(2)} m) في "${room.name}" يتجاوز طول الرول المتاح (${rollLengthM.toFixed(2)} m). يلزم لحام/وصلة إضافية.`,
      );
    } else if (finalCutLenM > remainingOnRoll) {
      currentRoll += 1;
      remainingOnRoll = rollLengthM;
    }
    remainingOnRoll = Math.max(0, round2(remainingOnRoll - finalCutLenM));

    const pieceId = `${projectId}:${room.id}:S${i + 1}`;
    const status = pieceStatuses[pieceId] ?? room.status ?? 'قيد الانتظار';

    strips.push({
      pieceId,
      roomId: room.id,
      roomName: room.name,
      stripIndex: i + 1,
      totalStrips: stripCount,
      rollNumber: currentRoll,
      rollWidthM: round2(rollWidthM),
      cutLengthM: finalCutLenM,
      cutWidthM: round2(rollWidthM),
      usedWidthM,
      remnantWidthM,
      isRotated,
      isLShapeCutout,
      cutoutLengthM: stripCutoutRun,
      cutoutWidthM: stripCutoutSpan,
      netAreaM2: stripNetAreaM2,
      stripAreaM2,
      wasteAreaM2: stripWasteM2,
      status,
    });

    totalOrdered += stripAreaM2;
  }

  return {
    orientation,
    stripCount,
    stripRunLengthM: round2(runTotalM),
    stripSpanWidthM: round2(spanTotalM),
    orderedAreaM2: round2(totalOrdered),
    strips,
    rollsNeeded: currentRoll - startRollNumber + 1,
    warnings,
  };
}

export function calcRoomCutPlan(
  projectId: string,
  room: RoomInput,
  config: Pick<ProjectConfig, 'rollWidthM' | 'rollLengthM' | 'allowAutoRotate' | 'patternRepeatM' | 'cuttingAllowanceM'>,
  pieceStatuses: Record<string, PieceStatus> = {},
  startRollNumber = 1,
): RoomCutPlan {
  const net = roomNetArea(room);
  const allowRotate =
    room.pileDirectionOverride === 'directional'
      ? false
      : config.allowAutoRotate || room.pileDirectionOverride === 'free';

  const normalPlan = buildOrientationPlan(
    projectId,
    room,
    config.rollWidthM,
    config.rollLengthM,
    config.patternRepeatM,
    config.cuttingAllowanceM,
    'normal',
    pieceStatuses,
    startRollNumber,
  );

  let chosen = normalPlan;
  if (allowRotate) {
    const rotatedPlan = buildOrientationPlan(
      projectId,
      room,
      config.rollWidthM,
      config.rollLengthM,
      config.patternRepeatM,
      config.cuttingAllowanceM,
      'rotated',
      pieceStatuses,
      startRollNumber,
    );
    if (rotatedPlan.orderedAreaM2 < normalPlan.orderedAreaM2 - 1e-6) {
      chosen = rotatedPlan;
    }
  }

  const ordered = round2(chosen.orderedAreaM2);
  const wasteArea = round2(Math.max(0, ordered - net));
  const wastePct = ordered > 0 ? round2((wasteArea / ordered) * 100) : 0;

  return {
    roomId: room.id,
    roomName: room.name,
    shape: room.shape,
    netAreaM2: net,
    orderedAreaM2: ordered,
    wasteAreaM2: wasteArea,
    wastePct,
    orientation: chosen.orientation,
    rollWidthM: round2(config.rollWidthM),
    rollLengthM: round2(config.rollLengthM),
    rollsNeeded: chosen.rollsNeeded,
    strips: chosen.strips,
    warnings: chosen.warnings,
  };
}

export function calculateProjectCutting(
  projectId: string,
  rooms: RoomInput[],
  config: Pick<ProjectConfig, 'rollWidthM' | 'rollLengthM' | 'allowAutoRotate' | 'patternRepeatM' | 'cuttingAllowanceM'>,
  pieceStatuses: Record<string, PieceStatus> = {},
): ProjectCuttingSummary {
  const roomPlans: RoomCutPlan[] = [];
  const allPieces: CutStripPiece[] = [];
  const warnings: string[] = [];

  let nextRoll = 1;
  let totalNet = 0;
  let totalOrdered = 0;

  for (const room of rooms) {
    const plan = calcRoomCutPlan(projectId, room, config, pieceStatuses, nextRoll);
    nextRoll += plan.rollsNeeded;
    totalNet += plan.netAreaM2;
    totalOrdered += plan.orderedAreaM2;
    roomPlans.push(plan);
    allPieces.push(...plan.strips);
    warnings.push(...plan.warnings);
  }

  const roundedNet = round2(totalNet);
  const roundedOrdered = round2(totalOrdered);
  const totalWaste = round2(Math.max(0, roundedOrdered - roundedNet));
  const totalWastePct = roundedOrdered > 0 ? round2((totalWaste / roundedOrdered) * 100) : 0;
  const totalRollsNeeded = roomPlans.reduce((sum, p) => sum + p.rollsNeeded, 0);

  if (rooms.length > 0 && config.allowAutoRotate) {
    warnings.push(
      'تنبيه: المقارنة الحالية تستخدم خوارزمية توجيه أساسية لكل غرفة على حدة (ليست تحسيناً شاملاً متقدماً لتجميع البواقي بين الغرف).',
    );
  }

  return {
    rooms: roomPlans,
    allPieces,
    totalNetAreaM2: roundedNet,
    totalOrderedAreaM2: roundedOrdered,
    totalWasteAreaM2: totalWaste,
    totalWastePct,
    totalRollsNeeded,
    warnings,
  };
}
