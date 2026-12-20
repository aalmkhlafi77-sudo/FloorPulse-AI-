import { CarpetPaletteConfig, CarpetPaletteSwatch } from '../../types';

export interface RgbTuple {
  r: number;
  g: number;
  b: number;
}

export interface OklabTuple {
  L: number;
  a: number;
  b: number;
}

export interface ExtractPaletteOptions {
  /** Maximum dye colors to extract (clamped 2..8, default 6). */
  maxColors?: number;
  /** Chrominance-weighted OKLab distance threshold below which clusters merge (0.02..0.28, default 0.095). */
  mergeThreshold?: number;
  /** Extra weight applied to shadow-invariant chromaticity (a/L, b/L) vs lightness (L) (1.2..4.5, default 2.4). */
  chromaWeight?: number;
  /** Ignore transparent pixels and extreme near-white/black glare margins during extraction. */
  ignoreExtremes?: boolean;
  /** Maximum stratified sample pixels used for clustering. */
  maxSamples?: number;
}

export interface RecolorOptions {
  /** Overall blend amount (0 = original, 1 = full recolor). */
  intensity?: number;
  /** How strongly original tuft/pile/shadow variation is preserved (0..1, default 0.88). */
  shadowPreserve?: number;
  /** Softness of cluster membership edges in weighted OKLab space (default 0.055). */
  edgeSoftness?: number;
}

export interface CarpetColorwayPreset {
  id: string;
  label: string;
  description: string;
  swatchesHex: string[];
}

export const CARPET_COLORWAY_PRESETS: CarpetColorwayPreset[] = [
  {
    id: 'warm_sand',
    label: 'رملي دافئ',
    description: 'تدرجات بيج وعسل وخشبي هادئ',
    swatchesHex: ['#EFE6D5', '#D2BA97', '#9F805B', '#6E5338', '#C6AD8C', '#4A3828', '#B89B72', '#7E654A'],
  },
  {
    id: 'royal_navy',
    label: 'كحلي ملكي',
    description: 'أزرق فندقي عميق مع ذهبي مطفأ وعاجي',
    swatchesHex: ['#1A2942', '#D8C7A4', '#2F4D73', '#B08D4F', '#6B829D', '#EFEAE0', '#4A617D', '#101A2B'],
  },
  {
    id: 'emerald_majlis',
    label: 'زمردي مجلسي',
    description: 'أخضر زمردي فاخر مع بيج وذهبي',
    swatchesHex: ['#164438', '#E5DAC2', '#2E6A57', '#B6955A', '#5E8A7A', '#0D2B24', '#CBB994', '#3D5249'],
  },
  {
    id: 'modern_grey',
    label: 'رمادي عصري',
    description: 'أحادي متدرج من اللؤلؤي للفحمي',
    swatchesHex: ['#E5E7EB', '#9CA3AF', '#4B5563', '#1F2937', '#CBD5E1', '#64748B', '#334155', '#F3F4F6'],
  },
  {
    id: 'terracotta_gold',
    label: 'طيني وذهبي',
    description: 'دافئ بلمسات تيراكوتا وكريمي ونحاسي',
    swatchesHex: ['#9E4B32', '#EDE2D0', '#C67B56', '#B38E52', '#5C3022', '#D4C0A3', '#7A4230', '#3E251D'],
  },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function normalizeHex(input: string, fallback = '#888888'): string {
  const cleaned = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return `#${cleaned[0]}${cleaned[0]}${cleaned[1]}${cleaned[1]}${cleaned[2]}${cleaned[2]}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned}`.toUpperCase();
  }
  return fallback.toUpperCase();
}

export function hexToRgb(hex: string): RgbTuple {
  const n = normalizeHex(hex, '#808080').slice(1);
  return {
    r: parseInt(n.slice(0, 2), 16),
    g: parseInt(n.slice(2, 4), 16),
    b: parseInt(n.slice(4, 6), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toH = (c: number) => clampByte(c).toString(16).padStart(2, '0');
  return `#${toH(r)}${toH(g)}${toH(b)}`.toUpperCase();
}

function srgbChannelToLinear(c: number): number {
  const s = clamp(c / 255, 0, 1);
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function linearChannelToSrgb(c: number): number {
  const v = clamp(c, 0, 1);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

/** Converts sRGB (0..255) into perceptual OKLab coordinates. */
export function srgbToOklab(r: number, g: number, b: number): OklabTuple {
  const lr = srgbChannelToLinear(r);
  const lg = srgbChannelToLinear(g);
  const lb = srgbChannelToLinear(b);

  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;

  const l_ = Math.cbrt(Math.max(0, l));
  const m_ = Math.cbrt(Math.max(0, m));
  const s_ = Math.cbrt(Math.max(0, s));

  return {
    L: 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  };
}

/** Converts OKLab back to clamped sRGB (0..255). */
export function oklabToSrgb(L: number, a: number, b: number): RgbTuple {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return {
    r: clampByte(linearChannelToSrgb(lr) * 255),
    g: clampByte(linearChannelToSrgb(lg) * 255),
    b: clampByte(linearChannelToSrgb(lb) * 255),
  };
}

export function hexToOklab(hex: string): OklabTuple {
  const { r, g, b } = hexToRgb(hex);
  return srgbToOklab(r, g, b);
}

export function oklabToHex(lab: OklabTuple): string {
  const { r, g, b } = oklabToSrgb(lab.L, lab.a, lab.b);
  return rgbToHex(r, g, b);
}

/**
 * Shadow-invariant perceptual distance in OKLab.
 * Normalizing (a, b) by effective lightness keeps a folded/shaded yarn fiber
 * tightly bound to its sunlit dye color, while cleanly separating distinct hues
 * (such as dark emerald vs olive vs bright gold) and separating white vs black.
 */
export function weightedDyeDistanceSq(
  p: OklabTuple,
  q: OklabTuple,
  chromaWeight = 2.4,
): number {
  const dL = p.L - q.L;
  const pL = Math.max(0.22, p.L);
  const qL = Math.max(0.22, q.L);
  const dca = p.a / pL - q.a / qL;
  const dcb = p.b / pL - q.b / qL;
  const cw = clamp(chromaWeight, 1.0, 5.0);
  // Small lightness weight collapses folds of the same hue while still separating
  // neutral bright white vs deep black.
  const lightWeight = 0.08;
  return dL * dL * lightWeight + (dca * dca + dcb * dcb) * cw * cw;
}

export function weightedDyeDistance(
  p: OklabTuple,
  q: OklabTuple,
  chromaWeight = 2.4,
): number {
  return Math.sqrt(weightedDyeDistanceSq(p, q, chromaWeight));
}

function deterministicHash(i: number): number {
  let x = (i * 374761393 + 668265263) | 0;
  x = ((x ^ (x >> 13)) * 1274126177) | 0;
  return ((x ^ (x >> 16)) >>> 0) / 4294967296;
}

function robustClusterCenter(members: OklabTuple[]): OklabTuple {
  if (members.length === 0) return { L: 0.5, a: 0, b: 0 };
  if (members.length <= 4) {
    let sL = 0;
    let sa = 0;
    let sb = 0;
    for (const m of members) {
      sL += m.L;
      sa += m.a;
      sb += m.b;
    }
    return { L: sL / members.length, a: sa / members.length, b: sb / members.length };
  }
  // Trimmed mean over middle 70% of lightness discards deep shadow creases and specular glare
  // while retaining crisp bright/dark accent dyes.
  const sorted = [...members].sort((x, y) => x.L - y.L);
  const start = Math.floor(sorted.length * 0.15);
  const end = Math.max(start + 1, Math.ceil(sorted.length * 0.85));
  let sL = 0;
  let sa = 0;
  let sb = 0;
  const count = end - start;
  for (let i = start; i < end; i++) {
    sL += sorted[i].L;
    sa += sorted[i].a;
    sb += sorted[i].b;
  }
  return { L: sL / count, a: sa / count, b: sb / count };
}

function normalizeShares(swatches: CarpetPaletteSwatch[]): CarpetPaletteSwatch[] {
  const sum = swatches.reduce((acc, s) => acc + Math.max(0, s.sharePct), 0);
  if (sum <= 0 || swatches.length === 0) return swatches;
  const scaled = swatches.map((s) => ({
    ...s,
    sharePct: Math.round((Math.max(0, s.sharePct) / sum) * 1000) / 10,
  }));
  const roundedSum = scaled.reduce((acc, s) => acc + s.sharePct, 0);
  const diff = Math.round((100 - roundedSum) * 10) / 10;
  if (Math.abs(diff) > 0 && scaled.length > 0) {
    scaled[0] = {
      ...scaled[0],
      sharePct: Math.max(0, Math.round((scaled[0].sharePct + diff) * 10) / 10),
    };
  }
  return scaled;
}

/**
 * Extracts up to 8 dominant carpet dye colors from raw RGBA pixels using
 * chrominance-weighted OKLab K-Means++ with trimmed-mean centers and post-merge.
 * Resistant to lighting shadows, pile shading, and fabric folds.
 */
export function extractCarpetPalette(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: ExtractPaletteOptions = {},
): CarpetPaletteSwatch[] {
  const maxColors = clamp(Math.round(options.maxColors ?? 6), 2, 8);
  const mergeThreshold = clamp(options.mergeThreshold ?? 0.095, 0.01, 0.35);
  const chromaWeight = clamp(options.chromaWeight ?? 2.4, 1.0, 4.5);
  const ignoreExtremes = options.ignoreExtremes !== false;
  const maxSamples = Math.max(256, Math.min(8000, options.maxSamples ?? 4800));

  const totalPixels = Math.max(1, width * height);
  const step = Math.max(1, Math.floor(totalPixels / maxSamples));

  const samples: OklabTuple[] = [];
  const fallbackSamples: OklabTuple[] = [];

  for (let p = 0; p < totalPixels; p += step) {
    const idx = p * 4;
    const a = rgba[idx + 3];
    if (a < 200) continue;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const lab = srgbToOklab(r, g, b);
    fallbackSamples.push(lab);
    if (ignoreExtremes) {
      const chroma = Math.hypot(lab.a, lab.b);
      // Skip near-pure void black shadows and burnt specular glare only when chromaticity is absent
      if ((lab.L < 0.06 && chroma < 0.025) || (lab.L > 0.985 && chroma < 0.012)) {
        continue;
      }
    }
    samples.push(lab);
  }

  const activeSamples = samples.length >= Math.max(16, maxColors * 4) ? samples : fallbackSamples;
  if (activeSamples.length === 0) {
    return [
      {
        id: 'sw-1',
        originalHex: '#808080',
        targetHex: '#808080',
        sharePct: 100,
        locked: false,
      },
    ];
  }

  // Deterministic K-Means++ initialization
  const k = Math.min(maxColors, activeSamples.length);
  const firstIdx = Math.floor(activeSamples.length * 0.5);
  const centroids: OklabTuple[] = [{ ...activeSamples[firstIdx] }];

  while (centroids.length < k) {
    const dists = activeSamples.map((pt) => {
      let best = Infinity;
      for (const c of centroids) {
        const d = weightedDyeDistanceSq(pt, c, chromaWeight);
        if (d < best) best = d;
      }
      return best;
    });
    const sumD = dists.reduce((acc, v) => acc + v, 0);
    if (sumD <= 1e-9) break;
    // Weighted pick via deterministic threshold
    const target = deterministicHash(centroids.length * 97 + activeSamples.length) * sumD;
    let run = 0;
    let pickIdx = 0;
    for (let i = 0; i < dists.length; i++) {
      run += dists[i];
      if (run >= target) {
        pickIdx = i;
        break;
      }
    }
    centroids.push({ ...activeSamples[pickIdx] });
  }

  const assign = new Int16Array(activeSamples.length);
  const iterations = 12;
  for (let iter = 0; iter < iterations; iter++) {
    let changed = 0;
    for (let i = 0; i < activeSamples.length; i++) {
      const pt = activeSamples[i];
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const d = weightedDyeDistanceSq(pt, centroids[c], chromaWeight);
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      if (assign[i] !== bestC) {
        assign[i] = bestC;
        changed++;
      }
    }
    const groups: OklabTuple[][] = centroids.map(() => []);
    for (let i = 0; i < activeSamples.length; i++) {
      groups[assign[i]].push(activeSamples[i]);
    }
    for (let c = 0; c < centroids.length; c++) {
      if (groups[c].length > 0) {
        centroids[c] = robustClusterCenter(groups[c]);
      }
    }
    if (changed === 0 && iter >= 2) break;
  }

  // Build clusters with pixel counts and drop empty ones
  interface ClusterEntry {
    center: OklabTuple;
    count: number;
    mergedHexes: string[];
  }
  const counts = new Array(centroids.length).fill(0);
  for (let i = 0; i < activeSamples.length; i++) {
    counts[assign[i]]++;
  }

  let clusters: ClusterEntry[] = centroids
    .map((center, idx) => ({
      center,
      count: counts[idx],
      mergedHexes: [] as string[],
    }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count);

  // Merge clusters closer than mergeThreshold so shadow tails fuse cleanly
  let mergedAny = true;
  while (mergedAny && clusters.length > 1) {
    mergedAny = false;
    let bestI = -1;
    let bestJ = -1;
    let bestDist = Infinity;

    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const d = weightedDyeDistance(clusters[i].center, clusters[j].center, chromaWeight);
        if (d < bestDist) {
          bestDist = d;
          bestI = i;
          bestJ = j;
        }
      }
    }

    if (bestI >= 0 && bestJ >= 0 && bestDist <= mergeThreshold) {
      const keep = clusters[bestI];
      const drop = clusters[bestJ];
      const tot = keep.count + drop.count;
      const keepW = keep.count / tot;
      const dropW = drop.count / tot;
      const dropHex = oklabToHex(drop.center);
      keep.center = {
        L: keep.center.L * keepW + drop.center.L * dropW,
        a: keep.center.a * keepW + drop.center.a * dropW,
        b: keep.center.b * keepW + drop.center.b * dropW,
      };
      keep.count = tot;
      keep.mergedHexes = [...keep.mergedHexes, dropHex, ...drop.mergedHexes].slice(0, 6);
      clusters.splice(bestJ, 1);
      mergedAny = true;
    }
  }

  // Also absorb tiny noise specks (<1.2%) if we already have >= 3 swatches
  if (clusters.length >= 3) {
    const minCount = Math.max(2, Math.floor(activeSamples.length * 0.012));
    for (let i = clusters.length - 1; i >= 0; i--) {
      if (clusters.length <= 2) break;
      if (clusters[i].count < minCount) {
        const speck = clusters[i];
        let targetIdx = 0;
        let bestDist = Infinity;
        for (let j = 0; j < clusters.length; j++) {
          if (j === i) continue;
          const d = weightedDyeDistance(speck.center, clusters[j].center, chromaWeight);
          if (d < bestDist) {
            bestDist = d;
            targetIdx = j;
          }
        }
        clusters[targetIdx].count += speck.count;
        clusters[targetIdx].mergedHexes = [
          ...clusters[targetIdx].mergedHexes,
          oklabToHex(speck.center),
          ...speck.mergedHexes,
        ].slice(0, 6);
        clusters.splice(i, 1);
      }
    }
  }

  clusters = clusters.sort((a, b) => b.count - a.count).slice(0, maxColors);
  const totalCount = clusters.reduce((acc, c) => acc + c.count, 0) || 1;

  const rawSwatches: CarpetPaletteSwatch[] = clusters.map((c, idx) => {
    const hex = oklabToHex(c.center);
    return {
      id: `sw-${idx + 1}`,
      originalHex: hex,
      targetHex: hex,
      sharePct: (c.count / totalCount) * 100,
      locked: false,
      ...(c.mergedHexes.length > 0 ? { mergedOriginalHexes: c.mergedHexes } : {}),
    };
  });

  return normalizeShares(rawSwatches);
}

/**
 * Merges `sourceId` swatch cleanly into `targetId` swatch, summing area percentages
 * and preserving `sourceId`'s original hex so recoloring keeps covering those yarns.
 */
export function mergePaletteSwatches(
  swatches: CarpetPaletteSwatch[],
  sourceId: string,
  targetId: string,
): CarpetPaletteSwatch[] {
  if (sourceId === targetId || swatches.length <= 2) return swatches;
  const src = swatches.find((s) => s.id === sourceId);
  const dst = swatches.find((s) => s.id === targetId);
  if (!src || !dst) return swatches;

  const mergedOriginals = Array.from(
    new Set([
      ...(dst.mergedOriginalHexes ?? []),
      src.originalHex,
      ...(src.mergedOriginalHexes ?? []),
    ]),
  ).slice(0, 8);

  const next = swatches
    .filter((s) => s.id !== sourceId)
    .map((s) =>
      s.id === targetId
        ? {
            ...s,
            sharePct: s.sharePct + src.sharePct,
            mergedOriginalHexes: mergedOriginals,
          }
        : s,
    );
  return normalizeShares(next);
}

export function replacePaletteSwatchColor(
  swatches: CarpetPaletteSwatch[],
  swatchId: string,
  newHex: string,
): CarpetPaletteSwatch[] {
  const safeHex = normalizeHex(newHex);
  return swatches.map((s) => (s.id === swatchId ? { ...s, targetHex: safeHex } : s));
}

export function togglePaletteSwatchLock(
  swatches: CarpetPaletteSwatch[],
  swatchId: string,
): CarpetPaletteSwatch[] {
  return swatches.map((s) => (s.id === swatchId ? { ...s, locked: !s.locked } : s));
}

export function resetPaletteSwatch(
  swatches: CarpetPaletteSwatch[],
  swatchId: string,
): CarpetPaletteSwatch[] {
  return swatches.map((s) =>
    s.id === swatchId ? { ...s, targetHex: s.originalHex } : s,
  );
}

export function resetAllPaletteSwatches(
  swatches: CarpetPaletteSwatch[],
): CarpetPaletteSwatch[] {
  return swatches.map((s) => ({ ...s, targetHex: s.originalHex }));
}

export function applyPalettePreset(
  swatches: CarpetPaletteSwatch[],
  presetId: string,
): CarpetPaletteSwatch[] {
  const preset = CARPET_COLORWAY_PRESETS.find((p) => p.id === presetId);
  if (!preset) return swatches;
  return swatches.map((s, idx) =>
    s.locked
      ? s
      : {
          ...s,
          targetHex: normalizeHex(preset.swatchesHex[idx % preset.swatchesHex.length], s.targetHex),
        },
  );
}

export function hasAnyPaletteChange(config?: CarpetPaletteConfig | null): boolean {
  if (!config || !config.enabled || config.swatches.length === 0) return false;
  return config.swatches.some(
    (s) => !s.locked && normalizeHex(s.originalHex) !== normalizeHex(s.targetHex),
  );
}

export function formatPaletteRecipeText(
  name: string,
  swatches: CarpetPaletteSwatch[],
): string {
  const lines = [`وصفة ألوان السجاد — ${name || 'تصميم مخصص'}`];
  swatches.forEach((s, idx) => {
    const rgb = hexToRgb(s.targetHex);
    const changed = normalizeHex(s.originalHex) !== normalizeHex(s.targetHex);
    const origNote = changed ? ` (الأصل: ${s.originalHex})` : '';
    lines.push(
      `${idx + 1}. ${s.targetHex} · RGB(${rgb.r}, ${rgb.g}, ${rgb.b}) · ${s.sharePct.toFixed(1)}%${origNote}`,
    );
  });
  lines.push('ملاحظة: أكواد الألوان للمعاينة الرقمية وتعتمد المطابقة المصنعية على عينات الخيوط (Pom Box).');
  return lines.join('\n');
}

export function createDefaultPaletteConfig(
  sourceTextureUrl: string,
  swatches: CarpetPaletteSwatch[] = [],
  overrides: Partial<CarpetPaletteConfig> = {},
): CarpetPaletteConfig {
  return {
    enabled: true,
    sourceTextureUrl,
    maxColors: overrides.maxColors ?? 6,
    mergeThreshold: overrides.mergeThreshold ?? 0.095,
    chromaWeight: overrides.chromaWeight ?? 2.4,
    shadowPreserve: overrides.shadowPreserve ?? 0.88,
    intensity: overrides.intensity ?? 1,
    swatches,
  };
}

/**
 * Recolors raw RGBA pixels non-destructively using soft Gaussian membership across
 * each palette cluster's original OKLab centers (including merged shadow hexes),
 * preserving local tuft luminance, pile shading, creases, and shadows.
 */
export function recolorPixelsWithPalette(
  srcRgba: Uint8ClampedArray,
  swatches: CarpetPaletteSwatch[],
  options: RecolorOptions = {},
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(srcRgba.length);
  if (swatches.length === 0) {
    out.set(srcRgba);
    return out;
  }

  const intensity = clamp(options.intensity ?? 1, 0, 1);
  const shadowPreserve = clamp(options.shadowPreserve ?? 0.88, 0, 1);
  const sigma = clamp(options.edgeSoftness ?? 0.065, 0.02, 0.2);
  const invTwoSigmaSq = 1 / (2 * sigma * sigma);
  const chromaWeight = 2.4;

  // Check if any swatch actually changed
  const anyChanged = swatches.some(
    (s) => !s.locked && normalizeHex(s.originalHex) !== normalizeHex(s.targetHex),
  );
  if (!anyChanged || intensity <= 0.001) {
    out.set(srcRgba);
    return out;
  }

  interface Anchor {
    orig: OklabTuple;
    target: OklabTuple;
    dL: number;
    da: number;
    db: number;
    active: boolean;
  }

  const anchors: Anchor[] = [];
  for (const s of swatches) {
    const origMain = hexToOklab(s.originalHex);
    const tgtMain = s.locked ? origMain : hexToOklab(s.targetHex);
    const active = !s.locked && normalizeHex(s.originalHex) !== normalizeHex(s.targetHex);
    anchors.push({
      orig: origMain,
      target: tgtMain,
      dL: tgtMain.L - origMain.L,
      da: tgtMain.a - origMain.a,
      db: tgtMain.b - origMain.b,
      active,
    });
    if (s.mergedOriginalHexes?.length) {
      for (const mh of s.mergedOriginalHexes) {
        const mLab = hexToOklab(mh);
        anchors.push({
          orig: mLab,
          target: tgtMain,
          dL: tgtMain.L - origMain.L,
          da: tgtMain.a - origMain.a,
          db: tgtMain.b - origMain.b,
          active,
        });
      }
    }
  }

  const nAnchors = anchors.length;
  const weights = new Float32Array(nAnchors);

  for (let i = 0; i < srcRgba.length; i += 4) {
    const alpha = srcRgba[i + 3];
    if (alpha === 0) {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 0;
      out[i + 3] = 0;
      continue;
    }

    const r = srcRgba[i];
    const g = srcRgba[i + 1];
    const b = srcRgba[i + 2];
    const px = srgbToOklab(r, g, b);

    // Find closest distance first for numerical stability in softmax/Gaussian weights
    let minDistSq = Infinity;
    for (let k = 0; k < nAnchors; k++) {
      const dSq = weightedDyeDistanceSq(px, anchors[k].orig, chromaWeight);
      if (dSq < minDistSq) minDistSq = dSq;
    }

    let wSum = 0;
    let shiftL = 0;
    let shiftA = 0;
    let shiftB = 0;
    let activeWeight = 0;

    for (let k = 0; k < nAnchors; k++) {
      const dSq = weightedDyeDistanceSq(px, anchors[k].orig, chromaWeight);
      // Soft Gaussian membership relative to nearest anchor avoids harsh jagged edges
      const w = Math.exp(-(dSq - minDistSq) * invTwoSigmaSq);
      weights[k] = w;
      wSum += w;
    }

    if (wSum <= 1e-6) {
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = alpha;
      continue;
    }

    for (let k = 0; k < nAnchors; k++) {
      const nw = weights[k] / wSum;
      const anc = anchors[k];
      if (anc.active) {
        activeWeight += nw;
        shiftL += nw * anc.dL;
        shiftA += nw * anc.da;
        shiftB += nw * anc.db;
      }
    }

    if (activeWeight <= 0.002) {
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = alpha;
      continue;
    }

    let weightedOrigL = 0;
    for (let k = 0; k < nAnchors; k++) {
      weightedOrigL += (weights[k] / wSum) * anchors[k].orig.L;
    }

    // Preserve local weave/tuft/shadow variation relative to cluster base lightness
    const origLocalL = px.L;
    const localDeltaL = origLocalL - weightedOrigL;
    const shiftedBaseL = weightedOrigL + shiftL * intensity;
    const preservedRelief = localDeltaL * (0.35 + 0.65 * shadowPreserve);
    const rawTargetL = shiftedBaseL + preservedRelief;
    // Softly guard extreme dark<->light conversions so fibers stay visible instead of clipping flat
    const softGuard =
      rawTargetL < 0.04
        ? 0.04 - (0.04 - rawTargetL) * 0.25
        : rawTargetL > 0.96
          ? 0.96 + (rawTargetL - 0.96) * 0.25
          : rawTargetL;
    const targetL = clamp(
      origLocalL * (1 - intensity) + softGuard * intensity,
      0.02,
      0.99,
    );
    const targetA = px.a + shiftA * intensity;
    const targetB = px.b + shiftB * intensity;

    const rgb = oklabToSrgb(targetL, targetA, targetB);
    out[i] = rgb.r;
    out[i + 1] = rgb.g;
    out[i + 2] = rgb.b;
    out[i + 3] = alpha;
  }

  return out;
}

/**
 * Extracts palette swatches from a loaded HTMLImageElement (downsampled to <=256px for speed).
 */
export function extractPaletteFromImage(
  img: HTMLImageElement,
  options: ExtractPaletteOptions = {},
): CarpetPaletteSwatch[] {
  const nw = img.naturalWidth || img.width || 128;
  const nh = img.naturalHeight || img.height || 128;
  const maxDim = 256;
  const scale = Math.min(1, maxDim / Math.max(nw, nh));
  const w = Math.max(16, Math.round(nw * scale));
  const h = Math.max(16, Math.round(nh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  return extractCarpetPalette(data.data, w, h, options);
}

/**
 * Renders a recolored carpet image into a fresh HTMLCanvasElement.
 * Pass `maxDim` (e.g. 512 or 768) for instant live previews; omit for full resolution export/save.
 */
export function recolorImageToCanvas(
  img: HTMLImageElement,
  config: CarpetPaletteConfig,
  maxDim?: number,
): HTMLCanvasElement {
  const nw = img.naturalWidth || img.width || 256;
  const nh = img.naturalHeight || img.height || 256;
  const scale = maxDim ? Math.min(1, maxDim / Math.max(nw, nh)) : 1;
  const w = Math.max(8, Math.round(nw * scale));
  const h = Math.max(8, Math.round(nh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;
  ctx.drawImage(img, 0, 0, w, h);

  if (!hasAnyPaletteChange(config)) return canvas;

  const imgData = ctx.getImageData(0, 0, w, h);
  const recolored = recolorPixelsWithPalette(imgData.data, config.swatches, {
    intensity: config.intensity,
    shadowPreserve: config.shadowPreserve,
  });
  ctx.putImageData(new ImageData(new Uint8ClampedArray(recolored), w, h), 0, 0);
  return canvas;
}

export function recolorImageToDataUrl(
  img: HTMLImageElement,
  config: CarpetPaletteConfig,
  maxDim = 1024,
  mime: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png',
  quality = 0.92,
): string {
  const canvas = recolorImageToCanvas(img, config, maxDim);
  return canvas.toDataURL(mime, quality);
}

/**
 * Samples a smoothed 3x3 average hex color at normalized image coordinates (u, v in 0..1)
 * for accurate eyedropper picking without single-pixel noise.
 */
export function samplePixelHexFromImage(
  img: HTMLImageElement,
  u: number,
  v: number,
): string {
  const nw = img.naturalWidth || img.width || 64;
  const nh = img.naturalHeight || img.height || 64;
  const maxDim = 256;
  const scale = Math.min(1, maxDim / Math.max(nw, nh));
  const w = Math.max(8, Math.round(nw * scale));
  const h = Math.max(8, Math.round(nh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '#808080';
  ctx.drawImage(img, 0, 0, w, h);

  const cx = clamp(Math.round(u * (w - 1)), 0, w - 1);
  const cy = clamp(Math.round(v * (h - 1)), 0, h - 1);
  const x0 = Math.max(0, cx - 1);
  const y0 = Math.max(0, cy - 1);
  const x1 = Math.min(w - 1, cx + 1);
  const y1 = Math.min(h - 1, cy + 1);
  const rw = x1 - x0 + 1;
  const rh = y1 - y0 + 1;
  const data = ctx.getImageData(x0, y0, rw, rh).data;

  let sr = 0;
  let sg = 0;
  let sb = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 120) continue;
    sr += data[i];
    sg += data[i + 1];
    sb += data[i + 2];
    count++;
  }
  if (count === 0) return '#808080';
  return rgbToHex(sr / count, sg / count, sb / count);
}
