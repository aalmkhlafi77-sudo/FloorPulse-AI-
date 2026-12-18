import { AreaRugShape, FlooringSystem, ProjectConfig, RoomInput, RugFinishingType, TilePattern } from '../../types';
import { cleanGeom, roomNetArea, round2 } from '../cutting/cuttingEngine';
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
  rect: 'مستطيل / مربع',
  round: 'دائري',
  oval: 'بيضاوي',
};

export const MOSQUE_ROW_WIDTHS = [1.2, 1.25, 1.3] as const;

export interface TileSystemSummary {
  totalNetAreaM2: number;
  wastePct: number;
  totalWithWasteM2: number;
  tileAreaM2: number;
  tilesNeeded: number;
  piecesPerBox: number;
  boxCoverageM2: number;
  boxesNeeded: number;
  totalOrderedAreaM2: number;
  spareTiles: number;
  warnings: string[];
}

export interface MosqueRoomSummary {
  roomId: string;
  roomName: string;
  grossAreaM2: number;
  columnDeductionM2: number;
  netPrayerAreaM2: number;
  rowWidthM: number;
  rowCount: number;
  totalRowLinearM: number;
  estimatedWorshippers: number;
}

export interface MosqueSystemSummary {
  rooms: MosqueRoomSummary[];
  totalGrossAreaM2: number;
  totalColumnDeductionM2: number;
  totalNetAreaM2: number;
  totalRowCount: number;
  totalRowLinearM: number;
  totalEstimatedWorshippers: number;
  qiblaAngleDeg: number;
  warnings: string[];
}

export interface AreaRugPieceSummary {
  roomId: string;
  roomName: string;
  shape: AreaRugShape;
  quantity: number;
  unitAreaM2: number;
  totalAreaM2: number;
  unitPerimeterM: number;
  totalPerimeterM: number;
}

export interface AreaRugSystemSummary {
  pieces: AreaRugPieceSummary[];
  totalPieces: number;
  totalNetAreaM2: number;
  totalPerimeterM: number;
  finishingType: RugFinishingType;
  finishingCost: number;
  warnings: string[];
}

export interface ProjectExtrasSummary {
  skirtingCost: number;
  rugFinishingCost: number;
  removalCost: number;
  adhesiveCost: number;
  totalExtrasCost: number;
}

/** Exact net prayer area deducting internal mosque columns/pillars. */
export function roomEffectiveNetArea(room: RoomInput, system: FlooringSystem): number {
  const base = roomNetArea(room);
  const qty = Math.max(1, Math.round(room.quantity ?? 1));
  if (system === 'area_rug') {
    const shape: AreaRugShape = room.rugShape ?? 'rect';
    if (shape === 'round' || shape === 'oval') {
      const a = room.lengthM / 2;
      const b = shape === 'round' ? a : room.widthM / 2;
      return cleanGeom(Math.PI * a * b * qty);
    }
    return cleanGeom(base * qty);
  }
  if (system === 'mosque') {
    const cols = Math.max(0, Math.round(room.columnCount ?? 0));
    const colArea = Math.max(0, room.columnAreaM2 ?? 0);
    return cleanGeom(Math.max(0, base - cols * colArea));
  }
  return cleanGeom(base);
}

/** Calculates Ramanujan ellipse perimeter approximation for oval/round area rugs. */
export function rugPiecePerimeterM(lengthM: number, widthM: number, shape: AreaRugShape): number {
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
  return cleanGeom(2 * (lengthM + widthM));
}

export function calculateTileSystem(rooms: RoomInput[], config: ProjectConfig): TileSystemSummary {
  const warnings: string[] = [];
  const pattern: TilePattern = config.tilePattern ?? 'quarter_turn';
  const tileWcm = config.tileWidthCm && config.tileWidthCm > 0 ? config.tileWidthCm : 50;
  const tileLcm = config.tileLengthCm && config.tileLengthCm > 0 ? config.tileLengthCm : 50;
  const tileAreaM2 = cleanGeom((tileWcm / 100) * (tileLcm / 100));

  const piecesPerBox = Math.max(1, Math.round(config.piecesPerBox ?? 20));
  const boxCoverageM2 =
    config.boxCoverageM2 && config.boxCoverageM2 > 0
      ? cleanGeom(config.boxCoverageM2)
      : cleanGeom(tileAreaM2 * piecesPerBox);

  const wastePct =
    config.tileWasteOverridePct !== undefined && Number.isFinite(config.tileWasteOverridePct) && config.tileWasteOverridePct >= 0
      ? round2(Math.min(50, config.tileWasteOverridePct))
      : TILE_PATTERN_WASTE_PCT[pattern];

  const totalNetAreaM2 = cleanGeom(rooms.reduce((sum, r) => sum + roomNetArea(r), 0));
  if (totalNetAreaM2 <= 0) {
    return {
      totalNetAreaM2: 0,
      wastePct,
      totalWithWasteM2: 0,
      tileAreaM2,
      tilesNeeded: 0,
      piecesPerBox,
      boxCoverageM2,
      boxesNeeded: 0,
      totalOrderedAreaM2: 0,
      spareTiles: 0,
      warnings,
    };
  }

  const totalWithWasteM2 = cleanGeom(totalNetAreaM2 * (1 + wastePct / 100));
  const boxesNeeded = Math.max(1, Math.ceil(totalWithWasteM2 / boxCoverageM2 - 1e-9));
  const totalOrderedAreaM2 = cleanGeom(boxesNeeded * boxCoverageM2);
  const tilesNeeded = Math.ceil(totalWithWasteM2 / tileAreaM2 - 1e-9);
  const totalTilesInBoxes = boxesNeeded * Math.max(1, Math.round(boxCoverageM2 / tileAreaM2));
  const spareTiles = Math.max(0, totalTilesInBoxes - Math.ceil(totalNetAreaM2 / tileAreaM2 - 1e-9));

  if (pattern === 'herringbone') {
    warnings.push('نمط هرنغبون يحتاج عادةً نسبة هدر 15% بسبب القصّات المائلة عند الجدران.');
  }

  return {
    totalNetAreaM2,
    wastePct,
    totalWithWasteM2,
    tileAreaM2,
    tilesNeeded,
    piecesPerBox,
    boxCoverageM2,
    boxesNeeded,
    totalOrderedAreaM2,
    spareTiles,
    warnings,
  };
}

export function calculateMosqueSystem(rooms: RoomInput[], config: ProjectConfig): MosqueSystemSummary {
  const warnings: string[] = [];
  const defaultRowW = config.mosqueRowWidthM && config.mosqueRowWidthM >= 0.9 ? config.mosqueRowWidthM : 1.25;
  const qiblaAngleDeg = config.qiblaAngleDeg ?? 0;

  if (Math.abs(qiblaAngleDeg) > 0.5) {
    warnings.push(`زاوية القبلة مائلة (${qiblaAngleDeg}°): يُنصح بإضافة نسبة قصّ احتياطية إضافية للزوايا المائلة.`);
  }

  const roomSummaries: MosqueRoomSummary[] = rooms.map((r) => {
    const gross = roomNetArea(r);
    const cols = Math.max(0, Math.round(r.columnCount ?? 0));
    const colAreaEach = Math.max(0, r.columnAreaM2 ?? 0);
    const colDeduction = cleanGeom(cols * colAreaEach);
    const netPrayer = cleanGeom(Math.max(0, gross - colDeduction));
    const rowW = r.mosqueRowWidthM && r.mosqueRowWidthM >= 0.9 ? r.mosqueRowWidthM : defaultRowW;
    // Prayer rows run along room widthM, depth spans lengthM
    const rowCount = Math.max(1, Math.ceil(r.lengthM / rowW - 1e-9));
    const rawLinear = rowCount * r.widthM;
    // Deduct approximate column width share from usable prayer line length
    const usableLinear = Math.max(0, rawLinear - (colDeduction / Math.max(0.9, rowW)));
    const estimatedWorshippers = Math.floor(usableLinear / 0.6);

    return {
      roomId: r.id,
      roomName: r.name,
      grossAreaM2: gross,
      columnDeductionM2: colDeduction,
      netPrayerAreaM2: netPrayer,
      rowWidthM: rowW,
      rowCount,
      totalRowLinearM: cleanGeom(rawLinear),
      estimatedWorshippers: Math.max(0, estimatedWorshippers),
    };
  });

  const totalGrossAreaM2 = cleanGeom(roomSummaries.reduce((s, r) => s + r.grossAreaM2, 0));
  const totalColumnDeductionM2 = cleanGeom(roomSummaries.reduce((s, r) => s + r.columnDeductionM2, 0));
  const totalNetAreaM2 = cleanGeom(roomSummaries.reduce((s, r) => s + r.netPrayerAreaM2, 0));
  const totalRowCount = roomSummaries.reduce((s, r) => s + r.rowCount, 0);
  const totalRowLinearM = cleanGeom(roomSummaries.reduce((s, r) => s + r.totalRowLinearM, 0));
  const totalEstimatedWorshippers = roomSummaries.reduce((s, r) => s + r.estimatedWorshippers, 0);

  return {
    rooms: roomSummaries,
    totalGrossAreaM2,
    totalColumnDeductionM2,
    totalNetAreaM2,
    totalRowCount,
    totalRowLinearM,
    totalEstimatedWorshippers,
    qiblaAngleDeg,
    warnings,
  };
}

export function calculateAreaRugSystem(rooms: RoomInput[], config: ProjectConfig): AreaRugSystemSummary {
  const finishingType: RugFinishingType = config.rugFinishingType ?? 'overlock';
  const finishingRate = Math.max(0, config.rugFinishingRatePerM ?? 0);
  const warnings: string[] = [];

  const pieces: AreaRugPieceSummary[] = rooms.map((r) => {
    const shape: AreaRugShape = r.rugShape ?? 'rect';
    const quantity = Math.max(1, Math.round(r.quantity ?? 1));
    const unitArea =
      shape === 'round'
        ? cleanGeom(Math.PI * Math.pow(r.lengthM / 2, 2))
        : shape === 'oval'
          ? cleanGeom(Math.PI * (r.lengthM / 2) * (r.widthM / 2))
          : roomNetArea(r);
    const unitPerim = rugPiecePerimeterM(r.lengthM, shape === 'round' ? r.lengthM : r.widthM, shape);
    return {
      roomId: r.id,
      roomName: r.name,
      shape,
      quantity,
      unitAreaM2: unitArea,
      totalAreaM2: cleanGeom(unitArea * quantity),
      unitPerimeterM: unitPerim,
      totalPerimeterM: cleanGeom(unitPerim * quantity),
    };
  });

  const totalPieces = pieces.reduce((s, p) => s + p.quantity, 0);
  const totalNetAreaM2 = cleanGeom(pieces.reduce((s, p) => s + p.totalAreaM2, 0));
  const totalPerimeterM = cleanGeom(pieces.reduce((s, p) => s + p.totalPerimeterM, 0));
  const finishingCost =
    finishingType === 'none' ? 0 : roundCurrency(totalPerimeterM * finishingRate);

  return {
    pieces,
    totalPieces,
    totalNetAreaM2,
    totalPerimeterM,
    finishingType,
    finishingCost,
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
