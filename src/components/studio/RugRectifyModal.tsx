import { PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Crop, RotateCcw, Sparkles, X } from 'lucide-react';
import { AreaRugCropMargins, Point2D } from '../../types';
import {
  DEFAULT_CROP_MARGINS,
  DEFAULT_RECTIFY_QUAD,
  rectifyImageToCanvas,
} from '../../engines/areaRug/rugGeometry';

interface RugRectifyModalProps {
  open: boolean;
  title: string;
  imageUrl: string;
  initialQuad?: [Point2D, Point2D, Point2D, Point2D];
  initialCropMargins?: AreaRugCropMargins;
  onClose: () => void;
  onApply: (
    quad: [Point2D, Point2D, Point2D, Point2D],
    cropMargins: AreaRugCropMargins,
    aspectWOverH: number,
  ) => void;
}

const CORNER_LABELS = ['1 · أعلى يسار', '2 · أعلى يمين', '3 · أسفل يمين', '4 · أسفل يسار'];

export function RugRectifyModal({
  open,
  title,
  imageUrl,
  initialQuad,
  initialCropMargins,
  onClose,
  onApply,
}: RugRectifyModalProps) {
  const srcCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragIdxRef = useRef<number | null>(null);

  const [imgLoadedTick, setImgLoadedTick] = useState(0);
  const [quad, setQuad] = useState<[Point2D, Point2D, Point2D, Point2D]>(() =>
    initialQuad
      ? ([
          { ...initialQuad[0] },
          { ...initialQuad[1] },
          { ...initialQuad[2] },
          { ...initialQuad[3] },
        ] as [Point2D, Point2D, Point2D, Point2D])
      : ([...DEFAULT_RECTIFY_QUAD.map((p) => ({ ...p }))] as [Point2D, Point2D, Point2D, Point2D]),
  );
  const [margins, setMargins] = useState<AreaRugCropMargins>(() => ({
    ...(initialCropMargins ?? DEFAULT_CROP_MARGINS),
  }));
  const [previewMeta, setPreviewMeta] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    if (!open) return;
    setQuad(
      initialQuad
        ? ([
            { ...initialQuad[0] },
            { ...initialQuad[1] },
            { ...initialQuad[2] },
            { ...initialQuad[3] },
          ] as [Point2D, Point2D, Point2D, Point2D])
        : ([...DEFAULT_RECTIFY_QUAD.map((p) => ({ ...p }))] as [Point2D, Point2D, Point2D, Point2D]),
    );
    setMargins({ ...(initialCropMargins ?? DEFAULT_CROP_MARGINS) });
  }, [open, initialQuad, initialCropMargins]);

  useEffect(() => {
    if (!open || !imageUrl) {
      imgRef.current = null;
      return;
    }
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      imgRef.current = img;
      setImgLoadedTick((t) => t + 1);
    };
    img.onerror = () => {
      if (!active) return;
      imgRef.current = null;
    };
    img.src = imageUrl;
    return () => {
      active = false;
    };
  }, [open, imageUrl]);

  // Draw source image + interactive perspective quad + crop margins guide
  const srcLayout = useMemo(() => {
    const img = imgRef.current;
    const cw = 460;
    const ch = 340;
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      return { cw, ch, dx: 20, dy: 20, dw: cw - 40, dh: ch - 40 };
    }
    const pad = 22;
    const scale = Math.min((cw - pad * 2) / img.naturalWidth, (ch - pad * 2) / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    const dx = (cw - dw) / 2;
    const dy = (ch - dh) / 2;
    return { cw, ch, dx, dy, dw, dh };
  }, [imgLoadedTick]);

  useEffect(() => {
    if (!open) return;
    const canvas = srcCanvasRef.current;
    const img = imgRef.current;
    if (!canvas) return;
    canvas.width = srcLayout.cw;
    canvas.height = srcLayout.ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, srcLayout.cw, srcLayout.ch);
    ctx.fillStyle = '#060D1A';
    ctx.fillRect(0, 0, srcLayout.cw, srcLayout.ch);

    if (img) {
      ctx.drawImage(img, srcLayout.dx, srcLayout.dy, srcLayout.dw, srcLayout.dh);
    }

    const pxCorners = quad.map((q) => ({
      x: srcLayout.dx + q.x * srcLayout.dw,
      y: srcLayout.dy + q.y * srcLayout.dh,
    }));

    // Dim outside selected quad slightly
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
    ctx.beginPath();
    ctx.rect(0, 0, srcLayout.cw, srcLayout.ch);
    ctx.moveTo(pxCorners[0].x, pxCorners[0].y);
    ctx.lineTo(pxCorners[3].x, pxCorners[3].y);
    ctx.lineTo(pxCorners[2].x, pxCorners[2].y);
    ctx.lineTo(pxCorners[1].x, pxCorners[1].y);
    ctx.closePath();
    ctx.fill('evenodd');
    ctx.restore();

    // Connecting perspective frame
    ctx.strokeStyle = '#F5C451';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    pxCorners.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.stroke();

    // 4 draggable corner handles
    pxCorners.forEach((p, idx) => {
      ctx.fillStyle = idx === 0 ? '#10B981' : '#38BDF8';
      ctx.strokeStyle = '#080F1D';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#080F1D';
      ctx.font = '700 10px IBM Plex Mono, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(String(idx + 1), p.x, p.y + 3.5);
    });
  }, [open, quad, srcLayout, imgLoadedTick]);

  // Live flattened preview
  useEffect(() => {
    if (!open) return;
    const pCanvas = previewCanvasRef.current;
    const img = imgRef.current;
    if (!pCanvas || !img) return;

    const rectified = rectifyImageToCanvas(img, quad, margins);
    if (!rectified) return;

    const cw = 460;
    const ch = 340;
    pCanvas.width = cw;
    pCanvas.height = ch;
    const ctx = pCanvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#060D1A';
    ctx.fillRect(0, 0, cw, ch);

    const pad = 20;
    const scale = Math.min((cw - pad * 2) / rectified.width, (ch - pad * 2) / rectified.height);
    const dw = rectified.width * scale;
    const dh = rectified.height * scale;
    ctx.drawImage(rectified, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
    setPreviewMeta({ w: rectified.width, h: rectified.height });
  }, [open, quad, margins, imgLoadedTick]);

  if (!open) return null;

  const toNormPoint = (e: ReactPointerEvent<HTMLCanvasElement>): Point2D | null => {
    const canvas = srcCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * srcLayout.cw;
    const sy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * srcLayout.ch;
    return {
      x: Math.max(0, Math.min(1, (sx - srcLayout.dx) / Math.max(1, srcLayout.dw))),
      y: Math.max(0, Math.min(1, (sy - srcLayout.dy) / Math.max(1, srcLayout.dh))),
    };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = srcCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * srcLayout.cw;
    const sy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * srcLayout.ch;

    let bestIdx = -1;
    let bestDist = 24;
    quad.forEach((q, idx) => {
      const px = srcLayout.dx + q.x * srcLayout.dw;
      const py = srcLayout.dy + q.y * srcLayout.dh;
      const d = Math.hypot(sx - px, sy - py);
      if (d <= bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    if (bestIdx !== -1) {
      dragIdxRef.current = bestIdx;
      canvas.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragIdxRef.current === null) return;
    const norm = toNormPoint(e);
    if (!norm) return;
    const idx = dragIdxRef.current;
    setQuad((prev) =>
      prev.map((p, i) => (i === idx ? norm : p)) as [Point2D, Point2D, Point2D, Point2D],
    );
  };

  const handlePointerUp = () => {
    dragIdxRef.current = null;
  };

  const handleReset = () => {
    setQuad([...DEFAULT_RECTIFY_QUAD.map((p) => ({ ...p }))] as [Point2D, Point2D, Point2D, Point2D]);
    setMargins({ ...DEFAULT_CROP_MARGINS });
  };

  const handleApply = () => {
    const aspect = previewMeta.h > 0 ? previewMeta.w / previewMeta.h : 1;
    onApply(quad, margins, Number.isFinite(aspect) && aspect > 0 ? aspect : 1);
  };

  return (
    <div
      className="fixed inset-0 z-[260] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="تسوية منظور السجادة وقص الحواف"
      data-testid="rug-rectify-modal"
    >
      <div className="w-full max-w-5xl rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-panel)] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-[var(--fp-border)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Crop className="h-4 w-4 text-[var(--fp-gold)]" />
            <div>
              <h3 className="text-sm font-extrabold text-[var(--fp-text)]">
                تسوية منظور السجادة وقص الحواف — {title}
              </h3>
              <p className="text-[11px] text-[var(--fp-muted)]">
                اسحب الزوايا الأربع لتحديد حدود السجادة في الصورة المائلة وسيتم استعدالها هندسياً تلقائياً قبل الفرش.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--fp-border)] text-[var(--fp-muted)] hover:text-white"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Source Quad Picker */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[var(--fp-cyan)]">1. حدد زوايا السجادة الأربع في الصورة الأصلية</span>
                <button
                  type="button"
                  onClick={handleReset}
                  className="flex items-center gap-1 rounded border border-[var(--fp-border)] px-2 py-0.5 text-[11px] font-semibold hover:bg-slate-500/10"
                >
                  <RotateCcw className="h-3 w-3" /> إعادة ضبط
                </button>
              </div>
              <canvas
                ref={srcCanvasRef}
                data-testid="rug-rectify-src-canvas"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full rounded-xl border border-[var(--fp-border)] bg-[#060D1A] cursor-crosshair touch-none"
              />
              <div className="grid grid-cols-4 gap-1 text-[10px] text-[var(--fp-muted)]">
                {CORNER_LABELS.map((lbl, idx) => (
                  <div key={lbl} className="rounded border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] px-1.5 py-1 text-center font-num">
                    {lbl} ({Math.round(quad[idx].x * 100)}%,{Math.round(quad[idx].y * 100)}%)
                  </div>
                ))}
              </div>
            </div>

            {/* Live Flattened Preview */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[#10B981]">2. النتيجة المسطّحة والمقصوصة (جاهزة للفرش)</span>
                <span className="font-num text-[11px] text-[var(--fp-muted)]">
                  {previewMeta.w}×{previewMeta.h} px
                </span>
              </div>
              <canvas
                ref={previewCanvasRef}
                data-testid="rug-rectify-preview-canvas"
                className="w-full rounded-xl border border-[var(--fp-border)] bg-[#060D1A]"
              />
              {/* Outer Margin Trim Sliders */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface-alt)] p-2.5">
                {(
                  [
                    ['top', 'قص أعلى'],
                    ['right', 'قص يمين'],
                    ['bottom', 'قص أسفل'],
                    ['left', 'قص يسار'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="space-y-1">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-[var(--fp-muted)]">{label}</span>
                      <span className="font-num font-bold">{Math.round(margins[key] * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="35"
                      value={Math.round(margins[key] * 100)}
                      onChange={(e) =>
                        setMargins((prev) => ({ ...prev, [key]: Number(e.target.value) / 100 }))
                      }
                      className="w-full accent-[#F5C451]"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--fp-border)] px-5 py-3 bg-[var(--fp-surface-alt)]">
          <span className="text-[11px] text-[var(--fp-muted)]">
            تُحفظ الزوايا غير المدمّرة مع التصميم ويمكن تعديلها لاحقاً دون فقدان الصورة الأصلية.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--fp-border)] px-4 py-2 text-xs font-semibold hover:bg-slate-500/10"
            >
              إلغاء
            </button>
            <button
              type="button"
              data-testid="rug-rectify-apply"
              onClick={handleApply}
              className="flex items-center gap-1.5 rounded-lg bg-[#F5C451] px-4 py-2 text-xs font-extrabold text-[#080F1D] hover:brightness-105"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>تطبيق القص والتسوية</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
