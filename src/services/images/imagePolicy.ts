/**
 * Unified, DOM-free image and backup size/source policy shared by:
 * - file upload validation (imageValidation.ts)
 * - backup export & restore validation (backupService.ts)
 * - IndexedDB hydration validation (hydration.ts)
 * - Studio image loading guard (StudioPage.tsx)
 * - Settings UI limits (SettingsPage.tsx)
 */

export const MAX_IMAGE_RAW_BYTES = 8 * 1024 * 1024; // 8 MiB raw file upload ceiling
export const MAX_IMAGE_DATA_URL_HEADER_BYTES = 256;
export const MAX_IMAGE_DIMENSION = 6000;
export const MAX_BACKUP_BYTES = 45 * 1024 * 1024; // 45 MiB UTF-8 JSON ceiling

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
] as const;

export const ALPHA_CAPABLE_MIME_TYPES = [
  'image/png',
  'image/webp',
  'image/svg+xml',
] as const;

/**
 * Computes the maximum possible Base64 data URL length (characters)
 * for a given raw binary file size ceiling, accounting for 4/3 expansion
 * plus the `data:image/...;base64,` header.
 */
export function getMaxDataUrlLength(maxRawBytes: number = MAX_IMAGE_RAW_BYTES): number {
  const safeBytes = Math.max(0, Math.ceil(maxRawBytes));
  return Math.ceil(safeBytes / 3) * 4 + MAX_IMAGE_DATA_URL_HEADER_BYTES;
}

export const MAX_IMAGE_DATA_URL_LENGTH = getMaxDataUrlLength(MAX_IMAGE_RAW_BYTES);

/**
 * Zero-allocation exact UTF-8 byte length calculation for JS strings.
 * Matches `new TextEncoder().encode(text).byteLength` without cloning a 45MB buffer.
 */
export function estimateUtf8Bytes(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 < text.length) {
        const next = text.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          bytes += 4;
          i++;
          continue;
        }
      }
      // Unpaired high surrogate encodes as U+FFFD (3 bytes)
      bytes += 3;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

const LOCAL_ASSET_REGEX = /^\/assets\/[a-zA-Z0-9._\-\/]+\.(png|jpe?g|webp|svg)$/i;
const LOCAL_ALPHA_ASSET_REGEX = /^\/assets\/[a-zA-Z0-9._\-\/]+\.(png|webp|svg)$/i;

const DATA_URL_BASE64_REGEX = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,([A-Za-z0-9+/]+={0,2})$/;
const DATA_URL_ALPHA_BASE64_REGEX = /^data:image\/(png|webp|svg\+xml);base64,([A-Za-z0-9+/]+={0,2})$/;

export interface ImageSourcePolicyOptions {
  allowEmpty?: boolean;
  requireAlphaCapable?: boolean;
  maxDataUrlLength?: number;
}

/**
 * Unified allow-list validator for all studio scenes, masks, furniture props,
 * catalog items, textures, and project preview images.
 *
 * Allows ONLY:
 * - Local bundled `/assets/...` files with safe extensions and no path traversal
 * - Strict Base64 `data:image/...;base64,...` strings within the size ceiling
 *
 * Rejects ALL external URLs (http://, https://, //...), javascript:, blob:, file:,
 * malformed data URLs, non-image MIME types, and oversized payloads.
 */
export function isAllowedImageSource(
  src: unknown,
  options: ImageSourcePolicyOptions = {},
): src is string {
  if (typeof src !== 'string') return false;
  if (src === '') return Boolean(options.allowEmpty);

  const maxLen = options.maxDataUrlLength ?? MAX_IMAGE_DATA_URL_LENGTH;
  if (src.length > maxLen) return false;

  // Reject whitespace or control characters anywhere in the reference
  if (/[\s\x00-\x1f\x7f]/.test(src)) return false;

  if (src.startsWith('/assets/')) {
    if (src.includes('..') || src.includes('\\') || src.includes('//') || src.includes('?') || src.includes('#')) {
      return false;
    }
    return options.requireAlphaCapable ? LOCAL_ALPHA_ASSET_REGEX.test(src) : LOCAL_ASSET_REGEX.test(src);
  }

  if (src.startsWith('data:image/')) {
    const match = (options.requireAlphaCapable ? DATA_URL_ALPHA_BASE64_REGEX : DATA_URL_BASE64_REGEX).exec(src);
    if (!match) return false;
    const payload = match[2];
    if (!payload || payload.length % 4 !== 0) return false;
    return true;
  }

  return false;
}
