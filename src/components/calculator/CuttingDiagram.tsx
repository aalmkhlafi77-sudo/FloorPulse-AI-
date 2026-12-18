import { useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { ProjectCuttingSummary } from '../../types';
import { formatArea, formatNum } from '../../utils/format';

interface CuttingDiagramProps {
  summary: ProjectCuttingSummary;
}

const ROOM_COLORS = [
  { fill: '#0E7490', stroke: '#38BDF8' },
  { fill: '#1D4ED8', stroke: '#93C5FD' },
  { fill: '#047857', stroke: '#6EE7B7' },
  { fill: '#B45309', stroke: '#FCD34D' },
  { fill: '#6D28D9', stroke: '#C4B5FD' },
  { fill: '#0F766E', stroke: '#5EEAD4' },
];

/**
 * Scrollable & zoomable SVG cutting layout diagram.
 * Dynamically scales height for ALL strips across 12+ rooms — never hides or clips pieces.
 */
export function CuttingDiagram({ summary }: CuttingDiagramProps) {
  const [scale, setScale] = useState(1);

  if (summary.allPieces.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--fp-border)] p-8 text-center text-sm text-[var(--fp-muted)]">
        أضف غرفة واحدة على الأقل لعرض مخطط قص الرولات والشرائح والبواقي.
      </div>
    );
  }

  const maxLen = Math.max(4, ...summary.allPieces.map((p) => p.cutLengthM));
  const pxPerM = Math.min(82, Math.max(38, 660 / maxLen)) * scale;
  const labelGutter = 18;
  const rowH = 54;
  const rowGap = 14;
  const headerPad = 36;
  const maxRollW = Math.max(...summary.allPieces.map((p) => p.rollWidthM));
  const svgW = Math.max(760, Math.round(maxLen * pxPerM + labelGutter * 2 + 120));
  const svgH = Math.max(180, headerPad + summary.allPieces.length * (rowH + rowGap) + 24);

  const roomColorMap = new Map<string, { fill: string; stroke: string }>();
  summary.rooms.forEach((r, idx) => {
    roomColorMap.set(r.roomId, ROOM_COLORS[idx % ROOM_COLORS.length]);
  });

  return (
    <div className="space-y-2.5" data-testid="cutting-diagram-container">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs no-print">
        <div className="flex flex-wrap items-center gap-4 text-[var(--fp-muted)]">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-[#0E7490] border border-[#38BDF8]" />
            الجزء المطلوب (صافي)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-slate-500/35 border border-dashed border-amber-400" />
            بواقي عرض الرول
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-red-500/35 border border-red-400" />
            اقتطاع حرف L
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[var(--fp-muted)] font-num">{summary.allPieces.length} شريحة</span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.6, Number((s - 0.2).toFixed(1))))}
            className="grid h-7 w-7 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10"
            aria-label="تصغير المخطط"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="font-num w-10 text-center">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.2).toFixed(1))))}
            className="grid h-7 w-7 place-items-center rounded border border-[var(--fp-border)] hover:bg-slate-500/10"
            aria-label="تكبير المخطط"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div
        dir="ltr"
        className="max-h-[540px] w-full overflow-auto rounded-xl border border-[var(--fp-border)] bg-[#060D1A] fp-scroll"
      >
        <svg
          width={svgW}
          height={svgH}
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="block"
          role="img"
          aria-label={`مخطط قص يحتوي على ${summary.allPieces.length} قطعة`}
          data-testid="cutting-diagram-svg"
        >
          <defs>
            <pattern id="wasteHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(245,196,81,0.35)" strokeWidth="2" />
            </pattern>
            <pattern id="cutoutHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(239,68,68,0.55)" strokeWidth="2" />
            </pattern>
          </defs>

          {/* Scale ruler ticks */}
          <line x1={labelGutter} y1={24} x2={labelGutter + maxLen * pxPerM} y2={24} stroke="#334155" strokeWidth="1" />
          {Array.from({ length: Math.ceil(maxLen) + 1 }).map((_, m) => (
            <g key={m} transform={`translate(${labelGutter + m * pxPerM}, 0)`}>
              <line x1="0" y1="18" x2="0" y2="26" stroke="#64748B" strokeWidth="1" />
              <text x="0" y="13" fill="#94A3B8" fontSize="10" textAnchor="middle" fontFamily="IBM Plex Mono, monospace">
                {m}m
              </text>
            </g>
          ))}

          {summary.allPieces.map((piece, idx) => {
            const y = headerPad + idx * (rowH + rowGap);
            const stripW = Math.max(40, piece.cutLengthM * pxPerM);
            const colors = roomColorMap.get(piece.roomId) ?? ROOM_COLORS[0];
            const usedRatio = piece.rollWidthM > 0 ? piece.usedWidthM / piece.rollWidthM : 1;
            const usedH = Math.max(8, rowH * usedRatio);
            const remH = Math.max(0, rowH - usedH);

            // L-shape cutout sub-rectangle drawn visually at the far right of the used portion
            const cutW =
              piece.isLShapeCutout && piece.cutoutLengthM > 0
                ? Math.min(stripW, piece.cutoutLengthM * pxPerM)
                : 0;
            const cutH =
              piece.isLShapeCutout && piece.cutoutWidthM > 0 && piece.rollWidthM > 0
                ? Math.min(usedH, (piece.cutoutWidthM / piece.rollWidthM) * rowH)
                : 0;

            return (
              <g key={piece.pieceId} data-testid={`cut-piece-${idx}`}>
                {/* Full roll strip outline */}
                <rect
                  x={labelGutter}
                  y={y}
                  width={stripW}
                  height={rowH}
                  rx="4"
                  fill="url(#wasteHatch)"
                  stroke="rgba(245,196,81,0.55)"
                  strokeDasharray="4 3"
                  strokeWidth="1"
                />

                {/* Active requested piece width */}
                <rect
                  x={labelGutter}
                  y={y}
                  width={stripW}
                  height={usedH}
                  rx="3"
                  fill={colors.fill}
                  stroke={colors.stroke}
                  strokeWidth="1.5"
                />

                {/* L-shape notch/cutout region */}
                {cutW > 0 && cutH > 0 && (
                  <rect
                    x={labelGutter + stripW - cutW}
                    y={y + usedH - cutH}
                    width={cutW}
                    height={cutH}
                    fill="url(#cutoutHatch)"
                    stroke="#F87171"
                    strokeWidth="1.5"
                  />
                )}

                {/* Piece label inside or beside */}
                <text
                  x={labelGutter + 10}
                  y={y + Math.min(usedH - 6, 22)}
                  fill="#FFFFFF"
                  fontSize="12"
                  fontWeight="700"
                  fontFamily="Cairo, sans-serif"
                >
                  {piece.roomName} · #{piece.stripIndex}/{piece.totalStrips} (Roll {piece.rollNumber})
                </text>
                <text
                  x={labelGutter + 10}
                  y={y + Math.min(usedH - 6, 38)}
                  fill="rgba(255,255,255,0.88)"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {formatNum(piece.cutLengthM)}m × {formatNum(piece.usedWidthM)}m used
                  {piece.remnantWidthM > 0 ? ` | rem ${formatNum(piece.remnantWidthM)}m` : ''}
                  {piece.isRotated ? ' | ROT' : ''}
                  {cutW > 0 ? ` | L-cut ${formatNum(piece.cutoutLengthM)}×${formatNum(piece.cutoutWidthM)}m` : ''}
                </text>

                {/* Net/waste summary at end of strip */}
                <text
                  x={labelGutter + stripW + 10}
                  y={y + 22}
                  fill="#38BDF8"
                  fontSize="10.5"
                  fontWeight="600"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  Net {formatArea(piece.netAreaM2)}
                </text>
                <text
                  x={labelGutter + stripW + 10}
                  y={y + 38}
                  fill={remH > 0 || cutW > 0 ? '#F5C451' : '#64748B'}
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {piece.wasteAreaM2 > 0 ? `Waste ${formatArea(piece.wasteAreaM2)}` : 'No waste'}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <p className="text-[11px] text-[var(--fp-muted)]">
        عرض الرول الأقصى في الخطة: <span className="font-num">{formatNum(maxRollW)} m</span> · إجمالي الرولات المطلوبة: <span className="font-num font-bold text-[var(--fp-text)]">{summary.totalRollsNeeded}</span>
      </p>
    </div>
  );
}
