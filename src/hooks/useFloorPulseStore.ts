import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppPage,
  BackupEnvelope,
  CatalogItem,
  PieceStatus,
  ProjectRecord,
  RoomInput,
  RoomScene,
  ScheduleRecord,
  StorageStatus,
  StudioHistorySnapshot,
  StudioState,
  UiPreferences,
} from '../types';
import {
  createInitialStudioState,
  createSeedProjects,
  createSeedSchedules,
  SEED_CATALOG,
  SEED_SCENES,
} from '../data/seed';
import {
  idbGet,
  idbSet,
  idbSetBatch,
  loadUiPrefs,
  saveUiPrefs,
  STORAGE_KEYS,
} from '../services/storage/indexedDb';
import {
  buildBackupEnvelope,
  commitBackupAtomically,
  parseAndValidateBackup,
  SerializedBackupResult,
  serializeAndValidateBackup,
} from '../services/backup/backupService';
import { resolveHydrationState } from '../services/storage/hydration';
import { uid } from '../utils/format';

export interface ToastMessage {
  id: string;
  kind: 'success' | 'error' | 'warning' | 'info';
  text: string;
}

const MAX_HISTORY = 35;

function cloneStudioSnapshot(s: StudioState): StudioHistorySnapshot {
  return {
    sceneId: s.sceneId,
    maskUrl: s.maskUrl,
    floorPoly: s.floorPoly.map((p) => ({ ...p })),
    perspectiveQuad: [
      { ...s.perspectiveQuad[0] },
      { ...s.perspectiveQuad[1] },
      { ...s.perspectiveQuad[2] },
      { ...s.perspectiveQuad[3] },
    ],
    layerA: { ...s.layerA },
    layerB: { ...s.layerB },
    props: s.props.map((p) => ({ ...p })),
  };
}

export function useFloorPulseStore() {
  const [hydrated, setHydrated] = useState(false);
  const [activePage, setActivePage] = useState<AppPage>('studio');
  const [prefs, setPrefs] = useState<UiPreferences>(() => loadUiPrefs());

  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [customScenes, setCustomScenes] = useState<RoomScene[]>([]);
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([]);
  const [studio, setStudio] = useState<StudioState>(() => createInitialStudioState());

  const [history, setHistory] = useState<StudioHistorySnapshot[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const historyIdxRef = useRef(-1);

  const [storageStatus, setStorageStatus] = useState<StorageStatus>({
    state: 'ready',
    message: null,
    lastSavedAt: null,
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const skipStudioAutosaveRef = useRef(false);

  const pushToast = useCallback((kind: ToastMessage['kind'], text: string) => {
    const id = uid('toast');
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, kind === 'error' ? 6000 : 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Apply light/dark theme class to <html> cleanly
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    saveUiPrefs(prefs);
  }, [prefs]);

  const reportSaveResult = useCallback(
    (ok: boolean, error?: string) => {
      if (ok) {
        setStorageStatus({
          state: 'saved',
          message: null,
          lastSavedAt: new Date().toISOString(),
        });
      } else {
        const msg = error ?? 'تعذر حفظ التغييرات محلياً في المتصفح.';
        setStorageStatus({
          state: 'error',
          message: msg,
          lastSavedAt: null,
        });
        pushToast('error', msg);
      }
    },
    [pushToast],
  );

  // Initial IndexedDB hydration with strict validation and safe recovery (never hangs loading screen)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [pRes, aRes, cRes, scRes, schRes, stRes] = await Promise.all([
          idbGet<ProjectRecord[]>(STORAGE_KEYS.projects),
          idbGet<string | null>(STORAGE_KEYS.activeProjectId),
          idbGet<CatalogItem[]>(STORAGE_KEYS.catalog),
          idbGet<RoomScene[]>(STORAGE_KEYS.customScenes),
          idbGet<ScheduleRecord[]>(STORAGE_KEYS.schedules),
          idbGet<StudioState>(STORAGE_KEYS.studio),
        ]);

        if (!active) return;

        const resolved = resolveHydrationState({
          projects: pRes,
          activeProjectId: aRes,
          catalog: cRes,
          customScenes: scRes,
          schedules: schRes,
          studio: stRes,
        });

        skipStudioAutosaveRef.current = resolved.preserveStoredStudio;

        setProjects(resolved.projects);
        setActiveProjectId(resolved.activeProjectId);
        setCatalog(resolved.catalog);
        setCustomScenes(resolved.customScenes);
        setSchedules(resolved.schedules);
        setStudio(resolved.studio);

        const initialSnap = cloneStudioSnapshot(resolved.studio);
        setHistory([initialSnap]);
        setHistoryIdx(0);
        historyIdxRef.current = 0;

        if (resolved.errors.length > 0) {
          const combined = resolved.errors.join(' ');
          setStorageStatus({ state: 'error', message: combined, lastSavedAt: null });
          pushToast('error', resolved.errors[0]);
        }

        // Persist ONLY genuinely missing first-launch keys (never overwrite [] or corrupt records)
        if (Object.keys(resolved.seedWrites).length > 0) {
          const writeRes = await idbSetBatch(resolved.seedWrites);
          if (!active) return;
          if (!writeRes.ok || resolved.errors.length === 0) {
            reportSaveResult(writeRes.ok, writeRes.error);
          }
        }
      } catch (err) {
        if (!active) return;
        const fallbackStudio = createInitialStudioState();
        skipStudioAutosaveRef.current = true;
        setStudio(fallbackStudio);
        setHistory([cloneStudioSnapshot(fallbackStudio)]);
        setHistoryIdx(0);
        historyIdxRef.current = 0;
        const msg =
          err instanceof Error
            ? `تعذر تهيئة البيانات المحلية بأمان: ${err.message}. لم يتم حذف بياناتك.`
            : 'تعذر تهيئة البيانات المحلية بأمان. لم يتم حذف بياناتك.';
        setStorageStatus({ state: 'error', message: msg, lastSavedAt: null });
        pushToast('error', msg);
      } finally {
        if (active) setHydrated(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [pushToast, reportSaveResult]);

  // Persist Studio changes with light debounce to keep drag interactions smooth.
  // Skips automatic overwrite when hydration detected corrupt stored studio data.
  const studioSaveTimer = useRef<number | null>(null);
  useEffect(() => {
    if (!hydrated || skipStudioAutosaveRef.current) return;
    if (studioSaveTimer.current) window.clearTimeout(studioSaveTimer.current);
    studioSaveTimer.current = window.setTimeout(async () => {
      if (skipStudioAutosaveRef.current) return;
      const res = await idbSet(STORAGE_KEYS.studio, studio);
      reportSaveResult(res.ok, res.error);
    }, 350);
    return () => {
      if (studioSaveTimer.current) window.clearTimeout(studioSaveTimer.current);
    };
  }, [studio, hydrated, reportSaveResult]);

  const updateStudio = useCallback(
    (updater: (prev: StudioState) => StudioState, recordHistory = false) => {
      skipStudioAutosaveRef.current = false;
      setStudio((prev) => {
        const next = updater(prev);
        const stamped: StudioState = { ...next, updatedAt: new Date().toISOString() };
        if (recordHistory) {
          const snap = cloneStudioSnapshot(stamped);
          const idx = historyIdxRef.current;
          setHistory((h) => {
            const sliced = h.slice(0, idx + 1);
            sliced.push(snap);
            if (sliced.length > MAX_HISTORY) sliced.shift();
            historyIdxRef.current = sliced.length - 1;
            setHistoryIdx(historyIdxRef.current);
            return sliced;
          });
        }
        return stamped;
      });
    },
    [],
  );

  const commitHistorySnapshot = useCallback((stateToRecord: StudioState) => {
    const snap = cloneStudioSnapshot(stateToRecord);
    setHistory((h) => {
      const sliced = h.slice(0, historyIdxRef.current + 1);
      sliced.push(snap);
      if (sliced.length > MAX_HISTORY) sliced.shift();
      historyIdxRef.current = sliced.length - 1;
      setHistoryIdx(historyIdxRef.current);
      return sliced;
    });
  }, []);

  const undoStudio = useCallback(() => {
    if (historyIdxRef.current <= 0) return;
    const nextIdx = historyIdxRef.current - 1;
    historyIdxRef.current = nextIdx;
    setHistoryIdx(nextIdx);
    const snap = history[nextIdx];
    if (!snap) return;
    setStudio((prev) => ({
      ...prev,
      sceneId: snap.sceneId,
      maskUrl: snap.maskUrl,
      floorPoly: snap.floorPoly.map((p) => ({ ...p })),
      perspectiveQuad: [
        { ...snap.perspectiveQuad[0] },
        { ...snap.perspectiveQuad[1] },
        { ...snap.perspectiveQuad[2] },
        { ...snap.perspectiveQuad[3] },
      ],
      layerA: { ...snap.layerA },
      layerB: { ...snap.layerB },
      props: snap.props.map((p) => ({ ...p })),
      updatedAt: new Date().toISOString(),
    }));
  }, [history]);

  const redoStudio = useCallback(() => {
    if (historyIdxRef.current >= history.length - 1) return;
    const nextIdx = historyIdxRef.current + 1;
    historyIdxRef.current = nextIdx;
    setHistoryIdx(nextIdx);
    const snap = history[nextIdx];
    if (!snap) return;
    setStudio((prev) => ({
      ...prev,
      sceneId: snap.sceneId,
      maskUrl: snap.maskUrl,
      floorPoly: snap.floorPoly.map((p) => ({ ...p })),
      perspectiveQuad: [
        { ...snap.perspectiveQuad[0] },
        { ...snap.perspectiveQuad[1] },
        { ...snap.perspectiveQuad[2] },
        { ...snap.perspectiveQuad[3] },
      ],
      layerA: { ...snap.layerA },
      layerB: { ...snap.layerB },
      props: snap.props.map((p) => ({ ...p })),
      updatedAt: new Date().toISOString(),
    }));
  }, [history]);

  const persistProjects = useCallback(
    async (next: ProjectRecord[], nextActiveId?: string | null) => {
      setProjects(next);
      const entries: Record<string, unknown> = { [STORAGE_KEYS.projects]: next };
      if (nextActiveId !== undefined) {
        setActiveProjectId(nextActiveId);
        entries[STORAGE_KEYS.activeProjectId] = nextActiveId;
      }
      const res = await idbSetBatch(entries);
      reportSaveResult(res.ok, res.error);
      return res.ok;
    },
    [reportSaveResult],
  );

  const persistCatalog = useCallback(
    async (next: CatalogItem[]) => {
      setCatalog(next);
      const res = await idbSet(STORAGE_KEYS.catalog, next);
      reportSaveResult(res.ok, res.error);
      return res.ok;
    },
    [reportSaveResult],
  );

  const persistCustomScenes = useCallback(
    async (next: RoomScene[]) => {
      setCustomScenes(next);
      const res = await idbSet(STORAGE_KEYS.customScenes, next);
      reportSaveResult(res.ok, res.error);
      return res.ok;
    },
    [reportSaveResult],
  );

  const persistSchedules = useCallback(
    async (next: ScheduleRecord[]) => {
      setSchedules(next);
      const res = await idbSet(STORAGE_KEYS.schedules, next);
      reportSaveResult(res.ok, res.error);
      return res.ok;
    },
    [reportSaveResult],
  );

  const allScenes = useMemo(() => [...SEED_SCENES, ...customScenes], [customScenes]);
  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null,
    [projects, activeProjectId],
  );

  const updateActiveProject = useCallback(
    async (updater: (p: ProjectRecord) => ProjectRecord) => {
      if (!activeProject) return false;
      const updated = { ...updater(activeProject), updatedAt: new Date().toISOString() };
      const next = projects.map((p) => (p.id === activeProject.id ? updated : p));
      return persistProjects(next);
    },
    [activeProject, projects, persistProjects],
  );

  const setPieceStatus = useCallback(
    async (projectId: string, pieceId: string, status: PieceStatus) => {
      const next = projects.map((p) =>
        p.id === projectId
          ? {
              ...p,
              pieceStatuses: { ...p.pieceStatuses, [pieceId]: status },
              updatedAt: new Date().toISOString(),
            }
          : p,
      );
      return persistProjects(next);
    },
    [projects, persistProjects],
  );

  const sendStudioRoomToCalculator = useCallback(
    async (roomName: string, previewDataUrl?: string | null) => {
      const activeLayer =
        studio.compareMode === 'two_models' || studio.compareMode === 'side_by_side'
          ? (studio.activeSide === 'B' ? studio.layerB : studio.layerA)
          : studio.layerA;

      const matchedCat = catalog.find((c) => c.id === activeLayer.catalogItemId);
      const inferredSystem =
        matchedCat?.flooringSystem ??
        (activeLayer.layingMode === 'mosque_rows'
          ? 'mosque'
          : activeLayer.layingMode === 'tiles_grid'
            ? 'tiles'
            : activeLayer.layingMode === 'center_rug'
              ? 'area_rug'
              : 'roll');

      const newRoom: RoomInput = {
        id: uid('room'),
        name: roomName.trim() || (studio.roomShape === 'lshape' ? 'غرفة حرف L من الاستوديو' : 'غرفة من الاستوديو'),
        shape: studio.roomShape,
        lengthM: studio.roomLengthM,
        widthM: studio.roomWidthM,
        cutLengthM: studio.roomShape === 'lshape' ? studio.cutLengthM : 0,
        cutWidthM: studio.roomShape === 'lshape' ? studio.cutWidthM : 0,
        catalogItemId: activeLayer.catalogItemId,
        materialName: activeLayer.name,
        layingMode: activeLayer.layingMode,
        flooringSystem: inferredSystem,
        tilePattern: activeLayer.tilePattern,
        rugShape: activeLayer.rugShape,
        mosqueRowWidthM: activeLayer.mosqueRowWidthM,
        pileDirectionOverride:
          inferredSystem === 'mosque'
            ? 'directional'
            : matchedCat?.pileDirection,
        sourceSceneId: studio.sceneId,
        status: 'قيد الانتظار',
      };

      if (activeProject) {
        const nextProj: ProjectRecord = {
          ...activeProject,
          rooms: [...activeProject.rooms, newRoom],
          linkedStudioSceneId: studio.sceneId,
          previewImageUrl: previewDataUrl ?? activeProject.previewImageUrl,
          config: matchedCat
            ? {
                ...activeProject.config,
                flooringSystem: inferredSystem,
                rollWidthM: matchedCat.rollWidthM,
                rollLengthM: matchedCat.rollLengthM,
                materialPricePerM2: matchedCat.pricePerM2,
                patternRepeatM: matchedCat.patternRepeatM,
                allowAutoRotate: inferredSystem !== 'mosque' && matchedCat.pileDirection === 'free',
                ...(matchedCat.tileWidthCm ? { tileWidthCm: matchedCat.tileWidthCm } : {}),
                ...(matchedCat.tileLengthCm ? { tileLengthCm: matchedCat.tileLengthCm } : {}),
                ...(matchedCat.boxCoverageM2 ? { boxCoverageM2: matchedCat.boxCoverageM2 } : {}),
                ...(matchedCat.piecesPerBox ? { piecesPerBox: matchedCat.piecesPerBox } : {}),
                ...(activeLayer.tilePattern ? { tilePattern: activeLayer.tilePattern } : {}),
                ...(activeLayer.mosqueRowWidthM ? { mosqueRowWidthM: activeLayer.mosqueRowWidthM } : {}),
                ...(activeLayer.qiblaAngleDeg !== undefined ? { qiblaAngleDeg: activeLayer.qiblaAngleDeg } : {}),
              }
            : {
                ...activeProject.config,
                flooringSystem: inferredSystem,
                ...(activeLayer.mosqueRowWidthM ? { mosqueRowWidthM: activeLayer.mosqueRowWidthM } : {}),
                ...(activeLayer.qiblaAngleDeg !== undefined ? { qiblaAngleDeg: activeLayer.qiblaAngleDeg } : {}),
              },
          updatedAt: new Date().toISOString(),
        };
        const ok = await persistProjects(
          projects.map((p) => (p.id === activeProject.id ? nextProj : p)),
        );
        if (ok) {
          pushToast('success', `تم نقل "${newRoom.name}" (${newRoom.shape === 'lshape' ? 'حرف L' : 'مستطيلة'}) بكامل بياناتها للحاسبة.`);
          setActivePage('calculator');
        }
      } else {
        const created: ProjectRecord = {
          id: uid('proj'),
          name: 'مشروع جديد من الاستوديو',
          clientName: '',
          clientPhone: '',
          status: 'مسودة',
          notes: '',
          config: {
            rollWidthM: matchedCat?.rollWidthM ?? 4,
            rollLengthM: matchedCat?.rollLengthM ?? 25,
            allowAutoRotate: false,
            patternRepeatM: matchedCat?.patternRepeatM ?? 0,
            cuttingAllowanceM: 0,
            materialPricePerM2: matchedCat?.pricePerM2 ?? 85,
            underlayPricePerM2: 15,
            installPricePerM2: 12,
            transportCost: 250,
            discountAmount: 0,
            vatRatePct: 15,
          },
          rooms: [newRoom],
          pieceStatuses: {},
          previewImageUrl: previewDataUrl ?? null,
          linkedStudioSceneId: studio.sceneId,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        const ok = await persistProjects([created], created.id);
        if (ok) {
          pushToast('success', `تم إنشاء مشروع جديد ونقل "${newRoom.name}" إلى الحاسبة.`);
          setActivePage('calculator');
        }
      }
    },
    [studio, catalog, activeProject, projects, persistProjects, pushToast],
  );

  const exportBackup = useCallback((): BackupEnvelope => {
    return buildBackupEnvelope({
      projects,
      activeProjectId,
      catalog,
      customScenes,
      schedules,
      studio,
    });
  }, [projects, activeProjectId, catalog, customScenes, schedules, studio]);

  const exportBackupValidated = useCallback((): SerializedBackupResult => {
    return serializeAndValidateBackup(exportBackup());
  }, [exportBackup]);

  const restoreBackupJson = useCallback(
    async (jsonText: string): Promise<{ ok: boolean; error?: string; migrated?: boolean }> => {
      const check = parseAndValidateBackup(jsonText);
      if (!check.ok || !check.envelope) {
        return { ok: false, error: check.error ?? 'فشل التحقق من ملف النسخة الاحتياطية.' };
      }

      const commit = await commitBackupAtomically(check.envelope);
      if (!commit.ok) {
        return { ok: false, error: commit.error ?? 'فشل الحفظ الذري. بقيت بياناتك السابقة سليمة.' };
      }

      skipStudioAutosaveRef.current = false;
      const d = check.envelope.data;
      setProjects(d.projects);
      setActiveProjectId(d.activeProjectId);
      setCatalog(d.catalog);
      setCustomScenes(d.customScenes);
      setSchedules(d.schedules);
      setStudio(d.studio);

      const snap = cloneStudioSnapshot(d.studio);
      setHistory([snap]);
      setHistoryIdx(0);
      historyIdxRef.current = 0;

      reportSaveResult(true);
      return { ok: true, migrated: Boolean(check.migratedFrom) };
    },
    [reportSaveResult],
  );

  const resetDemoData = useCallback(async () => {
    const p = createSeedProjects();
    const s = createSeedSchedules();
    const c = [...SEED_CATALOG];
    const st = createInitialStudioState();
    const res = await idbSetBatch({
      [STORAGE_KEYS.projects]: p,
      [STORAGE_KEYS.activeProjectId]: p[0].id,
      [STORAGE_KEYS.catalog]: c,
      [STORAGE_KEYS.customScenes]: [],
      [STORAGE_KEYS.schedules]: s,
      [STORAGE_KEYS.studio]: st,
    });
    if (!res.ok) {
      reportSaveResult(false, res.error);
      return;
    }
    skipStudioAutosaveRef.current = false;
    setProjects(p);
    setActiveProjectId(p[0].id);
    setCatalog(c);
    setCustomScenes([]);
    setSchedules(s);
    setStudio(st);
    const snap = cloneStudioSnapshot(st);
    setHistory([snap]);
    setHistoryIdx(0);
    historyIdxRef.current = 0;
    reportSaveResult(true);
    pushToast('info', 'تمت إعادة ضبط البيانات التجريبية المحلية بنجاح.');
  }, [pushToast, reportSaveResult]);

  return {
    hydrated,
    activePage,
    setActivePage,
    prefs,
    setPrefs,
    projects,
    activeProject,
    activeProjectId,
    setActiveProjectId: (id: string) => {
      setActiveProjectId(id);
      void idbSet(STORAGE_KEYS.activeProjectId, id).then((r) => reportSaveResult(r.ok, r.error));
    },
    persistProjects,
    updateActiveProject,
    catalog,
    persistCatalog,
    allScenes,
    customScenes,
    persistCustomScenes,
    schedules,
    persistSchedules,
    studio,
    updateStudio,
    commitHistorySnapshot,
    canUndo: historyIdx > 0,
    canRedo: historyIdx < history.length - 1,
    undoStudio,
    redoStudio,
    setPieceStatus,
    sendStudioRoomToCalculator,
    exportBackup,
    exportBackupValidated,
    restoreBackupJson,
    resetDemoData,
    storageStatus,
    toasts,
    pushToast,
    dismissToast,
  };
}

export type FloorPulseStore = ReturnType<typeof useFloorPulseStore>;
