export type RgbTuple = [number, number, number];
export type LabTuple = [number, number, number];

export type GalleryDisplayMode = 'accurate' | 'realistic' | 'commercial';

export interface GalleryLightingSettings {
  displayMode: GalleryDisplayMode;
  exposure: number; // 0.6..1.5 (1.0 default)
  ambientIntensity: number; // 0..1.5
  directIntensity: number; // 0..2.0
  envIntensity: number; // 0..1.0
  temperatureK: number; // 3200..7500 (neutral = 5500)
  contrast: number; // 0.7..1.4
  preserveOriginalColor: boolean;
}

export const DEFAULT_GALLERY_LIGHTING: GalleryLightingSettings = {
  displayMode: 'realistic',
  exposure: 0.96,
  ambientIntensity: 0.42,
  directIntensity: 1.0,
  envIntensity: 0.12,
  temperatureK: 5000,
  contrast: 1.04,
  preserveOriginalColor: false,
};

export const DISPLAY_MODE_PRESETS: Record<
  GalleryDisplayMode,
  {
    label: string;
    subtitle: string;
    settings: Omit<GalleryLightingSettings, 'displayMode'>;
  }
> = {
  accurate: {
    label: 'مطابقة لونية',
    subtitle: 'ألوان محايدة مطابقة للأصل بأقل فرق لوني',
    settings: {
      exposure: 1.0,
      ambientIntensity: 1.0,
      directIntensity: 0.0,
      envIntensity: 0.0,
      temperatureK: 6500,
      contrast: 1.0,
      preserveOriginalColor: true,
    },
  },
  realistic: {
    label: 'معرض واقعي',
    subtitle: 'إضاءة وظلال متوازنة تحافظ على عمق الألوان',
    settings: {
      exposure: 0.96,
      ambientIntensity: 0.42,
      directIntensity: 1.0,
      envIntensity: 0.12,
      temperatureK: 5000,
      contrast: 1.04,
      preserveOriginalColor: false,
    },
  },
  commercial: {
    label: 'تصوير تجاري',
    subtitle: 'إضاءة سبوت احترافية وتباين دافئ للتسويق',
    settings: {
      exposure: 1.02,
      ambientIntensity: 0.34,
      directIntensity: 1.18,
      envIntensity: 0.16,
      temperatureK: 4200,
      contrast: 1.12,
      preserveOriginalColor: false,
    },
  },
};

export function clampLightingSettings(
  input?: Partial<GalleryLightingSettings>,
): GalleryLightingSettings {
  const mode: GalleryDisplayMode =
    input?.displayMode === 'accurate' ||
    input?.displayMode === 'realistic' ||
    input?.displayMode === 'commercial'
      ? input.displayMode
      : 'realistic';
  const base = DISPLAY_MODE_PRESETS[mode].settings;
  const num = (v: number | undefined, fallback: number, min: number, max: number) =>
    v !== undefined && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
  return {
    displayMode: mode,
    exposure: Math.round(num(input?.exposure, base.exposure, 0.5, 1.6) * 100) / 100,
    ambientIntensity: Math.round(num(input?.ambientIntensity, base.ambientIntensity, 0, 1.5) * 100) / 100,
    directIntensity: Math.round(num(input?.directIntensity, base.directIntensity, 0, 2.0) * 100) / 100,
    envIntensity: Math.round(num(input?.envIntensity, base.envIntensity, 0, 1.0) * 100) / 100,
    temperatureK: Math.round(num(input?.temperatureK, base.temperatureK, 3000, 7500)),
    contrast: Math.round(num(input?.contrast, base.contrast, 0.7, 1.5) * 100) / 100,
    preserveOriginalColor:
      typeof input?.preserveOriginalColor === 'boolean'
        ? input.preserveOriginalColor
        : base.preserveOriginalColor,
  };
}

/** Converts Kelvin color temperature (3000..7500K) to subtle RGB multiplier [0..1]. */
export function kelvinToRgbTint(kelvin: number): RgbTuple {
  const k = Math.max(3000, Math.min(7500, kelvin)) / 100;
  let r: number;
  let g: number;
  let b: number;

  if (k <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(k) - 161.1195681661;
    b = k <= 19 ? 0 : 138.5177312231 * Math.log(k - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(k - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(k - 60, -0.0755148492);
    b = 255;
  }

  const clamp01 = (v: number) => Math.max(0, Math.min(1, v / 255));
  // Soften tint so light stays showroom-neutral and never casts harsh orange/blue wash
  const rawR = clamp01(r);
  const rawG = clamp01(g);
  const rawB = clamp01(b);
  const blend = 0.55;
  return [
    Math.round((1 + (rawR - 1) * blend) * 255),
    Math.round((1 + (rawG - 1) * blend) * 255),
    Math.round((1 + (rawB - 1) * blend) * 255),
  ];
}

export function rgbToHexString(rgb: RgbTuple): string {
  const h = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${h(rgb[0])}${h(rgb[1])}${h(rgb[2])}`;
}

export function srgbChannelToLinear(c255: number): number {
  const s = Math.max(0, Math.min(1, c255 / 255));
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function linearChannelToSrgb(lin: number): number {
  const c = Math.max(0, Math.min(1, lin));
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

/** Converts sRGB [0..255] to CIE XYZ (D65 reference white). */
export function rgbToXyz(rgb: RgbTuple): [number, number, number] {
  const r = srgbChannelToLinear(rgb[0]);
  const g = srgbChannelToLinear(rgb[1]);
  const b = srgbChannelToLinear(rgb[2]);
  return [
    (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) * 100,
    (0.2126729 * r + 0.7151522 * g + 0.0721750 * b) * 100,
    (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) * 100,
  ];
}

/** Converts CIE XYZ (D65) to CIE L*a*b*. */
export function xyzToLab(xyz: [number, number, number]): LabTuple {
  const xn = 95.047;
  const yn = 100.0;
  const zn = 108.883;
  const f = (t: number) =>
    t > 0.008856451679035631 ? Math.cbrt(t) : t * 7.787037037037037 + 16 / 116;
  const fx = f(xyz[0] / xn);
  const fy = f(xyz[1] / yn);
  const fz = f(xyz[2] / zn);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function rgbToLab(rgb: RgbTuple): LabTuple {
  return xyzToLab(rgbToXyz(rgb));
}

/**
 * Standard CIEDE2000 (ΔE00) perceptual color difference between two sRGB tuples.
 * Follows Sharma, Wu, Dalal (2005) reference implementation.
 */
export function deltaE2000(rgb1: RgbTuple, rgb2: RgbTuple): number {
  const [L1, a1, b1] = rgbToLab(rgb1);
  const [L2, a2, b2] = rgbToLab(rgb2);

  const deg2rad = Math.PI / 180;
  const rad2deg = 180 / Math.PI;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const Cbar7 = Math.pow(Cbar, 7);
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + Math.pow(25, 7))));

  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);

  const hueDeg = (ap: number, b: number) => {
    if (ap === 0 && b === 0) return 0;
    const h = Math.atan2(b, ap) * rad2deg;
    return h >= 0 ? h : h + 360;
  };
  const h1p = hueDeg(a1p, b1);
  const h2p = hueDeg(a2p, b2);

  const dLp = L2 - L1;
  const dCp = C2p - C1p;

  let dhp = 0;
  if (C1p * C2p !== 0) {
    const diff = h2p - h1p;
    if (Math.abs(diff) <= 180) dhp = diff;
    else if (diff > 180) dhp = diff - 360;
    else dhp = diff + 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * deg2rad);

  const Lbarp = (L1 + L2) / 2;
  const Cbarp = (C1p + C2p) / 2;

  let Hbarp = h1p + h2p;
  if (C1p * C2p === 0) {
    Hbarp = h1p + h2p;
  } else if (Math.abs(h1p - h2p) <= 180) {
    Hbarp = (h1p + h2p) / 2;
  } else if (h1p + h2p < 360) {
    Hbarp = (h1p + h2p + 360) / 2;
  } else {
    Hbarp = (h1p + h2p - 360) / 2;
  }

  const T =
    1 -
    0.17 * Math.cos((Hbarp - 30) * deg2rad) +
    0.24 * Math.cos(2 * Hbarp * deg2rad) +
    0.32 * Math.cos((3 * Hbarp + 6) * deg2rad) -
    0.2 * Math.cos((4 * Hbarp - 63) * deg2rad);

  const dTheta = 30 * Math.exp(-Math.pow((Hbarp - 275) / 25, 2));
  const Cbarp7 = Math.pow(Cbarp, 7);
  const RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + Math.pow(25, 7)));
  const Lm50Sq = Math.pow(Lbarp - 50, 2);
  const SL = 1 + (0.015 * Lm50Sq) / Math.sqrt(20 + Lm50Sq);
  const SC = 1 + 0.045 * Cbarp;
  const SH = 1 + 0.015 * Cbarp * T;
  const RT = -Math.sin(2 * dTheta * deg2rad) * RC;

  const tL = dLp / SL;
  const tC = dCp / SC;
  const tH = dHp / SH;

  const dE = Math.sqrt(Math.max(0, tL * tL + tC * tC + tH * tH + RT * tC * tH));
  return Math.round(dE * 100) / 100;
}

export interface ColorProbeResult {
  u: number;
  v: number;
  originalRgb: RgbTuple;
  processedRgb: RgbTuple;
  renderedRgb: RgbTuple | null;
  hexOriginal: string;
  hexProcessed: string;
  hexRendered: string | null;
  deltaEProcessed: number;
  deltaERendered: number | null;
}

export function buildColorProbeResult(
  u: number,
  v: number,
  originalRgb: RgbTuple,
  processedRgb: RgbTuple,
  renderedRgb: RgbTuple | null = null,
): ColorProbeResult {
  return {
    u: Math.max(0, Math.min(1, u)),
    v: Math.max(0, Math.min(1, v)),
    originalRgb,
    processedRgb,
    renderedRgb,
    hexOriginal: rgbToHexString(originalRgb),
    hexProcessed: rgbToHexString(processedRgb),
    hexRendered: renderedRgb ? rgbToHexString(renderedRgb) : null,
    deltaEProcessed: deltaE2000(originalRgb, processedRgb),
    deltaERendered: renderedRgb ? deltaE2000(originalRgb, renderedRgb) : null,
  };
}
