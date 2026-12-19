import {
  CutStripPiece,
  MaterialCutGroup,
  PatternMatchStatus,
  PieceStatus,
  ProjectConfig,
  ProjectCuttingSummary,
  RollPackEntry,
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

function roundCurrencyLocal(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  if (abs === 0) return 0;
  if (abs >= 1e14) return sign * (Math.round((abs + 1e-9) * 100) / 100);
  const fixed = abs.toFixed(10);
  const dot = fixed.indexOf('.');
  const intPart = dot === -1 ? fixed : fixed.slice(0, dot);
  const fracPart = dot === -1 ? '000' : fixed.slice(dot + 1);
  const cents = BigInt(intPart) * 100n + BigInt(fracPart.slice(0, 2));
  const thirdDigit = Number(fracPart[2] ?? '0');
  const roundedCents = thirdDigit >= 5 ? cents + 1n : cents;
  return sign * (Number(roundedCents) / 100);
}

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
  const cleaned = Math.round(n * 1e9) / 1e9;
  return Object.is(cleaned, -0) ? 0 : cleaned;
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

function positiveMod(val: number, period: number): number {
  if (period <= GEOM_TOL) return 0;
  const r = ((val % period) + period) % period;
  return Math.abs(r - period) <= GEOM_TOL || r <= GEOM_TOL ? 0 : cleanGeom(r);
}

interface CutoutIntersection {
  hasCutout: boolean;
  cutoutLengthM: number;
  cutoutWidthM: number;
  cutoutOffsetRunM: number;
  cutoutOffsetSpanM: number;
  cutoutAreaM2: number;
}

/**
 * Computes the EXACT geometric intersection between a cut piece's installed
 * rectangle `[pieceRunStart..pieceRunEnd] × [spanStart..spanEnd]` and the
 * room's L-shape cutout `[cutRunStart..runTotalM] × [cutSpanStart..spanTotalM]`.
 */
function intersectPieceWithCutout(
  roomShape: RoomInput['shape'],
  runTotalM: number,
  spanTotalM: number,
  cutRunM: number,
  cutSpanM: number,
  pieceRunStartM: number,
  pieceRunEndM: number,
  spanStartM: number,
  spanEndM: number,
): CutoutIntersection {
  if (roomShape !== 'lshape' || cutRunM <= GEOM_TOL || cutSpanM <= GEOM_TOL) {
    return {
      hasCutout: false,
      cutoutLengthM: 0,
      cutoutWidthM: 0,
      cutoutOffsetRunM: 0,
      cutoutOffsetSpanM: 0,
      cutoutAreaM2: 0,
    };
  }
  const cutRunStart = runTotalM - cutRunM;
  const cutSpanStart = spanTotalM - cutSpanM;

  const ovRunStart = Math.max(pieceRunStartM, cutRunStart);
  const ovRunEnd = Math.min(pieceRunEndM, runTotalM);
  const ovSpanStart = Math.max(spanStartM, cutSpanStart);
  const ovSpanEnd = Math.min(spanEndM, spanTotalM);

  const overlapRun = cleanGeom(Math.max(0, ovRunEnd - ovRunStart));
  const overlapSpan = cleanGeom(Math.max(0, ovSpanEnd - ovSpanStart));

  if (overlapRun <= GEOM_TOL || overlapSpan <= GEOM_TOL) {
    return {
      hasCutout: false,
      cutoutLengthM: 0,
      cutoutWidthM: 0,
      cutoutOffsetRunM: 0,
      cutoutOffsetSpanM: 0,
      cutoutAreaM2: 0,
    };
  }

  return {
    hasCutout: true,
    cutoutLengthM: overlapRun,
    cutoutWidthM: overlapSpan,
    cutoutOffsetRunM: cleanGeom(Math.max(0, ovRunStart - pieceRunStartM)),
    cutoutOffsetSpanM: cleanGeom(Math.max(0, ovSpanStart - spanStartM)),
    cutoutAreaM2: cleanGeom(overlapRun * overlapSpan),
  };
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
  patternMatchStatus: PatternMatchStatus;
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
    patternMatchStatus: 'none',
    warnings: [reason],
  };
}

export interface RoomEffectiveSpec {
  rollWidthM: number;
  rollLengthM: number;
  patternRepeatM: number;
  patternStartOffsetM?: number;
  cuttingAllowanceM: number;
  allowAutoRotate: boolean;
  allowSeams: boolean;
  materialPricePerM2: number;
  materialKey: string;
  materialName: string;
  catalogItemId: string | null;
  lotNumber?: string;
  pileConstraint: string;
  groupKey: string;
}

export function resolveRoomEffectiveSpec(
  room: RoomInput,
  projectConfig: Pick<
    ProjectConfig,
    'rollWidthM' | 'rollLengthM' | 'allowAutoRotate' | 'allowSeams' | 'patternRepeatM' | 'cuttingAllowanceM' | 'materialPricePerM2'
  >,
): RoomEffectiveSpec {
  const rollWidthM = cleanGeom(room.rollWidthM ?? projectConfig.rollWidthM);
  const rollLengthM = cleanGeom(room.rollLengthM ?? projectConfig.rollLengthM);
  const patternRepeatM = cleanGeom(room.patternRepeatM ?? projectConfig.patternRepeatM);
  const cuttingAllowanceM = cleanGeom(room.cuttingAllowanceM ?? projectConfig.cuttingAllowanceM);
  const allowSeams = (room.allowSeams ?? projectConfig.allowSeams) !== false;
  const allowAutoRotate =
    room.pileDirectionOverride === 'directional'
      ? false
      : (room.allowAutoRotate ?? projectConfig.allowAutoRotate) || room.pileDirectionOverride === 'free';
  const materialPricePerM2 = room.materialPricePerM2 ?? projectConfig.materialPricePerM2;

  const catalogItemId = room.catalogItemId ?? null;
  const materialName = (room.materialName?.trim() || 'خامة المشروع الافتراضية');
  const materialKey = catalogItemId
    ? `cat:${catalogItemId}`
    : room.materialName?.trim()
      ? `mat:${room.materialName.trim()}`
      : 'default';
  const lotNumber = room.lotNumber?.trim() || undefined;
  const pileConstraint =
    room.pileDirectionOverride === 'directional'
      ? 'directional'
      : room.pileDirectionOverride === 'free'
        ? 'free'
        : allowAutoRotate
          ? 'auto'
          : 'locked';

  const groupKey = [
    materialKey,
    `w=${rollWidthM}`,
    `l=${rollLengthM}`,
    `pile=${pileConstraint}`,
    `rep=${patternRepeatM}`,
    `allow=${cuttingAllowanceM}`,
    `lot=${lotNumber ?? ''}`,
    room.patternStartOffsetM !== undefined ? `phase=${cleanGeom(room.patternStartOffsetM)}` : 'phase=none',
  ].join('|');

  return {
    rollWidthM,
    rollLengthM,
    patternRepeatM,
    patternStartOffsetM: room.patternStartOffsetM,
    cuttingAllowanceM,
    allowAutoRotate,
    allowSeams,
    materialPricePerM2,
    materialKey,
    materialName,
    catalogItemId,
    lotNumber,
    pileConstraint,
    groupKey,
  };
}

interface RollCursorState {
  rollNumber: number;
  usedLengthM: number;
}

function allocatePieceOnGroupRolls(
  cutLengthM: number,
  rollLengthM: number,
  patternRepeatM: number,
  patternStartOffsetM: number | undefined,
  cursor: RollCursorState,
): {
  rollNumber: number;
  rollStartOffsetM: number;
  rollEndOffsetM: number;
  alignmentWasteM: number;
  nextCursor: RollCursorState;
} {
  let activeRoll = cursor.rollNumber;
  let rollPos = cursor.usedLengthM;
  let alignmentWasteM = 0;

  if (patternRepeatM > 0 && patternStartOffsetM !== undefined && rollPos > GEOM_TOL) {
    const desiredPhase = positiveMod(patternStartOffsetM, patternRepeatM);
    const currentPhase = positiveMod(patternStartOffsetM + rollPos, patternRepeatM);
    const delta = positiveMod(desiredPhase - currentPhase, patternRepeatM);
    if (rollPos + delta + cutLengthM <= rollLengthM + GEOM_TOL) {
      alignmentWasteM = delta;
      rollPos = cleanGeom(rollPos + delta);
    } else {
      activeRoll += 1;
      rollPos = 0;
      alignmentWasteM = 0;
    }
  } else if (rollPos + cutLengthM > rollLengthM + GEOM_TOL) {
    activeRoll += 1;
    rollPos = 0;
  }

  const startOffset = cleanGeom(rollPos);
  const endOffset = cleanGeom(rollPos + cutLengthM);
  return {
    rollNumber: activeRoll,
    rollStartOffsetM: startOffset,
    rollEndOffsetM: endOffset,
    alignmentWasteM,
    nextCursor: { rollNumber: activeRoll, usedLengthM: endOffset },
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
  initialCursor: RollCursorState,
  specMeta?: {
    materialKey?: string;
    materialName?: string;
    lotNumber?: string;
    patternStartOffsetM?: number;
  },
): OrientationPlan & { endCursor: RollCursorState } {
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
    return {
      ...makeRejectedOrientation(
        orientation,
        runTotalM,
        spanTotalM,
        `رُفض مخطط "${room.name}": عدد الشرائح المطلوب (${rawStripCount}) يتجاوز الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_STRIPS_PER_ROOM} شريحة للغرفة).`,
      ),
      endCursor: initialCursor,
    };
  }
  const stripCount = Math.max(1, rawStripCount);

  const maxFullSegmentM = maxSegmentFromRoll(rollLengthM, patternRepeatM);
  if (patternRepeatM > 0 && maxFullSegmentM < patternRepeatM - GEOM_TOL) {
    return {
      ...makeRejectedOrientation(
        orientation,
        runTotalM,
        spanTotalM,
        `رُفض مخطط "${room.name}": طول الرول (${rollLengthM} m) أصغر من تكرار النقشة المطلوب (${patternRepeatM} m).`,
      ),
      endCursor: initialCursor,
    };
  }

  const warnings: string[] = [];
  const strips: CutStripPiece[] = [];

  let cursor: RollCursorState = { ...initialCursor };
  let totalOrdered = 0;
  let seamCount = Math.max(0, stripCount - 1);
  let patternCheckNeeded = false;
  let patternAligned = false;

  for (let i = 0; i < stripCount; i++) {
    const spanStart = cleanGeom(i * rollWidthM);
    const spanEnd = cleanGeom(Math.min(spanTotalM, spanStart + rollWidthM));
    const usedWidthM = cleanGeom(spanEnd - spanStart);
    const remnantWidthM = cleanGeom(Math.max(0, rollWidthM - usedWidthM));

    // Check if the entire strip's width sits cleanly inside the L-cutout span
    let effectiveRunM = cleanGeom(runTotalM);
    if (room.shape === 'lshape' && cutSpanM > GEOM_TOL && cutRunM > GEOM_TOL) {
      const cutStartSpan = spanTotalM - cutSpanM;
      const overlapStart = Math.max(spanStart, cutStartSpan);
      const overlapEnd = Math.min(spanEnd, spanTotalM);
      if (overlapEnd > overlapStart + GEOM_TOL) {
        if (overlapStart <= spanStart + GEOM_TOL && overlapEnd >= spanEnd - GEOM_TOL) {
          effectiveRunM = cleanGeom(Math.max(0.01, runTotalM - cutRunM));
        }
      }
    }

    const allowanceTotalM = cleanGeom(cuttingAllowanceM);
    const baseWithAllowM = cleanGeom(effectiveRunM + allowanceTotalM);
    const finalCutLenM = applyPatternAndAllowance(effectiveRunM, patternRepeatM, allowanceTotalM);
    const patternExtraTotalM = cleanGeom(Math.max(0, finalCutLenM - baseWithAllowM));

    // Case A: Strip exceeds a single roll length -> split along run length when seams allowed
    if (finalCutLenM > rollLengthM + GEOM_TOL) {
      if (!allowSeams) {
        return {
          ...makeRejectedOrientation(
            orientation,
            runTotalM,
            spanTotalM,
            `رُفض مخطط "${room.name}": طول الشريحة ${i + 1} (${finalCutLenM} m) يتجاوز طول الرول المتاح (${rollLengthM} m) والوصلات الطولية غير مسموح بها.`,
          ),
          endCursor: initialCursor,
        };
      }
      if (maxFullSegmentM <= GEOM_TOL) {
        return {
          ...makeRejectedOrientation(
            orientation,
            runTotalM,
            spanTotalM,
            `رُفض مخطط "${room.name}": لا يمكن تقسيم الشريحة ${i + 1} على طول الرول المتاح مع تكرار النقشة الحالي.`,
          ),
          endCursor: initialCursor,
        };
      }

      const minSegmentsNeeded = Math.ceil(finalCutLenM / maxFullSegmentM - GEOM_TOL);
      if (strips.length + minSegmentsNeeded > CUTTING_LIMITS.MAX_PIECES_PER_ROOM) {
        return {
          ...makeRejectedOrientation(
            orientation,
            runTotalM,
            spanTotalM,
            `رُفض مخطط "${room.name}": عدد القطع الناتجة بعد التقسيم يتجاوز الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_PIECES_PER_ROOM} قطعة للغرفة).`,
          ),
          endCursor: initialCursor,
        };
      }

      let remainingToCut = finalCutLenM;
      let runCursorM = 0;
      let remInstalledM = effectiveRunM;
      let remAllowanceM = allowanceTotalM;
      let remPatternM = patternExtraTotalM;
      let segIndex = 0;

      while (remainingToCut > GEOM_TOL) {
        if (strips.length >= CUTTING_LIMITS.MAX_PIECES_PER_ROOM) {
          return {
            ...makeRejectedOrientation(
              orientation,
              runTotalM,
              spanTotalM,
              `رُفض مخطط "${room.name}": تجاوز عدد القطع الناتجة الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_PIECES_PER_ROOM} قطعة للغرفة).`,
            ),
            endCursor: initialCursor,
          };
        }

        const remainingOnCurRoll = cleanGeom(Math.max(0, rollLengthM - cursor.usedLengthM));
        let availOnRoll = maxSegmentFromRoll(remainingOnCurRoll, patternRepeatM);
        if (availOnRoll <= GEOM_TOL) {
          cursor = { rollNumber: cursor.rollNumber + 1, usedLengthM: 0 };
          availOnRoll = maxFullSegmentM;
        }

        const segLenM = cleanGeom(Math.min(remainingToCut, availOnRoll));
        if (segLenM <= GEOM_TOL) {
          return {
            ...makeRejectedOrientation(
              orientation,
              runTotalM,
              spanTotalM,
              `رُفض مخطط "${room.name}": تعذر تقسيم الشريحة ${i + 1} ضمن حدود طول الرول وتكرار النقشة.`,
            ),
            endCursor: initialCursor,
          };
        }

        // Decompose segment into installed floor length, cutting allowance, and pattern repeat extra
        const segInstalledM = cleanGeom(Math.min(remInstalledM, segLenM));
        const remAfterInst = cleanGeom(Math.max(0, segLenM - segInstalledM));
        const segAllowanceM = cleanGeom(Math.min(remAllowanceM, remAfterInst));
        const segPatternExtraM = cleanGeom(Math.min(remPatternM, Math.max(0, remAfterInst - segAllowanceM)));

        remInstalledM = cleanGeom(Math.max(0, remInstalledM - segInstalledM));
        remAllowanceM = cleanGeom(Math.max(0, remAllowanceM - segAllowanceM));
        remPatternM = cleanGeom(Math.max(0, remPatternM - segPatternExtraM));

        const pieceRunStartM = runCursorM;
        const pieceRunEndM = cleanGeom(runCursorM + segInstalledM);
        runCursorM = pieceRunEndM;

        // Exact geometric intersection with L-cutout after longitudinal splitting
        const cutIsec = intersectPieceWithCutout(
          room.shape,
          runTotalM,
          spanTotalM,
          cutRunM,
          cutSpanM,
          pieceRunStartM,
          pieceRunEndM,
          spanStart,
          spanEnd,
        );

        const segAreaM2 = cleanGeom(segLenM * rollWidthM);
        const grossInstalledAreaM2 = cleanGeom(segInstalledM * usedWidthM);
        const segNetAreaM2 = cleanGeom(Math.max(0, grossInstalledAreaM2 - cutIsec.cutoutAreaM2));
        const segWasteM2 = cleanGeom(Math.max(0, segAreaM2 - segNetAreaM2));

        const alloc = allocatePieceOnGroupRolls(
          segLenM,
          rollLengthM,
          patternRepeatM,
          specMeta?.patternStartOffsetM,
          cursor,
        );
        cursor = alloc.nextCursor;
        remainingToCut = cleanGeom(Math.max(0, remainingToCut - segLenM));

        const pieceId = `${projectId}:${room.id}:S${i + 1}-P${segIndex + 1}`;
        const status = pieceStatuses[pieceId] ?? room.status ?? 'قيد الانتظار';

        let pStatus: PatternMatchStatus = 'none';
        if (patternRepeatM > 0) {
          if (specMeta?.patternStartOffsetM !== undefined) {
            pStatus = 'matched';
            patternAligned = true;
          } else {
            pStatus = 'needs_field_check';
            patternCheckNeeded = true;
          }
        }

        strips.push({
          pieceId,
          roomId: room.id,
          roomName: room.name,
          stripIndex: i + 1,
          totalStrips: stripCount,
          rollNumber: alloc.rollNumber,
          rollWidthM: cleanGeom(rollWidthM),
          rollLengthM: cleanGeom(rollLengthM),
          cutLengthM: segLenM,
          cutWidthM: cleanGeom(rollWidthM),
          usedWidthM,
          remnantWidthM,
          isRotated,
          isLShapeCutout: cutIsec.hasCutout,
          cutoutLengthM: cutIsec.cutoutLengthM,
          cutoutWidthM: cutIsec.cutoutWidthM,
          cutoutOffsetRunM: cutIsec.cutoutOffsetRunM,
          cutoutOffsetSpanM: cutIsec.cutoutOffsetSpanM,
          installedLengthM: segInstalledM,
          allowanceLengthM: segAllowanceM,
          patternMatchExtraM: segPatternExtraM,
          patternAlignmentWasteM: alloc.alignmentWasteM,
          patternPhaseStartM:
            specMeta?.patternStartOffsetM !== undefined && patternRepeatM > 0
              ? positiveMod(specMeta.patternStartOffsetM, patternRepeatM)
              : undefined,
          patternMatchStatus: pStatus,
          runStartM: pieceRunStartM,
          runEndM: pieceRunEndM,
          spanStartM: spanStart,
          spanEndM: spanEnd,
          rollStartOffsetM: alloc.rollStartOffsetM,
          rollEndOffsetM: alloc.rollEndOffsetM,
          materialKey: specMeta?.materialKey,
          materialName: specMeta?.materialName,
          lotNumber: specMeta?.lotNumber,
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
      return {
        ...makeRejectedOrientation(
          orientation,
          runTotalM,
          spanTotalM,
          `رُفض مخطط "${room.name}": تجاوز عدد القطع الناتجة الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_PIECES_PER_ROOM} قطعة للغرفة).`,
        ),
        endCursor: initialCursor,
      };
    }

    const cutIsec = intersectPieceWithCutout(
      room.shape,
      runTotalM,
      spanTotalM,
      cutRunM,
      cutSpanM,
      0,
      effectiveRunM,
      spanStart,
      spanEnd,
    );

    const fullStripAreaM2 = cleanGeom(finalCutLenM * rollWidthM);
    const grossInstalledAreaM2 = cleanGeom(effectiveRunM * usedWidthM);
    const fullStripNetAreaM2 = cleanGeom(Math.max(0, grossInstalledAreaM2 - cutIsec.cutoutAreaM2));
    const stripWasteM2 = cleanGeom(Math.max(0, fullStripAreaM2 - fullStripNetAreaM2));

    const alloc = allocatePieceOnGroupRolls(
      finalCutLenM,
      rollLengthM,
      patternRepeatM,
      specMeta?.patternStartOffsetM,
      cursor,
    );
    cursor = alloc.nextCursor;

    let pStatus: PatternMatchStatus = 'none';
    if (patternRepeatM > 0 && (stripCount > 1 || seamCount > 0)) {
      if (specMeta?.patternStartOffsetM !== undefined) {
        pStatus = 'matched';
        patternAligned = true;
      } else {
        pStatus = 'needs_field_check';
        patternCheckNeeded = true;
      }
    }

    const pieceId = `${projectId}:${room.id}:S${i + 1}`;
    const status = pieceStatuses[pieceId] ?? room.status ?? 'قيد الانتظار';

    strips.push({
      pieceId,
      roomId: room.id,
      roomName: room.name,
      stripIndex: i + 1,
      totalStrips: stripCount,
      rollNumber: alloc.rollNumber,
      rollWidthM: cleanGeom(rollWidthM),
      rollLengthM: cleanGeom(rollLengthM),
      cutLengthM: finalCutLenM,
      cutWidthM: cleanGeom(rollWidthM),
      usedWidthM,
      remnantWidthM,
      isRotated,
      isLShapeCutout: cutIsec.hasCutout,
      cutoutLengthM: cutIsec.cutoutLengthM,
      cutoutWidthM: cutIsec.cutoutWidthM,
      cutoutOffsetRunM: cutIsec.cutoutOffsetRunM,
      cutoutOffsetSpanM: cutIsec.cutoutOffsetSpanM,
      installedLengthM: effectiveRunM,
      allowanceLengthM: allowanceTotalM,
      patternMatchExtraM: patternExtraTotalM,
      patternAlignmentWasteM: alloc.alignmentWasteM,
      patternPhaseStartM:
        specMeta?.patternStartOffsetM !== undefined && patternRepeatM > 0
          ? positiveMod(specMeta.patternStartOffsetM, patternRepeatM)
          : undefined,
      patternMatchStatus: pStatus,
      runStartM: 0,
      runEndM: effectiveRunM,
      spanStartM: spanStart,
      spanEndM: spanEnd,
      rollStartOffsetM: alloc.rollStartOffsetM,
      rollEndOffsetM: alloc.rollEndOffsetM,
      materialKey: specMeta?.materialKey,
      materialName: specMeta?.materialName,
      lotNumber: specMeta?.lotNumber,
      netAreaM2: fullStripNetAreaM2,
      stripAreaM2: fullStripAreaM2,
      wasteAreaM2: stripWasteM2,
      status,
    });

    totalOrdered += fullStripAreaM2;
  }

  const patternMatchStatus: PatternMatchStatus = patternCheckNeeded
    ? 'needs_field_check'
    : patternAligned
      ? 'matched'
      : 'none';

  if (patternCheckNeeded) {
    warnings.push(
      `مطابقة النقشة تحتاج تحققًا ميدانيًا في "${room.name}" لأن تكرار النقشة (${patternRepeatM} m) مفعّل دون تحديد نقطة بدء النقشة على الرول.`,
    );
  }

  const distinctRolls = new Set(strips.map((s) => s.rollNumber));

  return {
    isValid: true,
    orientation,
    stripCount,
    stripRunLengthM: cleanGeom(runTotalM),
    stripSpanWidthM: cleanGeom(spanTotalM),
    orderedAreaM2: cleanGeom(totalOrdered),
    strips,
    rollsNeeded: distinctRolls.size,
    seamCount,
    patternMatchStatus,
    warnings,
    endCursor: cursor,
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

function calcRoomPlanInternal(
  projectId: string,
  room: RoomInput,
  spec: RoomEffectiveSpec,
  pieceStatuses: Record<string, PieceStatus>,
  initialCursor: RollCursorState,
): { plan: RoomCutPlan; endCursor: RollCursorState } {
  const rollCheck = validateRollConfig({
    rollWidthM: spec.rollWidthM,
    rollLengthM: spec.rollLengthM,
    patternRepeatM: spec.patternRepeatM,
    cuttingAllowanceM: spec.cuttingAllowanceM,
  });
  if (!rollCheck.ok) {
    return {
      plan: makeRejectedRoomPlan(room, spec.rollWidthM, spec.rollLengthM, 'normal', [
        rollCheck.error ?? 'إعدادات الرول غير صالحة.',
      ]),
      endCursor: initialCursor,
    };
  }

  const roomCheck = validateRoomInput(room);
  if (!roomCheck.ok) {
    return {
      plan: makeRejectedRoomPlan(room, spec.rollWidthM, spec.rollLengthM, 'normal', [
        roomCheck.error ?? 'أبعاد الغرفة غير صالحة.',
      ]),
      endCursor: initialCursor,
    };
  }

  const net = roomNetArea(room);
  const specMeta = {
    materialKey: spec.materialKey,
    materialName: spec.materialName,
    lotNumber: spec.lotNumber,
    patternStartOffsetM: spec.patternStartOffsetM,
  };

  const normalPlan = buildOrientationPlan(
    projectId,
    room,
    spec.rollWidthM,
    spec.rollLengthM,
    spec.patternRepeatM,
    spec.cuttingAllowanceM,
    spec.allowSeams,
    'normal',
    pieceStatuses,
    initialCursor,
    specMeta,
  );

  let chosen = normalPlan;
  if (spec.allowAutoRotate) {
    const rotatedPlan = buildOrientationPlan(
      projectId,
      room,
      spec.rollWidthM,
      spec.rollLengthM,
      spec.patternRepeatM,
      spec.cuttingAllowanceM,
      spec.allowSeams,
      'rotated',
      pieceStatuses,
      initialCursor,
      specMeta,
    );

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
    return {
      plan: makeRejectedRoomPlan(room, spec.rollWidthM, spec.rollLengthM, chosen.orientation, chosen.warnings),
      endCursor: initialCursor,
    };
  }

  const ordered = cleanGeom(chosen.orderedAreaM2);
  const wasteArea = cleanGeom(Math.max(0, ordered - net));
  const wastePct = ordered > 0 ? round2((wasteArea / ordered) * 100) : 0;

  return {
    plan: {
      roomId: room.id,
      roomName: room.name,
      shape: room.shape,
      netAreaM2: net,
      orderedAreaM2: ordered,
      wasteAreaM2: wasteArea,
      wastePct,
      orientation: chosen.orientation,
      rollWidthM: spec.rollWidthM,
      rollLengthM: spec.rollLengthM,
      rollsNeeded: chosen.rollsNeeded,
      materialKey: spec.materialKey,
      materialName: spec.materialName,
      materialPricePerM2: spec.materialPricePerM2,
      lotNumber: spec.lotNumber,
      patternMatchStatus: chosen.patternMatchStatus,
      strips: chosen.strips,
      warnings: chosen.warnings,
      isValid: true,
    },
    endCursor: chosen.endCursor,
  };
}

export function calcRoomCutPlan(
  projectId: string,
  room: RoomInput,
  config: Pick<
    ProjectConfig,
    'rollWidthM' | 'rollLengthM' | 'allowAutoRotate' | 'allowSeams' | 'patternRepeatM' | 'cuttingAllowanceM'
  > & { materialPricePerM2?: number },
  pieceStatuses: Record<string, PieceStatus> = {},
  startRollNumber = 1,
): RoomCutPlan {
  const spec = resolveRoomEffectiveSpec(room, {
    ...config,
    materialPricePerM2: config.materialPricePerM2 ?? 0,
  });
  return calcRoomPlanInternal(
    projectId,
    room,
    spec,
    pieceStatuses,
    { rollNumber: startRollNumber, usedLengthM: 0 },
  ).plan;
}

export function calculateProjectCutting(
  projectId: string,
  rooms: RoomInput[],
  config: Pick<
    ProjectConfig,
    'rollWidthM' | 'rollLengthM' | 'allowAutoRotate' | 'allowSeams' | 'patternRepeatM' | 'cuttingAllowanceM'
  > & { materialPricePerM2?: number },
  pieceStatuses: Record<string, PieceStatus> = {},
): ProjectCuttingSummary {
  const rollCheck = validateRollConfig(config);
  if (!rollCheck.ok) {
    return {
      rooms: [],
      allPieces: [],
      rollPacks: [],
      materialGroups: [],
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
      rollPacks: [],
      materialGroups: [],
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

  const baseConfigWithPrice = {
    ...config,
    materialPricePerM2: config.materialPricePerM2 ?? 0,
  };

  // Group rooms deterministically by full material/roll/pile/repeat/lot compatibility key
  interface GroupAccumulator {
    spec: RoomEffectiveSpec;
    rooms: { room: RoomInput; index: number }[];
  }
  const groupOrder: string[] = [];
  const groupMap = new Map<string, GroupAccumulator>();
  rooms.forEach((room, index) => {
    const spec = resolveRoomEffectiveSpec(room, baseConfigWithPrice);
    if (!groupMap.has(spec.groupKey)) {
      groupOrder.push(spec.groupKey);
      groupMap.set(spec.groupKey, { spec, rooms: [] });
    }
    groupMap.get(spec.groupKey)!.rooms.push({ room, index });
  });

  const roomPlanByIdx: RoomCutPlan[] = new Array(rooms.length);
  const rollPacks: RollPackEntry[] = [];
  const materialGroups: MaterialCutGroup[] = [];
  const warnings: string[] = [];
  let allPiecesCount = 0;
  let allValid = true;
  let nextGlobalRoll = 1;

  for (const gKey of groupOrder) {
    const grp = groupMap.get(gKey)!;
    let cursor: RollCursorState = { rollNumber: nextGlobalRoll, usedLengthM: 0 };
    const grpPieces: CutStripPiece[] = [];
    const grpWarnings: string[] = [];
    let grpNet = 0;
    let grpOrdered = 0;
    let grpPatternStatus: PatternMatchStatus = 'none';
    const rollPiecesMap = new Map<number, CutStripPiece[]>();

    for (const item of grp.rooms) {
      const startCursor: RollCursorState = { ...cursor };
      const { plan, endCursor } = calcRoomPlanInternal(
        projectId,
        item.room,
        grp.spec,
        pieceStatuses,
        startCursor,
      );

      if (plan.isValid === false) {
        allValid = false;
      }

      if (allPiecesCount + plan.strips.length > CUTTING_LIMITS.MAX_TOTAL_PIECES_PER_PROJECT) {
        return {
          rooms: [],
          allPieces: [],
          rollPacks: [],
          materialGroups: [],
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

      allPiecesCount += plan.strips.length;
      if (plan.strips.length > 0) {
        cursor = endCursor;
      }

      for (const piece of plan.strips) {
        const list = rollPiecesMap.get(piece.rollNumber) ?? [];
        list.push(piece);
        rollPiecesMap.set(piece.rollNumber, list);
        grpPieces.push(piece);
      }

      grpNet += plan.netAreaM2;
      grpOrdered += plan.orderedAreaM2;
      if (plan.patternMatchStatus === 'needs_field_check') {
        grpPatternStatus = 'needs_field_check';
      } else if (plan.patternMatchStatus === 'matched' && grpPatternStatus === 'none') {
        grpPatternStatus = 'matched';
      }

      roomPlanByIdx[item.index] = plan;
      grpWarnings.push(...plan.warnings);
    }

    const rollEntries: RollPackEntry[] = Array.from(rollPiecesMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([rollNum, pieces]) => {
        const usedEnd = Math.max(...pieces.map((p) => p.rollEndOffsetM ?? 0), 0);
        const usedLen = cleanGeom(Math.min(grp.spec.rollLengthM, usedEnd));
        const tailLen = cleanGeom(Math.max(0, grp.spec.rollLengthM - usedLen));
        return {
          rollNumber: rollNum,
          groupKey: gKey,
          materialName: grp.spec.materialName,
          lotNumber: grp.spec.lotNumber,
          rollWidthM: grp.spec.rollWidthM,
          rollLengthM: grp.spec.rollLengthM,
          usedLengthM: usedLen,
          tailLengthM: tailLen,
          pieceIds: pieces.map((p) => p.pieceId),
        };
      });

    if (rollEntries.length > 0) {
      nextGlobalRoll = Math.max(...rollEntries.map((r) => r.rollNumber)) + 1;
    }

    const cleanGrpNet = cleanGeom(grpNet);
    const cleanGrpOrd = cleanGeom(grpOrdered);
    const cleanGrpWaste = cleanGeom(Math.max(0, cleanGrpOrd - cleanGrpNet));
    const grpWastePct = cleanGrpOrd > 0 ? round2((cleanGrpWaste / cleanGrpOrd) * 100) : 0;
    const grpCost = roundCurrencyLocal(cleanGrpOrd * grp.spec.materialPricePerM2);

    rollPacks.push(...rollEntries);
    materialGroups.push({
      groupKey: gKey,
      materialName: grp.spec.materialName,
      catalogItemId: grp.spec.catalogItemId,
      lotNumber: grp.spec.lotNumber,
      rollWidthM: grp.spec.rollWidthM,
      rollLengthM: grp.spec.rollLengthM,
      patternRepeatM: grp.spec.patternRepeatM,
      cuttingAllowanceM: grp.spec.cuttingAllowanceM,
      pileConstraint: grp.spec.pileConstraint,
      materialPricePerM2: grp.spec.materialPricePerM2,
      roomIds: grp.rooms.map((x) => x.room.id),
      netAreaM2: cleanGrpNet,
      orderedAreaM2: cleanGrpOrd,
      wasteAreaM2: cleanGrpWaste,
      wastePct: grpWastePct,
      rollsNeeded: rollEntries.length,
      materialCost: grpCost,
      patternMatchStatus: grpPatternStatus,
      rolls: rollEntries,
      warnings: Array.from(new Set(grpWarnings)),
    });
    warnings.push(...grpWarnings);
  }

  const roomPlans = roomPlanByIdx.filter(Boolean);
  const allPieces = roomPlans.flatMap((p) => p.strips);
  const totalNet = roomPlans.reduce((s, p) => s + p.netAreaM2, 0);
  const totalOrdered = roomPlans.reduce((s, p) => s + p.orderedAreaM2, 0);
  const exactNet = cleanGeom(totalNet);
  const exactOrdered = cleanGeom(totalOrdered);
  const totalWaste = cleanGeom(Math.max(0, exactOrdered - exactNet));
  const totalWastePct = exactOrdered > 0 ? round2((totalWaste / exactOrdered) * 100) : 0;
  const totalRollsNeeded = rollPacks.length;

  return {
    rooms: roomPlans,
    allPieces,
    rollPacks,
    materialGroups,
    totalNetAreaM2: exactNet,
    totalOrderedAreaM2: exactOrdered,
    totalWasteAreaM2: totalWaste,
    totalWastePct,
    totalRollsNeeded,
    warnings: Array.from(new Set(warnings)),
    isValid: allValid,
  };
}
