import { ChangeEvent, useMemo, useRef, useState } from 'react';
import { Printer, ScanLine } from 'lucide-react';
import jsQR from 'jsqr';
import { FloorPulseStore } from '../hooks/useFloorPulseStore';
import { calculateProjectCutting } from '../engines/cutting/cuttingEngine';
import { PieceStatus } from '../types';
import { QrImage } from '../components/common/QrImage';
import { buildPieceQrText } from '../utils/qr';
import { formatArea, formatNum } from '../utils/format';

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

  const summary = useMemo(() => {
    if (!activeProject) return null;
    return calculateProjectCutting(
      activeProject.id,
      activeProject.rooms,
      activeProject.config,
      activeProject.pieceStatuses,
    );
  }, [activeProject]);

  if (!activeProject || !summary) {
    return (
      <div className="mx-auto max-w-4xl rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-10 text-center text-sm text-[var(--fp-muted)]">
        لا توجد مشاريع لتوليد بطاقات QR حالياً.
      </div>
    );
  }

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
      const match = summary.allPieces.find((p) => decoded.data.includes(p.pieceId));
      if (match) {
        setHighlightedPieceId(match.pieceId);
        setStatusFilter('الكل');
        pushToast('success', `تمت مطابقة القطعة: ${match.roomName} #${match.stripIndex}.`);
      } else {
        pushToast('info', 'تمت قراءة رمز QR لكنه لا يطابق قطعة في المشروع النشط.');
      }
    } catch {
      pushToast('error', 'تعذر قراءة صورة رمز QR.');
    }
  };

  const visiblePieces =
    statusFilter === 'الكل'
      ? summary.allPieces
      : summary.allPieces.filter((p) => p.status === statusFilter);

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
            <option value="الكل">كل الحالات ({summary.allPieces.length})</option>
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
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-lg bg-[#F5C451] px-4 py-2 text-xs font-bold text-[#080F1D]"
          >
            <Printer className="h-3.5 w-3.5" /> طباعة بطاقات القطع
          </button>
        </div>
      </section>

      <p className="text-xs text-[var(--fp-muted)] no-print">
        يتم إنشاء رمز QR قياسي حقيقي محلياً لكل قطعة قص بمعرّف فريد مع اتجاه الوبرة وبيانات الوصلة. حالة القطع محفوظة محلياً داخل هذا المتصفح.
      </p>

      {visiblePieces.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--fp-border)] p-10 text-center text-sm text-[var(--fp-muted)]">
          لا توجد قطع مطابقة لعرضها.
        </div>
      ) : (
        <div
          className={
            printLayout === 'a4_labels'
              ? 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4'
              : 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'
          }
        >
          {visiblePieces.map((piece) => {
            const payload = buildPieceQrText({
              app: 'FloorPulse AI',
              pieceId: piece.pieceId,
              projectId: activeProject.id,
              projectName: activeProject.name,
              roomName: piece.roomName,
              strip: `${piece.stripIndex}/${piece.totalStrips}`,
              roll: piece.rollNumber,
              cut: `${formatNum(piece.cutLengthM)}x${formatNum(piece.usedWidthM)}m`,
              status: piece.status,
            });
            const isHighlighted = highlightedPieceId === piece.pieceId;

            return (
              <article
                key={piece.pieceId}
                data-testid={`qr-card-${piece.stripIndex}`}
                className={`flex flex-col items-center rounded-2xl border bg-[var(--fp-surface)] text-center print-card ${
                  printLayout === 'a4_labels' ? 'p-2.5 space-y-1.5' : 'p-4 space-y-2.5'
                } ${isHighlighted ? 'border-[#F5C451] ring-2 ring-[#F5C451]/40' : 'border-[var(--fp-border)]'}`}
              >
                <div className="w-full">
                  <div className="text-sm font-bold text-[var(--fp-gold)] truncate">{piece.roomName}</div>
                  <div className="font-num text-[10px] text-[var(--fp-muted)] truncate">{piece.pieceId}</div>
                </div>

                <QrImage
                  value={payload}
                  size={printLayout === 'a4_labels' ? 112 : 156}
                  alt={`رمز QR للقطعة ${piece.roomName} شريحة ${piece.stripIndex}`}
                />

                <div className="w-full rounded-xl bg-[var(--fp-surface-alt)] px-2.5 py-1.5 text-[11px] space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[var(--fp-muted)]">الشريحة / الرول</span>
                    <span className="font-num font-semibold">{piece.stripIndex}/{piece.totalStrips} · R{piece.rollNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--fp-muted)]">المقاس</span>
                    <span className="font-num font-semibold">{formatNum(piece.cutLengthM)}×{formatNum(piece.usedWidthM)}m</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--fp-muted)]">الاتجاه / الوصلة</span>
                    <span className="font-num font-semibold text-[var(--fp-cyan)]">
                      {piece.isRotated ? 'ROT ↔' : 'PILE ↑'}{piece.totalStrips > 1 ? ' · SEAM' : ''}
                    </span>
                  </div>
                  {printLayout !== 'a4_labels' && (
                    <div className="flex justify-between">
                      <span className="text-[var(--fp-muted)]">الصافي</span>
                      <span className="font-num font-semibold text-[var(--fp-cyan)]">{formatArea(piece.netAreaM2)}</span>
                    </div>
                  )}
                </div>

                <label className="w-full space-y-1 text-right no-print">
                  <span className="text-[11px] text-[var(--fp-muted)]">تحديث حالة القطعة</span>
                  <select
                    value={piece.status}
                    onChange={(e) => setPieceStatus(activeProject.id, piece.pieceId, e.target.value as PieceStatus)}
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
