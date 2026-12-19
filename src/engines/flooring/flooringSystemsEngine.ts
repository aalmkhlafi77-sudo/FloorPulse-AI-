import { AreaRugShape, FlooringSystem, ProjectConfig, RoomInput, RugFinishingType, TilePattern } from '../../types';
import { cleanGeom, isFiniteNonNegative, isFinitePositive, roomNetArea, round2, validateRoomInput } from '../cutting/cuttingEngine';
import { roundCurrency } from '../pricing/pricingEngine';

export const FLOORING_SYSTEM_LABELS: Record<FlooringSystem, string> = {
  roll: 'رول (جدار إلى جدار)',
  mosque: 'سجاد مساجد (صفوف)',
  tiles: 'كاربت تايلز / بلاط',
  area_rug: 'سجاد قطع (Area Rugs)',
};

export const TILE_PATTERN_LABELS: Record<TilePattern, string> = {
  monolithic: 'متوازي (Monolithic)',
  quarter_turn: 'ربع دورة (Quarter-Turn)',
  ashlar: 'متداخل (Ashlar)',
  brick: 'طوب (Brick 50%)',
  herringbone: 'هرنغبون (Herringbone)',
};

export const TILE_PATTERN_WASTE_PCT: Record<TilePattern, number> = {
  monolithic: 5,
  quarter_turn: 7,
  ashlar: 8,
  brick: 10,
  herringbone: 15,
};

export const RUG_FINISHING_LABELS: Record<RugFinishingType, string> = {
  none: 'بدون تشطيب إضافي',
  overlock: 'أوفرلوك (سرفلة)',
  binding: 'شريط تثنية / كفة',
  fringe: 'شراشيب / هدب',
};

export const RUG_SHAPE_LABELS: Record<AreaRugShape, string> = {
  rect: 'مستطيل',
  square: 'مربع',
  round: 'دائري',
  oval: 'بيضاوي',
  runner: 'مشاية ممر',
  free_alpha: 'حر (شفاف PNG)',
};

export const MOSQUE_ROW_WIDTHS = [1.2, 1.25, 1.3] as const;

export interface SystemFieldError {
  roomId?: string;
  roomName?: string;
  fields: string[];
  message: string;
  fixHint: string;
}

export interface TileSystemSummary {
  isValid: boolean;
  errors: string[];
  fieldErrors: SystemFieldError[];
  totalNetAreaM2: number;
  wastePct: number;
  wasteAreaM2: number;
  totalWithWasteM2: number;
  tileAreaM2: number;
  tilesNeeded: number;
  piecesPerBox: number;
  expectedBoxCoverageM2: number;
  boxCoverageM2: number;
  boxesNeeded: number;
  purchasedTiles: number;
  totalOrderedAreaM2: number;
  spareTiles: number;
  warnings: string[];
}

export interface MosqueRoomSummary {
  roomId: string;
  roomName: string;
  isValid: boolean;
  errors: string[];
  grossAreaM2: number;
  columnDeductionM2: number;
  netPrayerAreaM2: number;
  rowWidthM: number;
  /** Number of cut rows needed to cover room depth for installation */
  installRowCount: number;
  /** Number of FULL usable prayer rows (partial cut rows are NOT counted as prayable) */
  usableRowCount: number;
  /** Alias preserved for UI/backward compatibility; equals usableRowCount */
  rowCount: number;
  totalRowLinearM: number;
  effectiveUsableLinearM: number;
  estimatedWorshippers: number;
  isEstimated: boolean;
}

export interface MosqueSystemSummary {
  isValid: boolean;
  errors: string[];
  fieldErrors: SystemFieldError[];
  rooms: MosqueRoomSummary[];
  totalGrossAreaM2: number;
  totalColumnDeductionM2: number;
  totalNetAreaM2: number;
  totalInstallRowCount: number;
  totalUsableRowCount: number;
  totalRowCount: number;
  totalRowLinearM: number;
  totalEstimatedWorshippers: number;
  qiblaAngleDeg: number;
  isEstimated: boolean;
  warnings: string[];
}

export interface AreaRugPieceSummary {
  roomId: string;
  roomName: string;
  isValid: boolean;
  errors: string[];
  shape: AreaRugShape;
  quantity: number;
  unitAreaM2: number;
  totalAreaM2: number;
  unitPerimeterM: number;
  totalPerimeterM: number;
  pricingMode: 'per_m2' | 'per_piece';
  unitMaterialCost: number;
  totalMaterialCost: number;
}

export interface AreaRugSystemSummary {
  isValid: boolean;
  errors: string[];
  fieldErrors: SystemFieldError[];
  pieces: AreaRugPieceSummary[];
  totalPieces: number;
  totalNetAreaM2: number;
  totalPerimeterM: number;
  finishingType: RugFinishingType;
  finishingCost: number;
  totalMaterialCostOverride?: number;
  referenceRoomAreaM2?: number;
  coveredUnionAreaM2?: number;
  coveragePct?: number;
  warnings: string[];
}

export interface ProjectExtrasSummary {
  skirtingCost: number;
  rugFinishingCost: number;
  removalCost: number;
  adhesiveCost: number;
  totalExtrasCost: number;
}

const GEOM_TOL = 1e-9;

/** Exact net floor area deducting internal mosque columns/pillars or calculating finished rug area. */
export function roomEffectiveNetArea(room: RoomInput, system: FlooringSystem): number {
  const base = roomNetArea(room);
  if (system === 'area_rug') {
    const rawQty = room.quantity ?? 1;
    const qty = Number.isInteger(rawQty) && rawQty >= 1 ? rawQty : 0;
    if (qty <= 0 || !isFinitePositive(room.lengthM) || !isFinitePositive(room.widthM)) return 0;
    const shape: AreaRugShape = room.rugShape ?? 'rect';
    if (shape === 'round') {
      const r = room.lengthM / 2;
      return cleanGeom(Math.PI * r * r * qty);
    }
    if (shape === 'oval') {
      const a = room.lengthM / 2;
      const b = room.widthM / 2;
      return cleanGeom(Math.PI * a * b * qty);
    }
    if (shape === 'square') {
      return cleanGeom(room.lengthM * room.lengthM * qty);
    }
    return cleanGeom(base * qty);
  }
  if (system === 'mosque') {
    const cols = Number.isInteger(room.columnCount ?? 0) && (room.columnCount ?? 0) >= 0 ? (room.columnCount ?? 0) : 0;
    const colArea = isFiniteNonNegative(room.columnAreaM2 ?? 0) ? (room.columnAreaM2 ?? 0) : 0;
    return cleanGeom(Math.max(0, base - cols * colArea));
  }
  return cleanGeom(base);
}

/** Calculates Ramanujan ellipse perimeter approximation for oval/round area rugs. */
export function rugPiecePerimeterM(lengthM: number, widthM: number, shape: AreaRugShape): number {
  if (!isFinitePositive(lengthM) || !isFinitePositive(widthM)) return 0;
  if (shape === 'round') {
    return cleanGeom(Math.PI * lengthM);
  }
  if (shape === 'oval') {
    const a = lengthM / 2;
    const b = widthM / 2;
    const denom = Math.pow(a + b, 2) || 1;
    const h = Math.pow(a - b, 2) / denom;
    return cleanGeom(Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h))));
  }
  if (shape === 'square') {
    return cleanGeom(4 * lengthM);
  }
  return cleanGeom(2 * (lengthM + widthM));
}

export function calculateTileSystem(rooms: RoomInput[], config: ProjectConfig): TileSystemSummary {
  const warnings: string[] = [];
  const errors: string[] = [];
  const fieldErrors: SystemFieldError[] = [];

  const pattern: TilePattern = config.tilePattern ?? 'quarter_turn';
  const rawW = config.tileWidthCm === undefined ? 50 : config.tileWidthCm;
  const rawL = config.tileLengthCm === undefined ? 50 : config.tileLengthCm;
  const rawPieces = config.piecesPerBox === undefined ? 20 : config.piecesPerBox;

  if (!isFinitePositive(rawW) || rawW < 5 || rawW > 300) {
    const msg = 'عرض البلاطة يجب أن يكون رقماً موجباً بين 5 و 300 سم.';
    errors.push(msg);
    fieldErrors.push({ fields: ['tileWidthCm'], message: msg, fixHint: 'أدخل عرض البلاطة بالسنتيمتر (مثل 50).' });
  }
  if (!isFinitePositive(rawL) || rawL < 5 || rawL > 300) {
    const msg = 'طول البلاطة يجب أن يكون رقماً موجباً بين 5 و 300 سم.';
    errors.push(msg);
    fieldErrors.push({ fields: ['tileLengthCm'], message: msg, fixHint: 'أدخل طول البلاطة بالسنتيمتر (مثل 50).' });
  }
  if (typeof rawPieces !== 'number' || !Number.isFinite(rawPieces) || !Number.isInteger(rawPieces) || rawPieces < 1 || rawPieces > 500) {
    const msg = 'عدد القطع في الكرتون يجب أن يكون عدداً صحيحاً بين 1 و 500.';
    errors.push(msg);
    fieldErrors.push({ fields: ['piecesPerBox'], message: msg, fixHint: 'أدخل عدداً صحيحاً للقطع في كل كرتون (مثل 4 أو 20).' });
  }

  const safeW = isFinitePositive(rawW) ? rawW : 50;
  const safeL = isFinitePositive(rawL) ? rawL : 50;
  const safePieces = Number.isInteger(rawPieces) && rawPieces >= 1 ? rawPieces : 20;
  const tileAreaM2 = cleanGeom((safeW / 100) * (safeL / 100));
  const expectedBoxCoverageM2 = cleanGeom(tileAreaM2 * safePieces);

  let boxCoverageM2 = expectedBoxCoverageM2;
  if (config.boxCoverageM2 !== undefined) {
    if (!isFinitePositive(config.boxCoverageM2)) {
      const msg = 'تغطية الكرتون (م²) يجب أن تكون رقماً موجباً أكبر من الصفر.';
      errors.push(msg);
      fieldErrors.push({
        fields: ['boxCoverageM2'],
        message: msg,
        fixHint: `أدخل قيمة مطابقة لمساحة البلاطة × العدد (${expectedBoxCoverageM2} م²) أو اتركها متطابقة.`,
      });
    } else {
      const tolerance = Math.max(0.01, expectedBoxCoverageM2 * 0.02);
      if (Math.abs(config.boxCoverageM2 - expectedBoxCoverageM2) > tolerance) {
        const msg = `تضارب في مواصفات الكرتون: التغطية المدخلة (${config.boxCoverageM2} م²) لا تطابق أبعاد البلاطة × عدد القطع (${safeW}×${safeL} سم × ${safePieces} = ${expectedBoxCoverageM2} م²).`;
        errors.push(msg);
        fieldErrors.push({
          fields: ['boxCoverageM2', 'piecesPerBox', 'tileWidthCm', 'tileLengthCm'],
          message: msg,
          fixHint: `عدّل تغطية الكرتون إلى ${expectedBoxCoverageM2} م² أو صحّح أبعاد البلاطة وعدد القطع.`,
        });
      } else {
        boxCoverageM2 = cleanGeom(config.boxCoverageM2);
      }
    }
  }

  let wastePct = TILE_PATTERN_WASTE_PCT[pattern];
  if (config.tileWasteOverridePct !== undefined) {
    if (!isFiniteNonNegative(config.tileWasteOverridePct) || config.tileWasteOverridePct > 50) {
      const msg = 'نسبة هدر البلاط المخصصة يجب أن تكون بين 0% و 50%.';
      errors.push(msg);
      fieldErrors.push({ fields: ['tileWasteOverridePct'], message: msg, fixHint: 'أدخل نسبة هدر بين 0 و 50.' });
    } else {
      wastePct = round2(config.tileWasteOverridePct);
    }
  }

  let totalNetAreaM2 = 0;
  for (const r of rooms) {
    const check = validateRoomInput(r);
    if (!check.ok) {
      const msg = `الغرفة "${r.name}": ${check.error ?? 'أبعاد غير صالحة.'}`;
      errors.push(msg);
      fieldErrors.push({
        roomId: r.id,
        roomName: r.name,
        fields: ['lengthM', 'widthM', 'cutLengthM', 'cutWidthM'],
        message: msg,
        fixHint: 'صحّح أبعاد الغرفة لتكون أرقاماً موجبة ضمن الحدود التشغيلية.',
      });
    } else {
      totalNetAreaM2 += roomNetArea(r);
    }
  }
  totalNetAreaM2 = cleanGeom(totalNetAreaM2);

  if (errors.length > 0) {
    return {
      isValid: false,
      errors,
      fieldErrors,
      totalNetAreaM2,
      wastePct,
      wasteAreaM2: 0,
      totalWithWasteM2: 0,
      tileAreaM2,
      tilesNeeded: 0,
      piecesPerBox: safePieces,
      expectedBoxCoverageM2,
      boxCoverageM2,
      boxesNeeded: 0,
      purchasedTiles: 0,
      totalOrderedAreaM2: 0,
      spareTiles: 0,
      warnings,
    };
  }

  if (totalNetAreaM2 <= 0) {
    return {
      isValid: true,
      errors: [],
      fieldErrors: [],
      totalNetAreaM2: 0,
      wastePct,
      wasteAreaM2: 0,
      totalWithWasteM2: 0,
      tileAreaM2,
      tilesNeeded: 0,
      piecesPerBox: safePieces,
      expectedBoxCoverageM2,
      boxCoverageM2,
      boxesNeeded: 0,
      purchasedTiles: 0,
      totalOrderedAreaM2: 0,
      spareTiles: 0,
      warnings,
    };
  }

  const totalWithWasteM2 = cleanGeom(totalNetAreaM2 * (1 + wastePct / 100));
  const wasteAreaM2 = cleanGeom(Math.max(0, totalWithWasteM2 - totalNetAreaM2));
  const tilesNeeded = Math.max(1, Math.ceil(totalWithWasteM2 / tileAreaM2 - GEOM_TOL));
  const boxesNeeded = Math.max(1, Math.ceil(tilesNeeded / safePieces));
  const purchasedTiles = boxesNeeded * safePieces;
  const totalOrderedAreaM2 = cleanGeom(boxesNeeded * boxCoverageM2);
  const netTilesNeeded = Math.ceil(totalNetAreaM2 / tileAreaM2 - GEOM_TOL);
  const spareTiles = Math.max(0, purchasedTiles - netTilesNeeded);

  if (pattern === 'herringbone') {
    warnings.push('نمط هرنغبون يحتاج عادةً نسبة هدر 15% بسبب القصّات المائلة عند الجدران.');
  }

  return {
    isValid: true,
    errors: [],
    fieldErrors: [],
    totalNetAreaM2,
    wastePct,
    wasteAreaM2,
    totalWithWasteM2,
    tileAreaM2,
    tilesNeeded,
    piecesPerBox: safePieces,
    expectedBoxCoverageM2,
    boxCoverageM2,
    boxesNeeded,
    purchasedTiles,
    totalOrderedAreaM2,
    spareTiles,
    warnings,
  };
}

export function calculateMosqueSystem(rooms: RoomInput[], config: ProjectConfig): MosqueSystemSummary {
  const warnings: string[] = [];
  const errors: string[] = [];
  const fieldErrors: SystemFieldError[] = [];

  const rawDefaultRowW = config.mosqueRowWidthM === undefined ? 1.25 : config.mosqueRowWidthM;
  if (!isFinitePositive(rawDefaultRowW) || rawDefaultRowW < 0.9 || rawDefaultRowW > 2.0) {
    const msg = 'عرض صف المسجد الافتراضي يجب أن يكون بين 0.9 و 2.0 متر.';
    errors.push(msg);
    fieldErrors.push({ fields: ['mosqueRowWidthM'], message: msg, fixHint: 'اختر عرض صف معتمد مثل 1.20 أو 1.25 أو 1.30 م.' });
  }
  const defaultRowW = isFinitePositive(rawDefaultRowW) && rawDefaultRowW >= 0.9 && rawDefaultRowW <= 2.0 ? rawDefaultRowW : 1.25;

  const rawQibla = config.qiblaAngleDeg === undefined ? 0 : config.qiblaAngleDeg;
  if (typeof rawQibla !== 'number' || !Number.isFinite(rawQibla) || rawQibla < -90 || rawQibla > 90) {
    const msg = 'زاوية انحراف القبلة يجب أن تكون بين -90° و +90°.';
    errors.push(msg);
    fieldErrors.push({ fields: ['qiblaAngleDeg'], message: msg, fixHint: 'أدخل زاوية انحراف القبلة بين -90 و +90 درجة.' });
  }
  const qiblaAngleDeg = typeof rawQibla === 'number' && Number.isFinite(rawQibla) ? rawQibla : 0;

  let hasAnyTilt = Math.abs(qiblaAngleDeg) > 0.5;
  let hasAnyColumns = false;

  if (hasAnyTilt) {
    warnings.push(
      `تنبيه هندسي (تقديري): زاوية القبلة مائلة بمقدار ${qiblaAngleDeg}°؛ سعة المصلين وأطوال الصفوف تقديرية وتحتاج معاينة مخطط مائل للزوايا.`,
    );
  }

  const roomSummaries: MosqueRoomSummary[] = rooms.map((r) => {
    const roomErrors: string[] = [];
    const dimCheck = validateRoomInput(r);
    if (!dimCheck.ok) {
      const msg = `الغرفة "${r.name}": ${dimCheck.error ?? 'أبعاد غير صالحة.'}`;
      roomErrors.push(msg);
      fieldErrors.push({
        roomId: r.id,
        roomName: r.name,
        fields: ['lengthM', 'widthM', 'cutLengthM', 'cutWidthM'],
        message: msg,
        fixHint: 'أدخل أبعاداً صحيحة للغرفة.',
      });
    }

    const rowW = r.mosqueRowWidthM === undefined ? defaultRowW : r.mosqueRowWidthM;
    if (!isFinitePositive(rowW) || rowW < 0.9 || rowW > 2.0) {
      const msg = `الغرفة "${r.name}": عرض الصف (${rowW} m) يجب أن يكون بين 0.9 و 2.0 م.`;
      roomErrors.push(msg);
      fieldErrors.push({
        roomId: r.id,
        roomName: r.name,
        fields: ['mosqueRowWidthM'],
        message: msg,
        fixHint: 'اضبط عرض الصف بين 0.9 و 2.0 م.',
      });
    }

    const rawCols = r.columnCount === undefined ? 0 : r.columnCount;
    if (typeof rawCols !== 'number' || !Number.isFinite(rawCols) || !Number.isInteger(rawCols) || rawCols < 0 || rawCols > 500) {
      const msg = `الغرفة "${r.name}": عدد الأعمدة يجب أن يكون عدداً صحيحاً غير سالب (0 إلى 500).`;
      roomErrors.push(msg);
      fieldErrors.push({
        roomId: r.id,
        roomName: r.name,
        fields: ['columnCount'],
        message: msg,
        fixHint: 'أدخل عدداً صحيحاً للأعمدة (>= 0).',
      });
    }

    const rawColArea = r.columnAreaM2 === undefined ? 0 : r.columnAreaM2;
    if (!isFiniteNonNegative(rawColArea) || rawColArea > 1000) {
      const msg = `الغرفة "${r.name}": مساحة العمود الواحد يجب أن تكون رقماً غير سالب (0 إلى 1000 م²).`;
      roomErrors.push(msg);
      fieldErrors.push({
        roomId: r.id,
        roomName: r.name,
        fields: ['columnAreaM2'],
        message: msg,
        fixHint: 'أدخل مساحة العمود الواحد بالمتر المربع.',
      });
    }

    const safeRowW = isFinitePositive(rowW) && rowW >= 0.9 && rowW <= 2.0 ? rowW : defaultRowW;
    const cols = Number.isInteger(rawCols) && rawCols >= 0 ? rawCols : 0;
    const colAreaEach = isFiniteNonNegative(rawColArea) ? rawColArea : 0;
    const gross = dimCheck.ok ? roomNetArea(r) : 0;
    const colDeduction = cleanGeom(cols * colAreaEach);

    if (dimCheck.ok && cols > 0 && colDeduction >= gross - GEOM_TOL) {
      const msg = `الغرفة "${r.name}": إجمالي مساحة الأعمدة (${colDeduction} م²) يساوي أو يتجاوز المساحة الإجمالية للغرفة (${gross} م²).`;
      roomErrors.push(msg);
      fieldErrors.push({
        roomId: r.id,
        roomName: r.name,
        fields: ['columnCount', 'columnAreaM2'],
        message: msg,
        fixHint: 'قلّل عدد الأعمدة أو مساحة العمود بحيث تبقى مساحة صلاة صافية موجبة.',
      });
    }

    if (roomErrors.length > 0) {
      errors.push(...roomErrors);
      return {
        roomId: r.id,
        roomName: r.name,
        isValid: false,
        errors: roomErrors,
        grossAreaM2: gross,
        columnDeductionM2: colDeduction,
        netPrayerAreaM2: 0,
        rowWidthM: safeRowW,
        installRowCount: 0,
        usableRowCount: 0,
        rowCount: 0,
        totalRowLinearM: 0,
        effectiveUsableLinearM: 0,
        estimatedWorshippers: 0,
        isEstimated: false,
      };
    }

    if (cols > 0) hasAnyColumns = true;

    const netPrayer = cleanGeom(Math.max(0, gross - colDeduction));
    // Install rows cover carpet strips across depth; usable prayer rows only count FULL prayable rows (>= safeRowW).
    const installRowCount = Math.max(1, Math.ceil(r.lengthM / safeRowW - GEOM_TOL));
    const usableRowCount = Math.max(0, Math.floor((r.lengthM + GEOM_TOL) / safeRowW));

    let usableRawLinear = 0;
    if (usableRowCount > 0) {
      if (r.shape === 'lshape' && r.cutLengthM > 0 && r.cutWidthM > 0) {
        const cutStartLength = r.lengthM - r.cutLengthM;
        const wingWidth = Math.max(0, r.widthM - r.cutWidthM);
        for (let k = 0; k < usableRowCount; k++) {
          const rowEnd = (k + 1) * safeRowW;
          const rowLinear = rowEnd > cutStartLength + GEOM_TOL ? wingWidth : r.widthM;
          usableRawLinear += rowLinear;
        }
      } else {
        usableRawLinear = usableRowCount * r.widthM;
      }
    } else {
      warnings.push(
        `تنبيه في "${r.name}": عمق الغرفة (${r.lengthM} م) أقل من عرض الصف الكامل (${safeRowW} م)؛ لا يوجد أي صف صلاة مكتمل (0 صفوف قابلة للصلاة و 0 مصلٍ).`,
      );
    }

    const effectiveUsableLinear =
      usableRowCount > 0 ? Math.max(0, usableRawLinear - colDeduction / safeRowW) : 0;
    const estimatedWorshippers =
      usableRowCount > 0 ? Math.max(0, Math.floor((effectiveUsableLinear + GEOM_TOL) / 0.6)) : 0;
    const roomEstimated = hasAnyTilt || cols > 0;

    return {
      roomId: r.id,
      roomName: r.name,
      isValid: true,
      errors: [],
      grossAreaM2: gross,
      columnDeductionM2: colDeduction,
      netPrayerAreaM2: netPrayer,
      rowWidthM: safeRowW,
      installRowCount,
      usableRowCount,
      rowCount: usableRowCount,
      totalRowLinearM: cleanGeom(usableRawLinear),
      effectiveUsableLinearM: cleanGeom(effectiveUsableLinear),
      estimatedWorshippers,
      isEstimated: roomEstimated,
    };
  });

  if (hasAnyColumns) {
    warnings.push(
      'تنبيه (تقديري): خصم الأعمدة يُحسب تقديرياً من مجموع مساحتها لعدم تحديد مواقعها الهندسية على الصفوف.',
    );
  }

  const totalGrossAreaM2 = cleanGeom(roomSummaries.reduce((s, r) => s + r.grossAreaM2, 0));
  const totalColumnDeductionM2 = cleanGeom(roomSummaries.reduce((s, r) => s + r.columnDeductionM2, 0));
  const totalNetAreaM2 = cleanGeom(roomSummaries.reduce((s, r) => s + r.netPrayerAreaM2, 0));
  const totalInstallRowCount = roomSummaries.reduce((s, r) => s + r.installRowCount, 0);
  const totalUsableRowCount = roomSummaries.reduce((s, r) => s + r.usableRowCount, 0);
  const totalRowLinearM = cleanGeom(roomSummaries.reduce((s, r) => s + r.totalRowLinearM, 0));
  const totalEstimatedWorshippers = roomSummaries.reduce((s, r) => s + r.estimatedWorshippers, 0);
  const isValid = errors.length === 0 && roomSummaries.every((r) => r.isValid);
  const isEstimated = hasAnyTilt || hasAnyColumns;

  return {
    isValid,
    errors,
    fieldErrors,
    rooms: roomSummaries,
    totalGrossAreaM2,
    totalColumnDeductionM2,
    totalNetAreaM2,
    totalInstallRowCount,
    totalUsableRowCount,
    totalRowCount: totalUsableRowCount,
    totalRowLinearM,
    totalEstimatedWorshippers,
    qiblaAngleDeg,
    isEstimated,
    warnings,
  };
}

export function calculateAreaRugSystem(rooms: RoomInput[], config: ProjectConfig): AreaRugSystemSummary {
  const finishingType: RugFinishingType = config.rugFinishingType ?? 'overlock';
  const rawFinishingRate = config.rugFinishingRatePerM === undefined ? 0 : config.rugFinishingRatePerM;
  const warnings: string[] = [];
  const errors: string[] = [];
  const fieldErrors: SystemFieldError[] = [];

  if (!isFiniteNonNegative(rawFinishingRate)) {
    const msg = 'سعر المتر لتشطيب الحواف يجب أن يكون رقماً غير سالب.';
    errors.push(msg);
    fieldErrors.push({ fields: ['rugFinishingRatePerM'], message: msg, fixHint: 'أدخل قيمة 0 أو أكبر.' });
  }
  const finishingRate = isFiniteNonNegative(rawFinishingRate) ? rawFinishingRate : 0;

  let hasNonRectShape = false;
  let usesPieceOrRoomPricing = false;
  let referenceRoomAreaM2 = 0;
  let hasReferenceRoom = false;
  let coveredUnionSum = 0;
  let hasUnionCoverage = false;

  const pieces: AreaRugPieceSummary[] = rooms.map((r) => {
    const roomErrors: string[] = [];
    const shape: AreaRugShape = r.rugShape ?? 'rect';
    const pricingMode: 'per_m2' | 'per_piece' = r.pricingMode === 'per_piece' ? 'per_piece' : 'per_m2';
    const normalizedRoom =
      shape === 'round' || shape === 'square' ? { ...r, widthM: r.lengthM } : r;
    const dimCheck = validateRoomInput(normalizedRoom);
    if (!dimCheck.ok) {
      const msg = `القطعة "${r.name}": ${dimCheck.error ?? 'أبعاد غير صالحة.'}`;
      roomErrors.push(msg);
      fieldErrors.push({
        roomId: r.id,
        roomName: r.name,
        fields: ['lengthM', 'widthM', 'cutLengthM', 'cutWidthM'],
        message: msg,
        fixHint: 'أدخل أبعاداً صحيحة موجبة ضمن الحدود.',
      });
    }

    const rawQty = r.quantity === undefined ? 1 : r.quantity;
    if (
      typeof rawQty !== 'number' ||
      !Number.isFinite(rawQty) ||
      !Number.isInteger(rawQty) ||
      rawQty < 1 ||
      rawQty > 10000
    ) {
      const msg = `القطعة "${r.name}": الكمية (${String(rawQty)}) يجب أن تكون عدداً صحيحاً موجباً بين 1 و 10000.`;
      roomErrors.push(msg);
      fieldErrors.push({
        roomId: r.id,
        roomName: r.name,
        fields: ['quantity'],
        message: msg,
        fixHint: 'أدخل عدداً صحيحاً للكمية (مثل 1 أو 3).',
      });
    }

    if (pricingMode === 'per_piece' && r.piecePrice !== undefined && !isFiniteNonNegative(r.piecePrice)) {
      const msg = `القطعة "${r.name}": سعر القطعة يجب أن يكون رقماً غير سالب.`;
      roomErrors.push(msg);
      fieldErrors.push({
        roomId: r.id,
        roomName: r.name,
        fields: ['piecePrice'],
        message: msg,
        fixHint: 'أدخل سعراً صالحاً للقطعة الواحدة.',
      });
    }

    if (roomErrors.length > 0) {
      errors.push(...roomErrors);
      return {
        roomId: r.id,
        roomName: r.name,
        isValid: false,
        errors: roomErrors,
        shape,
        quantity: 0,
        unitAreaM2: 0,
        totalAreaM2: 0,
        unitPerimeterM: 0,
        totalPerimeterM: 0,
        pricingMode,
        unitMaterialCost: 0,
        totalMaterialCost: 0,
      };
    }

    if (shape === 'round' || shape === 'oval' || shape === 'free_alpha') {
      hasNonRectShape = true;
    }

    if (r.referenceRoomAreaM2 && r.referenceRoomAreaM2 > 0) {
      hasReferenceRoom = true;
      referenceRoomAreaM2 = Math.max(referenceRoomAreaM2, r.referenceRoomAreaM2);
    }
    if (r.coveredUnionAreaM2 !== undefined && r.coveredUnionAreaM2 >= 0) {
      hasUnionCoverage = true;
      coveredUnionSum += r.coveredUnionAreaM2;
    }

    const quantity = rawQty;
    const unitArea =
      shape === 'round'
        ? cleanGeom(Math.PI * Math.pow(r.lengthM / 2, 2))
        : shape === 'oval'
          ? cleanGeom(Math.PI * (r.lengthM / 2) * (r.widthM / 2))
          : shape === 'square'
            ? cleanGeom(r.lengthM * r.lengthM)
            : roomNetArea(normalizedRoom);
    const totalArea = cleanGeom(unitArea * quantity);
    const unitPerim = rugPiecePerimeterM(
      r.lengthM,
      shape === 'round' || shape === 'square' ? r.lengthM : r.widthM,
      shape,
    );

    if (pricingMode === 'per_piece' || r.materialPricePerM2 !== undefined) {
      usesPieceOrRoomPricing = true;
    }
    const unitMaterialCost =
      pricingMode === 'per_piece'
        ? roundCurrency(Math.max(0, r.piecePrice ?? 0))
        : roundCurrency(unitArea * Math.max(0, r.materialPricePerM2 ?? config.materialPricePerM2));
    const totalMaterialCost = roundCurrency(unitMaterialCost * quantity);

    return {
      roomId: r.id,
      roomName: r.name,
      isValid: true,
      errors: [],
      shape,
      quantity,
      unitAreaM2: unitArea,
      totalAreaM2: totalArea,
      unitPerimeterM: unitPerim,
      totalPerimeterM: cleanGeom(unitPerim * quantity),
      pricingMode,
      unitMaterialCost,
      totalMaterialCost,
    };
  });

  if (hasNonRectShape) {
    warnings.push(
      'تنبيه: للسجاد الدائري والبيضاوي تمثل المساحة المعروضة المساحة الصافية النهائية للقطعة فقط (ولا تشمل هدر القصّ المصنعي من رولات الخام).',
    );
  }

  const totalPieces = pieces.reduce((s, p) => s + p.quantity, 0);
  const totalNetAreaM2 = cleanGeom(pieces.reduce((s, p) => s + p.totalAreaM2, 0));
  const totalPerimeterM = cleanGeom(pieces.reduce((s, p) => s + p.totalPerimeterM, 0));
  const finishingCost =
    errors.length > 0 || finishingType === 'none' ? 0 : roundCurrency(totalPerimeterM * finishingRate);
  const totalMaterialCostOverride =
    usesPieceOrRoomPricing && errors.length === 0
      ? roundCurrency(pieces.reduce((s, p) => s + p.totalMaterialCost, 0))
      : undefined;

  const finalRefRoom = hasReferenceRoom ? cleanGeom(referenceRoomAreaM2) : undefined;
  const finalCoveredUnion = hasUnionCoverage
    ? cleanGeom(finalRefRoom ? Math.min(finalRefRoom, coveredUnionSum) : coveredUnionSum)
    : undefined;
  const finalCoveragePct =
    finalRefRoom && finalRefRoom > 0 && finalCoveredUnion !== undefined
      ? round2(Math.min(100, (finalCoveredUnion / finalRefRoom) * 100))
      : undefined;

  return {
    isValid: errors.length === 0 && pieces.every((p) => p.isValid),
    errors,
    fieldErrors,
    pieces,
    totalPieces,
    totalNetAreaM2,
    totalPerimeterM,
    finishingType,
    finishingCost,
    ...(totalMaterialCostOverride !== undefined ? { totalMaterialCostOverride } : {}),
    ...(finalRefRoom !== undefined ? { referenceRoomAreaM2: finalRefRoom } : {}),
    ...(finalCoveredUnion !== undefined ? { coveredUnionAreaM2: finalCoveredUnion } : {}),
    ...(finalCoveragePct !== undefined ? { coveragePct: finalCoveragePct } : {}),
    warnings,
  };
}

export function calculateProjectExtras(
  netAreaM2: number,
  rugFinishingCost: number,
  config: ProjectConfig,
  hasRooms: boolean,
): ProjectExtrasSummary {
  if (!hasRooms || netAreaM2 <= 0) {
    return { skirtingCost: 0, rugFinishingCost: 0, removalCost: 0, adhesiveCost: 0, totalExtrasCost: 0 };
  }
  const skirtingCost = roundCurrency(Math.max(0, config.skirtingLinearM ?? 0) * Math.max(0, config.skirtingRatePerM ?? 0));
  const removalCost = roundCurrency(netAreaM2 * Math.max(0, config.removalRatePerM2 ?? 0));
  const adhesiveCost = roundCurrency(netAreaM2 * Math.max(0, config.adhesiveRatePerM2 ?? 0));
  const finCost = roundCurrency(Math.max(0, rugFinishingCost));
  return {
    skirtingCost,
    rugFinishingCost: finCost,
    removalCost,
    adhesiveCost,
    totalExtrasCost: roundCurrency(skirtingCost + finCost + removalCost + adhesiveCost),
  };
}
