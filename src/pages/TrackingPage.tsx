import { ChangeEvent, useMemo, useRef, useState } from 'react';
import { AlertCircle, Printer, ScanLine } from 'lucide-react';
import jsQR from 'jsqr';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import { calculateProjectUnified } from '../engines/project/projectCalculationEngine';
import { PieceStatus } from '../types';
import { QrImage } from '../components/common/QrImage';
import { buildPieceQrText } from '../utils/qr';
import { formatArea } from '../utils/format';

interface TrackingPageProps {
  store: FloorPulseStore;
}

const PIECE_STATUSES: PieceStatus[] = [
  'قيد الانتظار',
  'تم القص',
  'جاهز للتحميل',
  'تم التحميل',
  'وصل إلى الموقع',
  'تم التركيب',
  'تم التسليم',
];

export function TrackingPage({ store }: TrackingPageProps) {
  const { projects, activeProject, setActiveProjectId, setPieceStatus, pushToast } = store;
  const [statusFilter, setStatusFilter] = useState<string>('الكل');
  const [printLayout, setPrintLayout] = useState<'cards' | 'a4_labels'>('cards');
  const [highlightedPieceId, setHighlightedPieceId] = useState<string | null>(null);
  const qrInputRef = useRef<HTMLInputElement | null>(null);

  const calc = useMemo(() => {
    if (!activeProject) return null;
    return calculateProjectUnified(activeProject);
  }, [activeProject]);

  if (!activeProject || !calc) {
    return (
      <div className="mx-auto max-w-4xl rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-10 text-center text-sm text-[var(--fp-muted)]">
        لا توجد مشاريع لتوليد بطاقات QR حالياً.
      </div>
    );
  }

  const allUnits = calc.trackableUnits;

  const handleScanQrImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(bitmap, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imgData.data, imgData.width, imgData.height);
      if (!decoded?.data) {
        pushToast('warning', 'لم يتم العثور على رمز QR واضح في الصورة.');
        return;
      }
      const match = allUnits.find((u) => decoded.data.includes(u.pieceId));
      if (match) {
        setHighlightedPieceId(match.pieceId);
        setStatusFilter('الكل');
        pushToast('success', `تمت مطابقة الوحدة: ${match.title}.`);
      } else {
        pushToast('info', 'تمت قراءة رمز QR لكنه لا يطابق أي وحدة في المشروع النشط.');
      }
    } catch {
      pushToast('error', 'تعذر قراءة صورة رمز QR.');
    }
  };

  const visibleUnits =
    statusFilter === 'الكل'
      ? allUnits
      : allUnits.filter((u) => u.status === statusFilter);

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activeProject.id}
            onChange={(e) => setActiveProjectId(e.target.value)}
            aria-label="اختيار المشروع"
            className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-3 py-1.5 text-xs font-bold"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="تصفية حسب الحالة"
            className="rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-3 py-1.5 text-xs font-semibold"
          >
            <option value="الكل">كل الحالات ({allUnits.length})</option>
            {PIECE_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setPrintLayout('cards')}
              className={`rounded-md px-2.5 py-1 font-bold ${
                printLayout === 'cards' ? 'bg-[#0E7490] text-white' : 'text-[var(--fp-muted)]'
              }`}
            >
              بطاقات تفصيلية
            </button>
            <button
              type="button"
              onClick={() => setPrintLayout('a4_labels')}
              className={`rounded-md px-2.5 py-1 font-bold ${
                printLayout === 'a4_labels' ? 'bg-[#0E7490] text-white' : 'text-[var(--fp-muted)]'
              }`}
            >
              ملصقات A4 مجمّعة
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={qrInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleScanQrImage}
          />
          <button
            type="button"
            onClick={() => qrInputRef.current?.click()}
            className="flex items-center gap-1.5 rounded-lg border border-[var(--fp-border)] px-3 py-2 text-xs font-semibold hover:bg-slate-500/10"
          >
            <ScanLine className="h-3.5 w-3.5 text-[var(--fp-cyan)]" /> قراءة QR من صورة
          </button>
          <button
            type="button"
            disabled={calc.hasBlockingError || allUnits.length === 0}
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-lg bg-[#F5C451] px-4 py-2 text-xs font-bold text-[#080F1D] disabled:opacity-45"
          >
            <Printer className="h-3.5 w-3.5" /> طباعة بطاقات التتبع
          </button>
        </div>
      </section>

      {calc.hasBlockingError && (
        <div
          role="alert"
          data-testid="tracking-blocking-alert"
          className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-400 space-y-1 no-print"
        >
          <div className="flex items-center gap-2 font-bold">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>تعذر توليد بطاقات QR لهذا المشروع ({calc.systemLabel}) لوجود أخطاء في المدخلات:</span>
          </div>
          {calc.blockingErrors.map((err, i) => (
            <div key={i} className="pr-6">• {err.message} — {err.fixHint}</div>
          ))}
        </div>
      )}

      <p className="text-xs text-[var(--fp-muted)] no-print">
        النظام النشط: <strong className="text-[var(--fp-text)]">{calc.systemLabel}</strong> · يتم إنشاء رمز QR قياسي محلياً لكل وحدة تشغيلية (شرائح رول / صفوف مساجد / كراتين بلاط / قطع سجاد) مع حماية ضد ربط الحالات القديمة عند تغيّر المقاسات.
      </p>

      {visibleUnits.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--fp-border)] p-10 text-center text-sm text-[var(--fp-muted)]">
          لا توجد وحدات مطابقة لعرضها.
        </div>
      ) : (
        <div
          className={
            printLayout === 'a4_labels'
              ? 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4'
              : 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'
          }
        >
          {visibleUnits.map((unit, idx) => {
            const payload = buildPieceQrText({
              app: 'FloorPulse AI',
              pieceId: unit.pieceId,
              projectId: activeProject.id,
              projectName: activeProject.name,
              roomName: unit.roomName,
              system: unit.flooringSystem,
              kind: unit.unitKind,
              dimensions: unit.dimensionsLabel,
              areaM2: unit.areaM2,
              fingerprint: unit.fingerprint,
              status: unit.status,
            });
            const isHighlighted = highlightedPieceId === unit.pieceId;

            return (
              <article
                key={unit.pieceId}
                data-testid={`qr-card-${unit.stripIndex ?? idx + 1}`}
                className={`flex flex-col items-center rounded-2xl border bg-[var(--fp-surface)] text-center print-card ${
                  printLayout === 'a4_labels' ? 'p-2.5 space-y-1.5' : 'p-4 space-y-2.5'
                } ${isHighlighted ? 'border-[#F5C451] ring-2 ring-[#F5C451]/40' : 'border-[var(--fp-border)]'}`}
              >
                <div className="w-full">
                  <div className="text-sm font-bold text-[var(--fp-gold)] truncate">{unit.title}</div>
                  <div className="font-num text-[10px] text-[var(--fp-muted)] truncate">{unit.pieceId}</div>
                </div>

                <QrImage
                  value={payload}
                  size={printLayout === 'a4_labels' ? 112 : 156}
                  alt={`رمز QR للوحدة ${unit.title}`}
                />

                <div className="w-full rounded-xl bg-[var(--fp-surface-alt)] px-2.5 py-1.5 text-[11px] space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--fp-muted)]">النوع</span>
                    <span className="font-semibold truncate">{calc.systemLabel}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--fp-muted)]">المقاس / الوحدة</span>
                    <span className="font-num font-semibold">{unit.dimensionsLabel}</span>
                  </div>
                  {printLayout !== 'a4_labels' && (
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--fp-muted)]">المساحة</span>
                      <span className="font-num font-semibold text-[var(--fp-cyan)]">{formatArea(unit.areaM2)}</span>
                    </div>
                  )}
                  {unit.isStaleStatus && (
                    <div className="text-[10px] text-amber-400 font-semibold">
                      تغيّرت المواصفات — أُعيدت الحالة إلى قيد الانتظار
                    </div>
                  )}
                </div>

                <label className="w-full space-y-1 text-right no-print">
                  <span className="text-[11px] text-[var(--fp-muted)]">تحديث حالة الوحدة</span>
                  <select
                    value={unit.status}
                    onChange={(e) =>
                      setPieceStatus(activeProject.id, unit.pieceId, e.target.value as PieceStatus, unit.fingerprint)
                    }
                    className="w-full rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] px-2.5 py-1.5 text-xs font-semibold"
                  >
                    {PIECE_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </label>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
