import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CatalogItem,
  GalleryCustomCamera,
  GalleryFloorMode,
  GalleryLabelMode,
  GalleryTemplate,
  RollGalleryItem,
  RollGalleryState,
} from '../../types';
import {
  GALLERY_QUALITY_PRESETS,
  ProjectedRollLabelPlacement,
  clampNumber,
  computeGalleryRowLayout,
  computeProjectedLabelLayout,
  computeRollUvMetrics,
  computeShowroomFloorUvRepeat,
  isRollPlainCarpet,
  normalizeCropRect,
  resolveEffectiveTexMaxDim,
  resolveExportDimensions,
} from '../../engines/gallery/rollGalleryMath';
import {
  ColorProbeResult,
  GalleryLightingSettings,
  RgbTuple,
  buildColorProbeResult,
  clampLightingSettings,
  kelvinToRgbTint,
} from '../../engines/gallery/colorFidelity';
import {
  AssetProgressSnapshot,
  sharedGalleryAssetManager,
} from '../../engines/gallery/materialAssetManager';
import {
  buildPlainCarpetSurface,
  createDefaultPlainCarpetConfig,
} from '../../engines/visualization/plainCarpetRenderer';
import { formatNum } from '../../utils/format';

const SHOWROOM_FLOOR_WIDTH_M = 52;
const SHOWROOM_FLOOR_DEPTH_M = 38;
const PLINTH_HEIGHT_M = 0.11;

export type GalleryViewPreset =
  | 'angled'
  | 'front'
  | 'angled_right'
  | 'angled_left'
  | 'three_quarter'
  | 'closeup'
  | 'closeup_group'
  | 'texture_detail'
  | 'full_showroom'
  | 'floor_carpet'
  | 'top_down'
  | 'compare'
  | 'custom';

export interface GalleryExportOptions {
  format: 'png' | 'jpeg' | 'webp';
  longEdge?: number;
  aspectRatio?: number;
  width?: number;
  height?: number;
  labelMode?: GalleryLabelMode;
  includeTitle?: boolean;
  includeHeightGauge?: boolean;
  includeSku?: boolean;
  includeDims?: boolean;
  watermarkText?: string;
  companyLogoDataUrl?: string | null;
  cleanMode?: boolean;
}

export interface GalleryExportResult {
  dataUrl: string;
  width: number;
  height: number;
  format: 'png' | 'jpeg' | 'webp';
  clamped: boolean;
  maxGpuDim: number;
}

export interface RollGalleryCanvasHandle {
  exportSnapshot: (
    formatOrOpts: 'png' | 'jpeg' | 'webp' | GalleryExportOptions,
    width?: number,
    height?: number,
  ) => string | null;
  exportSnapshotDetailed: (options: GalleryExportOptions) => Promise<GalleryExportResult | null>;
  resetCamera: () => void;
  getCameraState: () => GalleryCustomCamera | null;
  applyCameraState: (cam: GalleryCustomCamera) => void;
  sampleRollColorProbe: (u: number, v: number) => ColorProbeResult | null;
  getProcessedPreviewDataUrl: (rollId: string) => string | null;
  retryFailedAssets: () => void;
}

interface RollGalleryCanvas3DProps {
  gallery: RollGalleryState;
  catalog?: CatalogItem[];
  viewPreset: GalleryViewPreset;
  inspectSpinDeg?: number;
  onSelectRoll: (id: string) => void;
  onAssetsStatus?: (progress: AssetProgressSnapshot) => void;
}

interface ThemeSpec {
  bgHex: number;
  fogHex: number;
  floorBaseHex: string;
  floorVeinHex: string;
  floorGroutHex: string;
  floorRoughness: number;
  floorMetalness: number;
  floorEnvIntensity: number;
  wallHex: number;
  wallFluteDark: string;
  wallFluteLight: string;
  pilasterHex: number;
  plinthHex: number;
  trimHex: number;
  corniceHex: number;
  ledHex: number;
  ledIntensity: number;
  ceilingHex: number;
  slatHex: number;
  keyIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  fillIntensity: number;
  spotIntensity: number;
  spotColor: number;
  isCyclorama?: boolean;
}

const TEMPLATE_THEMES: Record<GalleryTemplate, ThemeSpec> = {
  dark_showroom: {
    bgHex: 0x090a0c,
    fogHex: 0x090a0c,
    floorBaseHex: '#b2997a',
    floorVeinHex: '#7d6447',
    floorGroutHex: 'rgba(54, 42, 30, 0.28)',
    floorRoughness: 0.15,
    floorMetalness: 0.1,
    floorEnvIntensity: 0.5,
    wallHex: 0x161618,
    wallFluteDark: 'rgba(0,0,0,0.42)',
    wallFluteLight: 'rgba(255,235,205,0.04)',
    pilasterHex: 0x1e1d1c,
    plinthHex: 0x0d0d0f,
    trimHex: 0x87643f,
    corniceHex: 0x2c2015,
    ledHex: 0xffd596,
    ledIntensity: 0.65,
    ceilingHex: 0x07080a,
    slatHex: 0x181a1f,
    keyIntensity: 0.62,
    hemiSkyHex: 0xf4f1eb,
    hemiGroundHex: 0x2d261f,
    hemiIntensity: 0.34,
    fillIntensity: 0.22,
    spotIntensity: 0.38,
    spotColor: 0xffe2b5,
  },
  light_gallery: {
    bgHex: 0xe6eaef,
    fogHex: 0xe6eaef,
    floorBaseHex: '#d9d3c9',
    floorVeinHex: '#b4aa9a',
    floorGroutHex: 'rgba(110, 102, 92, 0.22)',
    floorRoughness: 0.3,
    floorMetalness: 0.03,
    floorEnvIntensity: 0.24,
    wallHex: 0xf1f3f6,
    wallFluteDark: 'rgba(15,23,42,0.06)',
    wallFluteLight: 'rgba(255,255,255,0.45)',
    pilasterHex: 0xdce1e8,
    plinthHex: 0x22262f,
    trimHex: 0xa88a5d,
    corniceHex: 0x3b352e,
    ledHex: 0xfff3dc,
    ledIntensity: 0.24,
    ceilingHex: 0xcbd2dc,
    slatHex: 0xb6c0cd,
    keyIntensity: 0.66,
    hemiSkyHex: 0xffffff,
    hemiGroundHex: 0x9ca6b2,
    hemiIntensity: 0.42,
    fillIntensity: 0.26,
    spotIntensity: 0.26,
    spotColor: 0xfff8ed,
  },
  premium_gallery: {
    bgHex: 0x0f0c0a,
    fogHex: 0x0f0c0a,
    floorBaseHex: '#b89e7f',
    floorVeinHex: '#7d6245',
    floorGroutHex: 'rgba(68, 50, 32, 0.26)',
    floorRoughness: 0.18,
    floorMetalness: 0.09,
    floorEnvIntensity: 0.44,
    wallHex: 0x352418,
    wallFluteDark: 'rgba(0,0,0,0.48)',
    wallFluteLight: 'rgba(224,178,118,0.12)',
    pilasterHex: 0x422d1e,
    plinthHex: 0x110f0e,
    trimHex: 0xc49a52,
    corniceHex: 0x3c291b,
    ledHex: 0xffc778,
    ledIntensity: 0.72,
    ceilingHex: 0x0c0a08,
    slatHex: 0x261b12,
    keyIntensity: 0.64,
    hemiSkyHex: 0xf7ecd9,
    hemiGroundHex: 0x312318,
    hemiIntensity: 0.34,
    fillIntensity: 0.2,
    spotIntensity: 0.42,
    spotColor: 0xffdba0,
  },
  studio_neutral: {
    bgHex: 0x2b303a,
    fogHex: 0x2b303a,
    floorBaseHex: '#3c424d',
    floorVeinHex: '#353a44',
    floorGroutHex: 'rgba(0,0,0,0)',
    floorRoughness: 0.72,
    floorMetalness: 0.0,
    floorEnvIntensity: 0.1,
    wallHex: 0x353b45,
    wallFluteDark: 'rgba(0,0,0,0)',
    wallFluteLight: 'rgba(255,255,255,0)',
    pilasterHex: 0x353b45,
    plinthHex: 0x1b1f26,
    trimHex: 0x525c6b,
    corniceHex: 0x252a33,
    ledHex: 0xffffff,
    ledIntensity: 0.0,
    ceilingHex: 0x262b33,
    slatHex: 0x262b33,
    keyIntensity: 0.68,
    hemiSkyHex: 0xf8fafc,
    hemiGroundHex: 0x334155,
    hemiIntensity: 0.44,
    fillIntensity: 0.28,
    spotIntensity: 0.16,
    spotColor: 0xffffff,
    isCyclorama: true,
  },
};

const SIDE_DECOR_NEUTRAL_PALETTES: Array<{ baseHex: string; stripeHex: string; capRgb: [number, number, number] }> = [
  { baseHex: '#3e3933', stripeHex: '#2b2722', capRgb: [62, 57, 51] },
  { baseHex: '#4f4840', stripeHex: '#39332c', capRgb: [79, 72, 64] },
  { baseHex: '#2d333b', stripeHex: '#1f242b', capRgb: [45, 51, 59] },
  { baseHex: '#5a5146', stripeHex: '#403930', capRgb: [90, 81, 70] },
  { baseHex: '#463f38', stripeHex: '#312c27', capRgb: [70, 63, 56] },
];

let cachedIsSoftwareGl: boolean | null = null;

function isSoftwareRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  if (cachedIsSoftwareGl !== null) return cachedIsSoftwareGl;
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    cachedIsSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    cachedIsSoftwareGl = true;
  }
  return cachedIsSoftwareGl;
}

function resolveEffectiveLighting(g: RollGalleryState): GalleryLightingSettings {
  if (g.lighting) return clampLightingSettings(g.lighting);
  if (g.neutralLighting) {
    return clampLightingSettings({ displayMode: 'accurate' });
  }
  return clampLightingSettings({ displayMode: g.displayMode ?? 'realistic' });
}

function createShowroomFloorTexture(theme: ThemeSpec, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = theme.floorBaseHex;
    ctx.fillRect(0, 0, 512, 512);

    if (!theme.isCyclorama) {
      for (let i = 0; i < 190; i++) {
        const rx = (i * 97) % 512;
        const ry = (i * 173) % 512;
        const rad = 26 + (i % 52);
        const grad = ctx.createRadialGradient(rx, ry, 2, rx, ry, rad);
        grad.addColorStop(
          0,
          i % 2 === 0 ? 'rgba(255,248,236,0.095)' : 'rgba(28,20,12,0.08)',
        );
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(rx - rad, ry - rad, rad * 2, rad * 2);
      }

      ctx.strokeStyle = theme.floorVeinHex;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 1.5;
      for (let v = 0; v < 8; v++) {
        ctx.beginPath();
        const y0 = 28 + v * 62;
        ctx.moveTo(0, y0);
        ctx.bezierCurveTo(
          155,
          y0 + (v % 2 === 0 ? 22 : -18),
          350,
          y0 - (v % 2 === 0 ? 16 : -22),
          512,
          y0 + 5,
        );
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if (theme.floorGroutHex !== 'rgba(0,0,0,0)') {
        ctx.strokeStyle = theme.floorGroutHex;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(0, 0, 256, 256);
        ctx.strokeRect(256, 0, 256, 256);
        ctx.strokeRect(0, 256, 256, 256);
        ctx.strokeRect(256, 256, 256, 256);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(theme.isCyclorama ? 1 : 18, theme.isCyclorama ? 1 : 14);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWallPanelTexture(theme: ThemeSpec): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const col = new THREE.Color(theme.wallHex);
    ctx.fillStyle = `rgb(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)})`;
    ctx.fillRect(0, 0, 256, 256);
    if (!theme.isCyclorama) {
      ctx.fillStyle = theme.wallFluteDark;
      for (let x = 0; x < 256; x += 24) {
        ctx.fillRect(x, 0, 4, 256);
      }
      ctx.fillStyle = theme.wallFluteLight;
      for (let x = 4; x < 256; x += 24) {
        ctx.fillRect(x, 0, 2, 256);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 2);
  return tex;
}

function createSideDecorTexture(baseHex: string, stripeHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = stripeHex;
    for (let y = 0; y < 256; y += 8) {
      ctx.fillRect(0, y, 256, 2);
    }
    ctx.globalAlpha = 0.22;
    for (let x = 0; x < 256; x += 10) {
      ctx.fillRect(x, 0, 1, 256);
    }
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 6);
  return tex;
}

function createWeaveBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 4) {
      for (let x = 0; x < 256; x += 4) {
        const checker = (x / 4 + y / 4) % 2 === 0;
        const v = checker ? 148 : 108;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 3, 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Soft radial contact shadow placed on the plinth/floor under rolls. */
function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0,0,0,0.85)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.42)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Horizontal cylindrical shoulder AO/crevice gradient overlay (sits on top of outer roll mesh)
 * so tight shoulder-to-shoulder rolls at 2 cm gap unmistakably read as round cylinders.
 */
function createCylinderCreviceOverlayTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Smooth natural cosine-based cylindrical falloff (zero harsh black side stripes)
    for (let x = 0; x < 256; x++) {
      const u = x / 255;
      // thetaStart=PI => u=0.5 faces +Z front, u=0.25/0.75 face -X/+X shoulders, u=0/1 face -Z back
      const angle = (u - 0.5) * Math.PI * 2;
      const facing = Math.max(0, Math.cos(angle));
      const shade = Math.pow(1 - facing, 2.2) * 0.68;
      const a = Math.round(shade * 255);
      ctx.fillStyle = `rgb(${a},${a},${a})`;
      ctx.fillRect(x, 0, 1, 32);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function sampleDominantRgb(img: HTMLImageElement | null): RgbTuple {
  if (!img) return [150, 134, 112];
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (!ctx) return [150, 134, 112];
  ctx.drawImage(img, 0, 0, 16, 16);
  try {
    const data = ctx.getImageData(0, 0, 16, 16).data;
    let r = 0;
    let g = 0;
    let b = 0;
    const count = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
    }
    return [Math.round(r / count), Math.round(g / count), Math.round(b / count)];
  } catch {
    return [150, 134, 112];
  }
}

function sampleImageUvRgb(
  src: HTMLImageElement | HTMLCanvasElement | null,
  u: number,
  v: number,
): RgbTuple | null {
  if (!src) return null;
  const w = src instanceof HTMLImageElement ? src.naturalWidth : src.width;
  const h = src instanceof HTMLImageElement ? src.naturalHeight : src.height;
  if (!w || !h) return null;
  const x = Math.max(0, Math.min(w - 1, Math.round(u * (w - 1))));
  const y = Math.max(0, Math.min(h - 1, Math.round(v * (h - 1))));
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = 1;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  try {
    ctx.drawImage(src, x, y, 1, 1, 0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2]];
  } catch {
    return null;
  }
}

function createSpiralCapTexture(baseRgb: RgbTuple): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const [r, g, b] = baseRgb;
    ctx.fillStyle = `rgb(${Math.max(18, r - 18)}, ${Math.max(18, g - 18)}, ${Math.max(18, b - 18)})`;
    ctx.fillRect(0, 0, 256, 256);

    const cx = 128;
    const cy = 128;
    for (let rad = 28; rad <= 125; rad += 5.5) {
      const idx = Math.round(rad / 5.5);
      ctx.strokeStyle =
        idx % 2 === 0
          ? `rgba(${Math.min(255, r + 24)}, ${Math.min(255, g + 22)}, ${Math.min(255, b + 16)}, 0.58)`
          : 'rgba(14, 12, 10, 0.42)';
      ctx.lineWidth = idx % 2 === 0 ? 2.6 : 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Spiral seam cue
    ctx.strokeStyle = 'rgba(20, 16, 12, 0.45)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let t = 0; t < Math.PI * 10; t += 0.14) {
      const sr = 27 + (t / (Math.PI * 10)) * 96;
      const sx = cx + Math.cos(t) * sr;
      const sy = cy + Math.sin(t) * sr;
      if (t === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();

    // Thick cardboard inner core tube
    ctx.fillStyle = '#6c5138';
    ctx.beginPath();
    ctx.arc(cx, cy, 27, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#927355';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Hollow dark tube cavity
    ctx.fillStyle = '#0e0f13';
    ctx.beginPath();
    ctx.arc(cx, cy, 19, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function applyContrastAndSharpen(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  contrast: number,
  sharpness: number,
): void {
  const needsContrast = Math.abs(contrast - 1) > 0.015;
  const needsSharpen = sharpness > 0.02 && w * h <= 1600 * 1600;
  if (!needsContrast && !needsSharpen) return;
  try {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    if (needsContrast) {
      const c = contrast;
      for (let i = 0; i < data.length; i += 4) {
        data[i] = Math.max(0, Math.min(255, Math.round((data[i] - 128) * c + 128)));
        data[i + 1] = Math.max(0, Math.min(255, Math.round((data[i + 1] - 128) * c + 128)));
        data[i + 2] = Math.max(0, Math.min(255, Math.round((data[i + 2] - 128) * c + 128)));
      }
    }

    if (needsSharpen) {
      const copy = new Uint8ClampedArray(data);
      const amt = Math.min(0.65, sharpness * 0.45);
      const stride = w * 4;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * stride + x * 4;
          for (let ch = 0; ch < 3; ch++) {
            const center = copy[i + ch];
            const blur =
              (copy[i - 4 + ch] +
                copy[i + 4 + ch] +
                copy[i - stride + ch] +
                copy[i + stride + ch]) *
              0.25;
            data[i + ch] = Math.max(0, Math.min(255, Math.round(center + (center - blur) * amt)));
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Ignore tainted canvas safely
  }
}

function buildProcessedRollCanvas(
  img: HTMLImageElement | null,
  roll: RollGalleryItem,
  targetMaxDim: number,
  contrast: number,
  preserveOriginalColor: boolean,
): HTMLCanvasElement {
  const crop = normalizeCropRect(roll.cropRect);
  const srcW = img ? Math.max(16, Math.round(crop.width * img.naturalWidth)) : 512;
  const srcH = img ? Math.max(16, Math.round(crop.height * img.naturalHeight)) : 512;
  const rot90 = roll.orientationDeg === 90 || roll.orientationDeg === 270;
  const scale = Math.min(1, targetMaxDim / Math.max(srcW, srcH));
  const dw = Math.max(32, Math.round(srcW * scale));
  const dh = Math.max(32, Math.round(srcH * scale));

  const outW = rot90 ? dh : dw;
  const outH = rot90 ? dw : dh;
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (!img) {
    ctx.fillStyle = '#4c463d';
    ctx.fillRect(0, 0, outW, outH);
    ctx.strokeStyle = 'rgba(245, 196, 81, 0.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, outW - 8, outH - 8);
    return canvas;
  }

  const sx = Math.round(crop.x * img.naturalWidth);
  const sy = Math.round(crop.y * img.naturalHeight);
  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((roll.orientationDeg * Math.PI) / 180);
  ctx.drawImage(img, sx, sy, srcW, srcH, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();

  if (!preserveOriginalColor) {
    applyContrastAndSharpen(ctx, outW, outH, contrast, roll.detailSharpness ?? 0);
  }
  return canvas;
}

function buildPlainGallerySurfaceCanvas(
  img: HTMLImageElement | null,
  roll: RollGalleryItem,
  widthM: number,
  lengthM: number,
  targetMaxDim: number,
): HTMLCanvasElement {
  const crop = normalizeCropRect(roll.cropRect);
  const pileDensity = clampNumber(roll.plainCarpetScale ?? 1, 0.25, 3);
  const dim = Math.min(1536, Math.max(512, targetMaxDim));
  const config = createDefaultPlainCarpetConfig({
    rotationDeg: roll.orientationDeg,
    pileDensity,
    cropMargins: {
      top: Math.min(0.45, Math.max(0, crop.y)),
      left: Math.min(0.45, Math.max(0, crop.x)),
      right: Math.min(0.45, Math.max(0, 1 - crop.x - crop.width)),
      bottom: Math.min(0.45, Math.max(0, 1 - crop.y - crop.height)),
    },
  });
  return (
    buildPlainCarpetSurface(img, config, widthM, lengthM, dim, dim) ??
    buildProcessedRollCanvas(img, roll, dim, 1.0, true)
  );
}

function disposeMaterialTextures(
  mat: THREE.Material | THREE.Material[],
  protectedTextures?: Set<THREE.Texture>,
  seenMaterials?: Set<THREE.Material>,
  seenTextures?: Set<THREE.Texture>,
): void {
  const list = Array.isArray(mat) ? mat : [mat];
  list.forEach((m) => {
    if (seenMaterials?.has(m)) return;
    seenMaterials?.add(m);
    for (const key of Object.keys(m)) {
      const val = (m as unknown as Record<string, unknown>)[key];
      if (val && (val as THREE.Texture).isTexture) {
        const tex = val as THREE.Texture;
        if (protectedTextures?.has(tex) || seenTextures?.has(tex)) continue;
        seenTextures?.add(tex);
        tex.dispose();
      }
    }
    m.dispose();
  });
}

function disposeObjectSubtree(
  root: THREE.Object3D,
  protectedTextures?: Set<THREE.Texture>,
): void {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMaterials = new Set<THREE.Material>();
  const seenTextures = new Set<THREE.Texture>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !seenGeos.has(mesh.geometry)) {
      seenGeos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      disposeMaterialTextures(mesh.material, protectedTextures, seenMaterials, seenTextures);
    }
  });
}

function loadOptionalLogo(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export const RollGalleryCanvas3D = forwardRef<RollGalleryCanvasHandle, RollGalleryCanvas3DProps>(
  function RollGalleryCanvas3D(
    { gallery, catalog, viewPreset, inspectSpinDeg = 0, onSelectRoll, onAssetsStatus },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [webglError, setWebglError] = useState<string | null>(null);
    const [contextLost, setContextLost] = useState(false);
    const [assetProgress, setAssetProgress] = useState<AssetProgressSnapshot>({
      total: 0,
      loaded: 0,
      failed: [],
      isComplete: true,
    });
    const [projectedLabels, setProjectedLabels] = useState<{
      compactMode: boolean;
      labels: ProjectedRollLabelPlacement[];
    }>({ compactMode: false, labels: [] });

    const galleryRef = useRef(gallery);
    galleryRef.current = gallery;
    const catalogRef = useRef(catalog);
    catalogRef.current = catalog;
    const viewPresetRef = useRef(viewPreset);
    viewPresetRef.current = viewPreset;
    const inspectSpinRef = useRef(inspectSpinDeg);
    inspectSpinRef.current = inspectSpinDeg;
    const onSelectRollRef = useRef(onSelectRoll);
    onSelectRollRef.current = onSelectRoll;
    const onAssetsStatusRef = useRef(onAssetsStatus);
    onAssetsStatusRef.current = onAssetsStatus;

    const threeRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      envMap: THREE.Texture;
      stageGroup: THREE.Group;
      rollsGroup: THREE.Group;
      lightsGroup: THREE.Group;
      contactShadowTex: THREE.CanvasTexture;
      bumpTex: THREE.CanvasTexture;
      creviceTex: THREE.CanvasTexture;
      protectedTextures: Set<THREE.Texture>;
      isSoftwareGl: boolean;
      gpuMaxTexSize: number;
      maxAniso: number;
      clickableMeshes: THREE.Object3D[];
      rollGroupsById: Map<string, THREE.Group>;
      rollOuterMeshesById: Map<string, THREE.Mesh>;
      selectionRingsById: Map<string, THREE.Mesh>;
      processedCanvasByRollId: Map<string, HTMLCanvasElement>;
      desiredCamPos: THREE.Vector3 | null;
      desiredTarget: THREE.Vector3 | null;
      transitionActive: boolean;
      lastStageSig: string;
      requestRender: () => void;
      updateProjectedLabelsNow: () => void;
      syncSceneNow: (forceRetryUrls?: string[]) => Promise<void>;
    } | null>(null);

    const computeDesiredCamera = (
      g: RollGalleryState,
      preset: GalleryViewPreset,
      aspect: number,
    ): { camPos: THREE.Vector3; target: THREE.Vector3; fov: number } => {
      const fov = clampNumber(g.cameraFovDeg ?? 34, 22, 58);
      if (preset === 'custom' && g.customCamera) {
        return {
          camPos: new THREE.Vector3(...g.customCamera.position),
          target: new THREE.Vector3(...g.customCamera.target),
          fov: clampNumber(g.customCamera.fov, 22, 58),
        };
      }
      const layout = computeGalleryRowLayout(g.rolls, g.spacingCm, fov, aspect);
      const selIdx = Math.max(
        0,
        g.rolls.findIndex((r) => r.id === g.selectedRollId),
      );
      const selRoll = g.rolls[selIdx] ?? g.rolls[0];

      if ((preset === 'closeup' || preset === 'compare') && selRoll) {
        const x = layout.positionsX[selIdx] ?? 0;
        const radius = selRoll.diameterCm / 100 / 2;
        const targetY = PLINTH_HEIGHT_M + selRoll.heightM * 0.52;
        const dist = Math.max(1.36, radius * 4.5 + selRoll.heightM * 0.28);
        return {
          camPos: new THREE.Vector3(
            x + (preset === 'compare' ? dist * 0.14 : dist * 0.34),
            targetY + (preset === 'compare' ? 0.08 : 0.22),
            dist * 0.96,
          ),
          target: new THREE.Vector3(x, targetY, 0),
          fov,
        };
      }
      if (preset === 'texture_detail' && selRoll) {
        const x = layout.positionsX[selIdx] ?? 0;
        const radius = selRoll.diameterCm / 100 / 2;
        const targetY = PLINTH_HEIGHT_M + selRoll.heightM * 0.5;
        const dist = Math.max(0.88, radius * 3.15);
        return {
          camPos: new THREE.Vector3(x + dist * 0.12, targetY + 0.04, dist),
          target: new THREE.Vector3(x, targetY, radius * 0.2),
          fov: Math.min(fov, 30),
        };
      }
      if (preset === 'closeup_group') {
        const dist = layout.cameraDistance * 0.82;
        return {
          camPos: new THREE.Vector3(Math.sin(0.16) * dist, layout.cameraTargetY + 0.08, Math.cos(0.16) * dist),
          target: new THREE.Vector3(0, layout.cameraTargetY + 0.04, 0),
          fov,
        };
      }
      if (preset === 'full_showroom') {
        const dist = layout.cameraDistance * 1.28;
        return {
          camPos: new THREE.Vector3(Math.sin(0.28) * dist, layout.cameraTargetY + 0.48, Math.cos(0.28) * dist),
          target: new THREE.Vector3(-0.08, layout.cameraTargetY + 0.18, -0.35),
          fov: Math.max(fov, 38),
        };
      }
      if (preset === 'floor_carpet') {
        const dist = layout.cameraDistance * 1.1;
        return {
          camPos: new THREE.Vector3(Math.sin(0.24) * dist, 1.85, Math.cos(0.24) * dist),
          target: new THREE.Vector3(0, 1.05, 0.55),
          fov: Math.max(fov, 38),
        };
      }
      if (preset === 'top_down') {
        const activeMode: GalleryFloorMode =
          g.floorMode && g.floorMode !== 'showroom'
            ? g.floorMode
            : g.carpetFloorFromSelectedRoll
              ? 'full'
              : 'showroom';
        // Slight Z offset avoids OrbitControls gimbal lock while maintaining a ~90° vertical overhead view
        const topFov = Math.max(fov, 40);
        const spanW = Math.max(4.6, layout.totalSpanM + 2.8);
        const targetZ =
          activeMode === 'front_area'
            ? 2.1
            : activeMode === 'runner'
              ? 2.7
              : activeMode === 'unrolled'
                ? 2.2
                : activeMode === 'full'
                  ? 1.9
                  : 1.3;
        const heightY =
          activeMode === 'full'
            ? Math.max(14, spanW * 1.18 + 6.0)
            : activeMode === 'runner' || activeMode === 'front_area' || activeMode === 'unrolled'
              ? Math.max(12.5, spanW * 1.1 + 5.2)
              : Math.max(12.5, spanW * 1.12 + 5.2);
        return {
          camPos: new THREE.Vector3(0, heightY, targetZ + 0.08),
          target: new THREE.Vector3(0, 0.0, targetZ),
          fov: topFov,
        };
      }
      if (preset === 'front') {
        const dist = layout.cameraDistance * 0.96;
        return {
          camPos: new THREE.Vector3(0, layout.cameraTargetY + 0.06, dist),
          target: new THREE.Vector3(0, layout.cameraTargetY, -0.04),
          fov,
        };
      }
      if (preset === 'angled_left') {
        const dist = layout.cameraDistance * 1.0;
        const az = -0.34;
        return {
          camPos: new THREE.Vector3(Math.sin(az) * dist, layout.cameraTargetY + 0.12, Math.cos(az) * dist),
          target: new THREE.Vector3(0.06, layout.cameraTargetY, -0.1),
          fov,
        };
      }
      if (preset === 'angled_right') {
        const dist = layout.cameraDistance * 1.0;
        const az = 0.34;
        return {
          camPos: new THREE.Vector3(Math.sin(az) * dist, layout.cameraTargetY + 0.12, Math.cos(az) * dist),
          target: new THREE.Vector3(-0.06, layout.cameraTargetY, -0.1),
          fov,
        };
      }
      if (preset === 'three_quarter') {
        const dist = layout.cameraDistance * 1.04;
        const az = 0.52;
        return {
          camPos: new THREE.Vector3(Math.sin(az) * dist, layout.cameraTargetY + 0.2, Math.cos(az) * dist),
          target: new THREE.Vector3(-0.08, layout.cameraTargetY - 0.04, -0.12),
          fov,
        };
      }
      // Default 'angled': realistic architectural 3/4 matching reference photo composition
      const az = 0.27;
      const dist = layout.cameraDistance * 0.99;
      return {
        camPos: new THREE.Vector3(Math.sin(az) * dist, layout.cameraTargetY + 0.1, Math.cos(az) * dist),
        target: new THREE.Vector3(-0.06, layout.cameraTargetY, -0.1),
        fov,
      };
    };

    const drawExportOverlays = async (
      c2d: CanvasRenderingContext2D,
      g: RollGalleryState,
      width: number,
      height: number,
      camera: THREE.PerspectiveCamera,
      options: GalleryExportOptions,
    ) => {
      const labelMode: GalleryLabelMode = options.cleanMode
        ? 'clean'
        : options.labelMode ?? g.labelMode ?? (g.showMaterialNames ? 'names' : 'clean');
      const showTitle = options.cleanMode
        ? false
        : options.includeTitle ?? (g.showCollectionTitle && labelMode !== 'clean');
      const showGauge = options.cleanMode
        ? false
        : options.includeHeightGauge ?? (g.showHeightIndicator && labelMode !== 'clean' && labelMode !== 'title_only');

      const layout = computeGalleryRowLayout(g.rolls, g.spacingCm, camera.fov, width / height);
      const scaleK = Math.max(0.75, Math.min(2.4, Math.min(width / 1280, height / 720)));

      if (showTitle && g.collectionName.trim()) {
        c2d.save();
        const title = g.collectionName.trim();
        const fontPx = Math.round(24 * scaleK);
        c2d.font = `700 ${fontPx}px Cairo, sans-serif`;
        const textW = c2d.measureText(title).width;
        const boxW = Math.min(width * 0.56, Math.max(240 * scaleK, textW + 56 * scaleK));
        const boxH = Math.round(52 * scaleK);
        const bx = (width - boxW) / 2;
        const by = Math.round(22 * scaleK);
        c2d.fillStyle = 'rgba(12, 14, 18, 0.9)';
        c2d.strokeStyle = 'rgba(205, 169, 92, 0.52)';
        c2d.lineWidth = Math.max(1.2, 1.5 * scaleK);
        c2d.beginPath();
        c2d.roundRect(bx, by, boxW, boxH, 8 * scaleK);
        c2d.fill();
        c2d.stroke();
        c2d.fillStyle = '#F8FAFC';
        c2d.textAlign = 'center';
        c2d.textBaseline = 'middle';
        c2d.fillText(title, width / 2, by + boxH / 2 + 1);
        c2d.restore();
      }

      if (showGauge && g.rolls.length > 0) {
        const hLabel = `${formatNum(g.rolls[0].heightM)} متر`;
        c2d.save();
        const lineX = Math.round(52 * scaleK);
        const topY = height * 0.2;
        const botY = height * 0.8;
        c2d.strokeStyle = 'rgba(255,255,255,0.92)';
        c2d.fillStyle = 'rgba(255,255,255,0.95)';
        c2d.lineWidth = Math.max(2, 2.2 * scaleK);
        c2d.beginPath();
        c2d.moveTo(lineX, topY);
        c2d.lineTo(lineX, botY);
        c2d.stroke();
        const arr = 7 * scaleK;
        c2d.beginPath();
        c2d.moveTo(lineX, topY);
        c2d.lineTo(lineX - arr * 0.8, topY + arr * 1.4);
        c2d.lineTo(lineX + arr * 0.8, topY + arr * 1.4);
        c2d.closePath();
        c2d.fill();
        c2d.beginPath();
        c2d.moveTo(lineX, botY);
        c2d.lineTo(lineX - arr * 0.8, botY - arr * 1.4);
        c2d.lineTo(lineX + arr * 0.8, botY - arr * 1.4);
        c2d.closePath();
        c2d.fill();

        const fontPx = Math.round(17 * scaleK);
        c2d.font = `700 ${fontPx}px Cairo, sans-serif`;
        const lw = c2d.measureText(hLabel).width + 18 * scaleK;
        const lh = 30 * scaleK;
        const ly = (topY + botY) / 2 - lh / 2;
        c2d.fillStyle = 'rgba(10, 12, 16, 0.84)';
        c2d.beginPath();
        c2d.roundRect(lineX + 10 * scaleK, ly, lw, lh, 5 * scaleK);
        c2d.fill();
        c2d.fillStyle = '#FFFFFF';
        c2d.textAlign = 'center';
        c2d.textBaseline = 'middle';
        c2d.fillText(hLabel, lineX + 10 * scaleK + lw / 2, (topY + botY) / 2 + 1);
        c2d.restore();
      }

      if ((labelMode === 'names' || labelMode === 'numbers') && g.rolls.length > 0) {
        const proj = new THREE.Vector3();
        const rawInputs = g.rolls.map((roll, idx) => {
          const wx = layout.positionsX[idx] ?? 0;
          proj.set(wx, 0.04, (roll.diameterCm / 100) * 0.56);
          proj.project(camera);
          return {
            rollId: roll.id,
            index: idx,
            name: roll.name,
            sku: roll.sku,
            screenX: ((proj.x + 1) / 2) * width,
            screenY: (-(proj.y - 1) / 2) * height + 18 * scaleK,
          };
        });
        const placed = computeProjectedLabelLayout(rawInputs, width, 2);
        const useNumbers = labelMode === 'numbers' || placed.compactMode;

        c2d.save();
        c2d.textAlign = 'center';
        c2d.textBaseline = 'middle';
        placed.labels.forEach((lbl) => {
          const roll = g.rolls[lbl.index];
          const extra =
            !useNumbers && options.includeSku && roll.sku
              ? ` · ${roll.sku}`
              : !useNumbers && options.includeDims
                ? ` (${formatNum(roll.heightM)}m)`
                : '';
          const text = useNumbers ? `${lbl.index + 1}` : `${lbl.name.slice(0, 15)}${extra}`;
          const fontPx = Math.round((useNumbers ? 13 : 12) * scaleK);
          c2d.font = `700 ${fontPx}px Cairo, sans-serif`;
          const bw = useNumbers ? 26 * scaleK : Math.max(76 * scaleK, c2d.measureText(text).width + 18 * scaleK);
          const bh = 24 * scaleK;
          const sy = Math.min(height - bh - (useNumbers ? 44 * scaleK : 12 * scaleK), lbl.screenY + lbl.rowOffsetPx * scaleK);
          c2d.fillStyle = 'rgba(10, 13, 20, 0.88)';
          c2d.strokeStyle = 'rgba(245, 196, 81, 0.48)';
          c2d.lineWidth = Math.max(1, scaleK * 0.9);
          c2d.beginPath();
          c2d.roundRect(lbl.clampedX - bw / 2, sy - bh / 2, bw, bh, useNumbers ? 999 : 5 * scaleK);
          c2d.fill();
          c2d.stroke();
          c2d.fillStyle = '#F5C451';
          c2d.fillText(text, lbl.clampedX, sy + 1);
        });

        if (useNumbers) {
          // Draw crisp legend footer bar for compact/numbered mode
          const legendH = Math.round(34 * scaleK);
          const ly = height - legendH - 8 * scaleK;
          c2d.fillStyle = 'rgba(8, 12, 20, 0.82)';
          c2d.beginPath();
          c2d.roundRect(16 * scaleK, ly, width - 32 * scaleK, legendH, 6 * scaleK);
          c2d.fill();
          const legendText = g.rolls
            .map((r, i) => {
              const skuPart = options.includeSku && r.sku ? ` (${r.sku})` : '';
              return `${i + 1}. ${r.name.slice(0, 14)}${skuPart}`;
            })
            .join('   |   ');
          const lFont = Math.max(10, Math.round(11 * scaleK));
          c2d.font = `600 ${lFont}px Cairo, sans-serif`;
          c2d.fillStyle = '#E2E8F0';
          c2d.fillText(legendText.slice(0, 180), width / 2, ly + legendH / 2 + 1);
        }
        c2d.restore();
      }

      if (options.companyLogoDataUrl && !options.cleanMode) {
        const logoImg = await loadOptionalLogo(options.companyLogoDataUrl);
        if (logoImg && logoImg.naturalWidth > 0) {
          const maxLogoH = Math.round(52 * scaleK);
          const maxLogoW = Math.round(150 * scaleK);
          const sc = Math.min(maxLogoW / logoImg.naturalWidth, maxLogoH / logoImg.naturalHeight);
          const lw = logoImg.naturalWidth * sc;
          const lh = logoImg.naturalHeight * sc;
          c2d.save();
          c2d.globalAlpha = 0.92;
          c2d.drawImage(logoImg, width - lw - 24 * scaleK, 20 * scaleK, lw, lh);
          c2d.restore();
        }
      }

      if (options.watermarkText?.trim() && !options.cleanMode) {
        c2d.save();
        c2d.font = `700 ${Math.round(14 * scaleK)}px Cairo, sans-serif`;
        c2d.fillStyle = 'rgba(255, 255, 255, 0.42)';
        c2d.textAlign = 'right';
        c2d.textBaseline = 'bottom';
        c2d.fillText(options.watermarkText.trim(), width - 20 * scaleK, height - 14 * scaleK);
        c2d.restore();
      }
    };

    const runExportInternal = async (
      options: GalleryExportOptions,
    ): Promise<GalleryExportResult | null> => {
      const ctx = threeRef.current;
      const mount = mountRef.current;
      if (!ctx || !mount) return null;
      if (ctx.renderer.getContext()?.isContextLost()) return null;

      const { renderer, scene, camera, selectionRingsById } = ctx;
      const gl = renderer.getContext();
      const maxRbSize = Math.min(
        4096,
        Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096),
        Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096),
      );
      const maxGpuDim = ctx.isSoftwareGl ? Math.min(maxRbSize, 3840) : maxRbSize;

      const resolved =
        options.width && options.height
          ? resolveExportDimensions(
              Math.max(options.width, options.height),
              options.width / options.height,
              maxGpuDim,
            )
          : resolveExportDimensions(
              options.longEdge ?? 1920,
              options.aspectRatio ?? 16 / 9,
              maxGpuDim,
            );

      const prevW = mount.clientWidth || 1280;
      const prevH = mount.clientHeight || 720;
      const prevPixelRatio = renderer.getPixelRatio();
      const prevPos = camera.position.clone();
      const prevFov = camera.fov;
      const prevAspect = camera.aspect;
      const prevTarget = ctx.controls.target.clone();

      const rings = Array.from(selectionRingsById.values());
      const prevVis = rings.map((r) => r.visible);
      rings.forEach((ring) => {
        ring.visible = false;
      });

      try {
        const g = galleryRef.current;
        const aspect = resolved.width / resolved.height;
        const refit = computeDesiredCamera(g, viewPresetRef.current, aspect);
        camera.fov = refit.fov;
        camera.aspect = aspect;
        camera.position.copy(refit.camPos);
        camera.lookAt(refit.target);
        camera.updateProjectionMatrix();

        renderer.setPixelRatio(1);
        renderer.setSize(resolved.width, resolved.height, false);
        renderer.render(scene, camera);

        const out = document.createElement('canvas');
        out.width = resolved.width;
        out.height = resolved.height;
        const c2d = out.getContext('2d');
        if (!c2d) return null;
        c2d.drawImage(renderer.domElement, 0, 0, resolved.width, resolved.height);

        await drawExportOverlays(c2d, g, resolved.width, resolved.height, camera, options);

        const mime =
          options.format === 'jpeg'
            ? 'image/jpeg'
            : options.format === 'webp'
              ? 'image/webp'
              : 'image/png';
        const dataUrl = out.toDataURL(
          mime,
          options.format === 'png' ? undefined : 0.93,
        );
        return {
          dataUrl,
          width: resolved.width,
          height: resolved.height,
          format: options.format,
          clamped: resolved.clamped,
          maxGpuDim,
        };
      } finally {
        rings.forEach((ring, idx) => {
          ring.visible = prevVis[idx];
        });
        camera.position.copy(prevPos);
        camera.fov = prevFov;
        camera.aspect = prevAspect;
        camera.lookAt(prevTarget);
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(prevPixelRatio);
        renderer.setSize(prevW, prevH, false);
        renderer.render(scene, camera);
      }
    };

    const runExportSync = (
      format: 'png' | 'jpeg' | 'webp',
      width = 1600,
      height = 900,
    ): string | null => {
      const ctx = threeRef.current;
      const mount = mountRef.current;
      if (!ctx || !mount) return null;
      if (ctx.renderer.getContext()?.isContextLost()) return null;

      const { renderer, scene, camera, selectionRingsById } = ctx;
      const prevW = mount.clientWidth || 1280;
      const prevH = mount.clientHeight || 720;
      const prevPixelRatio = renderer.getPixelRatio();
      const rings = Array.from(selectionRingsById.values());
      const prevVis = rings.map((r) => r.visible);
      rings.forEach((ring) => {
        ring.visible = false;
      });
      try {
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
        const out = document.createElement('canvas');
        out.width = width;
        out.height = height;
        const c2d = out.getContext('2d');
        if (!c2d) return null;
        c2d.drawImage(renderer.domElement, 0, 0, width, height);
        const mime =
          format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
        return out.toDataURL(mime, format === 'png' ? undefined : 0.92);
      } finally {
        rings.forEach((ring, idx) => {
          ring.visible = prevVis[idx];
        });
        renderer.setPixelRatio(prevPixelRatio);
        renderer.setSize(prevW, prevH, false);
        camera.aspect = prevW / Math.max(1, prevH);
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      }
    };

    useImperativeHandle(
      ref,
      () => ({
        resetCamera: () => {
          const ctx = threeRef.current;
          if (!ctx) return;
          const aspect =
            (containerRef.current?.clientWidth || 16) /
            Math.max(1, containerRef.current?.clientHeight || 9);
          const { camPos, target, fov } = computeDesiredCamera(
            galleryRef.current,
            viewPresetRef.current === 'custom' ? 'angled' : viewPresetRef.current,
            aspect,
          );
          ctx.camera.fov = fov;
          ctx.camera.updateProjectionMatrix();
          ctx.desiredCamPos = camPos;
          ctx.desiredTarget = target;
          ctx.transitionActive = true;
          ctx.requestRender();
        },
        getCameraState: () => {
          const ctx = threeRef.current;
          if (!ctx) return null;
          return {
            position: [
              Math.round(ctx.camera.position.x * 1000) / 1000,
              Math.round(ctx.camera.position.y * 1000) / 1000,
              Math.round(ctx.camera.position.z * 1000) / 1000,
            ],
            target: [
              Math.round(ctx.controls.target.x * 1000) / 1000,
              Math.round(ctx.controls.target.y * 1000) / 1000,
              Math.round(ctx.controls.target.z * 1000) / 1000,
            ],
            fov: Math.round(ctx.camera.fov * 10) / 10,
          };
        },
        applyCameraState: (cam: GalleryCustomCamera) => {
          const ctx = threeRef.current;
          if (!ctx) return;
          ctx.camera.fov = clampNumber(cam.fov, 22, 58);
          ctx.camera.updateProjectionMatrix();
          ctx.desiredCamPos = new THREE.Vector3(...cam.position);
          ctx.desiredTarget = new THREE.Vector3(...cam.target);
          ctx.transitionActive = !ctx.isSoftwareGl;
          if (ctx.isSoftwareGl) {
            ctx.camera.position.set(...cam.position);
            ctx.controls.target.set(...cam.target);
            ctx.controls.update();
          }
          ctx.requestRender();
        },
        exportSnapshot: (formatOrOpts, width = 1600, height = 900) => {
          if (typeof formatOrOpts === 'string') {
            return runExportSync(formatOrOpts, width, height);
          }
          return runExportSync(formatOrOpts.format, formatOrOpts.width ?? width, formatOrOpts.height ?? height);
        },
        exportSnapshotDetailed: (options: GalleryExportOptions) => runExportInternal(options),
        sampleRollColorProbe: (u: number, v: number) => {
          const ctx = threeRef.current;
          const g = galleryRef.current;
          const roll = g.rolls.find((r) => r.id === g.selectedRollId) ?? g.rolls[0];
          if (!ctx || !roll) return null;
          const origImg = sharedGalleryAssetManager.get(roll.imageUrl);
          const origRgb = sampleImageUvRgb(origImg, u, v);
          if (!origRgb) return null;

          const procCanvas = ctx.processedCanvasByRollId.get(roll.id) ?? null;
          const procRgb = sampleImageUvRgb(procCanvas, u, v) ?? origRgb;

          let renderedRgb: RgbTuple | null = null;
          try {
            const outer = ctx.rollOuterMeshesById.get(roll.id);
            const gl = ctx.renderer.getContext();
            if (outer && gl && !gl.isContextLost()) {
              const worldCenter = new THREE.Vector3();
              outer.getWorldPosition(worldCenter);
              worldCenter.z += (roll.diameterCm / 100) * 0.49;
              worldCenter.project(ctx.camera);
              const px = Math.round(((worldCenter.x + 1) / 2) * ctx.renderer.domElement.width);
              const py = Math.round(((worldCenter.y + 1) / 2) * ctx.renderer.domElement.height);
              if (
                px >= 0 &&
                py >= 0 &&
                px < ctx.renderer.domElement.width &&
                py < ctx.renderer.domElement.height
              ) {
                const pixel = new Uint8Array(4);
                gl.readPixels(px, py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
                renderedRgb = [pixel[0], pixel[1], pixel[2]];
              }
            }
          } catch {
            renderedRgb = null;
          }

          return buildColorProbeResult(u, v, origRgb, procRgb, renderedRgb);
        },
        getProcessedPreviewDataUrl: (rollId: string) => {
          const ctx = threeRef.current;
          const c = ctx?.processedCanvasByRollId.get(rollId);
          if (!c) return null;
          try {
            return c.toDataURL('image/png');
          } catch {
            return null;
          }
        },
        retryFailedAssets: () => {
          const ctx = threeRef.current;
          if (!ctx) return;
          const urls = galleryRef.current.rolls.map((r) => r.imageUrl);
          void ctx.syncSceneNow(urls);
        },
      }),
      [],
    );

    // Initialize WebGLRenderer & Three.js scene ONCE on mount
    useEffect(() => {
      const mount = mountRef.current;
      const container = containerRef.current;
      if (!mount || !container) return;

      const canvasEl = document.createElement('canvas');
      const attrs: WebGLContextAttributes = {
        antialias: cachedIsSoftwareGl === null ? true : !cachedIsSoftwareGl,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
        alpha: false,
      };
      const glCtx =
        (canvasEl.getContext('webgl2', attrs) as WebGL2RenderingContext | null) ||
        (canvasEl.getContext('webgl', attrs) as WebGLRenderingContext | null);

      if (!glCtx || glCtx.isContextLost()) {
        setWebglError('تعذّر إنشاء سياق العرض ثلاثي الأبعاد (WebGL). أعد تحميل الصفحة أو فعّل تسريع الرسوميات في المتصفح.');
        return;
      }

      const isSoftwareGl = isSoftwareRenderer(glCtx);
      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          canvas: canvasEl,
          context: glCtx,
          antialias: attrs.antialias,
          preserveDrawingBuffer: true,
          powerPreference: 'default',
        });
      } catch {
        setWebglError('متصفحك لا يدعم WebGL أو تم تعطيل الرسوميات ثلاثية الأبعاد.');
        return;
      }

      setWebglError(null);
      setContextLost(false);

      const theme0 = TEMPLATE_THEMES[galleryRef.current.template] ?? TEMPLATE_THEMES.dark_showroom;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.96;
      renderer.setClearColor(theme0.bgHex, 1);
      const qualityPreset0 =
        GALLERY_QUALITY_PRESETS.find((q) => q.id === (galleryRef.current.qualityPreset ?? 'auto')) ??
        GALLERY_QUALITY_PRESETS[0];
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, qualityPreset0.dprCap),
      );
      renderer.shadowMap.enabled = !isSoftwareGl;
      // FP14-01: Three.js r187 removed PCFSoftShadowMap — use PCFShadowMap cleanly
      renderer.shadowMap.type = THREE.PCFShadowMap;

      let lastCanvasW = container.clientWidth || 960;
      let lastCanvasH = container.clientHeight || 540;
      renderer.setSize(lastCanvasW, lastCanvasH, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      mount.innerHTML = '';
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(theme0.bgHex);
      scene.fog = new THREE.Fog(theme0.fogHex, 18, 52);

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envMap = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envMap;
      pmremGenerator.dispose();

      const initCam = computeDesiredCamera(
        galleryRef.current,
        viewPresetRef.current,
        lastCanvasW / Math.max(1, lastCanvasH),
      );
      const camera = new THREE.PerspectiveCamera(
        initCam.fov,
        lastCanvasW / Math.max(1, lastCanvasH),
        0.1,
        85,
      );
      camera.position.copy(initCam.camPos);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.copy(initCam.target);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.07;
      controls.minPolarAngle = 0.01;
      controls.maxPolarAngle = Math.PI * 0.492;
      controls.minDistance = 0.72;
      controls.maxDistance = 42;
      controls.update();

      const stageGroup = new THREE.Group();
      const rollsGroup = new THREE.Group();
      const lightsGroup = new THREE.Group();
      scene.add(lightsGroup, stageGroup, rollsGroup);

      const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 1);
      const gpuMaxTexSize = Number(renderer.capabilities.maxTextureSize || 4096);
      const bumpTex = createWeaveBumpTexture(maxAniso);
      const contactShadowTex = createContactShadowTexture();
      const creviceTex = createCylinderCreviceOverlayTexture();
      const protectedTextures = new Set<THREE.Texture>([
        bumpTex,
        contactShadowTex,
        creviceTex,
        envMap,
      ]);

      let frameId = 0;
      let timerId = 0;
      let fallbackStageTimerId = 0;
      let labelTimerId = 0;
      let activeSync: WebGLSync | null = null;
      let renderBusy = false;
      let renderDirty = false;
      let disposed = false;
      let suppressControlsEvents = false;
      let syncSeq = 0;
      let lastFrameMs = performance.now();

      const updateProjectedLabelsNow = () => {
        if (disposed || !containerRef.current || !threeRef.current) return;
        const g = galleryRef.current;
        const labelMode: GalleryLabelMode =
          g.labelMode ?? (g.showMaterialNames ? 'names' : 'clean');
        if (labelMode !== 'names' && labelMode !== 'numbers') {
          setProjectedLabels((prev) => (prev.labels.length === 0 ? prev : { compactMode: false, labels: [] }));
          return;
        }
        const cw = containerRef.current.clientWidth;
        const ch = containerRef.current.clientHeight;
        if (cw <= 0 || ch <= 0 || g.rolls.length === 0) return;

        const layout = computeGalleryRowLayout(g.rolls, g.spacingCm, camera.fov, cw / ch);
        const proj = new THREE.Vector3();
        const inputs = g.rolls.map((roll, idx) => {
          const wx = layout.positionsX[idx] ?? 0;
          proj.set(wx, 0.03, (roll.diameterCm / 100) * 0.56);
          proj.project(camera);
          return {
            rollId: roll.id,
            index: idx,
            name: roll.name,
            sku: roll.sku,
            screenX: ((proj.x + 1) / 2) * cw,
            screenY: Math.min(ch - 32, Math.max(24, (-(proj.y - 1) / 2) * ch + 12)),
          };
        });
        const placed = computeProjectedLabelLayout(inputs, cw, 2);
        setProjectedLabels(placed);
      };

      const scheduleLabelUpdate = () => {
        clearTimeout(labelTimerId);
        labelTimerId = window.setTimeout(updateProjectedLabelsNow, isSoftwareGl ? 32 : 16);
      };

      const clearActiveSync = () => {
        if (!activeSync) return;
        const gl = renderer.getContext() as WebGL2RenderingContext | null;
        if (gl && !gl.isContextLost() && typeof gl.deleteSync === 'function') {
          gl.deleteSync(activeSync);
        }
        activeSync = null;
      };

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext | null;
        if (!gl || gl.isContextLost() || typeof gl.fenceSync !== 'function') {
          timerId = window.setTimeout(cb, 50);
          return;
        }
        clearActiveSync();
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        activeSync = sync;
        gl.flush();
        const startedAt = performance.now();
        const poll = () => {
          if (disposed || gl.isContextLost()) {
            clearActiveSync();
            return;
          }
          const timedOut = performance.now() - startedAt > 1200;
          const state = sync && !timedOut ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (state === gl.UNSIGNALED) {
            timerId = window.setTimeout(poll, 8);
          } else {
            clearActiveSync();
            timerId = window.setTimeout(cb, 32);
          }
        };
        timerId = window.setTimeout(poll, 8);
      };

      const requestRender = () => {
        if (disposed || renderer.getContext().isContextLost()) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame((nowMs) => {
          if (disposed || renderer.getContext().isContextLost()) {
            renderBusy = false;
            return;
          }
          renderDirty = false;
          const dt = Math.min(0.1, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
          lastFrameMs = nowMs;
          const state = threeRef.current;

          if (state && state.transitionActive && state.desiredCamPos && state.desiredTarget) {
            if (isSoftwareGl) {
              camera.position.copy(state.desiredCamPos);
              controls.target.copy(state.desiredTarget);
              state.transitionActive = false;
            } else {
              const alpha = 1 - Math.exp(-7.5 * dt);
              camera.position.lerp(state.desiredCamPos, alpha);
              controls.target.lerp(state.desiredTarget, alpha);
              if (
                camera.position.distanceToSquared(state.desiredCamPos) < 0.0008 &&
                controls.target.distanceToSquared(state.desiredTarget) < 0.0008
              ) {
                camera.position.copy(state.desiredCamPos);
                controls.target.copy(state.desiredTarget);
                state.transitionActive = false;
              } else {
                renderDirty = true;
              }
            }
          }

          suppressControlsEvents = true;
          controls.update();
          suppressControlsEvents = false;
          renderer.render(scene, camera);
          scheduleLabelUpdate();

          const done = () => {
            renderBusy = false;
            if (renderDirty && !disposed) requestRender();
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      };

      const onControlsStart = () => {
        if (threeRef.current) threeRef.current.transitionActive = false;
      };
      const onControlsChange = () => {
        if (!suppressControlsEvents) requestRender();
      };
      controls.addEventListener('start', onControlsStart);
      controls.addEventListener('change', onControlsChange);

      const raycaster = new THREE.Raycaster();
      const pointerDownPos = { x: 0, y: 0 };
      const pointerNdc = new THREE.Vector2();

      const onPointerDown = (e: PointerEvent) => {
        pointerDownPos.x = e.clientX;
        pointerDownPos.y = e.clientY;
      };
      const onPointerUp = (e: PointerEvent) => {
        const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
        if (dist > 6 || !threeRef.current) return;
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(threeRef.current.clickableMeshes, false);
        if (hits.length > 0) {
          const hitRollId = hits[0].object.userData?.rollId as string | undefined;
          if (hitRollId) onSelectRollRef.current(hitRollId);
        }
      };
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      const onContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const onContextRestored = () => {
        setContextLost(false);
        requestRender();
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

      const ro = new ResizeObserver(() => {
        if (disposed || !containerRef.current) return;
        const w = containerRef.current.clientWidth;
        const h = containerRef.current.clientHeight;
        if (w <= 0 || h <= 0) return;
        if (w === lastCanvasW && h === lastCanvasH) return;
        lastCanvasW = w;
        lastCanvasH = h;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        requestRender();
      });
      ro.observe(container);

      const buildRollMeshGroup = (
        roll: RollGalleryItem,
        x: number,
        rawImg: HTMLImageElement | null,
        lighting: GalleryLightingSettings,
        radialSegs: number,
        texMaxDim: number,
        isSelected: boolean,
        spinOffsetDeg: number,
        processedCanvasMap: Map<string, HTMLCanvasElement>,
      ): {
        group: THREE.Group;
        outerMesh: THREE.Mesh;
        ringMesh: THREE.Mesh;
        clickable: THREE.Object3D[];
      } => {
        const radius = roll.diameterCm / 100 / 2;
        const height = roll.heightM;
        const uv = computeRollUvMetrics(roll);
        const isAccurate = lighting.displayMode === 'accurate' || lighting.preserveOriginalColor;

        const rollGroup = new THREE.Group();
        rollGroup.position.set(x, PLINTH_HEIGHT_M, 0);

        const plainRoll = isRollPlainCarpet(roll, catalogRef.current);
        const texCanvas = plainRoll
          ? buildPlainGallerySurfaceCanvas(rawImg, roll, uv.circumferenceM, height, texMaxDim)
          : buildProcessedRollCanvas(rawImg, roll, texMaxDim, lighting.contrast, isAccurate);
        processedCanvasMap.set(roll.id, texCanvas);

        const colorTex = new THREE.CanvasTexture(texCanvas);
        colorTex.colorSpace = THREE.SRGBColorSpace;
        colorTex.anisotropy = maxAniso;
        colorTex.generateMipmaps = true;
        colorTex.minFilter = THREE.LinearMipmapLinearFilter;
        colorTex.magFilter = THREE.LinearFilter;

        const vOffset = clampNumber(roll.verticalOffset ?? 0, -1, 1);
        if (plainRoll) {
          colorTex.wrapS = THREE.ClampToEdgeWrapping;
          colorTex.wrapT = THREE.ClampToEdgeWrapping;
          colorTex.repeat.set(1, 1);
          colorTex.offset.set(0, 0);
        } else {
          colorTex.wrapS = THREE.RepeatWrapping;
          colorTex.wrapT = THREE.RepeatWrapping;
          // Seam rests cleanly at the back (+PI); pattern centered directly on +Z front
          colorTex.repeat.set(uv.horizontalRepeats, uv.verticalRepeats);
          colorTex.offset.set((1 - uv.horizontalRepeats) * 0.5, vOffset);
        }

        const pileAmt = clampNumber(roll.pileIntensity ?? 0.55, 0, 1.5);
        const rollBump = bumpTex.clone();
        rollBump.needsUpdate = true;
        rollBump.wrapS = THREE.RepeatWrapping;
        rollBump.wrapT = THREE.RepeatWrapping;
        if (plainRoll) {
          rollBump.repeat.set(20, Math.max(12, Math.round(height * 6)));
        } else {
          rollBump.repeat.set(
            Math.max(8, Math.round(uv.horizontalRepeats * 12)),
            Math.max(8, Math.round(uv.verticalRepeats * 12)),
          );
        }

        // Outer carpet cylinder
        const outerGeo = new THREE.CylinderGeometry(
          radius,
          radius,
          height,
          radialSegs,
          1,
          true,
          Math.PI,
          Math.PI * 2,
        );

        let outerMat: THREE.Material;
        if (isAccurate) {
          outerMat = new THREE.MeshBasicMaterial({
            map: colorTex,
            toneMapped: false,
          });
        } else if (!isSoftwareGl && pileAmt > 0.15) {
          outerMat = new THREE.MeshPhysicalMaterial({
            map: colorTex,
            bumpMap: rollBump,
            bumpScale: 0.004 * pileAmt + 0.001,
            roughness: 0.97,
            metalness: 0.0,
            envMapIntensity: lighting.envIntensity * 0.14,
            sheen: Math.min(0.12, pileAmt * 0.08),
            sheenRoughness: 0.94,
            sheenColor: new THREE.Color(0xdfd6c6),
          });
        } else {
          outerMat = new THREE.MeshStandardMaterial({
            map: colorTex,
            bumpMap: rollBump,
            bumpScale: 0.004 * pileAmt + 0.001,
            roughness: 0.97,
            metalness: 0.0,
            envMapIntensity: lighting.envIntensity * 0.12,
          });
        }

        const outerMesh = new THREE.Mesh(outerGeo, outerMat);
        outerMesh.position.y = height / 2;
        outerMesh.rotation.y = ((roll.wrapStartAngleDeg + spinOffsetDeg) * Math.PI) / 180;
        outerMesh.castShadow = !isSoftwareGl;
        outerMesh.receiveShadow = !isSoftwareGl;
        outerMesh.userData = { rollId: roll.id };
        rollGroup.add(outerMesh);

        // Subtle cylindrical edge crevice AO overlay using cosine-shaped alphaMap (smooth, natural curvature)
        const edgeShade = isAccurate
          ? 0.0
          : clampNumber(roll.edgeShadeIntensity ?? 0.48, 0, 1);
        if (edgeShade > 0.02) {
          const aoGeo = new THREE.CylinderGeometry(
            radius + 0.0016,
            radius + 0.0016,
            height,
            Math.max(36, Math.round(radialSegs * 0.75)),
            1,
            true,
            Math.PI,
            Math.PI * 2,
          );
          const aoMat = new THREE.MeshBasicMaterial({
            alphaMap: creviceTex,
            color: 0x050403,
            transparent: true,
            opacity: edgeShade * 0.78,
            depthWrite: false,
          });
          const aoMesh = new THREE.Mesh(aoGeo, aoMat);
          aoMesh.position.y = height / 2;
          rollGroup.add(aoMesh);
        }

        // Back seam subtle strip (adds realism when orbited behind)
        const backSeam = new THREE.Mesh(
          new THREE.BoxGeometry(0.006, height, 0.006),
          new THREE.MeshBasicMaterial({
            color: 0x161412,
            transparent: true,
            opacity: 0.35,
          }),
        );
        backSeam.position.set(0, height / 2, -radius + 0.001);
        outerMesh.add(backSeam);

        const domRgb = sampleDominantRgb(rawImg);
        const capTex = createSpiralCapTexture(domRgb);
        const capMat = new THREE.MeshStandardMaterial({
          map: capTex,
          roughness: 0.88,
          metalness: 0.02,
          envMapIntensity: 0.14,
        });

        // Rounded textile bevel rim (top & bottom)
        const bevelColor = new THREE.Color(domRgb[0] / 255, domRgb[1] / 255, domRgb[2] / 255).multiplyScalar(0.88);
        const bevelMat = isAccurate
          ? new THREE.MeshBasicMaterial({ color: bevelColor, toneMapped: false })
          : new THREE.MeshStandardMaterial({
              color: bevelColor,
              roughness: 0.92,
              metalness: 0.0,
              envMapIntensity: 0.12,
            });
        const topRim = new THREE.Mesh(
          new THREE.TorusGeometry(radius - 0.007, 0.009, 10, Math.min(64, radialSegs)),
          bevelMat,
        );
        topRim.rotation.x = Math.PI / 2;
        topRim.position.y = height - 0.002;
        rollGroup.add(topRim);

        const botRim = new THREE.Mesh(
          new THREE.TorusGeometry(radius - 0.007, 0.009, 8, Math.min(48, radialSegs)),
          bevelMat,
        );
        botRim.rotation.x = Math.PI / 2;
        botRim.position.y = 0.008;
        rollGroup.add(botRim);

        // Spiral wound cross-section caps
        const topCap = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.004, 48), capMat);
        topCap.rotation.x = -Math.PI / 2;
        topCap.position.y = height + 0.002;
        topCap.userData = { rollId: roll.id };
        rollGroup.add(topCap);

        const bottomCap = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.004, 32), capMat);
        bottomCap.rotation.x = Math.PI / 2;
        bottomCap.position.y = 0.002;
        rollGroup.add(bottomCap);

        // Inner cardboard core tube
        const innerCoreR = Math.max(0.036, radius * 0.145);
        const innerCore = new THREE.Mesh(
          new THREE.CylinderGeometry(innerCoreR, innerCoreR, height + 0.008, 24, 1, true),
          new THREE.MeshStandardMaterial({ color: 0x5c432d, roughness: 0.92, side: THREE.DoubleSide }),
        );
        innerCore.position.y = height / 2;
        rollGroup.add(innerCore);

        // Contact shadow beneath roll
        const shadowPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(radius * 2.55, radius * 2.55),
          new THREE.MeshBasicMaterial({
            map: contactShadowTex,
            transparent: true,
            depthWrite: false,
            opacity: 0.82,
          }),
        );
        shadowPlane.rotation.x = -Math.PI / 2;
        shadowPlane.position.y = 0.003;
        rollGroup.add(shadowPlane);

        // Subtle gold selection ring
        const ringGeo = new THREE.RingGeometry(radius + 0.012, radius + 0.034, 48);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xf5c451,
          side: THREE.DoubleSide,
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.x = -Math.PI / 2;
        ringMesh.position.y = 0.007;
        ringMesh.visible = isSelected;
        rollGroup.add(ringMesh);

        return {
          group: rollGroup,
          outerMesh,
          ringMesh,
          clickable: [outerMesh, topCap],
        };
      };

      const createFloorCarpetMesh = (
        gState: RollGalleryState,
        theme: ThemeSpec,
        lighting: GalleryLightingSettings,
        rawImg: HTMLImageElement | null,
        plinthW: number,
        plinthD: number,
        activeRollX: number,
        activeRollRadius: number,
      ): THREE.Object3D[] => {
        const nodes: THREE.Object3D[] = [];
        const activeRoll = gState.rolls.find((r) => r.id === gState.selectedRollId) ?? gState.rolls[0];
        const mode: GalleryFloorMode =
          gState.floorMode && gState.floorMode !== 'showroom'
            ? gState.floorMode
            : gState.carpetFloorFromSelectedRoll
              ? 'full'
              : 'showroom';

        const isAccurate = lighting.displayMode === 'accurate' || lighting.preserveOriginalColor;
        const baseFloorTex = createShowroomFloorTexture(theme, maxAniso);
        const baseFloorMat = new THREE.MeshStandardMaterial({
          map: baseFloorTex,
          roughness: theme.floorRoughness,
          metalness: theme.floorMetalness,
          envMapIntensity: isAccurate ? 0.06 : theme.floorEnvIntensity,
        });

        const buildCarpetMat = (spanW: number, spanD: number, rotOverride?: number) => {
          if (!activeRoll) return baseFloorMat;
          const plainFloor = isRollPlainCarpet(activeRoll, catalogRef.current);
          const extraRot = gState.floorRotationDeg ?? 0;
          const effectiveRoll: RollGalleryItem = {
            ...activeRoll,
            orientationDeg: (((rotOverride ?? activeRoll.orientationDeg) + extraRot) % 360) as RollGalleryItem['orientationDeg'],
          };
          const texMax = resolveEffectiveTexMaxDim(gState.qualityPreset, isSoftwareGl, true, false, gpuMaxTexSize);
          const texCanvas = plainFloor
            ? buildPlainGallerySurfaceCanvas(rawImg, effectiveRoll, spanW, spanD, Math.min(1536, texMax))
            : buildProcessedRollCanvas(rawImg, effectiveRoll, texMax, lighting.contrast, isAccurate);
          const carpetTex = new THREE.CanvasTexture(texCanvas);
          carpetTex.colorSpace = THREE.SRGBColorSpace;
          carpetTex.anisotropy = maxAniso;
          carpetTex.generateMipmaps = true;

          const floorBump = bumpTex.clone();
          floorBump.needsUpdate = true;
          floorBump.wrapS = THREE.RepeatWrapping;
          floorBump.wrapT = THREE.RepeatWrapping;

          if (plainFloor) {
            carpetTex.wrapS = THREE.ClampToEdgeWrapping;
            carpetTex.wrapT = THREE.ClampToEdgeWrapping;
            carpetTex.repeat.set(1, 1);
            carpetTex.offset.set(0, 0);
            floorBump.repeat.set(Math.max(12, Math.round(spanW * 2)), Math.max(12, Math.round(spanD * 2)));
          } else {
            carpetTex.wrapS = THREE.RepeatWrapping;
            carpetTex.wrapT = THREE.RepeatWrapping;
            const uvFloor = computeShowroomFloorUvRepeat(effectiveRoll, spanW, spanD);
            carpetTex.repeat.set(uvFloor.repeatX, uvFloor.repeatY);
            carpetTex.offset.set((1 - uvFloor.repeatX) * 0.5, (1 - uvFloor.repeatY) * 0.5);
            floorBump.repeat.set(
              Math.min(180, Math.max(8, Math.round(uvFloor.repeatX * 3))),
              Math.min(180, Math.max(8, Math.round(uvFloor.repeatY * 3))),
            );
          }

          return isAccurate
            ? new THREE.MeshBasicMaterial({ map: carpetTex, toneMapped: false })
            : new THREE.MeshStandardMaterial({
                map: carpetTex,
                bumpMap: floorBump,
                bumpScale: plainFloor ? 0.003 : 0.004,
                roughness: 0.95,
                metalness: 0.0,
                envMapIntensity: lighting.envIntensity * 0.18,
              });
        };

        if (mode === 'full' && activeRoll) {
          const floorMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(SHOWROOM_FLOOR_WIDTH_M, SHOWROOM_FLOOR_DEPTH_M),
            buildCarpetMat(SHOWROOM_FLOOR_WIDTH_M, SHOWROOM_FLOOR_DEPTH_M),
          );
          floorMesh.rotation.x = -Math.PI / 2;
          floorMesh.position.y = 0;
          floorMesh.receiveShadow = !isSoftwareGl;
          nodes.push(floorMesh);
          return nodes;
        }

        // Architectural showroom floor underneath
        const baseFloor = new THREE.Mesh(
          new THREE.PlaneGeometry(SHOWROOM_FLOOR_WIDTH_M, SHOWROOM_FLOOR_DEPTH_M),
          baseFloorMat,
        );
        baseFloor.rotation.x = -Math.PI / 2;
        baseFloor.position.y = 0;
        baseFloor.receiveShadow = !isSoftwareGl;
        nodes.push(baseFloor);

        if (!activeRoll || mode === 'showroom') return nodes;

        const addTrimmedSheet = (w: number, d: number, cx: number, cz: number, y = 0.012) => {
          const edge = new THREE.Mesh(
            new THREE.BoxGeometry(w + 0.06, 0.014, d + 0.06),
            new THREE.MeshStandardMaterial({ color: theme.trimHex, roughness: 0.45, metalness: 0.35 }),
          );
          edge.position.set(cx, y * 0.4, cz);
          nodes.push(edge);

          const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, d), buildCarpetMat(w, d));
          sheet.rotation.x = -Math.PI / 2;
          sheet.position.set(cx, y, cz);
          sheet.receiveShadow = !isSoftwareGl;
          nodes.push(sheet);

          const shadow = new THREE.Mesh(
            new THREE.PlaneGeometry(w + 0.45, d + 0.4),
            new THREE.MeshBasicMaterial({
              map: contactShadowTex,
              transparent: true,
              depthWrite: false,
              opacity: 0.36,
            }),
          );
          shadow.rotation.x = -Math.PI / 2;
          shadow.position.set(cx, 0.002, cz);
          nodes.push(shadow);
        };

        if (mode === 'front_area') {
          const fw = Math.max(4.6, plinthW + 1.2);
          const fd = 3.6;
          addTrimmedSheet(fw, fd, 0, plinthD / 2 + fd / 2 + 0.25);
        } else if (mode === 'runner') {
          const rw = Math.max(1.8, Math.min(2.6, plinthW * 0.42));
          const rd = 5.4;
          addTrimmedSheet(rw, rd, 0, plinthD / 2 + rd / 2 + 0.08);
        } else if (mode === 'unrolled') {
          const uw = Math.min(4.0, Math.max(1.6, activeRoll.heightM * 0.52));
          const ud = 4.2;
          addTrimmedSheet(uw, ud, activeRollX, plinthD / 2 + ud / 2 + 0.02);
          // Sloped connector drape descending gently from the roll base over the plinth lip
          const drape = new THREE.Mesh(
            new THREE.PlaneGeometry(uw, 0.32),
            buildCarpetMat(uw, 0.32),
          );
          drape.position.set(activeRollX, PLINTH_HEIGHT_M * 0.5 + 0.01, plinthD / 2 + 0.06);
          drape.rotation.x = -Math.PI / 2 + 0.42;
          nodes.push(drape);
          // Decorative unroll curl lip at foreground
          const curl = new THREE.Mesh(
            new THREE.CylinderGeometry(0.05, 0.05, uw, 18),
            new THREE.MeshStandardMaterial({ color: theme.trimHex, roughness: 0.85, metalness: 0.0 }),
          );
          curl.rotation.z = Math.PI / 2;
          curl.position.set(activeRollX, 0.05, plinthD / 2 + ud + 0.02);
          nodes.push(curl);
        }
        return nodes;
      };

      const buildStageAndLightsSync = (g: RollGalleryState) => {
        const theme = TEMPLATE_THEMES[g.template] ?? TEMPLATE_THEMES.dark_showroom;
        const lighting = resolveEffectiveLighting(g);
        const isAccurate = lighting.displayMode === 'accurate' || lighting.preserveOriginalColor;

        const isTopDown = viewPresetRef.current === 'top_down';
        scene.background = new THREE.Color(theme.bgHex);
        scene.fog = new THREE.Fog(
          theme.fogHex,
          isTopDown ? 48 : theme.isCyclorama ? 24 : 18,
          isTopDown ? 95 : theme.isCyclorama ? 62 : 52,
        );

        renderer.toneMapping = isAccurate ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = isAccurate ? 1.0 : Math.min(1.15, lighting.exposure * 0.72);

        // Rebuild lights
        while (lightsGroup.children.length > 0) {
          lightsGroup.remove(lightsGroup.children[0]);
        }

        const [tr, tg, tb] = isAccurate ? [255, 255, 255] : kelvinToRgbTint(lighting.temperatureK);
        const tintColor = new THREE.Color(tr / 255, tg / 255, tb / 255);

        const hemi = new THREE.HemisphereLight(
          isAccurate ? 0xffffff : theme.hemiSkyHex,
          isAccurate ? 0x64748b : theme.hemiGroundHex,
          isAccurate ? 0.72 : theme.hemiIntensity * 0.78 * (lighting.ambientIntensity / 0.42),
        );
        lightsGroup.add(hemi);

        const aspect = (container.clientWidth || 16) / Math.max(1, container.clientHeight || 9);
        const layout = computeGalleryRowLayout(g.rolls, g.spacingCm, g.cameraFovDeg ?? 34, aspect);

        const directGain = isAccurate ? 0.35 : lighting.directIntensity;
        const keyLight = new THREE.DirectionalLight(tintColor, theme.keyIntensity * directGain);
        keyLight.position.set(3.8, layout.maxHeightM + 3.2, 5.4);
        keyLight.target.position.set(0, layout.maxHeightM * 0.48, 0);
        if (!isSoftwareGl && !isAccurate) {
          keyLight.castShadow = true;
          keyLight.shadow.mapSize.width = 1024;
          keyLight.shadow.mapSize.height = 1024;
          const d = Math.max(6.5, layout.totalSpanM * 0.85);
          keyLight.shadow.camera.left = -d;
          keyLight.shadow.camera.right = d;
          keyLight.shadow.camera.top = d;
          keyLight.shadow.camera.bottom = -d;
          keyLight.shadow.bias = -0.0005;
        }
        lightsGroup.add(keyLight, keyLight.target);

        const fillLight = new THREE.DirectionalLight(
          isAccurate ? 0xffffff : 0xdde8f8,
          isAccurate ? 0.25 : theme.fillIntensity * Math.max(0.35, directGain),
        );
        fillLight.position.set(-4.4, layout.maxHeightM * 0.72, 4.2);
        lightsGroup.add(fillLight);

        const rimLight = new THREE.DirectionalLight(
          isAccurate ? 0xffffff : 0xffeacc,
          isAccurate ? 0.0 : 0.22 * directGain,
        );
        rimLight.position.set(-2.5, layout.maxHeightM + 2.0, -4.8);
        lightsGroup.add(rimLight);

        if (!isAccurate && !theme.isCyclorama) {
          const spotCount = Math.min(4, Math.max(2, Math.ceil(g.rolls.length / 3.5)));
          const spotPower = theme.spotIntensity * 1.45 * directGain;
          const spotCol = new THREE.Color(theme.spotColor).lerp(tintColor, 0.35);
          for (let s = 0; s < spotCount; s++) {
            const sx =
              spotCount === 1
                ? 0
                : (-0.42 + (0.84 * s) / (spotCount - 1)) * Math.max(2.6, layout.totalSpanM);
            const spot = new THREE.SpotLight(spotCol, spotPower, 14, Math.PI / 5.2, 0.75, 2.0);
            spot.position.set(sx, layout.maxHeightM + 1.35, 2.1);
            spot.target.position.set(sx, layout.maxHeightM * 0.58, 0);
            lightsGroup.add(spot, spot.target);
          }
        }

        // Rebuild showroom architecture
        disposeObjectSubtree(stageGroup, protectedTextures);
        stageGroup.clear();

        // Tight hero plinth hugging the row like the reference showroom photo
        const plinthW = Math.max(2.6, layout.totalSpanM + 0.36);
        const plinthD = Math.max(0.76, layout.maxDiameterM + 0.26);

        const selIdx = Math.max(
          0,
          g.rolls.findIndex((r) => r.id === g.selectedRollId),
        );
        const selRoll = g.rolls[selIdx] ?? g.rolls[0];
        const selImg = selRoll ? sharedGalleryAssetManager.get(selRoll.imageUrl) : null;
        const floorNodes = createFloorCarpetMesh(
          g,
          theme,
          lighting,
          selImg,
          plinthW,
          plinthD,
          layout.positionsX[selIdx] ?? 0,
          selRoll ? selRoll.diameterCm / 100 / 2 : 0.24,
        );
        floorNodes.forEach((n) => stageGroup.add(n));

        // Low matte black plinth with warm bronze trim lip
        const plinthMesh = new THREE.Mesh(
          new THREE.BoxGeometry(plinthW, PLINTH_HEIGHT_M, plinthD),
          new THREE.MeshStandardMaterial({
            color: theme.plinthHex,
            roughness: 0.48,
            metalness: 0.2,
            envMapIntensity: 0.24,
          }),
        );
        plinthMesh.position.set(0, PLINTH_HEIGHT_M / 2, 0);
        plinthMesh.receiveShadow = !isSoftwareGl;
        stageGroup.add(plinthMesh);

        const plinthLip = new THREE.Mesh(
          new THREE.BoxGeometry(plinthW + 0.015, 0.022, 0.028),
          new THREE.MeshStandardMaterial({
            color: theme.trimHex,
            roughness: 0.32,
            metalness: 0.52,
          }),
        );
        plinthLip.position.set(0, PLINTH_HEIGHT_M - 0.011, plinthD / 2 + 0.008);
        stageGroup.add(plinthLip);

        // Plinth contact shadow on marble/carpet floor
        const plinthShadow = new THREE.Mesh(
          new THREE.PlaneGeometry(plinthW + 0.58, plinthD + 0.48),
          new THREE.MeshBasicMaterial({
            map: contactShadowTex,
            transparent: true,
            depthWrite: false,
            opacity: g.carpetFloorFromSelectedRoll || g.floorMode === 'full' ? 0.5 : 0.4,
          }),
        );
        plinthShadow.rotation.x = -Math.PI / 2;
        plinthShadow.position.set(0, 0.003, 0);
        stageGroup.add(plinthShadow);

        // Back wall & architectural showroom bay
        const wallZ = -(layout.maxDiameterM * 0.5 + 1.85);
        const backWallW = Math.max(26, plinthW + 18);
        const backWallH = Math.max(8.2, layout.maxHeightM + 3.6);

        const backwallGroup = new THREE.Group();
        backwallGroup.name = 'gallery-backwall';
        backwallGroup.visible = viewPresetRef.current !== 'top_down';
        stageGroup.add(backwallGroup);

        if (theme.isCyclorama) {
          // Clean seamless studio cyclorama curve
          const cycMat = new THREE.MeshStandardMaterial({
            color: theme.wallHex,
            roughness: 0.92,
            metalness: 0.0,
            envMapIntensity: 0.1,
          });
          const cycWall = new THREE.Mesh(new THREE.PlaneGeometry(backWallW, backWallH), cycMat);
          cycWall.position.set(0, backWallH / 2, wallZ);
          backwallGroup.add(cycWall);
        } else {
          const wallTex = createWallPanelTexture(theme);
          const backWall = new THREE.Mesh(
            new THREE.BoxGeometry(backWallW, backWallH, 0.28),
            new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.88, metalness: 0.04 }),
          );
          backWall.position.set(0, backWallH / 2, wallZ);
          backwallGroup.add(backWall);

          // Recessed hero bay panel directly behind rolls
          const heroBackdrop = new THREE.Mesh(
            new THREE.BoxGeometry(plinthW + 0.5, layout.maxHeightM + 0.5, 0.1),
            new THREE.MeshStandardMaterial({ color: theme.plinthHex, roughness: 0.86, metalness: 0.06 }),
          );
          heroBackdrop.position.set(
            0,
            PLINTH_HEIGHT_M + (layout.maxHeightM + 0.5) / 2,
            -(layout.maxDiameterM * 0.5 + 0.34),
          );
          backwallGroup.add(heroBackdrop);

          // Framing architectural pilasters
          const pilasterGeo = new THREE.BoxGeometry(0.24, backWallH, 0.3);
          const pilasterMat = new THREE.MeshStandardMaterial({
            color: theme.pilasterHex,
            roughness: 0.62,
            metalness: 0.18,
          });
          [-1, 1].forEach((side) => {
            const pil = new THREE.Mesh(pilasterGeo, pilasterMat);
            pil.position.set(side * (plinthW / 2 + 0.34), backWallH / 2, -(layout.maxDiameterM * 0.5 + 0.28));
            backwallGroup.add(pil);
          });

          // Overhead architecture (cornice, LED strip, slatted ceiling, track rail & spot cans)
          // grouped so 90-degree top-down floor view hides it cleanly for an unobstructed plan view.
          const overheadGroup = new THREE.Group();
          overheadGroup.name = 'gallery-overhead';
          overheadGroup.visible = viewPresetRef.current !== 'top_down';
          stageGroup.add(overheadGroup);

          const fixtureGain = isAccurate
            ? 0.85
            : Math.max(0.18, Math.min(1.25, 0.25 + lighting.directIntensity * 0.75));

          // Bronze / walnut architectural cornice beam directly above the hero bay
          const corniceY = PLINTH_HEIGHT_M + layout.maxHeightM + 0.28;
          const cornice = new THREE.Mesh(
            new THREE.BoxGeometry(plinthW + 1.0, 0.2, 0.64),
            new THREE.MeshStandardMaterial({
              color: theme.corniceHex,
              roughness: 0.42,
              metalness: 0.34,
            }),
          );
          cornice.position.set(0, corniceY, -0.06);
          overheadGroup.add(cornice);

          // Warm concealed LED linear strip under cornice (matches reference showroom & premium gallery)
          if (theme.ledIntensity > 0.05) {
            const ledCol = new THREE.Color(theme.ledHex).multiplyScalar(fixtureGain);
            const ledStrip = new THREE.Mesh(
              new THREE.BoxGeometry(plinthW + 0.62, 0.022, 0.05),
              new THREE.MeshBasicMaterial({
                color: ledCol,
              }),
            );
            ledStrip.position.set(0, corniceY - 0.105, 0.16);
            overheadGroup.add(ledStrip);
          }

          // Industrial slatted ceiling & steel trusses + glowing track spotlight cans (clearly visible in hero frame)
          const ceilY = layout.maxHeightM + 1.18;
          const ceilingDeck = new THREE.Mesh(
            new THREE.PlaneGeometry(backWallW, 16),
            new THREE.MeshStandardMaterial({ color: theme.ceilingHex, roughness: 0.94, metalness: 0.12 }),
          );
          ceilingDeck.rotation.x = Math.PI / 2;
          ceilingDeck.position.set(0, ceilY, 1.8);
          overheadGroup.add(ceilingDeck);

          // Subtle overhead rafters / slats
          const slatGeo = new THREE.BoxGeometry(backWallW, 0.08, 0.14);
          const slatMat = new THREE.MeshStandardMaterial({ color: theme.slatHex, roughness: 0.68, metalness: 0.25 });
          for (let r = 0; r < 7; r++) {
            const slat = new THREE.Mesh(slatGeo, slatMat);
            slat.position.set(0, ceilY - 0.06, -1.2 + r * 0.95);
            overheadGroup.add(slat);
          }

          // Track lighting rail + glowing warm lenses
          const trackBar = new THREE.Mesh(
            new THREE.BoxGeometry(plinthW + 3.6, 0.055, 0.08),
            new THREE.MeshStandardMaterial({ color: 0x0b0d11, roughness: 0.35, metalness: 0.7 }),
          );
          trackBar.position.set(0, ceilY - 0.2, 1.7);
          overheadGroup.add(trackBar);

          const fixtureGeo = new THREE.CylinderGeometry(0.056, 0.068, 0.16, 12);
          const fixtureMat = new THREE.MeshStandardMaterial({
            color: 0x1e2128,
            roughness: 0.3,
            metalness: 0.72,
          });
          const lensMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(theme.spotColor).multiplyScalar(fixtureGain),
          });
          const fixtureCount = Math.max(5, Math.min(9, g.rolls.length + 1));
          for (let f = 0; f < fixtureCount; f++) {
            const fx = (-0.48 + (0.96 * f) / (fixtureCount - 1)) * (plinthW + 2.6);
            const can = new THREE.Mesh(fixtureGeo, fixtureMat);
            can.position.set(fx, ceilY - 0.31, 1.7);
            can.rotation.x = Math.PI / 5;
            overheadGroup.add(can);

            const lens = new THREE.Mesh(new THREE.CircleGeometry(0.048, 12), lensMat);
            lens.position.set(0, -0.082, 0);
            lens.rotation.x = Math.PI / 2;
            can.add(lens);
          }
        }

        // Flanking Side Decorative Showroom Racks (FP14-07: customizable count, palette & depth light)
        const decorCount = clampNumber(g.sideDecorCount ?? 3, 0, 5);
        if (g.showSideDecorRolls !== false && decorCount > 0 && !theme.isCyclorama) {
          const decorHeight = Math.min(3.55, Math.max(2.65, layout.maxHeightM * 0.85));
          const decorRadius = 0.21;
          const decorZ = -(layout.maxDiameterM * 0.5 + 1.0);
          const decorGap = 0.45;
          const rackSpan = decorCount * decorGap + 0.32;
          const lightGain = clampNumber(g.sideDecorLightIntensity ?? 0.65, 0, 1.5);
          const useCatalogPal = g.sideDecorPaletteMode === 'catalog' && g.rolls.length > 0;

          const shelfMat = new THREE.MeshStandardMaterial({
            color: theme.plinthHex,
            roughness: 0.55,
            metalness: 0.18,
          });
          const sideBackMat = new THREE.MeshStandardMaterial({
            color: theme.pilasterHex,
            roughness: 0.88,
            metalness: 0.05,
          });

          [-1, 1].forEach((side, sideIdx) => {
            const innerX = side * (plinthW / 2 + 0.62);
            const centerRackX = innerX + side * (rackSpan / 2);

            const sidePlinth = new THREE.Mesh(new THREE.BoxGeometry(rackSpan, 0.1, 0.72), shelfMat);
            sidePlinth.position.set(centerRackX, 0.05, decorZ);
            stageGroup.add(sidePlinth);

            const sideRackBack = new THREE.Mesh(
              new THREE.BoxGeometry(rackSpan + 0.12, decorHeight + 0.4, 0.1),
              sideBackMat,
            );
            sideRackBack.position.set(centerRackX, 0.1 + (decorHeight + 0.4) / 2, decorZ - 0.32);
            stageGroup.add(sideRackBack);

            const sideCornice = new THREE.Mesh(
              new THREE.BoxGeometry(rackSpan + 0.14, 0.12, 0.48),
              new THREE.MeshStandardMaterial({ color: theme.corniceHex, roughness: 0.48, metalness: 0.25 }),
            );
            sideCornice.position.set(centerRackX, 0.1 + decorHeight + 0.24, decorZ - 0.08);
            stageGroup.add(sideCornice);

            for (let k = 0; k < decorCount; k++) {
              let baseHex: string;
              let stripeHex: string;
              let capRgb: RgbTuple;
              if (useCatalogPal) {
                const srcRoll = g.rolls[(k + sideIdx * 2) % g.rolls.length];
                const raw = sampleDominantRgb(sharedGalleryAssetManager.get(srcRoll.imageUrl));
                // Desaturate/darken slightly so side decor never competes with hero row
                const dim = 0.62 * Math.max(0.45, Math.min(1.1, lightGain));
                const r = Math.round(raw[0] * dim);
                const gr = Math.round(raw[1] * dim);
                const b = Math.round(raw[2] * dim);
                baseHex = `rgb(${r},${gr},${b})`;
                stripeHex = `rgb(${Math.max(0, r - 18)},${Math.max(0, gr - 18)},${Math.max(0, b - 18)})`;
                capRgb = [r, gr, b];
              } else {
                const pal =
                  SIDE_DECOR_NEUTRAL_PALETTES[(k + sideIdx * 2) % SIDE_DECOR_NEUTRAL_PALETTES.length];
                baseHex = pal.baseHex;
                stripeHex = pal.stripeHex;
                capRgb = pal.capRgb;
              }
              const rx = innerX + side * (0.28 + k * decorGap);
              const rollTex = createSideDecorTexture(baseHex, stripeHex);
              const dRollMat = new THREE.MeshStandardMaterial({
                map: rollTex,
                roughness: 0.92,
                metalness: 0.0,
                envMapIntensity: 0.08,
                color: new THREE.Color().setScalar(Math.max(0.35, Math.min(1.15, 0.52 + lightGain * 0.55))),
              });
              const dRoll = new THREE.Mesh(
                new THREE.CylinderGeometry(decorRadius, decorRadius, decorHeight, 26, 1, true),
                dRollMat,
              );
              dRoll.position.set(rx, 0.1 + decorHeight / 2, decorZ);
              dRoll.rotation.x = -0.018;
              dRoll.rotation.z = side * (k % 2 === 0 ? 0.012 : -0.008);
              stageGroup.add(dRoll);

              const dCap = new THREE.Mesh(
                new THREE.CircleGeometry(decorRadius, 22),
                new THREE.MeshStandardMaterial({
                  map: createSpiralCapTexture(capRgb),
                  roughness: 0.88,
                }),
              );
              dCap.rotation.x = -Math.PI / 2;
              dCap.position.set(rx, 0.1 + decorHeight, decorZ - 0.018 * decorHeight * 0.5);
              stageGroup.add(dCap);

              const dShadow = new THREE.Mesh(
                new THREE.PlaneGeometry(decorRadius * 2.4, decorRadius * 2.4),
                new THREE.MeshBasicMaterial({
                  map: contactShadowTex,
                  transparent: true,
                  depthWrite: false,
                  opacity: 0.65,
                }),
              );
              dShadow.rotation.x = -Math.PI / 2;
              dShadow.position.set(rx, 0.104, decorZ);
              stageGroup.add(dShadow);
            }
          });
        }

        return { layout, lighting };
      };

      const syncSceneNow = async (forceRetryUrls?: string[]) => {
        if (disposed || !threeRef.current) return;
        const seq = ++syncSeq;
        const g = galleryRef.current;

        const qualityPreset =
          GALLERY_QUALITY_PRESETS.find((q) => q.id === (g.qualityPreset ?? 'auto')) ??
          GALLERY_QUALITY_PRESETS[0];
        const radialSegs = isSoftwareGl
          ? Math.min(qualityPreset.radialSegments, 56)
          : qualityPreset.radialSegments;
        renderer.setPixelRatio(
          isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, qualityPreset.dprCap),
        );

        const lighting = resolveEffectiveLighting(g);
        const stageSig = JSON.stringify({
          tpl: g.template,
          sp: g.spacingCm,
          rc: g.rolls.length,
          sd: g.showSideDecorRolls,
          sdc: g.sideDecorCount,
          sdl: g.sideDecorLightIntensity,
          sdp: g.sideDecorPaletteMode,
          cf: g.carpetFloorFromSelectedRoll,
          fm: g.floorMode,
          fr: g.floorRotationDeg,
          sel: g.carpetFloorFromSelectedRoll || (g.floorMode && g.floorMode !== 'showroom') ? g.selectedRollId : null,
          lt: lighting,
          qp: g.qualityPreset,
          fov: g.cameraFovDeg,
          dims: g.rolls.map((r) => `${r.heightM}:${r.diameterCm}`).join(','),
        });

        const { layout } = buildStageAndLightsSync(g);
        threeRef.current.lastStageSig = stageSig;

        const itemsToLoad = g.rolls.map((r) => ({ url: r.imageUrl, label: r.name }));
        const allCached =
          !forceRetryUrls?.length &&
          itemsToLoad.every((it) => sharedGalleryAssetManager.hasReady(it.url));

        clearTimeout(fallbackStageTimerId);
        if (!allCached && rollsGroup.children.length === 0) {
          fallbackStageTimerId = window.setTimeout(() => {
            if (!disposed && seq === syncSeq) requestRender();
          }, 1600);
        }

        if (!allCached) {
          await sharedGalleryAssetManager.loadBatch(itemsToLoad, {
            forceRetryUrls,
            isCancelled: () => disposed || seq !== syncSeq,
            onProgress: (snap) => {
              if (disposed || seq !== syncSeq) return;
              setAssetProgress(snap);
              onAssetsStatusRef.current?.(snap);
            },
          });
        } else {
          const doneSnap: AssetProgressSnapshot = {
            total: itemsToLoad.length,
            loaded: itemsToLoad.length,
            failed: [],
            isComplete: true,
          };
          setAssetProgress(doneSnap);
          onAssetsStatusRef.current?.(doneSnap);
        }
        clearTimeout(fallbackStageTimerId);
        if (disposed || seq !== syncSeq || !threeRef.current) return;

        // If floor carpet relies on newly decoded image, rebuild stage once
        if (g.carpetFloorFromSelectedRoll || (g.floorMode && g.floorMode !== 'showroom')) {
          buildStageAndLightsSync(g);
        }

        // Incremental swap: keep existing roll textures cleanly until fresh meshes replace them
        const prevRollsGroupChildren = [...rollsGroup.children];
        const nextClickable: THREE.Object3D[] = [];
        const nextRollGroupsById = new Map<string, THREE.Group>();
        const nextOuterMeshesById = new Map<string, THREE.Mesh>();
        const nextSelectionRingsById = new Map<string, THREE.Mesh>();
        const nextProcessedMap = new Map<string, HTMLCanvasElement>();

        g.rolls.forEach((roll, idx) => {
          const isSelected = roll.id === g.selectedRollId;
          const isCloseupLike =
            viewPresetRef.current === 'closeup' ||
            viewPresetRef.current === 'texture_detail' ||
            viewPresetRef.current === 'compare';
          const texMaxDim = resolveEffectiveTexMaxDim(
            g.qualityPreset,
            isSoftwareGl,
            isSelected || isCloseupLike,
            false,
            gpuMaxTexSize,
          );
          const rawImg = sharedGalleryAssetManager.get(roll.imageUrl);
          const spinDeg = isSelected ? inspectSpinRef.current : 0;
          const built = buildRollMeshGroup(
            roll,
            layout.positionsX[idx] ?? 0,
            rawImg,
            lighting,
            radialSegs,
            texMaxDim,
            isSelected,
            spinDeg,
            nextProcessedMap,
          );
          rollsGroup.add(built.group);
          nextClickable.push(...built.clickable);
          nextRollGroupsById.set(roll.id, built.group);
          nextOuterMeshesById.set(roll.id, built.outerMesh);
          nextSelectionRingsById.set(roll.id, built.ringMesh);
        });

        // Remove and dispose previous roll children after new ones are attached
        prevRollsGroupChildren.forEach((child) => {
          rollsGroup.remove(child);
          disposeObjectSubtree(child, protectedTextures);
        });

        threeRef.current.clickableMeshes = nextClickable;
        threeRef.current.rollGroupsById = nextRollGroupsById;
        threeRef.current.rollOuterMeshesById = nextOuterMeshesById;
        threeRef.current.selectionRingsById = nextSelectionRingsById;
        threeRef.current.processedCanvasByRollId = nextProcessedMap;

        if (!isSoftwareGl) {
          renderer.compile(scene, camera);
        }
        requestRender();
      };

      threeRef.current = {
        renderer,
        scene,
        camera,
        controls,
        envMap,
        stageGroup,
        rollsGroup,
        lightsGroup,
        contactShadowTex,
        bumpTex,
        creviceTex,
        protectedTextures,
        isSoftwareGl,
        gpuMaxTexSize,
        maxAniso,
        clickableMeshes: [],
        rollGroupsById: new Map(),
        rollOuterMeshesById: new Map(),
        selectionRingsById: new Map(),
        processedCanvasByRollId: new Map(),
        desiredCamPos: null,
        desiredTarget: null,
        transitionActive: false,
        lastStageSig: '',
        requestRender,
        updateProjectedLabelsNow,
        syncSceneNow,
      };

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(timerId);
        clearTimeout(fallbackStageTimerId);
        clearTimeout(labelTimerId);
        clearActiveSync();
        ro.disconnect();
        controls.removeEventListener('start', onControlsStart);
        controls.removeEventListener('change', onControlsChange);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
        controls.dispose();
        disposeObjectSubtree(stageGroup, protectedTextures);
        disposeObjectSubtree(rollsGroup, protectedTextures);
        bumpTex.dispose();
        contactShadowTex.dispose();
        creviceTex.dispose();
        envMap.dispose();
        renderer.dispose();
        mount.innerHTML = '';
        threeRef.current = null;
      };
    }, []);

    // Re-sync meshes/textures/stage when gallery config changes
    useEffect(() => {
      if (!threeRef.current) return;
      void threeRef.current.syncSceneNow();
    }, [
      gallery.rolls,
      gallery.template,
      gallery.spacingCm,
      gallery.selectedRollId,
      gallery.showSideDecorRolls,
      gallery.sideDecorCount,
      gallery.sideDecorLightIntensity,
      gallery.sideDecorPaletteMode,
      gallery.neutralLighting,
      gallery.displayMode,
      gallery.lighting,
      gallery.carpetFloorFromSelectedRoll,
      gallery.floorMode,
      gallery.floorRotationDeg,
      gallery.qualityPreset,
      gallery.cameraFovDeg,
      catalog,
    ]);

    // Fast inspection spin without rebuilding textures or stage
    useEffect(() => {
      const ctx = threeRef.current;
      if (!ctx) return;
      const selId = gallery.selectedRollId ?? gallery.rolls[0]?.id;
      if (!selId) return;
      const roll = gallery.rolls.find((r) => r.id === selId);
      const outer = ctx.rollOuterMeshesById.get(selId);
      if (roll && outer) {
        outer.rotation.y = ((roll.wrapStartAngleDeg + inspectSpinDeg) * Math.PI) / 180;
        ctx.requestRender();
      }
    }, [inspectSpinDeg, gallery.selectedRollId]);

    // Re-project labels when label mode changes
    useEffect(() => {
      threeRef.current?.updateProjectedLabelsNow();
    }, [gallery.labelMode, gallery.showMaterialNames]);

    // Update camera when view preset, FOV, floor mode, or layout changes
    useEffect(() => {
      const ctx = threeRef.current;
      const container = containerRef.current;
      if (!ctx || !container) return;
      const isTopDown = viewPreset === 'top_down';
      const overhead = ctx.stageGroup.getObjectByName('gallery-overhead');
      if (overhead) {
        overhead.visible = !isTopDown;
      }
      const backwall = ctx.stageGroup.getObjectByName('gallery-backwall');
      if (backwall) {
        backwall.visible = !isTopDown;
      }
      if (ctx.scene.fog && ctx.scene.fog instanceof THREE.Fog) {
        const theme = TEMPLATE_THEMES[gallery.template] ?? TEMPLATE_THEMES.dark_showroom;
        ctx.scene.fog.near = isTopDown ? 48 : theme.isCyclorama ? 24 : 18;
        ctx.scene.fog.far = isTopDown ? 95 : theme.isCyclorama ? 62 : 52;
      }
      const aspect = (container.clientWidth || 16) / Math.max(1, container.clientHeight || 9);
      const { camPos, target, fov } = computeDesiredCamera(gallery, viewPreset, aspect);
      ctx.camera.fov = fov;
      ctx.camera.updateProjectionMatrix();
      ctx.desiredCamPos = camPos;
      ctx.desiredTarget = target;
      ctx.transitionActive = true;
      if (ctx.isSoftwareGl) {
        ctx.camera.position.copy(camPos);
        ctx.controls.target.copy(target);
        ctx.controls.update();
        ctx.transitionActive = false;
      }
      ctx.requestRender();
    }, [
      viewPreset,
      gallery.rolls.length,
      gallery.spacingCm,
      gallery.selectedRollId,
      gallery.cameraFovDeg,
      gallery.floorMode,
      gallery.carpetFloorFromSelectedRoll,
      gallery.template,
    ]);

    const firstRollHeight = gallery.rolls[0]?.heightM ?? 4;
    const isCompareOrDetail =
      viewPreset === 'closeup' || viewPreset === 'compare' || viewPreset === 'texture_detail';
    const activeLabelMode: GalleryLabelMode =
      gallery.labelMode ?? (gallery.showMaterialNames ? 'names' : 'clean');
    const isTopDownPreset = viewPreset === 'top_down';
    const showOverlayTitle =
      !isCompareOrDetail &&
      !isTopDownPreset &&
      gallery.showCollectionTitle &&
      gallery.collectionName.trim() &&
      activeLabelMode !== 'clean';
    const showOverlayGauge =
      !isCompareOrDetail &&
      !isTopDownPreset &&
      gallery.showHeightIndicator &&
      gallery.rolls.length > 0 &&
      activeLabelMode !== 'clean' &&
      activeLabelMode !== 'title_only';
    const showOverlayLabels =
      !isCompareOrDetail &&
      gallery.rolls.length > 0 &&
      (activeLabelMode === 'names' || activeLabelMode === 'numbers');
    const useCompactBadges = activeLabelMode === 'numbers' || projectedLabels.compactMode;

    return (
      <div
        className={
          viewPreset === 'compare'
            ? 'flex h-full min-h-[260px] w-full flex-col gap-1.5'
            : 'flex w-full flex-col gap-1.5 lg:h-full lg:min-h-0'
        }
      >
        <div
          ref={containerRef}
          data-testid="roll-gallery-stage"
          dir="ltr"
          className={`relative w-full overflow-hidden rounded-xl border border-[var(--fp-border)] bg-[#080F1D] select-none ${
            viewPreset === 'compare'
              ? 'flex-1 min-h-[240px]'
              : 'aspect-[16/9] max-h-[55vh] min-h-[260px] lg:aspect-auto lg:flex-1 lg:min-h-[220px] lg:max-h-none'
          }`}
        >
          <div ref={mountRef} className="h-full w-full" />

          {showOverlayTitle && (
            <div
              dir="rtl"
              data-testid="gallery-overlay-title"
              className="pointer-events-none absolute top-2.5 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-[#c9a558]/50 bg-[#0B0E14]/90 px-4 py-1 text-center text-xs sm:text-sm font-extrabold text-[#F8FAFC] shadow-lg"
            >
              {gallery.collectionName}
            </div>
          )}

          {showOverlayGauge && (
            <div
              dir="rtl"
              data-testid="gallery-overlay-height"
              className="pointer-events-none absolute top-[17%] bottom-[17%] left-3 z-10 flex items-center gap-1.5"
            >
              <div className="relative h-full w-[2px] bg-white/90">
                <span className="absolute -top-1 -left-[3px] h-2 w-2 border-t-2 border-l-2 border-white/90 rotate-45" />
                <span className="absolute -bottom-1 -left-[3px] h-2 w-2 border-b-2 border-r-2 border-white/90 rotate-45" />
              </div>
              <span className="rounded bg-[#0B0E14]/88 px-2 py-0.5 text-[11px] font-bold text-white font-num">
                {formatNum(firstRollHeight)} متر
              </span>
            </div>
          )}

          {/* True 3D-Projected Anti-Overlap Roll Labels */}
          {showOverlayLabels && projectedLabels.labels.length > 0 && (
            <div
              data-testid="gallery-overlay-names"
              className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
            >
              {projectedLabels.labels.map((lbl) => {
                const isSel = lbl.rollId === gallery.selectedRollId;
                const stageH = containerRef.current?.clientHeight || 420;
                const topPx = useCompactBadges
                  ? Math.min(Math.max(24, lbl.screenY + lbl.rowOffsetPx + 6), stageH - 18)
                  : Math.min(Math.max(24, lbl.screenY + lbl.rowOffsetPx), stageH - 16);
                return (
                  <div
                    key={lbl.rollId}
                    style={{
                      left: `${lbl.clampedX}px`,
                      top: `${topPx}px`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className={`absolute whitespace-nowrap font-bold shadow ${
                      useCompactBadges
                        ? `grid h-5 w-5 place-items-center rounded-full text-[10px] font-num border ${
                            isSel
                              ? 'bg-[#F5C451] text-[#080F1D] border-white'
                              : 'bg-[#080F1D]/90 text-[#F5C451] border-[#F5C451]/60'
                          }`
                        : `rounded px-2 py-0.5 text-[10px] border ${
                            isSel
                              ? 'bg-[#F5C451] text-[#080F1D] border-[#F5C451]'
                              : 'bg-[#080F1D]/88 text-slate-100 border-white/15'
                          }`
                    }`}
                  >
                    {useCompactBadges ? lbl.index + 1 : `${lbl.index + 1}. ${lbl.name}`}
                  </div>
                );
              })}
            </div>
          )}

          {/* Loading Progress Overlay (FP14-02) */}
          {!assetProgress.isComplete && assetProgress.total > 0 && (
            <div
              dir="rtl"
              data-testid="gallery-loading-overlay"
              className="pointer-events-none absolute top-3 right-3 z-20 rounded-xl border border-[var(--fp-gold)]/50 bg-[#080F1D]/92 px-3 py-2 text-[11px] text-slate-100 shadow-lg"
            >
              <div className="font-bold text-[var(--fp-gold)]">جارٍ تجهيز معرض الرولات…</div>
              <div className="mt-0.5 font-num text-[10px] text-slate-300">
                تم تجهيز {assetProgress.loaded} من {assetProgress.total} رولات
              </div>
              <div className="mt-1 h-1 w-36 overflow-hidden rounded-full bg-slate-700">
                <div
                  className="h-full bg-[#F5C451] transition-all"
                  style={{
                    width: `${Math.round((assetProgress.loaded / Math.max(1, assetProgress.total)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Failed Asset Retry Banner (FP14-02) */}
          {assetProgress.isComplete && assetProgress.failed.length > 0 && (
            <div
              dir="rtl"
              data-testid="gallery-failed-assets-banner"
              className="absolute bottom-3 left-3 z-20 flex items-center gap-2 rounded-lg border border-red-500/50 bg-[#1B1114]/92 px-3 py-1.5 text-[11px] text-red-200"
            >
              <span>تعذّر تحميل {assetProgress.failed.length} ملف خامة.</span>
              <button
                type="button"
                onClick={() => {
                  const urls = gallery.rolls.map((r) => r.imageUrl);
                  void threeRef.current?.syncSceneNow(urls);
                }}
                className="rounded bg-red-500/25 px-2 py-0.5 font-bold text-red-100 hover:bg-red-500/40"
              >
                إعادة المحاولة
              </button>
            </div>
          )}

          {(webglError || contextLost) && (
            <div
              dir="rtl"
              className="absolute inset-0 z-30 grid place-items-center bg-[#080F1D]/92 p-6 text-center text-xs text-red-400"
            >
              {webglError || 'تم تعليق سياق العرض ثلاثي الأبعاد مؤقتاً؛ أعد تحميل الصفحة أو التبويب.'}
            </div>
          )}
        </div>

        {/* Unobstructed compact legend below the 3D showroom frame */}
        {showOverlayLabels && projectedLabels.labels.length > 0 && useCompactBadges && (
          <div
            dir="rtl"
            data-testid="gallery-compact-legend"
            className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel-elevated)] px-3 py-1.5 text-[11px] text-[var(--fp-text)]"
          >
            {gallery.rolls.map((r, idx) => (
              <span
                key={r.id}
                className={
                  r.id === gallery.selectedRollId
                    ? 'font-bold text-[var(--fp-gold)]'
                    : 'text-[var(--fp-text-secondary)]'
                }
              >
                <span className="font-num font-bold text-[var(--fp-gold)]">{idx + 1}.</span> {r.name}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  },
);
