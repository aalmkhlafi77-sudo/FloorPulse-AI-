import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GalleryTemplate, RollGalleryItem, RollGalleryState } from '../../types';
import { computeGalleryRowLayout, computeRollUvMetrics, normalizeCropRect } from '../../engines/gallery/rollGalleryMath';
import { formatNum } from '../../utils/format';

export type GalleryViewPreset = 'full' | 'closeup';

export interface RollGalleryCanvasHandle {
  exportSnapshot: (format: 'png' | 'jpeg', width?: number, height?: number) => string | null;
  resetCamera: () => void;
}

interface RollGalleryCanvas3DProps {
  gallery: RollGalleryState;
  viewPreset: GalleryViewPreset;
  onSelectRoll: (id: string) => void;
}

const TEMPLATE_THEMES: Record<
  GalleryTemplate,
  {
    bgHex: number;
    fogHex: number;
    floorHex: number;
    floorRoughness: number;
    wallHex: number;
    plinthHex: number;
    trimHex: number;
    keyIntensity: number;
    hemiIntensity: number;
    spotIntensity: number;
    spotColor: number;
  }
> = {
  dark_showroom: {
    bgHex: 0x0b0d12,
    fogHex: 0x0b0d12,
    floorHex: 0x2c241d,
    floorRoughness: 0.28,
    wallHex: 0x151821,
    plinthHex: 0x111318,
    trimHex: 0x3b2c1e,
    keyIntensity: 1.5,
    hemiIntensity: 0.6,
    spotIntensity: 3.4,
    spotColor: 0xffe4b5,
  },
  light_gallery: {
    bgHex: 0xe9edf3,
    fogHex: 0xe9edf3,
    floorHex: 0xd5dce6,
    floorRoughness: 0.38,
    wallHex: 0xf4f6fa,
    plinthHex: 0x252b36,
    trimHex: 0xb7996e,
    keyIntensity: 1.85,
    hemiIntensity: 1.05,
    spotIntensity: 1.8,
    spotColor: 0xfff5e4,
  },
  studio_neutral: {
    bgHex: 0x232730,
    fogHex: 0x232730,
    floorHex: 0x2e333f,
    floorRoughness: 0.55,
    wallHex: 0x2a2f3a,
    plinthHex: 0x161920,
    trimHex: 0x475569,
    keyIntensity: 1.7,
    hemiIntensity: 0.85,
    spotIntensity: 2.2,
    spotColor: 0xffffff,
  },
};

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function loadDomImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function createWeaveBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 4) {
      for (let x = 0; x < 128; x += 4) {
        const checker = ((x / 4 + y / 4) % 2) === 0;
        const v = checker ? 148 : 108;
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
    grad.addColorStop(0, 'rgba(0,0,0,0.75)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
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
    // Spiral rings depicting coiled carpet backing + pile layers
    for (let rad = 28; rad <= 124; rad += 7) {
      ctx.strokeStyle = rad % 14 === 0
        ? `rgba(${Math.min(255, r + 24)}, ${Math.min(255, g + 22)}, ${Math.min(255, b + 18)}, 0.55)`
        : 'rgba(18, 16, 14, 0.36)';
      ctx.lineWidth = rad % 14 === 0 ? 3 : 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Cardboard tube inner wall + dark hollow core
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
  const targetMax = 1024;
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

function disposeObjectSubtree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => {
        for (const key of Object.keys(m)) {
          const val = (m as unknown as Record<string, unknown>)[key];
          if (val && (val as THREE.Texture).isTexture) {
            (val as THREE.Texture).dispose();
          }
        }
        m.dispose();
      });
    } else if (mat) {
      for (const key of Object.keys(mat)) {
        const val = (mat as unknown as Record<string, unknown>)[key];
        if (val && (val as THREE.Texture).isTexture) {
          (val as THREE.Texture).dispose();
        }
      }
      mat.dispose();
    }
  });
}

export const RollGalleryCanvas3D = forwardRef<RollGalleryCanvasHandle, RollGalleryCanvas3DProps>(
  function RollGalleryCanvas3D({ gallery, viewPreset, onSelectRoll }, ref) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [webglError, setWebglError] = useState<string | null>(null);
    const [contextLost, setContextLost] = useState(false);

    const galleryRef = useRef(gallery);
    galleryRef.current = gallery;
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
      if (preset === 'closeup' && g.rolls.length > 0) {
        const selIdx = Math.max(
          0,
          g.rolls.findIndex((r) => r.id === g.selectedRollId),
        );
        const selRoll = g.rolls[selIdx] ?? g.rolls[0];
        const x = layout.positionsX[selIdx] ?? 0;
        const plinthH = 0.14;
        const targetY = plinthH + selRoll.heightM * 0.72;
        const dist = Math.max(1.45, (selRoll.diameterCm / 100) * 2.8 + selRoll.heightM * 0.25);
        return {
          camPos: new THREE.Vector3(x + dist * 0.28, targetY + 0.58, dist),
          target: new THREE.Vector3(x, targetY, 0),
        };
      }
      return {
        camPos: new THREE.Vector3(0, layout.cameraTargetY + 0.35, layout.cameraDistance),
        target: new THREE.Vector3(0, layout.cameraTargetY, 0),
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

          const { renderer, scene, camera, selectionRingsById } = ctx;
          const prevW = mount.clientWidth || 1280;
          const prevH = mount.clientHeight || 720;
          const prevPixelRatio = renderer.getPixelRatio();

          // Hide interactive selection rings during clean export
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

            // Composite optional showroom overlays cleanly in high resolution
            if (g.showCollectionTitle && g.collectionName.trim()) {
              c2d.save();
              const title = g.collectionName.trim();
              const boxW = Math.min(width * 0.42, 420);
              const boxH = 54;
              const bx = (width - boxW) / 2;
              const by = 22;
              c2d.fillStyle = 'rgba(15, 18, 26, 0.86)';
              c2d.strokeStyle = 'rgba(245, 196, 81, 0.45)';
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
              // Arrowheads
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
              c2d.save();
              c2d.font = '700 13px Cairo, sans-serif';
              c2d.textAlign = 'center';
              g.rolls.forEach((roll, idx) => {
                const wx = layout.positionsX[idx] ?? 0;
                plinthBottomVec.set(wx, 0.04, (roll.diameterCm / 100) * 0.65);
                plinthBottomVec.project(camera);
                const sx = ((plinthBottomVec.x + 1) / 2) * width;
                const sy = Math.min(height - 20, (-(plinthBottomVec.y - 1) / 2) * height + 18);
                if (sx > 40 && sx < width - 40) {
                  c2d.fillStyle = 'rgba(8, 15, 29, 0.78)';
                  c2d.fillRect(sx - 56, sy - 11, 112, 22);
                  c2d.fillStyle = '#F5C451';
                  c2d.fillText(roll.name.slice(0, 18), sx, sy + 4);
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

      const isSoftwareGl = detectSoftwareGl();
      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          preserveDrawingBuffer: true,
          powerPreference: 'high-performance',
        });
      } catch {
        setWebglError('متصفحك لا يدعم WebGL أو تم تعطيل الرسوميات ثلاثية الأبعاد.');
        return;
      }

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const initW = container.clientWidth || 960;
      const initH = container.clientHeight || 540;
      renderer.setSize(initW, initH, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      mount.innerHTML = '';
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const theme0 = TEMPLATE_THEMES[galleryRef.current.template];
      scene.background = new THREE.Color(theme0.bgHex);
      scene.fog = new THREE.Fog(theme0.fogHex, 14, 42);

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
      controls.minDistance = 1.1;
      controls.maxDistance = 32;
      controls.update();

      const stageGroup = new THREE.Group();
      const rollsGroup = new THREE.Group();
      const lightsGroup = new THREE.Group();
      scene.add(lightsGroup, stageGroup, rollsGroup);

      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const bumpTex = createWeaveBumpTexture(maxAniso);
      const contactShadowTex = createContactShadowTexture();

      let frameId = 0;
      let timerId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let disposed = false;
      let suppressControlsEvents = false;
      let syncSeq = 0;
      const clock = new THREE.Clock();

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          timerId = window.setTimeout(cb, 60);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            timerId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            timerId = window.setTimeout(cb, 60);
          }
        };
        timerId = window.setTimeout(poll, 5);
      };

      const requestRender = () => {
        if (disposed) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame(() => {
          if (disposed) return;
          renderDirty = false;
          const dt = Math.min(0.1, clock.getDelta());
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

      // Click-to-select roll via raycasting (ignores drag gestures > 6px)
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
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        requestRender();
      });
      ro.observe(container);

      const imageCache = new Map<string, HTMLImageElement | null>();

      const syncSceneNow = async () => {
        if (disposed || !threeRef.current) return;
        const seq = ++syncSeq;
        const g = galleryRef.current;
        const theme = TEMPLATE_THEMES[g.template];

        scene.background = new THREE.Color(theme.bgHex);
        scene.fog = new THREE.Fog(theme.fogHex, 14, 44);

        // Preload any new roll images without stalling already cached ones
        const urls = Array.from(new Set(g.rolls.map((r) => r.imageUrl)));
        await Promise.all(
          urls.map(async (u) => {
            if (!imageCache.has(u)) {
              const loaded = await loadDomImage(u);
              imageCache.set(u, loaded);
            }
          }),
        );
        if (disposed || seq !== syncSeq || !threeRef.current) return;

        // Rebuild lights
        while (lightsGroup.children.length > 0) {
          lightsGroup.remove(lightsGroup.children[0]);
        }
        const hemi = new THREE.HemisphereLight(0xdbeafe, 0x292524, theme.hemiIntensity);
        lightsGroup.add(hemi);

        const layout = computeGalleryRowLayout(
          g.rolls,
          g.spacingCm,
          34,
          (container.clientWidth || 16) / Math.max(1, container.clientHeight || 9),
        );

        const keyLight = new THREE.DirectionalLight(0xfff1dc, theme.keyIntensity);
        keyLight.position.set(2.5, layout.maxHeightM + 4.5, 6.5);
        keyLight.target.position.set(0, layout.maxHeightM * 0.45, 0);
        if (!isSoftwareGl) {
          keyLight.castShadow = true;
          keyLight.shadow.mapSize.width = 1024;
          keyLight.shadow.mapSize.height = 1024;
          const d = Math.max(6, layout.totalSpanM * 0.75);
          keyLight.shadow.camera.left = -d;
          keyLight.shadow.camera.right = d;
          keyLight.shadow.camera.top = d;
          keyLight.shadow.camera.bottom = -d;
          keyLight.shadow.bias = -0.0005;
        }
        lightsGroup.add(keyLight, keyLight.target);

        const rimLight = new THREE.DirectionalLight(0xcbe6ff, 0.55);
        rimLight.position.set(-4, layout.maxHeightM + 2, -5);
        lightsGroup.add(rimLight);

        // Ceiling spot lights spanning the showroom gallery
        const spotCount = Math.min(4, Math.max(2, Math.ceil(g.rolls.length / 3)));
        for (let s = 0; s < spotCount; s++) {
          const sx = spotCount === 1 ? 0 : (-0.42 + (0.84 * s) / (spotCount - 1)) * Math.max(3, layout.totalSpanM);
          const spot = new THREE.SpotLight(theme.spotColor, theme.spotIntensity * 8, 18, Math.PI / 5, 0.55, 1.4);
          spot.position.set(sx, layout.maxHeightM + 2.4, 2.2);
          spot.target.position.set(sx, layout.maxHeightM * 0.55, 0);
          lightsGroup.add(spot, spot.target);
        }

        // Rebuild stage (floor, back wall, shared plinth, cornice trim, ceiling beams)
        disposeObjectSubtree(stageGroup);
        stageGroup.clear();

        const plinthH = 0.14;
        const plinthW = Math.max(4.6, layout.totalSpanM + 1.1);
        const plinthD = Math.max(0.95, layout.maxDiameterM + 0.42);

        const floorMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(46, 36),
          new THREE.MeshStandardMaterial({
            color: theme.floorHex,
            roughness: theme.floorRoughness,
            metalness: 0.08,
          }),
        );
        floorMesh.rotation.x = -Math.PI / 2;
        floorMesh.position.y = 0;
        floorMesh.receiveShadow = !isSoftwareGl;
        stageGroup.add(floorMesh);

        const plinthMesh = new THREE.Mesh(
          new THREE.BoxGeometry(plinthW, plinthH, plinthD),
          new THREE.MeshStandardMaterial({
            color: theme.plinthHex,
            roughness: 0.45,
            metalness: 0.25,
          }),
        );
        plinthMesh.position.set(0, plinthH / 2, 0);
        plinthMesh.receiveShadow = !isSoftwareGl;
        stageGroup.add(plinthMesh);

        // Plinth front subtle trim strip
        const plinthLip = new THREE.Mesh(
          new THREE.BoxGeometry(plinthW + 0.02, 0.025, 0.04),
          new THREE.MeshStandardMaterial({ color: theme.trimHex, roughness: 0.4, metalness: 0.35 }),
        );
        plinthLip.position.set(0, plinthH - 0.015, plinthD / 2 + 0.005);
        stageGroup.add(plinthLip);

        // Back architectural wall behind the rolls
        const backWallW = Math.max(12, plinthW + 8);
        const backWallH = Math.max(7.2, layout.maxHeightM + 3.2);
        const backWall = new THREE.Mesh(
          new THREE.BoxGeometry(backWallW, backWallH, 0.25),
          new THREE.MeshStandardMaterial({ color: theme.wallHex, roughness: 0.85, metalness: 0.05 }),
        );
        backWall.position.set(0, backWallH / 2, -(layout.maxDiameterM * 0.5 + 0.45));
        stageGroup.add(backWall);

        // Top bronze/wood gallery cornice beam matching showroom ceiling frame
        const cornice = new THREE.Mesh(
          new THREE.BoxGeometry(plinthW + 1.2, 0.26, 0.72),
          new THREE.MeshStandardMaterial({ color: theme.trimHex, roughness: 0.5, metalness: 0.25 }),
        );
        cornice.position.set(0, plinthH + layout.maxHeightM + 0.45, -0.05);
        stageGroup.add(cornice);

        // Overhead track-light fixture bar
        const trackBar = new THREE.Mesh(
          new THREE.BoxGeometry(plinthW + 0.8, 0.06, 0.08),
          new THREE.MeshStandardMaterial({ color: 0x0f1116, roughness: 0.4, metalness: 0.7 }),
        );
        trackBar.position.set(0, layout.maxHeightM + 2.15, 2.2);
        stageGroup.add(trackBar);

        const fixtureGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.18, 12);
        const fixtureMat = new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          roughness: 0.35,
          metalness: 0.75,
          emissive: theme.spotColor,
          emissiveIntensity: 0.35,
        });
        for (let f = 0; f < 5; f++) {
          const fx = (-0.42 + (0.84 * f) / 4) * plinthW;
          const can = new THREE.Mesh(fixtureGeo, fixtureMat);
          can.position.set(fx, layout.maxHeightM + 2.02, 2.2);
          can.rotation.x = Math.PI / 5;
          stageGroup.add(can);
        }

        // Rebuild rolls
        disposeObjectSubtree(rollsGroup);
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
          const texCanvas = buildProcessedRollCanvas(rawImg, roll);
          const colorTex = new THREE.CanvasTexture(texCanvas);
          colorTex.colorSpace = THREE.SRGBColorSpace;
          colorTex.wrapS = THREE.RepeatWrapping;
          colorTex.wrapT = THREE.RepeatWrapping;
          colorTex.anisotropy = maxAniso;
          // Pure cylindrical wrap without mirroring: seam sits at back via thetaStart = PI
          colorTex.repeat.set(uv.horizontalRepeats, uv.verticalRepeats);

          const rollBump = bumpTex.clone();
          rollBump.needsUpdate = true;
          rollBump.wrapS = THREE.RepeatWrapping;
          rollBump.wrapT = THREE.RepeatWrapping;
          rollBump.repeat.set(Math.max(4, Math.round(uv.horizontalRepeats * 8)), Math.max(4, Math.round(uv.verticalRepeats * 8)));

          // CylinderGeometry with thetaStart = PI places UV seam (u=0/1) directly at z=-r (the back)
          const outerGeo = new THREE.CylinderGeometry(radius, radius, height, 64, 1, true, Math.PI, Math.PI * 2);
          const outerMat = new THREE.MeshStandardMaterial({
            map: colorTex,
            bumpMap: rollBump,
            bumpScale: 0.008,
            roughness: 0.88,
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

          // Top spiral cap + inner hollow core tube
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

          // Soft grounding contact shadow under roll
          const shadowPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(radius * 2.7, radius * 2.7),
            new THREE.MeshBasicMaterial({
              map: contactShadowTex,
              transparent: true,
              depthWrite: false,
              opacity: 0.72,
            }),
          );
          shadowPlane.rotation.x = -Math.PI / 2;
          shadowPlane.position.y = 0.003;
          rollGroup.add(shadowPlane);

          // Active selection floor ring
          const ringGeo = new THREE.RingGeometry(radius + 0.025, radius + 0.055, 48);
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
        ro.disconnect();
        controls.removeEventListener('start', onControlsStart);
        controls.removeEventListener('change', onControlsChange);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
        controls.dispose();
        disposeObjectSubtree(stageGroup);
        disposeObjectSubtree(rollsGroup);
        bumpTex.dispose();
        contactShadowTex.dispose();
        envMap.dispose();
        renderer.dispose();
        threeRef.current = null;
      };
    }, []);

    // Re-sync meshes/textures when gallery items or template or spacing change
    useEffect(() => {
      if (!threeRef.current) return;
      void threeRef.current.syncSceneNow();
    }, [gallery.rolls, gallery.template, gallery.spacingCm, gallery.selectedRollId]);

    // Update camera smoothly when view preset or selected roll (in closeup) or roll count changes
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

    return (
      <div
        ref={containerRef}
        data-testid="roll-gallery-stage"
        dir="ltr"
        className="relative w-full aspect-[16/9] max-h-[58vh] min-h-[320px] overflow-hidden rounded-xl border border-[var(--fp-border)] bg-[#080F1D] select-none"
      >
        {/* Dedicated WebGL canvas mount container (zero backdrop-blur overlays above it) */}
        <div ref={mountRef} className="h-full w-full" />

        {/* Clean Showroom Collection Sign Overlay */}
        {gallery.showCollectionTitle && gallery.collectionName.trim() && (
          <div
            dir="rtl"
            data-testid="gallery-overlay-title"
            className="pointer-events-none absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-[var(--fp-gold)]/45 bg-[#0B0E14]/90 px-4 py-1.5 text-center text-xs sm:text-sm font-extrabold text-[#F8FAFC] shadow-lg"
          >
            {gallery.collectionName}
          </div>
        )}

        {/* Clean 4m Height Dimension Callout */}
        {gallery.showHeightIndicator && gallery.rolls.length > 0 && (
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

        {/* Material Names Strip Overlay */}
        {gallery.showMaterialNames && gallery.rolls.length > 0 && (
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
