import React, { useEffect, useRef, useState } from 'react';
import { Download, Grid, Printer, Ruler } from 'lucide-react';
import { AreaRugLayoutState, StudioAreaRugItem, StudioState } from '../../types';
import {
  AreaRugRenderResources,
  hitTestBlueprint2D,
  renderRugBlueprint2D,
} from '../../engines/areaRug/rugRenderer';

interface RugBlueprint2DCanvasProps {
  studio: StudioState;
  layout: AreaRugLayoutState;
  resources: AreaRugRenderResources;
  onSelectRug: (rugId: string) => void;
  onMoveRug: (rugId: string, centerXNorm: number, centerYNorm: number) => void;
  onToggleGrid: () => void;
  onToggleDimensions: () => void;
  compact?: boolean;
}

export const RugBlueprint2DCanvas: React.FC<RugBlueprint2DCanvasProps> = ({
  studio,
  layout,
  resources,
  onSelectRug,
  onMoveRug,
  onToggleGrid,
  onToggleDimensions,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    rugId: string;
    offsetXNorm: number;
    offsetYNorm: number;
  } | null>(null);
  const [sizeTick, setSizeTick] = useState(0);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setSizeTick((t) => t + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderRugBlueprint2D(canvas, studio, layout, resources, {
      showGrid: layout.showBlueprintGrid,
      showDimensions: layout.showBlueprintDimensions,
      selectedRugId: layout.selectedRugId,
    });
  }, [studio, layout, resources, sizeTick]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = hitTestBlueprint2D({ x, y }, rect.width, rect.height, studio, layout);
    if (!hit.rugId) return;
    onSelectRug(hit.rugId);
    const targetRug: StudioAreaRugItem | undefined = layout.rugs.find((r) => r.id === hit.rugId);
    if (!targetRug || targetRug.locked) return;
    dragRef.current = {
      rugId: hit.rugId,
      offsetXNorm: targetRug.centerXNorm - hit.xNorm,
      offsetYNorm: targetRug.centerYNorm - hit.yNorm,
    };
    canvas.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = hitTestBlueprint2D({ x, y }, rect.width, rect.height, studio, layout);
    let nx = hit.xNorm + dragRef.current.offsetXNorm;
    let ny = hit.yNorm + dragRef.current.offsetYNorm;
    if (Math.abs(nx - 0.5) < 0.018) nx = 0.5;
    if (Math.abs(ny - 0.5) < 0.018) ny = 0.5;
    nx = Math.max(-0.2, Math.min(1.2, nx));
    ny = Math.max(-0.2, Math.min(1.2, ny));
    onMoveRug(dragRef.current.rugId, nx, ny);
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const exportBlueprintPng = (lightSheet: boolean) => {
    const offscreen = document.createElement('canvas');
    renderRugBlueprint2D(offscreen, studio, layout, resources, {
      lightSheet,
      showGrid: layout.showBlueprintGrid,
      showDimensions: layout.showBlueprintDimensions,
      selectedRugId: null,
      exportScaleWidth: 1600,
      exportScaleHeight: 1080,
    });
    const url = offscreen.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `floorpulse-blueprint-2d-${Date.now()}.png`;
    a.click();
  };

  const printBlueprintSheet = () => {
    const offscreen = document.createElement('canvas');
    renderRugBlueprint2D(offscreen, studio, layout, resources, {
      lightSheet: true,
      showGrid: layout.showBlueprintGrid,
      showDimensions: layout.showBlueprintDimensions,
      selectedRugId: null,
      exportScaleWidth: 1600,
      exportScaleHeight: 1080,
    });
    const dataUrl = offscreen.toDataURL('image/png');
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '-9999px';
    iframe.style.width = '0';
    iframe.style.height = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument;
    if (doc) {
      doc.open();
      doc.write(`<!DOCTYPE html><html dir="rtl"><head><title>FloorPulse Blueprint 2D</title><style>body{margin:0;padding:16px;text-align:center;font-family:sans-serif}img{max-width:100%;height:auto;border:1px solid #cbd5e1}</style></head><body><img src="${dataUrl}" /></body></html>`);
      doc.close();
      iframe.onload = () => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => document.body.removeChild(iframe), 1200);
      };
    } else {
      document.body.removeChild(iframe);
    }
  };

  return (
    <div className="flex flex-col h-full w-full min-w-0 bg-[#060D1A] rounded-2xl border border-white/10 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-white/10 bg-slate-950/70">
        <span className="text-[11px] font-bold text-cyan-300 truncate">
          مخطط الفرش العلوي (2D Scale) — اسحب أي قطعة لتحريكها بدقة
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleGrid}
            className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 border ${
              layout.showBlueprintGrid
                ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                : 'bg-white/5 border-white/10 text-slate-400'
            }`}
          >
            <Grid className="w-3 h-3" /> شبكة
          </button>
          <button
            type="button"
            onClick={onToggleDimensions}
            className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 border ${
              layout.showBlueprintDimensions
                ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                : 'bg-white/5 border-white/10 text-slate-400'
            }`}
          >
            <Ruler className="w-3 h-3" /> الأبعاد
          </button>
          {!compact && (
            <>
              <button
                type="button"
                onClick={() => exportBlueprintPng(false)}
                className="px-2 py-1 rounded text-[11px] font-bold bg-amber-400/15 border border-amber-400/40 text-amber-200 hover:bg-amber-400/25 flex items-center gap-1"
              >
                <Download className="w-3 h-3" /> PNG
              </button>
              <button
                type="button"
                onClick={printBlueprintSheet}
                className="px-2 py-1 rounded text-[11px] font-bold bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/25 flex items-center gap-1"
              >
                <Printer className="w-3 h-3" /> طباعة هندسية
              </button>
            </>
          )}
        </div>
      </div>
      <div className="relative flex-1 min-h-[240px] min-w-0 overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
        />
      </div>
    </div>
  );
};
