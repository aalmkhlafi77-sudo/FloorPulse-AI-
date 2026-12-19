import { ChangeEvent, PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SlidersHorizontal,
  Move,
  Pentagon,
  Grid,
  Armchair,
  Undo2,
  Redo2,
  Maximize2,
  Minimize2,
  Download,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import {
  CatalogItem,
  CompareMode,
  FurnitureAsset,
  MaterialLayerConfig,
  RoomScene,
  StudioProp,
  StudioTool,
} from '../types';
import { SCENE_CANVAS_HEIGHT, SCENE_CANVAS_WIDTH, SEED_FURNITURE } from '../data/seed';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import { renderStudioCanvas, RenderResources, resolveLayerRepeatMeters } from '../engines/visualization/floorRenderer';
import {
  applyValidatedPerspectiveHandleDrag,
  findClosestPolygonEdge,
  getPropHandlePositions,
  hitTestPerspectiveHandle,
  insertPointOnClosestEdge,
  isPointInRotatedProp,
  isSimplePolygon,
  isValidQuad,
  normalizeAngleDeg,
  PerspectiveQuad,
  screenToScene,
  ViewportTransform,
} from '../engines/visualization/homography';
import { roomNetArea } from '../engines/cutting/cuttingEngine';
import { validateAndReadImageFile } from '../services/images/imageValidation';
import { isAllowedImageSource } from '../services/images/imagePolicy';
import { formatArea, triggerDownload, uid } from '../utils/format';
import { StudioControls } from '../components/studio/StudioControls';
import { FlatRepeatPreviewModal } from '../components/studio/FlatRepeatPreviewModal';

interface StudioPageProps {
  store: FloorPulseStore;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!isAllowedImageSource(src, { allowEmpty: false })) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function StudioPage({ store }: StudioPageProps) {
  const {
    studio,
    updateStudio,
    commitHistorySnapshot,
    canUndo,
    canRedo,
    undoStudio,
    redoStudio,
    allScenes,
    customScenes,
    persistCustomScenes,
    catalog,
    prefs,
    setPrefs,
    pushToast,
    sendStudioRoomToCalculator,
  } = store;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const resourcesRef = useRef<RenderResources>({
    sceneImage: null,
    maskImage: null,
    textureA: null,
    textureB: null,
    propImages: new Map(),
  });
  const rafRef = useRef<number | null>(null);
  const studioRef = useRef(studio);
  studioRef.current = studio;

  const [activeTool, setActiveTool] = useState<StudioTool>('split');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [swatchQuery, setSwatchQuery] = useState('');
  const [hoveredHandle, setHoveredHandle] = useState<{ type: 'poly' | 'quad'; index: number } | null>(null);
  const [resourceVersion, setResourceVersion] = useState(0);
  const [tracingPoly, setTracingPoly] = useState<{ x: number; y: number }[] | null>(null);
  const [repeatPreviewOpen, setRepeatPreviewOpen] = useState(false);
  const [isSceneLoading, setIsSceneLoading] = useState(false);
  const [sceneLoadError, setSceneLoadError] = useState<string | null>(null);
  const sceneSwitchSeqRef = useRef(0);
  const loadedSceneUrlRef = useRef<string | null>(null);

  const dragStateRef = useRef<
    | null
    | { kind: 'split' }
    | { kind: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
    | { kind: 'poly'; index: number }
    | { kind: 'quad'; index: number; startX: number; startY: number; startQuad: PerspectiveQuad }
    | { kind: 'prop'; id: string; dx: number; dy: number }
    | { kind: 'propRotate'; id: string; cx: number; cy: number; startAngle: number; origRotation: number }
    | { kind: 'propScale'; id: string; cx: number; cy: number; startDist: number; origScale: number }
  >(null);

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const geomChangedDuringDragRef = useRef(false);
  const geometryWarnedRef = useRef(false);

  const activeScene = useMemo(
    () => allScenes.find((s) => s.id === studio.sceneId) ?? allScenes[0],
    [allScenes, studio.sceneId],
  );
  const activeLayer: MaterialLayerConfig = studio.activeSide === 'A' ? studio.layerA : studio.layerB;

  const scheduleDraw = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const canvas = canvasRef.current;
      if (!canvas) return;
      renderStudioCanvas(canvas, studioRef.current, resourcesRef.current, {
        activeTool,
        zoom,
        panX: pan.x,
        panY: pan.y,
        hoveredHandle,
        tracingPoly,
      });
    });
  }, [activeTool, zoom, pan, hoveredHandle, tracingPoly]);

  // Load room scene image atomically & guard against out-of-order scene switches
  useEffect(() => {
    const url = activeScene?.imageUrl;
    if (!url) return;
    if (loadedSceneUrlRef.current === url && resourcesRef.current.sceneImage) {
      setIsSceneLoading(false);
      return;
    }
    const seq = ++sceneSwitchSeqRef.current;
    setIsSceneLoading(true);
    setSceneLoadError(null);
    loadImage(url).then((img) => {
      if (seq !== sceneSwitchSeqRef.current) return;
      if (img) {
        loadedSceneUrlRef.current = url;
        resourcesRef.current.sceneImage = img;
        setResourceVersion((v) => v + 1);
      } else {
        setSceneLoadError('تعذر تحميل صورة المشهد الحالي.');
      }
      setIsSceneLoading(false);
    });
  }, [activeScene?.imageUrl]);

  // Load mask image
  useEffect(() => {
    let active = true;
    if (!studio.maskUrl) {
      resourcesRef.current.maskImage = null;
      setResourceVersion((v) => v + 1);
      return;
    }
    loadImage(studio.maskUrl).then((img) => {
      if (!active) return;
      resourcesRef.current.maskImage = img;
      setResourceVersion((v) => v + 1);
    });
    return () => {
      active = false;
    };
  }, [studio.maskUrl]);

  // Load texture A & B
  useEffect(() => {
    let active = true;
    if (!studio.layerA.textureUrl) {
      resourcesRef.current.textureA = null;
      setResourceVersion((v) => v + 1);
      return;
    }
    loadImage(studio.layerA.textureUrl).then((img) => {
      if (!active) return;
      resourcesRef.current.textureA = img;
      setResourceVersion((v) => v + 1);
    });
    return () => {
      active = false;
    };
  }, [studio.layerA.textureUrl]);

  useEffect(() => {
    let active = true;
    if (!studio.layerB.textureUrl) {
      resourcesRef.current.textureB = null;
      setResourceVersion((v) => v + 1);
      return;
    }
    loadImage(studio.layerB.textureUrl).then((img) => {
      if (!active) return;
      resourcesRef.current.textureB = img;
      setResourceVersion((v) => v + 1);
    });
    return () => {
      active = false;
    };
  }, [studio.layerB.textureUrl]);

  // Load prop images incrementally
  useEffect(() => {
    let active = true;
    const map = resourcesRef.current.propImages;
    const currentIds = new Set(studio.props.map((p) => p.id));
    for (const key of map.keys()) {
      if (!currentIds.has(key)) map.delete(key);
    }
    studio.props.forEach((prop) => {
      if (!map.has(prop.id)) {
        loadImage(prop.imageUrl).then((img) => {
          if (!active || !img) return;
          map.set(prop.id, img);
          setResourceVersion((v) => v + 1);
        });
      }
    });
    return () => {
      active = false;
    };
  }, [studio.props]);

  // Redraw on any state/resource/viewport change
  useEffect(() => {
    scheduleDraw();
  }, [studio, activeTool, zoom, pan, hoveredHandle, tracingPoly, resourceVersion, isFullscreen, prefs.studioPanelVisible, prefs.studioSplitPct, scheduleDraw]);

  // ResizeObserver keeps Canvas crisp across viewport/sidebar changes
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => scheduleDraw());
    ro.observe(el);
    return () => ro.disconnect();
  }, [scheduleDraw]);

  // Keyboard shortcuts: Escape exits fullscreen, Ctrl+Z / Ctrl+Shift+Z undo/redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
        e.preventDefault();
        if (e.shiftKey) redoStudio();
        else undoStudio();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, undoStudio, redoStudio]);

  const getViewportTransform = useCallback((): ViewportTransform | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    return {
      canvasCssW: canvas.clientWidth || SCENE_CANVAS_WIDTH,
      canvasCssH: canvas.clientHeight || SCENE_CANVAS_HEIGHT,
      sceneW: SCENE_CANVAS_WIDTH,
      sceneH: SCENE_CANVAS_HEIGHT,
      zoom,
      panX: pan.x,
      panY: pan.y,
    };
  }, [zoom, pan]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    activePointersRef.current.set(e.pointerId, { x: sx, y: sy });

    // 2-finger pinch zoom on touch devices
    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist, zoom };
      dragStateRef.current = null;
      return;
    }

    const vt = getViewportTransform();
    if (!vt) return;
    const scenePt = screenToScene(sx, sy, vt);

    if (activeTool === 'split' && (studio.compareMode === 'before_after' || studio.compareMode === 'two_models')) {
      dragStateRef.current = { kind: 'split' };
      const ratio = Math.max(0.02, Math.min(0.98, sx / rect.width));
      updateStudio((prev) => ({ ...prev, splitRatio: ratio }));
      return;
    }

    if (activeTool === 'pan') {
      dragStateRef.current = { kind: 'pan', startX: sx, startY: sy, origPanX: pan.x, origPanY: pan.y };
      return;
    }

    if (activeTool === 'poly') {
      const hitRadius = 22 / Math.max(0.5, zoom);
      const clampedPt = {
        x: Math.round(Math.max(0, Math.min(SCENE_CANVAS_WIDTH, scenePt.x))),
        y: Math.round(Math.max(0, Math.min(SCENE_CANVAS_HEIGHT, scenePt.y))),
      };
      if (tracingPoly !== null) {
        // Clicking near point #1 closes & applies the traced polygon when >= 3 points exist
        if (tracingPoly.length >= 3 && Math.hypot(tracingPoly[0].x - clampedPt.x, tracingPoly[0].y - clampedPt.y) <= hitRadius) {
          const finalPoly = [...tracingPoly];
          if (!isSimplePolygon(finalPoly, 200, 4)) {
            pushToast('warning', 'شكل المضلع المرسوم غير صالح (تقاطع أضلاع أو مساحة صغيرة جداً). عدّل النقاط ثم حاول مجدداً.');
            return;
          }
          setTracingPoly(null);
          updateStudio((prev) => ({ ...prev, floorPoly: finalPoly }), true);
          pushToast('success', 'تم تحديد كامل حدود الأرضية وتغطيتها بالفرش.');
          return;
        }
        setTracingPoly([...tracingPoly, clampedPt]);
        return;
      }
      const hit = studio.floorPoly.findIndex((p) => Math.hypot(p.x - scenePt.x, p.y - scenePt.y) <= hitRadius);
      if (hit !== -1) {
        geomChangedDuringDragRef.current = false;
        geometryWarnedRef.current = false;
        dragStateRef.current = { kind: 'poly', index: hit };
        return;
      }
      // Clicking close to any edge inserts a new corner vertex directly on that edge and starts dragging it
      const edgeHit = findClosestPolygonEdge(studio.floorPoly, clampedPt);
      if (edgeHit.distance <= hitRadius * 1.15) {
        const nextPoly = insertPointOnClosestEdge(studio.floorPoly, edgeHit.point);
        if (!isSimplePolygon(nextPoly, 200, 2)) {
          pushToast('warning', 'النقطة قريبة جداً من زاوية أخرى؛ اختر موضعاً أبعد على الضلع.');
          return;
        }
        const insertedIdx = edgeHit.edgeIndex + 1;
        geomChangedDuringDragRef.current = true;
        geometryWarnedRef.current = false;
        updateStudio((prev) => ({ ...prev, floorPoly: nextPoly }), false);
        dragStateRef.current = { kind: 'poly', index: insertedIdx };
      }
      return;
    }

    if (activeTool === 'perspective') {
      const hitRadius = 26 / Math.max(0.5, zoom);
      const hit = hitTestPerspectiveHandle(studio.perspectiveQuad, scenePt, hitRadius, {
        sceneW: SCENE_CANVAS_WIDTH,
        sceneH: SCENE_CANVAS_HEIGHT,
        margin: 16,
      });
      if (hit !== -1) {
        const startQuad: PerspectiveQuad = [
          { ...studio.perspectiveQuad[0] },
          { ...studio.perspectiveQuad[1] },
          { ...studio.perspectiveQuad[2] },
          { ...studio.perspectiveQuad[3] },
        ];
        geomChangedDuringDragRef.current = false;
        geometryWarnedRef.current = false;
        dragStateRef.current = { kind: 'quad', index: hit, startX: scenePt.x, startY: scenePt.y, startQuad };
      }
      return;
    }

    if (activeTool === 'prop') {
      const hitRadius = 22 / Math.max(0.5, zoom);
      // 1) Check rotate & scale handles of the currently selected unlocked prop first
      if (studio.selectedPropId) {
        const sel = studio.props.find((p) => p.id === studio.selectedPropId);
        if (sel && !sel.locked) {
          const handles = getPropHandlePositions(sel, zoom);
          if (Math.hypot(scenePt.x - handles.rotate.x, scenePt.y - handles.rotate.y) <= hitRadius) {
            const startAngle = (Math.atan2(scenePt.y - handles.center.y, scenePt.x - handles.center.x) * 180) / Math.PI;
            dragStateRef.current = {
              kind: 'propRotate',
              id: sel.id,
              cx: handles.center.x,
              cy: handles.center.y,
              startAngle,
              origRotation: sel.rotation,
            };
            return;
          }
          if (Math.hypot(scenePt.x - handles.scale.x, scenePt.y - handles.scale.y) <= hitRadius) {
            const startDist = Math.max(20, Math.hypot(scenePt.x - handles.center.x, scenePt.y - handles.center.y));
            dragStateRef.current = {
              kind: 'propScale',
              id: sel.id,
              cx: handles.center.x,
              cy: handles.center.y,
              startDist,
              origScale: sel.scale,
            };
            return;
          }
        }
      }

      // 2) Exact OBB hit-testing so rotated props select accurately
      const sorted = [...studio.props].sort((a, b) => b.zIndex - a.zIndex);
      const found = sorted.find((p) => isPointInRotatedProp(p, scenePt, 6));
      if (found) {
        updateStudio((prev) => ({ ...prev, selectedPropId: found.id }));
        if (!found.locked) {
          dragStateRef.current = { kind: 'prop', id: found.id, dx: scenePt.x - found.x, dy: scenePt.y - found.y };
        }
      } else {
        updateStudio((prev) => ({ ...prev, selectedPropId: null }));
      }
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: sx, y: sy });
    }

    // Pinch zoom
    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const nextZoom = Math.max(1, Math.min(2.5, (dist / pinchStartRef.current.dist) * pinchStartRef.current.zoom));
      setZoom(nextZoom);
      return;
    }

    const vt = getViewportTransform();
    if (!vt) return;
    const scenePt = screenToScene(sx, sy, vt);

    if (!dragStateRef.current) {
      // Hover detection for polygon/quad handles
      if (activeTool === 'poly') {
        const hit = studio.floorPoly.findIndex((p) => Math.hypot(p.x - scenePt.x, p.y - scenePt.y) <= 22 / Math.max(0.5, zoom));
        setHoveredHandle(hit !== -1 ? { type: 'poly', index: hit } : null);
      } else if (activeTool === 'perspective') {
        const hit = hitTestPerspectiveHandle(studio.perspectiveQuad, scenePt, 26 / Math.max(0.5, zoom), {
          sceneW: SCENE_CANVAS_WIDTH,
          sceneH: SCENE_CANVAS_HEIGHT,
          margin: 16,
        });
        setHoveredHandle(hit !== -1 ? { type: 'quad', index: hit } : null);
      } else if (hoveredHandle) {
        setHoveredHandle(null);
      }
      return;
    }

    const drag = dragStateRef.current;
    if (drag.kind === 'split') {
      const ratio = Math.max(0.02, Math.min(0.98, sx / rect.width));
      updateStudio((prev) => ({ ...prev, splitRatio: ratio }));
    } else if (drag.kind === 'pan') {
      setPan({ x: drag.origPanX + (sx - drag.startX), y: drag.origPanY + (sy - drag.startY) });
    } else if (drag.kind === 'poly') {
      const clampedX = Math.round(Math.max(0, Math.min(SCENE_CANVAS_WIDTH, scenePt.x)));
      const clampedY = Math.round(Math.max(0, Math.min(SCENE_CANVAS_HEIGHT, scenePt.y)));
      const candidatePoly = studioRef.current.floorPoly.map((pt, idx) =>
        idx === drag.index ? { x: clampedX, y: clampedY } : pt,
      );
      if (!isSimplePolygon(candidatePoly, 200, 4)) {
        if (!geometryWarnedRef.current) {
          geometryWarnedRef.current = true;
          pushToast('warning', 'موضع النقطة يسبب تقاطعاً ذاتياً أو مساحة غير صالحة؛ تم الحفاظ على آخر شكل سليم.');
        }
        return;
      }
      geomChangedDuringDragRef.current = true;
      updateStudio((prev) => ({ ...prev, floorPoly: candidatePoly }));
    } else if (drag.kind === 'quad') {
      const dx = scenePt.x - drag.startX;
      const dy = scenePt.y - drag.startY;
      const res = applyValidatedPerspectiveHandleDrag(drag.startQuad, drag.index, dx, dy, {
        minX: -220,
        maxX: SCENE_CANVAS_WIDTH + 220,
        minY: 80,
        maxY: SCENE_CANVAS_HEIGHT + 120,
      });
      if (!res.valid) {
        if (!geometryWarnedRef.current) {
          geometryWarnedRef.current = true;
          pushToast('warning', 'شبكة المنظور يجب أن تبقى رباعية محدبة وغير متقاطعة؛ تم الحفاظ على آخر منظور سليم.');
        }
        return;
      }
      geomChangedDuringDragRef.current = true;
      updateStudio((prev) => ({ ...prev, perspectiveQuad: res.quad }));
    } else if (drag.kind === 'prop') {
      updateStudio((prev) => ({
        ...prev,
        props: prev.props.map((p) =>
          p.id === drag.id ? { ...p, x: Math.round(scenePt.x - drag.dx), y: Math.round(scenePt.y - drag.dy) } : p,
        ),
      }));
    } else if (drag.kind === 'propRotate') {
      const currAngle = (Math.atan2(scenePt.y - drag.cy, scenePt.x - drag.cx) * 180) / Math.PI;
      let nextRot = normalizeAngleDeg(drag.origRotation + (currAngle - drag.startAngle));
      if (e.shiftKey) {
        nextRot = normalizeAngleDeg(Math.round(nextRot / 15) * 15);
      }
      updateStudio((prev) => ({
        ...prev,
        props: prev.props.map((p) => (p.id === drag.id ? { ...p, rotation: nextRot } : p)),
      }));
    } else if (drag.kind === 'propScale') {
      const currDist = Math.max(12, Math.hypot(scenePt.x - drag.cx, scenePt.y - drag.cy));
      const nextScale = Math.max(0.25, Math.min(3.5, Number(((currDist / drag.startDist) * drag.origScale).toFixed(2))));
      updateStudio((prev) => ({
        ...prev,
        props: prev.props.map((p) => (p.id === drag.id ? { ...p, scale: nextScale } : p)),
      }));
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) pinchStartRef.current = null;

    if (dragStateRef.current) {
      const kind = dragStateRef.current.kind;
      dragStateRef.current = null;
      if (kind === 'poly' || kind === 'quad') {
        if (geomChangedDuringDragRef.current) {
          commitHistorySnapshot(studioRef.current);
        }
        geomChangedDuringDragRef.current = false;
        geometryWarnedRef.current = false;
      } else if (kind === 'prop' || kind === 'propRotate' || kind === 'propScale') {
        commitHistorySnapshot(studioRef.current);
      }
    }
  };

  const handleSelectScene = async (scene: RoomScene) => {
    const seq = ++sceneSwitchSeqRef.current;
    setSceneLoadError(null);
    setIsSceneLoading(true);
    const img = await loadImage(scene.imageUrl);
    if (seq !== sceneSwitchSeqRef.current) return;
    if (!img) {
      setIsSceneLoading(false);
      const errMsg = `تعذر تحميل صورة المشهد «${scene.name}»؛ تم الإبقاء على المشهد السابق.`;
      setSceneLoadError(errMsg);
      pushToast('error', errMsg);
      return;
    }

    loadedSceneUrlRef.current = scene.imageUrl;
    resourcesRef.current.sceneImage = img;
    setResourceVersion((v) => v + 1);
    setIsSceneLoading(false);

    updateStudio(
      (prev) => ({
        ...prev,
        sceneId: scene.id,
        customSceneName: scene.isCustom ? scene.name : undefined,
        roomShape: 'rect',
        roomLengthM: scene.defaultLengthM,
        roomWidthM: scene.defaultWidthM,
        cutLengthM: 0,
        cutWidthM: 0,
        floorPoly: scene.floorPoly.map((p) => ({ ...p })),
        perspectiveQuad: [
          { ...scene.perspectiveQuad[0] },
          { ...scene.perspectiveQuad[1] },
          { ...scene.perspectiveQuad[2] },
          { ...scene.perspectiveQuad[3] },
        ],
        maskUrl: scene.maskUrl ?? null,
      }),
      true,
    );
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleUploadRoomImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await validateAndReadImageFile(file);
    if (!res.ok || !res.dataUrl) {
      pushToast('error', res.error ?? 'تعذر رفع صورة الغرفة.');
      return;
    }
    const newScene: RoomScene = {
      id: uid('custom-scene'),
      name: file.name.replace(/\.[^.]+$/, '').slice(0, 32) || 'غرفة العميل',
      category: 'مشاهد مخصصة',
      imageUrl: res.dataUrl,
      thumbUrl: res.dataUrl,
      isCustom: true,
      defaultLengthM: studio.roomLengthM,
      defaultWidthM: studio.roomWidthM,
      floorPoly: [
        { x: 220, y: 420 },
        { x: 1060, y: 420 },
        { x: 1240, y: 710 },
        { x: 40, y: 710 },
      ],
      perspectiveQuad: [
        { x: 220, y: 420 },
        { x: 1060, y: 420 },
        { x: 1240, y: 710 },
        { x: 40, y: 710 },
      ],
      createdAt: new Date().toISOString(),
    };
    const saved = await persistCustomScenes([newScene, ...customScenes]);
    if (saved) {
      handleSelectScene(newScene);
      setActiveTool('poly');
      pushToast('success', 'تم استيراد الغرفة وحفظها في IndexedDB. يمكنك الآن ضبط حدود الأرضية.');
    }
  };

  const handleUploadMaskImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await validateAndReadImageFile(file, { requireAlphaCapable: true });
    if (!res.ok || !res.dataUrl) {
      pushToast('error', res.error ?? 'فشل رفع قناع الحجب.');
      return;
    }
    updateStudio((prev) => ({ ...prev, maskUrl: res.dataUrl ?? null }), true);
    pushToast('success', 'تم تطبيق قناع الحجب فوق السجاد.');
  };

  const handleApplyCatalog = async (item: CatalogItem) => {
    const texUrl = item.textureUrl || item.imageUrl;
    const baseLenCm = item.patternRepeatM > 0 ? Math.round(item.patternRepeatM * 100) : 120;
    const img = await loadImage(texUrl);
    const naturalAspect =
      img && img.naturalWidth > 0 && img.naturalHeight > 0
        ? img.naturalWidth / img.naturalHeight
        : 1;
    const repeatWidthCm = Math.max(10, Math.min(800, Math.round(baseLenCm * naturalAspect)));

    updateStudio((prev) => {
      const targetKey = prev.compareMode === 'two_models' || prev.compareMode === 'side_by_side'
        ? (prev.activeSide === 'B' ? 'layerB' : 'layerA')
        : 'layerA';
      return {
        ...prev,
        [targetKey]: {
          ...prev[targetKey],
          catalogItemId: item.id,
          textureUrl: texUrl,
          name: item.name,
          tileSizeM: Number((baseLenCm / 100).toFixed(4)),
          tileWidthM: Number((repeatWidthCm / 100).toFixed(4)),
          repeatLengthCm: baseLenCm,
          repeatWidthCm,
          repeatAspectLocked: true,
          layingMode: prev[targetKey].layingMode === 'blank' ? 'wall_to_wall' : prev[targetKey].layingMode,
        },
      };
    }, true);
  };

  const handleUploadCustomTexture = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await validateAndReadImageFile(file);
    if (!res.ok || !res.dataUrl) {
      pushToast('error', res.error ?? 'تعذر قراءة ملف الخامة؛ تأكد من سلامة الصورة وصيغتها.');
      return;
    }
    const baseLenCm = 120;
    const naturalAspect =
      res.width && res.height && res.height > 0 ? res.width / res.height : 1;
    const repeatWidthCm = Math.max(10, Math.min(800, Math.round(baseLenCm * naturalAspect)));
    const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 32) || 'خامة مخصصة';

    updateStudio((prev) => {
      const targetKey = prev.compareMode === 'two_models' || prev.compareMode === 'side_by_side'
        ? (prev.activeSide === 'B' ? 'layerB' : 'layerA')
        : 'layerA';
      return {
        ...prev,
        [targetKey]: {
          ...prev[targetKey],
          catalogItemId: null,
          textureUrl: res.dataUrl!,
          name: cleanName,
          tileSizeM: Number((baseLenCm / 100).toFixed(4)),
          tileWidthM: Number((repeatWidthCm / 100).toFixed(4)),
          repeatLengthCm: baseLenCm,
          repeatWidthCm,
          repeatAspectLocked: true,
          layingMode: prev[targetKey].layingMode === 'blank' ? 'wall_to_wall' : prev[targetKey].layingMode,
        },
      };
    }, true);
    pushToast('success', `تم تحميل الخامة "${cleanName}" بنسبة أبعادها الطبيعية (${repeatWidthCm}×${baseLenCm} cm).`);
  };

  const handleUpdateLayer = (patch: Partial<MaterialLayerConfig>, recordHistory = false) => {
    updateStudio((prev) => {
      const targetKey = prev.compareMode === 'two_models' || prev.compareMode === 'side_by_side'
        ? (prev.activeSide === 'B' ? 'layerB' : 'layerA')
        : 'layerA';
      return {
        ...prev,
        [targetKey]: { ...prev[targetKey], ...patch },
      };
    }, recordHistory);
  };

  const handleAddFurniture = async (asset: FurnitureAsset) => {
    const img = await loadImage(asset.imageUrl);
    if (!img) {
      pushToast('error', `تعذر تحميل عنصر الأثاث: ${asset.name}`);
      return;
    }
    const w = asset.defaultWidth;
    const h = Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w) || w;
    const newProp: StudioProp = {
      id: uid('prop'),
      assetId: asset.id,
      name: asset.name,
      imageUrl: asset.imageUrl,
      x: Math.round((SCENE_CANVAS_WIDTH - w) / 2),
      y: Math.round(SCENE_CANVAS_HEIGHT * 0.52 - h / 2),
      width: w,
      height: h,
      scale: 1,
      rotation: 0,
      flipX: false,
      zIndex: Math.max(0, ...studio.props.map((p) => p.zIndex)) + 1,
      opacity: 1,
      shadow: 0.45,
      locked: false,
    };
    resourcesRef.current.propImages.set(newProp.id, img);
    updateStudio((prev) => ({
      ...prev,
      props: [...prev.props, newProp],
      selectedPropId: newProp.id,
    }), true);
    setActiveTool('prop');
  };

  const handleUploadFurniturePng = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await validateAndReadImageFile(file, { requireAlphaCapable: true });
    if (!res.ok || !res.dataUrl) {
      pushToast('error', res.error ?? 'تعذر رفع قطعة الأثاث.');
      return;
    }
    const w = 240;
    const h = Math.round(((res.height ?? 1) / Math.max(1, res.width ?? 1)) * w);
    const prop: StudioProp = {
      id: uid('prop'),
      assetId: 'custom',
      name: file.name.replace(/\.[^.]+$/, '').slice(0, 26) || 'أثاث مخصص',
      imageUrl: res.dataUrl,
      x: Math.round((SCENE_CANVAS_WIDTH - w) / 2),
      y: 360,
      width: w,
      height: h,
      scale: 1,
      rotation: 0,
      flipX: false,
      zIndex: Math.max(0, ...studio.props.map((p) => p.zIndex)) + 1,
      opacity: 1,
      shadow: 0.45,
      locked: false,
    };
    updateStudio((prev) => ({
      ...prev,
      props: [...prev.props, prop],
      selectedPropId: prop.id,
    }), true);
    setActiveTool('prop');
    pushToast('success', 'تمت إضافة قطعة الأثاث المخصصة وحفظها مع المشهد.');
  };

  const handleTransformProp = (
    action: 'flip' | 'front' | 'back' | 'duplicate' | 'lock' | 'delete' | 'scaleUp' | 'scaleDown' | 'rotLeft' | 'rotRight' | 'resetRot',
  ) => {
    if (!studio.selectedPropId) return;
    updateStudio((prev) => {
      const target = prev.props.find((p) => p.id === prev.selectedPropId);
      if (!target) return prev;
      if (action === 'lock') {
        return { ...prev, props: prev.props.map((p) => (p.id === target.id ? { ...p, locked: !p.locked } : p)) };
      }
      if (action === 'delete') {
        return { ...prev, props: prev.props.filter((p) => p.id !== target.id), selectedPropId: null };
      }
      if (action === 'duplicate') {
        const clone: StudioProp = {
          ...target,
          id: uid('prop'),
          x: target.x + 28,
          y: target.y + 18,
          zIndex: Math.max(0, ...prev.props.map((p) => p.zIndex)) + 1,
          locked: false,
        };
        return { ...prev, props: [...prev.props, clone], selectedPropId: clone.id };
      }
      if (target.locked) return prev;
      const maxZ = Math.max(0, ...prev.props.map((p) => p.zIndex));
      const minZ = Math.min(0, ...prev.props.map((p) => p.zIndex));
      return {
        ...prev,
        props: prev.props.map((p) => {
          if (p.id !== target.id) return p;
          if (action === 'flip') return { ...p, flipX: !p.flipX };
          if (action === 'front') return { ...p, zIndex: maxZ + 1 };
          if (action === 'back') return { ...p, zIndex: minZ - 1 };
          if (action === 'scaleUp') return { ...p, scale: Math.min(3, Number((p.scale + 0.12).toFixed(2))) };
          if (action === 'scaleDown') return { ...p, scale: Math.max(0.25, Number((p.scale - 0.12).toFixed(2))) };
          if (action === 'rotRight') return { ...p, rotation: normalizeAngleDeg(p.rotation + 15) };
          if (action === 'rotLeft') return { ...p, rotation: normalizeAngleDeg(p.rotation - 15) };
          if (action === 'resetRot') return { ...p, rotation: 0 };
          return p;
        }),
      };
    }, true);
  };

  const handleExportCleanImage = (format: 'png' | 'jpeg') => {
    const offscreen = document.createElement('canvas');
    offscreen.width = SCENE_CANVAS_WIDTH;
    offscreen.height = SCENE_CANVAS_HEIGHT;
    renderStudioCanvas(offscreen, studio, resourcesRef.current, {
      cleanExport: true,
      activeTool: 'split',
      zoom: 1,
      panX: 0,
      panY: 0,
    });
    const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const dataUrl = offscreen.toDataURL(mime, format === 'jpeg' ? 0.92 : undefined);
    triggerDownload(dataUrl, `FloorPulse-${activeScene?.id ?? 'preview'}-${Date.now()}.${format}`);
    pushToast('success', `تم تصدير صورة نظيفة بصيغة ${format.toUpperCase()} بدون أدوات تحديد.`);
  };

  const handleSendToCalculator = async (roomName: string) => {
    const offscreen = document.createElement('canvas');
    offscreen.width = 640;
    offscreen.height = 360;
    renderStudioCanvas(offscreen, studio, resourcesRef.current, {
      cleanExport: true,
      activeTool: 'split',
      zoom: 1,
      panX: 0,
      panY: 0,
    });
    let thumb: string | null = null;
    try {
      thumb = offscreen.toDataURL('image/jpeg', 0.72);
    } catch {
      thumb = null;
    }
    await sendStudioRoomToCalculator(roomName, thumb);
  };

  const filteredSwatches = useMemo(() => {
    const q = swatchQuery.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (i) => i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q),
    );
  }, [catalog, swatchQuery]);

  const currentNetArea = roomNetArea({
    shape: studio.roomShape,
    lengthM: studio.roomLengthM,
    widthM: studio.roomWidthM,
    cutLengthM: studio.cutLengthM,
    cutWidthM: studio.cutWidthM,
  });

  const tools: { id: StudioTool; label: string; icon: typeof SlidersHorizontal }[] = [
    { id: 'split', label: 'المقارنة', icon: SlidersHorizontal },
    { id: 'pan', label: 'تحريك', icon: Move },
    { id: 'poly', label: 'حدود الأرضية', icon: Pentagon },
    { id: 'perspective', label: 'المنظور', icon: Grid },
    { id: 'prop', label: 'الأثاث', icon: Armchair },
  ];

  // Dynamic desktop split columns (default 70% / 30%, resizable & collapsible)
  const gridTemplateDesktop = prefs.studioPanelVisible
    ? { ['--studio-cols' as string]: `${prefs.studioSplitPct}fr ${100 - prefs.studioSplitPct}fr` }
    : undefined;

  const isSplitVisible =
    studio.compareMode === 'before_after' || studio.compareMode === 'two_models';

  const cursorClass =
    activeTool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'split' && isSplitVisible
        ? 'cursor-ew-resize'
        : activeTool === 'poly' || activeTool === 'perspective'
          ? 'cursor-crosshair'
          : 'cursor-default';

  // Ensure polygon stays valid before removing vertex
  const handleRemovePolyPoint = () => {
    if (studio.floorPoly.length <= 3) {
      pushToast('warning', 'يجب الإبقاء على 3 نقاط على الأقل لتشكيل حدود الأرضية.');
      return;
    }
    const nextPoly = studio.floorPoly.slice(0, -1);
    if (!isSimplePolygon(nextPoly, 200, 4)) {
      pushToast('warning', 'حذف آخر نقطة يؤدي إلى مضلع متقاطع أو مساحة غير صالحة.');
      return;
    }
    updateStudio((prev) => ({ ...prev, floorPoly: nextPoly }), true);
  };

  const handleAddPolyPoint = () => {
    const poly = studio.floorPoly;
    let longestIdx = 0;
    let longestLen = -1;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len > longestLen) {
        longestLen = len;
        longestIdx = i;
      }
    }
    const a = poly[longestIdx];
    const b = poly[(longestIdx + 1) % poly.length];
    const mid = { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) };
    const nextPoly = [...poly];
    nextPoly.splice(longestIdx + 1, 0, mid);
    if (!isSimplePolygon(nextPoly, 200, 4)) {
      pushToast('warning', 'تعذر إضافة نقطة جديدة على هذا الضلع لصغر طوله أو تداخله.');
      return;
    }
    updateStudio((prev) => ({ ...prev, floorPoly: nextPoly }), true);
  };

  const handleStartTracingPoly = () => {
    setActiveTool('poly');
    setTracingPoly([]);
    pushToast('info', 'انقر زوايا الأرضية بالترتيب، ثم اضغط النقطة الأولى أو زر «إنهاء وتطبيق».');
  };

  const handleFinishTracingPoly = () => {
    if (!tracingPoly || tracingPoly.length < 3) {
      pushToast('warning', 'أضف 3 نقاط على الأقل لتشكيل حدود الأرضية.');
      return;
    }
    const finalPoly = [...tracingPoly];
    if (!isSimplePolygon(finalPoly, 200, 4)) {
      pushToast('warning', 'المضلع المرسوم غير صالح (تقاطع أضلاع أو نقاط متطابقة أو مساحة شبه صفرية).');
      return;
    }
    setTracingPoly(null);
    updateStudio((prev) => ({ ...prev, floorPoly: finalPoly }), true);
    pushToast('success', 'تم تطبيق حدود الأرضية الجديدة وتمديد الفرش تلقائياً عليها.');
  };

  const handleCancelTracingPoly = () => {
    setTracingPoly(null);
  };

  const handleCoverFullFloor = () => {
    if (!activeScene) return;
    const basePoly = activeScene.floorPoly;
    const topY = Math.max(240, Math.min(...basePoly.map((p) => p.y)));
    const fullPoly = [
      { x: 2, y: Math.round(topY + 30) },
      { x: Math.round(SCENE_CANVAS_WIDTH * 0.25), y: Math.round(topY) },
      { x: Math.round(SCENE_CANVAS_WIDTH * 0.75), y: Math.round(topY) },
      { x: SCENE_CANVAS_WIDTH - 2, y: Math.round(topY + 30) },
      { x: SCENE_CANVAS_WIDTH - 2, y: SCENE_CANVAS_HEIGHT - 1 },
      { x: 2, y: SCENE_CANVAS_HEIGHT - 1 },
    ];
    const fullQuad: PerspectiveQuad = [
      { x: Math.round(SCENE_CANVAS_WIDTH * 0.2), y: Math.round(topY) },
      { x: Math.round(SCENE_CANVAS_WIDTH * 0.8), y: Math.round(topY) },
      { x: SCENE_CANVAS_WIDTH + 40, y: SCENE_CANVAS_HEIGHT },
      { x: -40, y: SCENE_CANVAS_HEIGHT },
    ];
    if (!isSimplePolygon(fullPoly, 200, 4) || !isValidQuad(fullQuad)) return;
    updateStudio(
      (prev) => ({
        ...prev,
        floorPoly: fullPoly,
        perspectiveQuad: fullQuad,
        layerA: { ...prev.layerA, layingMode: prev.layerA.layingMode === 'center_rug' ? 'wall_to_wall' : prev.layerA.layingMode },
      }),
      true,
    );
    setTracingPoly(null);
    pushToast('success', 'تم توسيع الفرش لتغطية كامل مساحة الأرضية من الجدار إلى الجدار.');
  };

  const handleFitQuadToFloor = () => {
    const xs = studio.floorPoly.map((p) => p.x);
    const ys = studio.floorPoly.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    // Find average X of vertices near top edge to maintain natural trapezoidal perspective
    const topPts = studio.floorPoly.filter((p) => p.y <= minY + (maxY - minY) * 0.25);
    const topLeftX = topPts.length ? Math.min(...topPts.map((p) => p.x)) : minX + (maxX - minX) * 0.2;
    const topRightX = topPts.length ? Math.max(...topPts.map((p) => p.x)) : maxX - (maxX - minX) * 0.2;
    const nextQuad: PerspectiveQuad = [
      { x: Math.round(topLeftX), y: Math.round(minY) },
      { x: Math.round(Math.max(topLeftX + 120, topRightX)), y: Math.round(minY) },
      { x: Math.round(maxX), y: Math.round(maxY) },
      { x: Math.round(minX), y: Math.round(maxY) },
    ];
    if (!isValidQuad(nextQuad)) {
      pushToast('warning', 'تعذر مواءمة شبكة المنظور تلقائياً لأن حدود الأرضية الحالية لا تشكّل منظوراً مستقيماً.');
      return;
    }
    updateStudio((prev) => ({ ...prev, perspectiveQuad: nextQuad }), true);
    pushToast('success', 'تمت مواءمة شبكة المنظور مع حدود الأرضية الحالية.');
  };

  return (
    <div className="space-y-3" data-testid="studio-page">
      {/* Main 70/30 Studio Split: Preview (+ Swatches on desktop) stays cleanly sticky while Controls flow alongside */}
      <div
        className={`grid grid-cols-1 gap-3.5 items-start ${
          prefs.studioPanelVisible ? 'lg:grid-cols-[var(--studio-cols)]' : 'lg:grid-cols-1'
        }`}
        style={gridTemplateDesktop}
      >
        <div
          className={
            isFullscreen
              ? 'contents'
              : `contents ${prefs.studioPanelVisible ? 'lg:block lg:space-y-3 lg:min-w-0 lg:sticky lg:top-[68px] lg:z-20' : 'lg:block lg:space-y-3 lg:min-w-0'}`
          }
        >
        {/* Pinned Live Preview Stage */}
        <section
          data-testid="studio-preview-column"
          className={
            isFullscreen
              ? 'fixed inset-0 z-[200] flex flex-col bg-[var(--fp-panel)] p-3 gap-2.5'
              : 'sticky top-[62px] lg:static z-20 flex flex-col gap-2.5 rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2.5 lg:p-3'
          }
        >
          {/* Compact Single-Row Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto fp-scroll pb-0.5">
              {tools.map(({ id, label, icon: Icon }) => {
                const active = activeTool === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTool(id)}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                        : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)] hover:bg-slate-500/10'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={undoStudio}
                disabled={!canUndo}
                className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--fp-border)] text-[var(--fp-text)] hover:bg-slate-500/10 disabled:opacity-35"
                title="تراجع (Ctrl+Z)"
                aria-label="تراجع"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={redoStudio}
                disabled={!canRedo}
                className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--fp-border)] text-[var(--fp-text)] hover:bg-slate-500/10 disabled:opacity-35"
                title="إعادة (Ctrl+Shift+Z)"
                aria-label="إعادة"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!activeScene) return;
                  updateStudio(
                    (prev) => ({
                      ...prev,
                      props: [],
                      selectedPropId: null,
                      maskUrl: null,
                      roomShape: 'rect',
                      roomLengthM: activeScene.defaultLengthM,
                      roomWidthM: activeScene.defaultWidthM,
                      cutLengthM: 0,
                      cutWidthM: 0,
                      floorPoly: activeScene.floorPoly.map((p) => ({ ...p })),
                      perspectiveQuad: [
                        { ...activeScene.perspectiveQuad[0] },
                        { ...activeScene.perspectiveQuad[1] },
                        { ...activeScene.perspectiveQuad[2] },
                        { ...activeScene.perspectiveQuad[3] },
                      ],
                      layerA: { ...prev.layerA, offsetX: 0, offsetY: 0, rotationDeg: 0, skewX: 0, qiblaAngleDeg: 0 },
                      layerB: { ...prev.layerB, offsetX: 0, offsetY: 0, rotationDeg: 0, skewX: 0, qiblaAngleDeg: 0 },
                    }),
                    true,
                  );
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                  pushToast('info', 'تمت إعادة ضبط الاستوديو لبدء تصميم جديد (يمكنك التراجع عبر Ctrl+Z).');
                }}
                data-testid="studio-reset-btn"
                className="flex h-8 items-center gap-1 rounded-lg border border-[var(--fp-border)] px-2 text-xs font-semibold text-[var(--fp-muted)] hover:border-[var(--fp-gold)] hover:text-[var(--fp-gold)] whitespace-nowrap"
                title="البدء من جديد (تصفير المشهد الحالي)"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden md:inline">بدء جديد</span>
              </button>
              {!isFullscreen && (
                <button
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, studioPanelVisible: !p.studioPanelVisible }))}
                  className="hidden lg:grid h-8 w-8 place-items-center rounded-lg border border-[var(--fp-border)] text-[var(--fp-text)] hover:bg-slate-500/10"
                  title={prefs.studioPanelVisible ? 'إخفاء لوحة التحكم' : 'إظهار لوحة التحكم'}
                  aria-label={prefs.studioPanelVisible ? 'إخفاء لوحة التحكم' : 'إظهار لوحة التحكم'}
                >
                  {prefs.studioPanelVisible ? (
                    <PanelLeftClose className="h-3.5 w-3.5" />
                  ) : (
                    <PanelLeftOpen className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsFullscreen((f) => !f)}
                className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap ${
                  isFullscreen
                    ? 'border-[var(--fp-gold)] bg-[#F5C451] text-[#080F1D]'
                    : 'border-[var(--fp-border)] text-[var(--fp-text)] hover:bg-slate-500/10'
                }`}
                aria-label={isFullscreen ? 'خروج من ملء الشاشة' : 'ملء الشاشة'}
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    <span>خروج (Esc)</span>
                  </>
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                data-testid="studio-export-png"
                onClick={() => handleExportCleanImage('png')}
                className="flex h-8 items-center gap-1.5 rounded-lg bg-[#10B981] px-2.5 text-xs font-bold text-[#080F1D] hover:brightness-105 whitespace-nowrap"
                aria-label="تصدير PNG نظيف"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">PNG</span>
              </button>
              <button
                type="button"
                data-testid="studio-export-jpeg"
                onClick={() => handleExportCleanImage('jpeg')}
                className="hidden sm:flex h-8 items-center rounded-lg border border-[var(--fp-border)] px-2 text-xs font-semibold hover:bg-slate-500/10 whitespace-nowrap"
                aria-label="تصدير JPEG نظيف"
              >
                JPG
              </button>
            </div>
          </div>

          {/* Canvas Viewport — pinned height on mobile (38vh) and true 16:9 stage on desktop */}
          <div
            ref={stageRef}
            data-testid="studio-canvas-stage"
            dir="ltr"
            className={`relative w-full overflow-hidden rounded-xl border border-[var(--fp-border)] bg-[var(--fp-stage)] select-none touch-none ${
              isFullscreen
                ? 'flex-1 min-h-0'
                : 'aspect-[16/9] max-h-[38vh] lg:min-h-[260px] lg:max-h-[calc(100vh-235px)]'
            }`}
          >
            <canvas
              ref={canvasRef}
              data-testid="studio-canvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`block h-full w-full ${cursorClass}`}
            />

            {/* Screen-space split handle aligned 1:1 with canvas rect clipping */}
            {isSplitVisible && (
              <div
                className="pointer-events-none absolute top-0 bottom-0 z-10 w-[2px] bg-[#F5C451] shadow-[0_0_12px_rgba(245,196,81,0.8)]"
                style={{ left: `${studio.splitRatio * 100}%`, transform: 'translateX(-50%)' }}
                data-testid="studio-split-line"
              >
                <div className="absolute top-1/2 left-1/2 grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#F5C451] text-[#080F1D] text-xs font-extrabold shadow-md">
                  ⇄
                </div>
              </div>
            )}

            {/* Minimal clean corner labels */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 rounded-md bg-[#080F1D]/80 px-2.5 py-1 text-[11px] font-semibold text-sky-300 backdrop-blur-sm">
              {studio.compareMode === 'two_models' || studio.compareMode === 'side_by_side'
                ? `B · ${studio.layerB.name}`
                : studio.compareMode === 'single'
                  ? `معاينة · ${studio.layerA.name}`
                  : 'قبل التركيب'}
            </div>
            {studio.compareMode !== 'single' && (
              <div className="pointer-events-none absolute top-2.5 right-2.5 z-10 rounded-md bg-[#080F1D]/80 px-2.5 py-1 text-[11px] font-semibold text-[#F5C451] backdrop-blur-sm">
                {studio.compareMode === 'two_models' || studio.compareMode === 'side_by_side'
                  ? `A · ${studio.layerA.name}`
                  : `بعد · ${studio.layerA.name}`}
              </div>
            )}
            <div className="pointer-events-none absolute top-11 left-2.5 z-10 rounded-md bg-[#080F1D]/80 px-2.5 py-1 text-[11px] font-semibold text-slate-100 backdrop-blur-sm font-num">
              {formatArea(currentNetArea)}
            </div>
            {isSceneLoading && (
              <div
                data-testid="studio-scene-loading"
                className="absolute inset-0 z-30 grid place-items-center bg-[#080F1D]/75 text-xs font-bold text-[var(--fp-gold)]"
              >
                جاري تحميل المشهد والتهيئة الهندسية...
              </div>
            )}
            {sceneLoadError && !isSceneLoading && (
              <div
                data-testid="studio-scene-error"
                className="absolute bottom-3 right-3 z-30 rounded-lg border border-red-500/50 bg-[#080F1D]/92 px-3 py-1.5 text-xs font-semibold text-red-400"
              >
                {sceneLoadError}
              </div>
            )}
            {activeTool === 'poly' && tracingPoly !== null && (
              <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-[var(--fp-gold)]/70 bg-[#080F1D]/92 px-3 py-2 text-xs text-white shadow-xl backdrop-blur-sm">
                <span className="font-semibold">وضع رسم الأرضية: <span className="font-num text-[var(--fp-gold)]">{tracingPoly.length}</span> نقطة</span>
                <button
                  type="button"
                  onClick={handleFinishTracingPoly}
                  className="rounded-md bg-[#10B981] px-2.5 py-1 text-[11px] font-bold text-[#080F1D] hover:brightness-110"
                >
                  إنهاء وتطبيق
                </button>
                <button
                  type="button"
                  onClick={handleCancelTracingPoly}
                  className="rounded-md border border-slate-600 px-2 py-1 text-[11px] hover:bg-slate-800"
                >
                  إلغاء
                </button>
              </div>
            )}
          </div>

          {/* Bottom Stage Controls: compare mode, side switcher, zoom & desktop split ratio */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={studio.compareMode}
                onChange={(e) =>
                  updateStudio((prev) => ({ ...prev, compareMode: e.target.value as CompareMode }), true)
                }
                aria-label="وضع المقارنة"
                className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="before_after">قبل / بعد (فاصل)</option>
                <option value="two_models">مقارنة موديلين (A / B)</option>
                <option value="side_by_side">عرض جنباً إلى جنب</option>
                <option value="single">معاينة منفردة</option>
              </select>

              {(studio.compareMode === 'two_models' || studio.compareMode === 'side_by_side') && (
                <button
                  type="button"
                  onClick={() =>
                    updateStudio((prev) => ({ ...prev, activeSide: prev.activeSide === 'A' ? 'B' : 'A' }), true)
                  }
                  className="rounded-lg border border-[var(--fp-gold)]/50 bg-amber-500/10 px-2.5 py-1.5 text-xs font-bold text-[var(--fp-gold)] whitespace-nowrap"
                >
                  التعديل على الجانب {studio.activeSide}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {prefs.studioPanelVisible && !isFullscreen && (
                <label className="hidden xl:flex items-center gap-1.5 text-[11px] text-[var(--fp-muted)]">
                  <span>عرض المعاينة</span>
                  <input
                    type="range"
                    min="58"
                    max="80"
                    value={prefs.studioSplitPct}
                    onChange={(e) => setPrefs((p) => ({ ...p, studioSplitPct: Number(e.target.value) }))}
                    className="w-16 accent-[#38BDF8]"
                    aria-label="نسبة عرض شاشة المعاينة"
                  />
                  <span className="font-num w-8">{prefs.studioSplitPct}%</span>
                </label>
              )}

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                  className="grid h-7 w-7 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10"
                  aria-label="تصغير المشهد"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="w-11 text-center font-num text-[11px] font-semibold" data-testid="studio-zoom-readout">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                  className="grid h-7 w-7 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10"
                  aria-label="تكبير المشهد"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="grid h-7 w-7 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10"
                  aria-label="إعادة تعيين التكبير والموضع"
                  title="إعادة تعيين التكبير"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Quick Material Swatch Library pinned directly under Preview */}
        {!isFullscreen && (
          <section
            data-testid="studio-swatch-library"
            className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-2.5 lg:p-3 no-print"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-baseline gap-2 flex-wrap">
                <h2 className="text-xs lg:text-sm font-bold text-[var(--fp-gold)]">مكتبة الخامات السريعة</h2>
                <span className="text-[11px] text-[var(--fp-muted)]">
                  الجانب {studio.activeSide}
                </span>
              </div>
              <label className="relative flex items-center">
                <Search className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-[var(--fp-muted)]" />
                <input
                  type="text"
                  value={swatchQuery}
                  onChange={(e) => setSwatchQuery(e.target.value)}
                  placeholder="بحث عن خامة أو SKU..."
                  className="w-44 lg:w-48 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] py-1 pr-8 pl-2.5 text-xs"
                />
              </label>
            </div>

            <div className="flex gap-2 overflow-x-auto fp-scroll pb-1">
              {filteredSwatches.map((item) => {
                const active = activeLayer.catalogItemId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleApplyCatalog(item)}
                    className={`group flex w-32 shrink-0 flex-col overflow-hidden rounded-xl border text-right transition-all ${
                      active
                        ? 'border-[var(--fp-gold)] ring-2 ring-[var(--fp-gold)]/35'
                        : 'border-[var(--fp-border)] hover:border-[var(--fp-cyan)]'
                    }`}
                  >
                    <img
                      src={item.textureUrl || item.imageUrl}
                      alt={item.name}
                      className="h-12 w-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    <div className="bg-[var(--fp-surface-alt)] px-2 py-1">
                      <div className="truncate text-[11px] font-bold">{item.name}</div>
                      <div className="text-[10px] text-[var(--fp-muted)] truncate">
                        {item.category} · <span className="font-num">{item.rollWidthM}m</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
        </div>

        {/* Full-height Controls Sidebar (~30%) so Sticky Preview remains pinned cleanly */}
        {prefs.studioPanelVisible && (
          <aside
            data-testid="studio-controls-sidebar"
            className="min-w-0 fp-scroll lg:pl-1"
            aria-label="أدوات تخصيص الاستوديو"
          >
            <StudioControls
              studio={studio}
              allScenes={allScenes}
              catalog={catalog}
              furnitureAssets={SEED_FURNITURE}
              activeLayer={activeLayer}
              onSelectScene={handleSelectScene}
              onUploadRoomImage={handleUploadRoomImage}
              onUploadMaskImage={handleUploadMaskImage}
              onClearMask={() => updateStudio((prev) => ({ ...prev, maskUrl: null }), true)}
              onDeleteCustomScene={async (id) => {
                const next = customScenes.filter((s) => s.id !== id);
                await persistCustomScenes(next);
                if (studio.sceneId === id) handleSelectScene(allScenes[0]);
              }}
              onApplyCatalog={handleApplyCatalog}
              onUploadCustomTexture={handleUploadCustomTexture}
              onOpenRepeatPreview={() => setRepeatPreviewOpen(true)}
              onUpdateLayer={handleUpdateLayer}
              onUpdateDimensions={(patch) =>
                updateStudio((prev) => ({ ...prev, ...patch }), patch.roomShape !== undefined)
              }
              onAddPolyPoint={handleAddPolyPoint}
              onRemovePolyPoint={handleRemovePolyPoint}
              onResetFloor={() => {
                if (!activeScene) return;
                setTracingPoly(null);
                updateStudio(
                  (prev) => ({
                    ...prev,
                    floorPoly: activeScene.floorPoly.map((p) => ({ ...p })),
                    perspectiveQuad: [
                      { ...activeScene.perspectiveQuad[0] },
                      { ...activeScene.perspectiveQuad[1] },
                      { ...activeScene.perspectiveQuad[2] },
                      { ...activeScene.perspectiveQuad[3] },
                    ],
                  }),
                  true,
                );
              }}
              onCoverFullFloor={handleCoverFullFloor}
              onFitQuadToFloor={handleFitQuadToFloor}
              isTracingPoly={tracingPoly !== null}
              tracingPointsCount={tracingPoly?.length ?? 0}
              onStartTracingPoly={handleStartTracingPoly}
              onFinishTracingPoly={handleFinishTracingPoly}
              onCancelTracingPoly={handleCancelTracingPoly}
              onAddFurniture={handleAddFurniture}
              onUploadFurniturePng={handleUploadFurniturePng}
              onTransformProp={handleTransformProp}
              onUpdateSelectedProp={(patch) => {
                if (!studio.selectedPropId) return;
                updateStudio((prev) => ({
                  ...prev,
                  props: prev.props.map((p) => (p.id === prev.selectedPropId ? { ...p, ...patch } : p)),
                }));
              }}
              onSelectProp={(id) => {
                updateStudio((prev) => ({ ...prev, selectedPropId: id }));
                setActiveTool('prop');
              }}
              onSendToCalculator={handleSendToCalculator}
            />
          </aside>
        )}
      </div>

      {(() => {
        const repMeters = resolveLayerRepeatMeters(activeLayer);
        return (
          <FlatRepeatPreviewModal
            open={repeatPreviewOpen}
            title={activeLayer.name}
            imageUrl={activeLayer.textureUrl}
            repeatWidthCm={Math.round(repMeters.repeatWidthM * 100)}
            repeatLengthCm={Math.round(repMeters.repeatLengthM * 100)}
            aspectLocked={activeLayer.repeatAspectLocked !== false}
            allowCropEdit={false}
            allowApplyToScene={true}
            onClose={() => setRepeatPreviewOpen(false)}
            onApply={(next) => {
              handleUpdateLayer(
                {
                  repeatWidthCm: next.repeatWidthCm,
                  repeatLengthCm: next.repeatLengthCm,
                  repeatAspectLocked: next.aspectLocked,
                  tileWidthM: Number((next.repeatWidthCm / 100).toFixed(4)),
                  tileSizeM: Number((next.repeatLengthCm / 100).toFixed(4)),
                },
                true,
              );
              setRepeatPreviewOpen(false);
              pushToast('success', 'تم تطبيق مقاس التكرار على المعاينة.');
            }}
          />
        );
      })()}
    </div>
  );
}
