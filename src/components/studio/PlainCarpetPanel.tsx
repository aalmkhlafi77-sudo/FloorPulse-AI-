import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Crop,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
} from 'lucide-react';
import {
  AreaRugCropMargins,
  CatalogItem,
  MaterialLayerConfig,
  PileDirection,
  PlainCarpetConfig,
  PlainCarpetPileMode,
} from '../../types';
import {
  analyzePlainCarpetSwatch,
  buildPlainCarpetSurface,
  createDefaultPlainCarpetConfig,
  detectDirectStretchInflation,
  PlainCarpetSwatchAnalysis,
  resolvePlainCarpetConfig,
  resolvePlainCarpetPileAngleDeg,
} from '../../engines/visualization/plainCarpetRenderer';
import { EnglishNumberInput } from '../common/EnglishInputs';
import { formatNum } from '../../utils/format';

export interface PlainCarpetCatalogSavePayload {
  name: string;
  color: string;
  pricePerM2: number;
  rollWidthM: number;
  rollLengthM: number;
  pileDirection: PileDirection;
  colorCode?: string;
  yarnType?: string;
  pileType?: string;
  pileHeightMm?: number;
  totalThicknessMm?: number;
}

interface PlainCarpetPanelProps {
  activeLayer: MaterialLayerConfig;
  catalog: CatalogItem[];
  roomWidthM?: number;
  roomLengthM?: number;
  onUpdateLayer: (patch: Partial<MaterialLayerConfig>, recordHistory?: boolean) => void;
  onOpenCropRectify: () => void;
  onSavePlainCarpetToCatalog: (payload: PlainCarpetCatalogSavePayload) => Promise<void> | void;
}

const PILE_ANGLE_PRESETS = [0, 90, 180, 270] as const;

export function PlainCarpetPanel({
  activeLayer,
  catalog,
  roomWidthM = 6,
  roomLengthM = 5,
  onUpdateLayer,
  onOpenCropRectify,
  onSavePlainCarpetToCatalog,
}: PlainCarpetPanelProps) {
  const cfg = useMemo(() => resolvePlainCarpetConfig(activeLayer), [activeLayer]);
  const [swatchImg, setSwatchImg] = useState<HTMLImageElement | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [showCompare100, setShowCompare100] = useState(false);
  const directCompareRef = useRef<HTMLCanvasElement | null>(null);
  const naturalCompareRef = useRef<HTMLCanvasElement | null>(null);

  const inflationWarning = useMemo(
    () => detectDirectStretchInflation(cfg, roomWidthM, roomLengthM),
    [cfg, roomWidthM, roomLengthM],
  );

  const matchedCatalog = useMemo(
    () => catalog.find((c) => c.id === activeLayer.catalogItemId) ?? null,
    [catalog, activeLayer.catalogItemId],
  );

  // Catalog save optional fields (never auto-fabricated from pixel analysis)
  const [catName, setCatName] = useState('');
  const [catColor, setCatColor] = useState('');
  const [catPrice, setCatPrice] = useState('95');
  const [catRollW, setCatRollW] = useState('4');
  const [catRollL, setCatRollL] = useState('25');
  const [catColorCode, setCatColorCode] = useState('');
  const [catYarnType, setCatYarnType] = useState('');
  const [catPileType, setCatPileType] = useState('');
  const [catPileHeightMm, setCatPileHeightMm] = useState('');
  const [catTotalThickMm, setCatTotalThickMm] = useState('');
  const [savingCatalog, setSavingCatalog] = useState(false);

  const resultPreviewRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setCatName(activeLayer.name || 'موكيت سادة');
    if (matchedCatalog) {
      setCatColor(matchedCatalog.color !== '-' ? matchedCatalog.color : '');
      setCatPrice(String(matchedCatalog.pricePerM2));
      setCatRollW(String(matchedCatalog.rollWidthM));
      setCatRollL(String(matchedCatalog.rollLengthM));
      setCatColorCode(matchedCatalog.colorCode ?? '');
      setCatYarnType(matchedCatalog.yarnType ?? '');
      setCatPileType(matchedCatalog.pileType ?? '');
      setCatPileHeightMm(
        matchedCatalog.pileHeightMm !== undefined ? String(matchedCatalog.pileHeightMm) : '',
      );
      setCatTotalThickMm(
        matchedCatalog.totalThicknessMm !== undefined ? String(matchedCatalog.totalThicknessMm) : '',
      );
    }
  }, [activeLayer.name, matchedCatalog]);

  useEffect(() => {
    let active = true;
    if (!activeLayer.textureUrl) {
      setSwatchImg(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (active) setSwatchImg(img);
    };
    img.onerror = () => {
      if (active) setSwatchImg(null);
    };
    img.src = activeLayer.textureUrl;
    return () => {
      active = false;
    };
  }, [activeLayer.textureUrl]);

  const analysis: PlainCarpetSwatchAnalysis | null = useMemo(() => {
    if (!swatchImg) return null;
    return analyzePlainCarpetSwatch(swatchImg, cfg.cropMargins, cfg.rectifyQuad);
  }, [swatchImg, cfg.cropMargins, cfg.rectifyQuad]);

  useEffect(() => {
    const canvas = resultPreviewRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!swatchImg) {
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }

    try {
      const surface = buildPlainCarpetSurface(swatchImg, cfg, 3.0, 2.0);
      ctx.drawImage(surface ?? swatchImg, 0, 0, canvas.width, canvas.height);
    } catch {
      ctx.drawImage(swatchImg, 0, 0, canvas.width, canvas.height);
    }
  }, [swatchImg, cfg]);

  useEffect(() => {
    if (!showCompare100 || !swatchImg) return;
    const natEl = naturalCompareRef.current;
    const dirEl = directCompareRef.current;
    if (natEl) {
      const nCtx = natEl.getContext('2d');
      const natSurf = buildPlainCarpetSurface(
        swatchImg,
        { ...cfg, stretchMode: 'texture_preserving' },
        roomWidthM,
        roomLengthM,
        360,
        360,
      );
      if (nCtx && natSurf) {
        nCtx.clearRect(0, 0, natEl.width, natEl.height);
        nCtx.drawImage(natSurf, 0, 0, natEl.width, natEl.height);
      }
    }
    if (dirEl) {
      const dCtx = dirEl.getContext('2d');
      const dirSurf = buildPlainCarpetSurface(
        swatchImg,
        { ...cfg, stretchMode: 'direct_stretch' },
        roomWidthM,
        roomLengthM,
        360,
        360,
      );
      if (dCtx && dirSurf) {
        dCtx.clearRect(0, 0, dirEl.width, dirEl.height);
        dCtx.drawImage(dirSurf, 0, 0, dirEl.width, dirEl.height);
      }
    }
  }, [showCompare100, swatchImg, cfg, roomWidthM, roomLengthM]);

  const updateCfg = (patch: Partial<PlainCarpetConfig>, recordHistory = false) => {
    onUpdateLayer(
      {
        plainCarpet: {
          ...cfg,
          ...patch,
        },
      },
      recordHistory,
    );
  };

  const hex = analysis ? analysis.hex : '#94A3B8';
  const rgbText = analysis
    ? `RGB(${analysis.rgb[0]}, ${analysis.rgb[1]}, ${analysis.rgb[2]})`
    : 'RGB(--, --, --)';

  const hasCropOrRectify = Boolean(
    cfg.rectifyQuad ||
      (cfg.cropMargins &&
        (cfg.cropMargins.top > 0 ||
          cfg.cropMargins.right > 0 ||
          cfg.cropMargins.bottom > 0 ||
          cfg.cropMargins.left > 0)),
  );

  const handleSaveCatalogSubmit = async () => {
    const parsedPrice = Number(catPrice);
    const parsedW = Number(catRollW);
    const parsedL = Number(catRollL);
    const parsedPileH = catPileHeightMm.trim() ? Number(catPileHeightMm) : undefined;
    const parsedTotalT = catTotalThickMm.trim() ? Number(catTotalThickMm) : undefined;

    setSavingCatalog(true);
    try {
      await onSavePlainCarpetToCatalog({
        name: catName.trim() || activeLayer.name || 'موكيت سادة',
        color: catColor.trim() || hex,
        pricePerM2: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 95,
        rollWidthM: Number.isFinite(parsedW) && parsedW > 0 ? parsedW : 4,
        rollLengthM: Number.isFinite(parsedL) && parsedL > 0 ? parsedL : 25,
        pileDirection: cfg.pileMode === 'free' ? 'free' : 'directional',
        colorCode: catColorCode.trim() || undefined,
        yarnType: catYarnType.trim() || undefined,
        pileType: catPileType.trim() || undefined,
        pileHeightMm:
          parsedPileH !== undefined && Number.isFinite(parsedPileH) && parsedPileH > 0
            ? parsedPileH
            : undefined,
        totalThicknessMm:
          parsedTotalT !== undefined && Number.isFinite(parsedTotalT) && parsedTotalT > 0
            ? parsedTotalT
            : undefined,
      });
      setSaveOpen(false);
    } finally {
      setSavingCatalog(false);
    }
  };

  return (
    <div
      data-testid="plain-carpet-panel"
      className="space-y-2.5 rounded-xl border border-[var(--fp-cyan)]/45 bg-[var(--fp-panel)] p-2.5"
    >
      {/* Header + Live Color Fidelity Card */}
      <div
        data-testid="plain-carpet-color-card"
        className="space-y-2 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-2"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--fp-cyan)]">
            <Palette className="h-3.5 w-3.5" />
            <span>بطاقة دقة لون الموكيت السادة</span>
          </span>
          <span
            className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${
              cfg.colorFidelityMode === 'original_color'
                ? 'border-[#10B981]/50 bg-emerald-500/15 text-[#10B981]'
                : 'border-[var(--fp-gold)]/50 bg-amber-500/15 text-[var(--fp-gold)]'
            }`}
          >
            {cfg.colorFidelityMode === 'original_color' ? 'مطابقة اللون الأصلي' : 'إضاءة الغرفة'}
          </span>
        </div>

        {/* Original vs Rendered Side-by-Side Preview + Full-Width Swatch Reference Bar */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <div className="space-y-0.5">
              <div className="h-14 overflow-hidden rounded border border-[var(--fp-border)] bg-slate-900">
                {activeLayer.textureUrl ? (
                  <img
                    src={activeLayer.textureUrl}
                    alt="الأصل"
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="grid h-full place-items-center text-[9px] text-[var(--fp-muted)]">
                    بدون عينة
                  </div>
                )}
              </div>
              <div className="text-center text-[9px] text-[var(--fp-muted)]">الصورة الأصلية</div>
            </div>

            <div className="space-y-0.5">
              <canvas
                ref={resultPreviewRef}
                width={120}
                height={72}
                data-testid="plain-carpet-rendered-swatch"
                className="h-14 w-full rounded border border-[var(--fp-border)] bg-slate-900 object-cover"
              />
              <div className="text-center text-[9px] text-[var(--fp-muted)]">النتيجة المتجانسة</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="h-5 w-5 shrink-0 rounded border border-white/25"
                style={{ backgroundColor: hex }}
                aria-label="الدرجة اللونية المستخلصة"
              />
              <span
                lang="en-US"
                dir="ltr"
                data-testid="plain-carpet-hex"
                className="font-num text-[10.5px] font-bold text-[var(--fp-text)] whitespace-nowrap"
              >
                {hex}
              </span>
              <span
                lang="en-US"
                dir="ltr"
                data-testid="plain-carpet-rgb"
                className="font-num text-[9.5px] text-[var(--fp-muted)] whitespace-nowrap"
              >
                {rgbText}
              </span>
            </div>
            {analysis && (
              <div className="text-[9px] text-[var(--fp-muted)] whitespace-nowrap">
                تباين:{' '}
                <span className="font-num font-bold text-[var(--fp-cyan)]">
                  {Math.round(analysis.grainVariance)}
                </span>
              </div>
            )}
          </div>
        </div>

        {analysis?.whiteBorderDetected && (
          <div
            data-testid="plain-carpet-white-border-notice"
            className="flex items-start gap-1.5 rounded border border-amber-500/40 bg-amber-500/10 p-1.5 text-[9.5px] text-amber-300"
          >
            <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" />
            <span>
              تم رصد إطار أبيض/محيط خارجي في صورة العينة واستبعاده تلقائياً من حساب اللون والنسيج. يمكنك قصّه بدقة أدناه.
            </span>
          </div>
        )}

        <p className="text-[9px] leading-relaxed text-[var(--fp-muted)]">
          قيمة <span className="font-num">RGB / HEX</span> تقديرية مستخلصة من الصورة للمعاينة الرقمية فقط وليست معايرة صبغية للمصنع.
        </p>
      </div>

      {/* Section 1: Stretch & Crop Mode */}
      <div className="space-y-1.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-2">
        <div className="text-[10.5px] font-bold text-[var(--fp-gold)]">1. نمط التمديد والقص</div>
        <div className="grid grid-cols-1 gap-1">
          <button
            type="button"
            data-testid="plain-stretch-texture-btn"
            onClick={() => updateCfg({ stretchMode: 'texture_preserving' }, true)}
            className={`rounded-lg border px-2 py-1.5 text-right text-[10.5px] font-semibold transition-colors ${
              cfg.stretchMode === 'texture_preserving'
                ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
            }`}
          >
            موكيت سادة متجانس مع الحفاظ على الملمس (بدون فواصل)
          </button>
          <button
            type="button"
            data-testid="plain-stretch-direct-btn"
            onClick={() => updateCfg({ stretchMode: 'direct_stretch' }, true)}
            className={`rounded-lg border px-2 py-1.5 text-right text-[10.5px] font-semibold transition-colors ${
              cfg.stretchMode === 'direct_stretch'
                ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                : 'border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
            }`}
          >
            تمديد الصورة مباشرة على الأرضية
          </button>
        </div>

        {cfg.stretchMode === 'direct_stretch' && (
          <div className="grid grid-cols-2 gap-1 pt-0.5">
            <button
              type="button"
              data-testid="plain-fit-cover-btn"
              onClick={() => updateCfg({ stretchFit: 'cover' }, true)}
              className={`rounded border py-1 text-[10px] font-semibold ${
                cfg.stretchFit === 'cover'
                  ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                  : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
              }`}
            >
              ملء متناسب (Cover)
            </button>
            <button
              type="button"
              data-testid="plain-fit-free-btn"
              onClick={() => updateCfg({ stretchFit: 'free' }, true)}
              className={`rounded border py-1 text-[10px] font-semibold ${
                cfg.stretchFit === 'free'
                  ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                  : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
              }`}
            >
              تمديد حر (Free)
            </button>
          </div>
        )}

        {inflationWarning.inflated && (
          <div
            data-testid="plain-stretch-inflation-warning"
            className="flex items-start gap-1.5 rounded border border-amber-500/45 bg-amber-500/10 p-1.5 text-[9.5px] text-amber-300"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              تحذير: نسبة تكبير العينة المباشرة مرتفعة (
              <span className="font-num" dir="ltr">
                {inflationWarning.maxAxisFactor}×
              </span>
              ) وقد تضخم حلقات الخيوط؛ يُنصح بوضع «التمدد الطبيعي المتجانس».
            </span>
          </div>
        )}

        <button
          type="button"
          data-testid="plain-compare-100-toggle"
          onClick={() => setShowCompare100((v) => !v)}
          className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] py-1 text-[10px] font-semibold text-[var(--fp-cyan)] hover:border-[var(--fp-cyan)]"
        >
          {showCompare100 ? 'إخفاء مقارنة النسيج 100%' : 'مقارنة 100%: الأصل / الطبيعي / المباشر'}
        </button>

        {showCompare100 && (
          <div
            data-testid="plain-compare-100-grid"
            className="grid grid-cols-3 gap-1.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] p-1.5"
          >
            <div className="space-y-0.5">
              <div className="h-16 overflow-hidden rounded border border-white/10 bg-slate-900">
                {activeLayer.textureUrl ? (
                  <img
                    src={activeLayer.textureUrl}
                    alt="الأصل"
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : null}
              </div>
              <div className="text-center text-[8.5px] text-[var(--fp-muted)]">الأصل</div>
            </div>
            <div className="space-y-0.5">
              <canvas
                ref={naturalCompareRef}
                width={120}
                height={120}
                className="h-16 w-full rounded border border-emerald-500/40 bg-slate-900 object-cover"
              />
              <div className="text-center text-[8.5px] text-emerald-300">طبيعي متجانس</div>
            </div>
            <div className="space-y-0.5">
              <canvas
                ref={directCompareRef}
                width={120}
                height={120}
                className="h-16 w-full rounded border border-amber-500/40 bg-slate-900 object-cover"
              />
              <div className="text-center text-[8.5px] text-amber-300">مباشر</div>
            </div>
          </div>
        )}

        <div className="flex gap-1.5 pt-0.5">
          <button
            type="button"
            data-testid="plain-carpet-rectify-btn"
            disabled={!activeLayer.textureUrl}
            onClick={onOpenCropRectify}
            className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--fp-gold)]/55 bg-amber-500/10 py-1.5 text-[10px] font-bold text-[var(--fp-gold)] hover:bg-amber-500/20 disabled:opacity-40"
          >
            <Crop className="h-3 w-3" />
            <span>قص / تسوية حدود العينة</span>
          </button>
          {hasCropOrRectify && (
            <button
              type="button"
              onClick={() => {
                const emptyMargins: AreaRugCropMargins = { top: 0, right: 0, bottom: 0, left: 0 };
                updateCfg({ cropMargins: emptyMargins, rectifyQuad: undefined }, true);
              }}
              className="rounded-lg border border-red-400/50 px-2 py-1.5 text-[10px] font-semibold text-red-300 hover:bg-red-500/10"
            >
              إلغاء القص
            </button>
          )}
        </div>
      </div>

      {/* Section 2: Color Fidelity & Room Lighting */}
      <div className="space-y-1.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-2">
        <div className="text-[10.5px] font-bold text-[var(--fp-gold)]">2. دقة الألوان والإضاءة</div>
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            data-testid="plain-fidelity-original-btn"
            onClick={() => updateCfg({ colorFidelityMode: 'original_color' }, true)}
            className={`rounded border py-1.5 text-[10px] font-bold ${
              cfg.colorFidelityMode === 'original_color'
                ? 'border-[#10B981] bg-emerald-500/15 text-[#10B981]'
                : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
            }`}
          >
            اللون الأصلي الدقيق
          </button>
          <button
            type="button"
            data-testid="plain-fidelity-realistic-btn"
            onClick={() => updateCfg({ colorFidelityMode: 'realistic_lighting' }, true)}
            className={`rounded border py-1.5 text-[10px] font-bold ${
              cfg.colorFidelityMode === 'realistic_lighting'
                ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
            }`}
          >
            دمج إضاءة الغرفة الواقعية
          </button>
        </div>

        {cfg.colorFidelityMode === 'realistic_lighting' && (
          <div className="space-y-1.5 pt-1">
            <label className="flex items-center gap-1.5 text-[10px] cursor-pointer">
              <input
                type="checkbox"
                data-testid="plain-disable-lighting-checkbox"
                checked={cfg.disableExtractedLighting}
                onChange={(e) =>
                  updateCfg({ disableExtractedLighting: e.target.checked }, true)
                }
                className="accent-[#10B981]"
              />
              <span>تعطيل الإضاءة المستخرجة لحماية درجة اللون</span>
            </label>
          </div>
        )}

        {activeLayer.blendMode !== 'source-over' && cfg.colorFidelityMode === 'original_color' && (
          <div className="flex items-start gap-1 rounded border border-cyan-500/30 bg-sky-500/10 p-1.5 text-[9px] text-[var(--fp-cyan)]">
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
            <span>
              تم قفل العرض على المزج المحايد لحماية لون الموكيت السادة من تأثير لون البلاط أسفله.
            </span>
          </div>
        )}
      </div>

      {/* Section 3: Pile Direction & Sheen */}
      <div className="space-y-1.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-2">
        <div className="flex items-center justify-between">
          <span className="text-[10.5px] font-bold text-[var(--fp-gold)]">3. الملمس واتجاه الوبرة</span>
          <span className="font-num text-[10px] font-bold text-[var(--fp-cyan)]">
            {Math.round(resolvePlainCarpetPileAngleDeg(cfg))}°
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {([
            ['longitudinal', 'طولي (مقيد)'],
            ['transverse', 'عرضي 90°'],
            ['free', 'زاوية حرة'],
          ] as [PlainCarpetPileMode, string][]).map(([pm, label]) => (
            <button
              key={pm}
              type="button"
              data-testid={`plain-pile-mode-${pm}`}
              onClick={() =>
                updateCfg(
                  {
                    pileMode: pm,
                    ...(pm === 'longitudinal' ? { pileAngleDeg: 0 } : pm === 'transverse' ? { pileAngleDeg: 90 } : {}),
                  },
                  true,
                )
              }
              className={`rounded border py-1 text-[10px] font-semibold ${
                cfg.pileMode === pm
                  ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                  : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-1">
          {PILE_ANGLE_PRESETS.map((deg) => (
            <button
              key={deg}
              type="button"
              data-testid={`plain-pile-angle-${deg}`}
              onClick={() =>
                updateCfg(
                  {
                    pileMode:
                      deg === 0
                        ? 'longitudinal'
                        : deg === 90
                          ? 'rot90'
                          : deg === 180
                            ? 'rot180'
                            : 'rot270',
                    pileAngleDeg: deg,
                  },
                  true,
                )
              }
              className={`rounded border py-1 text-[10px] font-num font-bold ${
                Math.round(((resolvePlainCarpetPileAngleDeg(cfg) % 360) + 360) % 360) === deg
                  ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                  : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
              }`}
            >
              {deg}°
            </button>
          ))}
        </div>

        <input
          type="range"
          min="-180"
          max="180"
          step="1"
          data-testid="plain-pile-angle-slider"
          value={Math.max(-180, Math.min(180, Math.round(resolvePlainCarpetPileAngleDeg(cfg))))}
          onChange={(e) =>
            updateCfg({ pileMode: 'free', pileAngleDeg: Number(e.target.value) })
          }
          className="w-full accent-[#38BDF8]"
        />

        <label className="block space-y-0.5">
          <div className="flex justify-between text-[9.5px] text-[var(--fp-muted)]">
            <span>لمعان / تظليل اتجاه الوبرة</span>
            <span className="font-num">{Math.round(cfg.directionalSheen * 100)}%</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            value={Math.round(cfg.directionalSheen * 100)}
            onChange={(e) => updateCfg({ directionalSheen: Number(e.target.value) / 100 })}
            className="w-full accent-[#38BDF8]"
          />
        </label>

        <label className="flex items-center gap-1.5 text-[10px] cursor-pointer">
          <input
            type="checkbox"
            data-testid="plain-flip-pile-checkbox"
            checked={cfg.flipPileVisual}
            onChange={(e) => updateCfg({ flipPileVisual: e.target.checked }, true)}
            className="accent-[#F5C451]"
          />
          <span>عكس اتجاه الإضاءة البصرية على الوبرة (180° انعكاس)</span>
        </label>
      </div>

      {/* Section 4: Fine Plain Carpet Sliders */}
      <div className="space-y-1.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-[10px] font-bold text-[var(--fp-gold)]">
            <Sliders className="h-3 w-3 shrink-0" />
            <span>4. الضبط الدقيق للموكيت السادة</span>
          </span>
          <button
            type="button"
            data-testid="plain-carpet-reset-btn"
            onClick={() =>
              onUpdateLayer(
                { plainCarpet: createDefaultPlainCarpetConfig() },
                true,
              )
            }
            className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[var(--fp-border)] px-1.5 py-0.5 text-[9px] text-[var(--fp-muted)] hover:border-[var(--fp-cyan)] hover:text-[var(--fp-cyan)]"
          >
            <RotateCcw className="h-2.5 w-2.5 shrink-0" />
            <span>تصفير الضبط</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] p-1.5">
          <label className="space-y-0.5">
            <span className="text-[9px] text-[var(--fp-muted)]">عرض العينة (cm)</span>
            <EnglishNumberInput
              data-testid="plain-swatch-width-cm"
              value={cfg.swatchWidthCm ?? 40}
              onValueChange={(raw) => {
                const v = Number(raw);
                if (raw !== '' && Number.isFinite(v) && v >= 5 && v <= 500) {
                  updateCfg({ swatchWidthCm: v });
                }
              }}
              className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface)] px-1.5 py-0.5 text-[10px] font-num"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[9px] text-[var(--fp-muted)]">طول العينة (cm)</span>
            <EnglishNumberInput
              data-testid="plain-swatch-length-cm"
              value={cfg.swatchLengthCm ?? 40}
              onValueChange={(raw) => {
                const v = Number(raw);
                if (raw !== '' && Number.isFinite(v) && v >= 5 && v <= 500) {
                  updateCfg({ swatchLengthCm: v });
                }
              }}
              className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-surface)] px-1.5 py-0.5 text-[10px] font-num"
            />
          </label>
          <label className="space-y-0.5">
            <div className="flex justify-between text-[9px] text-[var(--fp-muted)]">
              <span>حجم النسيج</span>
              <span className="font-num">{formatNum(cfg.detailScale ?? 1, 2)}×</span>
            </div>
            <input
              type="range"
              min="40"
              max="240"
              value={Math.round((cfg.detailScale ?? 1) * 100)}
              onChange={(e) => updateCfg({ detailScale: Number(e.target.value) / 100 })}
              className="w-full accent-[#38BDF8]"
            />
          </label>
          <label className="space-y-0.5">
            <div className="flex justify-between text-[9px] text-[var(--fp-muted)]">
              <span>تجانس اللون</span>
              <span className="font-num">{Math.round((cfg.colorUniformity ?? 0.72) * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={Math.round((cfg.colorUniformity ?? 0.72) * 100)}
              onChange={(e) => updateCfg({ colorUniformity: Number(e.target.value) / 100 })}
              className="w-full accent-[#10B981]"
            />
          </label>
          <label className="flex items-center gap-1 text-[9px] cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.preserveStippling !== false}
              onChange={(e) => updateCfg({ preserveStippling: e.target.checked }, true)}
              className="accent-[#10B981]"
            />
            <span>حفظ التنقيط</span>
          </label>
          <label className="flex items-center gap-1 text-[9px] cursor-pointer">
            <input
              type="checkbox"
              checked={cfg.preserveFineLines !== false}
              onChange={(e) => updateCfg({ preserveFineLines: e.target.checked }, true)}
              className="accent-[#10B981]"
            />
            <span>حفظ الخطوط الدقيقة</span>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
          <label className="space-y-0.5">
            <div className="flex justify-between text-[9.5px] text-[var(--fp-muted)]">
              <span>حجم / كثافة الحبيبات</span>
              <span className="font-num">{formatNum(cfg.pileDensity, 2)}×</span>
            </div>
            <input
              type="range"
              min="40"
              max="250"
              value={Math.round(cfg.pileDensity * 100)}
              onChange={(e) => updateCfg({ pileDensity: Number(e.target.value) / 100 })}
              className="w-full accent-[#38BDF8]"
            />
          </label>

          <label className="space-y-0.5">
            <div className="flex justify-between text-[9.5px] text-[var(--fp-muted)]">
              <span>نعومة وتجانس السطح</span>
              <span className="font-num">{Math.round(cfg.softness * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={Math.round(cfg.softness * 100)}
              onChange={(e) => updateCfg({ softness: Number(e.target.value) / 100 })}
              className="w-full accent-[#38BDF8]"
            />
          </label>

          <label className="space-y-0.5">
            <div className="flex justify-between text-[9.5px] text-[var(--fp-muted)]">
              <span>السطوع</span>
              <span className="font-num">{Math.round((cfg.brightness - 1) * 100)}%</span>
            </div>
            <input
              type="range"
              min="75"
              max="125"
              value={Math.round(cfg.brightness * 100)}
              onChange={(e) => updateCfg({ brightness: Number(e.target.value) / 100 })}
              className="w-full accent-[#F5C451]"
            />
          </label>

          <label className="space-y-0.5">
            <div className="flex justify-between text-[9.5px] text-[var(--fp-muted)]">
              <span>التباين</span>
              <span className="font-num">{Math.round((cfg.contrast - 1) * 100)}%</span>
            </div>
            <input
              type="range"
              min="75"
              max="125"
              value={Math.round(cfg.contrast * 100)}
              onChange={(e) => updateCfg({ contrast: Number(e.target.value) / 100 })}
              className="w-full accent-[#F5C451]"
            />
          </label>

          <label className="space-y-0.5">
            <div className="flex justify-between text-[9.5px] text-[var(--fp-muted)]">
              <span>التشبع اللوني</span>
              <span className="font-num">{Math.round((cfg.saturation - 1) * 100)}%</span>
            </div>
            <input
              type="range"
              min="50"
              max="150"
              value={Math.round(cfg.saturation * 100)}
              onChange={(e) => updateCfg({ saturation: Number(e.target.value) / 100 })}
              className="w-full accent-[#F5C451]"
            />
          </label>

          <label className="space-y-0.5">
            <div className="flex justify-between text-[9.5px] text-[var(--fp-muted)]">
              <span>ظل الحواف والأثاث</span>
              <span className="font-num">{Math.round(cfg.shadowStrength * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={Math.round(cfg.shadowStrength * 100)}
              onChange={(e) => updateCfg({ shadowStrength: Number(e.target.value) / 100 })}
              className="w-full accent-[#38BDF8]"
            />
          </label>
        </div>
      </div>

      {/* Section 5: Optional Specs & Save to Catalog as Plain Carpet */}
      <div className="space-y-1.5 rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-2">
        <button
          type="button"
          data-testid="plain-save-catalog-toggle-btn"
          onClick={() => setSaveOpen((v) => !v)}
          className="flex w-full items-center justify-between text-[10.5px] font-bold text-[#10B981]"
        >
          <span className="flex items-center gap-1.5">
            <BookmarkPlus className="h-3.5 w-3.5" />
            <span>5. حفظ في الكتالوج كـ «موكيت سادة»</span>
          </span>
          <span className="text-[10px] text-[var(--fp-muted)]">{saveOpen ? 'إغلاق' : 'فتح'}</span>
        </button>

        {saveOpen && (
          <div className="space-y-1.5 pt-1 border-t border-[var(--fp-border)]">
            <div className="grid grid-cols-2 gap-1.5">
              <label className="space-y-0.5">
                <span className="text-[9.5px] text-[var(--fp-muted)]">اسم الخامة</span>
                <input
                  type="text"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[10.5px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[9.5px] text-[var(--fp-muted)]">اللون / الدرجة</span>
                <input
                  type="text"
                  value={catColor}
                  placeholder={hex}
                  onChange={(e) => setCatColor(e.target.value)}
                  className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[10.5px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[9.5px] text-[var(--fp-muted)]">السعر (SAR/m²)</span>
                <EnglishNumberInput
                  value={catPrice}
                  onValueChange={setCatPrice}
                  className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[10.5px] font-num"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-[9.5px] text-[var(--fp-muted)]">عرض / طول الرول (m)</span>
                <div className="grid grid-cols-2 gap-1">
                  <EnglishNumberInput
                    value={catRollW}
                    onValueChange={setCatRollW}
                    className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-1.5 py-1 text-[10px] font-num"
                  />
                  <EnglishNumberInput
                    value={catRollL}
                    onValueChange={setCatRollL}
                    className="w-full rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-1.5 py-1 text-[10px] font-num"
                  />
                </div>
              </label>
            </div>

            <div className="text-[9.5px] font-semibold text-[var(--fp-muted)] pt-0.5">
              مواصفات فنية اختيارية (يُدخلها المستخدم يدوياً إن توفرت):
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={catColorCode}
                onChange={(e) => setCatColorCode(e.target.value)}
                placeholder="رمز اللون (اختياري)"
                className="rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[10px]"
              />
              <input
                type="text"
                value={catYarnType}
                onChange={(e) => setCatYarnType(e.target.value)}
                placeholder="نوع الخيط (اختياري)"
                className="rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[10px]"
              />
              <input
                type="text"
                value={catPileType}
                onChange={(e) => setCatPileType(e.target.value)}
                placeholder="نوع الوبرة Cut / Loop"
                className="rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2 py-1 text-[10px]"
              />
              <div className="grid grid-cols-2 gap-1">
                <EnglishNumberInput
                  value={catPileHeightMm}
                  onValueChange={setCatPileHeightMm}
                  placeholder="وبرة mm"
                  className="rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-1.5 py-1 text-[10px] font-num"
                />
                <EnglishNumberInput
                  value={catTotalThickMm}
                  onValueChange={setCatTotalThickMm}
                  placeholder="سماكة mm"
                  className="rounded border border-[var(--fp-border)] bg-[var(--fp-panel)] px-1.5 py-1 text-[10px] font-num"
                />
              </div>
            </div>

            <button
              type="button"
              data-testid="plain-save-catalog-submit-btn"
              disabled={savingCatalog}
              onClick={handleSaveCatalogSubmit}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#10B981] py-1.5 text-[10.5px] font-extrabold text-[#080F1D] hover:brightness-105 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{matchedCatalog ? 'تحديث في الكتالوج كـ موكيت سادة' : 'حفظ كخامة موكيت سادة جديدة'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
