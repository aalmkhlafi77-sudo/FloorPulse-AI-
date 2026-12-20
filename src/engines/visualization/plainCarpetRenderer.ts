import {
  AreaRugCropMargins,
  MaterialLayerConfig,
  PlainCarpetConfig,
  Point2D,
} from '../../types';
import { SCENE_CANVAS_HEIGHT, SCENE_CANVAS_WIDTH } from '../../data/seed';
import { DEFAULT_CROP_MARGINS, rectifyImageToCanvas } from '../areaRug/rugGeometry';
import {
  applyHomography,
  computeExpandedUvBounds,
  computeHomography,
} from './homography';

export interface PlainCarpetSwatchAnalysis {
  rgb: [number, number, number];
  hex: string;
  whiteBorderDetected: boolean;
  grainVariance: number;
  sourceWidth: number;
  sourceHeight: number;
}

export function createDefaultPlainCarpetConfig(
  overrides?: Partial<PlainCarpetConfig>,
): PlainCarpetConfig {
  return {
    stretchMode: 'texture_preserving',
    stretchFit: 'cover',
    scaleX: 1,
    scaleY: 1,
    offsetX: 0,
    offsetY: 0,
    rotationDeg: 0,
    pileMode: 'longitudinal',
    pileAngleDeg: 0,
    flipPileVisual: false,
    directionalSheen: 0.18,
    pileDensity: 1,
    colorFidelityMode: 'original_color',
    disableExtractedLighting: false,
    brightness: 1,
    contrast: 1,
    saturation: 1,
    softness: 0.15,
    detailClarity: 0.75,
    shadowStrength: 0.12,
    cropMargins: { ...DEFAULT_CROP_MARGINS },
    swatchWidthCm: 40,
    swatchLengthCm: 40,
    detailScale: 1,
    preserveStippling: true,
    preserveFineLines: true,
    colorUniformity: 0.72,
    ...overrides,
  };
}

/**
 * Estimates whether direct_stretch enlarges yarn/loop texture details excessively
 * compared with the swatch's physical size on the room floor.
 */
export function detectDirectStretchInflation(
  config: Pick<PlainCarpetConfig, 'stretchMode' | 'swatchWidthCm' | 'swatchLengthCm' | 'scaleX' | 'scaleY'>,
  roomWidthM: number,
  roomLengthM: number,
): { inflated: boolean; factor: number; maxAxisFactor: number } {
  if (config.stretchMode !== 'direct_stretch') {
    return { inflated: false, factor: 1, maxAxisFactor: 1 };
  }
  const swM = Math.max(0.1, (config.swatchWidthCm ?? 40) / 100);
  const slM = Math.max(0.1, (config.swatchLengthCm ?? 40) / 100);
  const fx = (Math.max(0.5, roomWidthM) * Math.max(0.25, config.scaleX)) / swM;
  const fy = (Math.max(0.5, roomLengthM) * Math.max(0.25, config.scaleY)) / slM;
  const maxAxisFactor = Math.max(fx, fy);
  const factor = Math.sqrt(fx * fy);
  return {
    inflated: maxAxisFactor > 2.4,
    factor: Math.round(factor * 10) / 10,
    maxAxisFactor: Math.round(maxAxisFactor * 10) / 10,
  };
}

export function resolvePlainCarpetConfig(
  layer: Pick<MaterialLayerConfig, 'plainCarpet' | 'shadowStrength' | 'rotationDeg'>,
): PlainCarpetConfig {
  const base = createDefaultPlainCarpetConfig({
    shadowStrength: Math.min(0.45, Math.max(0, layer.shadowStrength * 0.4)),
  });
  if (!layer.plainCarpet) return base;
  return {
    ...base,
    ...layer.plainCarpet,
    cropMargins: {
      ...DEFAULT_CROP_MARGINS,
      ...(layer.plainCarpet.cropMargins ?? {}),
    },
  };
}

export function resolvePlainCarpetPileAngleDeg(config: PlainCarpetConfig): number {
  switch (config.pileMode) {
    case 'longitudinal':
      return 0;
    case 'transverse':
    case 'rot90':
      return 90;
    case 'rot180':
      return 180;
    case 'rot270':
      return 270;
    case 'free':
      return Number.isFinite(config.pileAngleDeg) ? config.pileAngleDeg : 0;
    default:
      return 0;
  }
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const hex = (v: number) => clamp(v).toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function getCroppedSwatchSource(
  img: HTMLImageElement,
  cropMargins?: AreaRugCropMargins,
  rectifyQuad?: [Point2D, Point2D, Point2D, Point2D],
  autoTrimBorder = false,
): HTMLCanvasElement | HTMLImageElement {
  const margins = cropMargins ?? DEFAULT_CROP_MARGINS;
  const hasExplicitMargins =
    margins.top > 1e-3 ||
    margins.right > 1e-3 ||
    margins.bottom > 1e-3 ||
    margins.left > 1e-3;
  const effectiveMargins =
    !hasExplicitMargins && autoTrimBorder
      ? { top: 0.03, right: 0.03, bottom: 0.03, left: 0.03 }
      : margins;

  const isDefaultQuad =
    !rectifyQuad ||
    (Math.abs(rectifyQuad[0].x) < 1e-3 &&
      Math.abs(rectifyQuad[0].y) < 1e-3 &&
      Math.abs(rectifyQuad[1].x - 1) < 1e-3 &&
      Math.abs(rectifyQuad[1].y) < 1e-3 &&
      Math.abs(rectifyQuad[2].x - 1) < 1e-3 &&
      Math.abs(rectifyQuad[2].y - 1) < 1e-3 &&
      Math.abs(rectifyQuad[3].x) < 1e-3 &&
      Math.abs(rectifyQuad[3].y - 1) < 1e-3);

  const needsCrop =
    effectiveMargins.top > 1e-3 ||
    effectiveMargins.right > 1e-3 ||
    effectiveMargins.bottom > 1e-3 ||
    effectiveMargins.left > 1e-3;

  if (isDefaultQuad && !needsCrop) return img;
  return rectifyImageToCanvas(img, rectifyQuad, effectiveMargins) ?? img;
}

/**
 * Extracts clean reference sRGB color & grain stats from a carpet swatch image,
 * automatically ignoring outer margins & white scan/frame borders where present.
 */
export function analyzePlainCarpetSwatch(
  img: HTMLImageElement | HTMLCanvasElement | null,
  cropMargins?: AreaRugCropMargins,
  rectifyQuad?: [Point2D, Point2D, Point2D, Point2D],
): PlainCarpetSwatchAnalysis {
  if (!img || typeof document === 'undefined') {
    return {
      rgb: [196, 186, 168],
      hex: '#C4BAA8',
      whiteBorderDetected: false,
      grainVariance: 0,
      sourceWidth: 0,
      sourceHeight: 0,
    };
  }

  const nw = img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
  const nh = img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;
  if (nw <= 0 || nh <= 0) {
    return {
      rgb: [196, 186, 168],
      hex: '#C4BAA8',
      whiteBorderDetected: false,
      grainVariance: 0,
      sourceWidth: 0,
      sourceHeight: 0,
    };
  }

  const src =
    img instanceof HTMLImageElement
      ? getCroppedSwatchSource(img, cropMargins, rectifyQuad, false)
      : img;

  const size = 96;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) {
    return {
      rgb: [196, 186, 168],
      hex: '#C4BAA8',
      whiteBorderDetected: false,
      grainVariance: 0,
      sourceWidth: nw,
      sourceHeight: nh,
    };
  }

  ctx.drawImage(src, 0, 0, size, size);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, size, size).data;
  } catch {
    return {
      rgb: [196, 186, 168],
      hex: '#C4BAA8',
      whiteBorderDetected: false,
      grainVariance: 0,
      sourceWidth: nw,
      sourceHeight: nh,
    };
  }

  let borderLumaSum = 0;
  let borderCount = 0;
  let innerSumR = 0;
  let innerSumG = 0;
  let innerSumB = 0;
  let innerCount = 0;
  let nonWhiteSumR = 0;
  let nonWhiteSumG = 0;
  let nonWhiteSumB = 0;
  let nonWhiteCount = 0;
  const innerLumas: number[] = [];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      if (data[idx + 3] < 24) continue;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;

      const isOuterBorder = x < 4 || x >= size - 4 || y < 4 || y >= size - 4;
      if (isOuterBorder) {
        borderLumaSum += luma;
        borderCount++;
      }

      const isCenter = x >= 12 && x < size - 12 && y >= 12 && y < size - 12;
      if (isCenter) {
        innerSumR += r;
        innerSumG += g;
        innerSumB += b;
        innerCount++;
        innerLumas.push(luma);
        if (!(r >= 246 && g >= 246 && b >= 246)) {
          nonWhiteSumR += r;
          nonWhiteSumG += g;
          nonWhiteSumB += b;
          nonWhiteCount++;
        }
      }
    }
  }

  const useFiltered =
    innerCount > 0 && nonWhiteCount >= Math.max(12, Math.floor(innerCount * 0.4));
  const avgR = useFiltered
    ? nonWhiteSumR / nonWhiteCount
    : innerCount > 0
      ? innerSumR / innerCount
      : 196;
  const avgG = useFiltered
    ? nonWhiteSumG / nonWhiteCount
    : innerCount > 0
      ? innerSumG / innerCount
      : 186;
  const avgB = useFiltered
    ? nonWhiteSumB / nonWhiteCount
    : innerCount > 0
      ? innerSumB / innerCount
      : 168;

  const centerMeanLuma = 0.299 * avgR + 0.587 * avgG + 0.114 * avgB;
  const borderMeanLuma = borderCount > 0 ? borderLumaSum / borderCount : centerMeanLuma;
  const whiteBorderDetected =
    borderMeanLuma > 240 && centerMeanLuma < borderMeanLuma - 12;

  let varSum = 0;
  for (let i = 0; i < innerLumas.length; i++) {
    const d = innerLumas[i] - centerMeanLuma;
    varSum += d * d;
  }
  const grainVariance =
    innerLumas.length > 0 ? Math.sqrt(varSum / innerLumas.length) : 0;

  const rgb: [number, number, number] = [
    Math.round(avgR),
    Math.round(avgG),
    Math.round(avgB),
  ];

  return {
    rgb,
    hex: rgbToHex(rgb[0], rgb[1], rgb[2]),
    whiteBorderDetected,
    grainVariance,
    sourceWidth: nw,
    sourceHeight: nh,
  };
}

interface PlainCarpetSurfaceCacheEntry {
  key: string;
  surface: HTMLCanvasElement;
}

const PLAIN_SURFACE_CACHE_MAX = 24;
const plainSurfaceCache = new Map<string, PlainCarpetSurfaceCacheEntry>();

function buildPlainCacheKey(
  img: HTMLImageElement | null,
  config: PlainCarpetConfig,
  roomWidthM: number,
  roomLengthM: number,
  worldWidth: number,
  worldHeight: number,
): string {
  const srcKey = img
    ? `${img.src.slice(0, 96)}:${img.naturalWidth}x${img.naturalHeight}`
    : 'none';
  const m = config.cropMargins;
  const q = config.rectifyQuad
    ? config.rectifyQuad.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(';')
    : 'id';
  return [
    srcKey,
    config.stretchMode,
    config.stretchFit,
    config.scaleX.toFixed(3),
    config.scaleY.toFixed(3),
    config.offsetX.toFixed(3),
    config.offsetY.toFixed(3),
    Math.round(config.rotationDeg),
    config.pileMode,
    Math.round(config.pileAngleDeg),
    config.flipPileVisual ? 1 : 0,
    config.directionalSheen.toFixed(2),
    config.pileDensity.toFixed(2),
    config.colorFidelityMode,
    config.brightness.toFixed(2),
    config.contrast.toFixed(2),
    config.saturation.toFixed(2),
    config.softness.toFixed(2),
    config.detailClarity.toFixed(2),
    String(config.swatchWidthCm ?? 40),
    String(config.swatchLengthCm ?? 40),
    (config.detailScale ?? 1).toFixed(2),
    config.preserveStippling === false ? '0' : '1',
    config.preserveFineLines === false ? '0' : '1',
    (config.colorUniformity ?? 0.72).toFixed(2),
    `${m.top.toFixed(3)},${m.right.toFixed(3)},${m.bottom.toFixed(3)},${m.left.toFixed(3)}`,
    q,
    roomWidthM.toFixed(2),
    roomLengthM.toFixed(2),
    Math.round(worldWidth),
    Math.round(worldHeight),
  ].join('|');
}

function buildRotatedWorkingTile(
  img: HTMLImageElement,
  config: PlainCarpetConfig,
  autoTrimWhite: boolean,
  tileSize = 256,
): { canvas: HTMLCanvasElement; aspect: number } {
  const cropped = getCroppedSwatchSource(
    img,
    config.cropMargins,
    config.rectifyQuad,
    autoTrimWhite,
  );
  const srcW = cropped instanceof HTMLImageElement ? cropped.naturalWidth || cropped.width : cropped.width;
  const srcH = cropped instanceof HTMLImageElement ? cropped.naturalHeight || cropped.height : cropped.height;
  const aspect = srcH > 0 ? srcW / srcH : 1;

  const canvas = document.createElement('canvas');
  canvas.width = tileSize;
  canvas.height = tileSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { canvas, aspect };

  const totalAngleRad =
    ((config.rotationDeg + resolvePlainCarpetPileAngleDeg(config)) * Math.PI) / 180;

  ctx.save();
  ctx.translate(tileSize / 2, tileSize / 2);
  ctx.rotate(totalAngleRad);
  if (config.flipPileVisual) {
    ctx.scale(1, -1);
  }
  const absCos = Math.abs(Math.cos(totalAngleRad));
  const absSin = Math.abs(Math.sin(totalAngleRad));
  const coverFactor = Math.max(1, absCos + absSin);
  const drawSize = tileSize * coverFactor;
  ctx.drawImage(cropped, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
  ctx.restore();

  return { canvas, aspect };
}

function applyBrightnessContrastSaturationPixel(
  r: number,
  g: number,
  b: number,
  brightness: number,
  contrast: number,
  saturation: number,
): [number, number, number] {
  let nr = r * brightness;
  let ng = g * brightness;
  let nb = b * brightness;

  nr = (nr - 128) * contrast + 128;
  ng = (ng - 128) * contrast + 128;
  nb = (nb - 128) * contrast + 128;

  const luma = 0.299 * nr + 0.587 * ng + 0.114 * nb;
  nr = luma + (nr - luma) * saturation;
  ng = luma + (ng - luma) * saturation;
  nb = luma + (nb - luma) * saturation;

  return [
    Math.max(0, Math.min(255, Math.round(nr))),
    Math.max(0, Math.min(255, Math.round(ng))),
    Math.max(0, Math.min(255, Math.round(nb))),
  ];
}

/**
 * Generates a continuous, zero-tile-seam plain carpet surface mapped edge-to-edge.
 * Never uses `ctx.createPattern(..., 'repeat')`.
 */
export function buildPlainCarpetSurface(
  texImg: HTMLImageElement | null,
  config: PlainCarpetConfig,
  roomWidthM: number,
  roomLengthM: number,
  worldWidth = 1024,
  worldHeight = 1024,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  const targetMax = 896;
  const aspectWorld = worldWidth / Math.max(1, worldHeight);
  const outW =
    aspectWorld >= 1
      ? targetMax
      : Math.max(256, Math.round(targetMax * aspectWorld));
  const outH =
    aspectWorld >= 1
      ? Math.max(256, Math.round(targetMax / aspectWorld))
      : targetMax;

  const cacheKey = buildPlainCacheKey(
    texImg,
    config,
    roomWidthM,
    roomLengthM,
    outW,
    outH,
  );
  const cached = plainSurfaceCache.get(cacheKey);
  if (cached) {
    plainSurfaceCache.delete(cacheKey);
    plainSurfaceCache.set(cacheKey, cached);
    return cached.surface;
  }

  const surface = document.createElement('canvas');
  surface.width = outW;
  surface.height = outH;
  const ctx = surface.getContext('2d');
  if (!ctx) return null;

  if (!texImg || (texImg.naturalWidth || texImg.width) === 0) {
    ctx.fillStyle = '#C4BAA8';
    ctx.fillRect(0, 0, outW, outH);
    return surface;
  }

  const analysis = analyzePlainCarpetSwatch(
    texImg,
    config.cropMargins,
    config.rectifyQuad,
  );
  const tileSize = 256;
  const { canvas: workTile, aspect: swatchAspect } = buildRotatedWorkingTile(
    texImg,
    config,
    analysis.whiteBorderDetected,
    tileSize,
  );

  if (config.stretchMode === 'direct_stretch') {
    const offPxX = config.offsetX * outW * 0.25;
    const offPxY = config.offsetY * outH * 0.25;
    if (config.stretchFit === 'cover') {
      const roomAspect = Math.max(0.25, roomWidthM / Math.max(0.5, roomLengthM));
      const drawW = swatchAspect >= roomAspect ? outW * (swatchAspect / roomAspect) : outW;
      const drawH = swatchAspect >= roomAspect ? outH : outH * (roomAspect / Math.max(0.2, swatchAspect));
      const scaledW = drawW * Math.max(0.25, config.scaleX);
      const scaledH = drawH * Math.max(0.25, config.scaleY);
      ctx.drawImage(
        workTile,
        (outW - scaledW) / 2 + offPxX,
        (outH - scaledH) / 2 + offPxY,
        scaledW,
        scaledH,
      );
    } else {
      const scaledW = outW * Math.max(0.25, config.scaleX);
      const scaledH = outH * Math.max(0.25, config.scaleY);
      ctx.drawImage(
        workTile,
        (outW - scaledW) / 2 + offPxX,
        (outH - scaledH) / 2 + offPxY,
        scaledW,
        scaledH,
      );
    }
  } else {
    const lowSmall = document.createElement('canvas');
    lowSmall.width = 20;
    lowSmall.height = 20;
    const lCtx = lowSmall.getContext('2d');
    if (lCtx) {
      lCtx.imageSmoothingEnabled = true;
      lCtx.imageSmoothingQuality = 'high';
      lCtx.drawImage(workTile, 0, 0, 20, 20);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const offPxX = config.offsetX * outW * 0.2;
    const offPxY = config.offsetY * outH * 0.2;
    const sX = config.stretchFit === 'free' ? Math.max(0.35, config.scaleX) : 1;
    const sY = config.stretchFit === 'free' ? Math.max(0.35, config.scaleY) : 1;
    const macroW = outW * Math.max(1.06, sX * 1.06);
    const macroH = outH * Math.max(1.06, sY * 1.06);
    ctx.fillStyle = analysis.hex;
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(
      lowSmall,
      (outW - macroW) / 2 + offPxX,
      (outH - macroH) / 2 + offPxY,
      macroW,
      macroH,
    );
  }

  const workCtx = workTile.getContext('2d');
  const outData = ctx.getImageData(0, 0, outW, outH);
  const oPx = outData.data;

  let detailR: Float32Array | null = null;
  let detailG: Float32Array | null = null;
  let detailB: Float32Array | null = null;
  if (config.stretchMode === 'texture_preserving' && workCtx) {
    const srcPx = workCtx.getImageData(0, 0, tileSize, tileSize).data;

    const blurSmall = document.createElement('canvas');
    blurSmall.width = 24;
    blurSmall.height = 24;
    const bsCtx = blurSmall.getContext('2d');
    const blurFull = document.createElement('canvas');
    blurFull.width = tileSize;
    blurFull.height = tileSize;
    const bfCtx = blurFull.getContext('2d');

    if (bsCtx && bfCtx) {
      bsCtx.imageSmoothingEnabled = true;
      bsCtx.imageSmoothingQuality = 'high';
      bsCtx.drawImage(workTile, 0, 0, 24, 24);
      bfCtx.imageSmoothingEnabled = true;
      bfCtx.imageSmoothingQuality = 'high';
      bfCtx.drawImage(blurSmall, 0, 0, tileSize, tileSize);
      const blurPx = bfCtx.getImageData(0, 0, tileSize, tileSize).data;

      const n = tileSize * tileSize;
      detailR = new Float32Array(n);
      detailG = new Float32Array(n);
      detailB = new Float32Array(n);

      let sumDr = 0;
      let sumDg = 0;
      let sumDb = 0;
      for (let i = 0; i < n; i++) {
        const p = i * 4;
        const dr = srcPx[p] - blurPx[p];
        const dg = srcPx[p + 1] - blurPx[p + 1];
        const db = srcPx[p + 2] - blurPx[p + 2];
        detailR[i] = dr;
        detailG[i] = dg;
        detailB[i] = db;
        sumDr += dr;
        sumDg += dg;
        sumDb += db;
      }
      const meanDr = sumDr / n;
      const meanDg = sumDg / n;
      const meanDb = sumDb / n;
      for (let i = 0; i < n; i++) {
        detailR[i] -= meanDr;
        detailG[i] -= meanDg;
        detailB[i] -= meanDb;
      }
    }
  }

  const sampleSmoothDetail = (
    buf: Float32Array,
    uNorm: number,
    vNorm: number,
  ): number => {
    const fu = ((uNorm % 1) + 1) % 1;
    const fv = ((vNorm % 1) + 1) % 1;
    const x0 = Math.min(tileSize - 1, Math.floor(fu * tileSize));
    const y0 = Math.min(tileSize - 1, Math.floor(fv * tileSize));
    const x1 = (x0 + (tileSize >> 1)) % tileSize;
    const y1 = (y0 + (tileSize >> 1)) % tileSize;
    const wx = 0.5 - 0.5 * Math.cos(fu * Math.PI * 2);
    const wy = 0.5 - 0.5 * Math.cos(fv * Math.PI * 2);
    const a = buf[y0 * tileSize + x0];
    const b = buf[y0 * tileSize + x1];
    const c = buf[y1 * tileSize + x0];
    const d = buf[y1 * tileSize + x1];
    const top = a * wx + b * (1 - wx);
    const bot = c * wx + d * (1 - wx);
    return top * wy + bot * (1 - wy);
  };

  const clarityGain =
    Math.max(0, config.detailClarity) *
    (1 - Math.max(0, Math.min(0.85, config.softness * 0.7))) *
    (config.preserveFineLines === false ? 0.65 : 1.0);
  const stipplingBlend = config.preserveStippling === false ? 0.0 : 0.36;
  const density = Math.max(0.25, Math.min(3, config.pileDensity));
  const detailScale = Math.max(0.25, Math.min(4, config.detailScale ?? 1));
  const swatchW_M = Math.max(0.15, (config.swatchWidthCm ?? 40) / 100) * detailScale;
  const swatchL_M = Math.max(0.15, (config.swatchLengthCm ?? 40) / 100) * detailScale;
  // Physical yarn/tuft frequency stays proportional to room size divided by physical swatch size
  const freqX = Math.max(2.4, Math.min(28, (roomWidthM / swatchW_M) * 0.42 * density)) / Math.max(0.35, config.scaleX);
  const freqY = Math.max(2.4, Math.min(28, (roomLengthM / swatchL_M) * 0.42 * density)) / Math.max(0.35, config.scaleY);
  const uniformity = Math.max(0, Math.min(1, config.colorUniformity ?? 0.72));

  let curSumR = 0;
  let curSumG = 0;
  let curSumB = 0;
  const totalPx = outW * outH;
  for (let i = 0; i < totalPx; i++) {
    const p = i * 4;
    curSumR += oPx[p];
    curSumG += oPx[p + 1];
    curSumB += oPx[p + 2];
  }
  const curMeanR = curSumR / totalPx;
  const curMeanG = curSumG / totalPx;
  const curMeanB = curSumB / totalPx;
  const alignBiasR = analysis.rgb[0] - curMeanR;
  const alignBiasG = analysis.rgb[1] - curMeanG;
  const alignBiasB = analysis.rgb[2] - curMeanB;

  const pileRad =
    ((config.rotationDeg + resolvePlainCarpetPileAngleDeg(config)) * Math.PI) / 180;
  const sheenSign = config.flipPileVisual ? -1 : 1;
  const sheenX = Math.cos(pileRad) * sheenSign;
  const sheenY = Math.sin(pileRad) * sheenSign;
  const sheenAmp = Math.max(0, Math.min(0.6, config.directionalSheen)) * 9;

  for (let y = 0; y < outH; y++) {
    const ny = y / outH - 0.5;
    const vBase = (y / outH) * freqY + config.offsetY;
    for (let x = 0; x < outW; x++) {
      const nx = x / outW - 0.5;
      const uBase = (x / outW) * freqX + config.offsetX;
      const idx = y * outW + x;
      const p = idx * 4;

      let r = oPx[p] * (1 - uniformity * 0.35) + analysis.rgb[0] * (uniformity * 0.35) + alignBiasR * 0.82;
      let g = oPx[p + 1] * (1 - uniformity * 0.35) + analysis.rgb[1] * (uniformity * 0.35) + alignBiasG * 0.82;
      let b = oPx[p + 2] * (1 - uniformity * 0.35) + analysis.rgb[2] * (uniformity * 0.35) + alignBiasB * 0.82;

      if (detailR && detailG && detailB && clarityGain > 0.01) {
        const dr1 = sampleSmoothDetail(detailR, uBase, vBase);
        const dg1 = sampleSmoothDetail(detailG, uBase, vBase);
        const db1 = sampleSmoothDetail(detailB, uBase, vBase);
        const dr2 = stipplingBlend > 0 ? sampleSmoothDetail(detailR, uBase * 1.47 + 0.37, vBase * 1.33 + 0.53) : 0;
        const dg2 = stipplingBlend > 0 ? sampleSmoothDetail(detailG, uBase * 1.47 + 0.37, vBase * 1.33 + 0.53) : 0;
        const db2 = stipplingBlend > 0 ? sampleSmoothDetail(detailB, uBase * 1.47 + 0.37, vBase * 1.33 + 0.53) : 0;
        r += (dr1 * 0.72 + dr2 * stipplingBlend) * clarityGain;
        g += (dg1 * 0.72 + dg2 * stipplingBlend) * clarityGain;
        b += (db1 * 0.72 + db2 * stipplingBlend) * clarityGain;
      }

      if (sheenAmp > 0.05) {
        const directionalVal = (nx * sheenX + ny * sheenY) * sheenAmp;
        r += directionalVal;
        g += directionalVal;
        b += directionalVal;
      }

      const [fr, fg, fb] = applyBrightnessContrastSaturationPixel(
        r,
        g,
        b,
        config.brightness,
        config.contrast,
        config.saturation,
      );
      oPx[p] = fr;
      oPx[p + 1] = fg;
      oPx[p + 2] = fb;
      oPx[p + 3] = 255;
    }
  }

  ctx.putImageData(outData, 0, 0);

  if (plainSurfaceCache.size >= PLAIN_SURFACE_CACHE_MAX) {
    const oldest = plainSurfaceCache.keys().next().value;
    if (oldest) plainSurfaceCache.delete(oldest);
  }
  plainSurfaceCache.set(cacheKey, { key: cacheKey, surface });
  return surface;
}

function drawPlainTriangle(
  ctx: CanvasRenderingContext2D,
  surface: HTMLCanvasElement,
  originX: number,
  originY: number,
  worldWidth: number,
  worldHeight: number,
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  uv0: Point2D,
  uv1: Point2D,
  uv2: Point2D,
) {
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
    return { x: p.x + (dx / len) * 0.9, y: p.y + (dy / len) * 0.9 };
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
  ctx.drawImage(surface, originX, originY, worldWidth, worldHeight);
  ctx.restore();
}

const lightingEnvelopeCache = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

function getLowFreqRoomLuminanceCanvas(sceneImg: HTMLImageElement): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cached = lightingEnvelopeCache.get(sceneImg);
  if (cached) return cached;

  const w = 16;
  const h = 9;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(sceneImg, 0, 0, w, h);
  try {
    const imgData = ctx.getImageData(0, 0, w, h);
    const px = imgData.data;
    let floorLumaSum = 0;
    let floorCount = 0;
    for (let y = Math.floor(h * 0.45); y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        floorLumaSum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        floorCount++;
      }
    }
    const meanFloor = Math.max(30, floorLumaSum / Math.max(1, floorCount));

    for (let i = 0; i < px.length; i += 4) {
      const luma = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const ratio = Math.max(0.84, Math.min(1.12, luma / meanFloor));
      const gray = Math.round(Math.max(195, Math.min(255, ratio * 238)));
      px[i] = gray;
      px[i + 1] = gray;
      px[i + 2] = gray;
      px[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    return null;
  }

  lightingEnvelopeCache.set(sceneImg, c);
  return c;
}

/**
 * Renders `layingMode === 'plain_carpet'` as a continuous, seam-free wall-to-wall surface
 * across the perspective quad and clipped cleanly to `floorPoly`.
 *
 * Strictly preserves sRGB color fidelity in `original_color` mode (`source-over`, no tile bleed)
 * and uses only ultra-low-frequency lighting when `realistic_lighting` is enabled.
 */
export function drawPlainCarpetPerspectiveLayer(
  ctx: CanvasRenderingContext2D,
  texImg: HTMLImageElement | null,
  layer: MaterialLayerConfig,
  floorPoly: Point2D[],
  perspectiveQuad: [Point2D, Point2D, Point2D, Point2D],
  roomLengthM: number,
  roomWidthM: number,
  sceneImg?: HTMLImageElement | null,
): void {
  if (layer.layingMode !== 'plain_carpet' || floorPoly.length < 3) return;

  const config = resolvePlainCarpetConfig(layer);
  const baseW = 1024;
  const baseH = 1024;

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
    { x: baseW, y: 0 },
    { x: baseW, y: baseH },
    { x: 0, y: baseH },
  ];

  const H = computeHomography(srcQuad, adjustedQuad);
  if (!H) return;

  const uvBounds = computeExpandedUvBounds(H, floorPoly, baseW, baseH);
  const originX = uvBounds.uMin * baseW;
  const originY = uvBounds.vMin * baseH;
  const worldWidth = Math.max(baseW, (uvBounds.uMax - uvBounds.uMin) * baseW);
  const worldHeight = Math.max(baseH, (uvBounds.vMax - uvBounds.vMin) * baseH);

  const worldMetersX = Math.max(0.5, roomWidthM * (uvBounds.uMax - uvBounds.uMin));
  const worldMetersY = Math.max(0.5, roomLengthM * (uvBounds.vMax - uvBounds.vMin));
  const surface = buildPlainCarpetSurface(
    texImg,
    config,
    worldMetersX,
    worldMetersY,
    worldWidth,
    worldHeight,
  );
  if (!surface) return;

  ctx.save();
  ctx.beginPath();
  floorPoly.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.closePath();
  ctx.clip();

  ctx.globalAlpha = layer.opacity;
  ctx.globalCompositeOperation = 'source-over';

  const spanU = uvBounds.uMax - uvBounds.uMin;
  const spanV = uvBounds.vMax - uvBounds.vMin;
  const gridCols = Math.min(20, Math.max(12, Math.ceil(spanU * 10)));
  const gridRows = Math.min(20, Math.max(12, Math.ceil(spanV * 10)));

  const pts: Point2D[][] = [];
  const uvs: Point2D[][] = [];

  for (let r = 0; r <= gridRows; r++) {
    const v = uvBounds.vMin + (r / gridRows) * spanV;
    pts[r] = [];
    uvs[r] = [];
    for (let c = 0; c <= gridCols; c++) {
      const u = uvBounds.uMin + (c / gridCols) * spanU;
      const sx = u * baseW;
      const sy = v * baseH;
      pts[r][c] = applyHomography(H, { x: sx, y: sy });
      uvs[r][c] = { x: sx, y: sy };
    }
  }

  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols; c++) {
      drawPlainTriangle(
        ctx,
        surface,
        originX,
        originY,
        worldWidth,
        worldHeight,
        pts[r][c],
        pts[r][c + 1],
        pts[r + 1][c + 1],
        uvs[r][c],
        uvs[r][c + 1],
        uvs[r + 1][c + 1],
      );
      drawPlainTriangle(
        ctx,
        surface,
        originX,
        originY,
        worldWidth,
        worldHeight,
        pts[r][c],
        pts[r + 1][c + 1],
        pts[r + 1][c],
        uvs[r][c],
        uvs[r + 1][c + 1],
        uvs[r + 1][c],
      );
    }
  }

  if (config.colorFidelityMode === 'realistic_lighting') {
    if (!config.disableExtractedLighting && sceneImg) {
      const illum = getLowFreqRoomLuminanceCanvas(sceneImg);
      if (illum) {
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = 0.52;
        const scale = Math.max(SCENE_CANVAS_WIDTH / sceneImg.width, SCENE_CANVAS_HEIGHT / sceneImg.height);
        const dw = sceneImg.width * scale;
        const dh = sceneImg.height * scale;
        ctx.drawImage(illum, (SCENE_CANVAS_WIDTH - dw) / 2, (SCENE_CANVAS_HEIGHT - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    if (config.shadowStrength > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = Math.min(0.45, config.shadowStrength * 0.42);
      const minY = Math.min(...floorPoly.map((p) => p.y));
      const maxY = Math.max(...floorPoly.map((p) => p.y));
      const grad = ctx.createLinearGradient(0, minY, 0, maxY);
      grad.addColorStop(0, 'rgba(0,0,0,0.48)');
      grad.addColorStop(0.32, 'rgba(0,0,0,0.08)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, minY - 4, SCENE_CANVAS_WIDTH, maxY - minY + 8);
      ctx.restore();
    }
  } else if (config.shadowStrength > 0.01 && !config.disableExtractedLighting) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = Math.min(0.14, config.shadowStrength * 0.16);
    const minY = Math.min(...floorPoly.map((p) => p.y));
    const maxY = Math.max(...floorPoly.map((p) => p.y));
    const grad = ctx.createLinearGradient(0, minY, 0, maxY);
    grad.addColorStop(0, 'rgba(0,0,0,0.32)');
    grad.addColorStop(0.22, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, minY - 4, SCENE_CANVAS_WIDTH, maxY - minY + 8);
    ctx.restore();
  }

  ctx.restore();
}
