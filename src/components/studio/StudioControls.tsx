import { ChangeEvent, useMemo, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import {
  Upload,
  RotateCcw,
  Plus,
  Trash2,
  FlipHorizontal2,
  ArrowUp,
  ArrowDown,
  Copy,
  Lock,
  Unlock,
  Send,
  Grid3X3,
  Crop,
  Move,
  Eye,
  EyeOff,
  AlertTriangle,
  Compass,
  Map as MapIcon,
} from 'lucide-react';
import {
  AreaRugHallConfig,
  AreaRugLayoutState,
  AreaRugShape,
  BlendModeOption,
  CarpetPaletteConfig,
  CatalogItem,
  FurnitureAsset,
  HallLayoutPattern,
  LayingMode,
  MaterialLayerConfig,
  RoomScene,
  StudioAreaRugItem,
  StudioState,
} from '../../types';
import { AccordionGroup } from './AccordionGroup';
import { EnglishNumberInput } from '../common/EnglishInputs';
import { formatArea, formatIntEn, formatNum, uid } from '../../utils/format';
import { cleanGeom, roomNetArea } from '../../engines/cutting/cuttingEngine';
import {
  checkRugInsideFloorAndClear,
  computeCoverageUnionStats,
  computeRugSingleAreaM2,
} from '../../engines/areaRug/rugGeometry';
import {
  alignRugInRoom,
  centerRugInRoom,
  createDefaultAreaRugItem,
  distributeRugsEvenly,
  duplicateRugItem,
  resetRugTransform,
  RUG_ROTATION_PRESETS,
  STANDARD_RUG_PRESETS,
} from '../../engines/areaRug/rugPlacement';
import {
  compareHallOrientations,
  generateHallRugLayout,
} from '../../engines/areaRug/rugLayoutEngine';
import { inheritRugIntoHallConfig } from '../../engines/areaRug/rugPlacement';
import {
  canEditSecondarySide,
  resolveEffectiveStudioSide,
} from '../../engines/studio/studioSide';
import {
  PlainCarpetCatalogSavePayload,
  PlainCarpetPanel,
} from './PlainCarpetPanel';
import {
  CarpetPalettePanel,
  PaletteCatalogSavePayload,
} from './CarpetPalettePanel';

interface StudioControlsProps {
  studio: StudioState;
  allScenes: RoomScene[];
  catalog: CatalogItem[];
  furnitureAssets: FurnitureAsset[];
  activeLayer: MaterialLayerConfig;
  areaRugLayout: AreaRugLayoutState;
  onUpdateAreaRugLayout: (
    updater: (prev: AreaRugLayoutState) => AreaRugLayoutState,
    recordHistory?: boolean,
  ) => void;
  onOpenRectifyModal: (rugId: string) => void;
  onOpenPlainCarpetRectify: () => void;
  onSavePlainCarpetToCatalog: (payload: PlainCarpetCatalogSavePayload) => Promise<void> | void;
  paletteSourceUrl: string;
  paletteSourceImage: HTMLImageElement | null;
  paletteTargetLabel?: string;
  onUpdatePalette: (config: CarpetPaletteConfig | undefined, recordHistory?: boolean) => void;
  onSavePaletteToCatalog: (payload: PaletteCatalogSavePayload) => Promise<void> | void;
  onSendPaletteToGallery: (name: string, config: CarpetPaletteConfig) => Promise<void> | void;
  onNotify: (kind: 'success' | 'info' | 'error', msg: string) => void;
  onActivateRugTool: () => void;
  onUploadRugAltTexture: (e: ChangeEvent<HTMLInputElement>) => void;
  onSelectScene: (scene: RoomScene) => void;
  onUploadRoomImage: (e: ChangeEvent<HTMLInputElement>) => void;
  onUploadMaskImage: (e: ChangeEvent<HTMLInputElement>) => void;
  onClearMask: () => void;
  onDeleteCustomScene: (id: string) => void;
  onApplyCatalog: (item: CatalogItem) => void;
  onUploadCustomTexture: (e: ChangeEvent<HTMLInputElement>) => void;
  onOpenRepeatPreview: () => void;
  onUpdateLayer: (patch: Partial<MaterialLayerConfig>, recordHistory?: boolean) => void;
  onUpdateDimensions: (patch: Partial<Pick<StudioState, 'roomShape' | 'roomLengthM' | 'roomWidthM' | 'cutLengthM' | 'cutWidthM'>>) => void;
  onAddPolyPoint: () => void;
  onRemovePolyPoint: () => void;
  onResetFloor: () => void;
  onCoverFullFloor: () => void;
  onFitQuadToFloor: () => void;
  isTracingPoly: boolean;
  tracingPointsCount: number;
  onStartTracingPoly: () => void;
  onFinishTracingPoly: () => void;
  onCancelTracingPoly: () => void;
  onAddFurniture: (asset: FurnitureAsset) => void;
  onUploadFurniturePng: (e: ChangeEvent<HTMLInputElement>) => void;
  onTransformProp: (
    action: 'flip' | 'front' | 'back' | 'duplicate' | 'lock' | 'delete' | 'scaleUp' | 'scaleDown' | 'rotLeft' | 'rotRight' | 'resetRot',
  ) => void;
  onUpdateSelectedProp: (patch: { opacity?: number; shadow?: number; rotation?: number; yawDeg?: number }) => void;
  onSelectProp: (id: string) => void;
  onSendToCalculator: (roomName: string) => void;
}

const LAYING_MODES: { id: LayingMode; label: string }[] = [
  { id: 'wall_to_wall', label: 'جدار إلى جدار' },
  { id: 'plain_carpet', label: 'موكيت سادة' },
  { id: 'mosque_rows', label: 'صفوف مساجد' },
  { id: 'tiles_grid', label: 'كاربت تايلز / بلاط' },
  { id: 'center_rug', label: 'سجاد قطع وسطي' },
  { id: 'blank', label: 'بدون خامة' },
];

const BLEND_MODES: { id: BlendModeOption; label: string }[] = [
  { id: 'multiply', label: 'دمج الظلال' },
  { id: 'soft-light', label: 'إضاءة ناعمة' },
  { id: 'source-over', label: 'تغطية مباشرة' },
];

export function StudioControls({
  studio,
  allScenes,
  catalog,
  furnitureAssets,
  activeLayer,
  areaRugLayout,
  onUpdateAreaRugLayout,
  onOpenRectifyModal,
  onOpenPlainCarpetRectify,
  onSavePlainCarpetToCatalog,
  paletteSourceUrl,
  paletteSourceImage,
  paletteTargetLabel,
  onUpdatePalette,
  onSavePaletteToCatalog,
  onSendPaletteToGallery,
  onNotify,
  onActivateRugTool,
  onUploadRugAltTexture,
  onSelectScene,
  onUploadRoomImage,
  onUploadMaskImage,
  onClearMask,
  onDeleteCustomScene,
  onApplyCatalog,
  onUploadCustomTexture,
  onOpenRepeatPreview,
  onUpdateLayer,
  onUpdateDimensions,
  onAddPolyPoint,
  onRemovePolyPoint,
  onResetFloor,
  onCoverFullFloor,
  onFitQuadToFloor,
  isTracingPoly,
  tracingPointsCount,
  onStartTracingPoly,
  onFinishTracingPoly,
  onCancelTracingPoly,
  onAddFurniture,
  onUploadFurniturePng,
  onTransformProp,
  onUpdateSelectedProp,
  onSelectProp,
  onSendToCalculator,
}: StudioControlsProps) {
  const { tr } = useI18n();
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    scenes: true,
    materials: true,
    boundary: false,
    furniture: false,
    perspective: false,
    lighting: false,
    position: false,
    transfer: true,
  });
  const [furnFilter, setFurnFilter] = useState<string>('الكل');
  const [sendRoomName, setSendRoomName] = useState<string>('');

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const selectedProp = studio.props.find((p) => p.id === studio.selectedPropId) ?? null;
  const currentNetArea = roomNetArea({
    shape: studio.roomShape,
    lengthM: studio.roomLengthM,
    widthM: studio.roomWidthM,
    cutLengthM: studio.cutLengthM,
    cutWidthM: studio.cutWidthM,
  });

  const isPlainCarpet = activeLayer.layingMode === 'plain_carpet';
  const isNonLegacyAreaRug =
    activeLayer.layingMode === 'center_rug' && !areaRugLayout.legacyRepeatMode;
  const effectiveSide = resolveEffectiveStudioSide(studio);
  const showSideBadge = canEditSecondarySide(studio.compareMode);

  const roomSpec = useMemo(
    () => ({
      roomShape: studio.roomShape,
      roomLengthM: studio.roomLengthM,
      roomWidthM: studio.roomWidthM,
      cutLengthM: studio.cutLengthM,
      cutWidthM: studio.cutWidthM,
    }),
    [studio.roomShape, studio.roomLengthM, studio.roomWidthM, studio.cutLengthM, studio.cutWidthM],
  );

  const visibleAreaRugs = useMemo(
    () => areaRugLayout.rugs.filter((r) => r.visible !== false),
    [areaRugLayout.rugs],
  );
  const effectivePlacedRugs =
    areaRugLayout.mode === 'single' ? visibleAreaRugs.slice(0, 1) : visibleAreaRugs;
  const rugStats = useMemo(
    () => computeCoverageUnionStats(effectivePlacedRugs, roomSpec),
    [effectivePlacedRugs, roomSpec],
  );
  const selectedRug =
    areaRugLayout.rugs.find((r) => r.id === areaRugLayout.selectedRugId) ??
    areaRugLayout.rugs[0] ??
    null;

  const hallComparison = useMemo(() => {
    if (!isNonLegacyAreaRug || areaRugLayout.mode !== 'hall') return null;
    return compareHallOrientations(areaRugLayout.hallConfig, roomSpec, activeLayer);
  }, [isNonLegacyAreaRug, areaRugLayout.mode, areaRugLayout.hallConfig, roomSpec, activeLayer]);

  const hallPreviewResult = useMemo(() => {
    if (!isNonLegacyAreaRug || areaRugLayout.mode !== 'hall') return null;
    return generateHallRugLayout(areaRugLayout.hallConfig, roomSpec, activeLayer, areaRugLayout.rugs);
  }, [isNonLegacyAreaRug, areaRugLayout.mode, areaRugLayout.hallConfig, roomSpec, activeLayer, areaRugLayout.rugs]);

  const updateSelectedRug = (
    updater: (rug: StudioAreaRugItem) => StudioAreaRugItem,
    recordHistory = false,
  ) => {
    if (!selectedRug) return;
    onUpdateAreaRugLayout(
      (prev) => ({
        ...prev,
        rugs: prev.rugs.map((r) => (r.id === selectedRug.id ? updater(r) : r)),
      }),
      recordHistory,
    );
  };

  const applyHallConfigUpdate = (
    patch: Partial<AreaRugHallConfig>,
    recordHistory = false,
  ) => {
    onUpdateAreaRugLayout((prev) => {
      const hasCustomizationPatch = Object.keys(patch).length > 0;
      const nextCfg: AreaRugHallConfig = {
        ...prev.hallConfig,
        ...patch,
        ...(hasCustomizationPatch ? { hallCustomized: true } : {}),
      };
      if (nextCfg.pattern === 'custom') {
        return { ...prev, hallConfig: nextCfg };
      }
      const res = generateHallRugLayout(nextCfg, roomSpec, activeLayer, prev.rugs);
      return {
        ...prev,
        hallConfig: nextCfg,
        rugs: res.rugs,
        selectedRugId: res.rugs[0]?.id ?? null,
      };
    }, recordHistory);
  };

  const furnCategories = ['الكل', 'كنب', 'كراسي', 'طاولات', 'أسرة', 'نباتات', 'إضاءة', 'خزائن', 'ديكور'];
  const visibleFurniture =
    furnFilter === 'الكل'
      ? furnitureAssets
      : furnitureAssets.filter((f) => f.category === furnFilter);

  return (
    <div className="space-y-2.5 pb-6">
      {/* 1. Scenes & Room Dimensions */}
      <AccordionGroup
        id="scenes"
        title={tr('المشاهد والغرف')}
        meta={`${allScenes.length} مشهد`}
        open={openGroups.scenes}
        onToggle={toggleGroup}
      >
        <div className="grid grid-cols-2 gap-2">
          {allScenes.map((scene) => {
            const active = studio.sceneId === scene.id;
            return (
              <div key={scene.id} className="group relative">
                <button
                  type="button"
                  onClick={() => onSelectScene(scene)}
                  className={`w-full overflow-hidden rounded-lg border text-right transition-colors ${
                    active
                      ? 'border-[var(--fp-gold)] ring-1 ring-[var(--fp-gold)]/40'
                      : 'border-[var(--fp-border)] hover:border-[var(--fp-cyan)]'
                  }`}
                >
                  <img
                    src={scene.thumbUrl || scene.imageUrl}
                    alt={scene.name}
                    className="h-14 w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div className="bg-[var(--fp-surface-alt)] px-2 py-1 text-[11px] font-semibold truncate">
                    {scene.name}
                  </div>
                </button>
                {scene.isCustom && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomScene(scene.id)}
                    className="absolute top-1 left-1 grid h-5 w-5 place-items-center rounded bg-red-600 text-white opacity-90 hover:opacity-100"
                    aria-label={`حذف المشهد ${scene.name}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--fp-border)] py-2 px-3 text-xs font-semibold text-[var(--fp-cyan)] hover:bg-sky-500/10">
          <Upload className="h-3.5 w-3.5" />
          <span>استيراد صورة غرفة من جهازك</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onUploadRoomImage} />
        </label>

        <div className="pt-1 border-t border-[var(--fp-border)] space-y-2">
          <p className="text-[11px] text-[var(--fp-muted)]">
            أبعاد الغرفة الواقعية (تُعاير يدوياً ولا تُستنتج من الصورة):
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateDimensions({ roomShape: 'rect' })}
              className={`rounded-lg border py-1.5 text-xs font-semibold ${
                studio.roomShape === 'rect'
                  ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                  : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
              }`}
            >
              مستطيلة / مربعة
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateDimensions({
                  roomShape: 'lshape',
                  cutLengthM: studio.cutLengthM > 0 && studio.cutLengthM < studio.roomLengthM ? studio.cutLengthM : Number((studio.roomLengthM * 0.4).toFixed(1)),
                  cutWidthM: studio.cutWidthM > 0 && studio.cutWidthM < studio.roomWidthM ? studio.cutWidthM : Number((studio.roomWidthM * 0.4).toFixed(1)),
                })
              }
              className={`rounded-lg border py-1.5 text-xs font-semibold ${
                studio.roomShape === 'lshape'
                  ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                  : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
              }`}
            >
              حرف L (اقتطاع)
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--fp-muted)]">الطول (m)</span>
              <EnglishNumberInput
                value={studio.roomLengthM}
                onValueChange={(raw) => {
                  const v = Number(raw);
                  if (raw !== '' && Number.isFinite(v) && v > 0) onUpdateDimensions({ roomLengthM: v });
                }}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[var(--fp-muted)]">العرض (m)</span>
              <EnglishNumberInput
                value={studio.roomWidthM}
                onValueChange={(raw) => {
                  const v = Number(raw);
                  if (raw !== '' && Number.isFinite(v) && v > 0) onUpdateDimensions({ roomWidthM: v });
                }}
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
              />
            </label>
          </div>
          {studio.roomShape === 'lshape' && (
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[var(--fp-muted)]">طول الاقتطاع (m)</span>
                <EnglishNumberInput
                  value={studio.cutLengthM}
                  onValueChange={(raw) => {
                    const v = Number(raw);
                    if (raw !== '' && Number.isFinite(v) && v >= 0 && v < studio.roomLengthM) {
                      onUpdateDimensions({ cutLengthM: v });
                    }
                  }}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[var(--fp-muted)]">عرض الاقتطاع (m)</span>
                <EnglishNumberInput
                  value={studio.cutWidthM}
                  onValueChange={(raw) => {
                    const v = Number(raw);
                    if (raw !== '' && Number.isFinite(v) && v >= 0 && v < studio.roomWidthM) {
                      onUpdateDimensions({ cutWidthM: v });
                    }
                  }}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
                />
              </label>
            </div>
          )}
          <div className="flex items-center justify-between text-[11px] text-[var(--fp-muted)]">
            <span>المساحة الصافية المحسوبة</span>
            <span className="font-num font-bold text-[var(--fp-cyan)]">{formatArea(currentNetArea)}</span>
          </div>
        </div>
      </AccordionGroup>

      {/* 2. Materials & Laying Modes */}
      <AccordionGroup
        id="materials"
        title={tr('الخامات والكتالوج')}
        meta={showSideBadge ? `الجانب ${effectiveSide}` : undefined}
        open={openGroups.materials}
        onToggle={toggleGroup}
      >
        <div className="grid grid-cols-2 gap-1.5">
          {LAYING_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              data-testid={`laying-mode-${m.id}`}
              onClick={() => onUpdateLayer({ layingMode: m.id }, true)}
              className={`rounded-lg border py-1.5 text-[11px] font-semibold ${
                activeLayer.layingMode === m.id
                  ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                  : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
              }`}
            >
              {tr(m.label)}
            </button>
          ))}
        </div>

        {isPlainCarpet && (
          <PlainCarpetPanel
            activeLayer={activeLayer}
            catalog={catalog}
            roomWidthM={studio.roomWidthM}
            roomLengthM={studio.roomLengthM}
            onUpdateLayer={onUpdateLayer}
            onOpenCropRectify={onOpenPlainCarpetRectify}
            onSavePlainCarpetToCatalog={onSavePlainCarpetToCatalog}
          />
        )}

        {activeLayer.layingMode === 'center_rug' && areaRugLayout.legacyRepeatMode && (
          <div className="space-y-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold text-[var(--fp-muted)]">النمط المكرر القديم (Legacy)</span>
              <button
                type="button"
                onClick={() => onUpdateAreaRugLayout((prev) => ({ ...prev, legacyRepeatMode: false }), true)}
                className="rounded border border-[var(--fp-gold)]/60 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-[var(--fp-gold)]"
              >
                التفعيل للنظام الهندسي الجديد
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {([
                ['rect', 'مستطيلة'],
                ['round', 'دائرية'],
                ['oval', 'بيضاوية'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onUpdateLayer({ rugShape: id }, true)}
                  className={`rounded border py-1 text-[10px] font-semibold ${
                    (activeLayer.rugShape ?? 'rect') === id
                      ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                      : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="space-y-0.5">
                <span className="text-[10px] text-[var(--fp-muted)]">طول السجادة (m)</span>
                <EnglishNumberInput
                  value={activeLayer.rugLengthM ?? ''}
                  placeholder="تلقائي"
                  onValueChange={(raw) => {
                    const v = Number(raw);
                    onUpdateLayer({ rugLengthM: raw !== '' && Number.isFinite(v) && v > 0 ? v : undefined });
                  }}
                  className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-2 py-1 text-[11px] font-num"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[var(--fp-muted)]">عرض السجادة (m)</span>
                <EnglishNumberInput
                  value={activeLayer.rugWidthM ?? ''}
                  placeholder="تلقائي"
                  onValueChange={(raw) => {
                    const v = Number(raw);
                    onUpdateLayer({ rugWidthM: raw !== '' && Number.isFinite(v) && v > 0 ? v : undefined });
                  }}
                  className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-2 py-1 text-[11px] font-num"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <div className="flex justify-between text-[10px]">
                <span className="text-[var(--fp-muted)]">هامش السجادة (عند الوضع التلقائي)</span>
                <span className="font-num">{Math.round(activeLayer.rugMarginRatio * 100)}%</span>
              </div>
              <input
                type="range"
                min="5"
                max="30"
                value={Math.round(activeLayer.rugMarginRatio * 100)}
                onChange={(e) => onUpdateLayer({ rugMarginRatio: Number(e.target.value) / 100 })}
                className="w-full accent-[#F5C451]"
              />
            </label>
          </div>
        )}

        {isNonLegacyAreaRug && (
          <div className="space-y-2.5 rounded-xl border border-[var(--fp-gold)]/35 bg-[var(--fp-panel)] p-2.5" data-testid="area-rug-fp12-panel">
            {/* Top Mode Switcher: Single / Multi / Hall */}
            <div className="grid grid-cols-3 gap-1">
              {([
                ['single', 'قطعة واحدة'],
                ['multi', 'عدة قطع'],
                ['hall', 'فرش قاعات'],
              ] as const).map(([modeId, label]) => (
                <button
                  key={modeId}
                  type="button"
                  data-testid={`rug-mode-${modeId}`}
                  onClick={() => {
                    onUpdateAreaRugLayout((prev) => {
                      if (modeId === 'hall') {
                        const sourceRug =
                          prev.rugs.find((r) => r.id === prev.selectedRugId) ??
                          prev.rugs[0] ??
                          createDefaultAreaRugItem(activeLayer);
                        const nextHallCfg = !prev.hallConfig.hallCustomized
                          ? inheritRugIntoHallConfig(prev.hallConfig, sourceRug, {
                              includeDimensions: true,
                              includeDesign: true,
                            })
                          : prev.hallConfig;
                        const res = generateHallRugLayout(nextHallCfg, roomSpec, activeLayer, prev.rugs);
                        return {
                          ...prev,
                          mode: 'hall',
                          hallConfig: nextHallCfg,
                          rugs: nextHallCfg.pattern === 'custom' && prev.rugs.length > 0 ? prev.rugs : res.rugs,
                          selectedRugId: res.rugs[0]?.id ?? prev.rugs[0]?.id ?? null,
                        };
                      }
                      const ensuredRugs =
                        prev.rugs.length > 0 ? prev.rugs : [createDefaultAreaRugItem(activeLayer)];
                      return {
                        ...prev,
                        mode: modeId,
                        rugs: ensuredRugs,
                        selectedRugId: prev.selectedRugId ?? ensuredRugs[0].id,
                      };
                    }, true);
                    onActivateRugTool();
                  }}
                  className={`rounded-lg border py-1.5 text-[11px] font-bold transition-colors ${
                    areaRugLayout.mode === modeId
                      ? 'border-[var(--fp-gold)] bg-amber-500/20 text-[var(--fp-gold)]'
                      : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Stage & Tool Quick Actions */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="activate-rug-tool-btn"
                onClick={onActivateRugTool}
                className="flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-cyan)]/55 bg-sky-500/10 py-1.5 text-[10px] font-bold text-[var(--fp-cyan)] hover:bg-sky-500/20"
              >
                <Move className="h-3 w-3" />
                <span>تحريك/تدوير بالماوس</span>
              </button>
              <button
                type="button"
                data-testid="rug-rectify-btn"
                disabled={!selectedRug?.textureUrl}
                onClick={() => selectedRug && onOpenRectifyModal(selectedRug.id)}
                className="flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-gold)]/55 bg-amber-500/10 py-1.5 text-[10px] font-bold text-[var(--fp-gold)] hover:bg-amber-500/20 disabled:opacity-40"
              >
                <Crop className="h-3 w-3" />
                <span>تسوية وقص المنظور</span>
              </button>
            </div>

            {/* Realistic vs 2D Scale Blueprint View Switcher */}
            <div className="grid grid-cols-3 gap-1">
              {([
                ['realistic', 'معاينة واقعية'],
                ['blueprint_2d', 'مخطط 2D'],
                ['side_by_side', 'عرض مزدوج'],
              ] as const).map(([vm, label]) => (
                <button
                  key={vm}
                  type="button"
                  data-testid={`rug-view-${vm}`}
                  onClick={() => onUpdateAreaRugLayout((prev) => ({ ...prev, viewMode: vm }), false)}
                  className={`flex items-center justify-center gap-1 rounded border py-1 text-[10px] font-semibold ${
                    areaRugLayout.viewMode === vm
                      ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                      : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                  }`}
                >
                  {vm !== 'realistic' && <MapIcon className="h-2.5 w-2.5" />}
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* MULTI-RUG LAYER MANAGER */}
            {areaRugLayout.mode === 'multi' && (
              <div className="space-y-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-2" data-testid="rug-multi-panel">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold text-[var(--fp-cyan)]">
                    القطع المضافة ({formatIntEn(areaRugLayout.rugs.length)})
                  </span>
                  <button
                    type="button"
                    data-testid="add-rug-piece-btn"
                    onClick={() => {
                      onUpdateAreaRugLayout((prev) => {
                        const base = selectedRug ?? createDefaultAreaRugItem(activeLayer);
                        const copy = duplicateRugItem(base, prev.rugs);
                        copy.name = `سجادة ${prev.rugs.length + 1}`;
                        return { ...prev, rugs: [...prev.rugs, copy], selectedRugId: copy.id };
                      }, true);
                      onActivateRugTool();
                    }}
                    className="flex items-center gap-1 rounded bg-[#10B981] px-2 py-1 text-[10px] font-bold text-[#080F1D] hover:brightness-105"
                  >
                    <Plus className="h-3 w-3" /> إضافة سجادة
                  </button>
                </div>

                <div className="space-y-1 max-h-36 overflow-y-auto fp-scroll">
                  {[...areaRugLayout.rugs]
                    .sort((a, b) => b.zIndex - a.zIndex)
                    .map((r, i) => {
                      const isSel = r.id === selectedRug?.id;
                      const effW = r.shape === 'round' || r.shape === 'square' ? r.lengthM : r.widthM;
                      return (
                        <div
                          key={r.id}
                          className={`flex items-center justify-between gap-1 rounded-lg border px-2 py-1 text-[10px] ${
                            isSel
                              ? 'border-[var(--fp-gold)] bg-amber-500/15'
                              : 'border-[var(--fp-border)] bg-[var(--fp-panel)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateAreaRugLayout((prev) => ({ ...prev, selectedRugId: r.id }), false)
                            }
                            className="flex-1 text-right truncate font-semibold"
                          >
                            <span className="font-num text-[var(--fp-gold)]">#{i + 1}</span> {r.name} ·{' '}
                            <span className="font-num text-[var(--fp-muted)]">
                              {effW.toFixed(2)}×{r.lengthM.toFixed(2)}m
                            </span>
                          </button>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              title="رفع طبقة"
                              onClick={() =>
                                onUpdateAreaRugLayout(
                                  (prev) => ({
                                    ...prev,
                                    rugs: prev.rugs.map((x) =>
                                      x.id === r.id ? { ...x, zIndex: x.zIndex + 1 } : x,
                                    ),
                                  }),
                                  true,
                                )
                              }
                              className="p-1 hover:text-[var(--fp-cyan)]"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title="تكرار"
                              onClick={() =>
                                onUpdateAreaRugLayout((prev) => {
                                  const dup = duplicateRugItem(r, prev.rugs);
                                  return { ...prev, rugs: [...prev.rugs, dup], selectedRugId: dup.id };
                                }, true)
                              }
                              className="p-1 hover:text-[var(--fp-gold)]"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              title={r.visible ? 'إخفاء' : 'إظهار'}
                              onClick={() =>
                                onUpdateAreaRugLayout(
                                  (prev) => ({
                                    ...prev,
                                    rugs: prev.rugs.map((x) =>
                                      x.id === r.id ? { ...x, visible: !x.visible } : x,
                                    ),
                                  }),
                                  true,
                                )
                              }
                              className="p-1 hover:text-white"
                            >
                              {r.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3 text-slate-500" />}
                            </button>
                            <button
                              type="button"
                              title="حذف"
                              disabled={areaRugLayout.rugs.length <= 1}
                              onClick={() =>
                                onUpdateAreaRugLayout((prev) => {
                                  const filtered = prev.rugs.filter((x) => x.id !== r.id);
                                  return {
                                    ...prev,
                                    rugs: filtered,
                                    selectedRugId:
                                      prev.selectedRugId === r.id ? (filtered[0]?.id ?? null) : prev.selectedRugId,
                                  };
                                }, true)
                              }
                              className="p-1 text-red-400 hover:text-red-300 disabled:opacity-30"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>

                {areaRugLayout.rugs.length >= 2 && (
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAreaRugLayout(
                          (prev) => ({ ...prev, rugs: prev.rugs.map((r) => centerRugInRoom(r)) }),
                          true,
                        )
                      }
                      className="rounded border border-[var(--fp-border)] py-1 text-[10px] hover:bg-slate-500/10"
                    >
                      توسيط الكل
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAreaRugLayout(
                          (prev) => ({ ...prev, rugs: distributeRugsEvenly(prev.rugs, 'horizontal') }),
                          true,
                        )
                      }
                      className="rounded border border-[var(--fp-border)] py-1 text-[10px] hover:bg-slate-500/10"
                    >
                      توزيع أفقي
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAreaRugLayout(
                          (prev) => ({ ...prev, rugs: distributeRugsEvenly(prev.rugs, 'vertical') }),
                          true,
                        )
                      }
                      className="rounded border border-[var(--fp-border)] py-1 text-[10px] hover:bg-slate-500/10"
                    >
                      توزيع عمودي
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* HALL AUTO-LAYOUT ENGINE PANEL */}
            {areaRugLayout.mode === 'hall' && (
              <div className="space-y-2 rounded-lg border border-[var(--fp-cyan)]/35 bg-[var(--fp-surface-alt)] p-2" data-testid="rug-hall-panel">
                <div className="text-[11px] font-bold text-[var(--fp-cyan)]">
                  محرك توزيع فرش القاعات والغرف الكبيرة
                </div>

                {/* FP13-02 Explicit Inherit Dimensions / Design Buttons */}
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  <button
                    type="button"
                    data-testid="hall-inherit-dims-btn"
                    onClick={() => {
                      onUpdateAreaRugLayout((prev) => {
                        const sourceRug =
                          prev.rugs.find((r) => r.id === prev.selectedRugId) ??
                          prev.rugs.find((r) => r.id === prev.hallConfig.inheritedFromRugId) ??
                          prev.rugs[0] ??
                          createDefaultAreaRugItem(activeLayer);
                        const nextHallCfg = inheritRugIntoHallConfig(prev.hallConfig, sourceRug, {
                          includeDimensions: true,
                          includeDesign: false,
                        });
                        const res = generateHallRugLayout(nextHallCfg, roomSpec, activeLayer, prev.rugs);
                        return {
                          ...prev,
                          hallConfig: nextHallCfg,
                          rugs: nextHallCfg.pattern === 'custom' ? prev.rugs : res.rugs,
                          selectedRugId: res.rugs[0]?.id ?? prev.selectedRugId,
                        };
                      }, true);
                    }}
                    className="rounded-lg border border-[var(--fp-gold)]/55 bg-amber-500/10 px-2 py-1 text-[10px] font-bold text-[var(--fp-gold)] hover:bg-amber-500/20"
                  >
                    استخدام مقاسات السجادة المحددة
                  </button>
                  <button
                    type="button"
                    data-testid="hall-apply-design-btn"
                    onClick={() => {
                      onUpdateAreaRugLayout((prev) => {
                        const sourceRug =
                          prev.rugs.find((r) => r.id === prev.selectedRugId) ??
                          prev.rugs.find((r) => r.id === prev.hallConfig.inheritedFromRugId) ??
                          prev.rugs[0] ??
                          createDefaultAreaRugItem(activeLayer);
                        const nextHallCfg = inheritRugIntoHallConfig(prev.hallConfig, sourceRug, {
                          includeDimensions: false,
                          includeDesign: true,
                        });
                        const res = generateHallRugLayout(nextHallCfg, roomSpec, activeLayer, prev.rugs);
                        return {
                          ...prev,
                          hallConfig: nextHallCfg,
                          rugs: nextHallCfg.pattern === 'custom'
                            ? prev.rugs.map((r) => ({
                                ...r,
                                catalogItemId: nextHallCfg.inheritedCatalogItemId ?? r.catalogItemId,
                                textureUrl: nextHallCfg.inheritedTextureUrl || r.textureUrl,
                                name: nextHallCfg.inheritedName ?? r.name,
                                rectifyQuad: nextHallCfg.inheritedRectifyQuad,
                                cropMargins: nextHallCfg.inheritedCropMargins,
                                naturalWidthPx: nextHallCfg.inheritedNaturalWidthPx ?? r.naturalWidthPx,
                                naturalHeightPx: nextHallCfg.inheritedNaturalHeightPx ?? r.naturalHeightPx,
                              }))
                            : res.rugs,
                          selectedRugId: res.rugs[0]?.id ?? prev.selectedRugId,
                        };
                      }, true);
                    }}
                    className="rounded-lg border border-[var(--fp-cyan)]/55 bg-sky-500/10 px-2 py-1 text-[10px] font-bold text-[var(--fp-cyan)] hover:bg-sky-500/20"
                  >
                    تطبيق التصميم المحدد على جميع القطع
                  </button>
                </div>

                <label className="block space-y-0.5">
                  <span className="text-[10px] text-[var(--fp-muted)]">نمط التوزيع الهندسي</span>
                  <select
                    data-testid="hall-pattern-select"
                    value={areaRugLayout.hallConfig.pattern}
                    onChange={(e) =>
                      applyHallConfigUpdate({ pattern: e.target.value as HallLayoutPattern }, true)
                    }
                    className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[11px] font-semibold"
                  >
                    <option value="grid">شبكة منتظمة بفواصل (Grid)</option>
                    <option value="full_coverage">تغطية متلاصقة بالقطع الكاملة (Full Coverage)</option>
                    <option value="center_aisle">ممر وسطي + صفوف يمين ويسار</option>
                    <option value="side_aisles">ممرات جانبية مع كتلة وسطية</option>
                    <option value="alternating">تناوب تصميمين (A / B)</option>
                    <option value="custom">توزيع يدوي مخصص</option>
                  </select>
                </label>

                <div className="grid grid-cols-3 gap-1.5">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[var(--fp-muted)]">عرض القطعة (m)</span>
                    <EnglishNumberInput
                      data-testid="hall-rug-width"
                      value={areaRugLayout.hallConfig.rugWidthM}
                      onValueChange={(raw) => {
                        const v = Number(raw);
                        if (raw !== '' && Number.isFinite(v) && v >= 0.3 && v <= 20) {
                          applyHallConfigUpdate({ rugWidthM: v });
                        }
                      }}
                      className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[11px] font-num"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[var(--fp-muted)]">طول القطعة (m)</span>
                    <EnglishNumberInput
                      data-testid="hall-rug-length"
                      value={areaRugLayout.hallConfig.rugLengthM}
                      onValueChange={(raw) => {
                        const v = Number(raw);
                        if (raw !== '' && Number.isFinite(v) && v >= 0.3 && v <= 20) {
                          applyHallConfigUpdate({ rugLengthM: v });
                        }
                      }}
                      className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[11px] font-num"
                    />
                  </label>
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-[var(--fp-muted)]">الاتجاه</span>
                    <div className="grid grid-cols-2 gap-1">
                      {([0, 90] as const).map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => applyHallConfigUpdate({ orientationDeg: deg }, true)}
                          className={`rounded border py-1 text-[10px] font-num font-bold ${
                            areaRugLayout.hallConfig.orientationDeg === deg
                              ? 'border-[var(--fp-gold)] bg-amber-500/20 text-[var(--fp-gold)]'
                              : 'border-[var(--fp-border)]'
                          }`}
                        >
                          {deg}°
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {areaRugLayout.hallConfig.pattern !== 'full_coverage' && (
                  <>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-[var(--fp-muted)]">فراغ أفقي (m)</span>
                        <EnglishNumberInput
                          data-testid="hall-gap-x"
                          value={areaRugLayout.hallConfig.gapX_M}
                          onValueChange={(raw) => {
                            const v = Number(raw);
                            if (raw !== '' && Number.isFinite(v) && v >= 0 && v <= 5) {
                              applyHallConfigUpdate({ gapX_M: v });
                            }
                          }}
                          className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[11px] font-num"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] text-[var(--fp-muted)]">فراغ عمودي (m)</span>
                        <EnglishNumberInput
                          data-testid="hall-gap-y"
                          value={areaRugLayout.hallConfig.gapY_M}
                          onValueChange={(raw) => {
                            const v = Number(raw);
                            if (raw !== '' && Number.isFinite(v) && v >= 0 && v <= 5) {
                              applyHallConfigUpdate({ gapY_M: v });
                            }
                          }}
                          className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[11px] font-num"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-4 gap-1">
                      {(
                        [
                          ['marginLeftM', 'يسار'],
                          ['marginRightM', 'يمين'],
                          ['marginBackM', 'خلفي'],
                          ['marginFrontM', 'أمامي'],
                        ] as const
                      ).map(([field, lbl]) => (
                        <label key={field} className="space-y-0.5">
                          <span className="text-[9px] text-[var(--fp-muted)]">هامش {lbl}</span>
                          <EnglishNumberInput
                            value={areaRugLayout.hallConfig[field]}
                            onValueChange={(raw) => {
                              const v = Number(raw);
                              if (raw !== '' && Number.isFinite(v) && v >= 0 && v <= 5) {
                                applyHallConfigUpdate({ [field]: v });
                              }
                            }}
                            className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-1.5 py-1 text-[10px] font-num"
                          />
                        </label>
                      ))}
                    </div>
                  </>
                )}

                {areaRugLayout.hallConfig.pattern === 'center_aisle' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--fp-muted)]">عرض الممر الوسطي (m)</span>
                      <EnglishNumberInput
                        value={areaRugLayout.hallConfig.centerAisleWidthM}
                        onValueChange={(raw) => {
                          const v = Number(raw);
                          if (raw !== '' && Number.isFinite(v) && v >= 0 && v <= 10) {
                            applyHallConfigUpdate({ centerAisleWidthM: v });
                          }
                        }}
                        className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[11px] font-num"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--fp-muted)]">ممر عرضي متقاطع (m)</span>
                      <EnglishNumberInput
                        value={areaRugLayout.hallConfig.crossAisleWidthM}
                        onValueChange={(raw) => {
                          const v = Number(raw);
                          if (raw !== '' && Number.isFinite(v) && v >= 0 && v <= 10) {
                            applyHallConfigUpdate({ crossAisleWidthM: v });
                          }
                        }}
                        className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[11px] font-num"
                      />
                    </label>
                  </div>
                )}

                {areaRugLayout.hallConfig.pattern === 'side_aisles' && (
                  <label className="block space-y-0.5">
                    <span className="text-[10px] text-[var(--fp-muted)]">عرض الممر الجانبي يميناً ويساراً (m)</span>
                    <EnglishNumberInput
                      value={areaRugLayout.hallConfig.sideAisleWidthM}
                      onValueChange={(raw) => {
                        const v = Number(raw);
                        if (raw !== '' && Number.isFinite(v) && v >= 0 && v <= 10) {
                          applyHallConfigUpdate({ sideAisleWidthM: v });
                        }
                      }}
                      className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[11px] font-num"
                    />
                  </label>
                )}

                {areaRugLayout.hallConfig.pattern === 'alternating' && (
                  <div className="space-y-1.5 rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2">
                    <span className="text-[10px] font-bold text-[var(--fp-gold)]">التصميم البديل (B) للتناوب</span>
                    <select
                      value={areaRugLayout.hallConfig.altCatalogItemId ?? ''}
                      onChange={(e) => {
                        const cat = catalog.find((c) => c.id === e.target.value);
                        if (cat) {
                          applyHallConfigUpdate(
                            {
                              altCatalogItemId: cat.id,
                              altTextureUrl: cat.textureUrl || cat.imageUrl,
                              altName: cat.name,
                            },
                            true,
                          );
                        }
                      }}
                      className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-2 py-1 text-[10px]"
                    >
                      <option value="">اختر من الكتالوج للتناوب...</option>
                      {catalog.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <label className="flex cursor-pointer items-center justify-center gap-1 rounded border border-dashed border-[var(--fp-border)] py-1 text-[10px] text-[var(--fp-cyan)] hover:bg-sky-500/10">
                      <Upload className="h-3 w-3" />
                      <span>أو رفع صورة للتصميم B</span>
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onUploadRugAltTexture} />
                    </label>
                  </div>
                )}

                {/* Exclusion zones (columns / stage) */}
                <div className="space-y-1.5 border-t border-[var(--fp-border)] pt-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[var(--fp-muted)]">
                      الأعمدة / المناطق المستبعدة ({formatIntEn(areaRugLayout.hallConfig.exclusionZones.length)})
                    </span>
                    <button
                      type="button"
                      data-testid="hall-add-exclusion-btn"
                      onClick={() =>
                        applyHallConfigUpdate(
                          {
                            exclusionZones: [
                              ...areaRugLayout.hallConfig.exclusionZones,
                              {
                                id: uid('excl'),
                                label: `عمود ${areaRugLayout.hallConfig.exclusionZones.length + 1}`,
                                xNorm: 0.5,
                                yNorm: 0.5,
                                widthM: 1.0,
                                lengthM: 1.0,
                              },
                            ],
                          },
                          true,
                        )
                      }
                      className="rounded border border-red-400/50 bg-red-500/10 px-2 py-0.5 text-[10px] font-bold text-red-300"
                    >
                      + إضافة عائق
                    </button>
                  </div>
                  {areaRugLayout.hallConfig.exclusionZones.map((z) => (
                    <div key={z.id} className="grid grid-cols-5 gap-1 items-center rounded border border-red-500/30 bg-[var(--fp-panel)] p-1 text-[9px]">
                      <input
                        type="text"
                        value={z.label}
                        onChange={(e) =>
                          applyHallConfigUpdate({
                            exclusionZones: areaRugLayout.hallConfig.exclusionZones.map((x) =>
                              x.id === z.id ? { ...x, label: e.target.value } : x,
                            ),
                          })
                        }
                        className="rounded border border-[var(--fp-border)] bg-transparent px-1 py-0.5"
                      />
                      <EnglishNumberInput
                        value={z.widthM}
                        title="عرض العائق m"
                        onValueChange={(raw) => {
                          const v = Number(raw);
                          if (raw !== '' && v > 0) {
                            applyHallConfigUpdate({
                              exclusionZones: areaRugLayout.hallConfig.exclusionZones.map((x) =>
                                x.id === z.id ? { ...x, widthM: v } : x,
                              ),
                            });
                          }
                        }}
                        className="rounded border border-[var(--fp-border)] bg-transparent px-1 py-0.5 font-num"
                      />
                      <EnglishNumberInput
                        value={z.lengthM}
                        title="طول العائق m"
                        onValueChange={(raw) => {
                          const v = Number(raw);
                          if (raw !== '' && v > 0) {
                            applyHallConfigUpdate({
                              exclusionZones: areaRugLayout.hallConfig.exclusionZones.map((x) =>
                                x.id === z.id ? { ...x, lengthM: v } : x,
                              ),
                            });
                          }
                        }}
                        className="rounded border border-[var(--fp-border)] bg-transparent px-1 py-0.5 font-num"
                      />
                      <EnglishNumberInput
                        value={Math.round(z.xNorm * 100)}
                        title="موضع X %"
                        onValueChange={(raw) => {
                          const v = Number(raw);
                          if (raw !== '' && v >= 5 && v <= 95) {
                            applyHallConfigUpdate({
                              exclusionZones: areaRugLayout.hallConfig.exclusionZones.map((x) =>
                                x.id === z.id ? { ...x, xNorm: v / 100 } : x,
                              ),
                            });
                          }
                        }}
                        className="rounded border border-[var(--fp-border)] bg-transparent px-1 py-0.5 font-num"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          applyHallConfigUpdate(
                            {
                              exclusionZones: areaRugLayout.hallConfig.exclusionZones.filter((x) => x.id !== z.id),
                            },
                            true,
                          )
                        }
                        className="grid place-items-center text-red-400 hover:text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* 0° vs 90° Live Comparison */}
                {hallComparison && (
                  <div className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2 space-y-1.5" data-testid="hall-orientation-compare">
                    <div className="text-[10px] font-bold text-[var(--fp-gold)]">
                      مقارنة اتجاه الفرش (0° مقابل 90°)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        [0, hallComparison.deg0],
                        [90, hallComparison.deg90],
                      ] as const).map(([deg, res]) => {
                        const isRec = hallComparison.recommendedDeg === deg;
                        const isCurr = areaRugLayout.hallConfig.orientationDeg === deg;
                        return (
                          <button
                            key={deg}
                            type="button"
                            onClick={() => applyHallConfigUpdate({ orientationDeg: deg }, true)}
                            className={`rounded border p-1.5 text-right text-[10px] transition-colors ${
                              isCurr
                                ? 'border-[var(--fp-gold)] bg-amber-500/15'
                                : 'border-[var(--fp-border)] hover:border-[var(--fp-cyan)]'
                            }`}
                          >
                            <div className="flex items-center justify-between font-bold">
                              <span className="font-num">{deg}°</span>
                              {isRec && <span className="text-[#10B981]">الأفضل</span>}
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-1 text-[var(--fp-muted)]">
                              <span className="font-num whitespace-nowrap">{formatIntEn(res.totalPieces)} قطعة</span>
                              <span dir="ltr" className="font-num whitespace-nowrap text-[var(--fp-text)]">{res.coveragePct.toFixed(1)}%</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {hallPreviewResult && hallPreviewResult.warnings.length > 0 && (
                  <div className="flex items-start gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/10 p-2 text-[10px] text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{hallPreviewResult.warnings[0]}</span>
                  </div>
                )}

                <button
                  type="button"
                  data-testid="hall-generate-btn"
                  onClick={() => applyHallConfigUpdate({}, true)}
                  className="w-full rounded-lg bg-[#38BDF8] py-1.5 text-[11px] font-extrabold text-[#080F1D] hover:brightness-105"
                >
                  تطبيق وتحديث توزيع القاعة ({formatIntEn(hallPreviewResult?.totalPieces ?? 0)} قطعة)
                </button>
              </div>
            )}

            {/* SELECTED RUG METRIC SIZING, SHAPE, POSITION, ROTATION & REALISM */}
            {selectedRug && (
              <div className="space-y-2 border-t border-[var(--fp-border)] pt-2">
                <label className="block space-y-0.5">
                  <span className="text-[10px] text-[var(--fp-muted)]">مقاسات سجاد قياسية (اختيار سريع)</span>
                  <select
                    value=""
                    onChange={(e) => {
                      const preset = STANDARD_RUG_PRESETS.find((p) => p.id === e.target.value);
                      if (!preset) return;
                      updateSelectedRug(
                        (r) => ({
                          ...r,
                          shape: preset.shape,
                          widthM: preset.widthM,
                          lengthM: preset.lengthM,
                        }),
                        true,
                      );
                    }}
                    className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-2 py-1 text-[11px]"
                  >
                    <option value="">اختر مقاساً قياسياً أو عدّل يدوياً أدناه...</option>
                    {STANDARD_RUG_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-3 gap-1">
                  {([
                    ['rect', 'مستطيلة'],
                    ['square', 'مربعة'],
                    ['round', 'دائرية'],
                    ['oval', 'بيضاوية'],
                    ['runner', 'مشاية'],
                    ['free_alpha', 'شفافة PNG'],
                  ] as [AreaRugShape, string][]).map(([sh, label]) => (
                    <button
                      key={sh}
                      type="button"
                      onClick={() =>
                        updateSelectedRug(
                          (r) => ({
                            ...r,
                            shape: sh,
                            widthM: sh === 'round' || sh === 'square' ? r.lengthM : r.widthM,
                          }),
                          true,
                        )
                      }
                      className={`rounded border py-1 text-[10px] font-semibold ${
                        selectedRug.shape === sh
                          ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                          : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Exact Unconstrained Metric Dimensions */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[var(--fp-muted)]">الأبعاد الواقعية (بدون قص للنقشة)</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedRug((r) => ({ ...r, aspectLocked: !r.aspectLocked }), true)
                      }
                      className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                        selectedRug.aspectLocked
                          ? 'border-[var(--fp-gold)] text-[var(--fp-gold)]'
                          : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                      }`}
                    >
                      {selectedRug.aspectLocked ? <Lock className="h-2.5 w-2.5" /> : <Unlock className="h-2.5 w-2.5" />}
                      <span>{selectedRug.aspectLocked ? 'نسبة مقفلة' : 'أبعاد حرة'}</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--fp-muted)]">
                        {selectedRug.shape === 'round' ? 'القطر (m)' : 'العرض (m)'}
                      </span>
                      <EnglishNumberInput
                        data-testid="rug-width-m"
                        value={selectedRug.shape === 'round' || selectedRug.shape === 'square' ? selectedRug.lengthM : selectedRug.widthM}
                        onValueChange={(raw) => {
                          const v = Number(raw);
                          if (raw === '' || !Number.isFinite(v) || v < 0.2 || v > 50) return;
                          updateSelectedRug((r) => {
                            if (r.shape === 'round' || r.shape === 'square') {
                              return { ...r, widthM: v, lengthM: v };
                            }
                            const ratio = r.widthM > 0 ? r.lengthM / r.widthM : 1;
                            const nextL = r.aspectLocked ? Number(Math.max(0.2, v * ratio).toFixed(2)) : r.lengthM;
                            return { ...r, widthM: v, lengthM: nextL };
                          });
                        }}
                        className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-2 py-1 text-[11px] font-num"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[var(--fp-muted)]">الطول (m)</span>
                      <EnglishNumberInput
                        data-testid="rug-length-m"
                        value={selectedRug.lengthM}
                        onValueChange={(raw) => {
                          const v = Number(raw);
                          if (raw === '' || !Number.isFinite(v) || v < 0.2 || v > 50) return;
                          updateSelectedRug((r) => {
                            if (r.shape === 'round' || r.shape === 'square') {
                              return { ...r, widthM: v, lengthM: v };
                            }
                            const ratio = r.lengthM > 0 ? r.widthM / r.lengthM : 1;
                            const nextW = r.aspectLocked ? Number(Math.max(0.2, v * ratio).toFixed(2)) : r.widthM;
                            return { ...r, lengthM: v, widthM: nextW };
                          });
                        }}
                        className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-2 py-1 text-[11px] font-num"
                      />
                    </label>
                  </div>
                </div>

                {/* Live Room Fit & Obstacle Alert */}
                {(() => {
                  const bounds = checkRugInsideFloorAndClear(
                    selectedRug,
                    roomSpec,
                    areaRugLayout.hallConfig.exclusionZones,
                  );
                  if (!bounds.exceedsRoom && !bounds.intersectsExclusion) return null;
                  return (
                    <div
                      data-testid="rug-overflow-warning"
                      className="flex items-start gap-1.5 rounded-lg border border-red-500/45 bg-red-500/12 p-2 text-[10px] text-red-300"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>
                        {bounds.exceedsRoom
                          ? 'مقاس السجادة أو موضعها يتجاوز حدود الغرفة الحالية — سيُحتسب المساحة الفعلية للسجادة، وتظهر حواف التجاوز خارج الجدران في المخطط.'
                          : 'السجادة تتداخل مع منطقة عمود/عائق مستبعدة.'}
                      </span>
                    </div>
                  );
                })()}

                {/* Alignment + Continuous Rotation */}
                <div className="space-y-1.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-2">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="flex items-center gap-1 font-bold text-[var(--fp-cyan)]">
                      <Compass className="h-3 w-3" /> الموضع والتدوير الحر
                    </span>
                    <span className="font-num font-bold">{Math.round(selectedRug.rotationDeg)}°</span>
                  </div>
                  <input
                    type="range"
                    data-testid="rug-rotation-slider"
                    min="-180"
                    max="180"
                    step="1"
                    disabled={selectedRug.locked}
                    value={Math.max(-180, Math.min(180, Math.round(selectedRug.rotationDeg)))}
                    onChange={(e) =>
                      updateSelectedRug((r) => ({ ...r, rotationDeg: Number(e.target.value) }))
                    }
                    className="w-full accent-[#F5C451]"
                  />
                  <div className="flex flex-wrap gap-1">
                    {RUG_ROTATION_PRESETS.map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => updateSelectedRug((r) => ({ ...r, rotationDeg: deg === 360 ? 0 : deg }), true)}
                        className="rounded border border-[var(--fp-border)] px-1.5 py-0.5 text-[9px] font-num hover:border-[var(--fp-gold)]"
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1 pt-1">
                    <button
                      type="button"
                      onClick={() => updateSelectedRug((r) => centerRugInRoom(r), true)}
                      className="rounded border border-[var(--fp-border)] py-1 text-[10px] font-semibold hover:bg-slate-500/10"
                    >
                      توسيط
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedRug(
                          (r) => alignRugInRoom(r, 'left', studio.roomWidthM, studio.roomLengthM),
                          true,
                        )
                      }
                      className="rounded border border-[var(--fp-border)] py-1 text-[10px] hover:bg-slate-500/10"
                    >
                      محاذاة يسار
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedRug(
                          (r) => alignRugInRoom(r, 'right', studio.roomWidthM, studio.roomLengthM),
                          true,
                        )
                      }
                      className="rounded border border-[var(--fp-border)] py-1 text-[10px] hover:bg-slate-500/10"
                    >
                      محاذاة يمين
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedRug((r) => ({
                          ...r,
                          perspectiveMode: r.perspectiveMode === 'free_quad' ? 'floor_aligned' : 'free_quad',
                        }), true)
                      }
                      className={`col-span-2 rounded border py-1 text-[10px] font-semibold ${
                        selectedRug.perspectiveMode === 'free_quad'
                          ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                          : 'border-[var(--fp-border)]'
                      }`}
                    >
                      {selectedRug.perspectiveMode === 'free_quad'
                        ? 'المنظور: زوايا حرة (4 نقاط)'
                        : 'المنظور: مطابقة تلقائية للأرضية'}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSelectedRug((r) => resetRugTransform(r), true)}
                      className="rounded border border-[var(--fp-border)] py-1 text-[10px] hover:bg-slate-500/10"
                    >
                      تصفير التحويل
                    </button>
                  </div>
                </div>

                {/* Realism & Pricing */}
                <div className="space-y-1.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedRug.neutralColorPreview}
                        onChange={(e) =>
                          updateSelectedRug((r) => ({ ...r, neutralColorPreview: e.target.checked }), true)
                        }
                        className="accent-[#38BDF8]"
                      />
                      <span>عرض اللون الأصلي المحايد (بدون تلوين الغرفة)</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedRug.fringeEnabled}
                        onChange={(e) =>
                          updateSelectedRug((r) => ({ ...r, fringeEnabled: e.target.checked }), true)
                        }
                        className="accent-[#F5C451]"
                      />
                      <span>شراشيب جانبية</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="space-y-0.5">
                      <div className="flex justify-between text-[9px] text-[var(--fp-muted)]">
                        <span>ظل التلامس</span>
                        <span className="font-num">{Math.round(selectedRug.shadowIntensity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={Math.round(selectedRug.shadowIntensity * 100)}
                        onChange={(e) =>
                          updateSelectedRug((r) => ({ ...r, shadowIntensity: Number(e.target.value) / 100 }))
                        }
                        className="w-full accent-[#F5C451]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <div className="flex justify-between text-[9px] text-[var(--fp-muted)]">
                        <span>سماكة الوبرة</span>
                        <span className="font-num">{selectedRug.thicknessMm} mm</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="30"
                        value={selectedRug.thicknessMm}
                        onChange={(e) =>
                          updateSelectedRug((r) => ({ ...r, thicknessMm: Number(e.target.value) }))
                        }
                        className="w-full accent-[#38BDF8]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[var(--fp-border)]">
                    <label className="space-y-0.5">
                      <span className="text-[9px] text-[var(--fp-muted)]">نظام تسعير السجادة</span>
                      <select
                        value={selectedRug.pricingMode ?? 'per_m2'}
                        onChange={(e) =>
                          updateSelectedRug(
                            (r) => ({ ...r, pricingMode: e.target.value as 'per_m2' | 'per_piece' }),
                            true,
                          )
                        }
                        className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-1.5 py-1 text-[10px]"
                      >
                        <option value="per_m2">بالمتر المربع (m²)</option>
                        <option value="per_piece">بالقطعة الجاهزة</option>
                      </select>
                    </label>
                    {(selectedRug.pricingMode ?? 'per_m2') === 'per_piece' ? (
                      <label className="space-y-0.5">
                        <span className="text-[9px] text-[var(--fp-muted)]">سعر القطعة (SAR)</span>
                        <EnglishNumberInput
                          value={selectedRug.piecePrice ?? 0}
                          onValueChange={(raw) => {
                            const v = Number(raw);
                            if (raw !== '' && Number.isFinite(v) && v >= 0) {
                              updateSelectedRug((r) => ({ ...r, piecePrice: v }));
                            }
                          }}
                          className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-1.5 py-1 text-[10px] font-num"
                        />
                      </label>
                    ) : (
                      <div className="flex flex-col justify-end text-[10px] text-[var(--fp-muted)] pb-1">
                        <span>مساحة القطعة:</span>
                        <span className="font-num font-bold text-[var(--fp-gold)]">
                          {formatArea(
                            computeRugSingleAreaM2(selectedRug.shape, selectedRug.lengthM, selectedRug.widthM),
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Live Studio Coverage Union Summary */}
            <div
              data-testid="rug-studio-coverage-card"
              className="rounded-lg border border-cyan-500/30 bg-slate-950/60 p-2 text-[10px] space-y-1"
            >
              <div className="flex justify-between">
                <span className="text-[var(--fp-muted)]">القطع / المساحة المباعة</span>
                <span className="font-num font-bold text-[var(--fp-gold)]">
                  {formatIntEn(rugStats.totalPieces)} قطعة · {formatArea(rugStats.soldAreaM2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--fp-muted)]">المساحة المغطاة من الأرضية (بدون تكرار)</span>
                <span className="font-num font-bold text-[var(--fp-cyan)]">
                  {formatArea(rugStats.coveredUnionAreaM2)} ({rugStats.coveragePct.toFixed(1)}%)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--fp-muted)]">المساحة المتبقية ({formatArea(rugStats.roomNetAreaM2)} مرجع)</span>
                <span className="font-num font-semibold text-slate-300">
                  {formatArea(rugStats.remainingAreaM2)}
                </span>
              </div>
              {rugStats.hasOverlap && (
                <div className="text-[9.5px] text-amber-300 font-semibold">
                  ملاحظة: يوجد تداخل بين القطع بمقدار <span className="font-num">{formatArea(rugStats.overlapAreaM2)}</span> (لا يُحتسب مرتين في التغطية).
                </div>
              )}
            </div>
          </div>
        )}

        {activeLayer.layingMode === 'mosque_rows' && (
          <div className="space-y-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2">
            <div className="grid grid-cols-3 gap-1">
              {[1.2, 1.25, 1.3].map((rw) => (
                <button
                  key={rw}
                  type="button"
                  onClick={() => onUpdateLayer({ mosqueRowWidthM: rw }, true)}
                  className={`rounded border py-1 text-[10px] font-num font-semibold ${
                    (activeLayer.mosqueRowWidthM ?? 1.25) === rw
                      ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                      : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                  }`}
                >
                  {rw.toFixed(2)}m
                </button>
              ))}
            </div>
            <label className="block space-y-1">
              <div className="flex justify-between text-[10px]">
                <span className="text-[var(--fp-muted)]">زاوية اتجاه القبلة</span>
                <span className="font-num">{Math.round(activeLayer.qiblaAngleDeg ?? 0)}°</span>
              </div>
              <input
                type="range"
                min="-45"
                max="45"
                step="1"
                value={Math.round(activeLayer.qiblaAngleDeg ?? 0)}
                onChange={(e) => onUpdateLayer({ qiblaAngleDeg: Number(e.target.value) })}
                className="w-full accent-[#F5C451]"
              />
            </label>
          </div>
        )}

        {activeLayer.layingMode === 'tiles_grid' && (
          <div className="space-y-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2">
            <select
              value={activeLayer.tilePattern ?? 'quarter_turn'}
              onChange={(e) => onUpdateLayer({ tilePattern: e.target.value as MaterialLayerConfig['tilePattern'] }, true)}
              className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-2 py-1 text-[11px] font-semibold"
            >
              <option value="monolithic">متوازي (Monolithic)</option>
              <option value="quarter_turn">ربع دورة (Quarter-Turn)</option>
              <option value="ashlar">متداخل (Ashlar)</option>
              <option value="brick">طوب (Brick 50%)</option>
              <option value="herringbone">هرنغبون (Herringbone)</option>
            </select>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="space-y-0.5">
                <span className="text-[10px] text-[var(--fp-muted)]">طول البلاطة (m)</span>
                <EnglishNumberInput
                  value={activeLayer.tileSizeM}
                  onValueChange={(raw) => {
                    const v = Number(raw);
                    if (raw !== '' && Number.isFinite(v) && v >= 0.2) onUpdateLayer({ tileSizeM: v });
                  }}
                  className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-2 py-1 text-[11px] font-num"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[10px] text-[var(--fp-muted)]">عرض البلاطة (m)</span>
                <EnglishNumberInput
                  value={activeLayer.tileWidthM ?? activeLayer.tileSizeM}
                  onValueChange={(raw) => {
                    const v = Number(raw);
                    if (raw !== '' && Number.isFinite(v) && v >= 0.2) onUpdateLayer({ tileWidthM: v });
                  }}
                  className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-2 py-1 text-[11px] font-num"
                />
              </label>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          {catalog.slice(0, 8).map((item) => {
            const active = activeLayer.catalogItemId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onApplyCatalog(item)}
                className={`overflow-hidden rounded-lg border text-right transition-colors ${
                  active
                    ? 'border-[var(--fp-gold)] ring-1 ring-[var(--fp-gold)]/40'
                    : 'border-[var(--fp-border)] hover:border-[var(--fp-cyan)]'
                }`}
              >
                <img
                  src={item.textureUrl || item.imageUrl}
                  alt={item.name}
                  className="h-12 w-full object-cover"
                  referrerPolicy="no-referrer"
                />
                <div className="px-1.5 py-1 bg-[var(--fp-surface-alt)]">
                  <div className="text-[11px] font-semibold truncate">{item.name}</div>
                  <div className="text-[10px] text-[var(--fp-muted)] truncate">
                    {item.category} · <span className="font-num">{item.pricePerM2}</span> SAR
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-1.5 pt-1 border-t border-[var(--fp-border)]">
          <label
            data-testid="studio-upload-texture-btn"
            className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--fp-border)] py-2 px-3 text-[11px] font-semibold text-[var(--fp-cyan)] hover:bg-sky-500/10"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>
              {isNonLegacyAreaRug
                ? 'رفع صورة سجادة كاملة (PNG / JPG / WebP)'
                : 'رفع صورة خامة مخصصة (PNG / JPG / WebP)'}
            </span>
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onUploadCustomTexture} />
          </label>
          {!isNonLegacyAreaRug && !isPlainCarpet && (
            <button
              type="button"
              data-testid="studio-flat-repeat-preview-btn"
              onClick={onOpenRepeatPreview}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-gold)]/55 bg-amber-500/10 py-1.5 text-[11px] font-bold text-[var(--fp-gold)] hover:bg-amber-500/20"
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              <span>معاينة التكرار 3×3 والقص</span>
            </button>
          )}
        </div>

        {activeLayer.layingMode !== 'blank' && paletteSourceUrl && (
          <CarpetPalettePanel
            activeLayer={activeLayer}
            sourceTextureUrl={paletteSourceUrl}
            sourceImage={paletteSourceImage}
            targetLabel={paletteTargetLabel}
            onUpdatePalette={onUpdatePalette}
            onSaveToCatalog={onSavePaletteToCatalog}
            onSendToGallery={onSendPaletteToGallery}
            onNotify={onNotify}
          />
        )}
      </AccordionGroup>

      {/* 3. Floor Boundary & Mask */}
      <AccordionGroup
        id="boundary"
        title={tr('حدود الأرضية والحجب')}
        meta={`${studio.floorPoly.length} نقطة`}
        open={openGroups.boundary}
        onToggle={toggleGroup}
      >
        <p className="text-[11px] text-[var(--fp-muted)] leading-relaxed">
          يتمدد فرش «جدار إلى جدار» تلقائياً ليملأ كامل حدود الأرضية دون فراغات. انقر على أي علامة (+) على الأضلاع لإضافة زاوية جديدة.
        </p>
        <button
          type="button"
          onClick={onCoverFullFloor}
          data-testid="cover-full-floor-btn"
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-gold)]/70 bg-amber-500/15 py-2 text-xs font-bold text-[var(--fp-gold)] hover:bg-amber-500/25"
        >
          تغطية كامل الأرضية (جدار إلى جدار)
        </button>
        {isTracingPoly ? (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onFinishTracingPoly}
              className="rounded-lg bg-[#10B981] py-1.5 text-[11px] font-bold text-[#080F1D]"
            >
              إنهاء وتطبيق ({tracingPointsCount})
            </button>
            <button
              type="button"
              onClick={onCancelTracingPoly}
              className="rounded-lg border border-[var(--fp-border)] py-1.5 text-[11px] font-semibold hover:bg-slate-500/10"
            >
              إلغاء الرسم
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onStartTracingPoly}
            data-testid="start-trace-poly-btn"
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-cyan)]/50 bg-sky-500/10 py-1.5 text-[11px] font-semibold text-[var(--fp-cyan)] hover:bg-sky-500/20"
          >
            تحديد الأرضية بالنقر (رسم جديد)
          </button>
        )}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onAddPolyPoint}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border)] py-1.5 font-semibold hover:bg-slate-500/10"
          >
            <Plus className="h-3.5 w-3.5" /> إضافة نقطة
          </button>
          <button
            type="button"
            onClick={onRemovePolyPoint}
            className="flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border)] py-1.5 font-semibold hover:bg-slate-500/10"
          >
            <Trash2 className="h-3.5 w-3.5" /> حذف آخر نقطة
          </button>
        </div>
        <button
          type="button"
          onClick={onResetFloor}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-border)] py-1.5 font-semibold hover:bg-slate-500/10"
        >
          <RotateCcw className="h-3.5 w-3.5" /> إعادة ضبط حدود المشهد
        </button>
        <div className="pt-2 border-t border-[var(--fp-border)] space-y-2">
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--fp-border)] py-2 px-3 text-[11px] font-semibold text-[var(--fp-cyan)] hover:bg-sky-500/10">
            <Upload className="h-3.5 w-3.5" />
            <span>رفع قناع حجب الأثاث الأمامي (PNG)</span>
            <input type="file" accept="image/png,image/webp" className="hidden" onChange={onUploadMaskImage} />
          </label>
          {studio.maskUrl && (
            <button
              type="button"
              onClick={onClearMask}
              className="w-full rounded-lg border border-red-500/40 py-1.5 text-[11px] font-semibold text-red-400 hover:bg-red-500/10"
            >
              إزالة قناع الحجب
            </button>
          )}
        </div>
      </AccordionGroup>

      {/* 4. Furniture & Layers */}
      <AccordionGroup
        id="furniture"
        title={tr('الأثاث والطبقات')}
        meta={`${furnitureAssets.length} عنصر`}
        open={openGroups.furniture}
        onToggle={toggleGroup}
      >
        <div className="flex flex-wrap gap-1">
          {furnCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFurnFilter(cat)}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                furnFilter === cat
                  ? 'bg-[#0E7490] text-white'
                  : 'bg-[var(--fp-surface-alt)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1.5 max-h-52 overflow-y-auto fp-scroll pl-0.5">
          {visibleFurniture.map((asset) => (
            <button
              key={asset.id}
              type="button"
              onClick={() => onAddFurniture(asset)}
              className="flex flex-col items-center gap-1 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] p-1.5 hover:border-[var(--fp-gold)] transition-colors"
              title={`إضافة ${asset.name}`}
            >
              <img
                src={asset.imageUrl}
                alt={asset.name}
                className="h-11 w-full object-contain"
                referrerPolicy="no-referrer"
              />
              <span className="w-full truncate text-center text-[10px] font-medium">
                {asset.name}
              </span>
            </button>
          ))}
        </div>

        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--fp-border)] py-2 px-3 text-[11px] font-semibold text-[var(--fp-cyan)] hover:bg-sky-500/10">
          <Upload className="h-3.5 w-3.5" />
          <span>رفع قطعة أثاث شفافة (PNG / WebP)</span>
          <input type="file" accept="image/png,image/webp,image/svg+xml" className="hidden" onChange={onUploadFurniturePng} />
        </label>

        {studio.props.length > 0 && (
          <div className="space-y-2 border-t border-[var(--fp-border)] pt-2">
            <div className="text-[11px] font-semibold text-[var(--fp-muted)]">
              الطبقات المضافة ({studio.props.length})
            </div>
            <div className="space-y-1 max-h-28 overflow-y-auto fp-scroll">
              {[...studio.props]
                .sort((a, b) => b.zIndex - a.zIndex)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectProp(p.id)}
                    className={`flex w-full items-center justify-between rounded-lg border px-2 py-1 text-[11px] ${
                      studio.selectedPropId === p.id
                        ? 'border-[var(--fp-gold)] bg-amber-500/10 font-bold'
                        : 'border-[var(--fp-border)]'
                    }`}
                  >
                    <span className="truncate">{p.name}</span>
                    <span className="text-[10px] text-[var(--fp-muted)]">{p.locked ? 'مقفول' : `طبقة ${p.zIndex}`}</span>
                  </button>
                ))}
            </div>

            {selectedProp && (
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-4 gap-1">
                  <button type="button" onClick={() => onTransformProp('flip')} title="قلب أفقي" className="grid h-8 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10"><FlipHorizontal2 className="h-3.5 w-3.5" /></button>
                  <button type="button" onClick={() => onTransformProp('front')} title="تقديم طبقة" className="grid h-8 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10"><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button type="button" onClick={() => onTransformProp('back')} title="تأخير طبقة" className="grid h-8 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10"><ArrowDown className="h-3.5 w-3.5" /></button>
                  <button type="button" onClick={() => onTransformProp('duplicate')} title="نسخ" className="grid h-8 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10"><Copy className="h-3.5 w-3.5" /></button>
                  <button type="button" onClick={() => onTransformProp('scaleUp')} className="h-8 rounded border border-[var(--fp-border)] font-num font-bold hover:bg-slate-500/10">+</button>
                  <button type="button" onClick={() => onTransformProp('scaleDown')} className="h-8 rounded border border-[var(--fp-border)] font-num font-bold hover:bg-slate-500/10">-</button>
                  <button type="button" onClick={() => onTransformProp('lock')} title={selectedProp.locked ? 'فك القفل' : 'قفل'} className="grid h-8 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10">
                    {selectedProp.locked ? <Lock className="h-3.5 w-3.5 text-[var(--fp-gold)]" /> : <Unlock className="h-3.5 w-3.5" />}
                  </button>
                  <button type="button" onClick={() => onTransformProp('delete')} title="حذف القطعة" className="grid h-8 place-items-center rounded border border-red-500/40 text-red-400 hover:bg-red-500/10"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
                <button
                  type="button"
                  onClick={() => onTransformProp('flip')}
                  data-testid="prop-flip-btn"
                  disabled={selectedProp.locked}
                  className={`flex w-full items-center justify-center gap-2 rounded-lg border py-1.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                    selectedProp.flipX
                      ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                      : 'border-[var(--fp-border)] bg-[var(--fp-surface-alt)] hover:border-[var(--fp-cyan)]'
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  <span>{selectedProp.flipX ? 'الاتجاه: معكوس (يمين ↔ يسار)' : 'عكس سريع (يمين ↔ يسار)'}</span>
                </button>
                <div className="space-y-1.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--fp-muted)]">التفاف حر (تمثيل 2D يسار ↔ يمين)</span>
                    <span className="font-num font-bold text-[var(--fp-gold)]" data-testid="prop-yaw-readout">
                      {Math.round(selectedProp.yawDeg ?? 0)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min="-60"
                    max="60"
                    step="1"
                    disabled={selectedProp.locked}
                    data-testid="prop-yaw-slider"
                    value={Math.max(-60, Math.min(60, Math.round(selectedProp.yawDeg ?? 0)))}
                    onChange={(e) => onUpdateSelectedProp({ yawDeg: Number(e.target.value) })}
                    className="w-full accent-[#F5C451]"
                  />
                  <div className="flex justify-between text-[10px] text-[var(--fp-muted)]">
                    <span>يسار</span>
                    <button
                      type="button"
                      disabled={selectedProp.locked}
                      onClick={() => onUpdateSelectedProp({ yawDeg: 0 })}
                      className="text-[var(--fp-cyan)] hover:underline disabled:opacity-50"
                    >
                      مواجهة 0°
                    </button>
                    <span>يمين</span>
                  </div>
                </div>
                <div className="space-y-1.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--fp-muted)]">تدوير حر حول المحور (360°)</span>
                    <span className="font-num font-bold text-[var(--fp-cyan)]" data-testid="prop-rotation-readout">
                      {Math.round(selectedProp.rotation)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min="-180"
                    max="180"
                    step="1"
                    disabled={selectedProp.locked}
                    data-testid="prop-rotation-slider"
                    value={Math.max(-180, Math.min(180, Math.round(selectedProp.rotation)))}
                    onChange={(e) => onUpdateSelectedProp({ rotation: Number(e.target.value) })}
                    className="w-full accent-[#38BDF8]"
                  />
                  <p className="text-[10px] text-[var(--fp-muted)] leading-snug">
                    يمكنك أيضًا سحب المقبض الذهبي (↻) أعلى القطعة على اللوحة للتدوير الحر، أو المربع الأزرق لتغيير الحجم.
                  </p>
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      disabled={selectedProp.locked}
                      onClick={() => onTransformProp('rotLeft')}
                      className="rounded border border-[var(--fp-border)] py-1 text-[10px] font-semibold hover:bg-slate-500/10 disabled:opacity-50"
                    >
                      يسار -15°
                    </button>
                    <button
                      type="button"
                      disabled={selectedProp.locked}
                      onClick={() => onTransformProp('resetRot')}
                      className="rounded border border-[var(--fp-border)] py-1 text-[10px] font-semibold hover:bg-slate-500/10 disabled:opacity-50"
                    >
                      تصفير 0°
                    </button>
                    <button
                      type="button"
                      disabled={selectedProp.locked}
                      onClick={() => onTransformProp('rotRight')}
                      className="rounded border border-[var(--fp-border)] py-1 text-[10px] font-semibold hover:bg-slate-500/10 disabled:opacity-50"
                    >
                      يمين +15°
                    </button>
                  </div>
                </div>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[var(--fp-muted)]">الظل الأرضي</span>
                    <span className="font-num">{Math.round(selectedProp.shadow * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={Math.round(selectedProp.shadow * 100)}
                    onChange={(e) => onUpdateSelectedProp({ shadow: Number(e.target.value) / 100 })}
                    className="w-full accent-[#F5C451]"
                  />
                </label>
              </div>
            )}
          </div>
        )}
      </AccordionGroup>

      {/* 5. Perspective & Scale */}
      <AccordionGroup
        id="perspective"
        title={tr('المنظور والمقياس')}
        meta={`${activeLayer.tileSizeM.toFixed(1)}m`}
        open={openGroups.perspective}
        onToggle={toggleGroup}
      >
        <p className="text-[11px] text-[var(--fp-muted)]">
          تضبط شبكة المنظور (8 مقابض) ميلان وحجم النقشة فقط، بينما يتمدد فرش «جدار إلى جدار» تلقائياً ليغطي كامل حدود الأرضية.
        </p>
        <button
          type="button"
          onClick={onFitQuadToFloor}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-cyan)]/50 bg-sky-500/10 py-1.5 text-[11px] font-semibold text-[var(--fp-cyan)] hover:bg-sky-500/20"
        >
          مواءمة المنظور مع حدود الأرضية
        </button>

        {!isNonLegacyAreaRug && !isPlainCarpet && (() => {
          const repLenCm = Math.round((activeLayer.repeatLengthCm ?? activeLayer.tileSizeM * 100) * 10) / 10;
          const repWidCm = Math.round((activeLayer.repeatWidthCm ?? (activeLayer.tileWidthM ?? activeLayer.tileSizeM) * 100) * 10) / 10;
          const aspectLocked = activeLayer.repeatAspectLocked !== false;
          const ratio = Math.max(0.05, repWidCm / Math.max(1, repLenCm));
          return (
            <>
              <div className="space-y-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--fp-gold)]">مقاس التكرار الفعلي للنقشة (cm)</span>
                  <button
                    type="button"
                    data-testid="studio-repeat-lock-btn"
                    onClick={() => onUpdateLayer({ repeatAspectLocked: !aspectLocked }, true)}
                    className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                      aspectLocked
                        ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                        : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                    }`}
                  >
                    {aspectLocked ? 'التناسب مقفل' : 'التناسب حر'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[var(--fp-muted)]">عرض التكرار (cm)</span>
                    <EnglishNumberInput
                      data-testid="studio-repeat-width-cm"
                      value={repWidCm}
                      onValueChange={(raw) => {
                        const v = Number(raw);
                        if (raw === '' || !Number.isFinite(v) || v < 10) return;
                        const nextW = Math.min(800, v);
                        const nextL = aspectLocked ? Math.max(10, Math.min(800, Number((nextW / ratio).toFixed(2)))) : repLenCm;
                        onUpdateLayer({
                          repeatWidthCm: nextW,
                          repeatLengthCm: nextL,
                          tileWidthM: Number((nextW / 100).toFixed(4)),
                          tileSizeM: Number((nextL / 100).toFixed(4)),
                        });
                      }}
                      className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-2 py-1 text-[11px] font-num"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-[var(--fp-muted)]">طول التكرار (cm)</span>
                    <EnglishNumberInput
                      data-testid="studio-repeat-length-cm"
                      value={repLenCm}
                      onValueChange={(raw) => {
                        const v = Number(raw);
                        if (raw === '' || !Number.isFinite(v) || v < 10) return;
                        const nextL = Math.min(800, v);
                        const nextW = aspectLocked ? Math.max(10, Math.min(800, Number((nextL * ratio).toFixed(2)))) : repWidCm;
                        onUpdateLayer({
                          repeatWidthCm: nextW,
                          repeatLengthCm: nextL,
                          tileWidthM: Number((nextW / 100).toFixed(4)),
                          tileSizeM: Number((nextL / 100).toFixed(4)),
                        });
                      }}
                      className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-2 py-1 text-[11px] font-num"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={onOpenRepeatPreview}
                  className="flex w-full items-center justify-center gap-1 rounded border border-[var(--fp-border)] py-1 text-[10px] font-semibold text-[var(--fp-cyan)] hover:bg-sky-500/10"
                >
                  <Grid3X3 className="h-3 w-3" />
                  <span>فحص تلاصق 3×3 قبل التثبيت</span>
                </button>
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[var(--fp-muted)]">حجم تكرار النقشة (m)</span>
                  <span className="font-num">{formatNum(activeLayer.tileSizeM)} m</span>
                </div>
                <input
                  type="range"
                  min="40"
                  max="350"
                  value={Math.round(activeLayer.tileSizeM * 100)}
                  onChange={(e) => {
                    const nextLenCm = Number(e.target.value);
                    const curLenCm = Math.max(10, activeLayer.repeatLengthCm ?? activeLayer.tileSizeM * 100);
                    const curWidCm = Math.max(10, activeLayer.repeatWidthCm ?? (activeLayer.tileWidthM ?? activeLayer.tileSizeM) * 100);
                    const ratio = curWidCm / curLenCm;
                    const nextWidCm =
                      activeLayer.repeatAspectLocked !== false
                        ? Math.max(10, Math.min(800, Number((nextLenCm * ratio).toFixed(2))))
                        : curWidCm;
                    onUpdateLayer({
                      tileSizeM: nextLenCm / 100,
                      tileWidthM: nextWidCm / 100,
                      repeatLengthCm: nextLenCm,
                      repeatWidthCm: nextWidCm,
                    });
                  }}
                  className="w-full accent-[#38BDF8]"
                />
              </label>
            </>
          );
        })()}
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[var(--fp-muted)]">عمق المنظور (الضيق البعيد)</span>
            <span className="font-num">{Math.round(activeLayer.perspectiveDepth * 100)}%</span>
          </div>
          <input
            type="range"
            min="50"
            max="140"
            value={Math.round(activeLayer.perspectiveDepth * 100)}
            onChange={(e) => onUpdateLayer({ perspectiveDepth: Number(e.target.value) / 100 })}
            className="w-full accent-[#38BDF8]"
          />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[var(--fp-muted)]">الميل الأفقي (Skew)</span>
            <span className="font-num">{activeLayer.skewX.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min="-45"
            max="45"
            value={Math.round(activeLayer.skewX * 100)}
            onChange={(e) => onUpdateLayer({ skewX: Number(e.target.value) / 100 })}
            className="w-full accent-[#38BDF8]"
          />
        </label>
      </AccordionGroup>

      {/* 6. Lighting & Shadows */}
      <AccordionGroup
        id="lighting"
        title={tr('الإضاءة والظلال')}
        meta={`${Math.round(activeLayer.opacity * 100)}%`}
        open={openGroups.lighting}
        onToggle={toggleGroup}
      >
        <div className="grid grid-cols-3 gap-1">
          {BLEND_MODES.map((bm) => (
            <button
              key={bm.id}
              type="button"
              onClick={() => onUpdateLayer({ blendMode: bm.id }, true)}
              className={`rounded-md border py-1.5 text-[10px] font-semibold ${
                activeLayer.blendMode === bm.id
                  ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                  : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
              }`}
            >
              {tr(bm.label)}
            </button>
          ))}
        </div>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[var(--fp-muted)]">شفافية الخامة</span>
            <span className="font-num">{Math.round(activeLayer.opacity * 100)}%</span>
          </div>
          <input
            type="range"
            min="20"
            max="100"
            value={Math.round(activeLayer.opacity * 100)}
            onChange={(e) => onUpdateLayer({ opacity: Number(e.target.value) / 100 })}
            className="w-full accent-[#F5C451]"
          />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[var(--fp-muted)]">قوة تظليل العمق</span>
            <span className="font-num">{Math.round(activeLayer.shadowStrength * 100)}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            value={Math.round(activeLayer.shadowStrength * 100)}
            onChange={(e) => onUpdateLayer({ shadowStrength: Number(e.target.value) / 100 })}
            className="w-full accent-[#F5C451]"
          />
        </label>
      </AccordionGroup>

      {/* 7. Rotation & Position */}
      <AccordionGroup
        id="position"
        title={tr('التدوير والموضع')}
        meta={`${activeLayer.rotationDeg}°`}
        open={openGroups.position}
        onToggle={toggleGroup}
      >
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[var(--fp-muted)]">اتجاه الوبرة / التدوير</span>
            <span className="font-num">{activeLayer.rotationDeg}°</span>
          </div>
          <input
            type="range"
            min="-180"
            max="180"
            value={activeLayer.rotationDeg}
            onChange={(e) => onUpdateLayer({ rotationDeg: Number(e.target.value) })}
            className="w-full accent-[#38BDF8]"
          />
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" onClick={() => onUpdateLayer({ offsetX: activeLayer.offsetX - 24 }, true)} className="rounded border border-[var(--fp-border)] py-1.5 hover:bg-slate-500/10">إزاحة يسار</button>
          <button type="button" onClick={() => onUpdateLayer({ offsetX: activeLayer.offsetX + 24 }, true)} className="rounded border border-[var(--fp-border)] py-1.5 hover:bg-slate-500/10">إزاحة يمين</button>
          <button type="button" onClick={() => onUpdateLayer({ offsetY: activeLayer.offsetY - 24 }, true)} className="rounded border border-[var(--fp-border)] py-1.5 hover:bg-slate-500/10">إزاحة أعلى</button>
          <button type="button" onClick={() => onUpdateLayer({ offsetY: activeLayer.offsetY + 24 }, true)} className="rounded border border-[var(--fp-border)] py-1.5 hover:bg-slate-500/10">إزاحة أسفل</button>
        </div>
        <button
          type="button"
          onClick={() => onUpdateLayer({ offsetX: 0, offsetY: 0, rotationDeg: 0, skewX: 0 }, true)}
          className="w-full rounded border border-[var(--fp-border)] py-1.5 font-semibold hover:bg-slate-500/10"
        >
          توسيط وتصفير الإزاحة
        </button>
      </AccordionGroup>

      {/* 8. Transfer to Calculator */}
      <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-3.5 space-y-2.5">
        <div className="text-[12px] font-bold text-[var(--fp-gold)]">
          {isNonLegacyAreaRug ? 'نقل سجاد القطع إلى الحاسبة' : 'نقل الغرفة إلى حاسبة القص'}
        </div>
        <input
          type="text"
          value={sendRoomName}
          onChange={(e) => setSendRoomName(e.target.value)}
          placeholder={
            isNonLegacyAreaRug
              ? 'مثال: سجاد صالة الضيوف'
              : studio.roomShape === 'lshape'
                ? 'مثال: صالة L رئيسية'
                : 'مثال: مجلس الضيوف'
          }
          className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs"
        />
        <button
          type="button"
          data-testid="studio-send-to-calc-btn"
          onClick={() => onSendToCalculator(sendRoomName)}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#F5C451] py-2.5 px-3 text-xs font-extrabold text-[#080F1D] hover:brightness-105 transition-all"
        >
          <Send className="h-3.5 w-3.5" />
          <span>
            {isNonLegacyAreaRug
              ? `إرسال (${formatIntEn(rugStats.totalPieces)} قطعة · ${formatArea(rugStats.soldAreaM2)}) للحاسبة`
              : `إرسال (${studio.roomShape === 'lshape' ? 'حرف L' : 'مستطيلة'} · ${formatArea(currentNetArea)}) للحاسبة`}
          </span>
        </button>
      </div>
    </div>
  );
}
