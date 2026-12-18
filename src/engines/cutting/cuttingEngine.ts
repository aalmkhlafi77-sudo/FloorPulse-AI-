import {
  CutStripPiece,
  PieceStatus,
  ProjectConfig,
  ProjectCuttingSummary,
  RoomCutPlan,
  RoomInput,
} from '../../types';
import { toEnDigits } from '../../utils/format';

export interface ValidationResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

/**
 * Documented operational limits enforced before any cutting loop runs
 * (both manual entry and backup restore) to prevent UI freezes or excess memory.
 */
export const CUTTING_LIMITS = {
  MIN_ROOM_DIMENSION_M: 0.1,
  MAX_ROOM_DIMENSION_M: 500,
  MIN_ROLL_WIDTH_M: 0.2,
  MAX_ROLL_WIDTH_M: 12,
  MIN_ROLL_LENGTH_M: 1,
  MAX_ROLL_LENGTH_M: 200,
  MAX_PATTERN_REPEAT_M: 20,
  MAX_CUTTING_ALLOWANCE_M: 5,
  MAX_ROOMS_PER_PROJECT: 200,
  MAX_STRIPS_PER_ROOM: 500,
  MAX_PIECES_PER_ROOM: 1000,
  MAX_TOTAL_PIECES_PER_PROJECT: 5000,
} as const;

const GEOM_TOL = 1e-9;

/**
 * General 2-decimal rounding helper retained for percentages and display ratios.
 * For currency/financial rounding, use `roundCurrency` in `pricingEngine.ts`.
 * For geometric dimensions/areas, use `cleanGeom` to preserve full precision.
 */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Preserves full geometric measurement precision (sub-millimeter / nanometer resolution)
 * while stripping binary IEEE 754 noise such as `27.299999999999997` -> `27.3`.
 * Never truncates cut lengths like `4.004` down to `4.00`.
 */
export function cleanGeom(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1e9) / 1e9;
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
  const trimmed = toEnDigits(raw).trim();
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
  if (input.lengthM < CUTTING_LIMITS.MIN_ROOM_DIMENSION_M || input.widthM < CUTTING_LIMITS.MIN_ROOM_DIMENSION_M) {
    return {
      ok: false,
      error: `أبعاد الغرفة يجب أن لا تقل عن ${CUTTING_LIMITS.MIN_ROOM_DIMENSION_M} متر.`,
    };
  }
  if (input.lengthM > CUTTING_LIMITS.MAX_ROOM_DIMENSION_M || input.widthM > CUTTING_LIMITS.MAX_ROOM_DIMENSION_M) {
    return {
      ok: false,
      error: `أبعاد الغرفة تتجاوز الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_ROOM_DIMENSION_M} متر).`,
    };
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
  if (config.rollWidthM < CUTTING_LIMITS.MIN_ROLL_WIDTH_M || config.rollWidthM > CUTTING_LIMITS.MAX_ROLL_WIDTH_M) {
    return {
      ok: false,
      error: `عرض الرول يجب أن يكون بين ${CUTTING_LIMITS.MIN_ROLL_WIDTH_M} و ${CUTTING_LIMITS.MAX_ROLL_WIDTH_M} متر.`,
    };
  }
  if (!isFinitePositive(config.rollLengthM)) {
    return { ok: false, error: 'طول الرول يجب أن يكون أكبر من الصفر.' };
  }
  if (config.rollLengthM < CUTTING_LIMITS.MIN_ROLL_LENGTH_M || config.rollLengthM > CUTTING_LIMITS.MAX_ROLL_LENGTH_M) {
    return {
      ok: false,
      error: `طول الرول يجب أن يكون بين ${CUTTING_LIMITS.MIN_ROLL_LENGTH_M} و ${CUTTING_LIMITS.MAX_ROLL_LENGTH_M} متر.`,
    };
  }
  if (!isFiniteNonNegative(config.patternRepeatM)) {
    return { ok: false, error: 'تكرار النقشة لا يمكن أن يكون سالباً.' };
  }
  if (config.patternRepeatM > CUTTING_LIMITS.MAX_PATTERN_REPEAT_M) {
    return {
      ok: false,
      error: `تكرار النقشة يتجاوز الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_PATTERN_REPEAT_M} متر).`,
    };
  }
  if (!isFiniteNonNegative(config.cuttingAllowanceM)) {
    return { ok: false, error: 'سماحية القص لا يمكن أن تكون سالبة.' };
  }
  if (config.cuttingAllowanceM > CUTTING_LIMITS.MAX_CUTTING_ALLOWANCE_M) {
    return {
      ok: false,
      error: `سماحية القص تتجاوز الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_CUTTING_ALLOWANCE_M} متر).`,
    };
  }
  return { ok: true };
}

/** Exact net floor area in square meters preserving full geometric precision. */
export function roomNetArea(room: Pick<RoomInput, 'shape' | 'lengthM' | 'widthM' | 'cutLengthM' | 'cutWidthM'>): number {
  const gross = room.lengthM * room.widthM;
  if (room.shape === 'lshape') {
    const cutout = Math.max(0, room.cutLengthM) * Math.max(0, room.cutWidthM);
    return cleanGeom(Math.max(0, gross - cutout));
  }
  return cleanGeom(gross);
}

/**
 * Aligns a strip length upward to a pattern repeat step when patternRepeatM > 0.
 * Never rounds down cut lengths (e.g. `4.004` stays `4.004`).
 */
function applyPatternAndAllowance(rawLengthM: number, patternRepeatM: number, allowanceM: number): number {
  let len = rawLengthM + allowanceM;
  if (patternRepeatM > 0) {
    const steps = Math.ceil(len / patternRepeatM - GEOM_TOL);
    len = steps * patternRepeatM;
  }
  return cleanGeom(len);
}

/** Maximum executable single-segment length allowed from a given remaining roll length. */
function maxSegmentFromRoll(remainingM: number, patternRepeatM: number): number {
  if (remainingM <= GEOM_TOL) return 0;
  if (patternRepeatM > 0) {
    const steps = Math.floor((remainingM + GEOM_TOL) / patternRepeatM);
    return cleanGeom(steps * patternRepeatM);
  }
  return cleanGeom(remainingM);
}

interface OrientationPlan {
  isValid: boolean;
  orientation: 'normal' | 'rotated';
  stripCount: number;
  stripRunLengthM: number;
  stripSpanWidthM: number;
  orderedAreaM2: number;
  strips: CutStripPiece[];
  rollsNeeded: number;
  seamCount: number;
  warnings: string[];
}

function makeRejectedOrientation(
  orientation: 'normal' | 'rotated',
  runTotalM: number,
  spanTotalM: number,
  reason: string,
): OrientationPlan {
  return {
    isValid: false,
    orientation,
    stripCount: 0,
    stripRunLengthM: cleanGeom(runTotalM),
    stripSpanWidthM: cleanGeom(spanTotalM),
    orderedAreaM2: 0,
    strips: [],
    rollsNeeded: 0,
    seamCount: 0,
    warnings: [reason],
  };
}

function buildOrientationPlan(
  projectId: string,
  room: RoomInput,
  rollWidthM: number,
  rollLengthM: number,
  patternRepeatM: number,
  cuttingAllowanceM: number,
  allowSeams: boolean,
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

  // Pre-loop strip count check (F06)
  const rawStripCount = Math.ceil(spanTotalM / rollWidthM - GEOM_TOL);
  if (!Number.isFinite(rawStripCount) || rawStripCount > CUTTING_LIMITS.MAX_STRIPS_PER_ROOM) {
    return makeRejectedOrientation(
      orientation,
      runTotalM,
      spanTotalM,
      `رُفض مخطط "${room.name}": عدد الشرائح المطلوب (${rawStripCount}) يتجاوز الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_STRIPS_PER_ROOM} شريحة للغرفة).`,
    );
  }
  const stripCount = Math.max(1, rawStripCount);

  const maxFullSegmentM = maxSegmentFromRoll(rollLengthM, patternRepeatM);
  if (patternRepeatM > 0 && maxFullSegmentM < patternRepeatM - GEOM_TOL) {
    return makeRejectedOrientation(
      orientation,
      runTotalM,
      spanTotalM,
      `رُفض مخطط "${room.name}": طول الرول (${rollLengthM} m) أصغر من تكرار النقشة المطلوب (${patternRepeatM} m).`,
    );
  }

  const warnings: string[] = [];
  const strips: CutStripPiece[] = [];

  let currentRoll = startRollNumber;
  let remainingOnRoll = cleanGeom(rollLengthM);
  let totalOrdered = 0;
  let seamCount = 0;

  for (let i = 0; i < stripCount; i++) {
    const spanStart = i * rollWidthM;
    const spanEnd = Math.min(spanTotalM, spanStart + rollWidthM);
    const usedWidthM = cleanGeom(spanEnd - spanStart);
    const remnantWidthM = cleanGeom(Math.max(0, rollWidthM - usedWidthM));

    // L-shape cutout lies at the back-right corner: span in [spanTotalM - cutSpanM, spanTotalM], run in [runTotalM - cutRunM, runTotalM]
    let effectiveRunM = runTotalM;
    let stripCutoutSpan = 0;
    let stripCutoutRun = 0;
    let isLShapeCutout = false;

    if (room.shape === 'lshape' && cutSpanM > 0 && cutRunM > 0) {
      const cutStartSpan = spanTotalM - cutSpanM;
      const overlapStart = Math.max(spanStart, cutStartSpan);
      const overlapEnd = Math.min(spanEnd, spanTotalM);
      if (overlapEnd > overlapStart + GEOM_TOL) {
        isLShapeCutout = true;
        stripCutoutSpan = cleanGeom(overlapEnd - overlapStart);
        stripCutoutRun = cleanGeom(cutRunM);
        // If this entire strip's used span sits inside the cutout region, shorten the cut piece cleanly
        if (overlapStart <= spanStart + GEOM_TOL && overlapEnd >= spanEnd - GEOM_TOL) {
          effectiveRunM = cleanGeom(Math.max(0.01, runTotalM - cutRunM));
          stripCutoutSpan = 0;
          stripCutoutRun = 0;
        }
      }
    }

    const finalCutLenM = applyPatternAndAllowance(effectiveRunM, patternRepeatM, cuttingAllowanceM);
    const fullStripAreaM2 = cleanGeom(finalCutLenM * rollWidthM);
    const grossUsedRect = usedWidthM * effectiveRunM;
    const innerCutoutArea = stripCutoutSpan * stripCutoutRun;
    const fullStripNetAreaM2 = cleanGeom(Math.max(0, grossUsedRect - innerCutoutArea));

    // Case A: Strip exceeds a single roll length
    if (finalCutLenM > rollLengthM + GEOM_TOL) {
      if (!allowSeams) {
        return makeRejectedOrientation(
          orientation,
          runTotalM,
          spanTotalM,
          `رُفض مخطط "${room.name}": طول الشريحة ${i + 1} (${finalCutLenM} m) يتجاوز طول الرول المتاح (${rollLengthM} m) والوصلات غير مسموح بها.`,
        );
      }
      if (maxFullSegmentM <= GEOM_TOL) {
        return makeRejectedOrientation(
          orientation,
          runTotalM,
          spanTotalM,
          `رُفض مخطط "${room.name}": لا يمكن تقسيم الشريحة ${i + 1} على طول الرول المتاح مع تكرار النقشة الحالي.`,
        );
      }

      const minSegmentsNeeded = Math.ceil(finalCutLenM / maxFullSegmentM - GEOM_TOL);
      if (strips.length + minSegmentsNeeded > CUTTING_LIMITS.MAX_PIECES_PER_ROOM) {
        return makeRejectedOrientation(
          orientation,
          runTotalM,
          spanTotalM,
          `رُفض مخطط "${room.name}": عدد القطع الناتجة بعد التقسيم يتجاوز الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_PIECES_PER_ROOM} قطعة للغرفة).`,
        );
      }

      let remainingToCut = finalCutLenM;
      let remainingNet = fullStripNetAreaM2;
      let segIndex = 0;

      while (remainingToCut > GEOM_TOL) {
        if (strips.length >= CUTTING_LIMITS.MAX_PIECES_PER_ROOM) {
          return makeRejectedOrientation(
            orientation,
            runTotalM,
            spanTotalM,
            `رُفض مخطط "${room.name}": تجاوز عدد القطع الناتجة الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_PIECES_PER_ROOM} قطعة للغرفة).`,
          );
        }

        let availOnRoll = maxSegmentFromRoll(remainingOnRoll, patternRepeatM);
        if (availOnRoll <= GEOM_TOL) {
          currentRoll += 1;
          remainingOnRoll = cleanGeom(rollLengthM);
          availOnRoll = maxFullSegmentM;
        }

        const segLenM = cleanGeom(Math.min(remainingToCut, availOnRoll));
        if (segLenM <= GEOM_TOL) {
          return makeRejectedOrientation(
            orientation,
            runTotalM,
            spanTotalM,
            `رُفض مخطط "${room.name}": تعذر تقسيم الشريحة ${i + 1} ضمن حدود طول الرول وتكرار النقشة.`,
          );
        }

        const isLastSeg = remainingToCut - segLenM <= GEOM_TOL;
        const segAreaM2 = cleanGeom(segLenM * rollWidthM);
        const segNetAreaM2 = isLastSeg
          ? cleanGeom(Math.max(0, remainingNet))
          : cleanGeom(Math.min(remainingNet, (segLenM / finalCutLenM) * fullStripNetAreaM2));
        const segWasteM2 = cleanGeom(Math.max(0, segAreaM2 - segNetAreaM2));

        remainingOnRoll = cleanGeom(Math.max(0, remainingOnRoll - segLenM));
        remainingToCut = cleanGeom(Math.max(0, remainingToCut - segLenM));
        remainingNet = cleanGeom(Math.max(0, remainingNet - segNetAreaM2));

        const pieceId = `${projectId}:${room.id}:S${i + 1}-P${segIndex + 1}`;
        const status = pieceStatuses[pieceId] ?? room.status ?? 'قيد الانتظار';

        strips.push({
          pieceId,
          roomId: room.id,
          roomName: room.name,
          stripIndex: i + 1,
          totalStrips: stripCount,
          rollNumber: currentRoll,
          rollWidthM: cleanGeom(rollWidthM),
          cutLengthM: segLenM,
          cutWidthM: cleanGeom(rollWidthM),
          usedWidthM,
          remnantWidthM,
          isRotated,
          isLShapeCutout,
          cutoutLengthM: isLastSeg ? stripCutoutRun : 0,
          cutoutWidthM: isLastSeg ? stripCutoutSpan : 0,
          netAreaM2: segNetAreaM2,
          stripAreaM2: segAreaM2,
          wasteAreaM2: segWasteM2,
          status,
        });

        totalOrdered += segAreaM2;
        segIndex += 1;
      }

      seamCount += Math.max(0, segIndex - 1);
      warnings.push(
        `تم تقسيم الشريحة ${i + 1} (${finalCutLenM} m) في "${room.name}" إلى ${segIndex} قطع متوافقة مع طول الرول (${rollLengthM} m) مع ${segIndex - 1} وصلة/لحام.`,
      );
      continue;
    }

    // Case B: Single strip fits inside one roll
    if (strips.length + 1 > CUTTING_LIMITS.MAX_PIECES_PER_ROOM) {
      return makeRejectedOrientation(
        orientation,
        runTotalM,
        spanTotalM,
        `رُفض مخطط "${room.name}": تجاوز عدد القطع الناتجة الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_PIECES_PER_ROOM} قطعة للغرفة).`,
      );
    }

    if (finalCutLenM > remainingOnRoll + GEOM_TOL) {
      currentRoll += 1;
      remainingOnRoll = cleanGeom(rollLengthM);
    }
    remainingOnRoll = cleanGeom(Math.max(0, remainingOnRoll - finalCutLenM));

    const stripWasteM2 = cleanGeom(Math.max(0, fullStripAreaM2 - fullStripNetAreaM2));
    const pieceId = `${projectId}:${room.id}:S${i + 1}`;
    const status = pieceStatuses[pieceId] ?? room.status ?? 'قيد الانتظار';

    strips.push({
      pieceId,
      roomId: room.id,
      roomName: room.name,
      stripIndex: i + 1,
      totalStrips: stripCount,
      rollNumber: currentRoll,
      rollWidthM: cleanGeom(rollWidthM),
      cutLengthM: finalCutLenM,
      cutWidthM: cleanGeom(rollWidthM),
      usedWidthM,
      remnantWidthM,
      isRotated,
      isLShapeCutout,
      cutoutLengthM: stripCutoutRun,
      cutoutWidthM: stripCutoutSpan,
      netAreaM2: fullStripNetAreaM2,
      stripAreaM2: fullStripAreaM2,
      wasteAreaM2: stripWasteM2,
      status,
    });

    totalOrdered += fullStripAreaM2;
  }

  return {
    isValid: true,
    orientation,
    stripCount,
    stripRunLengthM: cleanGeom(runTotalM),
    stripSpanWidthM: cleanGeom(spanTotalM),
    orderedAreaM2: cleanGeom(totalOrdered),
    strips,
    rollsNeeded: strips.length > 0 ? currentRoll - startRollNumber + 1 : 0,
    seamCount,
    warnings,
  };
}

function makeRejectedRoomPlan(
  room: RoomInput,
  rollWidthM: number,
  rollLengthM: number,
  orientation: 'normal' | 'rotated',
  warnings: string[],
): RoomCutPlan {
  const safeNet = isFinitePositive(room.lengthM) && isFinitePositive(room.widthM) ? roomNetArea(room) : 0;
  return {
    roomId: room.id,
    roomName: room.name,
    shape: room.shape,
    netAreaM2: safeNet,
    orderedAreaM2: 0,
    wasteAreaM2: 0,
    wastePct: 0,
    orientation,
    rollWidthM: cleanGeom(rollWidthM),
    rollLengthM: cleanGeom(rollLengthM),
    rollsNeeded: 0,
    strips: [],
    warnings,
    isValid: false,
  };
}

export function calcRoomCutPlan(
  projectId: string,
  room: RoomInput,
  config: Pick<
    ProjectConfig,
    'rollWidthM' | 'rollLengthM' | 'allowAutoRotate' | 'allowSeams' | 'patternRepeatM' | 'cuttingAllowanceM'
  >,
  pieceStatuses: Record<string, PieceStatus> = {},
  startRollNumber = 1,
): RoomCutPlan {
  const rollCheck = validateRollConfig(config);
  if (!rollCheck.ok) {
    return makeRejectedRoomPlan(room, config.rollWidthM, config.rollLengthM, 'normal', [
      rollCheck.error ?? 'إعدادات الرول غير صالحة.',
    ]);
  }

  const roomCheck = validateRoomInput(room);
  if (!roomCheck.ok) {
    return makeRejectedRoomPlan(room, config.rollWidthM, config.rollLengthM, 'normal', [
      roomCheck.error ?? 'أبعاد الغرفة غير صالحة.',
    ]);
  }

  const net = roomNetArea(room);
  const allowSeams = config.allowSeams !== false;
  // Restricted directional pile MUST never rotate contrary to pile direction.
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
    allowSeams,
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
      allowSeams,
      'rotated',
      pieceStatuses,
      startRollNumber,
    );

    // Always prefer an executable (valid) plan over a cheaper invalid plan (F03).
    if (!normalPlan.isValid && rotatedPlan.isValid) {
      chosen = rotatedPlan;
    } else if (normalPlan.isValid && rotatedPlan.isValid) {
      if (rotatedPlan.orderedAreaM2 < normalPlan.orderedAreaM2 - GEOM_TOL) {
        chosen = rotatedPlan;
      } else if (
        Math.abs(rotatedPlan.orderedAreaM2 - normalPlan.orderedAreaM2) <= GEOM_TOL &&
        (rotatedPlan.seamCount < normalPlan.seamCount ||
          (rotatedPlan.seamCount === normalPlan.seamCount && rotatedPlan.rollsNeeded < normalPlan.rollsNeeded))
      ) {
        chosen = rotatedPlan;
      }
    }
  }

  if (!chosen.isValid) {
    return makeRejectedRoomPlan(room, config.rollWidthM, config.rollLengthM, chosen.orientation, chosen.warnings);
  }

  const ordered = cleanGeom(chosen.orderedAreaM2);
  const wasteArea = cleanGeom(Math.max(0, ordered - net));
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
    rollWidthM: cleanGeom(config.rollWidthM),
    rollLengthM: cleanGeom(config.rollLengthM),
    rollsNeeded: chosen.rollsNeeded,
    strips: chosen.strips,
    warnings: chosen.warnings,
    isValid: true,
  };
}

export function calculateProjectCutting(
  projectId: string,
  rooms: RoomInput[],
  config: Pick<
    ProjectConfig,
    'rollWidthM' | 'rollLengthM' | 'allowAutoRotate' | 'allowSeams' | 'patternRepeatM' | 'cuttingAllowanceM'
  >,
  pieceStatuses: Record<string, PieceStatus> = {},
): ProjectCuttingSummary {
  const rollCheck = validateRollConfig(config);
  if (!rollCheck.ok) {
    return {
      rooms: [],
      allPieces: [],
      totalNetAreaM2: 0,
      totalOrderedAreaM2: 0,
      totalWasteAreaM2: 0,
      totalWastePct: 0,
      totalRollsNeeded: 0,
      warnings: [rollCheck.error ?? 'إعدادات الرول غير صالحة.'],
      isValid: false,
    };
  }

  if (rooms.length > CUTTING_LIMITS.MAX_ROOMS_PER_PROJECT) {
    return {
      rooms: [],
      allPieces: [],
      totalNetAreaM2: 0,
      totalOrderedAreaM2: 0,
      totalWasteAreaM2: 0,
      totalWastePct: 0,
      totalRollsNeeded: 0,
      warnings: [
        `رُفض الحساب: عدد الغرف (${rooms.length}) يتجاوز الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_ROOMS_PER_PROJECT} غرفة للمشروع).`,
      ],
      isValid: false,
    };
  }

  const roomPlans: RoomCutPlan[] = [];
  const allPieces: CutStripPiece[] = [];
  const warnings: string[] = [];

  let nextRoll = 1;
  let totalNet = 0;
  let totalOrdered = 0;
  let allValid = true;

  for (const room of rooms) {
    const plan = calcRoomCutPlan(projectId, room, config, pieceStatuses, nextRoll);
    if (plan.isValid === false) {
      allValid = false;
    }

    if (allPieces.length + plan.strips.length > CUTTING_LIMITS.MAX_TOTAL_PIECES_PER_PROJECT) {
      return {
        rooms: [],
        allPieces: [],
        totalNetAreaM2: 0,
        totalOrderedAreaM2: 0,
        totalWasteAreaM2: 0,
        totalWastePct: 0,
        totalRollsNeeded: 0,
        warnings: [
          `رُفض الحساب: إجمالي عدد القطع الناتجة للمشروع يتجاوز الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_TOTAL_PIECES_PER_PROJECT} قطعة).`,
        ],
        isValid: false,
      };
    }

    nextRoll += plan.rollsNeeded;
    totalNet += plan.netAreaM2;
    totalOrdered += plan.orderedAreaM2;
    roomPlans.push(plan);
    allPieces.push(...plan.strips);
    warnings.push(...plan.warnings);
  }

  const exactNet = cleanGeom(totalNet);
  const exactOrdered = cleanGeom(totalOrdered);
  const totalWaste = cleanGeom(Math.max(0, exactOrdered - exactNet));
  const totalWastePct = exactOrdered > 0 ? round2((totalWaste / exactOrdered) * 100) : 0;
  const totalRollsNeeded = roomPlans.reduce((sum, p) => sum + p.rollsNeeded, 0);

  if (rooms.length > 0 && config.allowAutoRotate) {
    warnings.push(
      'تنبيه: المقارنة الحالية تستخدم خوارزمية توجيه أساسية لكل غرفة على حدة (ليست تحسيناً شاملاً متقدماً لتجميع البواقي بين الغرف).',
    );
  }

  return {
    rooms: roomPlans,
    allPieces,
    totalNetAreaM2: exactNet,
    totalOrderedAreaM2: exactOrdered,
    totalWasteAreaM2: totalWaste,
    totalWastePct,
    totalRollsNeeded,
    warnings,
    isValid: allValid,
  };
}
