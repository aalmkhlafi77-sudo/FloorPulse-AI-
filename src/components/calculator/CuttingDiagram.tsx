import { useMemo, useState } from 'react';
import { ZoomIn, ZoomOut, LayoutList, Map as MapIcon, AlertTriangle } from 'lucide-react';
import { CutStripPiece, ProjectCuttingSummary, RollPackEntry } from '../../types';
import { formatArea, formatNum } from '../../utils/format';

interface CuttingDiagramProps {
  summary: ProjectCuttingSummary;
  rollLengthM?: number;
}

const ROOM_COLORS = [
  { fill: '#0E7490', stroke: '#38BDF8' },
  { fill: '#1D4ED8', stroke: '#93C5FD' },
  { fill: '#047857', stroke: '#6EE7B7' },
  { fill: '#B45309', stroke: '#FCD34D' },
  { fill: '#6D28D9', stroke: '#C4B5FD' },
  { fill: '#0F766E', stroke: '#5EEAD4' },
];

function computePieceCutoutBox(piece: CutStripPiece) {
  if (!piece.isLShapeCutout || piece.cutoutLengthM <= 0 || piece.cutoutWidthM <= 0) {
    return null;
  }
  const instLen = piece.installedLengthM ?? piece.cutLengthM;
  const offRun =
    piece.cutoutOffsetRunM !== undefined
      ? piece.cutoutOffsetRunM
      : Math.max(0, instLen - piece.cutoutLengthM);
  const offSpan =
    piece.cutoutOffsetSpanM !== undefined
      ? piece.cutoutOffsetSpanM
      : Math.max(0, piece.usedWidthM - piece.cutoutWidthM);
  return {
    offRun,
    offSpan,
    len: piece.cutoutLengthM,
    wid: piece.cutoutWidthM,
  };
}

/**
 * Scrollable & zoomable SVG cutting layout diagram.
 * Supports both per-strip breakdown and physical 2D roll strip packing map,
 * showing exact L-cutouts across seams, cutting allowance, pattern extra,
 * alignment waste, roll offsets, and remaining tail length.
 */
export function CuttingDiagram({ summary, rollLengthM = 25 }: CuttingDiagramProps) {
  const [scale, setScale] = useState(1);
  const [viewMode, setViewMode] = useState<'strips' | 'rolls'>('strips');

  const rollPackByNum = useMemo(() => {
    const map = new Map<number, RollPackEntry>();
    for (const rp of summary.rollPacks ?? []) {
      map.set(rp.rollNumber, rp);
    }
    return map;
  }, [summary.rollPacks]);

  const rollGroups = useMemo(() => {
    const map = new Map<number, CutStripPiece[]>();
    for (const p of summary.allPieces) {
      const list = map.get(p.rollNumber) ?? [];
      list.push(p);
      map.set(p.rollNumber, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [summary.allPieces]);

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
  const rowH = 58;
  const rowGap = 16;
  const headerPad = 36;
  const maxRollW = Math.max(...summary.allPieces.map((p) => p.rollWidthM));
  const svgW = Math.max(760, Math.round(maxLen * pxPerM + labelGutter * 2 + 160));
  const svgH = Math.max(180, headerPad + summary.allPieces.length * (rowH + rowGap) + 24);

  // 2D Roll map metrics
  const maxRollDisplayLen = Math.max(
    rollLengthM,
    ...rollGroups.map(([rollNum, items]) => {
      const pack = rollPackByNum.get(rollNum);
      const nominalLen = pack?.rollLengthM ?? items[0]?.rollLengthM ?? rollLengthM;
      const maxEnd = Math.max(...items.map((p) => p.rollEndOffsetM ?? 0), items.reduce((s, p) => s + p.cutLengthM, 0));
      return Math.max(nominalLen, maxEnd);
    }),
  );
  const rollPxPerM = Math.min(54, Math.max(18, 720 / Math.max(4, maxRollDisplayLen))) * scale;
  const rollBandH = 78;
  const rollGap = 28;
  const rollSvgW = Math.max(780, Math.round(maxRollDisplayLen * rollPxPerM + labelGutter * 2 + 80));
  const rollSvgH = Math.max(180, headerPad + rollGroups.length * (rollBandH + rollGap) + 28);

  const roomColorMap = new Map<string, { fill: string; stroke: string }>();
  summary.rooms.forEach((r, idx) => {
    roomColorMap.set(r.roomId, ROOM_COLORS[idx % ROOM_COLORS.length]);
  });

  const hasPatternFieldCheck = summary.allPieces.some((p) => p.patternMatchStatus === 'needs_field_check');

  return (
    <div className="space-y-2.5" data-testid="cutting-diagram-container">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs no-print">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-[var(--fp-border)] bg-[var(--fp-panel)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('strips')}
              data-testid="diagram-tab-strips"
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                viewMode === 'strips' ? 'bg-[#0E7490] text-white' : 'text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
              }`}
            >
              <LayoutList className="h-3 w-3" /> قائمة الشرائح
            </button>
            <button
              type="button"
              onClick={() => setViewMode('rolls')}
              data-testid="diagram-tab-rolls"
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                viewMode === 'rolls' ? 'bg-[#F5C451] text-[#080F1D]' : 'text-[var(--fp-muted)] hover:text-[var(--fp-text)]'
              }`}
            >
              <MapIcon className="h-3 w-3" /> خريطة الرول 2D
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[var(--fp-muted)]">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-sm bg-[#0E7490] border border-[#38BDF8]" />
              طول مُركّب
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-sm bg-amber-400/45 border border-amber-400" />
              سماحية قص
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-sm bg-purple-500/45 border border-purple-400" />
              زيادة نقشة
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-sm bg-slate-500/35 border border-dashed border-amber-400" />
              بواقي
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-sm bg-red-500/35 border border-red-400" />
              اقتطاع L
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {hasPatternFieldCheck && (
            <span
              data-testid="pattern-field-check-badge"
              className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300"
            >
              <AlertTriangle className="h-3 w-3" />
              مطابقة النقشة تحتاج تحققًا ميدانيًا
            </span>
          )}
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
        {viewMode === 'strips' ? (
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
                <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(239,68,68,0.65)" strokeWidth="2" />
              </pattern>
            </defs>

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

              const instLen = Math.min(piece.cutLengthM, piece.installedLengthM ?? piece.cutLengthM);
              const allowLen = Math.max(0, piece.allowanceLengthM ?? 0);
              const patExtraLen = Math.max(0, piece.patternMatchExtraM ?? Math.max(0, piece.cutLengthM - instLen - allowLen));

              const instW = Math.max(0, Math.min(stripW, instLen * pxPerM));
              const allowW = Math.max(0, Math.min(stripW - instW, allowLen * pxPerM));
              const patExtraW = Math.max(0, Math.min(stripW - instW - allowW, patExtraLen * pxPerM));

              const cutout = computePieceCutoutBox(piece);
              const cutX = cutout ? labelGutter + cutout.offRun * pxPerM : 0;
              const cutY = cutout ? y + (cutout.offSpan / Math.max(0.01, piece.rollWidthM)) * rowH : 0;
              const cutW = cutout ? Math.max(2, Math.min(stripW, cutout.len * pxPerM)) : 0;
              const cutH = cutout ? Math.max(2, Math.min(usedH, (cutout.wid / Math.max(0.01, piece.rollWidthM)) * rowH)) : 0;

              const isNarrowStrip = stripW < 250;
              const textAnchorX = isNarrowStrip ? labelGutter + stripW + 10 : labelGutter + 10;
              const statsX = Math.max(labelGutter + stripW + 12, labelGutter + maxLen * pxPerM + 16);

              return (
                <g key={piece.pieceId} data-testid={`cut-piece-${idx}`}>
                  {/* Full roll-width backing (remnant width hatched) */}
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

                  {/* Installed length band */}
                  <rect
                    x={labelGutter}
                    y={y}
                    width={Math.max(instW, stripW - allowW - patExtraW)}
                    height={usedH}
                    rx="3"
                    fill={colors.fill}
                    stroke={colors.stroke}
                    strokeWidth="1.5"
                  />

                  {/* Cutting allowance segment */}
                  {allowW > 0.5 && (
                    <rect
                      x={labelGutter + instW}
                      y={y}
                      width={allowW}
                      height={usedH}
                      fill="rgba(245,196,81,0.42)"
                      stroke="#F5C451"
                      strokeWidth="1"
                    />
                  )}

                  {/* Pattern repeat rounding extra segment */}
                  {patExtraW > 0.5 && (
                    <rect
                      x={labelGutter + instW + allowW}
                      y={y}
                      width={patExtraW}
                      height={usedH}
                      fill="rgba(168,85,247,0.42)"
                      stroke="#C084FC"
                      strokeWidth="1"
                    />
                  )}

                  {/* Exact L-shape cutout polygon/rectangle */}
                  {cutout && cutW > 0 && cutH > 0 && (
                    <rect
                      x={cutX}
                      y={cutY}
                      width={cutW}
                      height={cutH}
                      fill="url(#cutoutHatch)"
                      stroke="#F87171"
                      strokeWidth="1.5"
                      data-testid={`strip-cutout-${idx}`}
                    />
                  )}

                  <text
                    x={textAnchorX}
                    y={y + Math.min(usedH - 6, 21)}
                    fill="#FFFFFF"
                    fontSize="11.5"
                    fontWeight="700"
                    fontFamily="Cairo, sans-serif"
                  >
                    {piece.roomName} · #{piece.stripIndex}/{piece.totalStrips} (Roll #{piece.rollNumber}
                    {piece.rollStartOffsetM !== undefined && piece.rollEndOffsetM !== undefined
                      ? ` @ ${formatNum(piece.rollStartOffsetM)}–${formatNum(piece.rollEndOffsetM)}m`
                      : ''})
                  </text>
                  <text
                    x={textAnchorX}
                    y={y + Math.min(usedH - 6, 38)}
                    fill={isNarrowStrip ? '#CBD5E1' : 'rgba(255,255,255,0.9)'}
                    fontSize="9.8"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {formatNum(piece.cutLengthM)}m × {formatNum(piece.usedWidthM)}m
                    {allowLen > 0 ? ` | +allow ${formatNum(allowLen)}m` : ''}
                    {patExtraLen > 0 ? ` | +rep ${formatNum(patExtraLen)}m` : ''}
                    {piece.remnantWidthM > 0 ? ` | rem ${formatNum(piece.remnantWidthM)}m` : ''}
                    {piece.isRotated ? ' | ROT ↔' : ' | PILE ↑'}
                    {cutout ? ` | L-cut ${formatNum(cutout.len)}×${formatNum(cutout.wid)}m` : ''}
                  </text>

                  <text
                    x={statsX}
                    y={y + 21}
                    fill="#38BDF8"
                    fontSize="10.5"
                    fontWeight="600"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    Net {formatArea(piece.netAreaM2)}
                  </text>
                  <text
                    x={statsX}
                    y={y + 37}
                    fill={remH > 0 || cutout || allowLen > 0 || patExtraLen > 0 ? '#F5C451' : '#64748B'}
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {piece.wasteAreaM2 > 0 ? `Waste ${formatArea(piece.wasteAreaM2)}` : 'No waste'}
                  </text>
                </g>
              );
            })}
          </svg>
        ) : (
          <svg
            width={rollSvgW}
            height={rollSvgH}
            viewBox={`0 0 ${rollSvgW} ${rollSvgH}`}
            className="block"
            role="img"
            aria-label={`خريطة الرولات ثنائية الأبعاد لعدد ${rollGroups.length} رول`}
            data-testid="cutting-diagram-rolls-svg"
          >
            <defs>
              <pattern id="rollTailHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(148,163,184,0.28)" strokeWidth="2" />
              </pattern>
              <pattern id="rollCutoutHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
                <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(239,68,68,0.65)" strokeWidth="2" />
              </pattern>
            </defs>

            {/* Ruler */}
            {Array.from({ length: Math.ceil(maxRollDisplayLen / 5) + 1 }).map((_, idx) => {
              const m = idx * 5;
              const x = labelGutter + m * rollPxPerM;
              return (
                <g key={m} transform={`translate(${x}, 0)`}>
                  <line x1="0" y1="18" x2="0" y2={rollSvgH - 12} stroke="rgba(148,163,184,0.14)" strokeWidth="1" strokeDasharray="3 4" />
                  <text x="0" y="13" fill="#94A3B8" fontSize="10" textAnchor="middle" fontFamily="IBM Plex Mono, monospace">
                    {m}m
                  </text>
                </g>
              );
            })}

            {rollGroups.map(([rollNum, items], rIdx) => {
              const y = headerPad + rIdx * (rollBandH + rollGap);
              const pack = rollPackByNum.get(rollNum);
              const thisRollLen = pack?.rollLengthM ?? items[0]?.rollLengthM ?? rollLengthM;
              const rollFullW = thisRollLen * rollPxPerM;
              const usedLen =
                pack?.usedLengthM ??
                Math.max(...items.map((p) => p.rollEndOffsetM ?? 0), items.reduce((s, p) => s + p.cutLengthM, 0));
              const remLen = pack?.tailLengthM ?? Math.max(0, thisRollLen - usedLen);
              const matLabel = pack?.materialName ?? items[0]?.materialName;
              const lotLabel = pack?.lotNumber ?? items[0]?.lotNumber;
              let fallbackCursorM = 0;

              return (
                <g key={rollNum} data-testid={`roll-pack-${rollNum}`}>
                  <text
                    x={labelGutter}
                    y={y - 7}
                    fill="#F5C451"
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    ROLL #{rollNum} — Used {formatNum(usedLen)}m / {formatNum(thisRollLen)}m ({remLen > 0 ? `tail ${formatNum(remLen)}m` : 'FULL'})
                    {matLabel ? ` · ${matLabel}` : ''}
                    {lotLabel ? ` [LOT ${lotLabel}]` : ''}
                  </text>
                  <rect
                    x={labelGutter}
                    y={y}
                    width={rollFullW}
                    height={rollBandH}
                    rx="6"
                    fill="url(#rollTailHatch)"
                    stroke="#475569"
                    strokeWidth="1.2"
                  />

                  {items.map((piece, pIdx) => {
                    const startM = piece.rollStartOffsetM ?? fallbackCursorM;
                    fallbackCursorM = startM + piece.cutLengthM;
                    const segX = labelGutter + startM * rollPxPerM;
                    const segW = Math.max(10, piece.cutLengthM * rollPxPerM);
                    const colors = roomColorMap.get(piece.roomId) ?? ROOM_COLORS[0];
                    const usedRatio = piece.rollWidthM > 0 ? piece.usedWidthM / piece.rollWidthM : 1;
                    const segH = Math.max(12, rollBandH * usedRatio);

                    const instLen = Math.min(piece.cutLengthM, piece.installedLengthM ?? piece.cutLengthM);
                    const allowLen = Math.max(0, piece.allowanceLengthM ?? 0);
                    const patExtraLen = Math.max(0, piece.patternMatchExtraM ?? Math.max(0, piece.cutLengthM - instLen - allowLen));

                    const instW = Math.max(0, Math.min(segW, instLen * rollPxPerM));
                    const allowW = Math.max(0, Math.min(segW - instW, allowLen * rollPxPerM));
                    const patExtraW = Math.max(0, Math.min(segW - instW - allowW, patExtraLen * rollPxPerM));

                    const alignW = Math.max(0, (piece.patternAlignmentWasteM ?? 0) * rollPxPerM);
                    const cutout = computePieceCutoutBox(piece);
                    const cutX = cutout ? segX + cutout.offRun * rollPxPerM : 0;
                    const cutY = cutout ? y + (cutout.offSpan / Math.max(0.01, piece.rollWidthM)) * rollBandH : 0;
                    const cutW = cutout ? Math.max(2, Math.min(segW, cutout.len * rollPxPerM)) : 0;
                    const cutH = cutout ? Math.max(2, Math.min(segH, (cutout.wid / Math.max(0.01, piece.rollWidthM)) * rollBandH)) : 0;

                    return (
                      <g key={piece.pieceId}>
                        {alignW > 1 && (
                          <rect
                            x={Math.max(labelGutter, segX - alignW)}
                            y={y}
                            width={alignW}
                            height={rollBandH}
                            fill="rgba(168,85,247,0.32)"
                            stroke="#C084FC"
                            strokeWidth="1"
                            strokeDasharray="2 2"
                          />
                        )}
                        <rect
                          x={segX}
                          y={y}
                          width={Math.max(instW, segW - allowW - patExtraW)}
                          height={segH}
                          fill={colors.fill}
                          stroke={colors.stroke}
                          strokeWidth="1.5"
                        />
                        {allowW > 0.5 && (
                          <rect
                            x={segX + instW}
                            y={y}
                            width={allowW}
                            height={segH}
                            fill="rgba(245,196,81,0.42)"
                            stroke="#F5C451"
                            strokeWidth="1"
                          />
                        )}
                        {patExtraW > 0.5 && (
                          <rect
                            x={segX + instW + allowW}
                            y={y}
                            width={patExtraW}
                            height={segH}
                            fill="rgba(168,85,247,0.42)"
                            stroke="#C084FC"
                            strokeWidth="1"
                          />
                        )}
                        {cutout && cutW > 0 && cutH > 0 && (
                          <rect
                            x={cutX}
                            y={cutY}
                            width={cutW}
                            height={cutH}
                            fill="url(#rollCutoutHatch)"
                            stroke="#F87171"
                            strokeWidth="1.5"
                            data-testid={`roll-cutout-${rollNum}-${pIdx}`}
                          />
                        )}
                        {pIdx > 0 && (
                          <line
                            x1={segX}
                            y1={y}
                            x2={segX}
                            y2={y + rollBandH}
                            stroke="#F5C451"
                            strokeWidth="2"
                            strokeDasharray="4 3"
                          />
                        )}
                        {segW >= 46 && (
                          <>
                            <text
                              x={segX + 6}
                              y={y + 18}
                              fill="#FFFFFF"
                              fontSize="10"
                              fontWeight="700"
                              fontFamily="Cairo, sans-serif"
                            >
                              {piece.roomName} #{piece.stripIndex}
                            </text>
                            <text
                              x={segX + 6}
                              y={y + 34}
                              fill="rgba(255,255,255,0.9)"
                              fontSize="9"
                              fontFamily="IBM Plex Mono, monospace"
                            >
                              {formatNum(piece.cutLengthM)}×{formatNum(piece.usedWidthM)}m {piece.isRotated ? '↔' : '↑'}
                            </text>
                            {segW >= 90 && (
                              <text
                                x={segX + 6}
                                y={y + 49}
                                fill="rgba(245,196,81,0.95)"
                                fontSize="8.5"
                                fontFamily="IBM Plex Mono, monospace"
                              >
                                {formatNum(startM)}–{formatNum(startM + piece.cutLengthM)}m
                              </text>
                            )}
                          </>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>
        )}
      </div>

      <p className="text-[11px] text-[var(--fp-muted)]">
        عرض الرول الأقصى: <span className="font-num">{formatNum(maxRollW)} m</span> · إجمالي الرولات المطلوبة: <span className="font-num font-bold text-[var(--fp-text)]">{summary.totalRollsNeeded}</span> · اتجاه السهم (↑ طولي / ↔ مُدوّر)
      </p>
    </div>
  );
}
