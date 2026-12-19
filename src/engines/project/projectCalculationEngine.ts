import {
  AreaRugShape,
  CutStripPiece,
  FlooringSystem,
  PieceStatus,
  PricingSummary,
  ProjectConfig,
  ProjectCuttingSummary,
  ProjectRecord,
  RoomInput,
  TilePattern,
} from '../../types';
import {
  calculateProjectCutting,
  cleanGeom,
  CUTTING_LIMITS,
  isFiniteNonNegative,
  round2,
  validateRollConfig,
} from '../cutting/cuttingEngine';
import {
  AreaRugSystemSummary,
  calculateAreaRugSystem,
  calculateMosqueSystem,
  calculateProjectExtras,
  calculateTileSystem,
  FLOORING_SYSTEM_LABELS,
  MosqueSystemSummary,
  ProjectExtrasSummary,
  RUG_FINISHING_LABELS,
  RUG_SHAPE_LABELS,
  TILE_PATTERN_LABELS,
  TileSystemSummary,
} from '../flooring/flooringSystemsEngine';
import { calculatePricing, roundCurrency, validatePricingInput } from '../pricing/pricingEngine';

export interface ProjectBlockingError {
  code: string;
  scope: 'project' | 'room' | 'config';
  roomId?: string;
  roomName?: string;
  fields: string[];
  message: string;
  fixHint: string;
}

export type TrackableUnitKind = 'strip' | 'mosque_strip' | 'tile_box' | 'area_rug';

export interface TrackableUnit {
  pieceId: string;
  fingerprint: string;
  unitKind: TrackableUnitKind;
  flooringSystem: FlooringSystem;
  roomId: string;
  roomName: string;
  title: string;
  subtitle: string;
  dimensionsLabel: string;
  areaM2: number;
  rollNumber?: number;
  stripIndex?: number;
  totalUnits?: number;
  boxRangeLabel?: string;
  shapeLabel?: string;
  status: PieceStatus;
  isStaleStatus: boolean;
  qrPayload: {
    p: string;
    r: string;
    k: TrackableUnitKind;
    sys: FlooringSystem;
    fp: string;
    rn?: number;
    w?: number;
    l?: number;
    q?: number;
  };
}

export interface EffectiveAreasSummary {
  netAreaM2: number;
  orderedAreaM2: number;
  wasteAreaM2: number;
  wastePct: number;
}

export interface ProjectCalculationResult {
  projectId: string;
  system: FlooringSystem;
  systemLabel: string;
  hasRooms: boolean;
  isValid: boolean;
  hasBlockingError: boolean;
  isEstimated: boolean;
  blockingErrors: ProjectBlockingError[];
  warnings: string[];
  effectiveAreas: EffectiveAreasSummary;
  cuttingSummary: ProjectCuttingSummary;
  tileSummary: TileSystemSummary;
  mosqueSummary: MosqueSystemSummary;
  areaRugSummary: AreaRugSystemSummary;
  extrasSummary: ProjectExtrasSummary;
  pricing: PricingSummary;
  trackableUnits: TrackableUnit[];
}

export function resolveUnitStatus(
  project: Pick<ProjectRecord, 'pieceStatuses' | 'pieceFingerprints'>,
  pieceId: string,
  fingerprint: string,
  fallback: PieceStatus = 'قيد الانتظار',
): { status: PieceStatus; isStaleStatus: boolean } {
  const savedStatus = project.pieceStatuses?.[pieceId];
  if (!savedStatus) {
    return { status: fallback, isStaleStatus: false };
  }
  const savedFp = project.pieceFingerprints?.[pieceId];
  if (savedFp !== undefined && savedFp !== fingerprint) {
    return { status: 'قيد الانتظار', isStaleStatus: true };
  }
  return { status: savedStatus, isStaleStatus: false };
}

function validateExtrasAndPricingConfig(config: ProjectConfig): ProjectBlockingError[] {
  const errors: ProjectBlockingError[] = [];
  const baseCheck = validatePricingInput(config);
  if (!baseCheck.ok) {
    errors.push({
      code: 'INVALID_PRICING_CONFIG',
      scope: 'config',
      fields: ['materialPricePerM2', 'underlayPricePerM2', 'installPricePerM2', 'transportCost', 'discountAmount', 'vatRatePct'],
      message: baseCheck.error ?? 'إعدادات التسعير غير صالحة.',
      fixHint: 'تأكد من أن جميع الأسعار والضرائب أرقام صالحة غير سالبة.',
    });
  }

  const extraFields: { key: keyof ProjectConfig; label: string }[] = [
    { key: 'skirtingLinearM', label: 'طول النعلات' },
    { key: 'skirtingRatePerM', label: 'سعر متر النعلات' },
    { key: 'removalRatePerM2', label: 'سعر فك القديم' },
    { key: 'adhesiveRatePerM2', label: 'سعر الغراء/التجهيز' },
    { key: 'rugFinishingRatePerM', label: 'سعر تشطيب حواف القطع' },
  ];

  for (const item of extraFields) {
    const val = config[item.key];
    if (val !== undefined && !isFiniteNonNegative(val)) {
      errors.push({
        code: 'INVALID_EXTRA_RATE',
        scope: 'config',
        fields: [String(item.key)],
        message: `${item.label} لا يمكن أن يكون سالباً أو غير صالح.`,
        fixHint: `أدخل قيمة صفر أو أكبر لحقل ${item.label}.`,
      });
    }
  }

  return errors;
}

function buildStripUnits(
  project: ProjectRecord,
  system: 'roll' | 'mosque',
  strips: CutStripPiece[],
): TrackableUnit[] {
  const unitKind: TrackableUnitKind = system === 'mosque' ? 'mosque_strip' : 'strip';
  return strips.map((strip) => {
    // Fingerprint intentionally reflects actual cut geometry + material identity (not packed roll order)
    // so reordering rooms preserves unchanged pieces' status while true cut edits mark status stale.
    const fp = `${system}:${strip.roomId}:${strip.stripIndex}/${strip.totalStrips}:${strip.cutLengthM}x${strip.cutWidthM}:used${strip.usedWidthM}:rot${strip.isRotated ? 1 : 0}:cut${strip.cutoutLengthM}x${strip.cutoutWidthM}@${strip.cutoutOffsetRunM ?? 0},${strip.cutoutOffsetSpanM ?? 0}:mat=${strip.materialKey ?? 'default'}:lot=${strip.lotNumber ?? ''}`;
    const resolved = resolveUnitStatus(project, strip.pieceId, fp, strip.status);
    return {
      pieceId: strip.pieceId,
      fingerprint: fp,
      unitKind,
      flooringSystem: system,
      roomId: strip.roomId,
      roomName: strip.roomName,
      title: `${strip.roomName} — ${system === 'mosque' ? 'شريحة صف' : 'شريحة'} ${strip.stripIndex}/${strip.totalStrips}`,
      subtitle: `${strip.pieceId} • رول #${strip.rollNumber}${strip.materialName ? ` (${strip.materialName})` : ''}`,
      dimensionsLabel: `${strip.cutLengthM} m × ${strip.cutWidthM} m`,
      areaM2: strip.stripAreaM2,
      rollNumber: strip.rollNumber,
      stripIndex: strip.stripIndex,
      totalUnits: strip.totalStrips,
      status: resolved.status,
      isStaleStatus: resolved.isStaleStatus,
      qrPayload: {
        p: project.id,
        r: strip.roomId,
        k: unitKind,
        sys: system,
        fp,
        rn: strip.rollNumber,
        l: strip.cutLengthM,
        w: strip.cutWidthM,
      },
    };
  });
}

function buildTileUnits(project: ProjectRecord, tileSummary: TileSystemSummary): TrackableUnit[] {
  if (!tileSummary.isValid || tileSummary.boxesNeeded <= 0) return [];
  const totalBoxes = tileSummary.boxesNeeded;
  const maxTrackableRows = 200;
  const batchSize = totalBoxes > maxTrackableRows ? Math.ceil(totalBoxes / maxTrackableRows) : 1;
  const tileW = project.config.tileWidthCm ?? 50;
  const tileL = project.config.tileLengthCm ?? 50;
  const units: TrackableUnit[] = [];

  for (let start = 1, idx = 1; start <= totalBoxes; start += batchSize, idx++) {
    const end = Math.min(totalBoxes, start + batchSize - 1);
    const countInUnit = end - start + 1;
    const isBatched = batchSize > 1;
    const pieceId = isBatched
      ? `${project.id}:tiles:BATCH-${start}-${end}`
      : `${project.id}:tiles:BOX-${start}`;
    const fp = `tiles:${tileW}x${tileL}:ppb${tileSummary.piecesPerBox}:cov${tileSummary.boxCoverageM2}:tot${totalBoxes}:${start}-${end}`;
    const resolved = resolveUnitStatus(project, pieceId, fp, 'قيد الانتظار');
    const areaM2 = cleanGeom(countInUnit * tileSummary.boxCoverageM2);
    units.push({
      pieceId,
      fingerprint: fp,
      unitKind: 'tile_box',
      flooringSystem: 'tiles',
      roomId: 'tiles-project',
      roomName: isBatched ? `دفعة كراتين (${start}-${end})` : `كرتون بلاط #${start}`,
      title: isBatched ? `دفعة كراتين ${start}–${end} (${countInUnit} كرتون)` : `كرتون بلاط ${start} / ${totalBoxes}`,
      subtitle: `${pieceId} • ${tileSummary.piecesPerBox * countInUnit} بلاطة`,
      dimensionsLabel: `${tileW}×${tileL} سم • ${areaM2} م²`,
      areaM2,
      totalUnits: totalBoxes,
      boxRangeLabel: isBatched ? `${start}-${end}` : `${start}`,
      status: resolved.status,
      isStaleStatus: resolved.isStaleStatus,
      qrPayload: {
        p: project.id,
        r: 'tiles-project',
        k: 'tile_box',
        sys: 'tiles',
        fp,
        q: countInUnit,
      },
    });
  }
  return units;
}

function buildAreaRugUnits(
  project: ProjectRecord,
  rooms: RoomInput[],
  areaRugSummary: AreaRugSystemSummary,
): TrackableUnit[] {
  if (!areaRugSummary.isValid || areaRugSummary.totalPieces <= 0) return [];
  const totalPieces = areaRugSummary.totalPieces;
  const groupIfHuge = totalPieces > 200;
  const units: TrackableUnit[] = [];
  const finishing = project.config.rugFinishingType ?? 'overlock';

  for (let i = 0; i < areaRugSummary.pieces.length; i++) {
    const pieceInfo = areaRugSummary.pieces[i];
    const room = rooms[i];
    if (!pieceInfo || !room || pieceInfo.quantity <= 0) continue;
    const shape: AreaRugShape = pieceInfo.shape;
    const shapeLabel = RUG_SHAPE_LABELS[shape];
    const dimLabel =
      shape === 'round'
        ? `قطر ${room.lengthM} m (${shapeLabel})`
        : shape === 'square'
          ? `${room.lengthM} m × ${room.lengthM} m (${shapeLabel})`
          : `${room.lengthM} m × ${room.widthM} m (${shapeLabel})`;

    if (groupIfHuge) {
      const pieceId = `${project.id}:${room.id}:RUG-BATCH-${pieceInfo.quantity}`;
      const fp = `rug:${room.id}:${shape}:${room.lengthM}x${room.widthM}:batch${pieceInfo.quantity}:${finishing}`;
      const resolved = resolveUnitStatus(project, pieceId, fp, room.status ?? 'قيد الانتظار');
      units.push({
        pieceId,
        fingerprint: fp,
        unitKind: 'area_rug',
        flooringSystem: 'area_rug',
        roomId: room.id,
        roomName: room.name,
        title: `${room.name} — دفعة ${pieceInfo.quantity} قطعة`,
        subtitle: `${pieceId} • محيط ${pieceInfo.totalPerimeterM} m`,
        dimensionsLabel: dimLabel,
        areaM2: pieceInfo.totalAreaM2,
        totalUnits: pieceInfo.quantity,
        shapeLabel,
        status: resolved.status,
        isStaleStatus: resolved.isStaleStatus,
        qrPayload: {
          p: project.id,
          r: room.id,
          k: 'area_rug',
          sys: 'area_rug',
          fp,
          l: room.lengthM,
          w: room.widthM,
          q: pieceInfo.quantity,
        },
      });
    } else {
      for (let q = 1; q <= pieceInfo.quantity; q++) {
        const pieceId = `${project.id}:${room.id}:RUG-${q}`;
        const fp = `rug:${room.id}:${shape}:${room.lengthM}x${room.widthM}:idx${q}/${pieceInfo.quantity}:${finishing}`;
        const resolved = resolveUnitStatus(project, pieceId, fp, room.status ?? 'قيد الانتظار');
        units.push({
          pieceId,
          fingerprint: fp,
          unitKind: 'area_rug',
          flooringSystem: 'area_rug',
          roomId: room.id,
          roomName: room.name,
          title: `${room.name} — قطعة ${q}/${pieceInfo.quantity}`,
          subtitle: `${pieceId} • محيط ${pieceInfo.unitPerimeterM} m`,
          dimensionsLabel: dimLabel,
          areaM2: pieceInfo.unitAreaM2,
          totalUnits: pieceInfo.quantity,
          shapeLabel,
          status: resolved.status,
          isStaleStatus: resolved.isStaleStatus,
          qrPayload: {
            p: project.id,
            r: room.id,
            k: 'area_rug',
            sys: 'area_rug',
            fp,
            l: room.lengthM,
            w: room.widthM,
            q: 1,
          },
        });
      }
    }
  }
  return units;
}

/**
 * Single authoritative calculation & validation orchestrator for FloorPulse AI.
 * Used identically by Calculator, Dashboard, Projects, Tracking, Print Quote, and WhatsApp share.
 */
export function calculateProjectUnified(project: ProjectRecord): ProjectCalculationResult {
  const system: FlooringSystem = project.config.flooringSystem ?? 'roll';
  const systemLabel = FLOORING_SYSTEM_LABELS[system] ?? FLOORING_SYSTEM_LABELS.roll;
  const rooms = Array.isArray(project.rooms) ? project.rooms : [];
  const hasRooms = rooms.length > 0;

  const blockingErrors: ProjectBlockingError[] = validateExtrasAndPricingConfig(project.config);
  if (rooms.length > CUTTING_LIMITS.MAX_ROOMS_PER_PROJECT) {
    blockingErrors.push({
      code: 'MAX_ROOMS_EXCEEDED',
      scope: 'project',
      fields: ['rooms'],
      message: `عدد الغرف (${rooms.length}) يتجاوز الحد التشغيلي المسموح (${CUTTING_LIMITS.MAX_ROOMS_PER_PROJECT} غرفة للمشروع).`,
      fixHint: 'قلّل عدد الغرف أو قسّم المشروع إلى مشاريع أصغر.',
    });
  }
  const warnings: string[] = [];

  for (const r of rooms) {
    if (r.materialPricePerM2 !== undefined && !isFiniteNonNegative(r.materialPricePerM2)) {
      blockingErrors.push({
        code: 'INVALID_ROOM_PRICE',
        scope: 'room',
        roomId: r.id,
        roomName: r.name,
        fields: ['materialPricePerM2'],
        message: `سعر المتر المخصص لغرفة "${r.name}" غير صالح.`,
        fixHint: 'أدخل سعراً موجباً أو صفراً للمتر المربع.',
      });
    }
    if (
      r.rollWidthM !== undefined ||
      r.rollLengthM !== undefined ||
      r.patternRepeatM !== undefined ||
      r.cuttingAllowanceM !== undefined
    ) {
      const check = validateRollConfig({
        rollWidthM: r.rollWidthM ?? project.config.rollWidthM,
        rollLengthM: r.rollLengthM ?? project.config.rollLengthM,
        patternRepeatM: r.patternRepeatM ?? project.config.patternRepeatM,
        cuttingAllowanceM: r.cuttingAllowanceM ?? project.config.cuttingAllowanceM,
      });
      if (!check.ok) {
        blockingErrors.push({
          code: 'INVALID_ROOM_ROLL_CONFIG',
          scope: 'room',
          roomId: r.id,
          roomName: r.name,
          fields: ['rollWidthM', 'rollLengthM', 'patternRepeatM', 'cuttingAllowanceM'],
          message: `إعدادات الرول المخصصة في "${r.name}": ${check.error ?? 'غير صالحة'}`,
          fixHint: 'صحّح عرض/طول الرول أو التكرار والسماحية للغرفة.',
        });
      }
    }
  }

  // Roll cutting runs for 'roll' and 'mosque' (physical roll cutting strips); for 'tiles'/'area_rug' keep empty/clean.
  const cuttingSummary: ProjectCuttingSummary =
    system === 'roll' || system === 'mosque'
      ? calculateProjectCutting(project.id, rooms, project.config, project.pieceStatuses)
      : {
          rooms: [],
          allPieces: [],
          rollPacks: [],
          materialGroups: [],
          totalNetAreaM2: 0,
          totalOrderedAreaM2: 0,
          totalWasteAreaM2: 0,
          totalWastePct: 0,
          totalRollsNeeded: 0,
          warnings: [],
          isValid: true,
        };

  const tileSummary = calculateTileSystem(rooms, project.config);
  const mosqueSummary = calculateMosqueSystem(rooms, project.config);
  const areaRugSummary = calculateAreaRugSystem(rooms, project.config);

  if (system === 'roll' || system === 'mosque') {
    if (!cuttingSummary.isValid) {
      if (cuttingSummary.rooms.length === 0 && cuttingSummary.warnings.length > 0) {
        blockingErrors.push({
          code: 'ROLL_CUTTING_BLOCKED',
          scope: 'config',
          fields: ['rollWidthM', 'rollLengthM', 'patternRepeatM', 'cuttingAllowanceM'],
          message: cuttingSummary.warnings[0],
          fixHint: 'صحّح أبعاد الرول أو إعدادات التوجيه ثم أعد الحساب.',
        });
      }
      for (const rc of cuttingSummary.rooms) {
        if (!rc.isValid) {
          const seamDisallowed = rc.warnings.some((w) => w.includes('غير مسموح بها'));
          blockingErrors.push({
            code: seamDisallowed ? 'LONGITUDINAL_SEAM_DISALLOWED' : 'ROOM_CUTTING_BLOCKED',
            scope: 'room',
            roomId: rc.roomId,
            roomName: rc.roomName,
            fields: ['lengthM', 'widthM', 'rollLengthM', 'allowSeams'],
            message: rc.warnings[0] ?? `مخطط القص في "${rc.roomName}" غير صالح هندسياً.`,
            fixHint: seamDisallowed
              ? 'الوصلات الطولية غير مسموح بها في هذا الإعداد؛ فعّل السماح بالوصلات أو اختر رولاً أطول لإلغاء الحظر.'
              : 'فعّل السماح بالوصلات (اللحام)، أو اختر رولاً أطول، أو قسّم الغرفة هندسياً قبل إصدار العرض التجاري.',
          });
        }
      }
    }
    warnings.push(...cuttingSummary.warnings);
  }

  if (system === 'tiles') {
    if (!tileSummary.isValid) {
      for (const fe of tileSummary.fieldErrors) {
        blockingErrors.push({
          code: 'TILE_VALIDATION_BLOCKED',
          scope: fe.roomId ? 'room' : 'config',
          roomId: fe.roomId,
          roomName: fe.roomName,
          fields: fe.fields,
          message: fe.message,
          fixHint: fe.fixHint,
        });
      }
    }
    warnings.push(...tileSummary.warnings);
  }

  if (system === 'mosque') {
    if (!mosqueSummary.isValid) {
      for (const fe of mosqueSummary.fieldErrors) {
        blockingErrors.push({
          code: 'MOSQUE_VALIDATION_BLOCKED',
          scope: fe.roomId ? 'room' : 'config',
          roomId: fe.roomId,
          roomName: fe.roomName,
          fields: fe.fields,
          message: fe.message,
          fixHint: fe.fixHint,
        });
      }
    }
    warnings.push(...mosqueSummary.warnings);
  }

  if (system === 'area_rug') {
    if (!areaRugSummary.isValid) {
      for (const fe of areaRugSummary.fieldErrors) {
        blockingErrors.push({
          code: 'AREA_RUG_VALIDATION_BLOCKED',
          scope: fe.roomId ? 'room' : 'config',
          roomId: fe.roomId,
          roomName: fe.roomName,
          fields: fe.fields,
          message: fe.message,
          fixHint: fe.fixHint,
        });
      }
    }
    warnings.push(...areaRugSummary.warnings);
  }

  let effectiveAreas: EffectiveAreasSummary;
  if (system === 'tiles') {
    const net = tileSummary.totalNetAreaM2;
    const ordered = tileSummary.totalOrderedAreaM2;
    const waste = cleanGeom(Math.max(0, ordered - net));
    const wastePct = ordered > 0 ? round2((waste / ordered) * 100) : 0;
    effectiveAreas = { netAreaM2: net, orderedAreaM2: ordered, wasteAreaM2: waste, wastePct };
  } else if (system === 'area_rug') {
    const net = areaRugSummary.totalNetAreaM2;
    effectiveAreas = { netAreaM2: net, orderedAreaM2: net, wasteAreaM2: 0, wastePct: 0 };
  } else if (system === 'mosque') {
    const net = mosqueSummary.totalNetAreaM2;
    const ordered = cuttingSummary.totalOrderedAreaM2;
    const waste = cleanGeom(Math.max(0, ordered - net));
    const wastePct = ordered > 0 ? round2((waste / ordered) * 100) : 0;
    effectiveAreas = { netAreaM2: net, orderedAreaM2: ordered, wasteAreaM2: waste, wastePct };
  } else {
    effectiveAreas = {
      netAreaM2: cuttingSummary.totalNetAreaM2,
      orderedAreaM2: cuttingSummary.totalOrderedAreaM2,
      wasteAreaM2: cuttingSummary.totalWasteAreaM2,
      wastePct: cuttingSummary.totalWastePct,
    };
  }

  const hasBlockingError = blockingErrors.length > 0;
  const isValid = !hasBlockingError;
  const isEstimated = system === 'mosque' ? mosqueSummary.isEstimated : false;

  const extrasSummary = calculateProjectExtras(
    effectiveAreas.netAreaM2,
    system === 'area_rug' ? areaRugSummary.finishingCost : 0,
    project.config,
    hasRooms && !hasBlockingError,
  );

  const groupedMaterialCost =
    (system === 'roll' || system === 'mosque') &&
    cuttingSummary.materialGroups &&
    cuttingSummary.materialGroups.length > 0
      ? roundCurrency(cuttingSummary.materialGroups.reduce((sum, g) => sum + g.materialCost, 0))
      : system === 'area_rug' && areaRugSummary.totalMaterialCostOverride !== undefined
        ? areaRugSummary.totalMaterialCostOverride
        : undefined;

  const pricing = hasBlockingError
    ? {
        materialCost: 0,
        underlayCost: 0,
        installCost: 0,
        extrasCost: 0,
        transportCost: 0,
        discountAmount: 0,
        subtotalBeforeTax: 0,
        vatAmount: 0,
        grandTotal: 0,
        warnings: ['توقف تسعير العرض التجاري لوجود أخطاء هندسية أو مدخلات غير صالحة.'],
      }
    : calculatePricing({
        netAreaM2: effectiveAreas.netAreaM2,
        orderedAreaM2: effectiveAreas.orderedAreaM2,
        materialPricePerM2: project.config.materialPricePerM2,
        materialCostOverride: groupedMaterialCost,
        underlayPricePerM2: project.config.underlayPricePerM2,
        installPricePerM2: project.config.installPricePerM2,
        transportCost: project.config.transportCost,
        discountAmount: project.config.discountAmount,
        vatRatePct: project.config.vatRatePct,
        extraFixedCost: roundCurrency(extrasSummary.totalExtrasCost),
        hasRooms,
      });

  warnings.push(...pricing.warnings);

  let trackableUnits: TrackableUnit[] = [];
  if (!hasBlockingError && hasRooms) {
    if (system === 'roll' || system === 'mosque') {
      trackableUnits = buildStripUnits(project, system, cuttingSummary.allPieces);
    } else if (system === 'tiles') {
      trackableUnits = buildTileUnits(project, tileSummary);
    } else if (system === 'area_rug') {
      trackableUnits = buildAreaRugUnits(project, rooms, areaRugSummary);
    }
  }

  return {
    projectId: project.id,
    system,
    systemLabel,
    hasRooms,
    isValid,
    hasBlockingError,
    isEstimated,
    blockingErrors,
    warnings: Array.from(new Set(warnings)),
    effectiveAreas,
    cuttingSummary,
    tileSummary,
    mosqueSummary,
    areaRugSummary,
    extrasSummary,
    pricing,
    trackableUnits,
  };
}

/** Formats an official WhatsApp/text commercial quote summary from a valid `ProjectCalculationResult`. */
export function buildProjectQuoteMessage(
  project: ProjectRecord,
  calc: ProjectCalculationResult,
  formatNum: (n: number, dec?: number) => string,
  formatMoney: (n: number) => string,
): string {
  if (calc.hasBlockingError) {
    return `تنبيه: لا يمكن اعتماد عرض السعر التجاري لمشروع "${project.name}" لوجود أخطاء هندسية:\n${calc.blockingErrors
      .map((e) => `- ${e.message}`)
      .join('\n')}`;
  }

  const lines = [
    `عرض سعر — ${project.name}`,
    `النظام: ${calc.systemLabel}`,
    `العميل: ${project.clientName || 'غير محدد'}`,
    `المساحة الصافية: ${formatNum(calc.effectiveAreas.netAreaM2)} m²`,
  ];

  if (calc.system === 'tiles') {
    const pattern = (project.config.tilePattern ?? 'quarter_turn') as TilePattern;
    lines.push(
      `نمط البلاط: ${TILE_PATTERN_LABELS[pattern]}`,
      `الكراتين المطلوبة: ${calc.tileSummary.boxesNeeded} كرتون (${calc.tileSummary.purchasedTiles} بلاطة)`,
    );
  } else if (calc.system === 'mosque') {
    lines.push(
      `الصفوف الكاملة القابلة للصلاة: ${calc.mosqueSummary.totalUsableRowCount} صف (${formatNum(calc.mosqueSummary.totalRowLinearM)} م.ط)`,
      `الاستيعاب التقديري: ${calc.mosqueSummary.totalEstimatedWorshippers} مصلٍ${calc.mosqueSummary.isEstimated ? ' (تقديري)' : ''}`,
    );
  } else if (calc.system === 'area_rug') {
    lines.push(
      `عدد القطع: ${calc.areaRugSummary.totalPieces} قطعة`,
      `محيط التشطيب: ${formatNum(calc.areaRugSummary.totalPerimeterM)} م (${RUG_FINISHING_LABELS[calc.areaRugSummary.finishingType]})`,
    );
    if (calc.areaRugSummary.referenceRoomAreaM2 && calc.areaRugSummary.coveredUnionAreaM2 !== undefined) {
      lines.push(
        `المساحة المغطاة بالغرفة: ${formatNum(calc.areaRugSummary.coveredUnionAreaM2)} / ${formatNum(calc.areaRugSummary.referenceRoomAreaM2)} m² (${formatNum(calc.areaRugSummary.coveragePct ?? 0, 1)}%)`,
      );
    }
  } else {
    lines.push(
      `الكمية المطلوبة (شاملة الهدر): ${formatNum(calc.effectiveAreas.orderedAreaM2)} m² (${calc.cuttingSummary.totalRollsNeeded} رول)`,
    );
    const groups = calc.cuttingSummary.materialGroups ?? [];
    if (groups.length > 1) {
      for (const g of groups) {
        lines.push(
          `• ${g.materialName}${g.lotNumber ? ` (تشغيلة ${g.lotNumber})` : ''}: ${formatNum(g.orderedAreaM2)} m² × ${formatNum(g.materialPricePerM2)} SAR = ${formatMoney(g.materialCost)} (${g.rollsNeeded} رول)`,
        );
      }
    }
  }

  lines.push(
    `قبل الضريبة: ${formatMoney(calc.pricing.subtotalBeforeTax)}`,
    `الضريبة (${formatNum(project.config.vatRatePct, 0)}%): ${formatMoney(calc.pricing.vatAmount)}`,
    `الإجمالي النهائي: ${formatMoney(calc.pricing.grandTotal)}`,
  );

  return lines.join('\n');
}
