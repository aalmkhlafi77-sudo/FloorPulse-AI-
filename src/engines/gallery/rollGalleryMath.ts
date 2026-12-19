import {
  GalleryCropRect,
  GalleryPatternOrientation,
  GalleryTemplate,
  RollGalleryItem,
  RollGalleryState,
} from '../../types';

/** Default wavy carpet designs attached locally in /public/assets/aistudio/. */
export const GALLERY_DEFAULT_DESIGNS = [
  {
    id: 'wave-05',
    name: 'موج رملي وأزرق 05',
    imageUrl: '/assets/aistudio/_______05_b1d9631e.png',
  },
  {
    id: 'wave-04',
    name: 'موج زيتوني وطيني 04',
    imageUrl: '/assets/aistudio/_______04_ef1e959f.png',
  },
  {
    id: 'wave-02',
    name: 'موج رمادي وكحلي 02',
    imageUrl: '/assets/aistudio/_______02_59e1d506.png',
  },
  {
    id: 'wave-base',
    name: 'موج رمادي دافئ أساسي',
    imageUrl: '/assets/aistudio/______________0f19489a.png',
  },
  {
    id: 'wave-01',
    name: 'موج زيتي وعنبري 01',
    imageUrl: '/assets/aistudio/_______01_58fec599.png',
  },
] as const;

export const GALLERY_LIMITS = {
  MIN_ROLLS: 1,
  MAX_ROLLS: 16,
  MIN_HEIGHT_M: 1,
  MAX_HEIGHT_M: 8,
  MIN_DIAMETER_CM: 16,
  MAX_DIAMETER_CM: 120,
  MIN_SPACING_CM: 0,
  MAX_SPACING_CM: 150,
  MIN_REPEAT_CM: 10,
  MAX_REPEAT_CM: 800,
  MIN_REPEAT_COUNT: 0.25,
  MAX_REPEAT_COUNT: 32,
} as const;

export const GALLERY_TEMPLATES: { id: GalleryTemplate; label: string; subtitle: string }[] = [
  { id: 'dark_showroom', label: 'معرض فاخر داكن', subtitle: 'إضاءة سبوت ومنصة سوداء مطابقة للمرجع' },
  { id: 'light_gallery', label: 'صالة عرض مشرقة', subtitle: 'خلفية معمارية فاتحة وإضاءة نهارية متوازنة' },
  { id: 'studio_neutral', label: 'استوديو محايد', subtitle: 'خلفية رمادية نظيفة للكتالوج والعروض' },
];

export interface RollUvMetrics {
  /** Exact cylindrical circumference in meters (PI * diameterM). */
  circumferenceM: number;
  /** Effective vertical repeat length in meters. */
  effectiveRepeatLengthM: number;
  /** Effective horizontal repeat width in meters. */
  effectiveRepeatWidthM: number;
  /** Number of vertical repeats across the roll height. */
  verticalRepeats: number;
  /** Number of horizontal repeats around the roll circumference. */
  horizontalRepeats: number;
  /** Vertical repeat in cm rounded to 2 decimals for display. */
  repeatLengthCmDisplay: number;
  /** Horizontal repeat in cm rounded to 2 decimals for display. */
  repeatWidthCmDisplay: number;
}

export function round2Gallery(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function clampNumber(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function normalizeCropRect(rect?: GalleryCropRect): GalleryCropRect {
  if (!rect) return { x: 0, y: 0, width: 1, height: 1 };
  const x = clampNumber(rect.x, 0, 0.95);
  const y = clampNumber(rect.y, 0, 0.95);
  const width = clampNumber(rect.width, 0.05, 1 - x);
  const height = clampNumber(rect.height, 0.05, 1 - y);
  return {
    x: Math.round(x * 10000) / 10000,
    y: Math.round(y * 10000) / 10000,
    width: Math.round(width * 10000) / 10000,
    height: Math.round(height * 10000) / 10000,
  };
}

/**
 * Computes exact cylindrical UV repeat counts preserving physical aspect ratio
 * and linking `repeat_cm` <=> `repeat_count` modes bidirectionally.
 *
 * Example on a 4 m roll:
 * - `scaleMode = 'repeat_count'`, `repeatCountVertical = 4` => repeatLength = 100 cm
 * - `scaleMode = 'repeat_count'`, `repeatCountVertical = 3` => repeatLength = 133.33 cm
 * - `scaleMode = 'repeat_count'`, `repeatCountVertical = 8` => repeatLength = 50 cm
 */
export function computeRollUvMetrics(roll: Pick<
  RollGalleryItem,
  | 'heightM'
  | 'diameterCm'
  | 'scaleMode'
  | 'repeatWidthCm'
  | 'repeatLengthCm'
  | 'repeatCountVertical'
  | 'aspectLocked'
>): RollUvMetrics {
  const heightM = clampNumber(roll.heightM, GALLERY_LIMITS.MIN_HEIGHT_M, GALLERY_LIMITS.MAX_HEIGHT_M);
  const diameterM = clampNumber(roll.diameterCm, GALLERY_LIMITS.MIN_DIAMETER_CM, GALLERY_LIMITS.MAX_DIAMETER_CM) / 100;
  const circumferenceM = Math.PI * diameterM;

  const baseWcm = clampNumber(roll.repeatWidthCm, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
  const baseLcm = clampNumber(roll.repeatLengthCm, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
  const aspectRatio = baseWcm / Math.max(0.001, baseLcm);

  let effectiveRepeatLengthM: number;
  let effectiveRepeatWidthM: number;
  let verticalRepeats: number;

  if (roll.scaleMode === 'repeat_count') {
    verticalRepeats = clampNumber(
      roll.repeatCountVertical,
      GALLERY_LIMITS.MIN_REPEAT_COUNT,
      GALLERY_LIMITS.MAX_REPEAT_COUNT,
    );
    effectiveRepeatLengthM = heightM / verticalRepeats;
    effectiveRepeatWidthM = roll.aspectLocked
      ? effectiveRepeatLengthM * aspectRatio
      : baseWcm / 100;
  } else {
    effectiveRepeatLengthM = baseLcm / 100;
    effectiveRepeatWidthM = baseWcm / 100;
    verticalRepeats = heightM / effectiveRepeatLengthM;
  }

  const horizontalRepeats = circumferenceM / Math.max(0.001, effectiveRepeatWidthM);

  return {
    circumferenceM,
    effectiveRepeatLengthM,
    effectiveRepeatWidthM,
    verticalRepeats,
    horizontalRepeats,
    repeatLengthCmDisplay: round2Gallery(effectiveRepeatLengthM * 100),
    repeatWidthCmDisplay: round2Gallery(effectiveRepeatWidthM * 100),
  };
}

/** Updates a roll item when the user switches scale mode or edits repeat cm / repeat count. */
export function applyRollRepeatUpdate(
  roll: RollGalleryItem,
  patch: Partial<
    Pick<
      RollGalleryItem,
      'scaleMode' | 'repeatWidthCm' | 'repeatLengthCm' | 'repeatCountVertical' | 'aspectLocked' | 'heightM'
    >
  >,
): RollGalleryItem {
  const nextHeightM = clampNumber(patch.heightM ?? roll.heightM, GALLERY_LIMITS.MIN_HEIGHT_M, GALLERY_LIMITS.MAX_HEIGHT_M);
  const nextLocked = patch.aspectLocked ?? roll.aspectLocked;
  const nextMode = patch.scaleMode ?? roll.scaleMode;
  const ratio = Math.max(0.05, roll.repeatWidthCm / Math.max(1, roll.repeatLengthCm));

  let repeatWidthCm = roll.repeatWidthCm;
  let repeatLengthCm = roll.repeatLengthCm;
  let repeatCountVertical = roll.repeatCountVertical;

  if (patch.repeatCountVertical !== undefined) {
    repeatCountVertical = clampNumber(
      patch.repeatCountVertical,
      GALLERY_LIMITS.MIN_REPEAT_COUNT,
      GALLERY_LIMITS.MAX_REPEAT_COUNT,
    );
    repeatLengthCm = (nextHeightM / repeatCountVertical) * 100;
    if (nextLocked) {
      repeatWidthCm = repeatLengthCm * ratio;
    }
  } else if (patch.repeatLengthCm !== undefined) {
    repeatLengthCm = clampNumber(patch.repeatLengthCm, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
    if (nextLocked) {
      repeatWidthCm = clampNumber(repeatLengthCm * ratio, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
    }
    repeatCountVertical = nextHeightM / (repeatLengthCm / 100);
  } else if (patch.repeatWidthCm !== undefined) {
    repeatWidthCm = clampNumber(patch.repeatWidthCm, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
    if (nextLocked) {
      repeatLengthCm = clampNumber(repeatWidthCm / ratio, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
      repeatCountVertical = nextHeightM / (repeatLengthCm / 100);
    }
  } else if (patch.heightM !== undefined) {
    if (nextMode === 'repeat_count') {
      repeatLengthCm = (nextHeightM / Math.max(0.25, repeatCountVertical)) * 100;
      if (nextLocked) {
        repeatWidthCm = repeatLengthCm * ratio;
      }
    } else {
      repeatCountVertical = nextHeightM / Math.max(0.1, repeatLengthCm / 100);
    }
  }

  return {
    ...roll,
    heightM: round2Gallery(nextHeightM),
    scaleMode: nextMode,
    aspectLocked: nextLocked,
    repeatWidthCm: round2Gallery(clampNumber(repeatWidthCm, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM)),
    repeatLengthCm: round2Gallery(clampNumber(repeatLengthCm, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM)),
    repeatCountVertical: round2Gallery(
      clampNumber(repeatCountVertical, GALLERY_LIMITS.MIN_REPEAT_COUNT, GALLERY_LIMITS.MAX_REPEAT_COUNT),
    ),
  };
}

export interface GalleryRowLayout {
  positionsX: number[];
  totalSpanM: number;
  maxHeightM: number;
  maxDiameterM: number;
  cameraDistance: number;
  cameraTargetY: number;
}

/**
 * Computes exact non-overlapping X positions on the shared plinth and auto-frames
 * the perspective camera so every roll fits comfortably inside the viewport.
 */
export function computeGalleryRowLayout(
  rolls: Pick<RollGalleryItem, 'heightM' | 'diameterCm'>[],
  spacingCm: number,
  fovDeg = 34,
  aspect = 16 / 9,
): GalleryRowLayout {
  if (rolls.length === 0) {
    return {
      positionsX: [],
      totalSpanM: 4,
      maxHeightM: 4,
      maxDiameterM: 0.5,
      cameraDistance: 8,
      cameraTargetY: 2,
    };
  }

  const gapM = clampNumber(spacingCm, GALLERY_LIMITS.MIN_SPACING_CM, GALLERY_LIMITS.MAX_SPACING_CM) / 100;
  const diameters = rolls.map(
    (r) => clampNumber(r.diameterCm, GALLERY_LIMITS.MIN_DIAMETER_CM, GALLERY_LIMITS.MAX_DIAMETER_CM) / 100,
  );
  const maxHeightM = Math.max(
    ...rolls.map((r) => clampNumber(r.heightM, GALLERY_LIMITS.MIN_HEIGHT_M, GALLERY_LIMITS.MAX_HEIGHT_M)),
  );
  const maxDiameterM = Math.max(...diameters);

  const rawWidth = diameters.reduce((s, d) => s + d, 0) + gapM * Math.max(0, rolls.length - 1);
  let cursor = -rawWidth / 2;
  const positionsX = diameters.map((d) => {
    const cx = cursor + d / 2;
    cursor += d + gapM;
    return cx;
  });

  const vFovRad = (fovDeg * Math.PI) / 180;
  const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * Math.max(0.6, aspect));
  // Frame full height (plinth + rolls + headroom) and full row width (+ margin)
  const paddedHeight = maxHeightM + 1.35;
  const paddedWidth = Math.max(3.6, rawWidth + 1.6);
  const distV = paddedHeight / (2 * Math.tan(vFovRad / 2));
  const distH = paddedWidth / (2 * Math.tan(hFovRad / 2));
  const cameraDistance = Math.max(distV, distH) * 1.12;

  return {
    positionsX,
    totalSpanM: rawWidth,
    maxHeightM,
    maxDiameterM,
    cameraDistance,
    cameraTargetY: maxHeightM * 0.48 + 0.12,
  };
}

export function reorderGalleryRolls<T extends { id: string }>(
  rolls: T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= rolls.length ||
    toIndex >= rolls.length ||
    fromIndex === toIndex
  ) {
    return rolls;
  }
  const copy = [...rolls];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

export function createRollGalleryItem(
  index: number,
  overrides: Partial<RollGalleryItem> = {},
): RollGalleryItem {
  const preset = GALLERY_DEFAULT_DESIGNS[index % GALLERY_DEFAULT_DESIGNS.length];
  return {
    id: overrides.id ?? `roll-${index + 1}-${Math.random().toString(36).slice(2, 7)}`,
    name: overrides.name ?? preset.name,
    catalogItemId: overrides.catalogItemId ?? null,
    imageUrl: overrides.imageUrl ?? preset.imageUrl,
    heightM: overrides.heightM ?? 4,
    diameterCm: overrides.diameterCm ?? 48,
    scaleMode: overrides.scaleMode ?? 'repeat_count',
    repeatWidthCm: overrides.repeatWidthCm ?? 100,
    repeatLengthCm: overrides.repeatLengthCm ?? 100,
    repeatCountVertical: overrides.repeatCountVertical ?? 4,
    aspectLocked: overrides.aspectLocked ?? true,
    orientationDeg: (overrides.orientationDeg ?? 0) as GalleryPatternOrientation,
    wrapStartAngleDeg: overrides.wrapStartAngleDeg ?? 0,
    isSeamless: overrides.isSeamless ?? true,
    ...(overrides.cropRect ? { cropRect: normalizeCropRect(overrides.cropRect) } : {}),
  };
}

export function createInitialRollGalleryState(rollCount = 5): RollGalleryState {
  const count = Math.max(GALLERY_LIMITS.MIN_ROLLS, Math.min(GALLERY_LIMITS.MAX_ROLLS, rollCount));
  const rolls = Array.from({ length: count }, (_, idx) =>
    createRollGalleryItem(idx, { id: `roll-seed-${idx + 1}` }),
  );
  return {
    collectionName: 'موكيت من الجدار إلى الجدار',
    template: 'dark_showroom',
    spacingCm: 34,
    showCollectionTitle: true,
    showHeightIndicator: true,
    showMaterialNames: true,
    selectedRollId: rolls[0]?.id ?? null,
    rolls,
    updatedAt: new Date().toISOString(),
  };
}
