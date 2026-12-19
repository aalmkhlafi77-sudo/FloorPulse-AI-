import { ChangeEvent, useState } from 'react';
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
} from 'lucide-react';
import {
  BlendModeOption,
  CatalogItem,
  FurnitureAsset,
  LayingMode,
  MaterialLayerConfig,
  RoomScene,
  StudioState,
} from '../../types';
import { AccordionGroup } from './AccordionGroup';
import { EnglishNumberInput } from '../common/EnglishInputs';
import { formatArea, formatNum } from '../../utils/format';
import { roomNetArea } from '../../engines/cutting/cuttingEngine';

interface StudioControlsProps {
  studio: StudioState;
  allScenes: RoomScene[];
  catalog: CatalogItem[];
  furnitureAssets: FurnitureAsset[];
  activeLayer: MaterialLayerConfig;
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
        title="المشاهد والغرف"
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
        title="الخامات والكتالوج"
        meta={`الجانب ${studio.activeSide}`}
        open={openGroups.materials}
        onToggle={toggleGroup}
      >
        <div className="grid grid-cols-2 gap-1.5">
          {LAYING_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onUpdateLayer({ layingMode: m.id }, true)}
              className={`rounded-lg border py-1.5 text-[11px] font-semibold ${
                activeLayer.layingMode === m.id
                  ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                  : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {activeLayer.layingMode === 'center_rug' && (
          <div className="space-y-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2">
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
            <span>رفع صورة خامة مخصصة (PNG / JPG / WebP)</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onUploadCustomTexture} />
          </label>
          <button
            type="button"
            data-testid="studio-flat-repeat-preview-btn"
            onClick={onOpenRepeatPreview}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-gold)]/55 bg-amber-500/10 py-1.5 text-[11px] font-bold text-[var(--fp-gold)] hover:bg-amber-500/20"
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            <span>معاينة التكرار 3×3 والقص</span>
          </button>
        </div>
      </AccordionGroup>

      {/* 3. Floor Boundary & Mask */}
      <AccordionGroup
        id="boundary"
        title="حدود الأرضية والحجب"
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
        title="الأثاث والطبقات"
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
        title="المنظور والمقياس"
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

        {(() => {
          const repLenCm = Math.round((activeLayer.repeatLengthCm ?? activeLayer.tileSizeM * 100) * 10) / 10;
          const repWidCm = Math.round((activeLayer.repeatWidthCm ?? (activeLayer.tileWidthM ?? activeLayer.tileSizeM) * 100) * 10) / 10;
          const aspectLocked = activeLayer.repeatAspectLocked !== false;
          const ratio = Math.max(0.05, repWidCm / Math.max(1, repLenCm));
          return (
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
          );
        })()}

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
        title="الإضاءة والظلال"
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
              {bm.label}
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
        title="التدوير والموضع"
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
          نقل الغرفة إلى حاسبة القص
        </div>
        <input
          type="text"
          value={sendRoomName}
          onChange={(e) => setSendRoomName(e.target.value)}
          placeholder={studio.roomShape === 'lshape' ? 'مثال: صالة L رئيسية' : 'مثال: مجلس الضيوف'}
          className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-2 text-xs"
        />
        <button
          type="button"
          onClick={() => onSendToCalculator(sendRoomName)}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#F5C451] py-2.5 px-3 text-xs font-extrabold text-[#080F1D] hover:brightness-105 transition-all"
        >
          <Send className="h-3.5 w-3.5" />
          <span>إرسال ({studio.roomShape === 'lshape' ? 'حرف L' : 'مستطيلة'} · {formatArea(currentNetArea)}) للحاسبة</span>
        </button>
      </div>
    </div>
  );
}
