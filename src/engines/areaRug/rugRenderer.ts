import {
  AreaRugCropMargins,
  AreaRugLayoutState,
  AreaRugShape,
  MaterialLayerConfig,
  Point2D,
  StudioAreaRugItem,
  StudioState,
  StudioTool,
} from '../../types';
import { SCENE_CANVAS_HEIGHT, SCENE_CANVAS_WIDTH } from '../../data/seed';
import { applyHomography, computeHomography } from '../visualization/homography';
import {
  checkRugInsideFloorAndClear,
  computeCoverageUnionStats,
  DEFAULT_CROP_MARGINS,
  getRoomBoundaryPolygonMeters,
  getRugFootprintCornersMeters,
  getRugSceneQuad,
  rectifyImageToCanvas,
  RoomFloorMeterSpec,
} from './rugGeometry';
import { resolveEffectiveAreaRugLayout } from './rugPlacement';

export interface AreaRugRenderResources {
  textureA: HTMLImageElement | null;
  textureB: HTMLImageElement | null;
  rugImages?: Map<string, HTMLImageElement>;
}

export interface AreaRugRenderOptions {
  cleanExport?: boolean;
  activeTool: StudioTool;
  zoom: number;
  selectedRugId?: string | null;
  hoveredHandle?: { type: 'move' | 'resize' | 'rotate' | 'quad'; index?: number } | null;
}

export interface RugResizeHandleTarget {
  index: number; // 0..3 corners (TL, TR, BR, BL), 4..7 edge midpoints (T, R, B, L)
  kind: 'corner' | 'edge';
  point: Point2D;
}

export interface RugHandlePositions {
  corners: [Point2D, Point2D, Point2D, Point2D];
  resizeHandles: RugResizeHandleTarget[];
  topMid: Point2D;
  rotateKnob: Point2D;
  center: Point2D;
}

// Lightweight LRU cache so rectified/cropped canvases don't recompute on every mouse-move frame
const rectifiedCache = new Map<string, HTMLCanvasElement>();

function makeRectifyCacheKey(
  img: HTMLImageElement,
  quad?: [Point2D, Point2D, Point2D, Point2D],
  margins?: AreaRugCropMargins,
): string {
  const qStr = quad
    ? quad.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(';')
    : 'id';
  const m = margins ?? DEFAULT_CROP_MARGINS;
  const mStr = `${m.top.toFixed(3)},${m.right.toFixed(3)},${m.bottom.toFixed(3)},${m.left.toFixed(3)}`;
  return `${img.src.slice(0, 120)}:${img.naturalWidth}x${img.naturalHeight}:${qStr}:${mStr}`;
}

function getCachedRectifiedSource(
  img: HTMLImageElement,
  quad?: [Point2D, Point2D, Point2D, Point2D],
  margins?: AreaRugCropMargins,
): HTMLCanvasElement | HTMLImageElement {
  const isDefaultQuad =
    !quad ||
    (Math.abs(quad[0].x) < 1e-3 &&
      Math.abs(quad[0].y) < 1e-3 &&
      Math.abs(quad[1].x - 1) < 1e-3 &&
      Math.abs(quad[1].y) < 1e-3 &&
      Math.abs(quad[2].x - 1) < 1e-3 &&
      Math.abs(quad[2].y - 1) < 1e-3 &&
      Math.abs(quad[3].x) < 1e-3 &&
      Math.abs(quad[3].y - 1) < 1e-3);
  const hasMargins =
    Boolean(margins) &&
    ((margins?.top ?? 0) > 1e-3 ||
      (margins?.right ?? 0) > 1e-3 ||
      (margins?.bottom ?? 0) > 1e-3 ||
      (margins?.left ?? 0) > 1e-3);

  if (isDefaultQuad && !hasMargins) {
    return img;
  }

  const key = makeRectifyCacheKey(img, quad, margins);
  const cached = rectifiedCache.get(key);
  if (cached) return cached;

  const built = rectifyImageToCanvas(img, quad, margins);
  if (!built) return img;

  if (rectifiedCache.size > 40) {
    const oldest = rectifiedCache.keys().next().value;
    if (oldest) rectifiedCache.delete(oldest);
  }
  rectifiedCache.set(key, built);
  return built;
}

export function resolveRugImageElement(
  rug: Pick<StudioAreaRugItem, 'textureUrl'>,
  side: 'A' | 'B',
  layer: MaterialLayerConfig,
  resources: AreaRugRenderResources,
): HTMLImageElement | null {
  const fromMap = resources.rugImages?.get(rug.textureUrl);
  if (fromMap && (fromMap.naturalWidth || fromMap.width) > 0) {
    return fromMap;
  }
  if (rug.textureUrl === layer.textureUrl) {
    const sideImg = side === 'A' ? resources.textureA : resources.textureB;
    if (sideImg && (sideImg.naturalWidth || sideImg.width) > 0) return sideImg;
  }
  if (resources.textureA && resources.textureA.src === rug.textureUrl) return resources.textureA;
  if (resources.textureB && resources.textureB.src === rug.textureUrl) return resources.textureB;
  return side === 'A' ? resources.textureA : resources.textureB;
}

function buildRugShapePath(
  ctx: CanvasRenderingContext2D,
  shape: AreaRugShape,
  w: number,
  h: number,
  topPad = 0,
  botPad = 0,
): void {
  const bodyH = Math.max(4, h - topPad - botPad);
  ctx.beginPath();
  if (shape === 'round') {
    const r = Math.min(w, bodyH) / 2;
    ctx.arc(w / 2, topPad + bodyH / 2, r, 0, Math.PI * 2);
  } else if (shape === 'oval') {
    ctx.ellipse(w / 2, topPad + bodyH / 2, w / 2, bodyH / 2, 0, 0, Math.PI * 2);
  } else {
    ctx.rect(0, topPad, w, bodyH);
  }
}

/**
 * Generates an unclipped, NON-REPEATING flat local canvas for ONE whole area rug piece.
 * Never uses `ctx.createPattern(..., 'repeat')` and never adds a gold/yellow border.
 */
function buildSingleRugFlatCanvas(
  img: HTMLImageElement | null,
  rug: StudioAreaRugItem,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  const effW = Math.max(0.2, rug.shape === 'round' || rug.shape === 'square' ? rug.lengthM : rug.widthM);
  const effL = Math.max(0.2, rug.lengthM);
  const maxTexDim = 896;
  const aspect = effW / effL;
  const outW = aspect >= 1 ? maxTexDim : Math.max(128, Math.round(maxTexDim * aspect));
  const outH = aspect >= 1 ? Math.max(128, Math.round(maxTexDim / aspect)) : maxTexDim;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const fringePx = rug.fringeEnabled && rug.shape !== 'round' && rug.shape !== 'oval' && rug.shape !== 'free_alpha'
    ? Math.max(8, Math.round(outH * 0.035))
    : 0;

  ctx.save();

  // Optional woven fringe strands at top and bottom ends inside local plane
  if (fringePx > 0) {
    const step = Math.max(5, Math.round(outW / 95));
    ctx.strokeStyle = 'rgba(226, 218, 198, 0.88)';
    ctx.lineWidth = Math.max(1.5, step * 0.35);
    for (let x = step * 0.5; x < outW; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, fringePx + 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x, outH - fringePx - 2);
      ctx.lineTo(x, outH);
      ctx.stroke();
    }
  }

  if (rug.shape !== 'free_alpha') {
    buildRugShapePath(ctx, rug.shape, outW, outH, fringePx, fringePx);
    ctx.clip();
  }

  if (img && (img.naturalWidth || img.width) > 0) {
    const source = getCachedRectifiedSource(img, rug.rectifyQuad, rug.cropMargins);
    ctx.drawImage(source, 0, fringePx, outW, Math.max(4, outH - fringePx * 2));
  } else {
    // Clean neutral woven fallback while image finishes loading
    const grad = ctx.createLinearGradient(0, 0, outW, outH);
    grad.addColorStop(0, '#334155');
    grad.addColorStop(0.5, '#1E293B');
    grad.addColorStop(1, '#334155');
    ctx.fillStyle = grad;
    ctx.fillRect(0, fringePx, outW, Math.max(4, outH - fringePx * 2));
  }

  // Subtle realistic pile sheen gradient when configured (respecting neutralColorPreview)
  if (!rug.neutralColorPreview && rug.pileSheen > 0.02 && rug.shape !== 'free_alpha') {
    const sheen = ctx.createLinearGradient(0, 0, outW * 0.8, outH);
    sheen.addColorStop(0, `rgba(255, 255, 255, ${(rug.pileSheen * 0.14).toFixed(3)})`);
    sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(1, `rgba(0, 0, 0, ${(rug.pileSheen * 0.12).toFixed(3)})`);
    ctx.fillStyle = sheen;
    ctx.fillRect(0, fringePx, outW, Math.max(4, outH - fringePx * 2));
  }

  // Subtle physical wool serging / thickness bevel (NOT a bright gold frame)
  if (rug.shape !== 'free_alpha' && rug.thicknessMm > 0) {
    const edgeAlpha = Math.min(0.42, 0.12 + rug.thicknessMm * 0.012);
    ctx.strokeStyle = `rgba(10, 15, 28, ${edgeAlpha.toFixed(3)})`;
    ctx.lineWidth = Math.min(6, Math.max(2, rug.thicknessMm * 0.25));
    buildRugShapePath(ctx, rug.shape, outW, outH, fringePx, fringePx);
    ctx.stroke();
  }

  ctx.restore();
  return canvas;
}

function drawProjectedTriangle(
  ctx: CanvasRenderingContext2D,
  surface: HTMLCanvasElement,
  p0: Point2D, p1: Point2D, p2: Point2D,
  uv0: Point2D, uv1: Point2D, uv2: Point2D,
): void {
  const det =
    uv0.x * (uv1.y - uv2.y) +
    uv1.x * (uv2.y - uv0.y) +
    uv2.x * (uv0.y - uv1.y);
  if (Math.abs(det) < 1e-6) return;

  const cx = (p0.x + p1.x + p2.x) / 3;
  const cy = (p0.y + p1.y + p2.y) / 3;
  const expand = (p: Point2D) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / len) * 0.8, y: p.y + (dy / len) * 0.8 };
  };
  const ep0 = expand(p0);
  const ep1 = expand(p1);
  const ep2 = expand(p2);

  const a = (p0.x * (uv1.y - uv2.y) + p1.x * (uv2.y - uv0.y) + p2.x * (uv0.y - uv1.y)) / det;
  const c = (uv0.x * (p1.x - p2.x) + uv1.x * (p2.x - p0.x) + uv2.x * (p0.x - p1.x)) / det;
  const e =
    (p0.x * (uv1.x * uv2.y - uv2.x * uv1.y) +
      p1.x * (uv2.x * uv0.y - uv0.x * uv2.y) +
      p2.x * (uv0.x * uv1.y - uv1.x * uv0.y)) /
    det;

  const b = (p0.y * (uv1.y - uv2.y) + p1.y * (uv2.y - uv0.y) + p2.y * (uv0.y - uv1.y)) / det;
  const d = (uv0.x * (p1.y - p2.y) + uv1.x * (p2.y - p0.y) + uv2.x * (p0.y - p1.y)) / det;
  const f =
    (p0.y * (uv1.x * uv2.y - uv2.x * uv1.y) +
      p1.y * (uv2.x * uv0.y - uv0.x * uv2.y) +
      p2.y * (uv0.x * uv1.y - uv1.x * uv0.y)) /
    det;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ep0.x, ep0.y);
  ctx.lineTo(ep1.x, ep1.y);
  ctx.lineTo(ep2.x, ep2.y);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(surface, 0, 0, surface.width, surface.height);
  ctx.restore();
}

function traceProjectedFootprintShape(
  ctx: CanvasRenderingContext2D,
  H: ReturnType<typeof computeHomography>,
  w: number,
  h: number,
  shape: AreaRugShape,
  yOffsetPx = 0,
): void {
  if (!H) return;
  ctx.beginPath();
  if (shape === 'round' || shape === 'oval') {
    const steps = 36;
    for (let i = 0; i <= steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      const sx = w * 0.5 + Math.cos(ang) * (w * 0.5);
      const sy = h * 0.5 + Math.sin(ang) * (h * 0.5);
      const pt = applyHomography(H, { x: sx, y: sy });
      if (i === 0) ctx.moveTo(pt.x, pt.y + yOffsetPx);
      else ctx.lineTo(pt.x, pt.y + yOffsetPx);
    }
    ctx.closePath();
    return;
  }
  const c0 = applyHomography(H, { x: 0, y: 0 });
  const c1 = applyHomography(H, { x: w, y: 0 });
  const c2 = applyHomography(H, { x: w, y: h });
  const c3 = applyHomography(H, { x: 0, y: h });
  ctx.moveTo(c0.x, c0.y + yOffsetPx);
  ctx.lineTo(c1.x, c1.y + yOffsetPx);
  ctx.lineTo(c2.x, c2.y + yOffsetPx);
  ctx.lineTo(c3.x, c3.y + yOffsetPx);
  ctx.closePath();
}

/**
 * Renders one or more non-repeating area rugs accurately onto the perspective floor plane.
 * Respects `floorPoly` clipping so furniture (`StudioProp`) and foreground `maskImage` naturally sit above the rug.
 */
export function drawAreaRugPerspectiveLayer(
  ctx: CanvasRenderingContext2D,
  state: StudioState,
  side: 'A' | 'B',
  layer: MaterialLayerConfig,
  resources: AreaRugRenderResources,
  options: AreaRugRenderOptions,
): void {
  if (layer.layingMode === 'blank' || state.floorPoly.length < 3) return;

  const baseLayout = resolveEffectiveAreaRugLayout(state);
  let rugsToDraw: StudioAreaRugItem[];
  if (side === 'B') {
    const primary = baseLayout.rugs[0];
    rugsToDraw = primary
      ? [
          {
            ...primary,
            id: 'rug-side-b',
            textureUrl: layer.textureUrl,
            catalogItemId: layer.catalogItemId,
            name: layer.name,
            lengthM: layer.rugLengthM ?? primary.lengthM,
            widthM: layer.rugWidthM ?? primary.widthM,
            shape: layer.rugShape ?? primary.shape,
            visible: true,
          },
        ]
      : [];
  } else {
    const sorted = [...baseLayout.rugs]
      .filter((r) => r.visible !== false)
      .sort((a, b) => a.zIndex - b.zIndex);
    rugsToDraw = baseLayout.mode === 'single' ? sorted.slice(0, 1) : sorted;
  }

  if (rugsToDraw.length === 0) return;

  ctx.save();
  // Clip cleanly to floor polygon so rugs never cover walls or foreground structures
  ctx.beginPath();
  state.floorPoly.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.closePath();
  ctx.clip();

  for (const rug of rugsToDraw) {
    const rugSceneQuad = getRugSceneQuad(
      rug,
      state.perspectiveQuad,
      state.roomWidthM,
      state.roomLengthM,
      layer.perspectiveDepth,
    );
    if (!rugSceneQuad) continue;

    const img = resolveRugImageElement(rug, side, layer, resources);
    const flatSurface = buildSingleRugFlatCanvas(img, rug);
    if (!flatSurface) continue;

    const sw = flatSurface.width;
    const sh = flatSurface.height;
    const srcCorners: [Point2D, Point2D, Point2D, Point2D] = [
      { x: 0, y: 0 },
      { x: sw, y: 0 },
      { x: sw, y: sh },
      { x: 0, y: sh },
    ];
    const H = computeHomography(srcCorners, rugSceneQuad);
    if (!H) continue;

    // 1. Directional contact shadow & thickness drop under the rug
    if (rug.shadowIntensity > 0.02 && rug.shape !== 'free_alpha') {
      ctx.save();
      const shadowOffset = Math.max(2, Math.min(9, rug.thicknessMm * 0.35));
      ctx.shadowColor = `rgba(2, 6, 23, ${Math.min(0.68, rug.shadowIntensity * 0.65).toFixed(3)})`;
      ctx.shadowBlur = Math.max(4, rug.shadowSoftness * 22);
      ctx.shadowOffsetY = shadowOffset;
      ctx.fillStyle = `rgba(2, 6, 23, ${Math.min(0.32, rug.shadowIntensity * 0.25).toFixed(3)})`;
      traceProjectedFootprintShape(ctx, H, sw, sh, rug.shape, 1);
      ctx.fill();
      ctx.restore();
    }

    // 2. Projective 10x10 textured triangle mesh (1 whole design, zero pattern repeat)
    ctx.save();
    ctx.globalAlpha = layer.opacity;
    ctx.globalCompositeOperation = 'source-over';

    const gridN = 10;
    const pts: Point2D[][] = [];
    const uvs: Point2D[][] = [];
    for (let r = 0; r <= gridN; r++) {
      const sy = (r / gridN) * sh;
      pts[r] = [];
      uvs[r] = [];
      for (let c = 0; c <= gridN; c++) {
        const sx = (c / gridN) * sw;
        pts[r][c] = applyHomography(H, { x: sx, y: sy });
        uvs[r][c] = { x: sx, y: sy };
      }
    }

    for (let r = 0; r < gridN; r++) {
      for (let c = 0; c < gridN; c++) {
        drawProjectedTriangle(
          ctx,
          flatSurface,
          pts[r][c],
          pts[r][c + 1],
          pts[r + 1][c + 1],
          uvs[r][c],
          uvs[r][c + 1],
          uvs[r + 1][c + 1],
        );
        drawProjectedTriangle(
          ctx,
          flatSurface,
          pts[r][c],
          pts[r + 1][c + 1],
          pts[r + 1][c],
          uvs[r][c],
          uvs[r + 1][c + 1],
          uvs[r + 1][c],
        );
      }
    }

    // 3. Optional room lighting integration (never alters neutral color preview mode)
    if (!rug.neutralColorPreview && rug.blendWithRoomLighting > 0.02 && rug.shape !== 'free_alpha') {
      const topY = Math.min(...rugSceneQuad.map((p) => p.y));
      const botY = Math.max(...rugSceneQuad.map((p) => p.y));
      if (botY > topY + 4) {
        ctx.save();
        traceProjectedFootprintShape(ctx, H, sw, sh, rug.shape, 0);
        ctx.clip();
        const strength = Math.min(0.45, rug.blendWithRoomLighting * (0.28 + layer.shadowStrength * 0.25));
        const grad = ctx.createLinearGradient(0, topY, 0, botY);
        grad.addColorStop(0, `rgba(0, 0, 0, ${(strength * 0.85).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(0, 0, 0, ${(strength * 0.16).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, topY - 4, SCENE_CANVAS_WIDTH, botY - topY + 8);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  ctx.restore();
}

/**
 * Computes exact scene-space handles (4 corners, 4 edge midpoints, rotation knob, center)
 * for direct manipulation of the selected area rug in the Studio canvas.
 */
export function getRugCanvasHandlePositions(
  rug: StudioAreaRugItem,
  perspectiveQuad: [Point2D, Point2D, Point2D, Point2D],
  roomWidthM: number,
  roomLengthM: number,
  perspectiveDepth = 1,
  zoom = 1,
): RugHandlePositions | null {
  const quad = getRugSceneQuad(rug, perspectiveQuad, roomWidthM, roomLengthM, perspectiveDepth);
  if (!quad) return null;

  const [tl, tr, br, bl] = quad;
  const topMid = { x: (tl.x + tr.x) / 2, y: (tl.y + tr.y) / 2 };
  const rightMid = { x: (tr.x + br.x) / 2, y: (tr.y + br.y) / 2 };
  const botMid = { x: (br.x + bl.x) / 2, y: (br.y + bl.y) / 2 };
  const leftMid = { x: (bl.x + tl.x) / 2, y: (bl.y + tl.y) / 2 };
  const center = {
    x: (tl.x + tr.x + br.x + bl.x) / 4,
    y: (tl.y + tr.y + br.y + bl.y) / 4,
  };

  // Outward normal away from rug center through top midpoint
  const vx = topMid.x - center.x;
  const vy = topMid.y - center.y;
  const vLen = Math.hypot(vx, vy) || 1;
  const stem = 34 / Math.max(0.5, zoom);
  const rotateKnob = {
    x: topMid.x + (vx / vLen) * stem,
    y: topMid.y + (vy / vLen) * stem,
  };

  return {
    corners: quad,
    resizeHandles: [
      { index: 0, kind: 'corner', point: tl },
      { index: 1, kind: 'corner', point: tr },
      { index: 2, kind: 'corner', point: br },
      { index: 3, kind: 'corner', point: bl },
      { index: 4, kind: 'edge', point: topMid },
      { index: 5, kind: 'edge', point: rightMid },
      { index: 6, kind: 'edge', point: botMid },
      { index: 7, kind: 'edge', point: leftMid },
    ],
    topMid,
    rotateKnob,
    center,
  };
}

/**
 * Draws direct-manipulation gizmos (outline, 8 resize handles, rotation stem knob, center guide)
 * ONLY in interactive edit mode (`!cleanExport && activeTool === 'rug'`).
 */
export function drawAreaRugEditingOverlays(
  ctx: CanvasRenderingContext2D,
  state: StudioState,
  layer: MaterialLayerConfig,
  options: AreaRugRenderOptions,
): void {
  if (options.cleanExport || options.activeTool !== 'rug' || layer.layingMode !== 'center_rug') {
    return;
  }

  const layout = resolveEffectiveAreaRugLayout(state);
  if (layout.legacyRepeatMode) return;

  const visibleRugs = layout.rugs.filter((r) => r.visible !== false);
  const selectedId = options.selectedRugId ?? layout.selectedRugId ?? visibleRugs[0]?.id ?? null;
  const invZ = 1 / Math.max(0.5, options.zoom);

  ctx.save();
  // Subtle outline on inactive rugs in multi/hall mode so user sees clickable items
  if (layout.mode !== 'single') {
    for (const rug of visibleRugs) {
      if (rug.id === selectedId) continue;
      const quad = getRugSceneQuad(
        rug,
        state.perspectiveQuad,
        state.roomWidthM,
        state.roomLengthM,
        layer.perspectiveDepth,
      );
      if (!quad) continue;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1.4 * invZ;
      ctx.setLineDash([6 * invZ, 5 * invZ]);
      ctx.beginPath();
      ctx.moveTo(quad[0].x, quad[0].y);
      ctx.lineTo(quad[1].x, quad[1].y);
      ctx.lineTo(quad[2].x, quad[2].y);
      ctx.lineTo(quad[3].x, quad[3].y);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  const selectedRug = visibleRugs.find((r) => r.id === selectedId) ?? visibleRugs[0];
  if (!selectedRug) {
    ctx.restore();
    return;
  }

  const handles = getRugCanvasHandlePositions(
    selectedRug,
    state.perspectiveQuad,
    state.roomWidthM,
    state.roomLengthM,
    layer.perspectiveDepth,
    options.zoom,
  );
  if (!handles) {
    ctx.restore();
    return;
  }

  const [tl, tr, br, bl] = handles.corners;
  const isFreeQuad = selectedRug.perspectiveMode === 'free_quad';
  const strokeCol = selectedRug.locked
    ? '#94A3B8'
    : isFreeQuad
      ? '#F5C451'
      : '#38BDF8';

  // Selection outline
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = 2.4 * invZ;
  ctx.setLineDash([7 * invZ, 4 * invZ]);
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.lineTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);

  // Center alignment crosshairs
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
  ctx.lineWidth = 1.6 * invZ;
  ctx.beginPath();
  ctx.moveTo(handles.center.x - 8 * invZ, handles.center.y);
  ctx.lineTo(handles.center.x + 8 * invZ, handles.center.y);
  ctx.moveTo(handles.center.x, handles.center.y - 8 * invZ);
  ctx.lineTo(handles.center.x, handles.center.y + 8 * invZ);
  ctx.stroke();

  if (!selectedRug.locked) {
    // Rotation stem & knob
    ctx.strokeStyle = '#F5C451';
    ctx.lineWidth = 2 * invZ;
    ctx.beginPath();
    ctx.moveTo(handles.topMid.x, handles.topMid.y);
    ctx.lineTo(handles.rotateKnob.x, handles.rotateKnob.y);
    ctx.stroke();

    const rotHovered = options.hoveredHandle?.type === 'rotate';
    ctx.fillStyle = rotHovered ? '#FFFFFF' : '#F5C451';
    ctx.strokeStyle = '#080F1D';
    ctx.lineWidth = 2 * invZ;
    ctx.beginPath();
    ctx.arc(handles.rotateKnob.x, handles.rotateKnob.y, 9.5 * invZ, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#080F1D';
    ctx.font = `700 ${Math.round(11 * invZ)}px Cairo, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('↻', handles.rotateKnob.x, handles.rotateKnob.y + 4 * invZ);

    // 8 resize / 4 free_quad perspective handles
    for (const h of handles.resizeHandles) {
      if (isFreeQuad && h.kind === 'edge') continue;
      const isHovered =
        (isFreeQuad ? options.hoveredHandle?.type === 'quad' : options.hoveredHandle?.type === 'resize') &&
        options.hoveredHandle?.index === h.index;

      if (h.kind === 'corner') {
        const r = (isHovered ? 8.5 : 6.8) * invZ;
        ctx.fillStyle = isHovered ? '#FFFFFF' : isFreeQuad ? '#F5C451' : '#38BDF8';
        ctx.strokeStyle = '#080F1D';
        ctx.lineWidth = 2 * invZ;
        ctx.fillRect(h.point.x - r, h.point.y - r, r * 2, r * 2);
        ctx.strokeRect(h.point.x - r, h.point.y - r, r * 2, r * 2);
      } else {
        const r = (isHovered ? 6.5 : 5.2) * invZ;
        ctx.fillStyle = isHovered ? '#FFFFFF' : '#10B981';
        ctx.strokeStyle = '#080F1D';
        ctx.lineWidth = 1.8 * invZ;
        ctx.beginPath();
        ctx.arc(h.point.x, h.point.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  // Compact readout badge near top-left corner of selected rug
  const effW = selectedRug.shape === 'round' || selectedRug.shape === 'square' ? selectedRug.lengthM : selectedRug.widthM;
  const label = `${effW.toFixed(2)} × ${selectedRug.lengthM.toFixed(2)} m • ${Math.round(selectedRug.rotationDeg)}°`;
  ctx.font = `700 ${Math.round(11 * invZ)}px IBM Plex Mono, monospace`;
  const tw = ctx.measureText(label).width;
  const bx = Math.max(12, Math.min(SCENE_CANVAS_WIDTH - tw - 24, bl.x));
  const by = Math.min(SCENE_CANVAS_HEIGHT - 28, Math.max(24, bl.y + 18 * invZ));
  ctx.fillStyle = 'rgba(8, 15, 29, 0.86)';
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = 1.2 * invZ;
  ctx.fillRect(bx - 6 * invZ, by - 13 * invZ, tw + 12 * invZ, 19 * invZ);
  ctx.strokeRect(bx - 6 * invZ, by - 13 * invZ, tw + 12 * invZ, 19 * invZ);
  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'left';
  ctx.fillText(label, bx, by);

  ctx.restore();
}

export interface Blueprint2DRenderOptions {
  lightSheet?: boolean;
  showGrid?: boolean;
  showDimensions?: boolean;
  selectedRugId?: string | null;
  exportScaleWidth?: number;
  exportScaleHeight?: number;
}

interface BlueprintTransform {
  originX: number;
  originY: number;
  scalePxPerM: number;
  roomWidthM: number;
  roomLengthM: number;
}

function getBlueprintTransform(
  cssW: number,
  cssH: number,
  roomWidthM: number,
  roomLengthM: number,
): BlueprintTransform {
  const isCompact = cssW < 640;
  const padX = isCompact ? 46 : 78;
  const padTop = isCompact ? 76 : 68;
  const padBot = isCompact ? 58 : 66;
  const availW = Math.max(80, cssW - padX * 2);
  const availH = Math.max(80, cssH - padTop - padBot);
  const W = Math.max(0.5, roomWidthM);
  const L = Math.max(0.5, roomLengthM);
  const scalePxPerM = Math.min(availW / W, availH / L);
  const drawW = W * scalePxPerM;
  const drawH = L * scalePxPerM;
  const originX = (cssW - drawW) / 2;
  const originY = padTop + (availH - drawH) / 2;
  return { originX, originY, scalePxPerM, roomWidthM: W, roomLengthM: L };
}

/**
 * Renders the authoritative top-down architectural 2D scale blueprint shared directly
 * with Studio area rug coordinates, hall aisles, exclusion columns, and L-shape rooms.
 */
export function renderRugBlueprint2D(
  canvas: HTMLCanvasElement,
  state: StudioState,
  layout: AreaRugLayoutState,
  resources: AreaRugRenderResources,
  options: Blueprint2DRenderOptions = {},
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isPrint = Boolean(options.lightSheet);
  const dpr = isPrint ? 1 : Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const cssW = options.exportScaleWidth ?? (canvas.clientWidth || 1000);
  const cssH = options.exportScaleHeight ?? (canvas.clientHeight || 640);

  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const W = Math.max(0.5, state.roomWidthM);
  const L = Math.max(0.5, state.roomLengthM);
  const spec: RoomFloorMeterSpec = {
    roomShape: state.roomShape,
    roomLengthM: L,
    roomWidthM: W,
    cutLengthM: state.cutLengthM,
    cutWidthM: state.cutWidthM,
  };
  const roomPolyM = getRoomBoundaryPolygonMeters(spec);
  const visibleRugs = [...layout.rugs]
    .filter((r) => r.visible !== false)
    .sort((a, b) => a.zIndex - b.zIndex);
  const rugsToShow = layout.mode === 'single' ? visibleRugs.slice(0, 1) : visibleRugs;
  const stats = computeCoverageUnionStats(rugsToShow, spec);

  const tf = getBlueprintTransform(cssW, cssH, W, L);
  const toPx = (pt: Point2D): Point2D => ({
    x: tf.originX + pt.x * tf.scalePxPerM,
    y: tf.originY + pt.y * tf.scalePxPerM,
  });

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssW, cssH);

  // Sheet background
  ctx.fillStyle = isPrint ? '#FFFFFF' : '#060D1A';
  ctx.fillRect(0, 0, cssW, cssH);

  const isCompact = cssW < 640;

  // Header title bar inside architectural plan (no collision on narrow compact panels)
  ctx.fillStyle = isPrint ? '#0F172A' : '#F8FAFC';
  ctx.font = isCompact ? '700 11px Cairo, sans-serif' : '700 14px Cairo, sans-serif';
  ctx.textAlign = 'right';
  const sceneLabel = state.customSceneName || 'الغرفة الحالية';
  ctx.fillText(
    isCompact
      ? `مخطط 2D — ${sceneLabel}`
      : `مخطط الفرش الهندسي العلوي (2D Scale Blueprint) — ${sceneLabel}`,
    cssW - 16,
    isCompact ? 22 : 28,
  );
  ctx.fillStyle = isPrint ? '#475569' : '#94A3B8';
  ctx.font = isCompact ? '600 10px IBM Plex Mono, monospace' : '600 11px IBM Plex Mono, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    `${W.toFixed(2)}×${L.toFixed(2)} m | Net ${stats.roomNetAreaM2.toFixed(2)} m²`,
    16,
    isCompact ? 22 : 28,
  );

  // Room boundary fill & clip
  ctx.save();
  ctx.beginPath();
  roomPolyM.forEach((pt, idx) => {
    const p = toPx(pt);
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.fillStyle = isPrint ? '#F8FAFC' : '#0C172B';
  ctx.fill();

  ctx.save();
  ctx.clip();

  // 0.5m / 1.0m drafting grid inside floor
  if (options.showGrid !== false) {
    const step = W <= 8 && L <= 8 ? 0.5 : 1.0;
    for (let x = 0; x <= W + 1e-6; x += step) {
      const major = Math.abs(x - Math.round(x)) < 1e-3;
      ctx.strokeStyle = isPrint
        ? major ? 'rgba(15, 23, 42, 0.14)' : 'rgba(15, 23, 42, 0.06)'
        : major ? 'rgba(56, 189, 248, 0.16)' : 'rgba(56, 189, 248, 0.06)';
      ctx.lineWidth = major ? 1.1 : 0.7;
      const px = tf.originX + x * tf.scalePxPerM;
      ctx.beginPath();
      ctx.moveTo(px, tf.originY);
      ctx.lineTo(px, tf.originY + L * tf.scalePxPerM);
      ctx.stroke();
    }
    for (let y = 0; y <= L + 1e-6; y += step) {
      const major = Math.abs(y - Math.round(y)) < 1e-3;
      ctx.strokeStyle = isPrint
        ? major ? 'rgba(15, 23, 42, 0.14)' : 'rgba(15, 23, 42, 0.06)'
        : major ? 'rgba(56, 189, 248, 0.16)' : 'rgba(56, 189, 248, 0.06)';
      ctx.lineWidth = major ? 1.1 : 0.7;
      const py = tf.originY + y * tf.scalePxPerM;
      ctx.beginPath();
      ctx.moveTo(tf.originX, py);
      ctx.lineTo(tf.originX + W * tf.scalePxPerM, py);
      ctx.stroke();
    }
  }

  // Hall center/side aisle guides when in hall mode
  if (layout.mode === 'hall' && layout.hallConfig.pattern === 'center_aisle' && layout.hallConfig.centerAisleWidthM > 0) {
    const aw = layout.hallConfig.centerAisleWidthM * tf.scalePxPerM;
    const midX = tf.originX + (W * tf.scalePxPerM) / 2;
    ctx.fillStyle = isPrint ? 'rgba(217, 119, 6, 0.08)' : 'rgba(245, 196, 81, 0.08)';
    ctx.fillRect(midX - aw / 2, tf.originY, aw, L * tf.scalePxPerM);
    ctx.strokeStyle = isPrint ? 'rgba(217, 119, 6, 0.45)' : 'rgba(245, 196, 81, 0.45)';
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(midX - aw / 2, tf.originY, aw, L * tf.scalePxPerM);
    ctx.setLineDash([]);
  }

  // Exclusion zones (columns / stages)
  for (const zone of layout.hallConfig.exclusionZones) {
    const zx = tf.originX + (zone.xNorm * W - zone.widthM / 2) * tf.scalePxPerM;
    const zy = tf.originY + (zone.yNorm * L - zone.lengthM / 2) * tf.scalePxPerM;
    const zw = zone.widthM * tf.scalePxPerM;
    const zl = zone.lengthM * tf.scalePxPerM;
    ctx.fillStyle = isPrint ? 'rgba(239, 68, 68, 0.14)' : 'rgba(239, 68, 68, 0.22)';
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 1.6;
    ctx.fillRect(zx, zy, zw, zl);
    ctx.strokeRect(zx, zy, zw, zl);
    ctx.fillStyle = isPrint ? '#991B1B' : '#FCA5A5';
    ctx.font = '700 10px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(zone.label || 'عائق', zx + zw / 2, zy + zl / 2 + 3);
  }

  ctx.restore(); // remove floor clip so overflowing rugs highlight clearly in red outside wall

  // Draw each rug in exact real-world meter geometry
  const activeLayer =
    (state.compareMode === 'two_models' || state.compareMode === 'side_by_side') && state.activeSide === 'B'
      ? state.layerB
      : state.layerA;

  rugsToShow.forEach((rug, idx) => {
    const bounds = checkRugInsideFloorAndClear(rug, spec, layout.hallConfig.exclusionZones);
    const isSelected = rug.id === (options.selectedRugId ?? layout.selectedRugId);
    const effW = Math.max(0.1, rug.shape === 'round' || rug.shape === 'square' ? rug.lengthM : rug.widthM);
    const effL = Math.max(0.1, rug.lengthM);
    const cx = tf.originX + rug.centerXNorm * W * tf.scalePxPerM;
    const cy = tf.originY + rug.centerYNorm * L * tf.scalePxPerM;
    const pw = effW * tf.scalePxPerM;
    const ph = effL * tf.scalePxPerM;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((rug.rotationDeg * Math.PI) / 180);

    ctx.beginPath();
    if (rug.shape === 'round') {
      ctx.arc(0, 0, Math.min(pw, ph) / 2, 0, Math.PI * 2);
    } else if (rug.shape === 'oval') {
      ctx.ellipse(0, 0, pw / 2, ph / 2, 0, 0, Math.PI * 2);
    } else {
      ctx.rect(-pw / 2, -ph / 2, pw, ph);
    }

    ctx.save();
    ctx.clip();
    const img = resolveRugImageElement(rug, state.activeSide, activeLayer, resources);
    if (img && (img.naturalWidth || img.width) > 0) {
      ctx.globalAlpha = isPrint ? 0.72 : 0.85;
      ctx.drawImage(img, -pw / 2, -ph / 2, pw, ph);
    } else {
      ctx.fillStyle = rug.designGroup === 'B'
        ? isPrint ? 'rgba(217, 119, 6, 0.20)' : 'rgba(245, 196, 81, 0.24)'
        : isPrint ? 'rgba(2, 132, 199, 0.16)' : 'rgba(56, 189, 248, 0.22)';
      ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
    }
    ctx.restore();

    const hasProblem = bounds.exceedsRoom || bounds.intersectsExclusion;
    ctx.strokeStyle = hasProblem
      ? '#EF4444'
      : isSelected
        ? '#F5C451'
        : isPrint ? '#0284C7' : '#38BDF8';
    ctx.lineWidth = isSelected ? 2.6 : 1.5;
    ctx.stroke();

    // Orientation arrow ↑ & index label inside rug
    if (pw > 34 && ph > 28) {
      ctx.fillStyle = 'rgba(8, 15, 29, 0.76)';
      const badgeW = Math.min(pw - 8, 98);
      const badgeH = options.showDimensions !== false && ph > 48 ? 30 : 18;
      ctx.fillRect(-badgeW / 2, -badgeH / 2, badgeW, badgeH);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 10px IBM Plex Mono, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`#${idx + 1} ↑`, 0, options.showDimensions !== false && ph > 48 ? -2 : 4);
      if (options.showDimensions !== false && ph > 48) {
        ctx.fillStyle = '#F5C451';
        ctx.font = '600 9.5px IBM Plex Mono, monospace';
        ctx.fillText(`${effW.toFixed(2)}×${effL.toFixed(2)}m`, 0, 11);
      }
    }

    ctx.restore();
  });

  // Room outer walls stroke (drawn crisp on top)
  ctx.beginPath();
  roomPolyM.forEach((pt, idx) => {
    const p = toPx(pt);
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.strokeStyle = isPrint ? '#0F172A' : '#38BDF8';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Room metric dimension rulers (Top = widthM, Left = lengthM)
  if (options.showDimensions !== false) {
    const rx0 = tf.originX;
    const ry0 = tf.originY;
    const rwPx = W * tf.scalePxPerM;
    const rlPx = L * tf.scalePxPerM;
    const colDim = isPrint ? '#0F172A' : '#CBD5E1';

    ctx.strokeStyle = colDim;
    ctx.fillStyle = colDim;
    ctx.lineWidth = 1;
    ctx.font = '700 11px IBM Plex Mono, monospace';

    // Top width line
    ctx.beginPath();
    ctx.moveTo(rx0, ry0 - 14);
    ctx.lineTo(rx0 + rwPx, ry0 - 14);
    ctx.moveTo(rx0, ry0 - 19);
    ctx.lineTo(rx0, ry0 - 9);
    ctx.moveTo(rx0 + rwPx, ry0 - 19);
    ctx.lineTo(rx0 + rwPx, ry0 - 9);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillText(`${W.toFixed(2)} m`, rx0 + rwPx / 2, ry0 - 20);

    // Left depth line
    ctx.beginPath();
    ctx.moveTo(rx0 - 14, ry0);
    ctx.lineTo(rx0 - 14, ry0 + rlPx);
    ctx.moveTo(rx0 - 19, ry0);
    ctx.lineTo(rx0 - 9, ry0);
    ctx.moveTo(rx0 - 19, ry0 + rlPx);
    ctx.lineTo(rx0 - 9, ry0 + rlPx);
    ctx.stroke();
    ctx.save();
    ctx.translate(rx0 - 22, ry0 + rlPx / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(`${L.toFixed(2)} m`, 0, 0);
    ctx.restore();
  }

  // Bottom engineering legend bar (2-line wrapped in compact view so nothing clips)
  ctx.fillStyle = isPrint ? '#0F172A' : '#CBD5E1';
  ctx.font = isCompact ? '700 10px IBM Plex Mono, monospace' : '700 11px IBM Plex Mono, monospace';
  ctx.textAlign = 'left';
  if (isCompact) {
    ctx.fillText(
      `Pieces: ${stats.totalPieces}  |  Sold: ${stats.soldAreaM2.toFixed(2)} m²`,
      16,
      cssH - 28,
    );
    ctx.fillText(
      `Covered: ${stats.coveredUnionAreaM2.toFixed(2)} m² (${stats.coveragePct.toFixed(1)}%)  |  Rem: ${stats.remainingAreaM2.toFixed(2)} m²`,
      16,
      cssH - 12,
    );
  } else {
    ctx.fillText(
      `Pieces: ${stats.totalPieces}  |  Sold: ${stats.soldAreaM2.toFixed(2)} m²  |  Covered (Union): ${stats.coveredUnionAreaM2.toFixed(2)} m² (${stats.coveragePct.toFixed(1)}%)  |  Remaining: ${stats.remainingAreaM2.toFixed(2)} m²`,
      24,
      cssH - 22,
    );
  }
  if (stats.hasOverlap || stats.hasOverflow) {
    ctx.fillStyle = '#EF4444';
    ctx.textAlign = 'right';
    ctx.fillText(
      `${stats.hasOverflow ? '⚠ خارج الغرفة ' : ''}${stats.hasOverlap ? `⚠ تداخل ${stats.overlapAreaM2.toFixed(2)}m²` : ''}`.trim(),
      cssW - 16,
      isCompact ? cssH - 28 : cssH - 22,
    );
  }

  ctx.restore();
}

/** Maps a CSS-pixel point on the 2D Blueprint back to room meters and hit-tests placed rugs. */
export function hitTestBlueprint2D(
  ptPx: Point2D,
  cssW: number,
  cssH: number,
  state: StudioState,
  layout: AreaRugLayoutState,
): { xNorm: number; yNorm: number; xM: number; yM: number; rugId: string | null } {
  const tf = getBlueprintTransform(cssW, cssH, state.roomWidthM, state.roomLengthM);
  const xM = (ptPx.x - tf.originX) / tf.scalePxPerM;
  const yM = (ptPx.y - tf.originY) / tf.scalePxPerM;
  const xNorm = xM / tf.roomWidthM;
  const yNorm = yM / tf.roomLengthM;

  const visible = [...layout.rugs]
    .filter((r) => r.visible !== false)
    .sort((a, b) => b.zIndex - a.zIndex);
  const rugs = layout.mode === 'single' ? visible.slice(0, 1) : visible;

  let hitId: string | null = null;
  for (const r of rugs) {
    const cx = r.centerXNorm * tf.roomWidthM;
    const cy = r.centerYNorm * tf.roomLengthM;
    const dx = xM - cx;
    const dy = yM - cy;
    const rad = (-r.rotationDeg * Math.PI) / 180;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
    const effW = r.shape === 'round' || r.shape === 'square' ? r.lengthM : r.widthM;
    const hw = effW / 2;
    const hl = r.lengthM / 2;
    const inside =
      r.shape === 'round' || r.shape === 'oval'
        ? (lx / hw) ** 2 + (ly / hl) ** 2 <= 1
        : Math.abs(lx) <= hw && Math.abs(ly) <= hl;
    if (inside) {
      hitId = r.id;
      break;
    }
  }

  return { xNorm, yNorm, xM, yM, rugId: hitId };
}

/**
 * Convenience helper computing exact floor corners in scene space for debug/QA inspections.
 */
export function getRugCornersNormalizedStats(
  rug: StudioAreaRugItem,
  roomWidthM: number,
  roomLengthM: number,
): Point2D[] {
  return getRugFootprintCornersMeters(rug, roomWidthM, roomLengthM);
}
