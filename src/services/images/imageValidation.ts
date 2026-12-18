const ALLOWED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
]);

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024; // 12 MB
const MAX_DIMENSION = 6000;

export interface ValidatedImageResult {
  ok: boolean;
  dataUrl?: string;
  width?: number;
  height?: number;
  error?: string;
}

export async function validateAndReadImageFile(
  file: File,
  options: { requireAlphaCapable?: boolean; maxBytes?: number } = {},
): Promise<ValidatedImageResult> {
  const maxBytes = options.maxBytes ?? MAX_UPLOAD_BYTES;

  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return {
      ok: false,
      error: `صيغة الملف غير مدعومة (${file.type || 'غير معروفة'}). الصيغ المسموحة: PNG, JPEG, WebP, SVG.`,
    };
  }

  if (options.requireAlphaCapable && file.type !== 'image/png' && file.type !== 'image/webp' && file.type !== 'image/svg+xml') {
    return {
      ok: false,
      error: 'هذا العنصر يتطلب صورة بخلفية شفافة (PNG أو WebP أو SVG).',
    };
  }

  if (file.size === 0) {
    return { ok: false, error: 'الملف المرفوع فارغ (0 بايت).' };
  }

  if (file.size > maxBytes) {
    return {
      ok: false,
      error: `حجم الصورة (${(file.size / 1024 / 1024).toFixed(1)} MB) يتجاوز الحد الأقصى (${(maxBytes / 1024 / 1024).toFixed(0)} MB).`,
    };
  }

  const dataUrl = await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });

  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    return { ok: false, error: 'تعذر قراءة محتوى ملف الصورة.' };
  }

  // Decode check: ensures corrupted or misnamed files are rejected cleanly
  const decoded = await new Promise<{ w: number; h: number } | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });

  if (!decoded || decoded.w <= 0 || decoded.h <= 0) {
    return { ok: false, error: 'الملف المرفوع تالف أو لا يحتوي على بيانات صورة قابلة للفك.' };
  }

  if (decoded.w > MAX_DIMENSION || decoded.h > MAX_DIMENSION) {
    return {
      ok: false,
      error: `أبعاد الصورة (${decoded.w}×${decoded.h}) تتجاوز الحد الأقصى (${MAX_DIMENSION}px).`,
    };
  }

  return {
    ok: true,
    dataUrl,
    width: decoded.w,
    height: decoded.h,
  };
}
