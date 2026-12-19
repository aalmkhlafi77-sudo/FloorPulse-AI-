import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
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
  Plus,
  RotateCcw,
  SunMedium,
  Trash2,
  Upload,
} from 'lucide-react';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import { GalleryPatternOrientation, GalleryTemplate, RollGalleryItem } from '../types';
import {
  GALLERY_DEFAULT_DESIGNS,
  GALLERY_LIMITS,
  GALLERY_TEMPLATES,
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
import { validateAndReadImageFile } from '../services/images/imageValidation';
import { formatNum, triggerDownload, uid } from '../utils/format';
import { EnglishNumberInput } from '../components/common/EnglishInputs';
import { GalleryViewPreset, RollGalleryCanvas3D, RollGalleryCanvasHandle } from '../components/gallery/RollGalleryCanvas3D';
import { FlatRepeatPreviewModal } from '../components/studio/FlatRepeatPreviewModal';

interface RollGalleryPageProps {
  store: FloorPulseStore;
}

const ORIENTATION_OPTIONS: GalleryPatternOrientation[] = [0, 90, 180, 270];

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
}: {
  roll: RollGalleryItem;
  effectiveWidthCm: number;
  effectiveLengthCm: number;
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
      const maxDim = 680;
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

  return (
    <div
      data-testid="gallery-compare-original"
      className="flex flex-col justify-between rounded-xl border border-[var(--fp-border)] bg-[#1F242D] p-3 text-slate-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 text-xs">
        <span className="font-extrabold text-[var(--fp-gold)]">ملف التصميم الأصلي (إضاءة محايدة)</span>
        <span className="rounded bg-slate-800/90 px-2 py-0.5 text-[10px] font-num text-slate-300">
          {isCropped ? 'مقصوص' : 'كامل الصورة 100%'} · <span dir="ltr">{roll.orientationDeg}°</span>
        </span>
      </div>

      <div className="grid flex-1 place-items-center overflow-hidden rounded-lg border border-white/10 bg-[#181C24] p-3 min-h-[240px]">
        <canvas
          ref={canvasRef}
          data-testid="gallery-compare-original-canvas"
          className="max-h-[290px] max-w-full rounded object-contain shadow-md"
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 font-num">
        <span>
          المقاس على الرول: {formatNum(effectiveWidthCm)} × {formatNum(effectiveLengthCm)} cm
        </span>
        {natDims && (
          <span>
            الأصل: {natDims.w}×{natDims.h} px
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

  const updateSelectedRoll = (updater: (roll: RollGalleryItem) => RollGalleryItem) => {
    if (!selectedRoll) return;
    updateGallery((prev) => ({
      ...prev,
      rolls: prev.rolls.map((r) => (r.id === selectedRoll.id ? updater(r) : r)),
    }));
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
      rolls: prev.rolls.map((r) =>
        r.id === rollId
          ? applyMaterialSourceToRoll(r, {
              ...source,
              naturalWidth: natW,
              naturalHeight: natH,
            })
          : r,
      ),
    }));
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
        const idx = nextRolls.length;
        nextRolls.push(
          createRollGalleryItem(idx, {
            id: uid('roll'),
          }),
        );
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
      const base = createRollGalleryItem(gallery.rolls.length + added.length, {
        id: uid('roll'),
      });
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
    pushToast('success', `تم استبدال خامة الرول المحدد بـ "${file.name}" مع إعادة ضبط الإطار الكامل.`);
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

  const handleExport = (format: 'png' | 'jpeg') => {
    const dataUrl = canvasRef.current?.exportSnapshot(format, 1600, 900);
    if (!dataUrl) {
      pushToast('error', 'تعذر التقاط صورة المعرض ثلاثي الأبعاد.');
      return;
    }
    triggerDownload(dataUrl, `FloorPulse-RollGallery-${Date.now()}.${format}`);
    pushToast('success', `تم تصدير لقطة المعرض عالية الدقة (${format.toUpperCase()}).`);
  };

  return (
    <div className="space-y-4" data-testid="roll-gallery-page">
      <div className="grid grid-cols-1 gap-4 items-start lg:grid-cols-[1fr_360px]">
        {/* Left/Main 3D Showroom Column */}
        <div className="space-y-3 min-w-0">
          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-panel)] px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="gallery-preset-angled"
                onClick={() => setViewPreset('angled')}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                  viewPreset === 'angled'
                    ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                    : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>عرض المعرض (مائل)</span>
              </button>
              <button
                type="button"
                data-testid="gallery-preset-front"
                onClick={() => setViewPreset('front')}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                  viewPreset === 'front'
                    ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                    : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                }`}
              >
                <span>أمامي</span>
              </button>
              <button
                type="button"
                data-testid="gallery-preset-closeup"
                onClick={() => setViewPreset('closeup')}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                  viewPreset === 'closeup'
                    ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                    : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                <span>لقطة 3/4 مقرّبة</span>
              </button>
              <button
                type="button"
                data-testid="gallery-preset-compare"
                onClick={() => setViewPreset('compare')}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                  viewPreset === 'compare'
                    ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                    : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span>مقارنة الأصل بالرول</span>
              </button>
              <button
                type="button"
                onClick={() => canvasRef.current?.resetCamera()}
                className="flex items-center gap-1 rounded-lg border border-[var(--fp-border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--fp-muted)] hover:text-[var(--fp-text)] whitespace-nowrap"
                title="توسيط الكاميرا"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>توسيط</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="gallery-carpet-floor-btn"
                onClick={() =>
                  updateGallery((prev) => ({
                    ...prev,
                    carpetFloorFromSelectedRoll: !prev.carpetFloorFromSelectedRoll,
                  }))
                }
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                  gallery.carpetFloorFromSelectedRoll
                    ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                    : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                }`}
                title="فرش كامل أرضية المعرض تلقائياً بتصميم الرول المحدد وبنفس مقاس التكرار"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>فرش أرضية المعرض</span>
              </button>
              <button
                type="button"
                data-testid="gallery-neutral-light-btn"
                onClick={() =>
                  updateGallery((prev) => ({ ...prev, neutralLighting: !prev.neutralLighting }))
                }
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  gallery.neutralLighting
                    ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                    : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                }`}
                title="إضاءة استوديو محايدة لفحص الألوان بدقة"
              >
                <SunMedium className="h-3.5 w-3.5" />
                <span>إضاءة محايدة</span>
              </button>
              <button
                type="button"
                data-testid="gallery-export-png"
                onClick={() => handleExport('png')}
                className="flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-bold text-[#080F1D] hover:brightness-105 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>تصدير PNG</span>
              </button>
              <button
                type="button"
                data-testid="gallery-export-jpeg"
                onClick={() => handleExport('jpeg')}
                className="rounded-lg border border-[var(--fp-border)] px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-500/10 whitespace-nowrap"
              >
                JPG
              </button>
            </div>
          </div>

          {/* 3D WebGL Showroom Viewport + Optional Side-by-Side Original Comparison (stable canvas mount) */}
          <div
            data-testid={viewPreset === 'compare' && selectedRoll && selectedUv ? 'gallery-comparison-view' : undefined}
            className={
              viewPreset === 'compare' && selectedRoll && selectedUv
                ? 'grid grid-cols-1 gap-3 md:grid-cols-2 md:h-[420px]'
                : ''
            }
          >
            {viewPreset === 'compare' && selectedRoll && selectedUv && (
              <OriginalDesignComparisonPane
                roll={selectedRoll}
                effectiveWidthCm={selectedUv.repeatWidthCmDisplay}
                effectiveLengthCm={selectedUv.repeatLengthCmDisplay}
              />
            )}
            <div
              className={
                viewPreset === 'compare' && selectedRoll && selectedUv
                  ? 'flex flex-col rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2 h-full min-h-[340px]'
                  : ''
              }
            >
              {viewPreset === 'compare' && selectedRoll && selectedUv && (
                <div className="flex items-center justify-between px-1 pb-1.5 text-xs">
                  <span className="font-extrabold text-[var(--fp-cyan)]">المعاينة على الرول 3/4</span>
                  <span className="text-[10px] font-num text-[var(--fp-muted)]">
                    H {formatNum(selectedRoll.heightM)}m · Ø {formatNum(selectedRoll.diameterCm)}cm
                  </span>
                </div>
              )}
              <div className={viewPreset === 'compare' && selectedRoll && selectedUv ? 'flex-1 min-h-0' : ''}>
                <RollGalleryCanvas3D
                  ref={canvasRef}
                  gallery={gallery}
                  catalog={catalog}
                  viewPreset={viewPreset}
                  onSelectRoll={(id) => updateGallery((prev) => ({ ...prev, selectedRollId: id }))}
                />
              </div>
            </div>
          </div>

          {/* Roll Order Strip Cards (user's hero collection only) */}
          <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                data-testid="gallery-roll-count-badge"
                className="text-xs font-bold text-[var(--fp-gold)]"
              >
                ترتيب الرولات على المنصة (<span className="font-num">{gallery.rolls.length}</span> / {GALLERY_LIMITS.MAX_ROLLS})
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <label
                  data-testid="gallery-upload-btn"
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--fp-cyan)]/60 bg-sky-500/10 px-2.5 py-1.5 text-xs font-semibold text-[var(--fp-cyan)] hover:bg-sky-500/20 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>رفع تصاميم متعددة</span>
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
                  <span>إضافة من الكتالوج</span>
                </button>
                <button
                  type="button"
                  data-testid="gallery-add-preset-btn"
                  onClick={() => handleSetRollCount(gallery.rolls.length + 1)}
                  className="flex items-center gap-1 rounded-lg bg-[#F5C451] px-2.5 py-1.5 text-xs font-extrabold text-[#080F1D] hover:brightness-105 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>إضافة رول</span>
                </button>
              </div>
            </div>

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
                return (
                  <div
                    key={roll.id}
                    data-testid={`gallery-roll-card-${idx}`}
                    className={`w-40 shrink-0 rounded-xl border p-2 transition-colors ${
                      active
                        ? 'border-[var(--fp-gold)] bg-amber-500/10'
                        : 'border-[var(--fp-border)] bg-[var(--fp-panel)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => updateGallery((prev) => ({ ...prev, selectedRollId: roll.id }))}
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
                      <div className="text-[10px] text-[var(--fp-muted)] font-num">
                        H {formatNum(roll.heightM)}m · Ø {formatNum(roll.diameterCm)}cm
                      </div>
                    </button>

                    <div className="mt-2 flex items-center justify-between gap-1 border-t border-[var(--fp-border)] pt-1.5">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          data-testid={`gallery-move-prev-${idx}`}
                          disabled={idx === 0}
                          onClick={() => handleMoveRoll(idx, -1)}
                          title="تحريك لبداية الصف"
                          className="grid h-6 w-6 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10 disabled:opacity-35"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          data-testid={`gallery-move-next-${idx}`}
                          disabled={idx === gallery.rolls.length - 1}
                          onClick={() => handleMoveRoll(idx, 1)}
                          title="تحريك لنهاية الصف"
                          className="grid h-6 w-6 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10 disabled:opacity-35"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => handleDuplicateRoll(roll)}
                          title="نسخ الرول"
                          className="grid h-6 w-6 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRoll(roll.id)}
                          title="حذف الرول"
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

        {/* Right Controls Sidebar */}
        <aside className="space-y-3 min-w-0">
          {/* Showroom Collection & Scene Template Settings */}
          <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-3.5 space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--fp-border)] pb-2">
              <h2 className="text-xs font-extrabold text-[var(--fp-gold)]">إعدادات المعرض والمنصة</h2>
              <button
                type="button"
                onClick={resetGalleryDemo}
                className="text-[11px] font-semibold text-[var(--fp-cyan)] hover:underline"
              >
                استعادة الافتراضي
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-[var(--fp-muted)]">عنوان لوحة المعرض</span>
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
              <span className="text-[11px] text-[var(--fp-muted)]">قالب العرض المعماري</span>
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
                      className={`rounded-lg border px-2.5 py-1.5 text-right transition-colors ${
                        active
                          ? 'border-[var(--fp-gold)] bg-amber-500/15'
                          : 'border-[var(--fp-border)] hover:border-[var(--fp-cyan)]'
                      }`}
                    >
                      <div className="text-xs font-bold">{tpl.label}</div>
                      <div className="text-[10px] text-[var(--fp-muted)]">{tpl.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[var(--fp-muted)]">عدد الرولات (1–16)</span>
                <EnglishNumberInput
                  data-testid="gallery-roll-count-input"
                  value={gallery.rolls.length}
                  onValueChange={(raw) => {
                    const v = Number(raw);
                    if (raw !== '' && Number.isFinite(v) && v >= 1) {
                      handleSetRollCount(v);
                    }
                  }}
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2.5 py-1.5 text-xs font-num"
                />
              </label>

              <label className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[var(--fp-muted)]">التباعد (cm)</span>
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
                  className="w-full accent-[#38BDF8] mt-2"
                />
              </label>
            </div>

            <div className="space-y-1.5 border-t border-[var(--fp-border)] pt-2 text-xs">
              <div className="space-y-1">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="font-semibold text-[var(--fp-text)]">
                    فرش كامل أرضية المعرض من الرول المحدد
                  </span>
                  <input
                    type="checkbox"
                    data-testid="gallery-toggle-carpet-floor"
                    checked={Boolean(gallery.carpetFloorFromSelectedRoll)}
                    onChange={(e) =>
                      updateGallery((prev) => ({
                        ...prev,
                        carpetFloorFromSelectedRoll: e.target.checked,
                      }))
                    }
                    className="accent-[#F5C451]"
                  />
                </label>
                {gallery.carpetFloorFromSelectedRoll && selectedRoll && selectedUv && (
                  <div
                    data-testid="gallery-carpet-floor-readout"
                    className="rounded-lg border border-[var(--fp-gold)]/30 bg-amber-500/10 px-2 py-1 text-[10px] text-[var(--fp-gold)]"
                  >
                    {selectedRollIsPlain ? (
                      <span>
                        مفروش تلقائياً بموكيت سادة متصل «{selectedRoll.name}» بدون تكرار نقشة على كامل أرضية المعرض
                      </span>
                    ) : (
                      (() => {
                        const floorUv = computeShowroomFloorUvRepeat(selectedRoll, 52, 38);
                        return (
                          <span>
                            مفروش تلقائياً بـ «{selectedRoll.name}» · تكرار{' '}
                            <span className="font-num" dir="ltr">
                              {formatNum(floorUv.repeatX, 1)}×{formatNum(floorUv.repeatY, 1)}
                            </span>{' '}
                            (وحدة{' '}
                            <span className="font-num" dir="ltr">
                              {formatNum(selectedUv.repeatWidthCmDisplay)}×{formatNum(selectedUv.repeatLengthCmDisplay)} cm
                            </span>
                            )
                          </span>
                        );
                      })()
                    )}
                  </div>
                )}
              </div>
              <label className="flex items-center justify-between cursor-pointer">
                <span>رولات المعرض الجانبية (خلفية الديكور)</span>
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
              <label className="flex items-center justify-between cursor-pointer">
                <span>لوحة عنوان المجموعة</span>
                <input
                  type="checkbox"
                  checked={gallery.showCollectionTitle}
                  onChange={(e) =>
                    updateGallery((prev) => ({ ...prev, showCollectionTitle: e.target.checked }))
                  }
                  className="accent-[#F5C451]"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>مؤشر الارتفاع الجانبي ({formatNum(gallery.rolls[0]?.heightM ?? 4)} متر)</span>
                <input
                  type="checkbox"
                  checked={gallery.showHeightIndicator}
                  onChange={(e) =>
                    updateGallery((prev) => ({ ...prev, showHeightIndicator: e.target.checked }))
                  }
                  className="accent-[#F5C451]"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>تسميات الخامات أسفل المنصة</span>
                <input
                  type="checkbox"
                  checked={gallery.showMaterialNames}
                  onChange={(e) =>
                    updateGallery((prev) => ({ ...prev, showMaterialNames: e.target.checked }))
                  }
                  className="accent-[#F5C451]"
                />
              </label>
            </div>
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
                <span className="font-bold text-emerald-300">نمط موكيت سادة (تغليف متصل بدون تكرار)</span>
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

              <label className="block space-y-1">
                <span className="text-[11px] text-[var(--fp-muted)]">اسم الخامة على الرول</span>
                <input
                  type="text"
                  value={selectedRoll.name}
                  onChange={(e) =>
                    updateSelectedRoll((r) => ({ ...r, name: e.target.value }))
                  }
                  className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2.5 py-1.5 text-xs"
                />
              </label>

              {/* Replace Material Image Actions (preserves roll height, diameter, position & resets crop) */}
              <div className="grid grid-cols-2 gap-1.5">
                <label
                  data-testid="gallery-replace-image-btn"
                  className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-cyan)]/50 bg-sky-500/10 px-2 py-1.5 text-[11px] font-bold text-[var(--fp-cyan)] hover:bg-sky-500/20"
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
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-border)] px-2 py-1.5 text-[11px] font-semibold hover:border-[var(--fp-gold)]"
                >
                  <Layers className="h-3.5 w-3.5 text-[var(--fp-gold)]" />
                  <span>تبديل من الكتالوج</span>
                </button>
              </div>

              {/* Built-in 5 wavy designs quick swap (uses unified pipeline to reset crop & compute ratio) */}
              <div className="space-y-1">
                <span className="text-[11px] text-[var(--fp-muted)]">تبديل سريع بتصاميم الموج الافتراضية</span>
                <div className="grid grid-cols-5 gap-1">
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
                      <img
                        src={des.imageUrl}
                        alt={des.name}
                        className="h-8 w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </button>
                  ))}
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
                        updateSelectedRoll((r) =>
                          applyRollRepeatUpdate(r, { heightM: v }),
                        );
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

              {/* Linked Scale Mode: repeat_cm vs repeat_count (Hidden for Seamless Plain Carpet) */}
              {selectedRollIsPlain ? (
                <div
                  data-testid="gallery-plain-carpet-controls"
                  className="space-y-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-2.5"
                >
                  <div className="text-[11px] font-bold text-emerald-300">
                    تغليف متصل بدون تكرار نقشة (Seamless Continuous Plain Surface)
                  </div>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[var(--fp-muted)]">مقياس نعومة نسيج السادة</span>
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
                      onClick={() =>
                        updateSelectedRoll((r) => applyRollRepeatUpdate(r, { scaleMode: 'repeat_count' }))
                      }
                      className={`rounded-md py-1 text-[11px] font-bold ${
                        selectedRoll.scaleMode === 'repeat_count'
                          ? 'bg-[#0E7490] text-white'
                          : 'text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                      }`}
                    >
                      بعدد التكرارات
                    </button>
                    <button
                      type="button"
                      data-testid="gallery-mode-cm"
                      onClick={() =>
                        updateSelectedRoll((r) => applyRollRepeatUpdate(r, { scaleMode: 'repeat_cm' }))
                      }
                      className={`rounded-md py-1 text-[11px] font-bold ${
                        selectedRoll.scaleMode === 'repeat_cm'
                          ? 'bg-[#0E7490] text-white'
                          : 'text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                      }`}
                    >
                      بالمقاس الفعلي (cm)
                    </button>
                  </div>

                  {selectedRoll.scaleMode === 'repeat_count' ? (
                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[var(--fp-muted)]">عدد التكرارات على ارتفاع الرول</span>
                        <span className="font-num text-[var(--fp-gold)]">
                          {formatNum(selectedUv.verticalRepeats)} تكرار
                        </span>
                      </div>
                      <EnglishNumberInput
                        data-testid="gallery-repeat-count-input"
                        value={selectedRoll.repeatCountVertical}
                        onValueChange={(raw) => {
                          const v = Number(raw);
                          if (raw !== '' && Number.isFinite(v) && v >= 0.25) {
                            updateSelectedRoll((r) =>
                              applyRollRepeatUpdate(r, { repeatCountVertical: v }),
                            );
                          }
                        }}
                        className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-num"
                      />
                    </label>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="text-[10px] text-[var(--fp-muted)]">عرض الوحدة الأساسي (cm)</span>
                        <EnglishNumberInput
                          data-testid="gallery-repeat-width-input"
                          value={selectedRoll.repeatWidthCm}
                          onValueChange={(raw) => {
                            const v = Number(raw);
                            if (raw !== '' && Number.isFinite(v) && v >= 10) {
                              updateSelectedRoll((r) =>
                                applyRollRepeatUpdate(r, { repeatWidthCm: v }),
                              );
                            }
                          }}
                          className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-xs font-num"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10px] text-[var(--fp-muted)]">طول الوحدة الأساسي (cm)</span>
                        <EnglishNumberInput
                          data-testid="gallery-repeat-length-input"
                          value={selectedRoll.repeatLengthCm}
                          onValueChange={(raw) => {
                            const v = Number(raw);
                            if (raw !== '' && Number.isFinite(v) && v >= 10) {
                              updateSelectedRoll((r) =>
                                applyRollRepeatUpdate(r, { repeatLengthCm: v }),
                              );
                            }
                          }}
                          className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-xs font-num"
                        />
                      </label>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-[var(--fp-muted)]">
                    <span data-testid="gallery-effective-unit-readout" className="font-num">
                      الفعلي: {formatNum(selectedUv.repeatWidthCmDisplay)}×{formatNum(selectedUv.repeatLengthCmDisplay)} cm ({formatNum(selectedUv.verticalRepeats)} رأسياً)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedRoll((r) =>
                          applyRollRepeatUpdate(r, { aspectLocked: !r.aspectLocked }),
                        )
                      }
                      className={`font-semibold ${
                        selectedRoll.aspectLocked ? 'text-[var(--fp-gold)]' : 'text-[var(--fp-muted)]'
                      }`}
                    >
                      {selectedRoll.aspectLocked ? 'تناسب مقفل' : 'حر'}
                    </button>
                  </div>
                </div>
              )}

              {/* Pattern Orientation 0/90/180/270 */}
              <div className="space-y-1">
                <span className="text-[11px] text-[var(--fp-muted)]">اتجاه النقشة</span>
                <div className="grid grid-cols-4 gap-1">
                  {ORIENTATION_OPTIONS.map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      data-testid={`gallery-orient-${deg}`}
                      onClick={() =>
                        updateSelectedRoll((r) => applyRollOrientationUpdate(r, deg))
                      }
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
              </div>

              {/* Wrap Start Angle (seam at back at 0 deg) */}
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[var(--fp-muted)]">زاوية بدء اللف (الوصلة خلفية عند 0°)</span>
                  <span className="font-num text-[var(--fp-cyan)]">{Math.round(selectedRoll.wrapStartAngleDeg)}°</span>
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
                  className="w-full accent-[#38BDF8]"
                />
              </label>
            </section>
          )}
        </aside>
      </div>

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
