import { ChangeEvent, FocusEvent, InputHTMLAttributes, useEffect, useRef, useState } from 'react';
import { Calendar, Clock } from 'lucide-react';
import { toEnDigits } from '../../utils/format';

/** Sanitizes user text into an ASCII numeric string (supporting optional negative and decimal). */
export function sanitizeAsciiNumber(
  raw: string,
  opts?: { integer?: boolean; allowNegative?: boolean },
): string {
  let clean = toEnDigits(raw).replace(/\s+/g, '');
  if (opts?.allowNegative) {
    const isNeg = clean.startsWith('-');
    clean = clean.replace(/-/g, '');
    if (isNeg) clean = `-${clean}`;
  } else {
    clean = clean.replace(/-/g, '');
  }
  if (opts?.integer) {
    clean = clean.replace(/[^0-9-]/g, '');
  } else {
    clean = clean.replace(/[^0-9.-]/g, '');
    const firstDot = clean.indexOf('.');
    if (firstDot !== -1) {
      clean = clean.slice(0, firstDot + 1) + clean.slice(firstDot + 1).replace(/\./g, '');
    }
  }
  return clean;
}

export interface EnglishNumberInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  value: string | number;
  onValueChange: (normalized: string) => void;
  integer?: boolean;
  allowNegative?: boolean;
}

/**
 * Always renders ASCII English digits (0-9) on every browser and OS locale
 * (including Arabic-locale Chrome/Safari where native <input type="number"> forces ٠-٩).
 */
export function EnglishNumberInput({
  value,
  onValueChange,
  integer = false,
  allowNegative = false,
  className = '',
  onFocus,
  onBlur,
  ...rest
}: EnglishNumberInputProps) {
  const formatProp = (v: string | number) => (v === '' || v === null || v === undefined ? '' : toEnDigits(String(v)));
  const [draft, setDraft] = useState<string>(() => formatProp(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatProp(value));
    }
  }, [value, focused]);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const sanitized = sanitizeAsciiNumber(e.target.value, { integer, allowNegative });
    setDraft(sanitized);
    onValueChange(sanitized);
  };

  const handleFocus = (e: FocusEvent<HTMLInputElement>) => {
    setFocused(true);
    setDraft(formatProp(value));
    onFocus?.(e);
  };

  const handleBlur = (e: FocusEvent<HTMLInputElement>) => {
    setFocused(false);
    setDraft(formatProp(value));
    onBlur?.(e);
  };

  return (
    <input
      {...rest}
      type="text"
      lang="en-US"
      dir="ltr"
      inputMode={integer ? 'numeric' : 'decimal'}
      autoComplete="off"
      spellCheck={false}
      value={draft}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      className={className}
    />
  );
}

interface PickerInputProps {
  value: string;
  onValueChange: (val: string) => void;
  className?: string;
  ariaLabel?: string;
  dataTestId?: string;
}

/**
 * Displays YYYY-MM-DD strictly in English ASCII digits while providing a native
 * calendar popover button via a visually hidden companion date input.
 */
export function EnglishDateInput({
  value,
  onValueChange,
  className = '',
  ariaLabel = 'تاريخ التركيب',
  dataTestId,
}: PickerInputProps) {
  const hiddenPickerRef = useRef<HTMLInputElement | null>(null);

  const openPicker = () => {
    const el = hiddenPickerRef.current;
    if (!el) return;
    try {
      if (typeof el.showPicker === 'function') {
        el.showPicker();
      } else {
        el.click();
      }
    } catch {
      el.focus();
      el.click();
    }
  };

  const handleTextChange = (e: ChangeEvent<HTMLInputElement>) => {
    const clean = toEnDigits(e.target.value).replace(/[^0-9-]/g, '').slice(0, 10);
    onValueChange(clean);
  };

  return (
    <div className="relative flex items-center" dir="ltr">
      <input
        type="text"
        lang="en-US"
        dir="ltr"
        inputMode="numeric"
        autoComplete="off"
        placeholder="YYYY-MM-DD"
        aria-label={ariaLabel}
        data-testid={dataTestId}
        value={toEnDigits(value)}
        onChange={handleTextChange}
        className={`${className} pr-8`}
      />
      <button
        type="button"
        onClick={openPicker}
        title="اختيار من التقويم"
        aria-label="اختيار التاريخ من التقويم"
        className="absolute right-1.5 grid h-6 w-6 place-items-center rounded text-[var(--fp-muted)] hover:bg-slate-500/15 hover:text-[var(--fp-gold)]"
      >
        <Calendar className="h-3.5 w-3.5" />
      </button>
      <input
        ref={hiddenPickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        data-hidden-picker="true"
        value={/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ''}
        onChange={(e) => onValueChange(toEnDigits(e.target.value))}
        className="sr-only pointer-events-none"
      />
    </div>
  );
}

/**
 * Displays HH:MM (24h) strictly in English ASCII digits while providing a native
 * clock picker button via a visually hidden companion time input.
 */
export function EnglishTimeInput({
  value,
  onValueChange,
  className = '',
  ariaLabel = 'الوقت',
  dataTestId,
}: PickerInputProps) {
  const hiddenPickerRef = useRef<HTMLInputElement | null>(null);

  const openPicker = () => {
    const el = hiddenPickerRef.current;
    if (!el) return;
    try {
      if (typeof el.showPicker === 'function') {
        el.showPicker();
      } else {
        el.click();
      }
    } catch {
      el.focus();
      el.click();
    }
  };

  const handleTextChange = (e: ChangeEvent<HTMLInputElement>) => {
    const clean = toEnDigits(e.target.value).replace(/[^0-9:]/g, '').slice(0, 5);
    onValueChange(clean);
  };

  return (
    <div className="relative flex items-center" dir="ltr">
      <input
        type="text"
        lang="en-US"
        dir="ltr"
        inputMode="numeric"
        autoComplete="off"
        placeholder="HH:MM"
        aria-label={ariaLabel}
        data-testid={dataTestId}
        value={toEnDigits(value)}
        onChange={handleTextChange}
        className={`${className} pr-8`}
      />
      <button
        type="button"
        onClick={openPicker}
        title="اختيار الوقت"
        aria-label="اختيار الوقت من القائمة"
        className="absolute right-1.5 grid h-6 w-6 place-items-center rounded text-[var(--fp-muted)] hover:bg-slate-500/15 hover:text-[var(--fp-gold)]"
      >
        <Clock className="h-3.5 w-3.5" />
      </button>
      <input
        ref={hiddenPickerRef}
        type="time"
        tabIndex={-1}
        aria-hidden="true"
        data-hidden-picker="true"
        value={/^\d{2}:\d{2}$/.test(value) ? value : ''}
        onChange={(e) => onValueChange(toEnDigits(e.target.value))}
        className="sr-only pointer-events-none"
      />
    </div>
  );
}
