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

/** Validates a 4-point perspective quad has non-degenerate area and is convex. */
export function isValidQuad(quad: Point2D[]): boolean {
  if (quad.length !== 4) return false;
  if (Math.abs(polygonSignedArea(quad)) < 500) return false;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const c = quad[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-3) continue;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/** Ensures a polygon has >= 3 distinct vertices and meaningful area. */
export function isValidPolygon(poly: Point2D[]): boolean {
  return poly.length >= 3 && Math.abs(polygonSignedArea(poly)) > 200;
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
