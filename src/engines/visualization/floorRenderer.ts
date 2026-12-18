import { MaterialLayerConfig, Point2D, StudioState, StudioTool } from '../../types';
import { SCENE_CANVAS_HEIGHT, SCENE_CANVAS_WIDTH } from '../../data/seed';
import {
  applyHomography,
  clampHandlePoint,
  computeExpandedUvBounds,
  computeHomography,
  getFitScale,
  getPerspectiveHandles,
  ViewportTransform,
} from './homography';

export interface RenderResources {
  sceneImage: HTMLImageElement | null;
  maskImage: HTMLImageElement | null;
  textureA: HTMLImageElement | null;
  textureB: HTMLImageElement | null;
  propImages: Map<string, HTMLImageElement>;
}

export interface RenderOptions {
  cleanExport?: boolean;
  activeTool: StudioTool;
  zoom: number;
  panX: number;
  panY: number;
  hoveredHandle?: { type: 'poly' | 'quad'; index: number } | null;
  tracingPoly?: Point2D[] | null;
}

/**
 * Generates an offscreen flat world-space texture canvas covering the room's
 * physical dimensions (length x width) with accurate tile repeat, rotation,
 * offset, mosque rows, or center-rug border margins.
 */
function buildFlatTextureCanvas(
  texImg: HTMLImageElement | null,
  layer: MaterialLayerConfig,
  roomLengthM: number,
  roomWidthM: number,
): HTMLCanvasElement | null {
  if (layer.layingMode === 'blank') return null;

  const outW = 1024;
  const outH = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (!texImg) {
    // Graceful fallback woven pattern if texture is still loading
    ctx.fillStyle = '#0F4C3A';
    ctx.fillRect(0, 0, outW, outH);
    ctx.strokeStyle = 'rgba(245, 196, 81, 0.35)';
    ctx.lineWidth = 4;
    for (let x = 0; x < outW; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, outH);
      ctx.stroke();
    }
    return canvas;
  }

  const tileM = Math.max(0.2, layer.tileSizeM);
  const tileW_M = Math.max(0.2, layer.tileWidthM ?? tileM);
  const pxPerM_X = outW / Math.max(1, roomWidthM);
  const pxPerM_Y = outH / Math.max(1, roomLengthM);
  let tileW = Math.max(32, pxPerM_X * tileW_M);
  let tileH = Math.max(32, pxPerM_Y * tileM);

  // Snap repeat count to an integer (even for alternating tile grids) when unrotated
  // so CanvasPattern repeats seamlessly across expanded wall-to-wall floors.
  if (layer.layingMode !== 'center_rug' && layer.rotationDeg === 0 && layer.skewX === 0) {
    const rawCols = Math.max(1, Math.round(outW / tileW));
    const rawRows = Math.max(1, Math.round(outH / tileH));
    const needsEven = layer.layingMode === 'tiles_grid' && (layer.tilePattern ?? 'quarter_turn') !== 'monolithic';
    const cols = needsEven ? Math.max(2, rawCols % 2 === 0 ? rawCols : rawCols + 1) : rawCols;
    const rows = needsEven ? Math.max(2, rawRows % 2 === 0 ? rawRows : rawRows + 1) : rawRows;
    tileW = outW / cols;
    tileH = outH / rows;
  }

  const patCanvas = document.createElement('canvas');
  patCanvas.width = Math.max(16, Math.round(tileW));
  patCanvas.height = Math.max(16, Math.round(tileH));
  const pCtx = patCanvas.getContext('2d');
  if (!pCtx) return null;
  pCtx.drawImage(texImg, 0, 0, patCanvas.width, patCanvas.height);

  const pattern = ctx.createPattern(patCanvas, 'repeat');
  if (!pattern) return null;

  ctx.save();
  if (layer.layingMode === 'center_rug') {
    const m = Math.max(0.05, Math.min(0.32, layer.rugMarginRatio));
    const rw = layer.rugWidthM && layer.rugWidthM > 0
      ? Math.min(outW * 0.94, Math.max(outW * 0.2, pxPerM_X * layer.rugWidthM))
      : outW * (1 - m * 2);
    const rh = layer.rugLengthM && layer.rugLengthM > 0
      ? Math.min(outH * 0.94, Math.max(outH * 0.2, pxPerM_Y * layer.rugLengthM))
      : outH * (1 - m * 2);
    const rx = (outW - rw) / 2;
    const ry = (outH - rh) / 2;
    const rugShape = layer.rugShape ?? 'rect';

    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#1E1B18';
    ctx.beginPath();
    if (rugShape === 'round') {
      const r = Math.min(rw, rh) / 2;
      ctx.arc(outW / 2, outH / 2, r, 0, Math.PI * 2);
    } else if (rugShape === 'oval') {
      ctx.ellipse(outW / 2, outH / 2, rw / 2, rh / 2, 0, 0, Math.PI * 2);
    } else {
      ctx.rect(rx, ry, rw, rh);
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.clip();
  }

  const effectiveRot =
    layer.layingMode === 'mosque_rows'
      ? layer.rotationDeg + (layer.qiblaAngleDeg ?? 0)
      : layer.rotationDeg;

  ctx.translate(outW / 2 + layer.offsetX * 2, outH / 2 + layer.offsetY * 2);
  ctx.rotate((effectiveRot * Math.PI) / 180);
  if (layer.skewX !== 0) {
    ctx.transform(1, 0, layer.skewX, 1, 0, 0);
  }
  ctx.translate(-outW / 2, -outH / 2);

  if (layer.layingMode === 'tiles_grid') {
    const tPat = layer.tilePattern ?? 'quarter_turn';
    const startX = -Math.ceil(outW / tileW) * tileW;
    const startY = -Math.ceil(outH / tileH) * tileH;
    const endX = outW * 2;
    const endY = outH * 2;
    let rowIdx = 0;
    for (let y = startY; y < endY; y += tileH) {
      let colIdx = 0;
      const rowShift = tPat === 'brick' || tPat === 'ashlar' ? (rowIdx % 2 === 1 ? tileW * 0.5 : 0) : 0;
      for (let x = startX - tileW; x < endX; x += tileW) {
        const dx = x + rowShift;
        ctx.save();
        ctx.translate(dx + tileW / 2, y + tileH / 2);
        if (tPat === 'quarter_turn' && (rowIdx + colIdx) % 2 === 1) {
          ctx.rotate(Math.PI / 2);
        } else if (tPat === 'herringbone') {
          ctx.rotate((rowIdx + colIdx) % 2 === 0 ? Math.PI / 4 : -Math.PI / 4);
        }
        ctx.drawImage(patCanvas, -tileW / 2, -tileH / 2, tileW, tileH);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.34)';
        ctx.lineWidth = 2;
        ctx.strokeRect(-tileW / 2, -tileH / 2, tileW, tileH);
        ctx.restore();
        colIdx += 1;
      }
      rowIdx += 1;
    }
  } else {
    ctx.fillStyle = pattern;
    ctx.fillRect(-outW, -outH, outW * 3, outH * 3);
  }

  // Authentic mosque prayer rows respecting row width (1.20/1.25/1.30m) & qibla angle
  if (layer.layingMode === 'mosque_rows') {
    const rowW = Math.max(0.9, Math.min(2, layer.mosqueRowWidthM ?? 1.25));
    const rows = Math.max(3, Math.round(roomLengthM / rowW));
    const rowStep = outH / rows;
    ctx.strokeStyle = 'rgba(245, 196, 81, 0.78)';
    ctx.lineWidth = 4;
    for (let r = 0; r <= rows; r++) {
      const y = r * rowStep;
      ctx.beginPath();
      ctx.moveTo(-outW, y);
      ctx.lineTo(outW * 2, y);
      ctx.stroke();
    }
  }
  ctx.restore();

  if (layer.layingMode === 'center_rug') {
    const m = Math.max(0.05, Math.min(0.32, layer.rugMarginRatio));
    const rw = layer.rugWidthM && layer.rugWidthM > 0
      ? Math.min(outW * 0.94, Math.max(outW * 0.2, pxPerM_X * layer.rugWidthM))
      : outW * (1 - m * 2);
    const rh = layer.rugLengthM && layer.rugLengthM > 0
      ? Math.min(outH * 0.94, Math.max(outH * 0.2, pxPerM_Y * layer.rugLengthM))
      : outH * (1 - m * 2);
    const rugShape = layer.rugShape ?? 'rect';
    ctx.strokeStyle = 'rgba(245, 196, 81, 0.72)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    if (rugShape === 'round') {
      ctx.arc(outW / 2, outH / 2, Math.max(12, Math.min(rw, rh) / 2 - 4), 0, Math.PI * 2);
    } else if (rugShape === 'oval') {
      ctx.ellipse(outW / 2, outH / 2, Math.max(12, rw / 2 - 4), Math.max(12, rh / 2 - 4), 0, 0, Math.PI * 2);
    } else {
      ctx.rect((outW - rw) / 2 + 4, (outH - rh) / 2 + 4, rw - 8, rh - 8);
    }
    ctx.stroke();
  }

  return canvas;
}

/**
 * Draws a textured triangle with exact affine UV mapping via clip + transform.
 * Subdividing the homography quad into a grid produces visually accurate projective perspective
 * using pure Canvas 2D (fast, crisp, GPU-free fallback compatible).
 */
function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  img: HTMLCanvasElement,
  p0: Point2D, p1: Point2D, p2: Point2D,
  uv0: Point2D, uv1: Point2D, uv2: Point2D,
  repeatPattern?: CanvasPattern | null,
) {
  const det =
    uv0.x * (uv1.y - uv2.y) +
    uv1.x * (uv2.y - uv0.y) +
    uv2.x * (uv0.y - uv1.y);
  if (Math.abs(det) < 1e-6) return;

  // Slightly expand clip triangle outward (~0.9px) from centroid to eliminate hairline seams
  const cx = (p0.x + p1.x + p2.x) / 3;
  const cy = (p0.y + p1.y + p2.y) / 3;
  const expand = (p: Point2D) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / len) * 0.9, y: p.y + (dy / len) * 0.9 };
  };
  const ep0 = expand(p0);
  const ep1 = expand(p1);
  const ep2 = expand(p2);

  // Exact Cramer's rule mapping (u,v) -> (x,y): x = a*u + c*v + e, y = b*u + d*v + f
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
  if (repeatPattern) {
    const minU = Math.min(uv0.x, uv1.x, uv2.x) - 6;
    const maxU = Math.max(uv0.x, uv1.x, uv2.x) + 6;
    const minV = Math.min(uv0.y, uv1.y, uv2.y) - 6;
    const maxV = Math.max(uv0.y, uv1.y, uv2.y) + 6;
    ctx.fillStyle = repeatPattern;
    ctx.fillRect(minU, minV, maxU - minU, maxV - minV);
  } else {
    ctx.drawImage(img, 0, 0);
  }
  ctx.restore();
}

function drawPerspectiveLayer(
  ctx: CanvasRenderingContext2D,
  texImg: HTMLImageElement | null,
  layer: MaterialLayerConfig,
  floorPoly: Point2D[],
  perspectiveQuad: [Point2D, Point2D, Point2D, Point2D],
  roomLengthM: number,
  roomWidthM: number,
) {
  if (layer.layingMode === 'blank' || floorPoly.length < 3) return;
  const flat = buildFlatTextureCanvas(texImg, layer, roomLengthM, roomWidthM);
  if (!flat) return;

  // Apply perspective depth adjustment subtly on the top edge (vanishing convergence)
  const depthFactor = layer.perspectiveDepth;
  const topMidX = (perspectiveQuad[0].x + perspectiveQuad[1].x) / 2;
  const adjustedQuad: [Point2D, Point2D, Point2D, Point2D] = [
    { x: topMidX + (perspectiveQuad[0].x - topMidX) * depthFactor, y: perspectiveQuad[0].y },
    { x: topMidX + (perspectiveQuad[1].x - topMidX) * depthFactor, y: perspectiveQuad[1].y },
    perspectiveQuad[2],
    perspectiveQuad[3],
  ];

  const srcQuad: [Point2D, Point2D, Point2D, Point2D] = [
    { x: 0, y: 0 },
    { x: flat.width, y: 0 },
    { x: flat.width, y: flat.height },
    { x: 0, y: flat.height },
  ];

  const H = computeHomography(srcQuad, adjustedQuad);
  if (!H) return;

  ctx.save();
  // Clip strictly to the user-editable floor boundary polygon
  ctx.beginPath();
  floorPoly.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.closePath();
  ctx.clip();

  ctx.globalAlpha = layer.opacity;
  ctx.globalCompositeOperation = layer.blendMode;

  const shouldExpandSeamless = layer.layingMode !== 'center_rug';
  const uvBounds = shouldExpandSeamless
    ? computeExpandedUvBounds(H, floorPoly, flat.width, flat.height)
    : { uMin: 0, uMax: 1, vMin: 0, vMax: 1 };
  const repeatPattern = shouldExpandSeamless ? ctx.createPattern(flat, 'repeat') : null;

  const spanU = uvBounds.uMax - uvBounds.uMin;
  const spanV = uvBounds.vMax - uvBounds.vMin;
  const gridCols = shouldExpandSeamless ? Math.min(24, Math.max(14, Math.ceil(spanU * 10))) : 14;
  const gridRows = shouldExpandSeamless ? Math.min(24, Math.max(14, Math.ceil(spanV * 10))) : 14;
  const pts: Point2D[][] = [];
  const uvs: Point2D[][] = [];

  for (let r = 0; r <= gridRows; r++) {
    const v = uvBounds.vMin + (r / gridRows) * spanV;
    pts[r] = [];
    uvs[r] = [];
    for (let c = 0; c <= gridCols; c++) {
      const u = uvBounds.uMin + (c / gridCols) * spanU;
      const sx = u * flat.width;
      const sy = v * flat.height;
      pts[r][c] = applyHomography(H, { x: sx, y: sy });
      uvs[r][c] = { x: sx, y: sy };
    }
  }

  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols; c++) {
      const p00 = pts[r][c];
      const p10 = pts[r][c + 1];
      const p11 = pts[r + 1][c + 1];
      const p01 = pts[r + 1][c];
      const u00 = uvs[r][c];
      const u10 = uvs[r][c + 1];
      const u11 = uvs[r + 1][c + 1];
      const u01 = uvs[r + 1][c];

      drawTexturedTriangle(ctx, flat, p00, p10, p11, u00, u10, u11, repeatPattern);
      drawTexturedTriangle(ctx, flat, p00, p11, p01, u00, u11, u01, repeatPattern);
    }
  }

  // Natural depth gradient shadow across horizon to integrate floor into room lighting
  if (layer.shadowStrength > 0) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = layer.shadowStrength * 0.35;
    const minY = Math.min(...floorPoly.map((p) => p.y));
    const maxY = Math.max(...floorPoly.map((p) => p.y));
    const grad = ctx.createLinearGradient(0, minY, 0, maxY);
    grad.addColorStop(0, 'rgba(0,0,0,0.58)');
    grad.addColorStop(0.28, 'rgba(0,0,0,0.12)');
    grad.addColorStop(1, 'rgba(0,0,0,0.02)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, minY - 4, SCENE_CANVAS_WIDTH, maxY - minY + 8);
  }

  ctx.restore();
}

function drawBackgroundScene(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null) {
  if (!img) {
    const grad = ctx.createLinearGradient(0, 0, 0, SCENE_CANVAS_HEIGHT);
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(1, '#1E293B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, SCENE_CANVAS_WIDTH, SCENE_CANVAS_HEIGHT);
    return;
  }
  const scale = Math.max(SCENE_CANVAS_WIDTH / img.width, SCENE_CANVAS_HEIGHT / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, (SCENE_CANVAS_WIDTH - dw) / 2, (SCENE_CANVAS_HEIGHT - dh) / 2, dw, dh);
}

function drawProps(
  ctx: CanvasRenderingContext2D,
  state: StudioState,
  resources: RenderResources,
  options: RenderOptions,
) {
  const sorted = [...state.props].sort((a, b) => a.zIndex - b.zIndex);
  for (const prop of sorted) {
    const img = resources.propImages.get(prop.id);
    if (!img) continue;
    ctx.save();
    const dw = prop.width * prop.scale;
    const dh = prop.height * prop.scale;
    ctx.translate(prop.x + dw / 2, prop.y + dh / 2);
    ctx.rotate((prop.rotation * Math.PI) / 180);

    // Apply continuous horizontal yaw/facing foreshortening + subtle perspective shear
    const yawDeg = prop.yawDeg ?? 0;
    const yawRad = (yawDeg * Math.PI) / 180;
    const yawScaleX = Math.max(0.55, Math.cos(yawRad * 0.85));
    const yawSkewY = Math.sin(yawRad) * 0.2;

    ctx.save();
    if (prop.flipX) ctx.scale(-1, 1);
    ctx.transform(yawScaleX, yawSkewY, 0, 1, 0, 0);
    ctx.globalAlpha = prop.opacity;

    if (prop.shadow > 0) {
      ctx.shadowColor = `rgba(0,0,0,${Math.min(0.65, prop.shadow * 0.55)})`;
      ctx.shadowBlur = 18 * prop.shadow;
      ctx.shadowOffsetY = 8 * prop.shadow;
    }

    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();

    if (!options.cleanExport && prop.id === state.selectedPropId && options.activeTool === 'prop') {
      const invZ = 1 / Math.max(0.5, options.zoom);
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = prop.locked ? '#94A3B8' : '#F5C451';
      ctx.lineWidth = 2.4 * invZ;
      ctx.setLineDash([8 * invZ, 5 * invZ]);
      ctx.strokeRect(-dw / 2 - 4, -dh / 2 - 4, dw + 8, dh + 8);
      ctx.setLineDash([]);

      if (!prop.locked) {
        // Free rotation handle connected by a stem above the piece
        const stem = 32 * invZ;
        ctx.strokeStyle = '#F5C451';
        ctx.lineWidth = 2 * invZ;
        ctx.beginPath();
        ctx.moveTo(0, -dh / 2 - 4);
        ctx.lineTo(0, -dh / 2 - stem);
        ctx.stroke();

        ctx.fillStyle = '#F5C451';
        ctx.strokeStyle = '#080F1D';
        ctx.lineWidth = 2.2 * invZ;
        ctx.beginPath();
        ctx.arc(0, -dh / 2 - stem, 9.5 * invZ, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Small rotation glyph dot inside knob
        ctx.fillStyle = '#080F1D';
        ctx.font = `700 ${Math.round(11 * invZ)}px Cairo, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('↻', 0, -dh / 2 - stem + 4 * invZ);

        // Bottom-right free resize handle
        const sr = 7.5 * invZ;
        ctx.fillStyle = '#38BDF8';
        ctx.strokeStyle = '#080F1D';
        ctx.lineWidth = 2 * invZ;
        ctx.fillRect(dw / 2 + 4 - sr, dh / 2 + 4 - sr, sr * 2, sr * 2);
        ctx.strokeRect(dw / 2 + 4 - sr, dh / 2 + 4 - sr, sr * 2, sr * 2);
      }
    }
    ctx.restore();
  }
}

function drawEditingOverlays(
  ctx: CanvasRenderingContext2D,
  state: StudioState,
  options: RenderOptions,
) {
  if (options.cleanExport) return;
  const invZ = 1 / Math.max(0.5, options.zoom);

  if (options.activeTool === 'poly') {
    ctx.save();
    const tracing = options.tracingPoly;
    if (tracing) {
      if (tracing.length > 0) {
        ctx.strokeStyle = '#F5C451';
        ctx.lineWidth = 3 * invZ;
        ctx.setLineDash([8 * invZ, 5 * invZ]);
        ctx.beginPath();
        tracing.forEach((pt, i) => {
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        if (tracing.length >= 3) ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
        if (tracing.length >= 3) {
          ctx.fillStyle = 'rgba(245, 196, 81, 0.16)';
          ctx.fill();
        }
        tracing.forEach((pt, idx) => {
          ctx.fillStyle = idx === 0 ? '#10B981' : '#F5C451';
          ctx.strokeStyle = '#080F1D';
          ctx.lineWidth = 2.4 * invZ;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 10 * invZ, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#080F1D';
          ctx.font = `700 ${Math.round(10 * invZ)}px IBM Plex Mono, monospace`;
          ctx.textAlign = 'center';
          ctx.fillText(String(idx + 1), pt.x, pt.y + 3.5 * invZ);
        });
      }
      ctx.restore();
      return;
    }

    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 3 * invZ;
    ctx.beginPath();
    state.floorPoly.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fill();

    // Subtle edge-midpoint "+" handles showing users they can click any edge to insert a corner
    state.floorPoly.forEach((pt, idx) => {
      const next = state.floorPoly[(idx + 1) % state.floorPoly.length];
      const segLen = Math.hypot(next.x - pt.x, next.y - pt.y);
      if (segLen < 60) return;
      const mx = (pt.x + next.x) / 2;
      const my = (pt.y + next.y) / 2;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.strokeStyle = '#080F1D';
      ctx.lineWidth = 1.6 * invZ;
      ctx.beginPath();
      ctx.arc(mx, my, 6.5 * invZ, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#080F1D';
      ctx.font = `800 ${Math.round(10 * invZ)}px IBM Plex Mono, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText('+', mx, my + 3.5 * invZ);
    });

    state.floorPoly.forEach((pt, idx) => {
      const hovered = options.hoveredHandle?.type === 'poly' && options.hoveredHandle.index === idx;
      ctx.fillStyle = hovered ? '#FFFFFF' : '#F5C451';
      ctx.strokeStyle = '#080F1D';
      ctx.lineWidth = 2.5 * invZ;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, (hovered ? 12.5 : 10) * invZ, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#080F1D';
      ctx.font = `700 ${Math.round(9.5 * invZ)}px IBM Plex Mono, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(String(idx + 1), pt.x, pt.y + 3.2 * invZ);
    });
    ctx.restore();
  }

  if (options.activeTool === 'perspective') {
    ctx.save();
    const q = state.perspectiveQuad;
    ctx.strokeStyle = '#F5C451';
    ctx.lineWidth = 2.5 * invZ;
    ctx.setLineDash([10 * invZ, 6 * invZ]);
    ctx.beginPath();
    ctx.moveTo(q[0].x, q[0].y);
    ctx.lineTo(q[1].x, q[1].y);
    ctx.lineTo(q[2].x, q[2].y);
    ctx.lineTo(q[3].x, q[3].y);
    ctx.closePath();
    ctx.stroke();

    // Draw perspective grid lines inside the quad
    const H = computeHomography(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
      q,
    );
    if (H) {
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(245, 196, 81, 0.45)';
      ctx.lineWidth = 1.4 * invZ;
      for (let i = 1; i <= 5; i++) {
        const t = i / 6;
        const a = applyHomography(H, { x: t, y: 0 });
        const b = applyHomography(H, { x: t, y: 1 });
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        const c = applyHomography(H, { x: 0, y: t });
        const d = applyHomography(H, { x: 1, y: t });
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(d.x, d.y);
        ctx.stroke();
      }
    }

    const handles = getPerspectiveHandles(q);
    handles.forEach((h) => {
      const dp = clampHandlePoint(h.point, SCENE_CANVAS_WIDTH, SCENE_CANVAS_HEIGHT, 16);
      const hovered = options.hoveredHandle?.type === 'quad' && options.hoveredHandle.index === h.index;
      if (h.kind === 'corner') {
        ctx.fillStyle = hovered ? '#FFFFFF' : '#38BDF8';
        ctx.strokeStyle = '#080F1D';
        ctx.lineWidth = 2.5 * invZ;
        ctx.beginPath();
        ctx.arc(dp.x, dp.y, (hovered ? 12.5 : 10.5) * invZ, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#080F1D';
        ctx.font = `700 ${Math.round(12 * invZ)}px Cairo, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(String(h.index + 1), dp.x, dp.y + 4 * invZ);
      } else {
        // Edge midpoint handle rendered as a distinct gold diamond
        const r = (hovered ? 11 : 9) * invZ;
        ctx.fillStyle = hovered ? '#FFFFFF' : '#F5C451';
        ctx.strokeStyle = '#080F1D';
        ctx.lineWidth = 2.2 * invZ;
        ctx.beginPath();
        ctx.moveTo(dp.x, dp.y - r);
        ctx.lineTo(dp.x + r, dp.y);
        ctx.lineTo(dp.x, dp.y + r);
        ctx.lineTo(dp.x - r, dp.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    });
    ctx.restore();
  }
}

/**
 * Renders the complete studio canvas in CSS-pixel coordinates scaled by DPR.
 * Split divider clipping happens strictly in SCREEN coordinates so zooming, panning,
 * and RTL document direction never drift the divider handle away from the cursor.
 */
export function renderStudioCanvas(
  canvas: HTMLCanvasElement,
  state: StudioState,
  resources: RenderResources,
  options: RenderOptions,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = options.cleanExport ? 1 : Math.min(2, window.devicePixelRatio || 1);
  const cssW = options.cleanExport ? SCENE_CANVAS_WIDTH : canvas.clientWidth || SCENE_CANVAS_WIDTH;
  const cssH = options.cleanExport ? SCENE_CANVAS_HEIGHT : canvas.clientHeight || SCENE_CANVAS_HEIGHT;

  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = '#050B16';
  ctx.fillRect(0, 0, cssW, cssH);

  const vt: ViewportTransform = {
    canvasCssW: cssW,
    canvasCssH: cssH,
    sceneW: SCENE_CANVAS_WIDTH,
    sceneH: SCENE_CANVAS_HEIGHT,
    zoom: options.cleanExport ? 1 : options.zoom,
    panX: options.cleanExport ? 0 : options.panX,
    panY: options.cleanExport ? 0 : options.panY,
  };

  const renderSceneContent = (side: 'raw' | 'A' | 'B') => {
    ctx.save();
    const baseScale = getFitScale(vt);
    const totalScale = baseScale * vt.zoom;
    ctx.translate(vt.canvasCssW / 2 + vt.panX, vt.canvasCssH / 2 + vt.panY);
    ctx.scale(totalScale, totalScale);
    ctx.translate(-SCENE_CANVAS_WIDTH / 2, -SCENE_CANVAS_HEIGHT / 2);

    drawBackgroundScene(ctx, resources.sceneImage);

    if (side === 'A') {
      drawPerspectiveLayer(
        ctx,
        resources.textureA,
        state.layerA,
        state.floorPoly,
        state.perspectiveQuad,
        state.roomLengthM,
        state.roomWidthM,
      );
    } else if (side === 'B') {
      drawPerspectiveLayer(
        ctx,
        resources.textureB,
        state.layerB,
        state.floorPoly,
        state.perspectiveQuad,
        state.roomLengthM,
        state.roomWidthM,
      );
    }

    drawProps(ctx, state, resources, options);

    if (resources.maskImage) {
      const s = Math.max(
        SCENE_CANVAS_WIDTH / resources.maskImage.width,
        SCENE_CANVAS_HEIGHT / resources.maskImage.height,
      );
      const dw = resources.maskImage.width * s;
      const dh = resources.maskImage.height * s;
      ctx.drawImage(
        resources.maskImage,
        (SCENE_CANVAS_WIDTH - dw) / 2,
        (SCENE_CANVAS_HEIGHT - dh) / 2,
        dw,
        dh,
      );
    }

    drawEditingOverlays(ctx, state, options);
    ctx.restore();
  };

  if (state.compareMode === 'side_by_side' && !options.cleanExport) {
    const halfW = cssW / 2;
    const subScene = (side: 'A' | 'B', xOffset: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(xOffset, 0, halfW, cssH);
      ctx.clip();
      const s = Math.min(halfW / SCENE_CANVAS_WIDTH, cssH / SCENE_CANVAS_HEIGHT);
      ctx.translate(xOffset + halfW / 2, cssH / 2);
      ctx.scale(s, s);
      ctx.translate(-SCENE_CANVAS_WIDTH / 2, -SCENE_CANVAS_HEIGHT / 2);
      drawBackgroundScene(ctx, resources.sceneImage);
      drawPerspectiveLayer(
        ctx,
        side === 'A' ? resources.textureA : resources.textureB,
        side === 'A' ? state.layerA : state.layerB,
        state.floorPoly,
        state.perspectiveQuad,
        state.roomLengthM,
        state.roomWidthM,
      );
      drawProps(ctx, state, resources, { ...options, cleanExport: true });
      if (resources.maskImage) {
        const ms = Math.max(
          SCENE_CANVAS_WIDTH / resources.maskImage.width,
          SCENE_CANVAS_HEIGHT / resources.maskImage.height,
        );
        ctx.drawImage(
          resources.maskImage,
          (SCENE_CANVAS_WIDTH - resources.maskImage.width * ms) / 2,
          (SCENE_CANVAS_HEIGHT - resources.maskImage.height * ms) / 2,
          resources.maskImage.width * ms,
          resources.maskImage.height * ms,
        );
      }
      ctx.restore();
    };
    subScene('B', 0);
    subScene('A', halfW);
    ctx.strokeStyle = 'rgba(245, 196, 81, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(halfW, 0);
    ctx.lineTo(halfW, cssH);
    ctx.stroke();
  } else if (state.compareMode === 'single' || options.cleanExport) {
    renderSceneContent('A');
  } else {
    // Exact SCREEN-SPACE clipping for before_after & two_models
    const splitX = Math.max(0, Math.min(cssW, state.splitRatio * cssW));
    const leftSide: 'raw' | 'B' = state.compareMode === 'two_models' ? 'B' : 'raw';

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, cssH);
    ctx.clip();
    renderSceneContent(leftSide);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, cssW - splitX, cssH);
    ctx.clip();
    renderSceneContent('A');
    ctx.restore();
  }

  ctx.restore();
}
