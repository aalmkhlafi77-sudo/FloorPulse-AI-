import { ChangeEvent, MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Download,
  Eye,
  Grid3X3,
  ImagePlus,
  Layers,
  LayoutGrid,
  Pipette,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Square,
  SunMedium,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import { useI18n } from '../i18n/I18nContext';
import {
  GalleryDisplayMode,
  GalleryFloorMode,
  GalleryLabelMode,
  GalleryPatternOrientation,
  GalleryQualityPreset,
  GalleryTemplate,
  RollGalleryItem,
} from '../types';
import {
  GALLERY_DEFAULT_DESIGNS,
  GALLERY_EXPORT_ASPECTS,
  GALLERY_EXPORT_RESOLUTIONS,
  GALLERY_FLORAL_DESIGNS,
  GALLERY_LIMITS,
  GALLERY_PLAIN_REFERENCE_SWATCH,
  GALLERY_QUALITY_PRESETS,
  GALLERY_SPACING_PRESETS,
  GALLERY_TEMPLATES,
  applyBulkRollUpdate,
  applyMaterialSourceToRoll,
  applyRollCropUpdate,
  applyRollOrientationUpdate,
  applyRollRepeatUpdate,
  clampNumber,
  computeRollUvMetrics,
  computeShowroomFloorUvRepeat,
  createRollGalleryItem,
  isRollPlainCarpet,
  normalizeCropRect,
  reorderGalleryRolls,
} from '../engines/gallery/rollGalleryMath';
import {
  ColorProbeResult,
  DISPLAY_MODE_PRESETS,
  clampLightingSettings,
} from '../engines/gallery/colorFidelity';
import { validateAndReadImageFile } from '../services/images/imageValidation';
import { formatNum, triggerDownload, uid } from '../utils/format';
import { EnglishNumberInput } from '../components/common/EnglishInputs';
import {
  GalleryViewPreset,
  RollGalleryCanvas3D,
  RollGalleryCanvasHandle,
} from '../components/gallery/RollGalleryCanvas3D';
import { FlatRepeatPreviewModal } from '../components/studio/FlatRepeatPreviewModal';

interface RollGalleryPageProps {
  store: FloorPulseStore;
}

const ORIENTATION_OPTIONS: GalleryPatternOrientation[] = [0, 90, 180, 270];

const CAMERA_PRESETS: Array<{ id: GalleryViewPreset; label: string }> = [
  { id: 'angled', label: 'معرض مائل' },
  { id: 'front', label: 'أمامي' },
  { id: 'angled_right', label: 'يمين' },
  { id: 'angled_left', label: 'يسار' },
  { id: 'three_quarter', label: 'زاوية 3/4' },
  { id: 'closeup', label: 'رول مقرب' },
  { id: 'closeup_group', label: 'مجموعة مقربة' },
  { id: 'texture_detail', label: 'تفصيل النسيج' },
  { id: 'full_showroom', label: 'المعرض كامل' },
  { id: 'floor_carpet', label: 'الأرضية' },
  { id: 'top_down', label: 'أعلى 90°' },
];

const FLOOR_MODES: Array<{ id: GalleryFloorMode; label: string }> = [
  { id: 'showroom', label: 'رخام المعرض' },
  { id: 'full', label: 'فرش كامل' },
  { id: 'front_area', label: 'مساحة أمامية' },
  { id: 'runner', label: 'ممر وسطي' },
  { id: 'unrolled', label: 'مفروش من الرول' },
];

const LABEL_MODES: Array<{ id: GalleryLabelMode; label: string }> = [
  { id: 'names', label: 'الأسماء' },
  { id: 'numbers', label: 'أرقام + دليل' },
  { id: 'title_only', label: 'العنوان فقط' },
  { id: 'clean', label: 'صورة نظيفة' },
];

function probeImageDimensions(src: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve({ width: img.naturalWidth, height: img.naturalHeight });
      } else {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function OriginalDesignComparisonPane({
  roll,
  effectiveWidthCm,
  effectiveLengthCm,
  probeUv,
  onProbeClick,
}: {
  roll: RollGalleryItem;
  effectiveWidthCm: number;
  effectiveLengthCm: number;
  probeUv: { u: number; v: number };
  onProbeClick: (u: number, v: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [natDims, setNatDims] = useState<{ w: number; h: number } | null>(null);
  const crop = normalizeCropRect(roll.cropRect);
  const isCropped = crop.x > 0 || crop.y > 0 || crop.width < 0.999 || crop.height < 0.999;

  useEffect(() => {
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      setNatDims({ w: img.naturalWidth, h: img.naturalHeight });
      const canvas = canvasRef.current;
      if (!canvas) return;
      const cw = Math.max(16, Math.round(crop.width * img.naturalWidth));
      const ch = Math.max(16, Math.round(crop.height * img.naturalHeight));
      const rot90 = roll.orientationDeg === 90 || roll.orientationDeg === 270;
      const maxDim = 540;
      const sc = Math.min(1, maxDim / Math.max(cw, ch));
      const dw = Math.max(32, Math.round(cw * sc));
      const dh = Math.max(32, Math.round(ch * sc));
      canvas.width = rot90 ? dh : dw;
      canvas.height = rot90 ? dw : dh;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((roll.orientationDeg * Math.PI) / 180);
      ctx.drawImage(
        img,
        Math.round(crop.x * img.naturalWidth),
        Math.round(crop.y * img.naturalHeight),
        cw,
        ch,
        -dw / 2,
        -dh / 2,
        dw,
        dh,
      );
      ctx.restore();
    };
    img.onerror = () => {
      if (active) setNatDims(null);
    };
    img.src = roll.imageUrl;
    return () => {
      active = false;
    };
  }, [roll.imageUrl, roll.orientationDeg, crop.x, crop.y, crop.width, crop.height]);

  const handleCanvasClick = (e: MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    onProbeClick(u, v);
  };

  return (
    <div
      data-testid="gallery-compare-original"
      className="flex flex-col justify-between rounded-xl border border-[var(--fp-border)] bg-[#1A1E26] p-2.5 text-slate-100 h-full min-h-[300px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 text-[11px]">
        <span className="font-extrabold text-[var(--fp-gold)]">1. الصورة الأصلية (انقر لقياس اللون)</span>
        <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-num text-slate-300">
          {isCropped ? 'مقصوص' : 'كامل 100%'} · <span dir="ltr">{roll.orientationDeg}°</span>
        </span>
      </div>

      <div className="relative grid flex-1 place-items-center overflow-hidden rounded-lg border border-white/10 bg-[#12151C] p-2 min-h-[210px]">
        <div className="relative inline-block max-h-[260px] max-w-full">
          <canvas
            ref={canvasRef}
            data-testid="gallery-compare-original-canvas"
            onClick={handleCanvasClick}
            className="max-h-[260px] max-w-full cursor-crosshair rounded object-contain shadow"
          />
          <span
            className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#F5C451] shadow"
            style={{ left: `${probeUv.u * 100}%`, top: `${probeUv.v * 100}%` }}
          />
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-300 font-num">
        <span>
          المقاس: {formatNum(effectiveWidthCm)} × {formatNum(effectiveLengthCm)} cm
        </span>
        {natDims && (
          <span>
            {natDims.w}×{natDims.h} px
          </span>
        )}
      </div>
    </div>
  );
}

export function RollGalleryPage({ store }: RollGalleryPageProps) {
  const { gallery, updateGallery, resetGalleryDemo, catalog, pushToast } = store;
  const canvasRef = useRef<RollGalleryCanvasHandle | null>(null);
  const [viewPreset, setViewPreset] = useState<GalleryViewPreset>('angled');
  const [catalogPickerMode, setCatalogPickerMode] = useState<'closed' | 'add' | 'replace'>('closed');
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [inspectSpinDeg, setInspectSpinDeg] = useState(0);
  const [probeUv, setProbeUv] = useState<{ u: number; v: number }>({ u: 0.5, v: 0.5 });
  const [probeResult, setProbeResult] = useState<ColorProbeResult | null>(null);
  const [processedUrl, setProcessedUrl] = useState<string | null>(null);
  const [quickLightOpen, setQuickLightOpen] = useState(false);
  const { locale, tr } = useI18n();

  // Multi-roll selection & bulk customization state
  const [multiSelectedIds, setMultiSelectedIds] = useState<string[]>([]);
  const [bulkHeight, setBulkHeight] = useState('');
  const [bulkDiameter, setBulkDiameter] = useState('');
  const [bulkRepeatCount, setBulkRepeatCount] = useState('');

  // Keep multiSelectedIds pruned to valid roll IDs
  useEffect(() => {
    setMultiSelectedIds((prev) => {
      const valid = prev.filter((id) => gallery.rolls.some((r) => r.id === id));
      return valid.length === prev.length ? prev : valid;
    });
  }, [gallery.rolls]);

  const allRollsSelected =
    gallery.rolls.length > 0 && multiSelectedIds.length === gallery.rolls.length;

  const toggleRollMultiSelect = (rollId: string) => {
    setMultiSelectedIds((prev) =>
      prev.includes(rollId) ? prev.filter((id) => id !== rollId) : [...prev, rollId],
    );
  };

  const toggleSelectAllRolls = () => {
    setMultiSelectedIds((prev) =>
      prev.length === gallery.rolls.length ? [] : gallery.rolls.map((r) => r.id),
    );
  };

  const handleApplyBulkCustomization = () => {
    if (multiSelectedIds.length === 0) return;
    const hVal = bulkHeight.trim() !== '' ? Number(bulkHeight) : undefined;
    const dVal = bulkDiameter.trim() !== '' ? Number(bulkDiameter) : undefined;
    const rVal = bulkRepeatCount.trim() !== '' ? Number(bulkRepeatCount) : undefined;
    const patch = {
      ...(hVal !== undefined && Number.isFinite(hVal) && hVal > 0 ? { heightM: hVal } : {}),
      ...(dVal !== undefined && Number.isFinite(dVal) && dVal > 0 ? { diameterCm: dVal } : {}),
      ...(rVal !== undefined && Number.isFinite(rVal) && rVal > 0 ? { repeatCountVertical: rVal } : {}),
    };
    if (Object.keys(patch).length === 0) {
      pushToast('info', 'أدخل قيمة واحدة على الأقل (الارتفاع أو القطر أو التكرارات رأسياً).');
      return;
    }
    updateGallery((prev) => ({
      ...prev,
      rolls: applyBulkRollUpdate(prev.rolls, multiSelectedIds, patch),
    }));
    pushToast(
      'success',
      `تم تطبيق التخصيص على ${multiSelectedIds.length} ${multiSelectedIds.length === 1 ? 'رول' : 'رولات'}.`,
    );
  };

  const handleCopyInspectorToSelected = () => {
    if (!selectedRoll || multiSelectedIds.length === 0) return;
    const patch = {
      heightM: selectedRoll.heightM,
      diameterCm: selectedRoll.diameterCm,
      repeatCountVertical: selectedRoll.repeatCountVertical,
    };
    updateGallery((prev) => ({
      ...prev,
      rolls: applyBulkRollUpdate(prev.rolls, multiSelectedIds, patch),
    }));
    pushToast(
      'success',
      `تم نسخ الأبعاد والتكرارات إلى ${multiSelectedIds.length} رول محدد.`,
    );
  };

  // Commercial export dialog state (FP14-11)
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<'png' | 'jpeg' | 'webp'>('png');
  const [exportResId, setExportResId] = useState<'hd' | 'fhd' | '2k' | '4k' | 'custom'>('fhd');
  const [exportAspectId, setExportAspectId] = useState<string>('16:9');
  const [exportCustomW, setExportCustomW] = useState(1920);
  const [exportCustomH, setExportCustomH] = useState(1080);
  const [exportLabelMode, setExportLabelMode] = useState<GalleryLabelMode>('names');
  const [exportIncludeSku, setExportIncludeSku] = useState(false);
  const [exportIncludeDims, setExportIncludeDims] = useState(false);
  const [exportCleanMode, setExportCleanMode] = useState(false);
  const [exportWatermark, setExportWatermark] = useState('');
  const [exportLogoUrl, setExportLogoUrl] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);

  const selectedRoll = useMemo(
    () => gallery.rolls.find((r) => r.id === gallery.selectedRollId) ?? gallery.rolls[0] ?? null,
    [gallery.rolls, gallery.selectedRollId],
  );

  const selectedUv = useMemo(
    () => (selectedRoll ? computeRollUvMetrics(selectedRoll) : null),
    [selectedRoll],
  );
  const selectedRollIsPlain = useMemo(
    () => (selectedRoll ? isRollPlainCarpet(selectedRoll, catalog) : false),
    [selectedRoll, catalog],
  );

  const effectiveLighting = useMemo(
    () =>
      gallery.lighting
        ? clampLightingSettings(gallery.lighting)
        : gallery.neutralLighting
          ? clampLightingSettings({ displayMode: 'accurate' })
          : clampLightingSettings({ displayMode: gallery.displayMode ?? 'realistic' }),
    [gallery.lighting, gallery.neutralLighting, gallery.displayMode],
  );

  const activeFloorMode: GalleryFloorMode =
    gallery.floorMode && gallery.floorMode !== 'showroom'
      ? gallery.floorMode
      : gallery.carpetFloorFromSelectedRoll
        ? 'full'
        : 'showroom';

  const activeLabelMode: GalleryLabelMode =
    gallery.labelMode ?? (gallery.showMaterialNames ? 'names' : 'clean');

  // Refresh processed texture preview & color probe when comparing
  useEffect(() => {
    if (viewPreset !== 'compare' || !selectedRoll) return;
    const t = window.setTimeout(() => {
      setProcessedUrl(canvasRef.current?.getProcessedPreviewDataUrl(selectedRoll.id) ?? null);
      const res = canvasRef.current?.sampleRollColorProbe(probeUv.u, probeUv.v) ?? null;
      if (res) setProbeResult(res);
    }, 320);
    return () => clearTimeout(t);
  }, [
    viewPreset,
    selectedRoll?.id,
    selectedRoll?.imageUrl,
    selectedRoll?.orientationDeg,
    selectedRoll?.cropRect,
    effectiveLighting.displayMode,
    effectiveLighting.contrast,
    effectiveLighting.exposure,
    probeUv.u,
    probeUv.v,
  ]);

  const updateSelectedRoll = (updater: (roll: RollGalleryItem) => RollGalleryItem) => {
    if (!selectedRoll) return;
    updateGallery((prev) => ({
      ...prev,
      rolls: prev.rolls.map((r) => (r.id === selectedRoll.id ? updater(r) : r)),
    }));
  };

  const applyDisplayMode = (mode: GalleryDisplayMode) => {
    const preset = DISPLAY_MODE_PRESETS[mode].settings;
    updateGallery((prev) => ({
      ...prev,
      displayMode: mode,
      neutralLighting: mode === 'accurate',
      lighting: { displayMode: mode, ...preset },
    }));
  };

  const updateLightingPatch = (patch: Partial<typeof effectiveLighting>) => {
    const affectsLights =
      patch.exposure !== undefined ||
      patch.ambientIntensity !== undefined ||
      patch.directIntensity !== undefined ||
      patch.envIntensity !== undefined ||
      patch.temperatureK !== undefined;
    updateGallery((prev) => {
      const shouldExitAccurate =
        affectsLights &&
        patch.preserveOriginalColor !== true &&
        (effectiveLighting.displayMode === 'accurate' || effectiveLighting.preserveOriginalColor);
      const next = clampLightingSettings({
        ...effectiveLighting,
        ...(shouldExitAccurate ? { displayMode: 'realistic', preserveOriginalColor: false } : {}),
        ...patch,
      });
      return {
        ...prev,
        displayMode: next.displayMode,
        neutralLighting: next.displayMode === 'accurate' || next.preserveOriginalColor,
        lighting: next,
      };
    });
  };

  const handleResetLighting = () => {
    applyDisplayMode('realistic');
    pushToast('info', 'تمت استعادة إضاءة المعرض الافتراضية.');
  };

  const applySourceToRollById = async (
    rollId: string,
    source: {
      name: string;
      imageUrl: string;
      catalogItemId?: string | null;
      naturalWidth?: number;
      naturalHeight?: number;
      documentedRepeatM?: number;
      heightM?: number;
      isPlainCarpet?: boolean;
      plainCarpetScale?: number;
      sku?: string;
      colorCode?: string;
    },
  ) => {
    let natW = source.naturalWidth;
    let natH = source.naturalHeight;
    if (!natW || !natH) {
      const dims = await probeImageDimensions(source.imageUrl);
      if (dims) {
        natW = dims.width;
        natH = dims.height;
      }
    }
    updateGallery((prev) => ({
      ...prev,
      rolls: prev.rolls.map((r) => {
        if (r.id !== rollId) return r;
        const updated = applyMaterialSourceToRoll(r, {
          ...source,
          naturalWidth: natW,
          naturalHeight: natH,
        });
        return {
          ...updated,
          ...(source.sku !== undefined ? { sku: source.sku } : {}),
          ...(source.colorCode !== undefined ? { colorCode: source.colorCode } : {}),
        };
      }),
    }));
  };

  const loadFloralShowcase10 = () => {
    const rolls = Array.from({ length: 10 }, (_, idx) => {
      const d = GALLERY_FLORAL_DESIGNS[idx % GALLERY_FLORAL_DESIGNS.length];
      return createRollGalleryItem(idx, {
        id: `roll-fl-${idx + 1}`,
        name: d.name,
        sku: d.sku,
        colorCode: d.colorCode,
        imageUrl: d.imageUrl,
        heightM: 4,
        diameterCm: 48,
        scaleMode: 'repeat_count',
        repeatCountVertical: 4,
        repeatWidthCm: 100,
        repeatLengthCm: 100,
      });
    });
    updateGallery((prev) => ({
      ...prev,
      template: 'dark_showroom',
      spacingCm: 2,
      collectionName: 'موكيت من الجدار إلى الجدار',
      rolls,
      selectedRollId: rolls[0].id,
      showMaterialNames: true,
      labelMode: 'numbers',
    }));
    setViewPreset('angled');
    pushToast('success', 'تم تجهيز عرض 10 رولات بتصاميم أوراق عالية الدقة وتباعد 2 سم.');
  };

  const handleSetRollCount = (targetCount: number) => {
    const clamped = Math.max(
      GALLERY_LIMITS.MIN_ROLLS,
      Math.min(GALLERY_LIMITS.MAX_ROLLS, Math.round(targetCount)),
    );
    updateGallery((prev) => {
      if (clamped === prev.rolls.length) return prev;
      if (clamped < prev.rolls.length) {
        const sliced = prev.rolls.slice(0, clamped);
        const stillHasSelected = sliced.some((r) => r.id === prev.selectedRollId);
        return {
          ...prev,
          rolls: sliced,
          selectedRollId: stillHasSelected ? prev.selectedRollId : sliced[0]?.id ?? null,
        };
      }
      const nextRolls = [...prev.rolls];
      while (nextRolls.length < clamped) {
        nextRolls.push(createRollGalleryItem(nextRolls.length, { id: uid('roll') }));
      }
      return {
        ...prev,
        rolls: nextRolls,
        selectedRollId: prev.selectedRollId ?? nextRolls[0]?.id ?? null,
      };
    });
  };

  const handleUploadMultipleImages = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const added: RollGalleryItem[] = [];
    const errors: string[] = [];

    for (const file of files) {
      if (gallery.rolls.length + added.length >= GALLERY_LIMITS.MAX_ROLLS) {
        errors.push(`تم بلوغ الحد الأقصى (${GALLERY_LIMITS.MAX_ROLLS} رول).`);
        break;
      }
      const res = await validateAndReadImageFile(file);
      if (!res.ok || !res.dataUrl) {
        errors.push(`${file.name}: ${res.error ?? 'ملف صورة تالف أو غير مدعوم'}`);
        continue;
      }
      const base = createRollGalleryItem(gallery.rolls.length + added.length, { id: uid('roll') });
      const unified = applyMaterialSourceToRoll(base, {
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 28) || 'رول مخصص',
        imageUrl: res.dataUrl,
        catalogItemId: null,
        naturalWidth: res.width,
        naturalHeight: res.height,
      });
      added.push(unified);
    }

    if (added.length > 0) {
      updateGallery((prev) => ({
        ...prev,
        rolls: [...prev.rolls, ...added].slice(0, GALLERY_LIMITS.MAX_ROLLS),
        selectedRollId: added[0].id,
      }));
      pushToast('success', `تمت إضافة ${added.length} رول بنجاح إلى معرض الرولات.`);
    }
    if (errors.length > 0) {
      pushToast('error', `رُفض ملف غير صالح: ${errors[0]}`);
    }
  };

  const handleReplaceSelectedRollImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedRoll) return;
    const res = await validateAndReadImageFile(file);
    if (!res.ok || !res.dataUrl) {
      pushToast('error', `${file.name}: ${res.error ?? 'ملف صورة تالف أو غير مدعوم'}`);
      return;
    }
    updateGallery((prev) => ({
      ...prev,
      rolls: prev.rolls.map((r) =>
        r.id === selectedRoll.id
          ? applyMaterialSourceToRoll(r, {
              name: file.name.replace(/\.[^.]+$/, '').slice(0, 28) || r.name,
              imageUrl: res.dataUrl!,
              catalogItemId: null,
              naturalWidth: res.width,
              naturalHeight: res.height,
            })
          : r,
      ),
    }));
    pushToast('success', `تم استبدال خامة الرول المحدد بـ "${file.name}".`);
  };

  const handleUploadExportLogo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await validateAndReadImageFile(file);
    if (!res.ok || !res.dataUrl) {
      pushToast('error', 'تعذّر قراءة ملف الشعار.');
      return;
    }
    setExportLogoUrl(res.dataUrl);
  };

  const handleSelectCatalogItem = async (itemId: string) => {
    const item = catalog.find((c) => c.id === itemId);
    if (!item) return;
    const url = item.textureUrl || item.imageUrl;
    const dims = await probeImageDimensions(url);
    const isPlain = item.category === 'موكيت سادة' || Boolean(item.isPlainCarpet);

    if (catalogPickerMode === 'replace' && selectedRoll) {
      updateGallery((prev) => ({
        ...prev,
        rolls: prev.rolls.map((r) =>
          r.id === selectedRoll.id
            ? applyMaterialSourceToRoll(r, {
                name: item.name,
                imageUrl: url,
                catalogItemId: item.id,
                naturalWidth: dims?.width,
                naturalHeight: dims?.height,
                documentedRepeatM: isPlain ? undefined : item.patternRepeatM > 0 ? item.patternRepeatM : undefined,
                isPlainCarpet: isPlain,
              })
            : r,
        ),
      }));
      setCatalogPickerMode('closed');
      pushToast('success', `تم استبدال خامة الرول بـ "${item.name}".`);
      return;
    }

    if (gallery.rolls.length >= GALLERY_LIMITS.MAX_ROLLS) {
      pushToast('warning', `الحد الأقصى هو ${GALLERY_LIMITS.MAX_ROLLS} رول في الصف.`);
      return;
    }

    const base = createRollGalleryItem(gallery.rolls.length, {
      id: uid('roll'),
      heightM: item.rollWidthM > 0 ? Math.max(1, Math.min(8, item.rollWidthM)) : 4,
      isPlainCarpet: isPlain,
    });
    const newRoll = applyMaterialSourceToRoll(base, {
      name: item.name,
      imageUrl: url,
      catalogItemId: item.id,
      naturalWidth: dims?.width,
      naturalHeight: dims?.height,
      documentedRepeatM: isPlain ? undefined : item.patternRepeatM > 0 ? item.patternRepeatM : undefined,
      heightM: item.rollWidthM > 0 ? Math.max(1, Math.min(8, item.rollWidthM)) : 4,
      isPlainCarpet: isPlain,
    });

    updateGallery((prev) => ({
      ...prev,
      rolls: [...prev.rolls, newRoll],
      selectedRollId: newRoll.id,
    }));
    setCatalogPickerMode('closed');
    pushToast('success', `أُضيف "${item.name}" إلى معرض الرولات.`);
  };

  const handleMoveRoll = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= gallery.rolls.length) return;
    updateGallery((prev) => ({
      ...prev,
      rolls: reorderGalleryRolls(prev.rolls, index, targetIdx),
    }));
  };

  const handleDuplicateRoll = (roll: RollGalleryItem) => {
    if (gallery.rolls.length >= GALLERY_LIMITS.MAX_ROLLS) {
      pushToast('warning', `الحد الأقصى للعرض هو ${GALLERY_LIMITS.MAX_ROLLS} رول.`);
      return;
    }
    const clone: RollGalleryItem = {
      ...roll,
      id: uid('roll'),
      name: `${roll.name} (نسخة)`.slice(0, 32),
    };
    updateGallery((prev) => ({
      ...prev,
      rolls: [...prev.rolls, clone],
      selectedRollId: clone.id,
    }));
  };

  const handleDeleteRoll = (rollId: string) => {
    if (gallery.rolls.length <= 1) {
      pushToast('warning', 'يجب الإبقاء على رول واحد على الأقل في المعرض.');
      return;
    }
    updateGallery((prev) => {
      const next = prev.rolls.filter((r) => r.id !== rollId);
      const nextSel = prev.selectedRollId === rollId ? next[0]?.id ?? null : prev.selectedRollId;
      return { ...prev, rolls: next, selectedRollId: nextSel };
    });
  };

  const handleSaveCustomCamera = () => {
    const cam = canvasRef.current?.getCameraState();
    if (!cam) return;
    updateGallery((prev) => ({ ...prev, customCamera: cam }));
    setViewPreset('custom');
    pushToast('success', 'تم حفظ زاوية الكاميرا المخصصة بنجاح.');
  };

  const handleQuickExport = (format: 'png' | 'jpeg') => {
    const dataUrl = canvasRef.current?.exportSnapshot(format, 1920, 1080);
    if (!dataUrl) {
      pushToast('error', 'تعذر التقاط صورة المعرض ثلاثي الأبعاد.');
      return;
    }
    triggerDownload(dataUrl, `FloorPulse-RollGallery-${Date.now()}.${format}`);
    pushToast('success', `تم تصدير لقطة المعرض (${format.toUpperCase()}).`);
  };

  const handleCommercialExport = async () => {
    if (!canvasRef.current || exportBusy) return;
    setExportBusy(true);
    try {
      const aspectObj = GALLERY_EXPORT_ASPECTS.find((a) => a.id === exportAspectId) ?? GALLERY_EXPORT_ASPECTS[0];
      const resObj = GALLERY_EXPORT_RESOLUTIONS.find((r) => r.id === exportResId);
      const result = await canvasRef.current.exportSnapshotDetailed({
        format: exportFormat,
        ...(exportResId === 'custom'
          ? { width: clampNumber(exportCustomW, 320, 4096), height: clampNumber(exportCustomH, 320, 4096) }
          : { longEdge: resObj?.width ?? 1920, aspectRatio: aspectObj.ratio }),
        labelMode: exportLabelMode,
        includeSku: exportIncludeSku,
        includeDims: exportIncludeDims,
        cleanMode: exportCleanMode,
        watermarkText: exportWatermark,
        companyLogoDataUrl: exportLogoUrl,
      });
      if (!result) {
        pushToast('error', 'تعذر توليد ملف التصدير.');
        return;
      }
      triggerDownload(
        result.dataUrl,
        `FloorPulse-Gallery-${result.width}x${result.height}.${result.format}`,
      );
      pushToast(
        result.clamped ? 'warning' : 'success',
        result.clamped
          ? `تم التصدير بأعلى دقة يدعمها كرت الشاشة (${result.width}×${result.height} ${result.format.toUpperCase()}).`
          : `تم التصدير بنجاح (${result.width}×${result.height} ${result.format.toUpperCase()}).`,
      );
      setExportOpen(false);
    } finally {
      setExportBusy(false);
    }
  };

  return (
    <div className="space-y-4 lg:space-y-0 lg:h-full lg:min-h-0 lg:overflow-hidden" data-testid="roll-gallery-page">
      <div className="grid grid-cols-1 gap-3.5 items-start lg:items-stretch lg:h-full lg:min-h-0 lg:grid-cols-[1fr_365px]">
        {/* Main 3D Showroom Column (permanently pinned on desktop) */}
        <div className="space-y-3 min-w-0 lg:flex lg:flex-col lg:gap-2 lg:space-y-0 lg:h-full lg:min-h-0 lg:overflow-hidden">
          {/* Primary Toolbar */}
          <div className="shrink-0 space-y-1.5 rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-panel)] px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['accurate', 'realistic', 'commercial'] as GalleryDisplayMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    data-testid={`gallery-display-mode-${mode}`}
                    onClick={() => applyDisplayMode(mode)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap transition-colors ${
                      effectiveLighting.displayMode === mode
                        ? 'border-[var(--fp-gold)] bg-amber-500/20 text-[var(--fp-gold)]'
                        : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                    }`}
                  >
                    {tr(DISPLAY_MODE_PRESETS[mode].label)}
                  </button>
                ))}
                <button
                  type="button"
                  data-testid="gallery-preset-compare"
                  onClick={() => setViewPreset((v) => (v === 'compare' ? 'angled' : 'compare'))}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap ${
                    viewPreset === 'compare'
                      ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                      : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" />
                  <span>{tr('مقارنة ثلاثية')}</span>
                </button>
                <button
                  type="button"
                  data-testid="gallery-load-floral-10"
                  onClick={loadFloralShowcase10}
                  className="flex items-center gap-1 rounded-lg border border-amber-500/45 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-[var(--fp-gold)] hover:bg-amber-500/20 whitespace-nowrap"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>{tr('عرض 10 رولات مرجعي')}</span>
                </button>
                <button
                  type="button"
                  data-testid="gallery-quick-lighting-btn"
                  onClick={() => setQuickLightOpen((v) => !v)}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap transition-colors ${
                    quickLightOpen
                      ? 'border-[var(--fp-gold)] bg-amber-500/20 text-[var(--fp-gold)]'
                      : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>{tr('تخصيص الإضاءة')}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="gallery-open-export-modal"
                  onClick={() => setExportOpen(true)}
                  className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-bold text-[#080F1D] hover:brightness-105 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{tr('تصدير احترافي')}</span>
                </button>
                <button
                  type="button"
                  data-testid="gallery-export-png"
                  onClick={() => handleQuickExport('png')}
                  className="rounded-lg border border-[var(--fp-border)] px-2 py-1 text-[11px] font-semibold hover:bg-slate-500/10"
                >
                  PNG
                </button>
                <button
                  type="button"
                  data-testid="gallery-export-jpeg"
                  onClick={() => handleQuickExport('jpeg')}
                  className="rounded-lg border border-[var(--fp-border)] px-2 py-1 text-[11px] font-semibold hover:bg-slate-500/10"
                >
                  JPG
                </button>
              </div>
            </div>

            {/* Camera Presets Strip */}
            <div className="flex flex-wrap items-center gap-1 border-t border-[var(--fp-border)] pt-2">
              {CAMERA_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`gallery-preset-${p.id}`}
                  onClick={() => setViewPreset(p.id)}
                  className={`rounded-md border px-2 py-1 text-[10px] font-bold whitespace-nowrap transition-colors ${
                    viewPreset === p.id
                      ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                      : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                  }`}
                >
                  {tr(p.label)}
                </button>
              ))}
              {gallery.customCamera && (
                <button
                  type="button"
                  data-testid="gallery-preset-custom"
                  onClick={() => setViewPreset('custom')}
                  className={`rounded-md border px-2 py-1 text-[10px] font-bold whitespace-nowrap ${
                    viewPreset === 'custom'
                      ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                      : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                  }`}
                >
                  {tr('مخصصة')}
                </button>
              )}
              <button
                type="button"
                data-testid="gallery-save-camera"
                onClick={handleSaveCustomCamera}
                className="flex items-center gap-1 rounded-md border border-[var(--fp-border)] px-2 py-1 text-[10px] font-semibold text-[var(--fp-cyan)] hover:bg-sky-500/10 whitespace-nowrap"
                title={tr('حفظ الزاوية')}
              >
                <Save className="h-3 w-3" />
                <span>{tr('حفظ الزاوية')}</span>
              </button>
              <button
                type="button"
                onClick={() => canvasRef.current?.resetCamera()}
                className="flex items-center gap-1 rounded-md border border-[var(--fp-border)] px-2 py-1 text-[10px] font-semibold text-[var(--fp-muted)] hover:text-[var(--fp-text)] whitespace-nowrap"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{tr('توسيط')}</span>
              </button>
            </div>

            {/* Quick Inline Showroom Lighting Sliders */}
            {quickLightOpen && (
              <div
                data-testid="gallery-quick-lighting-strip"
                className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[var(--fp-border)] pt-2.5 sm:grid-cols-3 lg:grid-cols-6 items-end"
              >
                {(
                  [
                    ['exposure', 'السطوع', 0.6, 1.4, 0.02, ''],
                    ['ambientIntensity', 'المحيطية', 0.1, 1.4, 0.04, ''],
                    ['directIntensity', 'السبوت', 0.0, 1.8, 0.05, ''],
                    ['contrast', 'التباين', 0.8, 1.35, 0.02, ''],
                  ] as const
                ).map(([key, label, min, max, step]) => (
                  <label key={key} className="block space-y-0.5 text-[10px]">
                    <div className="flex justify-between">
                      <span className="text-[var(--fp-muted)] font-semibold">{tr(label)}</span>
                      <span className="font-num text-[var(--fp-gold)]">{formatNum(effectiveLighting[key], 2)}</span>
                    </div>
                    <input
                      type="range"
                      data-testid={`gallery-quick-light-${key}`}
                      min={min}
                      max={max}
                      step={step}
                      value={effectiveLighting[key]}
                      onChange={(e) => updateLightingPatch({ [key]: Number(e.target.value) })}
                      className="w-full accent-[#F5C451]"
                    />
                  </label>
                ))}
                <label className="block space-y-0.5 text-[10px]">
                  <div className="flex justify-between">
                    <span className="text-[var(--fp-muted)] font-semibold">{tr('حرارة الضوء')}</span>
                    <span className="font-num text-[var(--fp-cyan)]">{effectiveLighting.temperatureK}K</span>
                  </div>
                  <input
                    type="range"
                    data-testid="gallery-quick-light-temperatureK"
                    min="3200"
                    max="7000"
                    step="100"
                    value={effectiveLighting.temperatureK}
                    onChange={(e) => updateLightingPatch({ temperatureK: Number(e.target.value) })}
                    className="w-full accent-[#38BDF8]"
                  />
                </label>
                <button
                  type="button"
                  data-testid="gallery-quick-light-reset"
                  onClick={handleResetLighting}
                  className="flex h-7 items-center justify-center gap-1 rounded-lg border border-[var(--fp-border)] px-2 text-[10px] font-bold text-[var(--fp-cyan)] hover:border-[var(--fp-cyan)] whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{tr('افتراضي')}</span>
                </button>
              </div>
            )}
          </div>

          {/* 3D WebGL Showroom Viewport + Upgraded 3-Pane Comparison View (stable canvas mount) */}
          <div
            data-testid={viewPreset === 'compare' && selectedRoll && selectedUv ? 'gallery-comparison-view' : 'gallery-preview-column'}
            className={
              viewPreset === 'compare' && selectedRoll && selectedUv
                ? 'grid grid-cols-1 gap-2.5 md:grid-cols-3 md:min-h-[300px] lg:flex-1 lg:min-h-0'
                : 'lg:flex-1 lg:min-h-0 lg:flex lg:flex-col lg:overflow-hidden'
            }
          >
            {viewPreset === 'compare' && selectedRoll && selectedUv && (
              <>
                <OriginalDesignComparisonPane
                  roll={selectedRoll}
                  effectiveWidthCm={selectedUv.repeatWidthCmDisplay}
                  effectiveLengthCm={selectedUv.repeatLengthCmDisplay}
                  probeUv={probeUv}
                  onProbeClick={(u, v) => setProbeUv({ u, v })}
                />

                <div
                  data-testid="gallery-compare-processed"
                  className="flex flex-col justify-between rounded-xl border border-[var(--fp-border)] bg-[#1A1E26] p-2.5 text-slate-100 h-full min-h-[300px]"
                >
                  <div className="flex items-center justify-between gap-1 pb-1.5 text-[11px]">
                    <span className="font-extrabold text-[var(--fp-cyan)]">2. الخامة المعالجة (Flat)</span>
                    <span className="font-num text-[10px] text-slate-300">
                      تباين {formatNum(effectiveLighting.contrast, 2)}
                    </span>
                  </div>
                  <div className="grid flex-1 place-items-center overflow-hidden rounded-lg border border-white/10 bg-[#12151C] p-2 min-h-[210px]">
                    {processedUrl ? (
                      <img
                        src={processedUrl}
                        alt={selectedRoll.name}
                        className="max-h-[260px] max-w-full rounded object-contain shadow"
                      />
                    ) : (
                      <div className="text-[11px] text-slate-400">جارٍ تجهيز المعاينة المعالجة…</div>
                    )}
                  </div>
                  {probeResult && (
                    <div
                      data-testid="gallery-color-probe-readout"
                      className="mt-1.5 flex flex-wrap items-center justify-between gap-1 rounded-lg border border-white/10 bg-[#0F131A] px-2 py-1 text-[10px] font-num"
                    >
                      <span className="flex items-center gap-1">
                        <Pipette className="h-3 w-3 text-[var(--fp-gold)]" />
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-sm border border-white/25"
                          style={{ background: probeResult.hexOriginal }}
                        />
                        <span>{probeResult.hexOriginal}</span>
                      </span>
                      <span className="flex items-center gap-1">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-sm border border-white/25"
                          style={{ background: probeResult.hexProcessed }}
                        />
                        <span>{probeResult.hexProcessed}</span>
                      </span>
                      <span
                        className={
                          probeResult.deltaEProcessed <= 2
                            ? 'text-emerald-400 font-bold'
                            : probeResult.deltaEProcessed <= 5
                              ? 'text-amber-400 font-bold'
                              : 'text-red-400 font-bold'
                        }
                      >
                        ΔE00: {formatNum(probeResult.deltaEProcessed, 2)}
                      </span>
                    </div>
                  )}
                </div>
              </>
            )}

            <div
              className={
                viewPreset === 'compare' && selectedRoll && selectedUv
                  ? 'flex flex-col rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2 h-full min-h-[260px]'
                  : 'lg:flex-1 lg:min-h-0 lg:flex lg:flex-col'
              }
            >
              {viewPreset === 'compare' && selectedRoll && selectedUv && (
                <div className="flex flex-wrap items-center justify-between gap-1 px-1 pb-1.5 text-[11px]">
                  <span className="font-extrabold text-[var(--fp-cyan)]">3. الرول 3D</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setInspectSpinDeg((d) => (d + 45) % 360)}
                      className="flex items-center gap-0.5 rounded border border-[var(--fp-border)] px-1.5 py-0.5 text-[10px] hover:border-[var(--fp-gold)]"
                      title="تدوير الرول للفحص"
                    >
                      <RotateCw className="h-2.5 w-2.5" /> تدوير
                    </button>
                    <button
                      type="button"
                      onClick={() => applyDisplayMode(effectiveLighting.displayMode === 'accurate' ? 'realistic' : 'accurate')}
                      className="rounded border border-[var(--fp-border)] px-1.5 py-0.5 text-[10px] hover:border-[var(--fp-cyan)]"
                    >
                      {effectiveLighting.displayMode === 'accurate' ? 'محايدة ✓' : 'مطابقة لونية'}
                    </button>
                  </div>
                </div>
              )}
              <div className={viewPreset === 'compare' && selectedRoll && selectedUv ? 'flex-1 min-h-0' : 'lg:flex-1 lg:min-h-0 lg:flex lg:flex-col'}>
                <RollGalleryCanvas3D
                  ref={canvasRef}
                  gallery={gallery}
                  catalog={catalog}
                  viewPreset={viewPreset}
                  inspectSpinDeg={inspectSpinDeg}
                  onSelectRoll={(id) => {
                    setInspectSpinDeg(0);
                    updateGallery((prev) => ({ ...prev, selectedRollId: id }));
                  }}
                />
              </div>
            </div>
          </div>

          {/* Roll Order Strip Cards (pinned below 3D showroom) */}
          <section className="shrink-0 rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-2.5 space-y-2 lg:max-h-[34vh] lg:overflow-y-auto fp-scroll">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div data-testid="gallery-roll-count-badge" className="text-xs font-bold text-[var(--fp-gold)]">
                  {tr('ترتيب الرولات على المنصة')} (<span className="font-num">{gallery.rolls.length}</span> / {GALLERY_LIMITS.MAX_ROLLS})
                </div>
                <button
                  type="button"
                  data-testid="gallery-select-all-btn"
                  onClick={toggleSelectAllRolls}
                  className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold whitespace-nowrap transition-colors ${
                    allRollsSelected
                      ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                      : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                  }`}
                >
                  {allRollsSelected ? <CheckSquare className="h-3 w-3" /> : <Square className="h-3 w-3" />}
                  <span>{allRollsSelected ? tr('إلغاء تحديد الكل') : tr('تحديد الكل')}</span>
                </button>
                {multiSelectedIds.length > 0 && (
                  <span
                    data-testid="gallery-selected-count-badge"
                    className="rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold font-num text-[var(--fp-cyan)]"
                  >
                    {tr('محدد:')} {multiSelectedIds.length}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <label
                  data-testid="gallery-upload-btn"
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--fp-cyan)]/60 bg-sky-500/10 px-2.5 py-1.5 text-xs font-semibold text-[var(--fp-cyan)] hover:bg-sky-500/20 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{tr('رفع تصاميم متعددة')}</span>
                  <input
                    type="file"
                    data-testid="gallery-upload-input"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    className="hidden"
                    onChange={handleUploadMultipleImages}
                  />
                </label>
                <button
                  type="button"
                  data-testid="gallery-pick-catalog-btn"
                  onClick={() => setCatalogPickerMode((m) => (m === 'add' ? 'closed' : 'add'))}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--fp-border)] px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-500/10 whitespace-nowrap"
                >
                  <Layers className="h-3.5 w-3.5 text-[var(--fp-gold)]" />
                  <span>{tr('إضافة من الكتالوج')}</span>
                </button>
                <button
                  type="button"
                  data-testid="gallery-add-preset-btn"
                  onClick={() => handleSetRollCount(gallery.rolls.length + 1)}
                  className="flex items-center gap-1 rounded-lg bg-[#F5C451] px-2.5 py-1.5 text-xs font-extrabold text-[#080F1D] hover:brightness-105 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{tr('إضافة رول')}</span>
                </button>
              </div>
            </div>

            {/* Bulk Customization Toolbar for Selected Rolls */}
            {multiSelectedIds.length > 0 && (
              <div
                data-testid="gallery-bulk-edit-panel"
                className="flex flex-wrap items-end gap-2 rounded-xl border border-[var(--fp-cyan)]/45 bg-sky-500/10 p-2.5"
              >
                <div className="min-w-[110px] space-y-0.5">
                  <span className="block text-[10px] font-bold text-[var(--fp-cyan)]">
                    {tr('تخصيص المحدد')} ({multiSelectedIds.length})
                  </span>
                  <span className="block text-[9.5px] text-[var(--fp-muted)]">
                    {tr('اترك أي خانة فارغة لعدم تغييرها')}
                  </span>
                </div>
                <label className="w-24 space-y-0.5">
                  <span className="text-[10px] text-[var(--fp-muted)]">{tr('الارتفاع (m)')}</span>
                  <EnglishNumberInput
                    data-testid="gallery-bulk-height-input"
                    value={bulkHeight}
                    placeholder={locale === 'ar' ? 'مثل 4' : 'e.g. 4'}
                    onValueChange={setBulkHeight}
                    className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-xs font-num"
                  />
                </label>
                <label className="w-24 space-y-0.5">
                  <span className="text-[10px] text-[var(--fp-muted)]">{tr('القطر (cm)')}</span>
                  <EnglishNumberInput
                    data-testid="gallery-bulk-diameter-input"
                    value={bulkDiameter}
                    placeholder={locale === 'ar' ? 'مثل 48' : 'e.g. 48'}
                    onValueChange={setBulkDiameter}
                    className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-xs font-num"
                  />
                </label>
                <label className="w-28 space-y-0.5">
                  <span className="text-[10px] text-[var(--fp-muted)]">{tr('التكرارات رأسياً')}</span>
                  <EnglishNumberInput
                    data-testid="gallery-bulk-repeat-input"
                    value={bulkRepeatCount}
                    placeholder={locale === 'ar' ? 'مثل 6' : 'e.g. 6'}
                    onValueChange={setBulkRepeatCount}
                    className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-xs font-num"
                  />
                </label>
                <button
                  type="button"
                  data-testid="gallery-bulk-apply-btn"
                  onClick={handleApplyBulkCustomization}
                  className="h-8 rounded-lg bg-[#10B981] px-3 text-[11px] font-extrabold text-[#080F1D] hover:brightness-105 whitespace-nowrap"
                >
                  {tr('تطبيق على المحدد')} ({multiSelectedIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMultiSelectedIds([])}
                  className="h-8 rounded-lg border border-[var(--fp-border)] px-2.5 text-[11px] font-semibold text-[var(--fp-muted)] hover:text-[var(--fp-text)]"
                >
                  {tr('إلغاء')}
                </button>
              </div>
            )}

            {catalogPickerMode !== 'closed' && (
              <div className="space-y-2 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-[var(--fp-gold)]">
                    {catalogPickerMode === 'replace'
                      ? 'اختر خامة من الكتالوج لاستبدال الرول المحدد:'
                      : 'اختر خامة من الكتالوج لإضافتها للمنصة:'}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCatalogPickerMode((m) => (m === 'replace' ? 'add' : 'replace'))}
                      className="text-[var(--fp-cyan)] hover:underline"
                    >
                      {catalogPickerMode === 'replace' ? 'التبديل إلى إضافة جديدة' : 'استبدال الرول المحدد'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatalogPickerMode('closed')}
                      className="text-[var(--fp-muted)] hover:text-[var(--fp-text)]"
                    >
                      إغلاق
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {catalog.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`gallery-catalog-item-${item.id}`}
                      onClick={() => void handleSelectCatalogItem(item.id)}
                      className="flex items-center gap-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-1.5 text-right hover:border-[var(--fp-gold)]"
                    >
                      <img
                        src={item.textureUrl || item.imageUrl}
                        alt={item.name}
                        className="h-9 w-9 shrink-0 rounded object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <span className="truncate text-[11px] font-semibold">{item.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-2 overflow-x-auto fp-scroll pb-1">
              {gallery.rolls.map((roll, idx) => {
                const active = roll.id === selectedRoll?.id;
                const checked = multiSelectedIds.includes(roll.id);
                return (
                  <div
                    key={roll.id}
                    data-testid={`gallery-roll-card-${idx}`}
                    className={`relative w-40 shrink-0 rounded-xl border p-2 transition-colors ${
                      checked
                        ? 'border-[var(--fp-cyan)] ring-1 ring-[var(--fp-cyan)]/50 bg-sky-500/10'
                        : active
                          ? 'border-[var(--fp-gold)] bg-amber-500/10'
                          : 'border-[var(--fp-border)] bg-[var(--fp-panel)]'
                    }`}
                  >
                    <label
                      title="تحديد هذا الرول للتخصيص الجماعي"
                      onClick={(e) => e.stopPropagation()}
                      className="absolute top-3 right-3 z-10 grid h-5 w-5 cursor-pointer place-items-center rounded border border-white/30 bg-[#080F1D]/80 backdrop-blur-sm"
                    >
                      <input
                        type="checkbox"
                        data-testid={`gallery-roll-check-${idx}`}
                        checked={checked}
                        onChange={() => toggleRollMultiSelect(roll.id)}
                        className="h-3.5 w-3.5 accent-[#38BDF8]"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setInspectSpinDeg(0);
                        updateGallery((prev) => ({ ...prev, selectedRollId: roll.id }));
                      }}
                      className="w-full text-right space-y-1.5"
                    >
                      <img
                        src={roll.imageUrl}
                        alt={roll.name}
                        className="h-14 w-full rounded-lg object-cover border border-white/10"
                        referrerPolicy="no-referrer"
                      />
                      <div className="truncate text-[11px] font-bold">
                        <span className="font-num text-[var(--fp-gold)]">{idx + 1}.</span> {roll.name}
                      </div>
                      <div className="truncate whitespace-nowrap text-[10px] text-[var(--fp-muted)] font-num">
                        H {formatNum(roll.heightM, 1)}m · Ø {Math.round(roll.diameterCm)}cm · ×{formatNum(roll.repeatCountVertical, 1)}
                        {roll.sku ? ` · ${roll.sku}` : ''}
                      </div>
                    </button>
                    <div className="mt-2 flex items-center justify-between gap-1 border-t border-[var(--fp-border)] pt-1.5">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          data-testid={`gallery-move-prev-${idx}`}
                          disabled={idx === 0}
                          onClick={() => handleMoveRoll(idx, -1)}
                          className="grid h-6 w-6 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10 disabled:opacity-35"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          data-testid={`gallery-move-next-${idx}`}
                          disabled={idx === gallery.rolls.length - 1}
                          onClick={() => handleMoveRoll(idx, 1)}
                          className="grid h-6 w-6 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10 disabled:opacity-35"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => handleDuplicateRoll(roll)}
                          className="grid h-6 w-6 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRoll(roll.id)}
                          disabled={gallery.rolls.length <= 1}
                          className="grid h-6 w-6 place-items-center rounded border border-red-500/40 text-red-400 hover:bg-red-500/10 disabled:opacity-35"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Independently scrollable Controls Sidebar separated cleanly from pinned 3D Showroom */}
        <aside
          data-testid="gallery-controls-sidebar"
          className="space-y-3 min-w-0 lg:h-full lg:overflow-y-auto fp-scroll lg:overscroll-contain lg:pe-1.5 lg:pb-8"
        >
          {/* Showroom Architecture, Floor & Quality */}
          <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-3.5 space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--fp-border)] pb-2">
              <h2 className="text-xs font-extrabold text-[var(--fp-gold)]">{tr('إعدادات المعرض والمنصة')}</h2>
              <button
                type="button"
                onClick={resetGalleryDemo}
                className="text-[11px] font-semibold text-[var(--fp-cyan)] hover:underline"
              >
                {tr('استعادة الافتراضي')}
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-[var(--fp-muted)]">{tr('عنوان لوحة المعرض')}</span>
              <input
                type="text"
                data-testid="gallery-collection-name"
                value={gallery.collectionName}
                onChange={(e) =>
                  updateGallery((prev) => ({ ...prev, collectionName: e.target.value }))
                }
                className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2.5 py-1.5 text-xs"
              />
            </label>

            <div className="space-y-1">
              <span className="text-[11px] text-[var(--fp-muted)]">{tr('قالب العرض المعماري (4 قوالب)')}</span>
              <div className="grid grid-cols-1 gap-1.5">
                {GALLERY_TEMPLATES.map((tpl) => {
                  const active = gallery.template === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      data-testid={`gallery-template-${tpl.id}`}
                      onClick={() =>
                        updateGallery((prev) => ({ ...prev, template: tpl.id as GalleryTemplate }))
                      }
                      className={`rounded-lg border px-2.5 py-1.5 text-start transition-colors ${
                        active
                          ? 'border-[var(--fp-gold)] bg-amber-500/15'
                          : 'border-[var(--fp-border)] hover:border-[var(--fp-cyan)]'
                      }`}
                    >
                      <div className="text-xs font-bold">{tr(tpl.label)}</div>
                      <div className="text-[10px] text-[var(--fp-muted)]">{tr(tpl.subtitle)}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[var(--fp-muted)]">{tr('عدد الرولات (1-16)')}</span>
                <EnglishNumberInput
                  data-testid="gallery-roll-count-input"
                  value={gallery.rolls.length}
                  onValueChange={(raw) => {
                    const v = Number(raw);
                    if (raw !== '' && Number.isFinite(v) && v >= 1) handleSetRollCount(v);
                  }}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2.5 py-1.5 text-xs font-num"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[var(--fp-muted)]">{tr('التباعد (cm)')}</span>
                  <span className="font-num">{Math.round(gallery.spacingCm)} cm</span>
                </div>
                <input
                  type="range"
                  min={GALLERY_LIMITS.MIN_SPACING_CM}
                  max={GALLERY_LIMITS.MAX_SPACING_CM}
                  value={Math.round(gallery.spacingCm)}
                  onChange={(e) =>
                    updateGallery((prev) => ({ ...prev, spacingCm: Number(e.target.value) }))
                  }
                  className="w-full accent-[#38BDF8] mt-1.5"
                />
              </label>
            </div>

            {/* Quick Spacing Presets (2/4/8/24 cm) */}
            <div className="grid grid-cols-4 gap-1">
              {GALLERY_SPACING_PRESETS.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  data-testid={`gallery-spacing-${sp.cm}`}
                  onClick={() => updateGallery((prev) => ({ ...prev, spacingCm: sp.cm }))}
                  className={`rounded border py-1 text-[10px] font-bold ${
                    Math.round(gallery.spacingCm) === sp.cm
                      ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                      : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                  }`}
                >
                  {sp.cm}cm
                </button>
              ))}
            </div>

            {/* Floor Carpet Modes (FP14-09) */}
            <div className="space-y-1.5 border-t border-[var(--fp-border)] pt-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-[var(--fp-text)] flex items-center gap-1">
                  <LayoutGrid className="h-3 w-3 text-[var(--fp-gold)]" />
                  <span>{tr('أرضية المعرض')}</span>
                </span>
                <button
                  type="button"
                  data-testid="gallery-carpet-floor-btn"
                  onClick={() =>
                    updateGallery((prev) => {
                      const nextOn = !prev.carpetFloorFromSelectedRoll && prev.floorMode !== 'full';
                      return {
                        ...prev,
                        carpetFloorFromSelectedRoll: nextOn,
                        floorMode: nextOn ? 'full' : 'showroom',
                      };
                    })
                  }
                  className="text-[10px] font-semibold text-[var(--fp-cyan)] hover:underline"
                >
                  {activeFloorMode === 'full' ? tr('إرجاع للرخام') : tr('تغطية كاملة')}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {FLOOR_MODES.map((fm) => (
                  <button
                    key={fm.id}
                    type="button"
                    data-testid={`gallery-floor-mode-${fm.id}`}
                    onClick={() =>
                      updateGallery((prev) => ({
                        ...prev,
                        floorMode: fm.id,
                        carpetFloorFromSelectedRoll: fm.id === 'full',
                      }))
                    }
                    className={`rounded border py-1 text-[10px] font-semibold ${
                      activeFloorMode === fm.id
                        ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                        : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                    }`}
                  >
                    {tr(fm.label)}
                  </button>
                ))}
              </div>
              {activeFloorMode !== 'showroom' && selectedRoll && selectedUv && (
                <div className="space-y-1">
                  <div
                    data-testid="gallery-carpet-floor-readout"
                    className="rounded-lg border border-[var(--fp-gold)]/30 bg-amber-500/10 px-2 py-1 text-[10px] text-[var(--fp-gold)]"
                  >
                    {selectedRollIsPlain ? (
                      <span>مفروش بموكيت سادة متصل «{selectedRoll.name}»</span>
                    ) : (
                      (() => {
                        const floorUv = computeShowroomFloorUvRepeat(selectedRoll, 52, 38);
                        return (
                          <span>
                            مفروش بـ «{selectedRoll.name}» · وحدة{' '}
                            <span className="font-num" dir="ltr">
                              {formatNum(selectedUv.repeatWidthCmDisplay)}×{formatNum(selectedUv.repeatLengthCmDisplay)}cm
                            </span>{' '}
                            ({formatNum(floorUv.repeatX, 1)}×{formatNum(floorUv.repeatY, 1)})
                          </span>
                        );
                      })()
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {ORIENTATION_OPTIONS.map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => updateGallery((prev) => ({ ...prev, floorRotationDeg: deg }))}
                        className={`rounded border py-0.5 text-[10px] font-num ${
                          (gallery.floorRotationDeg ?? 0) === deg
                            ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                            : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Label Modes, Quality Preset & Camera FOV */}
            <div className="space-y-1.5 border-t border-[var(--fp-border)] pt-2">
              <span className="text-[11px] text-[var(--fp-muted)]">وضع التسميات</span>
              <div className="grid grid-cols-2 gap-1">
                {LABEL_MODES.map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    data-testid={`gallery-label-mode-${lm.id}`}
                    onClick={() =>
                      updateGallery((prev) => ({
                        ...prev,
                        labelMode: lm.id,
                        showMaterialNames: lm.id === 'names' || lm.id === 'numbers',
                        showCollectionTitle: lm.id !== 'clean',
                        showHeightIndicator: lm.id === 'names' || lm.id === 'numbers',
                      }))
                    }
                    className={`rounded border py-1 text-[10px] font-bold ${
                      activeLabelMode === lm.id
                        ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                        : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                    }`}
                  >
                    {lm.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="space-y-0.5">
                  <span className="text-[10px] text-[var(--fp-muted)]">دقة وجودة العرض</span>
                  <select
                    data-testid="gallery-quality-select"
                    value={gallery.qualityPreset ?? 'auto'}
                    onChange={(e) =>
                      updateGallery((prev) => ({
                        ...prev,
                        qualityPreset: e.target.value as GalleryQualityPreset,
                      }))
                    }
                    className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1 text-[11px]"
                  >
                    {GALLERY_QUALITY_PRESETS.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-0.5">
                  <div className="flex justify-between text-[10px]">
                    <span className="text-[var(--fp-muted)]">عدسة FOV</span>
                    <span className="font-num">{Math.round(gallery.cameraFovDeg ?? 34)}°</span>
                  </div>
                  <input
                    type="range"
                    min="24"
                    max="54"
                    value={Math.round(gallery.cameraFovDeg ?? 34)}
                    onChange={(e) =>
                      updateGallery((prev) => ({ ...prev, cameraFovDeg: Number(e.target.value) }))
                    }
                    className="w-full accent-[#38BDF8] mt-1"
                  />
                </label>
              </div>
            </div>

            {/* Side Decorative Racks (FP14-07) */}
            <div className="space-y-1.5 border-t border-[var(--fp-border)] pt-2 text-[11px]">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-semibold">الرولات الجانبية الديكورية</span>
                <input
                  type="checkbox"
                  data-testid="gallery-toggle-side-decor"
                  checked={gallery.showSideDecorRolls !== false}
                  onChange={(e) =>
                    updateGallery((prev) => ({ ...prev, showSideDecorRolls: e.target.checked }))
                  }
                  className="accent-[#F5C451]"
                />
              </label>
              {gallery.showSideDecorRolls !== false && (
                <div className="space-y-1.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] p-2">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-[var(--fp-muted)]">العدد لكل جانب:</span>
                    <span className="font-num font-bold">{gallery.sideDecorCount ?? 3}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="5"
                    step="1"
                    value={gallery.sideDecorCount ?? 3}
                    onChange={(e) =>
                      updateGallery((prev) => ({ ...prev, sideDecorCount: Number(e.target.value) }))
                    }
                    className="w-full accent-[#F5C451]"
                  />
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[var(--fp-muted)]">إضاءة الخلفية:</span>
                    <span className="font-num">{formatNum(gallery.sideDecorLightIntensity ?? 0.65, 2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0.2"
                    max="1.4"
                    step="0.05"
                    value={gallery.sideDecorLightIntensity ?? 0.65}
                    onChange={(e) =>
                      updateGallery((prev) => ({ ...prev, sideDecorLightIntensity: Number(e.target.value) }))
                    }
                    className="w-full accent-[#38BDF8]"
                  />
                  <div className="grid grid-cols-2 gap-1">
                    {([
                      ['neutral', 'ألوان هادئة'],
                      ['catalog', 'من المجموعة'],
                    ] as const).map(([m, lbl]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => updateGallery((prev) => ({ ...prev, sideDecorPaletteMode: m }))}
                        className={`rounded border py-0.5 text-[10px] font-bold ${
                          (gallery.sideDecorPaletteMode ?? 'neutral') === m
                            ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                            : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Lighting & Color Fidelity Controls (FP14-03) */}
          <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between border-b border-[var(--fp-border)] pb-1.5">
              <h2 className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--fp-gold)]">
                <SunMedium className="h-3.5 w-3.5" />
                <span>{tr('الإضاءة ودقة الألوان')}</span>
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="gallery-reset-lighting-btn"
                  onClick={handleResetLighting}
                  className="text-[10px] font-semibold text-[var(--fp-muted)] hover:text-[var(--fp-text)]"
                >
                  {tr('استعادة')}
                </button>
                <button
                  type="button"
                  data-testid="gallery-neutral-light-btn"
                  onClick={() => applyDisplayMode(effectiveLighting.displayMode === 'accurate' ? 'realistic' : 'accurate')}
                  className="text-[10px] font-bold text-[var(--fp-cyan)] hover:underline"
                >
                  {effectiveLighting.displayMode === 'accurate' ? tr('العودة للواقعي') : tr('مطابقة لونية')}
                </button>
              </div>
            </div>
            <label className="flex items-center justify-between text-[11px] cursor-pointer">
              <span>{tr('حفظ اللون الأصلي للخامة')}</span>
              <input
                type="checkbox"
                checked={effectiveLighting.preserveOriginalColor}
                onChange={(e) => updateLightingPatch({ preserveOriginalColor: e.target.checked })}
                className="accent-[#F5C451]"
              />
            </label>
            {(
              [
                ['exposure', 'التعريض (Exposure)', 0.6, 1.4, 0.02],
                ['ambientIntensity', 'المحيطية (Ambient)', 0.1, 1.4, 0.04],
                ['directIntensity', 'المباشرة (Direct)', 0.0, 1.8, 0.05],
                ['envIntensity', 'البيئة (Env)', 0.0, 0.8, 0.02],
                ['contrast', 'التباين (Contrast)', 0.8, 1.35, 0.02],
              ] as const
            ).map(([key, label, min, max, step]) => (
              <label key={key} className="block space-y-0.5 text-[10px]">
                <div className="flex justify-between">
                  <span className="text-[var(--fp-muted)]">{label}</span>
                  <span className="font-num">{formatNum(effectiveLighting[key], 2)}</span>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={effectiveLighting[key]}
                  onChange={(e) => updateLightingPatch({ [key]: Number(e.target.value) })}
                  className="w-full accent-[#F5C451]"
                />
              </label>
            ))}
            <label className="block space-y-0.5 text-[10px]">
              <div className="flex justify-between">
                <span className="text-[var(--fp-muted)]">حرارة الضوء (Kelvin)</span>
                <span className="font-num">{effectiveLighting.temperatureK} K</span>
              </div>
              <input
                type="range"
                min="3200"
                max="7000"
                step="100"
                value={effectiveLighting.temperatureK}
                onChange={(e) => updateLightingPatch({ temperatureK: Number(e.target.value) })}
                className="w-full accent-[#38BDF8]"
              />
            </label>
          </section>

          {/* Selected Roll Inspector */}
          {selectedRoll && selectedUv && (
            <section
              data-testid="gallery-roll-inspector"
              className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-[var(--fp-border)] pb-2">
                <h2 className="text-xs font-extrabold text-[var(--fp-cyan)]">خصائص الرول المحدد</h2>
                <button
                  type="button"
                  data-testid="gallery-open-flat-preview"
                  onClick={() => setPreviewModalOpen(true)}
                  className="flex items-center gap-1 rounded-md border border-[var(--fp-gold)]/55 bg-amber-500/10 px-2 py-1 text-[11px] font-bold text-[var(--fp-gold)] hover:bg-amber-500/20"
                >
                  <Grid3X3 className="h-3 w-3" />
                  <span>{selectedRollIsPlain ? 'قص / تهذيب' : 'معاينة 3×3 / قص'}</span>
                </button>
              </div>

              <label className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] cursor-pointer">
                <span className="font-bold text-emerald-300">نمط موكيت سادة متصل</span>
                <input
                  type="checkbox"
                  data-testid="gallery-plain-carpet-toggle"
                  checked={selectedRollIsPlain}
                  onChange={(e) =>
                    updateSelectedRoll((r) => ({
                      ...r,
                      isPlainCarpet: e.target.checked,
                      plainCarpetScale: r.plainCarpetScale ?? 1,
                    }))
                  }
                  className="accent-[#10B981]"
                />
              </label>

              <div className="grid grid-cols-[1fr_92px] gap-1.5">
                <label className="block space-y-1">
                  <span className="text-[10px] text-[var(--fp-muted)]">اسم الخامة</span>
                  <input
                    type="text"
                    value={selectedRoll.name}
                    onChange={(e) => updateSelectedRoll((r) => ({ ...r, name: e.target.value }))}
                    className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1 text-xs"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-[var(--fp-muted)]">كود SKU</span>
                  <input
                    type="text"
                    value={selectedRoll.sku ?? ''}
                    placeholder="FL-201"
                    onChange={(e) => updateSelectedRoll((r) => ({ ...r, sku: e.target.value }))}
                    className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1 text-xs font-num"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <label
                  data-testid="gallery-replace-image-btn"
                  className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-[var(--fp-cyan)]/50 bg-sky-500/10 px-2 py-1.5 text-[11px] font-bold text-[var(--fp-cyan)] hover:bg-sky-500/20"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>استبدال الصورة</span>
                  <input
                    type="file"
                    data-testid="gallery-replace-image-input"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={handleReplaceSelectedRollImage}
                  />
                </label>
                <button
                  type="button"
                  data-testid="gallery-replace-catalog-btn"
                  onClick={() => setCatalogPickerMode('replace')}
                  className="flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border)] px-2 py-1.5 text-[11px] font-semibold hover:border-[var(--fp-gold)]"
                >
                  <Layers className="h-3.5 w-3.5 text-[var(--fp-gold)]" />
                  <span>من الكتالوج</span>
                </button>
              </div>

              {/* Floral / Botanical High-Detail Quick Swap (FP14) */}
              <div className="space-y-1">
                <span className="text-[10px] text-[var(--fp-muted)]">تصاميم أوراق عالية الدقة (FP14)</span>
                <div className="grid grid-cols-5 gap-1">
                  {GALLERY_FLORAL_DESIGNS.map((des) => (
                    <button
                      key={des.id}
                      type="button"
                      data-testid={`gallery-quick-design-${des.id}`}
                      onClick={() =>
                        void applySourceToRollById(selectedRoll.id, {
                          name: des.name,
                          imageUrl: des.imageUrl,
                          sku: des.sku,
                          colorCode: des.colorCode,
                          catalogItemId: null,
                          isPlainCarpet: false,
                        })
                      }
                      title={des.name}
                      className={`overflow-hidden rounded border ${
                        selectedRoll.imageUrl === des.imageUrl
                          ? 'border-[var(--fp-gold)] ring-1 ring-[var(--fp-gold)]'
                          : 'border-[var(--fp-border)]'
                      }`}
                    >
                      <img src={des.imageUrl} alt={des.name} className="h-8 w-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Wave Designs + Ribbed Plain Swatch Quick Swap */}
              <div className="space-y-1">
                <span className="text-[10px] text-[var(--fp-muted)]">تصاميم موج + عينة سادة</span>
                <div className="grid grid-cols-6 gap-1">
                  {GALLERY_DEFAULT_DESIGNS.map((des) => (
                    <button
                      key={des.id}
                      type="button"
                      data-testid={`gallery-quick-design-${des.id}`}
                      onClick={() =>
                        void applySourceToRollById(selectedRoll.id, {
                          name: des.name,
                          imageUrl: des.imageUrl,
                          catalogItemId: null,
                          isPlainCarpet: false,
                        })
                      }
                      title={des.name}
                      className={`overflow-hidden rounded border ${
                        selectedRoll.imageUrl === des.imageUrl
                          ? 'border-[var(--fp-gold)] ring-1 ring-[var(--fp-gold)]'
                          : 'border-[var(--fp-border)]'
                      }`}
                    >
                      <img src={des.imageUrl} alt={des.name} className="h-7 w-full object-cover" />
                    </button>
                  ))}
                  <button
                    type="button"
                    data-testid="gallery-quick-design-plain-ref"
                    onClick={() =>
                      void applySourceToRollById(selectedRoll.id, {
                        name: GALLERY_PLAIN_REFERENCE_SWATCH.name,
                        imageUrl: GALLERY_PLAIN_REFERENCE_SWATCH.imageUrl,
                        catalogItemId: null,
                        isPlainCarpet: true,
                      })
                    }
                    title={GALLERY_PLAIN_REFERENCE_SWATCH.name}
                    className={`overflow-hidden rounded border ${
                      selectedRoll.imageUrl === GALLERY_PLAIN_REFERENCE_SWATCH.imageUrl
                        ? 'border-emerald-400 ring-1 ring-emerald-400'
                        : 'border-[var(--fp-border)]'
                    }`}
                  >
                    <img
                      src={GALLERY_PLAIN_REFERENCE_SWATCH.imageUrl}
                      alt={GALLERY_PLAIN_REFERENCE_SWATCH.name}
                      className="h-7 w-full object-cover"
                    />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--fp-muted)]">ارتفاع الرول (m)</span>
                  <EnglishNumberInput
                    data-testid="gallery-roll-height-input"
                    value={selectedRoll.heightM}
                    onValueChange={(raw) => {
                      const v = Number(raw);
                      if (raw !== '' && Number.isFinite(v) && v >= GALLERY_LIMITS.MIN_HEIGHT_M) {
                        updateSelectedRoll((r) => applyRollRepeatUpdate(r, { heightM: v }));
                      }
                    }}
                    className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2.5 py-1.5 text-xs font-num"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--fp-muted)]">قطر اللفة (cm)</span>
                  <EnglishNumberInput
                    data-testid="gallery-roll-diameter-input"
                    value={selectedRoll.diameterCm}
                    onValueChange={(raw) => {
                      const v = Number(raw);
                      if (raw !== '' && Number.isFinite(v) && v >= GALLERY_LIMITS.MIN_DIAMETER_CM) {
                        updateSelectedRoll((r) => ({
                          ...r,
                          diameterCm: clampNumber(v, GALLERY_LIMITS.MIN_DIAMETER_CM, GALLERY_LIMITS.MAX_DIAMETER_CM),
                        }));
                      }
                    }}
                    className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2.5 py-1.5 text-xs font-num"
                  />
                </label>
              </div>

              {multiSelectedIds.length >= 2 && (
                <button
                  type="button"
                  data-testid="gallery-copy-to-selected-btn"
                  onClick={handleCopyInspectorToSelected}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-cyan)]/55 bg-sky-500/10 py-1.5 px-2 text-[11px] font-bold text-[var(--fp-cyan)] hover:bg-sky-500/20"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{tr('نسخ الأبعاد والتكرار للمحدد')} ({multiSelectedIds.length})</span>
                </button>
              )}

              {selectedRollIsPlain ? (
                <div
                  data-testid="gallery-plain-carpet-controls"
                  className="space-y-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-2.5"
                >
                  <div className="text-[11px] font-bold text-emerald-300">
                    تغليف متصل بدون تكرار نقشة
                  </div>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[var(--fp-muted)]">مقياس نعومة النسيج</span>
                      <span className="font-num text-[var(--fp-gold)]">
                        {formatNum(selectedRoll.plainCarpetScale ?? 1, 2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="gallery-plain-scale-input"
                      min="0.4"
                      max="2.2"
                      step="0.05"
                      value={selectedRoll.plainCarpetScale ?? 1}
                      onChange={(e) =>
                        updateSelectedRoll((r) => ({
                          ...r,
                          plainCarpetScale: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-[#10B981]"
                    />
                  </label>
                </div>
              ) : (
                <div className="space-y-2 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-2.5">
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      data-testid="gallery-mode-count"
                      onClick={() => updateSelectedRoll((r) => applyRollRepeatUpdate(r, { scaleMode: 'repeat_count' }))}
                      className={`rounded-md py-1 text-[11px] font-bold ${
                        selectedRoll.scaleMode === 'repeat_count'
                          ? 'bg-[#0E7490] text-white'
                          : 'text-[var(--fp-muted)]'
                      }`}
                    >
                      بعدد التكرارات
                    </button>
                    <button
                      type="button"
                      data-testid="gallery-mode-cm"
                      onClick={() => updateSelectedRoll((r) => applyRollRepeatUpdate(r, { scaleMode: 'repeat_cm' }))}
                      className={`rounded-md py-1 text-[11px] font-bold ${
                        selectedRoll.scaleMode === 'repeat_cm'
                          ? 'bg-[#0E7490] text-white'
                          : 'text-[var(--fp-muted)]'
                      }`}
                    >
                      بالمقاس (cm)
                    </button>
                  </div>
                  {selectedRoll.scaleMode === 'repeat_count' ? (
                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[var(--fp-muted)]">التكرارات رأسياً</span>
                        <span className="font-num text-[var(--fp-gold)]">
                          {formatNum(selectedUv.verticalRepeats)}
                        </span>
                      </div>
                      <EnglishNumberInput
                        data-testid="gallery-repeat-count-input"
                        value={selectedRoll.repeatCountVertical}
                        onValueChange={(raw) => {
                          const v = Number(raw);
                          if (raw !== '' && Number.isFinite(v) && v >= 0.25) {
                            updateSelectedRoll((r) => applyRollRepeatUpdate(r, { repeatCountVertical: v }));
                          }
                        }}
                        className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
                      />
                    </label>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="text-[10px] text-[var(--fp-muted)]">عرض الوحدة (cm)</span>
                        <EnglishNumberInput
                          data-testid="gallery-repeat-width-input"
                          value={selectedRoll.repeatWidthCm}
                          onValueChange={(raw) => {
                            const v = Number(raw);
                            if (raw !== '' && Number.isFinite(v) && v >= 10) {
                              updateSelectedRoll((r) => applyRollRepeatUpdate(r, { repeatWidthCm: v }));
                            }
                          }}
                          className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-xs font-num"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] text-[var(--fp-muted)]">طول الوحدة (cm)</span>
                        <EnglishNumberInput
                          data-testid="gallery-repeat-length-input"
                          value={selectedRoll.repeatLengthCm}
                          onValueChange={(raw) => {
                            const v = Number(raw);
                            if (raw !== '' && Number.isFinite(v) && v >= 10) {
                              updateSelectedRoll((r) => applyRollRepeatUpdate(r, { repeatLengthCm: v }));
                            }
                          }}
                          className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-xs font-num"
                        />
                      </label>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[10px] text-[var(--fp-muted)]">
                    <span data-testid="gallery-effective-unit-readout" className="font-num">
                      الفعلي: {formatNum(selectedUv.repeatWidthCmDisplay)}×{formatNum(selectedUv.repeatLengthCmDisplay)} cm
                    </span>
                    <button
                      type="button"
                      onClick={() => updateSelectedRoll((r) => applyRollRepeatUpdate(r, { aspectLocked: !r.aspectLocked }))}
                      className={selectedRoll.aspectLocked ? 'text-[var(--fp-gold)] font-bold' : ''}
                    >
                      {selectedRoll.aspectLocked ? 'تناسب مقفل' : 'حر'}
                    </button>
                  </div>
                </div>
              )}

              {/* Pattern Orientation 0/90/180/270 */}
              <div className="grid grid-cols-4 gap-1">
                {ORIENTATION_OPTIONS.map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    data-testid={`gallery-orient-${deg}`}
                    onClick={() => updateSelectedRoll((r) => applyRollOrientationUpdate(r, deg))}
                    className={`rounded-md border py-1 text-xs font-num font-bold ${
                      selectedRoll.orientationDeg === deg
                        ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                        : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                    }`}
                  >
                    {deg}°
                  </button>
                ))}
              </div>

              {/* Roll Surface & Realism Sliders (FP14-05) */}
              <div className="space-y-1.5 border-t border-[var(--fp-border)] pt-2 text-[10px]">
                <label className="block space-y-0.5">
                  <div className="flex justify-between">
                    <span className="text-[var(--fp-muted)]">تدوير الفحص المباشر (مؤقت)</span>
                    <span className="font-num text-[var(--fp-cyan)]">{inspectSpinDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min="-180"
                    max="180"
                    step="5"
                    value={inspectSpinDeg}
                    onChange={(e) => setInspectSpinDeg(Number(e.target.value))}
                    className="w-full accent-[#38BDF8]"
                  />
                </label>
                <label className="block space-y-0.5">
                  <div className="flex justify-between">
                    <span className="text-[var(--fp-muted)]">زاوية بدء اللف</span>
                    <span className="font-num">{Math.round(selectedRoll.wrapStartAngleDeg)}°</span>
                  </div>
                  <input
                    type="range"
                    min="-180"
                    max="180"
                    step="5"
                    value={Math.round(selectedRoll.wrapStartAngleDeg)}
                    onChange={(e) =>
                      updateSelectedRoll((r) => ({ ...r, wrapStartAngleDeg: Number(e.target.value) }))
                    }
                    className="w-full accent-[#F5C451]"
                  />
                </label>
                <label className="block space-y-0.5">
                  <div className="flex justify-between">
                    <span className="text-[var(--fp-muted)]">تظليل حواف الأسطوانة</span>
                    <span className="font-num">{formatNum(selectedRoll.edgeShadeIntensity ?? 0.44, 2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={selectedRoll.edgeShadeIntensity ?? 0.44}
                    onChange={(e) =>
                      updateSelectedRoll((r) => ({ ...r, edgeShadeIntensity: Number(e.target.value) }))
                    }
                    className="w-full accent-[#F5C451]"
                  />
                </label>
                <label className="block space-y-0.5">
                  <div className="flex justify-between">
                    <span className="text-[var(--fp-muted)]">عمق الوبرة (Pile)</span>
                    <span className="font-num">{formatNum(selectedRoll.pileIntensity ?? 0.55, 2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1.5"
                    step="0.05"
                    value={selectedRoll.pileIntensity ?? 0.55}
                    onChange={(e) =>
                      updateSelectedRoll((r) => ({ ...r, pileIntensity: Number(e.target.value) }))
                    }
                    className="w-full accent-[#10B981]"
                  />
                </label>
                <label className="block space-y-0.5">
                  <div className="flex justify-between">
                    <span className="text-[var(--fp-muted)]">حدة التفاصيل الدقيقة</span>
                    <span className="font-num">{formatNum(selectedRoll.detailSharpness ?? 0, 2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={selectedRoll.detailSharpness ?? 0}
                    onChange={(e) =>
                      updateSelectedRoll((r) => ({ ...r, detailSharpness: Number(e.target.value) }))
                    }
                    className="w-full accent-[#38BDF8]"
                  />
                </label>
              </div>
            </section>
          )}
        </aside>
      </div>

      {/* Commercial Export Dialog (FP14-11) */}
      {exportOpen && (
        <div
          data-testid="gallery-export-modal"
          className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--fp-border)] pb-2">
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[var(--fp-gold)]">
                <Camera className="h-4 w-4" />
                <span>تصدير لقطة المعرض الاحترافية</span>
              </h3>
              <button
                type="button"
                onClick={() => setExportOpen(false)}
                className="rounded p-1 hover:bg-slate-500/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(['png', 'jpeg', 'webp'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  data-testid={`export-fmt-${fmt}`}
                  onClick={() => setExportFormat(fmt)}
                  className={`rounded-lg border py-1.5 text-xs font-bold uppercase ${
                    exportFormat === fmt
                      ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                      : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <span className="text-[11px] text-[var(--fp-muted)]">الدقة</span>
              <div className="grid grid-cols-5 gap-1">
                {GALLERY_EXPORT_RESOLUTIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    data-testid={`export-res-${r.id}`}
                    onClick={() => setExportResId(r.id)}
                    className={`rounded border py-1 text-[10px] font-bold ${
                      exportResId === r.id
                        ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                        : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setExportResId('custom')}
                  className={`rounded border py-1 text-[10px] font-bold ${
                    exportResId === 'custom'
                      ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                      : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                  }`}
                >
                  مخصص
                </button>
              </div>
            </div>

            {exportResId === 'custom' ? (
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5 text-[10px]">
                  <span>العرض (px)</span>
                  <EnglishNumberInput
                    value={exportCustomW}
                    onValueChange={(raw) => {
                      const v = Number(raw);
                      if (Number.isFinite(v) && v >= 320) setExportCustomW(Math.round(v));
                    }}
                    className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1 text-xs font-num"
                  />
                </label>
                <label className="space-y-0.5 text-[10px]">
                  <span>الارتفاع (px)</span>
                  <EnglishNumberInput
                    value={exportCustomH}
                    onValueChange={(raw) => {
                      const v = Number(raw);
                      if (Number.isFinite(v) && v >= 320) setExportCustomH(Math.round(v));
                    }}
                    className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1 text-xs font-num"
                  />
                </label>
              </div>
            ) : (
              <div className="space-y-1">
                <span className="text-[11px] text-[var(--fp-muted)]">نسبة الأبعاد</span>
                <div className="grid grid-cols-5 gap-1">
                  {GALLERY_EXPORT_ASPECTS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      data-testid={`export-aspect-${a.id}`}
                      onClick={() => setExportAspectId(a.id)}
                      className={`rounded border py-1 text-[10px] font-num font-bold ${
                        exportAspectId === a.id
                          ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                          : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                      }`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5 border-t border-[var(--fp-border)] pt-2 text-[11px]">
              <div className="grid grid-cols-2 gap-1">
                {LABEL_MODES.map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => setExportLabelMode(lm.id)}
                    className={`rounded border py-1 text-[10px] font-bold ${
                      exportLabelMode === lm.id
                        ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                        : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
                    }`}
                  >
                    {lm.label}
                  </button>
                ))}
              </div>
              <label className="flex items-center justify-between cursor-pointer">
                <span>صورة نظيفة تماماً (بدون نصوص)</span>
                <input type="checkbox" checked={exportCleanMode} onChange={(e) => setExportCleanMode(e.target.checked)} className="accent-[#F5C451]" />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>تضمين كود SKU والمقاسات</span>
                <input
                  type="checkbox"
                  checked={exportIncludeSku}
                  onChange={(e) => {
                    setExportIncludeSku(e.target.checked);
                    setExportIncludeDims(e.target.checked);
                  }}
                  className="accent-[#F5C451]"
                />
              </label>
              <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
                <input
                  type="text"
                  value={exportWatermark}
                  placeholder="علامة مائية اختيارية (مثال: اسم المعرض)"
                  onChange={(e) => setExportWatermark(e.target.value)}
                  className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2 py-1 text-[11px]"
                />
                <label className="cursor-pointer rounded border border-[var(--fp-border)] px-2 py-1 text-[10px] font-bold hover:border-[var(--fp-gold)]">
                  <span>{exportLogoUrl ? 'تغيير الشعار' : 'رفع شعار'}</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleUploadExportLogo} />
                </label>
              </div>
            </div>

            <button
              type="button"
              data-testid="export-confirm-btn"
              disabled={exportBusy}
              onClick={() => void handleCommercialExport()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] py-2 text-xs font-extrabold text-[#080F1D] hover:brightness-105 disabled:opacity-50"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{exportBusy ? 'جارٍ التصيير والتصدير…' : 'تصدير وتحميل الصورة الآن'}</span>
            </button>
          </div>
        </div>
      )}

      {selectedRoll && selectedUv && (
        <FlatRepeatPreviewModal
          open={previewModalOpen}
          title={selectedRoll.name}
          imageUrl={selectedRoll.imageUrl}
          repeatWidthCm={selectedUv.repeatWidthCmDisplay}
          repeatLengthCm={selectedUv.repeatLengthCmDisplay}
          aspectLocked={selectedRoll.aspectLocked}
          orientationDeg={selectedRoll.orientationDeg}
          cropRect={selectedRoll.cropRect}
          allowCropEdit={true}
          allowApplyToScene={true}
          onClose={() => setPreviewModalOpen(false)}
          onApply={(next) => {
            const isRot90 = selectedRoll.orientationDeg === 90 || selectedRoll.orientationDeg === 270;
            const nextBaseW = isRot90 ? next.repeatLengthCm : next.repeatWidthCm;
            const nextBaseL = isRot90 ? next.repeatWidthCm : next.repeatLengthCm;
            updateSelectedRoll((r) => {
              let updated = applyRollRepeatUpdate(r, {
                repeatWidthCm: nextBaseW,
                repeatLengthCm: nextBaseL,
                aspectLocked: next.aspectLocked,
              });
              if (next.cropRect) {
                if (next.naturalWidth && next.naturalHeight) {
                  updated = applyRollCropUpdate(
                    { ...updated, repeatLengthCm: nextBaseL },
                    next.cropRect,
                    next.naturalWidth,
                    next.naturalHeight,
                  );
                } else {
                  updated = { ...updated, cropRect: next.cropRect };
                }
              }
              return updated;
            });
            setPreviewModalOpen(false);
            pushToast('success', 'تم تطبيق القص ومقاس التكرار على الرول المحدد.');
          }}
        />
      )}
    </div>
  );
}
