import { Point2D } from '../../types';

export type Matrix3x3 = [
  number, number, number,
  number, number, number,
  number, number, number,
];

/**
 * Solves an 8x8 linear system (Gaussian elimination with partial pivoting)
 * to obtain the projective homography H mapping 4 source points to 4 destination points.
 */
export function computeHomography(
  src: [Point2D, Point2D, Point2D, Point2D],
  dst: [Point2D, Point2D, Point2D, Point2D],
): Matrix3x3 | null {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const { x: xs, y: ys } = src[i];
    const { x: xd, y: yd } = dst[i];
    A.push([xs, ys, 1, 0, 0, 0, -xd * xs, -xd * ys]);
    b.push(xd);
    A.push([0, 0, 0, xs, ys, 1, -yd * xs, -yd * ys]);
    b.push(yd);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) {
        pivot = row;
      }
    }
    if (Math.abs(A[pivot][col]) < 1e-10) return null;

    if (pivot !== col) {
      [A[col], A[pivot]] = [A[pivot], A[col]];
      [b[col], b[pivot]] = [b[pivot], b[col]];
    }

    const pivotVal = A[col][col];
    for (let row = col + 1; row < n; row++) {
      const factor = A[row][col] / pivotVal;
      for (let k = col; k < n; k++) {
        A[row][k] -= factor * A[col][k];
      }
      b[row] -= factor * b[col];
    }
  }

  const h = new Array<number>(8).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let sum = b[row];
    for (let k = row + 1; k < n; k++) {
      sum -= A[row][k] * h[k];
    }
    h[row] = sum / A[row][row];
  }

  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export function applyHomography(H: Matrix3x3, p: Point2D): Point2D {
  const denom = H[6] * p.x + H[7] * p.y + H[8];
  if (Math.abs(denom) < 1e-9) return { x: 0, y: 0 };
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) / denom,
    y: (H[3] * p.x + H[4] * p.y + H[5]) / denom,
  };
}

/** Computes the exact inverse of a 3x3 projective homography matrix. */
export function invertHomography(H: Matrix3x3): Matrix3x3 | null {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const Hc = -(a * f - c * d);
  const I = a * e - b * d;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const invDet = 1 / det;
  return [
    A * invDet, D * invDet, G * invDet,
    B * invDet, E * invDet, Hc * invDet,
    C * invDet, F * invDet, I * invDet,
  ];
}

export interface ExpandedUvBounds {
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
}

/**
 * Computes normalized UV bounds [uMin..uMax, vMin..vMax] extending past [0, 1]
 * so a repeating wall-to-wall floor texture covers 100% of floorPoly while
 * avoiding projective horizon singularities (H[6]*x + H[7]*y + H[8] <= 0.12).
 */
export function computeExpandedUvBounds(
  H: Matrix3x3,
  poly: Point2D[],
  texW: number,
  texH: number,
  maxExpand = 3.0,
): ExpandedUvBounds {
  const fallback: ExpandedUvBounds = { uMin: 0, uMax: 1, vMin: 0, vMax: 1 };
  const Hinv = invertHomography(H);
  if (!Hinv || poly.length < 3 || texW <= 0 || texH <= 0) return fallback;

  let uMin = 0;
  let uMax = 1;
  let vMin = 0;
  let vMax = 1;

  for (const pt of poly) {
    const denom = Hinv[6] * pt.x + Hinv[7] * pt.y + Hinv[8];
    if (Math.abs(denom) < 1e-6) continue;
    const sx = (Hinv[0] * pt.x + Hinv[1] * pt.y + Hinv[2]) / denom;
    const sy = (Hinv[3] * pt.x + Hinv[4] * pt.y + Hinv[5]) / denom;
    const u = sx / texW;
    const v = sy / texH;
    if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
  }

  // Clamp expansion so pathological polygons can never hang triangle rasterization
  uMin = Math.max(-maxExpand, uMin - 0.08);
  uMax = Math.min(1 + maxExpand, uMax + 0.08);
  vMin = Math.max(-maxExpand, vMin - 0.05);
  vMax = Math.min(1 + maxExpand, vMax + 0.08);

  // Pull vMin toward 0 until the forward homography stays safely in front of the horizon
  const minW = 0.14;
  const checkCornersSafe = (u0: number, u1: number, v0: number, v1: number) => {
    const corners: [number, number][] = [
      [u0, v0],
      [u1, v0],
      [u0, v1],
      [u1, v1],
    ];
    for (const [uc, vc] of corners) {
      const w = H[6] * (uc * texW) + H[7] * (vc * texH) + H[8];
      if (w < minW) return false;
    }
    return true;
  };

  let guard = 0;
  while (vMin < 0 && !checkCornersSafe(uMin, uMax, vMin, vMax) && guard < 40) {
    vMin = vMin * 0.72;
    if (Math.abs(vMin) < 0.02) vMin = 0;
    guard++;
  }
  guard = 0;
  while (uMin < 0 && !checkCornersSafe(uMin, uMax, vMin, vMax) && guard < 30) {
    uMin = uMin * 0.78;
    if (Math.abs(uMin) < 0.02) uMin = 0;
    guard++;
  }
  guard = 0;
  while (uMax > 1 && !checkCornersSafe(uMin, uMax, vMin, vMax) && guard < 30) {
    uMax = 1 + (uMax - 1) * 0.78;
    if (Math.abs(uMax - 1) < 0.02) uMax = 1;
    guard++;
  }

  return { uMin, uMax, vMin, vMax };
}

/** Finds the closest edge segment of a closed polygon to a scene point. */
export function findClosestPolygonEdge(
  poly: Point2D[],
  pt: Point2D,
): { edgeIndex: number; point: Point2D; distance: number } {
  let bestIdx = 0;
  let bestDist = Infinity;
  let bestPt: Point2D = { ...pt };

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const lenSq = vx * vx + vy * vy || 1;
    const t = Math.max(0.05, Math.min(0.95, ((pt.x - a.x) * vx + (pt.y - a.y) * vy) / lenSq));
    const proj = { x: a.x + vx * t, y: a.y + vy * t };
    const dist = Math.hypot(pt.x - proj.x, pt.y - proj.y);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
      bestPt = { x: Math.round(proj.x), y: Math.round(proj.y) };
    }
  }
  return { edgeIndex: bestIdx, point: bestPt, distance: bestDist };
}

/** Inserts a new vertex on the closest edge segment of a closed polygon. */
export function insertPointOnClosestEdge(poly: Point2D[], pt: Point2D): Point2D[] {
  if (poly.length < 2) return [...poly, { x: Math.round(pt.x), y: Math.round(pt.y) }];
  const { edgeIndex } = findClosestPolygonEdge(poly, pt);
  const next = [...poly];
  next.splice(edgeIndex + 1, 0, { x: Math.round(pt.x), y: Math.round(pt.y) });
  return next;
}

export function polygonSignedArea(poly: Point2D[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

function orient2D(a: Point2D, b: Point2D, c: Point2D): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a: Point2D, b: Point2D, p: Point2D, eps = 1e-6): boolean {
  return (
    p.x >= Math.min(a.x, b.x) - eps &&
    p.x <= Math.max(a.x, b.x) + eps &&
    p.y >= Math.min(a.y, b.y) - eps &&
    p.y <= Math.max(a.y, b.y) + eps
  );
}

/** Returns true if closed segments AB and CD intersect (including collinear overlap). */
export function segmentsIntersect(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const o1 = orient2D(a, b, c);
  const o2 = orient2D(a, b, d);
  const o3 = orient2D(c, d, a);
  const o4 = orient2D(c, d, b);

  if (((o1 > 1e-6 && o2 < -1e-6) || (o1 < -1e-6 && o2 > 1e-6)) &&
      ((o3 > 1e-6 && o4 < -1e-6) || (o3 < -1e-6 && o4 > 1e-6))) {
    return true;
  }

  if (Math.abs(o1) <= 1e-6 && onSegment(a, b, c)) return true;
  if (Math.abs(o2) <= 1e-6 && onSegment(a, b, d)) return true;
  if (Math.abs(o3) <= 1e-6 && onSegment(c, d, a)) return true;
  if (Math.abs(o4) <= 1e-6 && onSegment(c, d, b)) return true;
  return false;
}

/**
 * Checks whether a polygon is geometrically valid and non-self-intersecting.
 * Concave simple polygons (such as L-shape rooms) ARE permitted, whereas
 * duplicate/collapsed vertices, zero-area polygons, and edge crossings are rejected.
 */
export function isSimplePolygon(poly: Point2D[], minArea = 200, minEdgeLen = 4): boolean {
  if (!Array.isArray(poly) || poly.length < 3) return false;
  for (const pt of poly) {
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return false;
  }
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    if (Math.hypot(b.x - a.x, b.y - a.y) < minEdgeLen) return false;
  }
  if (Math.abs(polygonSignedArea(poly)) <= minArea) return false;

  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      // Skip shared endpoint between edge 0 and edge n-1
      if (i === 0 && j === n - 1) continue;
      const c = poly[j];
      const d = poly[(j + 1) % n];
      if (segmentsIntersect(a, b, c, d)) return false;
    }
  }
  return true;
}

const UNIT_QUAD_SRC: [Point2D, Point2D, Point2D, Point2D] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

/**
 * Validates a 4-point perspective quad:
 * - Finite coordinates & minimum edge length >= 8 px
 * - Strictly convex with no collinear triplets
 * - Meaningful non-degenerate area (>= 500 px²)
 * - Non-self-intersecting, invertible homography, and safe horizon denominators
 */
export function isValidQuad(quad: Point2D[]): boolean {
  if (!Array.isArray(quad) || quad.length !== 4) return false;
  for (const pt of quad) {
    if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return false;
  }
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 8) return false;
  }
  if (Math.abs(polygonSignedArea(quad)) < 500) return false;

  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const c = quad[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-1) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }

  // Verify non-singular projective homography and no horizon inversion across unit quad corners
  const H = computeHomography(UNIT_QUAD_SRC, [quad[0], quad[1], quad[2], quad[3]]);
  if (!H) return false;
  const Hinv = invertHomography(H);
  if (!Hinv) return false;
  for (const uc of UNIT_QUAD_SRC) {
    const denom = H[6] * uc.x + H[7] * uc.y + H[8];
    if (!Number.isFinite(denom) || denom < 0.05) return false;
  }
  return true;
}

/** Ensures a polygon has >= 3 distinct vertices, meaningful area, and zero self-intersections. */
export function isValidPolygon(poly: Point2D[]): boolean {
  return isSimplePolygon(poly, 200, 4);
}

/**
 * Exact viewport-to-scene transform accounting for contain/cover aspect ratio,
 * zoom, pan, and device/CSS sizing — completely independent of RTL direction.
 */
export interface ViewportTransform {
  canvasCssW: number;
  canvasCssH: number;
  sceneW: number;
  sceneH: number;
  zoom: number;
  panX: number;
  panY: number;
}

export function getFitScale(vt: ViewportTransform): number {
  return Math.min(vt.canvasCssW / vt.sceneW, vt.canvasCssH / vt.sceneH);
}

export function screenToScene(screenX: number, screenY: number, vt: ViewportTransform): Point2D {
  const baseScale = getFitScale(vt);
  const totalScale = baseScale * vt.zoom;
  const cx = vt.canvasCssW / 2;
  const cy = vt.canvasCssH / 2;
  return {
    x: (screenX - cx - vt.panX) / totalScale + vt.sceneW / 2,
    y: (screenY - cy - vt.panY) / totalScale + vt.sceneH / 2,
  };
}

export function sceneToScreen(sceneX: number, sceneY: number, vt: ViewportTransform): Point2D {
  const baseScale = getFitScale(vt);
  const totalScale = baseScale * vt.zoom;
  const cx = vt.canvasCssW / 2;
  const cy = vt.canvasCssH / 2;
  return {
    x: (sceneX - vt.sceneW / 2) * totalScale + cx + vt.panX,
    y: (sceneY - vt.sceneH / 2) * totalScale + cy + vt.panY,
  };
}

export function isPointInPolygon(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export type PerspectiveQuad = [Point2D, Point2D, Point2D, Point2D];

export interface PerspectiveHandle {
  index: number; // 0..3 corners (TL, TR, BR, BL), 4..7 edge midpoints (Top, Right, Bottom, Left)
  kind: 'corner' | 'edge';
  point: Point2D;
}

const QUAD_EDGE_PAIRS: Record<number, [number, number]> = {
  4: [0, 1], // Top edge
  5: [1, 2], // Right edge
  6: [2, 3], // Bottom edge
  7: [3, 0], // Left edge
};

/**
 * Returns the 8 perspective control handles derived from the 4-corner quad:
 * - Indices 0..3: the 4 corners (TL, TR, BR, BL)
 * - Indices 4..7: the 4 edge midpoints (Top, Right, Bottom, Left)
 */
export function getPerspectiveHandles(quad: PerspectiveQuad): PerspectiveHandle[] {
  const corners: PerspectiveHandle[] = quad.map((pt, index) => ({
    index,
    kind: 'corner',
    point: { x: pt.x, y: pt.y },
  }));

  const midpoints: PerspectiveHandle[] = [4, 5, 6, 7].map((index) => {
    const [a, b] = QUAD_EDGE_PAIRS[index];
    return {
      index,
      kind: 'edge',
      point: {
        x: (quad[a].x + quad[b].x) / 2,
        y: (quad[a].y + quad[b].y) / 2,
      },
    };
  });

  return [...corners, ...midpoints];
}

/** Clamps a handle marker slightly inside the scene canvas so off-edge handles stay visible & draggable. */
export function clampHandlePoint(
  pt: Point2D,
  sceneW: number,
  sceneH: number,
  margin = 16,
): Point2D {
  return {
    x: Math.max(margin, Math.min(sceneW - margin, pt.x)),
    y: Math.max(margin, Math.min(sceneH - margin, pt.y)),
  };
}

/** Hit-tests all 8 perspective handles, giving slight priority to corners on overlap. */
export function hitTestPerspectiveHandle(
  quad: PerspectiveQuad,
  pt: Point2D,
  hitRadius: number,
  visibleBounds?: { sceneW: number; sceneH: number; margin?: number },
): number {
  const handles = getPerspectiveHandles(quad);
  let bestIdx = -1;
  let bestScore = Infinity;
  for (const h of handles) {
    const target = visibleBounds
      ? clampHandlePoint(h.point, visibleBounds.sceneW, visibleBounds.sceneH, visibleBounds.margin ?? 16)
      : h.point;
    const d = Math.hypot(target.x - pt.x, target.y - pt.y);
    if (d <= hitRadius) {
      const score = h.kind === 'corner' ? d - 2 : d;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = h.index;
      }
    }
  }
  return bestIdx;
}

/**
 * Applies a drag delta from startQuad for any of the 8 perspective handles:
 * - 0..3 moves the single corner
 * - 4..7 translates both endpoints of that edge together
 */
export function applyPerspectiveHandleDrag(
  startQuad: PerspectiveQuad,
  handleIndex: number,
  dx: number,
  dy: number,
  bounds: { minX?: number; maxX: number; minY?: number; maxY: number },
): PerspectiveQuad {
  const minX = bounds.minX ?? -220;
  const minY = bounds.minY ?? 80;
  const clamp = (p: Point2D): Point2D => ({
    x: Math.round(Math.max(minX, Math.min(bounds.maxX, p.x))),
    y: Math.round(Math.max(minY, Math.min(bounds.maxY, p.y))),
  });

  const next: PerspectiveQuad = [
    { ...startQuad[0] },
    { ...startQuad[1] },
    { ...startQuad[2] },
    { ...startQuad[3] },
  ];

  if (handleIndex >= 0 && handleIndex <= 3) {
    next[handleIndex] = clamp({
      x: startQuad[handleIndex].x + dx,
      y: startQuad[handleIndex].y + dy,
    });
    return next;
  }

  const pair = QUAD_EDGE_PAIRS[handleIndex];
  if (pair) {
    const [a, b] = pair;
    next[a] = clamp({ x: startQuad[a].x + dx, y: startQuad[a].y + dy });
    next[b] = clamp({ x: startQuad[b].x + dx, y: startQuad[b].y + dy });
  }
  return next;
}

/**
 * Applies a handle drag and validates the resulting quad with `isValidQuad`.
 * If invalid (concave, collinear, self-intersecting, or degenerate), returns `startQuad` with `valid: false`.
 */
export function applyValidatedPerspectiveHandleDrag(
  startQuad: PerspectiveQuad,
  handleIndex: number,
  dx: number,
  dy: number,
  bounds: { minX?: number; maxX: number; minY?: number; maxY: number },
): { quad: PerspectiveQuad; valid: boolean } {
  const candidate = applyPerspectiveHandleDrag(startQuad, handleIndex, dx, dy, bounds);
  if (!isValidQuad(candidate)) {
    return { quad: startQuad, valid: false };
  }
  return { quad: candidate, valid: true };
}

/** Normalizes any angle in degrees into (-180, 180]. */
export function normalizeAngleDeg(deg: number): number {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a === -180) a = 180;
  return Math.round(a);
}

export interface PropTransformMetrics {
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  rotation: number;
  yawDeg?: number;
}

/** Transforms a scene point into a prop's unrotated local frame centered at (0, 0). */
export function sceneToPropLocal(prop: PropTransformMetrics, pt: Point2D): Point2D {
  const dw = prop.width * prop.scale;
  const dh = prop.height * prop.scale;
  const cx = prop.x + dw / 2;
  const cy = prop.y + dh / 2;
  const rad = (-prop.rotation * Math.PI) / 180;
  const dx = pt.x - cx;
  const dy = pt.y - cy;
  return {
    x: dx * Math.cos(rad) - dy * Math.sin(rad),
    y: dx * Math.sin(rad) + dy * Math.cos(rad),
  };
}

/** Transforms a point from prop-local centered coordinates back into scene space. */
export function propLocalToScene(prop: PropTransformMetrics, local: Point2D): Point2D {
  const dw = prop.width * prop.scale;
  const dh = prop.height * prop.scale;
  const cx = prop.x + dw / 2;
  const cy = prop.y + dh / 2;
  const rad = (prop.rotation * Math.PI) / 180;
  return {
    x: cx + local.x * Math.cos(rad) - local.y * Math.sin(rad),
    y: cy + local.x * Math.sin(rad) + local.y * Math.cos(rad),
  };
}

/** Exact oriented bounding-box (OBB) hit test accounting for rotation and scale. */
export function isPointInRotatedProp(prop: PropTransformMetrics, pt: Point2D, pad = 6): boolean {
  const local = sceneToPropLocal(prop, pt);
  const hw = (prop.width * prop.scale) / 2 + pad;
  const hh = (prop.height * prop.scale) / 2 + pad;
  return Math.abs(local.x) <= hw && Math.abs(local.y) <= hh;
}

/** Returns exact scene-space coordinates for a prop's rotate knob, scale handle, and center. */
export function getPropHandlePositions(
  prop: PropTransformMetrics,
  zoom = 1,
): { center: Point2D; rotate: Point2D; scale: Point2D } {
  const dw = prop.width * prop.scale;
  const dh = prop.height * prop.scale;
  const invZ = 1 / Math.max(0.5, zoom);
  const stem = 32 * invZ;
  return {
    center: { x: prop.x + dw / 2, y: prop.y + dh / 2 },
    rotate: propLocalToScene(prop, { x: 0, y: -dh / 2 - stem }),
    scale: propLocalToScene(prop, { x: dw / 2 + 4, y: dh / 2 + 4 }),
  };
}


