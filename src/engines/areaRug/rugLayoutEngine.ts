import {
  AreaRugHallConfig,
  MaterialLayerConfig,
  StudioAreaRugItem,
} from '../../types';
import { cleanGeom } from '../cutting/cuttingEngine';
import {
  checkRugInsideFloorAndClear,
  computeCoverageUnionStats,
  RoomFloorMeterSpec,
} from './rugGeometry';
import { createDefaultAreaRugItem } from './rugPlacement';

/**
 * Exact 1D count formula for non-clipped uniform rugs:
 *   N = floor((availableSpan + gap) / (rugSpan + gap))
 * Returns 0 when availableSpan is strictly less than rugSpan (no clipped partial rugs).
 */
export function computeMaxRugsFittingSpan(
  availableSpanM: number,
  rugSpanM: number,
  gapM: number,
): number {
  if (!Number.isFinite(availableSpanM) || !Number.isFinite(rugSpanM) || rugSpanM <= 0) {
    return 0;
  }
  const safeGap = Number.isFinite(gapM) && gapM >= 0 ? gapM : 0;
  if (availableSpanM + 1e-6 < rugSpanM) return 0;
  return Math.max(0, Math.floor((availableSpanM + safeGap + 1e-6) / (rugSpanM + safeGap)));
}

export interface HallGenerationResult {
  rugs: StudioAreaRugItem[];
  totalPieces: number;
  cols: number;
  rows: number;
  coveredAreaM2: number;
  coveragePct: number;
  remainingAreaM2: number;
  aisleAreaM2: number;
  rejectedByBoundaryOrObstacle: number;
  warnings: string[];
}

function buildPrimaryDesignBase(
  primaryLayer: MaterialLayerConfig,
  hallConfig: AreaRugHallConfig,
) {
  return {
    catalogItemId: primaryLayer.catalogItemId,
    textureUrl: primaryLayer.textureUrl,
    name: primaryLayer.name || 'سجادة القاعة',
    rugLengthM: hallConfig.rugLengthM,
    rugWidthM: hallConfig.rugWidthM,
    rugShape: hallConfig.rugShape,
    rugAspectLocked: true,
    rugPricingMode: primaryLayer.rugPricingMode,
    rugPiecePrice: primaryLayer.rugPiecePrice,
    rotationDeg: hallConfig.orientationDeg,
    shadowStrength: primaryLayer.shadowStrength,
  };
}

function computeUniformAxisPositions(
  startM: number,
  availableSpanM: number,
  spanM: number,
  gapM: number,
): number[] {
  const count = computeMaxRugsFittingSpan(availableSpanM, spanM, gapM);
  if (count <= 0) return [];
  const blockSpan = count * spanM + (count - 1) * gapM;
  // Center the fitted block neatly inside the available span
  const offset = Math.max(0, (availableSpanM - blockSpan) / 2);
  const centers: number[] = [];
  for (let i = 0; i < count; i++) {
    centers.push(startM + offset + i * (spanM + gapM) + spanM / 2);
  }
  return centers;
}

/**
 * Generates an accurate non-overlapping, non-clipped multi-rug hall layout
 * respecting margins, gaps, aisles, exclusion zones (columns/stages), and L-shape/polygon bounds.
 */
export function generateHallRugLayout(
  hallConfig: AreaRugHallConfig,
  spec: RoomFloorMeterSpec,
  primaryLayer: MaterialLayerConfig,
  existingCustomRugs?: StudioAreaRugItem[],
): HallGenerationResult {
  const warnings: string[] = [];
  const W = Math.max(0.5, spec.roomWidthM);
  const L = Math.max(0.5, spec.roomLengthM);

  if (hallConfig.pattern === 'custom' && existingCustomRugs && existingCustomRugs.length > 0) {
    const stats = computeCoverageUnionStats(existingCustomRugs, spec);
    return {
      rugs: existingCustomRugs,
      totalPieces: stats.totalPieces,
      cols: 0,
      rows: 0,
      coveredAreaM2: stats.coveredUnionAreaM2,
      coveragePct: stats.coveragePct,
      remainingAreaM2: stats.remainingAreaM2,
      aisleAreaM2: stats.remainingAreaM2,
      rejectedByBoundaryOrObstacle: 0,
      warnings,
    };
  }

  // Visual X span & Y span on floor when oriented at 0 deg vs 90 deg
  const baseW =
    hallConfig.rugShape === 'round' || hallConfig.rugShape === 'square'
      ? hallConfig.rugLengthM
      : hallConfig.rugWidthM;
  const baseL = hallConfig.rugLengthM;
  const rot90 = hallConfig.orientationDeg === 90;
  const effSpanX = rot90 ? baseL : baseW;
  const effSpanY = rot90 ? baseW : baseL;

  const isFullCoverage = hallConfig.pattern === 'full_coverage';
  const mLeft = isFullCoverage ? 0 : Math.max(0, hallConfig.marginLeftM);
  const mRight = isFullCoverage ? 0 : Math.max(0, hallConfig.marginRightM);
  const mFront = isFullCoverage ? 0 : Math.max(0, hallConfig.marginFrontM);
  const mBack = isFullCoverage ? 0 : Math.max(0, hallConfig.marginBackM);
  const gapX = isFullCoverage ? 0 : Math.max(0, hallConfig.gapX_M);
  const gapY = isFullCoverage ? 0 : Math.max(0, hallConfig.gapY_M);

  const sideAisle = hallConfig.pattern === 'side_aisles' ? Math.max(0, hallConfig.sideAisleWidthM) : 0;
  const startX = mLeft + sideAisle;
  const endX = W - mRight - sideAisle;
  const startY = mBack;
  const endY = L - mFront;

  const availW = Math.max(0, endX - startX);
  const availL = Math.max(0, endY - startY);

  let xCenters: number[] = [];
  let yCenters: number[] = [];

  if (hallConfig.pattern === 'center_aisle') {
    const centerAisleW = Math.max(0, hallConfig.centerAisleWidthM);
    const halfAvailW = Math.max(0, (availW - centerAisleW) / 2);
    const leftCenters = computeUniformAxisPositions(startX, halfAvailW, effSpanX, gapX);
    const rightStartX = startX + halfAvailW + centerAisleW;
    const rightCenters = computeUniformAxisPositions(rightStartX, halfAvailW, effSpanX, gapX);
    xCenters = [...leftCenters, ...rightCenters];

    const crossAisleW = Math.max(0, hallConfig.crossAisleWidthM);
    if (crossAisleW > 0.05) {
      const halfAvailL = Math.max(0, (availL - crossAisleW) / 2);
      const topCenters = computeUniformAxisPositions(startY, halfAvailL, effSpanY, gapY);
      const botStartY = startY + halfAvailL + crossAisleW;
      const botCenters = computeUniformAxisPositions(botStartY, halfAvailL, effSpanY, gapY);
      yCenters = [...topCenters, ...botCenters];
    } else {
      yCenters = computeUniformAxisPositions(startY, availL, effSpanY, gapY);
    }
  } else {
    xCenters = computeUniformAxisPositions(startX, availW, effSpanX, gapX);
    yCenters = computeUniformAxisPositions(startY, availL, effSpanY, gapY);
  }

  const baseLayer = buildPrimaryDesignBase(primaryLayer, hallConfig);
  const hasAlt =
    hallConfig.pattern === 'alternating' &&
    Boolean(hallConfig.altTextureUrl);

  const generated: StudioAreaRugItem[] = [];
  let rejected = 0;

  yCenters.forEach((cyM, rIdx) => {
    xCenters.forEach((cxM, cIdx) => {
      const useAlt = hasAlt && (rIdx + cIdx) % 2 === 1;
      const candidate = createDefaultAreaRugItem(baseLayer, {
        id: `hall-r${rIdx + 1}-c${cIdx + 1}`,
        name: useAlt
          ? `${hallConfig.altName || 'تصميم بديل'} #${generated.length + 1}`
          : `${primaryLayer.name || 'سجادة'} #${generated.length + 1}`,
        catalogItemId: useAlt ? (hallConfig.altCatalogItemId ?? null) : primaryLayer.catalogItemId,
        textureUrl: useAlt && hallConfig.altTextureUrl ? hallConfig.altTextureUrl : primaryLayer.textureUrl,
        shape: hallConfig.rugShape,
        widthM: baseW,
        lengthM: baseL,
        rotationDeg: hallConfig.orientationDeg,
        centerXNorm: cxM / W,
        centerYNorm: cyM / L,
        zIndex: generated.length + 1,
        designGroup: useAlt ? 'B' : 'A',
      });

      const check = checkRugInsideFloorAndClear(
        candidate,
        spec,
        hallConfig.exclusionZones,
      );
      if (check.fitsInsideRoom && !check.intersectsExclusion) {
        generated.push(candidate);
      } else {
        rejected++;
      }
    });
  });

  if (generated.length === 0) {
    warnings.push(
      `لا تتسع المساحة المتاحة (${cleanGeom(availW)}×${cleanGeom(availL)} m بعد الهوامش والممرات) لأي سجادة كاملة بمقاس ${baseW}×${baseL} m دون قصّ عند الحدود.`,
    );
  } else if (rejected > 0) {
    warnings.push(
      `تم استبعاد ${rejected} قطعة لتداخلها مع أعمدة/مسارح أو تجاوز حدود الغرفة غير المنتظمة (بدون قص السجاد الجاهز).`,
    );
  }

  const stats = computeCoverageUnionStats(generated, spec);
  return {
    rugs: generated,
    totalPieces: generated.length,
    cols: xCenters.length,
    rows: yCenters.length,
    coveredAreaM2: stats.coveredUnionAreaM2,
    coveragePct: stats.coveragePct,
    remainingAreaM2: stats.remainingAreaM2,
    aisleAreaM2: stats.remainingAreaM2,
    rejectedByBoundaryOrObstacle: rejected,
    warnings,
  };
}

export interface HallOrientationComparison {
  deg0: HallGenerationResult;
  deg90: HallGenerationResult;
  recommendedDeg: 0 | 90;
}

/** Compares 0° vs 90° rug layout orientations in the same hall with identical gaps/margins/aisles. */
export function compareHallOrientations(
  hallConfig: AreaRugHallConfig,
  spec: RoomFloorMeterSpec,
  primaryLayer: MaterialLayerConfig,
): HallOrientationComparison {
  const deg0 = generateHallRugLayout({ ...hallConfig, orientationDeg: 0 }, spec, primaryLayer);
  const deg90 = generateHallRugLayout({ ...hallConfig, orientationDeg: 90 }, spec, primaryLayer);
  const recommendedDeg: 0 | 90 =
    deg90.totalPieces > deg0.totalPieces ||
    (deg90.totalPieces === deg0.totalPieces && deg90.coveragePct > deg0.coveragePct)
      ? 90
      : 0;
  return { deg0, deg90, recommendedDeg };
}
