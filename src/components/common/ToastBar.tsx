import { CheckCircle2, AlertTriangle, Info, X, AlertCircle } from 'lucide-react';
import { ToastMessage } from '../../hooks/useFloorPulseStore';

interface ToastBarProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastBar({ toasts, onDismiss }: ToastBarProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 left-4 z-[300] flex max-w-sm flex-col gap-2 no-print"
      aria-live="polite"
      role="status"
    >
      {toasts.map((t) => {
        const tone =
          t.kind === 'error'
            ? 'border-red-500/40 bg-red-950/95 text-red-100'
            : t.kind === 'warning'
              ? 'border-amber-500/40 bg-amber-950/95 text-amber-100'
              : t.kind === 'success'
                ? 'border-emerald-500/40 bg-emerald-950/95 text-emerald-100'
                : 'border-sky-500/40 bg-slate-900/95 text-sky-100';

        const Icon =
          t.kind === 'error'
            ? AlertCircle
            : t.kind === 'warning'
              ? AlertTriangle
              : t.kind === 'success'
                ? CheckCircle2
                : Info;

        return (
          <div
            key={t.id}
            className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm shadow-xl backdrop-blur-md ${tone}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="flex-1 leading-snug">{t.text}</p>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="shrink-0 rounded p-0.5 opacity-75 hover:opacity-100"
              aria-label="إغلاق الإشعار"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
