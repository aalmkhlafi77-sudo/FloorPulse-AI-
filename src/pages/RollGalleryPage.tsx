import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  Grid3X3,
  Layers,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import { GalleryPatternOrientation, GalleryTemplate, RollGalleryItem } from '../types';
import {
  GALLERY_DEFAULT_DESIGNS,
  GALLERY_LIMITS,
  GALLERY_TEMPLATES,
  applyRollRepeatUpdate,
  clampNumber,
  computeRollUvMetrics,
  createRollGalleryItem,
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

export function RollGalleryPage({ store }: RollGalleryPageProps) {
  const { gallery, updateGallery, resetGalleryDemo, catalog, pushToast } = store;
  const canvasRef = useRef<RollGalleryCanvasHandle | null>(null);
  const [viewPreset, setViewPreset] = useState<GalleryViewPreset>('full');
  const [catalogPickerOpen, setCatalogPickerOpen] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);

  const selectedRoll = useMemo(
    () => gallery.rolls.find((r) => r.id === gallery.selectedRollId) ?? gallery.rolls[0] ?? null,
    [gallery.rolls, gallery.selectedRollId],
  );

  const selectedUv = useMemo(
    () => (selectedRoll ? computeRollUvMetrics(selectedRoll) : null),
    [selectedRoll],
  );

  const updateSelectedRoll = (updater: (roll: RollGalleryItem) => RollGalleryItem) => {
    if (!selectedRoll) return;
    updateGallery((prev) => ({
      ...prev,
      rolls: prev.rolls.map((r) => (r.id === selectedRoll.id ? updater(r) : r)),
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
      const natW = res.width && res.height && res.height > 0 ? (res.width / res.height) * 100 : 100;
      const item = createRollGalleryItem(gallery.rolls.length + added.length, {
        id: uid('roll'),
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 28) || 'رول مخصص',
        imageUrl: res.dataUrl,
        repeatWidthCm: Math.max(10, Math.min(800, Math.round(natW))),
        repeatLengthCm: 100,
      });
      added.push(item);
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

  const handleAddFromCatalog = (itemId: string) => {
    if (gallery.rolls.length >= GALLERY_LIMITS.MAX_ROLLS) {
      pushToast('warning', `الحد الأقصى هو ${GALLERY_LIMITS.MAX_ROLLS} رول في الصف.`);
      return;
    }
    const item = catalog.find((c) => c.id === itemId);
    if (!item) return;
    const lenCm = item.patternRepeatM > 0 ? Math.round(item.patternRepeatM * 100) : 100;
    const newRoll = createRollGalleryItem(gallery.rolls.length, {
      id: uid('roll'),
      name: item.name,
      catalogItemId: item.id,
      imageUrl: item.textureUrl || item.imageUrl,
      heightM: item.rollWidthM > 0 ? Math.max(1, Math.min(8, item.rollWidthM)) : 4,
      scaleMode: 'repeat_cm',
      repeatLengthCm: lenCm,
      repeatWidthCm: lenCm,
      repeatCountVertical: Number(((item.rollWidthM || 4) / (lenCm / 100)).toFixed(2)),
    });
    updateGallery((prev) => ({
      ...prev,
      rolls: [...prev.rolls, newRoll],
      selectedRollId: newRoll.id,
    }));
    setCatalogPickerOpen(false);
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
                data-testid="gallery-preset-full"
                onClick={() => setViewPreset('full')}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                  viewPreset === 'full'
                    ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                    : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>عرض كامل المعرض</span>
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
                <span>لقطة مقرّبة للرول المحدد</span>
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

            <div className="flex items-center gap-1.5 shrink-0">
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

          {/* 3D WebGL Showroom Viewport */}
          <RollGalleryCanvas3D
            ref={canvasRef}
            gallery={gallery}
            viewPreset={viewPreset}
            onSelectRoll={(id) => updateGallery((prev) => ({ ...prev, selectedRollId: id }))}
          />

          {/* Roll Order Strip Cards (with reorder, duplicate & delete controls) */}
          <section className="rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[var(--fp-gold)]">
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
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    className="hidden"
                    onChange={handleUploadMultipleImages}
                  />
                </label>
                <button
                  type="button"
                  data-testid="gallery-pick-catalog-btn"
                  onClick={() => setCatalogPickerOpen((v) => !v)}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--fp-border)] px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-500/10 whitespace-nowrap"
                >
                  <Layers className="h-3.5 w-3.5 text-[var(--fp-gold)]" />
                  <span>من الكتالوج</span>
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

            {catalogPickerOpen && (
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-2.5 sm:grid-cols-4">
                {catalog.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleAddFromCatalog(item.id)}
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
                  <span>معاينة 3×3 / قص</span>
                </button>
              </div>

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

              {/* Built-in 5 wavy designs quick swap */}
              <div className="space-y-1">
                <span className="text-[11px] text-[var(--fp-muted)]">تبديل سريع بتصاميم الموج الافتراضية</span>
                <div className="grid grid-cols-5 gap-1">
                  {GALLERY_DEFAULT_DESIGNS.map((des) => (
                    <button
                      key={des.id}
                      type="button"
                      onClick={() =>
                        updateSelectedRoll((r) => ({
                          ...r,
                          name: des.name,
                          imageUrl: des.imageUrl,
                        }))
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

              {/* Linked Scale Mode: repeat_cm vs repeat_count */}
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
                      <span className="text-[10px] text-[var(--fp-muted)]">عرض الوحدة (cm)</span>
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
                      <span className="text-[10px] text-[var(--fp-muted)]">طول الوحدة (cm)</span>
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
                  <span className="font-num">
                    المعادل: {formatNum(selectedUv.repeatWidthCmDisplay)}×{formatNum(selectedUv.repeatLengthCmDisplay)} cm ({formatNum(selectedUv.verticalRepeats)} رأسياً)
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

              {/* Pattern Orientation 0/90/180/270 */}
              <div className="space-y-1">
                <span className="text-[11px] text-[var(--fp-muted)]">اتجاه النقشة</span>
                <div className="grid grid-cols-4 gap-1">
                  {ORIENTATION_OPTIONS.map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onClick={() => updateSelectedRoll((r) => ({ ...r, orientationDeg: deg }))}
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
          cropRect={selectedRoll.cropRect}
          allowCropEdit={true}
          allowApplyToScene={true}
          onClose={() => setPreviewModalOpen(false)}
          onApply={(next) => {
            updateSelectedRoll((r) => ({
              ...applyRollRepeatUpdate(r, {
                repeatWidthCm: next.repeatWidthCm,
                repeatLengthCm: next.repeatLengthCm,
                aspectLocked: next.aspectLocked,
              }),
              ...(next.cropRect ? { cropRect: next.cropRect } : {}),
            }));
            setPreviewModalOpen(false);
            pushToast('success', 'تم تطبيق القص ومقاس التكرار على الرول المحدد.');
          }}
        />
      )}
    </div>
  );
}
