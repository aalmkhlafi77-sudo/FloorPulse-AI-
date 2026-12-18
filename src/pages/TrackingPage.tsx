import { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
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
  const { projects, activeProject, setActiveProjectId, setPieceStatus } = store;
  const [statusFilter, setStatusFilter] = useState<string>('الكل');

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
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="flex items-center gap-1.5 rounded-lg bg-[#F5C451] px-4 py-2 text-xs font-bold text-[#080F1D]"
        >
          <Printer className="h-3.5 w-3.5" /> طباعة بطاقات القطع
        </button>
      </section>

      <p className="text-xs text-[var(--fp-muted)] no-print">
        يتم إنشاء رمز QR قياسي حقيقي محلياً لكل قطعة قص بمعرّف فريد. حالة القطع محفوظة محلياً داخل هذا المتصفح (لا يوجد تتبع مركزي متزامن بين الأجهزة في هذا الإصدار).
      </p>

      {visiblePieces.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--fp-border)] p-10 text-center text-sm text-[var(--fp-muted)]">
          لا توجد قطع مطابقة لعرضها.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

            return (
              <article
                key={piece.pieceId}
                data-testid={`qr-card-${piece.stripIndex}`}
                className="flex flex-col items-center rounded-2xl border border-[var(--fp-border)] bg-[var(--fp-surface)] p-4 text-center space-y-2.5 print-card"
              >
                <div className="w-full">
                  <div className="text-sm font-bold text-[var(--fp-gold)] truncate">{piece.roomName}</div>
                  <div className="font-num text-[11px] text-[var(--fp-muted)] truncate">{piece.pieceId}</div>
                </div>

                <QrImage
                  value={payload}
                  size={156}
                  alt={`رمز QR للقطعة ${piece.roomName} شريحة ${piece.stripIndex}`}
                />

                <div className="w-full rounded-xl bg-[var(--fp-surface-alt)] px-3 py-2 text-[11px] space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[var(--fp-muted)]">الشريحة / الرول</span>
                    <span className="font-num font-semibold">{piece.stripIndex}/{piece.totalStrips} · Roll {piece.rollNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--fp-muted)]">المقاس الصافي</span>
                    <span className="font-num font-semibold">{formatNum(piece.cutLengthM)}×{formatNum(piece.usedWidthM)}m</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--fp-muted)]">المساحة الصافية</span>
                    <span className="font-num font-semibold text-[var(--fp-cyan)]">{formatArea(piece.netAreaM2)}</span>
                  </div>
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
