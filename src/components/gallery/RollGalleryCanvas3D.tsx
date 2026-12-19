import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CatalogItem, GalleryTemplate, RollGalleryItem, RollGalleryState } from '../../types';
import {
  clampNumber,
  computeGalleryRowLayout,
  computeRollUvMetrics,
  computeShowroomFloorUvRepeat,
  isRollPlainCarpet,
  normalizeCropRect,
} from '../../engines/gallery/rollGalleryMath';
import {
  buildPlainCarpetSurface,
  createDefaultPlainCarpetConfig,
} from '../../engines/visualization/plainCarpetRenderer';
import { formatNum } from '../../utils/format';

const SHOWROOM_FLOOR_WIDTH_M = 52;
const SHOWROOM_FLOOR_DEPTH_M = 38;

export type GalleryViewPreset = 'angled' | 'front' | 'closeup' | 'compare';

export interface RollGalleryCanvasHandle {
  exportSnapshot: (format: 'png' | 'jpeg', width?: number, height?: number) => string | null;
  resetCamera: () => void;
}

interface RollGalleryCanvas3DProps {
  gallery: RollGalleryState;
  catalog?: CatalogItem[];
  viewPreset: GalleryViewPreset;
  onSelectRoll: (id: string) => void;
}

const TEMPLATE_THEMES: Record<
  GalleryTemplate,
  {
    bgHex: number;
    fogHex: number;
    floorBaseHex: string;
    floorVeinHex: string;
    floorRoughness: number;
    wallHex: number;
    pilasterHex: number;
    plinthHex: number;
    trimHex: number;
    corniceHex: number;
    ceilingHex: number;
    keyIntensity: number;
    hemiSkyHex: number;
    hemiGroundHex: number;
    hemiIntensity: number;
    spotIntensity: number;
    spotColor: number;
  }
> = {
  dark_showroom: {
    bgHex: 0x07090d,
    fogHex: 0x07090d,
    floorBaseHex: '#634f3b',
    floorVeinHex: '#3f3022',
    floorRoughness: 0.22,
    wallHex: 0x0f1218,
    pilasterHex: 0x161a23,
    plinthHex: 0x0d0f14,
    trimHex: 0x5c4329,
    corniceHex: 0x2a1f16,
    ceilingHex: 0x06070a,
    keyIntensity: 1.32,
    hemiSkyHex: 0xdbeafe,
    hemiGroundHex: 0x1c1917,
    hemiIntensity: 0.42,
    spotIntensity: 1.65,
    spotColor: 0xffe4b8,
  },
  light_gallery: {
    bgHex: 0xe6ebf2,
    fogHex: 0xe6ebf2,
    floorBaseHex: '#d9d2c5',
    floorVeinHex: '#bdb3a2',
    floorRoughness: 0.34,
    wallHex: 0xf1f4f9,
    pilasterHex: 0xdde3ec,
    plinthHex: 0x232934,
    trimHex: 0xa6895e,
    corniceHex: 0x3b3228,
    ceilingHex: 0xcbd5e1,
    keyIntensity: 1.4,
    hemiSkyHex: 0xffffff,
    hemiGroundHex: 0x94a3b8,
    hemiIntensity: 0.82,
    spotIntensity: 1.1,
    spotColor: 0xfff7ea,
  },
  studio_neutral: {
    bgHex: 0x1c2028,
    fogHex: 0x1c2028,
    floorBaseHex: '#2e3440',
    floorVeinHex: '#232832',
    floorRoughness: 0.48,
    wallHex: 0x222731,
    pilasterHex: 0x2a303c,
    plinthHex: 0x14171f,
    trimHex: 0x475569,
    corniceHex: 0x1e2430,
    ceilingHex: 0x151820,
    keyIntensity: 1.3,
    hemiSkyHex: 0xf8fafc,
    hemiGroundHex: 0x1e293b,
    hemiIntensity: 0.68,
    spotIntensity: 1.25,
    spotColor: 0xffffff,
  },
};

const SIDE_DECOR_PALETTES: Array<{ baseHex: string; stripeHex: string; capRgb: [number, number, number] }> = [
  { baseHex: '#35322d', stripeHex: '#24211d', capRgb: [53, 50, 45] },
  { baseHex: '#464038', stripeHex: '#322d27', capRgb: [70, 64, 56] },
  { baseHex: '#272c33', stripeHex: '#1b1e24', capRgb: [39, 44, 51] },
  { baseHex: '#50473d', stripeHex: '#39322a', capRgb: [80, 71, 61] },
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

function loadDomImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function createShowroomFloorTexture(baseHex: string, veinHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 180; i++) {
      const rx = ((i * 97) % 512);
      const ry = ((i * 173) % 512);
      const rad = 28 + (i % 46);
      const grad = ctx.createRadialGradient(rx, ry, 2, rx, ry, rad);
      grad.addColorStop(0, i % 2 === 0 ? 'rgba(255,248,236,0.065)' : 'rgba(10,8,6,0.085)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(rx - rad, ry - rad, rad * 2, rad * 2);
    }

    ctx.strokeStyle = veinHex;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 1.6;
    for (let v = 0; v < 7; v++) {
      ctx.beginPath();
      const y0 = 35 + v * 68;
      ctx.moveTo(0, y0);
      ctx.bezierCurveTo(160, y0 + ((v % 2 === 0) ? 18 : -16), 340, y0 - ((v % 2 === 0) ? 14 : -18), 512, y0 + 4);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = 'rgba(10, 12, 16, 0.30)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 256, 256);
    ctx.strokeRect(256, 0, 256, 256);
    ctx.strokeRect(0, 256, 256, 256);
    ctx.strokeRect(256, 256, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 12);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWallPanelTexture(baseColorHex: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const col = new THREE.Color(baseColorHex);
    const r = Math.round(col.r * 255);
    const g = Math.round(col.g * 255);
    const b = Math.round(col.b * 255);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, 0, 256, 256);
    // Subtle vertical showroom wall paneling flutes
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let x = 0; x < 256; x += 32) {
      ctx.fillRect(x, 0, 3, 256);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let x = 3; x < 256; x += 32) {
      ctx.fillRect(x, 0, 2, 256);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 2);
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
    ctx.globalAlpha = 0.25;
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
        const checker = ((x / 4 + y / 4) % 2) === 0;
        const v = checker ? 142 : 114;
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 3, 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0,0,0,0.82)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.36)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function sampleDominantRgb(img: HTMLImageElement | null): [number, number, number] {
  if (!img) return [158, 142, 118];
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  if (!ctx) return [158, 142, 118];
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
    return [158, 142, 118];
  }
}

function createSpiralCapTexture(baseRgb: [number, number, number]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const [r, g, b] = baseRgb;
    ctx.fillStyle = `rgb(${Math.max(20, r - 12)}, ${Math.max(20, g - 12)}, ${Math.max(20, b - 12)})`;
    ctx.fillRect(0, 0, 256, 256);

    const cx = 128;
    const cy = 128;
    for (let rad = 28; rad <= 124; rad += 7) {
      ctx.strokeStyle = rad % 14 === 0
        ? `rgba(${Math.min(255, r + 24)}, ${Math.min(255, g + 22)}, ${Math.min(255, b + 18)}, 0.55)`
        : 'rgba(18, 16, 14, 0.36)';
      ctx.lineWidth = rad % 14 === 0 ? 3 : 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#5c4632';
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#121318';
    ctx.beginPath();
    ctx.arc(cx, cy, 19, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildProcessedRollCanvas(
  img: HTMLImageElement | null,
  roll: RollGalleryItem,
): HTMLCanvasElement {
  const crop = normalizeCropRect(roll.cropRect);
  const srcW = img ? Math.max(16, Math.round(crop.width * img.naturalWidth)) : 512;
  const srcH = img ? Math.max(16, Math.round(crop.height * img.naturalHeight)) : 512;
  const rot90 = roll.orientationDeg === 90 || roll.orientationDeg === 270;
  const targetMax = 1536;
  const scale = Math.min(1, targetMax / Math.max(srcW, srcH));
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
    ctx.fillStyle = '#4f4a40';
    ctx.fillRect(0, 0, outW, outH);
    ctx.strokeStyle = 'rgba(245, 196, 81, 0.4)';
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
  return canvas;
}

function buildPlainGallerySurfaceCanvas(
  img: HTMLImageElement | null,
  roll: RollGalleryItem,
  widthM: number,
  lengthM: number,
): HTMLCanvasElement {
  const crop = normalizeCropRect(roll.cropRect);
  const pileDensity = clampNumber(roll.plainCarpetScale ?? 1, 0.25, 3);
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
  return buildPlainCarpetSurface(img, config, widthM, lengthM, 1024, 1024) ?? buildProcessedRollCanvas(img, roll);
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

export const RollGalleryCanvas3D = forwardRef<RollGalleryCanvasHandle, RollGalleryCanvas3DProps>(
  function RollGalleryCanvas3D({ gallery, catalog, viewPreset, onSelectRoll }, ref) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [webglError, setWebglError] = useState<string | null>(null);
    const [contextLost, setContextLost] = useState(false);

    const galleryRef = useRef(gallery);
    galleryRef.current = gallery;
    const catalogRef = useRef(catalog);
    catalogRef.current = catalog;
    const viewPresetRef = useRef(viewPreset);
    viewPresetRef.current = viewPreset;
    const onSelectRollRef = useRef(onSelectRoll);
    onSelectRollRef.current = onSelectRoll;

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
      isSoftwareGl: boolean;
      clickableMeshes: THREE.Object3D[];
      rollGroupsById: Map<string, THREE.Group>;
      selectionRingsById: Map<string, THREE.Mesh>;
      desiredCamPos: THREE.Vector3 | null;
      desiredTarget: THREE.Vector3 | null;
      transitionActive: boolean;
      requestRender: () => void;
      imageCache: Map<string, HTMLImageElement | null>;
      syncSceneNow: () => Promise<void>;
    } | null>(null);

    const computeDesiredCamera = (
      g: RollGalleryState,
      preset: GalleryViewPreset,
      aspect: number,
    ): { camPos: THREE.Vector3; target: THREE.Vector3 } => {
      const layout = computeGalleryRowLayout(g.rolls, g.spacingCm, 34, aspect);
      if ((preset === 'closeup' || preset === 'compare') && g.rolls.length > 0) {
        const selIdx = Math.max(
          0,
          g.rolls.findIndex((r) => r.id === g.selectedRollId),
        );
        const selRoll = g.rolls[selIdx] ?? g.rolls[0];
        const x = layout.positionsX[selIdx] ?? 0;
        const plinthH = 0.14;
        const radius = (selRoll.diameterCm / 100) / 2;
        const targetY = plinthH + selRoll.heightM * 0.54;
        const dist = Math.max(1.38, radius * 4.6 + selRoll.heightM * 0.30);
        return {
          camPos: new THREE.Vector3(x + dist * 0.36, targetY + 0.25, dist * 0.94),
          target: new THREE.Vector3(x, targetY, 0),
        };
      }
      if (preset === 'front') {
        const dist = layout.cameraDistance * 0.98;
        return {
          camPos: new THREE.Vector3(0, layout.cameraTargetY + 0.10, dist),
          target: new THREE.Vector3(0, layout.cameraTargetY, -0.06),
        };
      }
      // Default 'angled': realistic architectural 3/4 carpet showroom perspective matching reference
      const azimuthRad = 0.27;
      const dist = layout.cameraDistance * 1.03;
      return {
        camPos: new THREE.Vector3(
          Math.sin(azimuthRad) * dist,
          layout.cameraTargetY + 0.14,
          Math.cos(azimuthRad) * dist,
        ),
        target: new THREE.Vector3(-0.08, layout.cameraTargetY, -0.15),
      };
    };

    useImperativeHandle(
      ref,
      () => ({
        resetCamera: () => {
          const ctx = threeRef.current;
          if (!ctx) return;
          const aspect = (containerRef.current?.clientWidth || 16) / Math.max(1, containerRef.current?.clientHeight || 9);
          const { camPos, target } = computeDesiredCamera(galleryRef.current, viewPresetRef.current, aspect);
          ctx.desiredCamPos = camPos;
          ctx.desiredTarget = target;
          ctx.transitionActive = true;
          ctx.requestRender();
        },
        exportSnapshot: (format: 'png' | 'jpeg', width = 1600, height = 900) => {
          const ctx = threeRef.current;
          const mount = mountRef.current;
          if (!ctx || !mount) return null;
          if (ctx.renderer.getContext()?.isContextLost()) return null;

          const { renderer, scene, camera, selectionRingsById } = ctx;
          const prevW = mount.clientWidth || 1280;
          const prevH = mount.clientHeight || 720;
          const prevPixelRatio = renderer.getPixelRatio();

          const prevVis: boolean[] = [];
          const rings = Array.from(selectionRingsById.values());
          rings.forEach((ring, idx) => {
            prevVis[idx] = ring.visible;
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

            const g = galleryRef.current;
            const layout = computeGalleryRowLayout(g.rolls, g.spacingCm, 34, width / height);

            if (g.showCollectionTitle && g.collectionName.trim()) {
              c2d.save();
              const title = g.collectionName.trim();
              const boxW = Math.min(width * 0.42, 420);
              const boxH = 54;
              const bx = (width - boxW) / 2;
              const by = 22;
              c2d.fillStyle = 'rgba(15, 18, 26, 0.88)';
              c2d.strokeStyle = 'rgba(245, 196, 81, 0.48)';
              c2d.lineWidth = 1.5;
              c2d.beginPath();
              c2d.roundRect(bx, by, boxW, boxH, 8);
              c2d.fill();
              c2d.stroke();
              c2d.fillStyle = '#F8FAFC';
              c2d.font = '700 22px Cairo, sans-serif';
              c2d.textAlign = 'center';
              c2d.textBaseline = 'middle';
              c2d.fillText(title, width / 2, by + boxH / 2 + 1);
              c2d.restore();
            }

            if (g.showHeightIndicator && g.rolls.length > 0) {
              const firstRoll = g.rolls[0];
              const hLabel = `${formatNum(firstRoll.heightM)} متر`;
              c2d.save();
              const lineX = 56;
              const topY = height * 0.22;
              const botY = height * 0.78;
              c2d.strokeStyle = '#F8FAFC';
              c2d.fillStyle = '#F8FAFC';
              c2d.lineWidth = 2.5;
              c2d.beginPath();
              c2d.moveTo(lineX, topY);
              c2d.lineTo(lineX, botY);
              c2d.stroke();
              c2d.beginPath();
              c2d.moveTo(lineX, topY);
              c2d.lineTo(lineX - 6, topY + 12);
              c2d.lineTo(lineX + 6, topY + 12);
              c2d.closePath();
              c2d.fill();
              c2d.beginPath();
              c2d.moveTo(lineX, botY);
              c2d.lineTo(lineX - 6, botY - 12);
              c2d.lineTo(lineX + 6, botY - 12);
              c2d.closePath();
              c2d.fill();
              c2d.font = '700 18px Cairo, sans-serif';
              c2d.textAlign = 'left';
              c2d.textBaseline = 'middle';
              c2d.fillText(hLabel, lineX + 12, (topY + botY) / 2);
              c2d.restore();
            }

            if (g.showMaterialNames && g.rolls.length > 0) {
              const plinthBottomVec = new THREE.Vector3();
              const boxWidth = Math.min(108, Math.max(66, Math.floor((width * 0.72) / Math.max(1, g.rolls.length))));
              c2d.save();
              c2d.font = g.rolls.length >= 8 ? '700 11px Cairo, sans-serif' : '700 12px Cairo, sans-serif';
              c2d.textAlign = 'center';
              g.rolls.forEach((roll, idx) => {
                const wx = layout.positionsX[idx] ?? 0;
                plinthBottomVec.set(wx, 0.04, (roll.diameterCm / 100) * 0.65);
                plinthBottomVec.project(camera);
                const sx = ((plinthBottomVec.x + 1) / 2) * width;
                const staggerY = g.rolls.length >= 8 && idx % 2 === 1 ? 24 : 0;
                const sy = Math.min(height - 16, (-(plinthBottomVec.y - 1) / 2) * height + 16 + staggerY);
                if (sx > 36 && sx < width - 36) {
                  c2d.fillStyle = 'rgba(8, 15, 29, 0.84)';
                  c2d.beginPath();
                  c2d.roundRect(sx - boxWidth / 2, sy - 10, boxWidth, 20, 4);
                  c2d.fill();
                  c2d.fillStyle = '#F5C451';
                  const maxChars = g.rolls.length >= 8 ? 11 : 16;
                  c2d.fillText(roll.name.slice(0, maxChars), sx, sy + 4);
                }
              });
              c2d.restore();
            }

            const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
            return out.toDataURL(mime, format === 'jpeg' ? 0.92 : undefined);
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

      const theme0 = TEMPLATE_THEMES[galleryRef.current.template];
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.setClearColor(theme0.bgHex, 1);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      let lastCanvasW = container.clientWidth || 960;
      let lastCanvasH = container.clientHeight || 540;
      const initW = lastCanvasW;
      const initH = lastCanvasH;
      renderer.setSize(initW, initH, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      mount.innerHTML = '';
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(theme0.bgHex);
      scene.fog = new THREE.Fog(theme0.fogHex, 15, 44);

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envMap = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envMap;
      pmremGenerator.dispose();

      const camera = new THREE.PerspectiveCamera(34, initW / Math.max(1, initH), 0.1, 80);
      const initCam = computeDesiredCamera(galleryRef.current, viewPresetRef.current, initW / Math.max(1, initH));
      camera.position.copy(initCam.camPos);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.copy(initCam.target);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.07;
      controls.minPolarAngle = 0.15;
      controls.maxPolarAngle = Math.PI * 0.49;
      controls.minDistance = 1.05;
      controls.maxDistance = 32;
      controls.update();

      const stageGroup = new THREE.Group();
      const rollsGroup = new THREE.Group();
      const lightsGroup = new THREE.Group();
      scene.add(lightsGroup, stageGroup, rollsGroup);

      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const bumpTex = createWeaveBumpTexture(maxAniso);
      const contactShadowTex = createContactShadowTexture();

      const protectedTextures = new Set<THREE.Texture>([bumpTex, contactShadowTex, envMap]);

      let frameId = 0;
      let timerId = 0;
      let fallbackStageTimerId = 0;
      let activeSync: WebGLSync | null = null;
      let renderBusy = false;
      let renderDirty = false;
      let disposed = false;
      let suppressControlsEvents = false;
      let syncSeq = 0;
      let lastFrameMs = performance.now();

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

          const done = () => {
            renderBusy = false;
            if (renderDirty && !disposed) requestRender();
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      };

      const onControlsStart = () => {
        if (threeRef.current) {
          threeRef.current.transitionActive = false;
        }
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
          if (hitRollId) {
            onSelectRollRef.current(hitRollId);
          }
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

      const imageCache = new Map<string, HTMLImageElement | null>();

      const buildStageAndLightsSync = (g: RollGalleryState) => {
        const isNeutral = Boolean(g.neutralLighting);
        const theme = TEMPLATE_THEMES[g.template];

        const bgHex = isNeutral && g.template === 'studio_neutral' ? 0x1c2028 : theme.bgHex;
        scene.background = new THREE.Color(bgHex);
        scene.fog = new THREE.Fog(bgHex, 15, 44);
        renderer.toneMappingExposure = isNeutral ? 1.0 : 1.0;

        // Rebuild lights
        while (lightsGroup.children.length > 0) {
          lightsGroup.remove(lightsGroup.children[0]);
        }

        const hemi = new THREE.HemisphereLight(
          isNeutral ? 0xffffff : theme.hemiSkyHex,
          isNeutral ? 0x334155 : theme.hemiGroundHex,
          isNeutral ? 0.78 : theme.hemiIntensity,
        );
        lightsGroup.add(hemi);

        const layout = computeGalleryRowLayout(
          g.rolls,
          g.spacingCm,
          34,
          (container.clientWidth || 16) / Math.max(1, container.clientHeight || 9),
        );

        const keyLight = new THREE.DirectionalLight(
          isNeutral ? 0xffffff : 0xfff5e8,
          isNeutral ? 1.24 : theme.keyIntensity,
        );
        keyLight.position.set(3.8, layout.maxHeightM + 3.8, 5.4);
        keyLight.target.position.set(0, layout.maxHeightM * 0.48, 0);
        if (!isSoftwareGl) {
          keyLight.castShadow = true;
          keyLight.shadow.mapSize.width = 1024;
          keyLight.shadow.mapSize.height = 1024;
          const d = Math.max(7, layout.totalSpanM * 0.85);
          keyLight.shadow.camera.left = -d;
          keyLight.shadow.camera.right = d;
          keyLight.shadow.camera.top = d;
          keyLight.shadow.camera.bottom = -d;
          keyLight.shadow.bias = -0.0005;
        }
        lightsGroup.add(keyLight, keyLight.target);

        const fillLight = new THREE.DirectionalLight(
          isNeutral ? 0xffffff : 0xd6e6ff,
          isNeutral ? 0.58 : 0.36,
        );
        fillLight.position.set(-4.2, layout.maxHeightM * 0.72, 3.8);
        lightsGroup.add(fillLight);

        const rimLight = new THREE.DirectionalLight(
          isNeutral ? 0xf8fafc : 0xcbe6ff,
          0.42,
        );
        rimLight.position.set(-3.5, layout.maxHeightM + 2.2, -5.2);
        lightsGroup.add(rimLight);

        const spotColor = isNeutral ? 0xffffff : theme.spotColor;
        const spotGain = isNeutral ? 1.1 : theme.spotIntensity;
        const spotCount = Math.min(4, Math.max(2, Math.ceil(g.rolls.length / 3)));
        for (let s = 0; s < spotCount; s++) {
          const sx = spotCount === 1 ? 0 : (-0.42 + (0.84 * s) / (spotCount - 1)) * Math.max(3, layout.totalSpanM);
          const spot = new THREE.SpotLight(spotColor, spotGain * 6.0, 18, Math.PI / 5.4, 0.58, 1.45);
          spot.position.set(sx, layout.maxHeightM + 2.15, 2.3);
          spot.target.position.set(sx, layout.maxHeightM * 0.52, 0);
          lightsGroup.add(spot, spot.target);
        }

        // Rebuild showroom architecture
        disposeObjectSubtree(stageGroup, protectedTextures);
        stageGroup.clear();

        const plinthH = 0.14;
        const plinthW = Math.max(4.1, layout.totalSpanM + 0.85);
        const plinthD = Math.max(0.92, layout.maxDiameterM + 0.38);

        const createFloorMaterial = (
          gState: RollGalleryState,
          rawImg: HTMLImageElement | null,
        ): THREE.MeshStandardMaterial => {
          const activeRoll = gState.rolls.find((r) => r.id === gState.selectedRollId) ?? gState.rolls[0];
          if (gState.carpetFloorFromSelectedRoll && activeRoll) {
            const plainFloor = isRollPlainCarpet(activeRoll, catalogRef.current);
            const texCanvas = plainFloor
              ? buildPlainGallerySurfaceCanvas(rawImg, activeRoll, SHOWROOM_FLOOR_WIDTH_M, SHOWROOM_FLOOR_DEPTH_M)
              : buildProcessedRollCanvas(rawImg, activeRoll);
            const carpetTex = new THREE.CanvasTexture(texCanvas);
            carpetTex.colorSpace = THREE.SRGBColorSpace;
            carpetTex.anisotropy = maxAniso;

            const floorBump = bumpTex.clone();
            floorBump.needsUpdate = true;
            floorBump.wrapS = THREE.RepeatWrapping;
            floorBump.wrapT = THREE.RepeatWrapping;

            if (plainFloor) {
              carpetTex.wrapS = THREE.ClampToEdgeWrapping;
              carpetTex.wrapT = THREE.ClampToEdgeWrapping;
              carpetTex.repeat.set(1, 1);
              carpetTex.offset.set(0, 0);
              floorBump.repeat.set(96, 72);
            } else {
              carpetTex.wrapS = THREE.RepeatWrapping;
              carpetTex.wrapT = THREE.RepeatWrapping;
              const uvFloor = computeShowroomFloorUvRepeat(
                activeRoll,
                SHOWROOM_FLOOR_WIDTH_M,
                SHOWROOM_FLOOR_DEPTH_M,
              );
              carpetTex.repeat.set(uvFloor.repeatX, uvFloor.repeatY);
              carpetTex.offset.set((1 - uvFloor.repeatX) * 0.5, (1 - uvFloor.repeatY) * 0.5);
              floorBump.repeat.set(
                Math.min(180, Math.max(8, Math.round(uvFloor.repeatX * 3))),
                Math.min(180, Math.max(8, Math.round(uvFloor.repeatY * 3))),
              );
            }

            return new THREE.MeshStandardMaterial({
              map: carpetTex,
              bumpMap: floorBump,
              bumpScale: plainFloor ? 0.0035 : 0.0045,
              roughness: 0.9,
              metalness: 0.01,
              envMapIntensity: 0.28,
            });
          }

          const floorTex = createShowroomFloorTexture(theme.floorBaseHex, theme.floorVeinHex, maxAniso);
          return new THREE.MeshStandardMaterial({
            map: floorTex,
            roughness: theme.floorRoughness,
            metalness: 0.06,
            envMapIntensity: 0.9,
          });
        };

        const activeFloorRoll = g.rolls.find((r) => r.id === g.selectedRollId) ?? g.rolls[0];
        const initialFloorImg = activeFloorRoll ? (imageCache.get(activeFloorRoll.imageUrl) ?? null) : null;
        const floorMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(SHOWROOM_FLOOR_WIDTH_M, SHOWROOM_FLOOR_DEPTH_M),
          createFloorMaterial(g, initialFloorImg),
        );
        floorMesh.rotation.x = -Math.PI / 2;
        floorMesh.position.y = 0;
        floorMesh.receiveShadow = !isSoftwareGl;
        stageGroup.add(floorMesh);

        if (g.carpetFloorFromSelectedRoll) {
          const plinthGroundShadow = new THREE.Mesh(
            new THREE.PlaneGeometry(plinthW + 0.65, plinthD + 0.55),
            new THREE.MeshBasicMaterial({
              map: contactShadowTex,
              transparent: true,
              depthWrite: false,
              opacity: 0.45,
            }),
          );
          plinthGroundShadow.rotation.x = -Math.PI / 2;
          plinthGroundShadow.position.set(0, 0.003, 0);
          stageGroup.add(plinthGroundShadow);
        }

        const plinthMesh = new THREE.Mesh(
          new THREE.BoxGeometry(plinthW, plinthH, plinthD),
          new THREE.MeshStandardMaterial({
            color: theme.plinthHex,
            roughness: 0.42,
            metalness: 0.28,
          }),
        );
        plinthMesh.position.set(0, plinthH / 2, 0);
        plinthMesh.receiveShadow = !isSoftwareGl;
        stageGroup.add(plinthMesh);

        const plinthLip = new THREE.Mesh(
          new THREE.BoxGeometry(plinthW + 0.02, 0.024, 0.04),
          new THREE.MeshStandardMaterial({ color: theme.trimHex, roughness: 0.36, metalness: 0.42 }),
        );
        plinthLip.position.set(0, plinthH - 0.014, plinthD / 2 + 0.005);
        stageGroup.add(plinthLip);

        // Textured architectural showroom wall & deep recessed hero bay
        const wallZ = -(layout.maxDiameterM * 0.5 + 1.85);
        const backWallW = Math.max(22, plinthW + 16);
        const backWallH = Math.max(7.6, layout.maxHeightM + 3.4);
        const wallTex = createWallPanelTexture(theme.wallHex);
        const backWall = new THREE.Mesh(
          new THREE.BoxGeometry(backWallW, backWallH, 0.28),
          new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.86, metalness: 0.05 }),
        );
        backWall.position.set(0, backWallH / 2, wallZ);
        stageGroup.add(backWall);

        const heroBackdrop = new THREE.Mesh(
          new THREE.BoxGeometry(plinthW + 0.65, layout.maxHeightM + 0.55, 0.12),
          new THREE.MeshStandardMaterial({ color: theme.plinthHex, roughness: 0.82, metalness: 0.08 }),
        );
        heroBackdrop.position.set(0, plinthH + (layout.maxHeightM + 0.55) / 2, -(layout.maxDiameterM * 0.5 + 0.42));
        stageGroup.add(heroBackdrop);

        const pilasterGeo = new THREE.BoxGeometry(0.26, backWallH, 0.32);
        const pilasterMat = new THREE.MeshStandardMaterial({ color: theme.pilasterHex, roughness: 0.68, metalness: 0.16 });
        [-1, 1].forEach((side) => {
          const px = side * (plinthW / 2 + 0.44);
          const pilaster = new THREE.Mesh(pilasterGeo, pilasterMat);
          pilaster.position.set(px, backWallH / 2, -(layout.maxDiameterM * 0.5 + 0.36));
          stageGroup.add(pilaster);
        });

        // Sleek dark architectural cornice & valence beam above main bay
        const cornice = new THREE.Mesh(
          new THREE.BoxGeometry(plinthW + 0.96, 0.24, 0.68),
          new THREE.MeshStandardMaterial({ color: theme.corniceHex, roughness: 0.48, metalness: 0.28 }),
        );
        cornice.position.set(0, plinthH + layout.maxHeightM + 0.38, -0.08);
        stageGroup.add(cornice);

        // Dark ceiling coffer deck & recessed steel grid beams + spotlight cans
        const ceilingDeck = new THREE.Mesh(
          new THREE.PlaneGeometry(backWallW, 14),
          new THREE.MeshStandardMaterial({ color: theme.ceilingHex, roughness: 0.92, metalness: 0.12 }),
        );
        ceilingDeck.rotation.x = Math.PI / 2;
        ceilingDeck.position.set(0, layout.maxHeightM + 2.25, 1.5);
        stageGroup.add(ceilingDeck);

        const trackBar = new THREE.Mesh(
          new THREE.BoxGeometry(plinthW + 2.6, 0.06, 0.085),
          new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.4, metalness: 0.7 }),
        );
        trackBar.position.set(0, layout.maxHeightM + 2.02, 2.3);
        stageGroup.add(trackBar);

        const fixtureGeo = new THREE.CylinderGeometry(0.055, 0.068, 0.17, 12);
        const fixtureMat = new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          roughness: 0.32,
          metalness: 0.75,
          emissive: spotColor,
          emissiveIntensity: 0.68,
        });
        const fixtureCount = 6;
        for (let f = 0; f < fixtureCount; f++) {
          const fx = (-0.48 + (0.96 * f) / (fixtureCount - 1)) * (plinthW + 1.4);
          const can = new THREE.Mesh(fixtureGeo, fixtureMat);
          can.position.set(fx, layout.maxHeightM + 1.9, 2.3);
          can.rotation.x = Math.PI / 5;
          stageGroup.add(can);
        }

        // Flanking Side Decorative Showroom Racks (deeper background, subdued tones, non-interactive, excluded from hero count)
        if (g.showSideDecorRolls !== false) {
          const decorHeight = Math.min(3.55, Math.max(2.65, layout.maxHeightM * 0.85));
          const decorRadius = 0.215;
          const decorZ = -(layout.maxDiameterM * 0.5 + 1.05);
          const decorPerSide = 3;
          const decorGap = 0.49;
          const rackSpan = decorPerSide * decorGap + 0.36;

          const shelfMat = new THREE.MeshStandardMaterial({
            color: theme.plinthHex,
            roughness: 0.52,
            metalness: 0.22,
          });
          const sideBackMat = new THREE.MeshStandardMaterial({
            color: theme.pilasterHex,
            roughness: 0.88,
            metalness: 0.06,
          });

          [-1, 1].forEach((side, sideIdx) => {
            const innerX = side * (plinthW / 2 + 0.88);
            const centerRackX = innerX + side * (rackSpan / 2);

            const sidePlinth = new THREE.Mesh(new THREE.BoxGeometry(rackSpan, 0.11, 0.78), shelfMat);
            sidePlinth.position.set(centerRackX, 0.055, decorZ);
            stageGroup.add(sidePlinth);

            const sideRackBack = new THREE.Mesh(new THREE.BoxGeometry(rackSpan + 0.1, decorHeight + 0.42, 0.12), sideBackMat);
            sideRackBack.position.set(centerRackX, 0.11 + (decorHeight + 0.42) / 2, decorZ - 0.34);
            stageGroup.add(sideRackBack);

            for (let k = 0; k < decorPerSide; k++) {
              const pal = SIDE_DECOR_PALETTES[(k + sideIdx * 2) % SIDE_DECOR_PALETTES.length];
              const rx = innerX + side * (0.34 + k * decorGap);
              const rollTex = createSideDecorTexture(pal.baseHex, pal.stripeHex);
              const dRollMat = new THREE.MeshStandardMaterial({
                map: rollTex,
                roughness: 0.9,
                metalness: 0.02,
              });
              const dRoll = new THREE.Mesh(
                new THREE.CylinderGeometry(decorRadius, decorRadius, decorHeight, 28, 1, true),
                dRollMat,
              );
              dRoll.position.set(rx, 0.11 + decorHeight / 2, decorZ);
              dRoll.rotation.x = -0.022;
              dRoll.rotation.z = side * (k % 2 === 0 ? 0.015 : -0.01);
              stageGroup.add(dRoll);

              const dCap = new THREE.Mesh(
                new THREE.CircleGeometry(decorRadius, 24),
                new THREE.MeshStandardMaterial({
                  map: createSpiralCapTexture(pal.capRgb),
                  roughness: 0.85,
                }),
              );
              dCap.rotation.x = -Math.PI / 2;
              dCap.position.set(rx, 0.11 + decorHeight, decorZ - 0.022 * decorHeight * 0.5);
              stageGroup.add(dCap);

              const dShadow = new THREE.Mesh(
                new THREE.PlaneGeometry(decorRadius * 2.5, decorRadius * 2.5),
                new THREE.MeshBasicMaterial({
                  map: contactShadowTex,
                  transparent: true,
                  depthWrite: false,
                  opacity: 0.68,
                }),
              );
              dShadow.rotation.x = -Math.PI / 2;
              dShadow.position.set(rx, 0.114, decorZ);
              stageGroup.add(dShadow);
            }
          });
        }
        return { layout, floorMesh, createFloorMaterial };
      };

      const syncSceneNow = async () => {
        if (disposed || !threeRef.current) return;
        const seq = ++syncSeq;
        const g = galleryRef.current;

        const selFloorRoll = g.rolls.find((r) => r.id === g.selectedRollId) ?? g.rolls[0];
        const hadFloorImgBefore = selFloorRoll ? imageCache.has(selFloorRoll.imageUrl) : true;

        // Build stage + lighting synchronously, and avoid blocking SwiftShader with a premature empty-stage draw
        const { layout, floorMesh, createFloorMaterial } = buildStageAndLightsSync(g);
        const urls = Array.from(new Set(g.rolls.map((r) => r.imageUrl)));
        const allCached = urls.every((u) => imageCache.has(u));
        clearTimeout(fallbackStageTimerId);
        if (!allCached && rollsGroup.children.length === 0) {
          fallbackStageTimerId = window.setTimeout(() => {
            if (!disposed && seq === syncSeq) requestRender();
          }, 250);
        }

        await Promise.all(
          urls.map(async (u) => {
            if (!imageCache.has(u)) {
              const loaded = await loadDomImage(u);
              imageCache.set(u, loaded);
            }
          }),
        );
        clearTimeout(fallbackStageTimerId);
        if (disposed || seq !== syncSeq || !threeRef.current) return;

        if (g.carpetFloorFromSelectedRoll && selFloorRoll && !hadFloorImgBefore) {
          const loadedFloorImg = imageCache.get(selFloorRoll.imageUrl) ?? null;
          disposeMaterialTextures(floorMesh.material, protectedTextures);
          floorMesh.material = createFloorMaterial(g, loadedFloorImg);
        }

        const plinthH = 0.14;
        disposeObjectSubtree(rollsGroup, protectedTextures);
        rollsGroup.clear();
        const clickableMeshes: THREE.Object3D[] = [];
        const rollGroupsById = new Map<string, THREE.Group>();
        const selectionRingsById = new Map<string, THREE.Mesh>();

        g.rolls.forEach((roll, idx) => {
          const x = layout.positionsX[idx] ?? 0;
          const radius = (roll.diameterCm / 100) / 2;
          const height = roll.heightM;
          const uv = computeRollUvMetrics(roll);

          const rollGroup = new THREE.Group();
          rollGroup.position.set(x, plinthH, 0);

          const rawImg = imageCache.get(roll.imageUrl) ?? null;
          const plainRoll = isRollPlainCarpet(roll, catalogRef.current);
          const texCanvas = plainRoll
            ? buildPlainGallerySurfaceCanvas(rawImg, roll, uv.circumferenceM, height)
            : buildProcessedRollCanvas(rawImg, roll);
          const colorTex = new THREE.CanvasTexture(texCanvas);
          colorTex.colorSpace = THREE.SRGBColorSpace;
          colorTex.anisotropy = maxAniso;
          if (plainRoll) {
            colorTex.wrapS = THREE.ClampToEdgeWrapping;
            colorTex.wrapT = THREE.ClampToEdgeWrapping;
            colorTex.repeat.set(1, 1);
            colorTex.offset.set(0, 0);
          } else {
            colorTex.wrapS = THREE.RepeatWrapping;
            colorTex.wrapT = THREE.RepeatWrapping;
            // Pure cylindrical wrap without mirroring: seam sits at back via thetaStart = PI, pattern centered on +Z front
            colorTex.repeat.set(uv.horizontalRepeats, uv.verticalRepeats);
            colorTex.offset.set((1 - uv.horizontalRepeats) * 0.5, 0);
          }

          const rollBump = bumpTex.clone();
          rollBump.needsUpdate = true;
          rollBump.wrapS = THREE.RepeatWrapping;
          rollBump.wrapT = THREE.RepeatWrapping;
          if (plainRoll) {
            rollBump.repeat.set(18, Math.max(12, Math.round(height * 6)));
          } else {
            rollBump.repeat.set(Math.max(6, Math.round(uv.horizontalRepeats * 10)), Math.max(6, Math.round(uv.verticalRepeats * 10)));
          }

          const outerGeo = new THREE.CylinderGeometry(radius, radius, height, 72, 1, true, Math.PI, Math.PI * 2);
          const outerMat = new THREE.MeshStandardMaterial({
            map: colorTex,
            bumpMap: rollBump,
            bumpScale: 0.005,
            roughness: 0.85,
            metalness: 0.02,
          });
          const outerMesh = new THREE.Mesh(outerGeo, outerMat);
          outerMesh.position.y = height / 2;
          outerMesh.rotation.y = (roll.wrapStartAngleDeg * Math.PI) / 180;
          outerMesh.castShadow = !isSoftwareGl;
          outerMesh.receiveShadow = !isSoftwareGl;
          outerMesh.userData = { rollId: roll.id };
          rollGroup.add(outerMesh);
          clickableMeshes.push(outerMesh);

          const capTex = createSpiralCapTexture(sampleDominantRgb(rawImg));
          const capMat = new THREE.MeshStandardMaterial({
            map: capTex,
            roughness: 0.82,
            metalness: 0.04,
          });
          const topCap = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), capMat);
          topCap.rotation.x = -Math.PI / 2;
          topCap.position.y = height + 0.001;
          topCap.userData = { rollId: roll.id };
          rollGroup.add(topCap);

          const bottomCap = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), capMat);
          bottomCap.rotation.x = Math.PI / 2;
          bottomCap.position.y = 0.002;
          rollGroup.add(bottomCap);

          const innerCore = new THREE.Mesh(
            new THREE.CylinderGeometry(Math.max(0.035, radius * 0.14), Math.max(0.035, radius * 0.14), height + 0.004, 24, 1, true),
            new THREE.MeshStandardMaterial({ color: 0x3f2e1f, roughness: 0.9, side: THREE.DoubleSide }),
          );
          innerCore.position.y = height / 2;
          rollGroup.add(innerCore);

          const shadowPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(radius * 2.75, radius * 2.75),
            new THREE.MeshBasicMaterial({
              map: contactShadowTex,
              transparent: true,
              depthWrite: false,
              opacity: 0.78,
            }),
          );
          shadowPlane.rotation.x = -Math.PI / 2;
          shadowPlane.position.y = 0.003;
          rollGroup.add(shadowPlane);

          const ringGeo = new THREE.RingGeometry(radius + 0.022, radius + 0.052, 48);
          const ringMat = new THREE.MeshBasicMaterial({
            color: 0xf5c451,
            side: THREE.DoubleSide,
          });
          const ringMesh = new THREE.Mesh(ringGeo, ringMat);
          ringMesh.rotation.x = -Math.PI / 2;
          ringMesh.position.y = 0.008;
          ringMesh.visible = roll.id === g.selectedRollId;
          rollGroup.add(ringMesh);

          rollsGroup.add(rollGroup);
          rollGroupsById.set(roll.id, rollGroup);
          selectionRingsById.set(roll.id, ringMesh);
        });

        threeRef.current.clickableMeshes = clickableMeshes;
        threeRef.current.rollGroupsById = rollGroupsById;
        threeRef.current.selectionRingsById = selectionRingsById;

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
        isSoftwareGl,
        clickableMeshes: [],
        rollGroupsById: new Map(),
        selectionRingsById: new Map(),
        desiredCamPos: null,
        desiredTarget: null,
        transitionActive: false,
        requestRender,
        imageCache,
        syncSceneNow,
      };

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(timerId);
        clearTimeout(fallbackStageTimerId);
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
        envMap.dispose();
        renderer.dispose();
        mount.innerHTML = '';
        threeRef.current = null;
      };
    }, []);

    // Re-sync meshes/textures/stage when items, template, spacing, side racks, floor carpet, or lighting mode change
    useEffect(() => {
      if (!threeRef.current) return;
      void threeRef.current.syncSceneNow();
    }, [
      gallery.rolls,
      gallery.template,
      gallery.spacingCm,
      gallery.selectedRollId,
      gallery.showSideDecorRolls,
      gallery.neutralLighting,
      gallery.carpetFloorFromSelectedRoll,
      catalog,
    ]);

    // Update camera when view preset, selected roll, or layout count/spacing changes
    useEffect(() => {
      const ctx = threeRef.current;
      const container = containerRef.current;
      if (!ctx || !container) return;
      const aspect = (container.clientWidth || 16) / Math.max(1, container.clientHeight || 9);
      const { camPos, target } = computeDesiredCamera(gallery, viewPreset, aspect);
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
    }, [viewPreset, gallery.rolls.length, gallery.spacingCm, gallery.selectedRollId]);

    const firstRollHeight = gallery.rolls[0]?.heightM ?? 4;
    const isCompareOrCloseup = viewPreset === 'closeup' || viewPreset === 'compare';

    return (
      <div
        ref={containerRef}
        data-testid="roll-gallery-stage"
        dir="ltr"
        className={`relative w-full overflow-hidden rounded-xl border border-[var(--fp-border)] bg-[#080F1D] select-none ${
          viewPreset === 'compare'
            ? 'h-full min-h-[340px]'
            : 'aspect-[16/9] max-h-[58vh] min-h-[320px]'
        }`}
      >
        <div ref={mountRef} className="h-full w-full" />

        {!isCompareOrCloseup && gallery.showCollectionTitle && gallery.collectionName.trim() && (
          <div
            dir="rtl"
            data-testid="gallery-overlay-title"
            className="pointer-events-none absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-[var(--fp-gold)]/45 bg-[#0B0E14]/90 px-4 py-1.5 text-center text-xs sm:text-sm font-extrabold text-[#F8FAFC] shadow-lg"
          >
            {gallery.collectionName}
          </div>
        )}

        {!isCompareOrCloseup && gallery.showHeightIndicator && gallery.rolls.length > 0 && (
          <div
            dir="rtl"
            data-testid="gallery-overlay-height"
            className="pointer-events-none absolute top-[18%] bottom-[16%] left-3 z-10 flex items-center gap-1.5"
          >
            <div className="relative h-full w-[2px] bg-white/85">
              <span className="absolute -top-1 -left-[3px] h-2 w-2 border-t-2 border-l-2 border-white/85 rotate-45" />
              <span className="absolute -bottom-1 -left-[3px] h-2 w-2 border-b-2 border-r-2 border-white/85 rotate-45" />
            </div>
            <span className="rounded bg-[#0B0E14]/85 px-2 py-0.5 text-[11px] font-bold text-white font-num">
              {formatNum(firstRollHeight)} متر
            </span>
          </div>
        )}

        {!isCompareOrCloseup && gallery.showMaterialNames && gallery.rolls.length > 0 && (
          <div
            dir="rtl"
            data-testid="gallery-overlay-names"
            className="pointer-events-none absolute bottom-2.5 left-3 right-3 z-10 flex flex-wrap items-center justify-center gap-1.5"
          >
            {gallery.rolls.map((roll, idx) => (
              <span
                key={roll.id}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                  roll.id === gallery.selectedRollId
                    ? 'bg-[#F5C451] text-[#080F1D]'
                    : 'bg-[#080F1D]/85 text-slate-200 border border-white/10'
                }`}
              >
                <span className="font-num">{idx + 1}.</span> {roll.name}
              </span>
            ))}
          </div>
        )}

        {(webglError || contextLost) && (
          <div
            dir="rtl"
            className="absolute inset-0 z-20 grid place-items-center bg-[#080F1D]/92 p-6 text-center text-xs text-red-400"
          >
            {webglError || 'تم تعليق سياق العرض ثلاثي الأبعاد مؤقتاً؛ أعد تحميل الصفحة أو التبويب.'}
          </div>
        )}
      </div>
    );
  },
);
