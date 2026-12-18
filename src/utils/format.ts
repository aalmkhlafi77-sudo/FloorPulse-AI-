const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٫': '.', '٬': '',
};

/** Converts Arabic-Indic / Persian numerals into ASCII English digits (0-9). */
export function toEnDigits(raw: string): string {
  return raw.replace(/[٠-٩۰-۹٫٬]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

export function formatNum(val: number, decimals = 2): string {
  if (!Number.isFinite(val)) return decimals > 0 ? `0.${'0'.repeat(decimals)}` : '0';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatIntEn(val: number): string {
  if (!Number.isFinite(val)) return '0';
  return Math.round(val).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

export function formatCurrency(val: number): string {
  return `${formatNum(val, 2)} SAR`;
}

export function formatArea(val: number): string {
  return `${formatNum(val, 2)} m²`;
}

export function formatDateEn(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return toEnDigits(iso);
  return d.toISOString().slice(0, 10);
}

export function generateQuoteNumber(seq = 1): string {
  const year = new Date().getUTCFullYear();
  return `QT-${year}-${String(Math.max(1, seq)).padStart(3, '0')}`;
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function triggerDownload(href: string, filename: string): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function downloadJson(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildWhatsAppHref(message: string, phone?: string): string {
  const cleanPhone = (phone ?? '').replace(/[^\d]/g, '');
  const base = cleanPhone ? `https://wa.me/${cleanPhone}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(message)}`;
}
