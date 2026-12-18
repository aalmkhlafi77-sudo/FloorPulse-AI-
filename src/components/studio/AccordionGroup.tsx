import { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

interface AccordionGroupProps {
  id: string;
  title: string;
  meta?: string;
  open: boolean;
  onToggle: (id: string) => void;
  children: ReactNode;
}

export function AccordionGroup({
  id,
  title,
  meta,
  open,
  onToggle,
  children,
}: AccordionGroupProps) {
  return (
    <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-surface)] overflow-hidden">
      <button
        type="button"
        onClick={() => onToggle(id)}
        aria-expanded={open}
        aria-controls={`acc-panel-${id}`}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-right text-[13px] font-bold text-[var(--fp-text)] hover:bg-slate-500/5 transition-colors"
      >
        <span className="truncate">{title}</span>
        <span className="flex items-center gap-2 shrink-0">
          {meta && (
            <span className="text-[11px] font-medium text-[var(--fp-muted)]">{meta}</span>
          )}
          <ChevronDown
            className={`h-4 w-4 text-[var(--fp-muted)] transition-transform duration-200 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>
      {open && (
        <div
          id={`acc-panel-${id}`}
          className="border-t border-[var(--fp-border)] p-3.5 space-y-3 text-xs"
        >
          {children}
        </div>
      )}
    </div>
  );
}
