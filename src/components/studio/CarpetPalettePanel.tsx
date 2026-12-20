import { MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Merge,
  Palette,
  Pipette,
  RotateCcw,
  Send,
  Sparkles,
  Unlock,
} from 'lucide-react';
import { CarpetPaletteConfig, CarpetPaletteSwatch, MaterialLayerConfig } from '../../types';
import {
  applyPalettePreset,
  CARPET_COLORWAY_PRESETS,
  createDefaultPaletteConfig,
  extractPaletteFromImage,
  formatPaletteRecipeText,
  hasAnyPaletteChange,
  mergePaletteSwatches,
  normalizeHex,
  recolorImageToCanvas,
  replacePaletteSwatchColor,
  resetAllPaletteSwatches,
  resetPaletteSwatch,
  samplePixelHexFromImage,
  togglePaletteSwatchLock,
} from '../../engines/visualization/carpetPaletteEngine';
import { EnglishNumberInput } from '../common/EnglishInputs';

export interface PaletteCatalogSavePayload {
  name: string;
  sku: string;
  pricePerM2: number;
  swatches: CarpetPaletteSwatch[];
}

interface CarpetPalettePanelProps {
  activeLayer: MaterialLayerConfig;
  sourceTextureUrl: string;
  sourceImage: HTMLImageElement | null;
  targetLabel?: string;
  onUpdatePalette: (config: CarpetPaletteConfig | undefined, recordHistory?: boolean) => void;
  onSaveToCatalog: (payload: PaletteCatalogSavePayload) => Promise<void> | void;
  onSendToGallery: (name: string, config: CarpetPaletteConfig) => Promise<void> | void;
  onNotify: (kind: 'success' | 'info' | 'error', msg: string) => void;
}

function HexSwatchInput({
  value,
  disabled,
  ariaLabel,
  onCommit,
}: {
  value: string;
  disabled?: boolean;
  ariaLabel: string;
  onCommit: (hex: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);

  const commitIfValid = (raw: string) => {
    const cleaned = raw.trim().replace(/^#/, '').toUpperCase();
    if (/^[0-9A-F]{6}$/.test(cleaned) || /^[0-9A-F]{3}$/.test(cleaned)) {
      const normalized = normalizeHex(cleaned, value);
      setDraft(normalized);
      onCommit(normalized);
    } else {
      setDraft(value);
    }
  };

  return (
    <input
      type="text"
      dir="ltr"
      aria-label={ariaLabel}
      disabled={disabled}
      value={draft}
      onChange={(e) => {
        const val = e.target.value.toUpperCase();
        setDraft(val);
        if (/^#?[0-9A-F]{6}$/.test(val.trim())) {
          onCommit(normalizeHex(val, value));
        }
      }}
      onBlur={() => commitIfValid(draft)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitIfValid(draft);
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
      className="w-[62px] rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-1 py-0.5 text-[10px] font-num uppercase text-center disabled:opacity-50"
    />
  );
}

export function CarpetPalettePanel({
  activeLayer,
  sourceTextureUrl,
  sourceImage,
  targetLabel,
  onUpdatePalette,
  onSaveToCatalog,
  onSendToGallery,
  onNotify,
}: CarpetPalettePanelProps) {
  const palette = activeLayer.paletteConfig;
  const isSyncedWithSource = Boolean(palette && palette.sourceTextureUrl === sourceTextureUrl);
  const activePalette = isSyncedWithSource ? palette : undefined;

  const [mergeSourceId, setMergeSourceId] = useState<string | null>(null);
  const [eyedropperTargetId, setEyedropperTargetId] = useState<string | null>(null);
  const [saveFormOpen, setSaveFormOpen] = useState(false);
  const [variantName, setVariantName] = useState('');
  const [variantSku, setVariantSku] = useState('');
  const [variantPrice, setVariantPrice] = useState('110');
  const [savingCatalog, setSavingCatalog] = useState(false);
  const [sendingGallery, setSendingGallery] = useState(false);
  const [copiedRecipe, setCopiedRecipe] = useState(false);
  const [showAdvancedSliders, setShowAdvancedSliders] = useState(false);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Reset transient UI states when source texture changes
  useEffect(() => {
    setMergeSourceId(null);
    setEyedropperTargetId(null);
    setSaveFormOpen(false);
  }, [sourceTextureUrl]);

  // Draw crisp flat recolored preview inside the panel
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !sourceImage || !activePalette) return;
    const recCanvas = recolorImageToCanvas(sourceImage, activePalette, 220);
    canvas.width = recCanvas.width;
    canvas.height = recCanvas.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(recCanvas, 0, 0);
    }
  }, [sourceImage, activePalette]);

  const anyChanged = useMemo(() => hasAnyPaletteChange(activePalette), [activePalette]);

  const handleExtract = (overrides?: Partial<Pick<CarpetPaletteConfig, 'maxColors' | 'mergeThreshold' | 'chromaWeight'>>) => {
    if (!sourceImage || (sourceImage.naturalWidth || sourceImage.width) === 0) {
      onNotify('error', 'لم تكتمل قراءة صورة العينة بعد، حاول بعد لحظة.');
      return;
    }
    const maxColors = overrides?.maxColors ?? activePalette?.maxColors ?? 6;
    const mergeThreshold = overrides?.mergeThreshold ?? activePalette?.mergeThreshold ?? 0.095;
    const chromaWeight = overrides?.chromaWeight ?? activePalette?.chromaWeight ?? 2.4;

    const swatches = extractPaletteFromImage(sourceImage, {
      maxColors,
      mergeThreshold,
      chromaWeight,
      ignoreExtremes: true,
    });

    const nextCfg = createDefaultPaletteConfig(sourceTextureUrl, swatches, {
      maxColors,
      mergeThreshold,
      chromaWeight,
      shadowPreserve: activePalette?.shadowPreserve ?? 0.88,
      intensity: activePalette?.intensity ?? 1,
    });
    setMergeSourceId(null);
    setEyedropperTargetId(null);
    onUpdatePalette(nextCfg, true);
    onNotify('success', `تم التقاط ${swatches.length} ألوان أساسية مع دمج الظلال والانحناءات.`);
  };

  const updateSwatches = (swatches: CarpetPaletteSwatch[], recordHistory = false) => {
    if (!activePalette) return;
    onUpdatePalette(
      {
        ...activePalette,
        enabled: true,
        swatches,
      },
      recordHistory,
    );
  };

  const handleOriginalPreviewClick = (e: MouseEvent<HTMLImageElement>) => {
    if (!eyedropperTargetId || !sourceImage || !activePalette) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    const sampledHex = samplePixelHexFromImage(sourceImage, u, v);
    updateSwatches(
      replacePaletteSwatchColor(activePalette.swatches, eyedropperTargetId, sampledHex),
      true,
    );
    setEyedropperTargetId(null);
    onNotify('info', `تم التقاط اللون ${sampledHex} من العينة.`);
  };

  const handleCopyRecipe = async () => {
    if (!activePalette) return;
    const text = formatPaletteRecipeText(targetLabel || activeLayer.name, activePalette.swatches);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedRecipe(true);
      onNotify('success', 'تم نسخ وصفة الألوان (%) مع أكواد HEX/RGB.');
      window.setTimeout(() => setCopiedRecipe(false), 1800);
    } catch {
      onNotify('info', text);
    }
  };

  const handleSubmitSaveCatalog = async () => {
    if (!activePalette) return;
    const cleanName = variantName.trim() || `${targetLabel || activeLayer.name} — توليفة مخصصة`;
    const cleanSku = variantSku.trim() || `CL-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const price = Math.max(0, Number(variantPrice) || 110);
    setSavingCatalog(true);
    try {
      await onSaveToCatalog({
        name: cleanName,
        sku: cleanSku,
        pricePerM2: price,
        swatches: activePalette.swatches,
      });
      setSaveFormOpen(false);
    } finally {
      setSavingCatalog(false);
    }
  };

  const handleSendGallery = async () => {
    if (!activePalette) return;
    setSendingGallery(true);
    try {
      const base = variantName.trim() || `${targetLabel || activeLayer.name} (مُلوّن)`;
      await onSendToGallery(base, activePalette);
    } finally {
      setSendingGallery(false);
    }
  };

  return (
    <div
      data-testid="carpet-palette-panel"
      className="space-y-2.5 rounded-xl border border-[var(--fp-cyan)]/35 bg-[var(--fp-panel)] p-2.5"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Palette className="h-3.5 w-3.5 shrink-0 text-[var(--fp-cyan)]" />
          <span className="text-[11px] font-bold text-[var(--fp-cyan)] truncate">
            لوحة الألوان وإعادة التلوين
          </span>
        </div>
        {activePalette && (
          <div className="flex items-center gap-1 shrink-0">
            <span
              data-testid="palette-count-badge"
              className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold font-num text-[var(--fp-cyan)]"
            >
              {activePalette.swatches.length} ألوان
            </span>
            <button
              type="button"
              data-testid="palette-toggle-enabled-btn"
              title={activePalette.enabled ? 'إيقاف معاينة التلوين مؤقتاً' : 'تفعيل معاينة التلوين'}
              onClick={() =>
                onUpdatePalette({ ...activePalette, enabled: !activePalette.enabled }, true)
              }
              className={`grid h-6 w-6 place-items-center rounded border ${
                activePalette.enabled
                  ? 'border-[var(--fp-gold)]/60 bg-amber-500/15 text-[var(--fp-gold)]'
                  : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
              }`}
            >
              {activePalette.enabled ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            </button>
          </div>
        )}
      </div>

      {/* Extract action + max colors selector (2..8) */}
      <div className="space-y-1.5">
        <button
          type="button"
          data-testid="palette-extract-btn"
          disabled={!sourceImage}
          onClick={() => handleExtract()}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--fp-gold)]/60 bg-amber-500/15 py-1.5 px-2.5 text-[11px] font-bold text-[var(--fp-gold)] hover:bg-amber-500/25 disabled:opacity-40"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>{activePalette ? 'إعادة التقاط الألوان (حتى 8)' : 'التقاط ألوان العينة تلقائياً'}</span>
        </button>

        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] text-[var(--fp-muted)]">الحد الأقصى:</span>
          <div className="flex items-center gap-0.5">
            {[2, 3, 4, 5, 6, 7, 8].map((n) => {
              const selected = (activePalette?.maxColors ?? 6) === n;
              return (
                <button
                  key={n}
                  type="button"
                  data-testid={`palette-max-${n}`}
                  onClick={() => handleExtract({ maxColors: n })}
                  className={`h-6 w-6 rounded border text-[10px] font-bold font-num ${
                    selected
                      ? 'border-[var(--fp-gold)] bg-amber-500/20 text-[var(--fp-gold)]'
                      : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
                  }`}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {!activePalette && (
        <p className="text-[10px] leading-relaxed text-[var(--fp-muted)]">
          يستخرج المحرك الألوان الحقيقية في الفضاء الإدراكي <span className="font-num">OKLab</span> مع دمج الظلال والانحناءات تلقائياً (حتى 8 ألوان)، ويتيح تبديل أي لون مع حفظ نسيج الوبرة والخيوط.
        </p>
      )}

      {activePalette && (
        <>
          {/* Proportional % Distribution Ribbon */}
          <div
            data-testid="palette-share-bar"
            className="flex h-3 w-full overflow-hidden rounded-md border border-[var(--fp-border)]"
            title="نسبة مساحة كل لون في التصميم"
          >
            {activePalette.swatches.map((sw) => (
              <div
                key={sw.id}
                style={{
                  width: `${Math.max(1, sw.sharePct)}%`,
                  backgroundColor: sw.locked ? sw.originalHex : sw.targetHex,
                }}
                title={`${sw.targetHex} (${sw.sharePct.toFixed(1)}%)`}
              />
            ))}
          </div>

          {/* Flat Original vs Recolored Preview (also supports eyedropper picking!) */}
          <div className="grid grid-cols-2 gap-1.5">
            <div className="space-y-0.5">
              <div className="text-[9px] font-semibold text-[var(--fp-muted)]">
                {eyedropperTargetId ? 'انقر لالتقاط لون من الأصل' : 'الأصل'}
              </div>
              <div
                className={`overflow-hidden rounded-lg border ${
                  eyedropperTargetId
                    ? 'border-[var(--fp-gold)] ring-2 ring-[var(--fp-gold)]/50 cursor-crosshair'
                    : 'border-[var(--fp-border)]'
                }`}
              >
                <img
                  src={sourceTextureUrl}
                  alt="العينة الأصلية"
                  data-testid="palette-original-preview"
                  onClick={handleOriginalPreviewClick}
                  className="h-16 w-full object-cover"
                />
              </div>
            </div>
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[9px] font-semibold text-[var(--fp-cyan)]">
                <span>المُلوّن</span>
                {anyChanged && <span className="text-[var(--fp-gold)]">معدّل</span>}
              </div>
              <div className="overflow-hidden rounded-lg border border-[var(--fp-cyan)]/40 bg-[var(--fp-surface-alt)]">
                <canvas
                  ref={previewCanvasRef}
                  data-testid="palette-recolored-preview"
                  className="h-16 w-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* Merge mode notice */}
          {mergeSourceId && (
            <div className="flex items-center justify-between rounded-lg border border-[var(--fp-gold)]/50 bg-amber-500/10 px-2 py-1 text-[10px] text-[var(--fp-gold)]">
              <span>اختر اللون الهدف لدمج اللون المحدد معه.</span>
              <button
                type="button"
                onClick={() => setMergeSourceId(null)}
                className="font-bold underline"
              >
                إلغاء
              </button>
            </div>
          )}

          {/* Swatch Rows */}
          <div className="space-y-1 max-h-56 overflow-y-auto fp-scroll pr-0.5" data-testid="palette-swatch-list">
            {activePalette.swatches.map((sw, idx) => {
              const isChanged = normalizeHex(sw.originalHex) !== normalizeHex(sw.targetHex);
              const isMergeSource = mergeSourceId === sw.id;
              const isMergeCandidate = Boolean(mergeSourceId && mergeSourceId !== sw.id);
              const isEyedropperTarget = eyedropperTargetId === sw.id;

              return (
                <div
                  key={sw.id}
                  data-testid={`palette-swatch-row-${idx}`}
                  onClick={() => {
                    if (isMergeCandidate && mergeSourceId) {
                      const merged = mergePaletteSwatches(activePalette.swatches, mergeSourceId, sw.id);
                      updateSwatches(merged, true);
                      setMergeSourceId(null);
                      onNotify('info', 'تم دمج اللونين المتقاربين وحفظ تغطيتهما.');
                    }
                  }}
                  className={`flex items-center gap-1.5 rounded-lg border px-1.5 py-1 transition-colors ${
                    isMergeCandidate
                      ? 'cursor-pointer border-[var(--fp-cyan)] bg-sky-500/15'
                      : isMergeSource
                        ? 'border-[var(--fp-gold)] bg-amber-500/15'
                        : isEyedropperTarget
                          ? 'border-[var(--fp-gold)] bg-amber-500/10'
                          : 'border-[var(--fp-border)] bg-[var(--fp-surface-alt)]'
                  }`}
                >
                  <span className="w-3 text-[9px] font-bold font-num text-[var(--fp-muted)]">
                    {idx + 1}
                  </span>

                  {/* Original dot */}
                  <span
                    className="h-4 w-4 shrink-0 rounded border border-white/20"
                    style={{ backgroundColor: sw.originalHex }}
                    title={`الأصل: ${sw.originalHex}`}
                  />

                  {/* Color Picker */}
                  <label
                    className="relative h-5 w-7 shrink-0 overflow-hidden rounded border border-[var(--fp-border)] cursor-pointer"
                    title="تغيير اللون"
                  >
                    <input
                      type="color"
                      data-testid={`palette-color-picker-${idx}`}
                      disabled={sw.locked}
                      value={sw.targetHex}
                      onChange={(e) =>
                        updateSwatches(
                          replacePaletteSwatchColor(activePalette.swatches, sw.id, e.target.value),
                          false,
                        )
                      }
                      onBlur={(e) =>
                        updateSwatches(
                          replacePaletteSwatchColor(activePalette.swatches, sw.id, e.target.value),
                          true,
                        )
                      }
                      className="h-8 w-10 -translate-x-1 -translate-y-1 cursor-pointer border-0 bg-transparent p-0 disabled:cursor-not-allowed"
                    />
                  </label>

                  {/* Editable HEX */}
                  <HexSwatchInput
                    value={sw.targetHex}
                    disabled={sw.locked}
                    ariaLabel={`كود HEX للون ${idx + 1}`}
                    onCommit={(hex) =>
                      updateSwatches(
                        replacePaletteSwatchColor(activePalette.swatches, sw.id, hex),
                        true,
                      )
                    }
                  />

                  {/* Share % */}
                  <span
                    data-testid={`palette-share-pct-${idx}`}
                    className="min-w-[36px] text-left text-[10px] font-bold font-num text-[var(--fp-gold)]"
                  >
                    {sw.sharePct.toFixed(1)}%
                  </span>

                  {/* Actions */}
                  <div className="mr-auto flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      title="التقاط لون بالقطارة من الصورة الأصلية"
                      disabled={sw.locked}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMergeSourceId(null);
                        setEyedropperTargetId(isEyedropperTarget ? null : sw.id);
                      }}
                      className={`p-1 rounded hover:bg-slate-500/15 disabled:opacity-30 ${
                        isEyedropperTarget ? 'text-[var(--fp-gold)]' : 'text-[var(--fp-muted)]'
                      }`}
                    >
                      <Pipette className="h-3 w-3" />
                    </button>

                    {activePalette.swatches.length > 2 && (
                      <button
                        type="button"
                        data-testid={`palette-merge-btn-${idx}`}
                        title="دمج هذا اللون مع لون آخر"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEyedropperTargetId(null);
                          setMergeSourceId(isMergeSource ? null : sw.id);
                        }}
                        className={`p-1 rounded hover:bg-slate-500/15 ${
                          isMergeSource ? 'text-[var(--fp-gold)]' : 'text-[var(--fp-muted)]'
                        }`}
                      >
                        <Merge className="h-3 w-3" />
                      </button>
                    )}

                    <button
                      type="button"
                      title={sw.locked ? 'إلغاء قفل اللون' : 'قفل اللون'}
                      onClick={(e) => {
                        e.stopPropagation();
                        updateSwatches(togglePaletteSwatchLock(activePalette.swatches, sw.id), true);
                      }}
                      className={`p-1 rounded hover:bg-slate-500/15 ${
                        sw.locked ? 'text-[var(--fp-cyan)]' : 'text-[var(--fp-muted)]'
                      }`}
                    >
                      {sw.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    </button>

                    {isChanged && (
                      <button
                        type="button"
                        title="إرجاع هذا اللون للأصل"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateSwatches(resetPaletteSwatch(activePalette.swatches, sw.id), true);
                        }}
                        className="p-1 rounded text-amber-400 hover:bg-slate-500/15"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Colorway Presets */}
          <div className="space-y-1">
            <div className="text-[10px] font-semibold text-[var(--fp-muted)]">توليفات سريعة</div>
            <div className="flex flex-wrap gap-1">
              {CARPET_COLORWAY_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`palette-preset-${preset.id}`}
                  title={preset.description}
                  onClick={() =>
                    updateSwatches(applyPalettePreset(activePalette.swatches, preset.id), true)
                  }
                  className="flex items-center gap-1 rounded-md border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-1.5 py-1 text-[10px] font-semibold hover:border-[var(--fp-gold)]"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-white/20"
                    style={{ backgroundColor: preset.swatchesHex[0] }}
                  />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Shadow/Crease Resistance & Texture Preservation Sliders */}
          <button
            type="button"
            onClick={() => setShowAdvancedSliders((v) => !v)}
            className="w-full rounded border border-[var(--fp-border)] py-1 text-[10px] font-semibold text-[var(--fp-muted)] hover:text-[var(--fp-text)]"
          >
            {showAdvancedSliders ? 'إخفاء ضبط الظلال والنسيج' : 'ضبط دمج الظلال وحفظ الملمس'}
          </button>

          {showAdvancedSliders && (
            <div className="space-y-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-2">
              <label className="block space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span className="text-[var(--fp-muted)]">حساسية دمج الظلال والانحناءات</span>
                  <span className="font-num">{Math.round(activePalette.mergeThreshold * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="3"
                  max="24"
                  value={Math.round(activePalette.mergeThreshold * 100)}
                  onChange={(e) => {
                    const thr = Number(e.target.value) / 100;
                    handleExtract({ mergeThreshold: thr });
                  }}
                  className="w-full accent-[#F5C451]"
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span className="text-[var(--fp-muted)]">عزل الصبغة عن الإضاءة</span>
                  <span className="font-num">{activePalette.chromaWeight.toFixed(1)}×</span>
                </div>
                <input
                  type="range"
                  min="12"
                  max="42"
                  value={Math.round(activePalette.chromaWeight * 10)}
                  onChange={(e) => {
                    const cw = Number(e.target.value) / 10;
                    handleExtract({ chromaWeight: cw });
                  }}
                  className="w-full accent-[#38BDF8]"
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span className="text-[var(--fp-muted)]">حفظ ملمس الوبرة والظلال</span>
                  <span className="font-num">{Math.round(activePalette.shadowPreserve * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(activePalette.shadowPreserve * 100)}
                  onChange={(e) =>
                    onUpdatePalette({
                      ...activePalette,
                      shadowPreserve: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-[#38BDF8]"
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex justify-between text-[10px]">
                  <span className="text-[var(--fp-muted)]">شدة تطبيق التلوين</span>
                  <span className="font-num">{Math.round(activePalette.intensity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(activePalette.intensity * 100)}
                  onChange={(e) =>
                    onUpdatePalette({
                      ...activePalette,
                      intensity: Number(e.target.value) / 100,
                    })
                  }
                  className="w-full accent-[#F5C451]"
                />
              </label>
            </div>
          )}

          {/* Full Integration Action Buttons */}
          <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[var(--fp-border)]">
            <button
              type="button"
              data-testid="palette-open-save-catalog-btn"
              onClick={() => {
                setVariantName(`${targetLabel || activeLayer.name} — توليفة`);
                setVariantSku(`CL-${Math.random().toString(36).slice(2, 6).toUpperCase()}`);
                setSaveFormOpen((v) => !v);
              }}
              className="flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-cyan)]/55 bg-sky-500/10 py-1.5 px-2 text-[10px] font-bold text-[var(--fp-cyan)] hover:bg-sky-500/20"
            >
              <BookmarkPlus className="h-3 w-3" />
              <span>حفظ بالكتالوج</span>
            </button>

            <button
              type="button"
              data-testid="palette-send-gallery-btn"
              disabled={sendingGallery}
              onClick={handleSendGallery}
              className="flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-gold)]/55 bg-amber-500/15 py-1.5 px-2 text-[10px] font-bold text-[var(--fp-gold)] hover:bg-amber-500/25 disabled:opacity-50"
            >
              <Send className="h-3 w-3" />
              <span>{sendingGallery ? 'جارٍ الإرسال…' : 'لمعرض الرولات'}</span>
            </button>

            <button
              type="button"
              data-testid="palette-copy-recipe-btn"
              onClick={handleCopyRecipe}
              className="flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border)] py-1.5 px-2 text-[10px] font-semibold hover:bg-slate-500/10"
            >
              {copiedRecipe ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              <span>{copiedRecipe ? 'تم النسخ' : 'نسخ الوصفة (%)'}</span>
            </button>

            <button
              type="button"
              data-testid="palette-reset-all-btn"
              onClick={() => {
                updateSwatches(resetAllPaletteSwatches(activePalette.swatches), true);
                onNotify('info', 'تمت إعادة جميع الألوان إلى درجات العينة الأصلية.');
              }}
              className="flex items-center justify-center gap-1 rounded-lg border border-[var(--fp-border)] py-1.5 px-2 text-[10px] font-semibold hover:bg-slate-500/10"
            >
              <RotateCcw className="h-3 w-3" />
              <span>تصفير الكل</span>
            </button>
          </div>

          {saveFormOpen && (
            <div
              data-testid="palette-save-catalog-form"
              className="space-y-1.5 rounded-lg border border-[var(--fp-cyan)]/40 bg-[var(--fp-surface-alt)] p-2"
            >
              <input
                type="text"
                data-testid="palette-save-name-input"
                value={variantName}
                onChange={(e) => setVariantName(e.target.value)}
                placeholder="اسم النسخة المخصصة"
                className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[11px]"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  dir="ltr"
                  value={variantSku}
                  onChange={(e) => setVariantSku(e.target.value.toUpperCase())}
                  placeholder="SKU"
                  className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[11px] font-num"
                />
                <EnglishNumberInput
                  value={variantPrice}
                  onValueChange={setVariantPrice}
                  placeholder="السعر/م²"
                  className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[11px] font-num"
                />
              </div>
              <button
                type="button"
                data-testid="palette-save-catalog-submit"
                disabled={savingCatalog}
                onClick={handleSubmitSaveCatalog}
                className="w-full rounded-lg bg-[#10B981] py-1.5 text-[11px] font-extrabold text-[#080F1D] hover:brightness-105 disabled:opacity-50"
              >
                {savingCatalog ? 'جارٍ الحفظ…' : 'تأكيد الحفظ مع وصفة الألوان (%)'}
              </button>
            </div>
          )}

          <p className="text-[9px] text-[var(--fp-muted)]">
            أكواد الألوان والنسب تقريبية للمعاينة الرقمية وتُعتمد صبغياً من عينات الخيوط (Pom Box).
          </p>
        </>
      )}
    </div>
  );
}
