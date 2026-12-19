import {
  AreaRugCropMargins,
  AreaRugExclusionZone,
  AreaRugShape,
  Point2D,
  RoomShape,
  StudioAreaRugItem,
} from '../../types';
import { cleanGeom } from '../cutting/cuttingEngine';
import {
  applyHomography,
  computeHomography,
  invertHomography,
  isPointInPolygon,
  Matrix3x3,
  PerspectiveQuad,
} from '../visualization/homography';

export const DEFAULT_RECTIFY_QUAD: [Point2D, Point2D, Point2D, Point2D] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export const DEFAULT_CROP_MARGINS: AreaRugCropMargins = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
};

/** Exact single-piece area in m² (independent of overlapping room placement). */
export function computeRugSingleAreaM2(
  shape: AreaRugShape,
  lengthM: number,
  widthM: number,
): number {
  if (!Number.isFinite(lengthM) || !Number.isFinite(widthM) || lengthM <= 0 || widthM <= 0) {
    return 0;
  }
  if (shape === 'round') {
    const r = lengthM / 2;
    return cleanGeom(Math.PI * r * r);
  }
  if (shape === 'oval') {
    return cleanGeom(Math.PI * (lengthM / 2) * (widthM / 2));
  }
  if (shape === 'square') {
    return cleanGeom(lengthM * lengthM);
  }
  return cleanGeom(lengthM * widthM);
}

/** Exact single-piece perimeter in meters (used for overlock/binding/fringe finishing). */
export function computeRugPerimeterM(
  shape: AreaRugShape,
  lengthM: number,
  widthM: number,
): number {
  if (!Number.isFinite(lengthM) || !Number.isFinite(widthM) || lengthM <= 0 || widthM <= 0) {
    return 0;
  }
  if (shape === 'round') {
    return cleanGeom(Math.PI * lengthM);
  }
  if (shape === 'oval') {
    const a = lengthM / 2;
    const b = widthM / 2;
    const h = Math.pow(a - b, 2) / (Math.pow(a + b, 2) || 1);
    return cleanGeom(Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h))));
  }
  if (shape === 'square') {
    return cleanGeom(4 * lengthM);
  }
  return cleanGeom(2 * (lengthM + widthM));
}

export interface RoomFloorMeterSpec {
  roomShape: RoomShape;
  roomLengthM: number;
  roomWidthM: number;
  cutLengthM: number;
  cutWidthM: number;
  /** Optional arbitrary calibrated polygon in meters (overrides rect/lshape check when >=3 pts). */
  customFloorPolyMeters?: Point2D[];
}

/**
 * Returns the room polygon in real-world meters (top-left = (0,0), X in [0..roomWidthM], Y in [0..roomLengthM]).
 */
export function getRoomBoundaryPolygonMeters(spec: RoomFloorMeterSpec): Point2D[] {
  if (spec.customFloorPolyMeters && spec.customFloorPolyMeters.length >= 3) {
    return spec.customFloorPolyMeters;
  }
  const W = Math.max(0.5, spec.roomWidthM);
  const L = Math.max(0.5, spec.roomLengthM);
  if (spec.roomShape === 'lshape' && spec.cutLengthM > 0 && spec.cutWidthM > 0) {
    const cW = Math.min(W - 0.2, Math.max(0, spec.cutWidthM));
    const cL = Math.min(L - 0.2, Math.max(0, spec.cutLengthM));
    return [
      { x: 0, y: 0 },
      { x: W, y: 0 },
      { x: W, y: L - cL },
      { x: W - cW, y: L - cL },
      { x: W - cW, y: L },
      { x: 0, y: L },
    ];
  }
  return [
    { x: 0, y: 0 },
    { x: W, y: 0 },
    { x: W, y: L },
    { x: 0, y: L },
  ];
}

/** Computes analytical net floor area in m² for the reference room. */
export function getRoomReferenceNetAreaM2(spec: RoomFloorMeterSpec): number {
  const W = Math.max(0.5, spec.roomWidthM);
  const L = Math.max(0.5, spec.roomLengthM);
  if (spec.roomShape === 'lshape' && spec.cutLengthM > 0 && spec.cutWidthM > 0) {
    return cleanGeom(Math.max(0.1, W * L - spec.cutWidthM * spec.cutLengthM));
  }
  return cleanGeom(W * L);
}

/**
 * Returns the 4 footprint corners `[TL, TR, BR, BL]` of an area rug in real-world meters.
 * Center `(0,0)` corresponds to `(centerXNorm * roomWidthM, centerYNorm * roomLengthM)`.
 */
export function getRugFootprintCornersMeters(
  rug: Pick<
    StudioAreaRugItem,
    'shape' | 'widthM' | 'lengthM' | 'centerXNorm' | 'centerYNorm' | 'rotationDeg' | 'skewX' | 'skewY'
  >,
  roomWidthM: number,
  roomLengthM: number,
): [Point2D, Point2D, Point2D, Point2D] {
  const W = Math.max(0.5, roomWidthM);
  const L = Math.max(0.5, roomLengthM);
  const cx = rug.centerXNorm * W;
  const cy = rug.centerYNorm * L;
  const effW = rug.shape === 'round' || rug.shape === 'square' ? rug.lengthM : rug.widthM;
  const effL = rug.lengthM;
  const hw = Math.max(0.05, effW) / 2;
  const hl = Math.max(0.05, effL) / 2;

  const rad = (rug.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const skX = rug.skewX || 0;
  const skY = rug.skewY || 0;

  const localCorners: [Point2D, Point2D, Point2D, Point2D] = [
    { x: -hw, y: -hl },
    { x: hw, y: -hl },
    { x: hw, y: hl },
    { x: -hw, y: hl },
  ];

  return localCorners.map((pt) => {
    const sx = pt.x + skX * pt.y;
    const sy = pt.y + skY * pt.x;
    return {
      x: cx + sx * cos - sy * sin,
      y: cy + sx * sin + sy * cos,
    };
  }) as [Point2D, Point2D, Point2D, Point2D];
}

/** Transforms world-meter point into normalized floor UV space `[0..1] x [0..1]`. */
export function metersToFloorUv(
  ptM: Point2D,
  roomWidthM: number,
  roomLengthM: number,
): Point2D {
  return {
    x: ptM.x / Math.max(0.5, roomWidthM),
    y: ptM.y / Math.max(0.5, roomLengthM),
  };
}

/** Builds homography H mapping floor UV `[0..1] x [0..1]` -> 1280x720 Studio scene coordinates. */
export function buildFloorUvToSceneHomography(
  perspectiveQuad: PerspectiveQuad,
  perspectiveDepth = 1,
): Matrix3x3 | null {
  const topMidX = (perspectiveQuad[0].x + perspectiveQuad[1].x) / 2;
  const adjusted: PerspectiveQuad = [
    { x: topMidX + (perspectiveQuad[0].x - topMidX) * perspectiveDepth, y: perspectiveQuad[0].y },
    { x: topMidX + (perspectiveQuad[1].x - topMidX) * perspectiveDepth, y: perspectiveQuad[1].y },
    { ...perspectiveQuad[2] },
    { ...perspectiveQuad[3] },
  ];
  return computeHomography(
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
    adjusted,
  );
}

/**
 * Returns the 4 rug corners in normalized floor UV `[0..1]` space,
 * incorporating optional free-corner perspective offsets when `perspectiveMode === 'free_quad'`.
 */
export function getRugFloorUvQuad(
  rug: StudioAreaRugItem,
  roomWidthM: number,
  roomLengthM: number,
): [Point2D, Point2D, Point2D, Point2D] {
  const cornersM = getRugFootprintCornersMeters(rug, roomWidthM, roomLengthM);
  const uvBase = cornersM.map((pt) => metersToFloorUv(pt, roomWidthM, roomLengthM)) as [
    Point2D,
    Point2D,
    Point2D,
    Point2D,
  ];
  if (rug.perspectiveMode === 'free_quad' && rug.perspectiveQuadOffset) {
    return uvBase.map((uv, i) => ({
      x: uv.x + (rug.perspectiveQuadOffset?.[i]?.x ?? 0),
      y: uv.y + (rug.perspectiveQuadOffset?.[i]?.y ?? 0),
    })) as [Point2D, Point2D, Point2D, Point2D];
  }
  return uvBase;
}

/** Returns the 4 exact corners `[TL, TR, BR, BL]` of a rug projected into 1280x720 scene space. */
export function getRugSceneQuad(
  rug: StudioAreaRugItem,
  perspectiveQuad: PerspectiveQuad,
  roomWidthM: number,
  roomLengthM: number,
  perspectiveDepth = 1,
): [Point2D, Point2D, Point2D, Point2D] | null {
  const H = buildFloorUvToSceneHomography(perspectiveQuad, perspectiveDepth);
  if (!H) return null;
  const uvQuad = getRugFloorUvQuad(rug, roomWidthM, roomLengthM);
  return uvQuad.map((uv) => applyHomography(H, uv)) as [Point2D, Point2D, Point2D, Point2D];
}

/** Maps a 1280x720 Studio scene point back into real-world meters on the floor plane. */
export function scenePointToFloorMeters(
  scenePt: Point2D,
  perspectiveQuad: PerspectiveQuad,
  roomWidthM: number,
  roomLengthM: number,
  perspectiveDepth = 1,
): Point2D | null {
  const H = buildFloorUvToSceneHomography(perspectiveQuad, perspectiveDepth);
  if (!H) return null;
  const Hinv = invertHomography(H);
  if (!Hinv) return null;
  const denom = Hinv[6] * scenePt.x + Hinv[7] * scenePt.y + Hinv[8];
  if (Math.abs(denom) < 1e-6) return null;
  const uv = applyHomography(Hinv, scenePt);
  return {
    x: uv.x * Math.max(0.5, roomWidthM),
    y: uv.y * Math.max(0.5, roomLengthM),
  };
}

/** Converts Studio floorPoly (1280x720) to meter-space polygon via inverse homography. */
export function floorPolyToMeters(
  floorPoly: Point2D[],
  perspectiveQuad: PerspectiveQuad,
  roomWidthM: number,
  roomLengthM: number,
  perspectiveDepth = 1,
): Point2D[] {
  const pts: Point2D[] = [];
  for (const p of floorPoly) {
    const m = scenePointToFloorMeters(p, perspectiveQuad, roomWidthM, roomLengthM, perspectiveDepth);
    if (m && Number.isFinite(m.x) && Number.isFinite(m.y)) {
      pts.push(m);
    }
  }
  return pts;
}

/** Exact hit-test in meter coordinates supporting rect, square, runner, round, and oval shapes + rotation + skew. */
export function isPointInRugMeters(
  px: number,
  py: number,
  rug: Pick<
    StudioAreaRugItem,
    'shape' | 'widthM' | 'lengthM' | 'centerXNorm' | 'centerYNorm' | 'rotationDeg' | 'skewX' | 'skewY'
  >,
  roomWidthM: number,
  roomLengthM: number,
  padM = 0,
): boolean {
  const W = Math.max(0.5, roomWidthM);
  const L = Math.max(0.5, roomLengthM);
  const cx = rug.centerXNorm * W;
  const cy = rug.centerYNorm * L;
  const dx = px - cx;
  const dy = py - cy;

  const rad = (-rug.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;

  // Invert subtle skew approx
  const skX = rug.skewX || 0;
  const skY = rug.skewY || 0;
  const det = 1 - skX * skY;
  const lx = Math.abs(det) > 1e-4 ? (rx - skX * ry) / det : rx;
  const ly = Math.abs(det) > 1e-4 ? (ry - skY * rx) / det : ry;

  const effW = rug.shape === 'round' || rug.shape === 'square' ? rug.lengthM : rug.widthM;
  const hw = Math.max(0.05, effW) / 2 + padM;
  const hl = Math.max(0.05, rug.lengthM) / 2 + padM;

  if (rug.shape === 'round' || rug.shape === 'oval') {
    const nx = lx / hw;
    const ny = ly / hl;
    return nx * nx + ny * ny <= 1;
  }
  return Math.abs(lx) <= hw && Math.abs(ly) <= hl;
}

export interface RugBoundsCheck {
  fitsInsideRoom: boolean;
  exceedsRoom: boolean;
  intersectsExclusion: boolean;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export function isPointInExclusionZone(
  px: number,
  py: number,
  zone: AreaRugExclusionZone,
  roomWidthM: number,
  roomLengthM: number,
): boolean {
  const cx = zone.xNorm * roomWidthM;
  const cy = zone.yNorm * roomLengthM;
  return (
    Math.abs(px - cx) <= Math.max(0.05, zone.widthM) / 2 &&
    Math.abs(py - cy) <= Math.max(0.05, zone.lengthM) / 2
  );
}

/**
 * Checks whether all 4 corners (and center / edge midpoints for L-shapes or holes) of a rug fit cleanly inside
 * the room boundary and outside any exclusion zones (columns/stages).
 */
export function checkRugInsideFloorAndClear(
  rug: Pick<
    StudioAreaRugItem,
    'shape' | 'widthM' | 'lengthM' | 'centerXNorm' | 'centerYNorm' | 'rotationDeg' | 'skewX' | 'skewY'
  >,
  spec: RoomFloorMeterSpec,
  exclusionZones: AreaRugExclusionZone[] = [],
  epsM = 0.005,
): RugBoundsCheck {
  const W = Math.max(0.5, spec.roomWidthM);
  const L = Math.max(0.5, spec.roomLengthM);
  const corners = getRugFootprintCornersMeters(rug, W, L);
  const minX = Math.min(...corners.map((c) => c.x));
  const maxX = Math.max(...corners.map((c) => c.x));
  const minY = Math.min(...corners.map((c) => c.y));
  const maxY = Math.max(...corners.map((c) => c.y));

  // Fast exact bounding check for standard rect rooms without custom polygons
  let insideRoom = true;
  if (!spec.customFloorPolyMeters && spec.roomShape === 'rect') {
    insideRoom = minX >= -epsM && maxX <= W + epsM && minY >= -epsM && maxY <= L + epsM;
  } else {
    const poly = getRoomBoundaryPolygonMeters(spec);
    // Shrink test slightly inward by epsM via sampling a 5x5 grid inside the rug
    for (let gy = 0; gy <= 4 && insideRoom; gy++) {
      for (let gx = 0; gx <= 4; gx++) {
        const u = 0.02 + (gx / 4) * 0.96;
        const v = 0.02 + (gy / 4) * 0.96;
        const top = {
          x: corners[0].x + (corners[1].x - corners[0].x) * u,
          y: corners[0].y + (corners[1].y - corners[0].y) * u,
        };
        const bot = {
          x: corners[3].x + (corners[2].x - corners[3].x) * u,
          y: corners[3].y + (corners[2].y - corners[3].y) * u,
        };
        const pt = {
          x: top.x + (bot.x - top.x) * v,
          y: top.y + (bot.y - top.y) * v,
        };
        if (rug.shape === 'round' || rug.shape === 'oval') {
          if (!isPointInRugMeters(pt.x, pt.y, rug, W, L, -0.002)) continue;
        }
        if (!isPointInPolygon(pt, poly)) {
          insideRoom = false;
          break;
        }
      }
    }
  }

  let intersectsExclusion = false;
  if (exclusionZones.length > 0) {
    for (const z of exclusionZones) {
      const zCx = z.xNorm * W;
      const zCy = z.yNorm * L;
      const zHw = z.widthM / 2;
      const zHl = z.lengthM / 2;
      // Check sample points inside zone against rug AND corners of rug against zone
      for (let sy = -1; sy <= 1 && !intersectsExclusion; sy++) {
        for (let sx = -1; sx <= 1; sx++) {
          const px = zCx + sx * zHw;
          const py = zCy + sy * zHl;
          if (isPointInRugMeters(px, py, rug, W, L, 0)) {
            intersectsExclusion = true;
            break;
          }
        }
      }
      if (!intersectsExclusion) {
        for (const c of corners) {
          if (isPointInExclusionZone(c.x, c.y, z, W, L)) {
            intersectsExclusion = true;
            break;
          }
        }
      }
    }
  }

  return {
    fitsInsideRoom: insideRoom,
    exceedsRoom: !insideRoom,
    intersectsExclusion,
    minX: cleanGeom(minX),
    maxX: cleanGeom(maxX),
    minY: cleanGeom(minY),
    maxY: cleanGeom(maxY),
  };
}

export interface CoverageUnionStats {
  totalPieces: number;
  roomNetAreaM2: number;
  soldAreaM2: number;
  coveredUnionAreaM2: number;
  coveragePct: number;
  remainingAreaM2: number;
  overlapAreaM2: number;
  hasOverlap: boolean;
  hasOverflow: boolean;
}

/**
 * Computes exact sold area AND deterministic union covered area inside room bounds
 * so overlapping rugs never inflate covered floor area beyond actual coverage or room area.
 */
export function computeCoverageUnionStats(
  rugs: StudioAreaRugItem[],
  spec: RoomFloorMeterSpec,
): CoverageUnionStats {
  const visibleRugs = rugs.filter((r) => r.visible !== false);
  const roomNetAreaM2 = getRoomReferenceNetAreaM2(spec);
  if (visibleRugs.length === 0) {
    return {
      totalPieces: 0,
      roomNetAreaM2,
      soldAreaM2: 0,
      coveredUnionAreaM2: 0,
      coveragePct: 0,
      remainingAreaM2: roomNetAreaM2,
      overlapAreaM2: 0,
      hasOverlap: false,
      hasOverflow: false,
    };
  }

  let soldAreaM2 = 0;
  let totalPieces = 0;
  let hasOverflow = false;
  for (const r of visibleRugs) {
    const qty = Math.max(1, Math.round(r.quantity || 1));
    totalPieces += qty;
    soldAreaM2 += computeRugSingleAreaM2(r.shape, r.lengthM, r.widthM) * qty;
    const bounds = checkRugInsideFloorAndClear(r, spec);
    if (bounds.exceedsRoom) hasOverflow = true;
  }
  soldAreaM2 = cleanGeom(soldAreaM2);

  // Fast exact path for 1 un-rotated/non-overlapping rug that fits inside rect room
  const W = Math.max(0.5, spec.roomWidthM);
  const L = Math.max(0.5, spec.roomLengthM);
  if (
    visibleRugs.length === 1 &&
    spec.roomShape === 'rect' &&
    !spec.customFloorPolyMeters &&
    !hasOverflow
  ) {
    const singleArea = computeRugSingleAreaM2(
      visibleRugs[0].shape,
      visibleRugs[0].lengthM,
      visibleRugs[0].widthM,
    );
    const coveredUnionAreaM2 = Math.min(roomNetAreaM2, singleArea);
    const coveragePct = roomNetAreaM2 > 0 ? Math.min(100, cleanGeom((coveredUnionAreaM2 / roomNetAreaM2) * 100)) : 0;
    const remainingAreaM2 = cleanGeom(Math.max(0, roomNetAreaM2 - coveredUnionAreaM2));
    return {
      totalPieces,
      roomNetAreaM2,
      soldAreaM2,
      coveredUnionAreaM2,
      coveragePct,
      remainingAreaM2,
      overlapAreaM2: 0,
      hasOverlap: false,
      hasOverflow: false,
    };
  }

  // Deterministic 180x180 sub-cell union integration over valid room polygon
  const N = 180;
  const dx = W / N;
  const dy = L / N;
  const cellArea = dx * dy;
  const roomPoly = getRoomBoundaryPolygonMeters(spec);
  const usePolyCheck = spec.roomShape !== 'rect' || Boolean(spec.customFloorPolyMeters);

  let validRoomCells = 0;
  let coveredCells = 0;
  let overlapSumCells = 0;

  for (let iy = 0; iy < N; iy++) {
    const py = (iy + 0.5) * dy;
    for (let ix = 0; ix < N; ix++) {
      const px = (ix + 0.5) * dx;
      if (usePolyCheck && !isPointInPolygon({ x: px, y: py }, roomPoly)) {
        continue;
      }
      validRoomCells++;
      let hits = 0;
      for (const r of visibleRugs) {
        if (isPointInRugMeters(px, py, r, W, L, 0)) {
          hits++;
        }
      }
      if (hits > 0) {
        coveredCells++;
        overlapSumCells += hits;
      }
    }
  }

  const sampledRoomArea = validRoomCells * cellArea;
  const normScale = sampledRoomArea > 0 ? roomNetAreaM2 / sampledRoomArea : 1;
  const isDisjointInside = !hasOverflow && overlapSumCells === coveredCells;
  const rawCoveredM2 = isDisjointInside
    ? Math.min(roomNetAreaM2, soldAreaM2)
    : Math.min(roomNetAreaM2, soldAreaM2, coveredCells * cellArea * normScale);
  const coveredUnionAreaM2 = cleanGeom(rawCoveredM2);
  const rawHitAreaM2 = cleanGeom(overlapSumCells * cellArea * normScale);
  const overlapAreaM2 = isDisjointInside ? 0 : cleanGeom(Math.max(0, rawHitAreaM2 - coveredUnionAreaM2));
  const coveragePct = roomNetAreaM2 > 0 ? Math.min(100, cleanGeom((coveredUnionAreaM2 / roomNetAreaM2) * 100)) : 0;
  const remainingAreaM2 = cleanGeom(Math.max(0, roomNetAreaM2 - coveredUnionAreaM2));

  return {
    totalPieces,
    roomNetAreaM2,
    soldAreaM2,
    coveredUnionAreaM2,
    coveragePct,
    remainingAreaM2,
    overlapAreaM2,
    hasOverlap: overlapAreaM2 > 0.05,
    hasOverflow,
  };
}

/**
 * Pure pixel-buffer projective rectification + optional margin crop using inverse homography.
 * Maps normalized source quad [TL, TR, BR, BL] (with optional inner crop margins) onto a flat dstW x dstH RGBA buffer.
 */
export function warpRgbaProjective(
  srcRgba: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  quadNorm: [Point2D, Point2D, Point2D, Point2D],
  cropMargins: AreaRugCropMargins = DEFAULT_CROP_MARGINS,
): Uint8ClampedArray | null {
  if (srcW < 2 || srcH < 2 || dstW < 2 || dstH < 2) return null;

  const left = Math.max(0, Math.min(0.45, cropMargins.left));
  const right = Math.max(0, Math.min(0.45, cropMargins.right));
  const top = Math.max(0, Math.min(0.45, cropMargins.top));
  const bottom = Math.max(0, Math.min(0.45, cropMargins.bottom));

  // Homography mapping flat UV [0..1]^2 -> source pixel coordinates inside quadNorm
  const dstUvCorners: [Point2D, Point2D, Point2D, Point2D] = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const srcQuadPx: [Point2D, Point2D, Point2D, Point2D] = quadNorm.map((q) => ({
    x: q.x * (srcW - 1),
    y: q.y * (srcH - 1),
  })) as [Point2D, Point2D, Point2D, Point2D];

  const HuvToSrc = computeHomography(dstUvCorners, srcQuadPx);
  if (!HuvToSrc) return null;

  const out = new Uint8ClampedArray(dstW * dstH * 4);
  const uSpan = Math.max(0.05, 1 - left - right);
  const vSpan = Math.max(0.05, 1 - top - bottom);

  for (let y = 0; y < dstH; y++) {
    const v = top + (y / Math.max(1, dstH - 1)) * vSpan;
    for (let x = 0; x < dstW; x++) {
      const u = left + (x / Math.max(1, dstW - 1)) * uSpan;
      const sp = applyHomography(HuvToSrc, { x: u, y: v });
      const sx = Math.max(0, Math.min(srcW - 1.001, sp.x));
      const sy = Math.max(0, Math.min(srcH - 1.001, sp.y));

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(srcW - 1, x0 + 1);
      const y1 = Math.min(srcH - 1, y0 + 1);
      const fx = sx - x0;
      const fy = sy - y0;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const oIdx = (y * dstW + x) * 4;
      out[oIdx] = Math.round(srcRgba[i00] * w00 + srcRgba[i10] * w10 + srcRgba[i01] * w01 + srcRgba[i11] * w11);
      out[oIdx + 1] = Math.round(srcRgba[i00 + 1] * w00 + srcRgba[i10 + 1] * w10 + srcRgba[i01 + 1] * w01 + srcRgba[i11 + 1] * w11);
      out[oIdx + 2] = Math.round(srcRgba[i00 + 2] * w00 + srcRgba[i10 + 2] * w10 + srcRgba[i01 + 2] * w01 + srcRgba[i11 + 2] * w11);
      out[oIdx + 3] = Math.round(srcRgba[i00 + 3] * w00 + srcRgba[i10 + 3] * w10 + srcRgba[i01 + 3] * w01 + srcRgba[i11 + 3] * w11);
    }
  }

  return out;
}

/** Browser helper creating a flattened rectified HTMLCanvasElement from an image + quad + margins. */
export function rectifyImageToCanvas(
  img: HTMLImageElement,
  quadNorm?: [Point2D, Point2D, Point2D, Point2D],
  cropMargins?: AreaRugCropMargins,
  targetSize?: { width: number; height: number },
): HTMLCanvasElement | null {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (sw < 2 || sh < 2) return null;

  const isIdentityQuad =
    !quadNorm ||
    (Math.abs(quadNorm[0].x) < 1e-3 &&
      Math.abs(quadNorm[0].y) < 1e-3 &&
      Math.abs(quadNorm[1].x - 1) < 1e-3 &&
      Math.abs(quadNorm[1].y) < 1e-3 &&
      Math.abs(quadNorm[2].x - 1) < 1e-3 &&
      Math.abs(quadNorm[2].y - 1) < 1e-3 &&
      Math.abs(quadNorm[3].x) < 1e-3 &&
      Math.abs(quadNorm[3].y - 1) < 1e-3);

  const left = cropMargins?.left ?? 0;
  const right = cropMargins?.right ?? 0;
  const top = cropMargins?.top ?? 0;
  const bottom = cropMargins?.bottom ?? 0;
  const hasMargins = left > 1e-3 || right > 1e-3 || top > 1e-3 || bottom > 1e-3;

  // Fast native GPU drawImage path when no perspective warp is needed
  if (isIdentityQuad) {
    const sx = Math.round(left * sw);
    const sy = Math.round(top * sh);
    const cw = Math.max(2, Math.round((1 - left - right) * sw));
    const ch = Math.max(2, Math.round((1 - top - bottom) * sh));
    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(cw, ch));
    const outW = targetSize?.width ?? Math.max(16, Math.round(cw * scale));
    const outH = targetSize?.height ?? Math.max(16, Math.round(ch * scale));
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, sx, sy, cw, ch, 0, 0, outW, outH);
    return canvas;
  }

  // Downscale huge camera images slightly before CPU homography sampling to keep frame rate instantaneous
  const sampleMax = 900;
  const sampleScale = Math.min(1, sampleMax / Math.max(sw, sh));
  const wIn = Math.max(16, Math.round(sw * sampleScale));
  const hIn = Math.max(16, Math.round(sh * sampleScale));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = wIn;
  srcCanvas.height = hIn;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return null;
  srcCtx.drawImage(img, 0, 0, wIn, hIn);
  const srcData = srcCtx.getImageData(0, 0, wIn, hIn).data;

  // Estimate aspect of rectified quad in source pixel space
  const q = quadNorm!;
  const topW = Math.hypot((q[1].x - q[0].x) * sw, (q[1].y - q[0].y) * sh);
  const botW = Math.hypot((q[2].x - q[3].x) * sw, (q[2].y - q[3].y) * sh);
  const leftH = Math.hypot((q[3].x - q[0].x) * sw, (q[3].y - q[0].y) * sh);
  const rightH = Math.hypot((q[2].x - q[1].x) * sw, (q[2].y - q[1].y) * sh);
  const estW = Math.max(64, (topW + botW) / 2);
  const estH = Math.max(64, (leftH + rightH) / 2);
  const outScale = Math.min(1, 768 / Math.max(estW, estH));
  const outW = targetSize?.width ?? Math.max(32, Math.round(estW * (hasMargins ? 1 - left - right : 1) * outScale));
  const outH = targetSize?.height ?? Math.max(32, Math.round(estH * (hasMargins ? 1 - top - bottom : 1) * outScale));

  const warped = warpRgbaProjective(srcData, wIn, hIn, outW, outH, q, cropMargins ?? DEFAULT_CROP_MARGINS);
  if (!warped) return null;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return null;
  const imgData = new ImageData(new Uint8ClampedArray(warped), outW, outH);
  outCtx.putImageData(imgData, 0, 0);
  return outCanvas;
}
