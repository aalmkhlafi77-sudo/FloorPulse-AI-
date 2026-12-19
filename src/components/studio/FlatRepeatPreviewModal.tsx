import { useEffect, useRef, useState } from 'react';
import { X, Check, Grid3X3 } from 'lucide-react';
import { EnglishNumberInput } from '../common/EnglishInputs';
import { GalleryCropRect, GalleryPatternOrientation } from '../../types';
import { normalizeCropRect } from '../../engines/gallery/rollGalleryMath';
import { formatNum } from '../../utils/format';

interface FlatRepeatPreviewModalProps {
  open: boolean;
  title: string;
  imageUrl: string;
  repeatWidthCm: number;
  repeatLengthCm: number;
  aspectLocked: boolean;
  orientationDeg?: GalleryPatternOrientation;
  cropRect?: GalleryCropRect;
  allowCropEdit?: boolean;
  allowApplyToScene?: boolean;
  onClose: () => void;
  onChangeParams?: (next: {
    repeatWidthCm: number;
    repeatLengthCm: number;
    aspectLocked: boolean;
    cropRect?: GalleryCropRect;
  }) => void;
  onApply?: (next: {
    repeatWidthCm: number;
    repeatLengthCm: number;
    aspectLocked: boolean;
    cropRect?: GalleryCropRect;
    naturalWidth?: number;
    naturalHeight?: number;
  }) => void;
}

/**
 * Interactive 3x3 flat repeat tile preview modal with seam boundary lines
 * and optional normalized crop rectangle editing before applying to 3D / Studio.
 */
export function FlatRepeatPreviewModal({
  open,
  title,
  imageUrl,
  repeatWidthCm,
  repeatLengthCm,
  aspectLocked,
  orientationDeg = 0,
  cropRect,
  allowCropEdit = false,
  allowApplyToScene = true,
  onClose,
  onChangeParams,
  onApply,
}: FlatRepeatPreviewModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const [wCm, setWCm] = useState(repeatWidthCm);
  const [lCm, setLCm] = useState(repeatLengthCm);
  const [locked, setLocked] = useState(aspectLocked);
  const [crop, setCrop] = useState<GalleryCropRect>(() => normalizeCropRect(cropRect));
  const [showSeams, setShowSeams] = useState(true);

  useEffect(() => {
    setWCm(repeatWidthCm);
    setLCm(repeatLengthCm);
    setLocked(aspectLocked);
    setCrop(normalizeCropRect(cropRect));
  }, [repeatWidthCm, repeatLengthCm, aspectLocked, cropRect, open]);

  useEffect(() => {
    if (!open || !imageUrl) return;
    let active = true;
    setLoadFailed(false);
    const img = new Image();
    img.onload = () => {
      if (active) setImgEl(img);
    };
    img.onerror = () => {
      if (active) {
        setImgEl(null);
        setLoadFailed(true);
      }
    };
    img.src = imageUrl;
    return () => {
      active = false;
    };
  }, [open, imageUrl]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cW = 640;
    const cH = 440;
    canvas.width = cW;
    canvas.height = cH;

    // Neutral calibration background so color fidelity matches original asset cleanly
    ctx.fillStyle = '#1E242E';
    ctx.fillRect(0, 0, cW, cH);

    if (!imgEl) return;

    const ratio = Math.max(0.15, Math.min(6, wCm / Math.max(1, lCm)));
    const gridAspect = ratio; // 3 cols x 3 rows preserves single tile W/L ratio
    const maxW = cW - 48;
    const maxH = cH - 48;
    let drawTotalW = maxW;
    let drawTotalH = drawTotalW / gridAspect;
    if (drawTotalH > maxH) {
      drawTotalH = maxH;
      drawTotalW = drawTotalH * gridAspect;
    }

    const startX = (cW - drawTotalW) / 2;
    const startY = (cH - drawTotalH) / 2;
    const tileW = drawTotalW / 3;
    const tileH = drawTotalH / 3;

    const sx = Math.round(crop.x * imgEl.naturalWidth);
    const sy = Math.round(crop.y * imgEl.naturalHeight);
    const sw = Math.max(2, Math.round(crop.width * imgEl.naturalWidth));
    const sh = Math.max(2, Math.round(crop.height * imgEl.naturalHeight));

    const rot90 = orientationDeg === 90 || orientationDeg === 270;
    const tileBuf = document.createElement('canvas');
    const maxTileBuf = 512;
    const bScale = Math.min(1, maxTileBuf / Math.max(sw, sh));
    const bw = Math.max(16, Math.round(sw * bScale));
    const bh = Math.max(16, Math.round(sh * bScale));
    tileBuf.width = rot90 ? bh : bw;
    tileBuf.height = rot90 ? bw : bh;
    const tCtx = tileBuf.getContext('2d');
    if (tCtx) {
      tCtx.save();
      tCtx.translate(tileBuf.width / 2, tileBuf.height / 2);
      tCtx.rotate((orientationDeg * Math.PI) / 180);
      tCtx.drawImage(imgEl, sx, sy, sw, sh, -bw / 2, -bh / 2, bw, bh);
      tCtx.restore();
    }

    ctx.save();
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        ctx.drawImage(
          tileBuf,
          startX + c * tileW,
          startY + r * tileH,
          tileW,
          tileH,
        );
      }
    }

    if (showSeams) {
      ctx.strokeStyle = 'rgba(245, 196, 81, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      for (let i = 0; i <= 3; i++) {
        const x = startX + i * tileW;
        ctx.beginPath();
        ctx.moveTo(x, startY);
        ctx.lineTo(x, startY + drawTotalH);
        ctx.stroke();

        const y = startY + i * tileH;
        ctx.beginPath();
        ctx.moveTo(startX, y);
        ctx.lineTo(startX + drawTotalW, y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    ctx.restore();
  }, [open, imgEl, wCm, lCm, crop, orientationDeg, showSeams]);

  if (!open) return null;

  const baseRatio = Math.max(0.1, wCm / Math.max(1, lCm));

  const handleCropChange = (nextCropRaw: GalleryCropRect) => {
    const nextCrop = normalizeCropRect(nextCropRaw);
    setCrop(nextCrop);
    if (imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
      const cw = Math.max(1, nextCrop.width * imgEl.naturalWidth);
      const ch = Math.max(1, nextCrop.height * imgEl.naturalHeight);
      const cropAspect = cw / ch;
      const effectiveAspect = orientationDeg === 90 || orientationDeg === 270 ? 1 / cropAspect : cropAspect;
      if (locked) {
        const nextW = Number(Math.max(10, Math.min(800, lCm * effectiveAspect)).toFixed(2));
        setWCm(nextW);
        onChangeParams?.({ repeatWidthCm: nextW, repeatLengthCm: lCm, aspectLocked: locked, cropRect: nextCrop });
        return;
      }
    }
    onChangeParams?.({ repeatWidthCm: wCm, repeatLengthCm: lCm, aspectLocked: locked, cropRect: nextCrop });
  };

  const updateW = (nextW: number) => {
    const safeW = Math.max(10, Math.min(800, nextW));
    const safeL = locked ? Number(Math.max(10, Math.min(800, safeW / baseRatio)).toFixed(2)) : lCm;
    setWCm(safeW);
    setLCm(safeL);
    onChangeParams?.({ repeatWidthCm: safeW, repeatLengthCm: safeL, aspectLocked: locked, cropRect: crop });
  };

  const updateL = (nextL: number) => {
    const safeL = Math.max(10, Math.min(800, nextL));
    const safeW = locked ? Number(Math.max(10, Math.min(800, safeL * baseRatio)).toFixed(2)) : wCm;
    setLCm(safeL);
    setWCm(safeW);
    onChangeParams?.({ repeatWidthCm: safeW, repeatLengthCm: safeL, aspectLocked: locked, cropRect: crop });
  };

  return (
    <div
      className="fixed inset-0 z-[170] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      data-testid="flat-repeat-preview-modal"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-4 sm:p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--fp-border)] pb-3">
          <div className="flex items-center gap-2">
            <Grid3X3 className="h-4 w-4 text-[var(--fp-gold)]" />
            <h3 className="text-sm font-extrabold text-[var(--fp-gold)]">
              معاينة التكرار المسطحة 3×3 — {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق المعاينة"
            className="grid h-8 w-8 place-items-center rounded-lg text-[var(--fp-muted)] hover:bg-slate-500/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-[var(--fp-border)] bg-[#060D1A]">
          <canvas ref={canvasRef} data-testid="flat-repeat-preview-canvas" className="block w-full h-auto" />
          {loadFailed && (
            <div className="absolute inset-0 grid place-items-center bg-[#060D1A]/90 text-xs text-red-400">
              تعذر تحميل صورة الخامة للمعاينة.
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
          <label className="space-y-1">
            <span className="text-[11px] text-[var(--fp-muted)]">عرض التكرار (cm)</span>
            <EnglishNumberInput
              value={wCm}
              onValueChange={(raw) => {
                const v = Number(raw);
                if (raw !== '' && Number.isFinite(v) && v >= 10) updateW(v);
              }}
              className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2.5 py-1.5 font-num text-xs"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-[var(--fp-muted)]">طول التكرار (cm)</span>
            <EnglishNumberInput
              value={lCm}
              onValueChange={(raw) => {
                const v = Number(raw);
                if (raw !== '' && Number.isFinite(v) && v >= 10) updateL(v);
              }}
              className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-surface)] px-2.5 py-1.5 font-num text-xs"
            />
          </label>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => setLocked((v) => !v)}
              className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                locked
                  ? 'border-[var(--fp-gold)] bg-amber-500/15 text-[var(--fp-gold)]'
                  : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
              }`}
            >
              {locked ? 'قفل التناسب: مُفعّل' : 'قفل التناسب: حر'}
            </button>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => setShowSeams((v) => !v)}
              className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                showSeams
                  ? 'border-[var(--fp-cyan)] bg-sky-500/15 text-[var(--fp-cyan)]'
                  : 'border-[var(--fp-border)] text-[var(--fp-muted)]'
              }`}
            >
              {showSeams ? 'حدود التلاصق: ظاهرة' : 'حدود التلاصق: مخفية'}
            </button>
          </div>
        </div>

        {allowCropEdit && (
          <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface)]/70 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[var(--fp-cyan)]">
              <span>إطار قص وحدة التكرار من التصميم الكامل (قبل اللف على الرول)</span>
              <button
                type="button"
                data-testid="flat-preview-reset-crop"
                onClick={() => handleCropChange({ x: 0, y: 0, width: 1, height: 1 })}
                className="text-[11px] font-semibold text-[var(--fp-muted)] hover:text-[var(--fp-text)]"
              >
                إعادة الإطار كاملًا 100%
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-[11px]">
              <label className="space-y-1">
                <span className="text-[var(--fp-muted)] font-num">X بدء ({Math.round(crop.x * 100)}%)</span>
                <input
                  type="range"
                  data-testid="flat-crop-x"
                  min="0"
                  max="80"
                  value={Math.round(crop.x * 100)}
                  onChange={(e) => {
                    const nextX = Number(e.target.value) / 100;
                    handleCropChange({ ...crop, x: nextX });
                  }}
                  className="w-full accent-[#38BDF8]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--fp-muted)] font-num">Y بدء ({Math.round(crop.y * 100)}%)</span>
                <input
                  type="range"
                  data-testid="flat-crop-y"
                  min="0"
                  max="80"
                  value={Math.round(crop.y * 100)}
                  onChange={(e) => {
                    const nextY = Number(e.target.value) / 100;
                    handleCropChange({ ...crop, y: nextY });
                  }}
                  className="w-full accent-[#38BDF8]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--fp-muted)] font-num">العرض ({Math.round(crop.width * 100)}%)</span>
                <input
                  type="range"
                  data-testid="flat-crop-w"
                  min="15"
                  max="100"
                  value={Math.round(crop.width * 100)}
                  onChange={(e) => {
                    const nextW = Number(e.target.value) / 100;
                    handleCropChange({ ...crop, width: nextW });
                  }}
                  className="w-full accent-[#F5C451]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--fp-muted)] font-num">الارتفاع ({Math.round(crop.height * 100)}%)</span>
                <input
                  type="range"
                  data-testid="flat-crop-h"
                  min="15"
                  max="100"
                  value={Math.round(crop.height * 100)}
                  onChange={(e) => {
                    const nextH = Number(e.target.value) / 100;
                    handleCropChange({ ...crop, height: nextH });
                  }}
                  className="w-full accent-[#F5C451]"
                />
              </label>
            </div>
            {imgEl && imgEl.naturalWidth > 0 && (
              <div className="text-[10px] text-[var(--fp-muted)] font-num">
                أبعاد المنطقة المختارة: {Math.round(crop.width * imgEl.naturalWidth)} × {Math.round(crop.height * imgEl.naturalHeight)} px
                (الأصل: {imgEl.naturalWidth} × {imgEl.naturalHeight} px · تدوير: {orientationDeg}°)
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--fp-border)] pt-3 text-xs">
          <span className="text-[var(--fp-muted)] font-num">
            مقاس الوحدة المطبّق: {formatNum(wCm)} × {formatNum(lCm)} cm ({formatNum(wCm * 3)} × {formatNum(lCm * 3)} cm لـ 3×3)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--fp-border)] px-3 py-1.5 font-semibold hover:bg-slate-500/10"
            >
              إغلاق
            </button>
            {allowApplyToScene && onApply && (
              <button
                type="button"
                data-testid="apply-flat-repeat-btn"
                onClick={() =>
                  onApply({
                    repeatWidthCm: wCm,
                    repeatLengthCm: lCm,
                    aspectLocked: locked,
                    cropRect: allowCropEdit ? crop : undefined,
                    naturalWidth: imgEl?.naturalWidth,
                    naturalHeight: imgEl?.naturalHeight,
                  })
                }
                className="flex items-center gap-1.5 rounded-lg bg-[#F5C451] px-4 py-1.5 font-extrabold text-[#080F1D] hover:brightness-105"
              >
                <Check className="h-3.5 w-3.5" />
                <span>تطبيق على المعاينة</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
