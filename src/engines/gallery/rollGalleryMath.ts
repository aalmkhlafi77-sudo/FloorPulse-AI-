import {
  CatalogItem,
  GalleryCropRect,
  GalleryPatternOrientation,
  GalleryQualityPreset,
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

/** High-detail botanical scroll carpet designs attached in /public/assets/aistudio/. */
export const GALLERY_FLORAL_DESIGNS = [
  {
    id: 'floral-01',
    name: 'أوراق زيتوني وفحمي 01',
    sku: 'FL-201',
    colorCode: 'OLV-01',
    imageUrl: '/assets/aistudio/________________01_optimized__2__e9231b00.png',
  },
  {
    id: 'floral-02',
    name: 'أوراق رمادي وكحلي 02',
    sku: 'FL-202',
    colorCode: 'NVY-02',
    imageUrl: '/assets/aistudio/________________02_optimized__2__3c61c152.png',
  },
  {
    id: 'floral-03',
    name: 'أوراق بيج وبني دافئ 03',
    sku: 'FL-203',
    colorCode: 'BEG-03',
    imageUrl: '/assets/aistudio/________________03_optimized__1__962d1edb.png',
  },
  {
    id: 'floral-04',
    name: 'أوراق زيتوني وطيني 04',
    sku: 'FL-204',
    colorCode: 'TER-04',
    imageUrl: '/assets/aistudio/________________04_optimized__2__8020621a.png',
  },
  {
    id: 'floral-05',
    name: 'أوراق رملي وأزرق 05',
    sku: 'FL-205',
    colorCode: 'BLU-05',
    imageUrl: '/assets/aistudio/________________05_optimized__1__73151893.png',
  },
] as const;

export const GALLERY_PLAIN_REFERENCE_SWATCH = {
  id: 'plain-ribbed-beige',
  name: 'موكيت حلقي بيج دافئ',
  imageUrl: '/assets/aistudio/image_7ada5a36.png',
} as const;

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
  MIN_SIDE_DECOR_COUNT: 0,
  MAX_SIDE_DECOR_COUNT: 5,
} as const;

export const GALLERY_TEMPLATES: { id: GalleryTemplate; label: string; subtitle: string }[] = [
  { id: 'dark_showroom', label: 'معرض فاخر داكن', subtitle: 'سقف سبوتات ومنصة سوداء وأرضية رخام بيج مطابقة للمرجع' },
  { id: 'light_gallery', label: 'معرض عصري فاتح', subtitle: 'جدران محايدة فاتحة وأرضية حجرية وإضاءة نهارية متوازنة' },
  { id: 'premium_gallery', label: 'صالة عرض فاخرة', subtitle: 'ألواح خشبية فاخرة وإضاءة معمارية مخفية وحواف برونزية' },
  { id: 'studio_neutral', label: 'استوديو الكتالوج', subtitle: 'خلفية محايدة نظيفة للكتالوج والعروض التجارية' },
];

export const GALLERY_SPACING_PRESETS: { id: string; label: string; cm: number }[] = [
  { id: 'tight', label: 'متلاصق', cm: 2 },
  { id: 'close', label: 'متقارب', cm: 4 },
  { id: 'commercial', label: 'تجاري', cm: 8 },
  { id: 'wide', label: 'متباعد', cm: 24 },
];

export const GALLERY_QUALITY_PRESETS: { id: GalleryQualityPreset; label: string; maxTexDim: number; radialSegments: number; dprCap: number }[] = [
  { id: 'auto', label: 'تلقائي', maxTexDim: 1536, radialSegments: 72, dprCap: 1.5 },
  { id: 'performance', label: 'أداء سريع', maxTexDim: 1024, radialSegments: 48, dprCap: 1 },
  { id: 'balanced', label: 'متوازن', maxTexDim: 1536, radialSegments: 72, dprCap: 1.5 },
  { id: 'high', label: 'جودة عالية', maxTexDim: 2048, radialSegments: 88, dprCap: 2 },
  { id: 'ultra', label: 'فائقة / تصدير', maxTexDim: 4096, radialSegments: 96, dprCap: 2 },
];

export const GALLERY_EXPORT_RESOLUTIONS = [
  { id: 'hd', label: 'HD', width: 1280, height: 720 },
  { id: 'fhd', label: 'Full HD', width: 1920, height: 1080 },
  { id: '2k', label: '2K', width: 2560, height: 1440 },
  { id: '4k', label: '4K', width: 3840, height: 2160 },
] as const;

export const GALLERY_EXPORT_ASPECTS = [
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
] as const;

export function resolveExportDimensions(
  baseLongEdge: number,
  aspectRatio: number,
  maxGpuDim = 4096,
): { width: number; height: number; clamped: boolean } {
  const safeRatio = Math.max(0.4, Math.min(2.5, aspectRatio));
  let width: number;
  let height: number;
  if (safeRatio >= 1) {
    width = Math.round(baseLongEdge);
    height = Math.round(baseLongEdge / safeRatio);
  } else {
    height = Math.round(baseLongEdge);
    width = Math.round(baseLongEdge * safeRatio);
  }
  let clamped = false;
  if (width > maxGpuDim || height > maxGpuDim) {
    const scale = maxGpuDim / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
    clamped = true;
  }
  width = Math.max(320, width - (width % 2));
  height = Math.max(320, height - (height % 2));
  return { width, height, clamped };
}

export function resolveEffectiveTexMaxDim(
  quality: GalleryQualityPreset | undefined,
  isSoftwareGl: boolean,
  isSelectedOrCloseup: boolean,
  isExport: boolean,
  gpuMaxTexSize = 4096,
): number {
  const preset =
    GALLERY_QUALITY_PRESETS.find((p) => p.id === (quality ?? 'auto')) ?? GALLERY_QUALITY_PRESETS[0];
  let target = preset.maxTexDim;
  if (isExport) target = Math.max(target, 2048);
  else if (isSelectedOrCloseup && quality !== 'performance') target = Math.max(target, 2048);
  if (isSoftwareGl && !isExport) {
    target = Math.min(target, isSelectedOrCloseup ? 1536 : 1024);
  }
  return Math.max(512, Math.min(gpuMaxTexSize, target));
}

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
 * Computes exact cylindrical UV repeat counts preserving physical aspect ratio,
 * swapping effective width & length cleanly on 90°/270° pattern orientations,
 * and linking `repeat_cm` <=> `repeat_count` modes bidirectionally.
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
> & Partial<Pick<RollGalleryItem, 'orientationDeg'>>): RollUvMetrics {
  const heightM = clampNumber(roll.heightM, GALLERY_LIMITS.MIN_HEIGHT_M, GALLERY_LIMITS.MAX_HEIGHT_M);
  const diameterM = clampNumber(roll.diameterCm, GALLERY_LIMITS.MIN_DIAMETER_CM, GALLERY_LIMITS.MAX_DIAMETER_CM) / 100;
  const circumferenceM = Math.PI * diameterM;

  const baseWcm = clampNumber(roll.repeatWidthCm, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
  const baseLcm = clampNumber(roll.repeatLengthCm, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
  const isRotated90 = roll.orientationDeg === 90 || roll.orientationDeg === 270;

  // When rotated 90° or 270°, physical X/Y repeat dimensions swap cleanly
  const physWcm = isRotated90 ? baseLcm : baseWcm;
  const physLcm = isRotated90 ? baseWcm : baseLcm;
  const rotatedAspect = physWcm / Math.max(0.001, physLcm);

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
      ? effectiveRepeatLengthM * rotatedAspect
      : physWcm / 100;
  } else {
    effectiveRepeatLengthM = physLcm / 100;
    effectiveRepeatWidthM = physWcm / 100;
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

/**
 * Computes exact UV repeat counts for covering the full showroom floor (width x depth in meters)
 * cleanly synced to the selected roll's effective repeat width/length and rotation.
 */
export function computeShowroomFloorUvRepeat(
  roll: Parameters<typeof computeRollUvMetrics>[0],
  floorWidthM = 52,
  floorDepthM = 38,
): {
  repeatX: number;
  repeatY: number;
  effectiveRepeatWidthM: number;
  effectiveRepeatLengthM: number;
} {
  const uv = computeRollUvMetrics(roll);
  const repeatX = Math.max(1, floorWidthM / Math.max(0.05, uv.effectiveRepeatWidthM));
  const repeatY = Math.max(1, floorDepthM / Math.max(0.05, uv.effectiveRepeatLengthM));
  return {
    repeatX,
    repeatY,
    effectiveRepeatWidthM: uv.effectiveRepeatWidthM,
    effectiveRepeatLengthM: uv.effectiveRepeatLengthM,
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
  const isRotated90 = roll.orientationDeg === 90 || roll.orientationDeg === 270;
  const baseRatio = Math.max(0.05, roll.repeatWidthCm / Math.max(1, roll.repeatLengthCm));
  const rotatedRatio = isRotated90 ? 1 / baseRatio : baseRatio;

  let repeatWidthCm = roll.repeatWidthCm;
  let repeatLengthCm = roll.repeatLengthCm;
  let repeatCountVertical = roll.repeatCountVertical;

  if (patch.repeatCountVertical !== undefined) {
    repeatCountVertical = clampNumber(
      patch.repeatCountVertical,
      GALLERY_LIMITS.MIN_REPEAT_COUNT,
      GALLERY_LIMITS.MAX_REPEAT_COUNT,
    );
    const physLcm = (nextHeightM / repeatCountVertical) * 100;
    const physWcm = nextLocked
      ? physLcm * rotatedRatio
      : isRotated90
        ? roll.repeatLengthCm
        : roll.repeatWidthCm;
    repeatWidthCm = isRotated90 ? physLcm : physWcm;
    repeatLengthCm = isRotated90 ? physWcm : physLcm;
  } else if (patch.repeatLengthCm !== undefined) {
    repeatLengthCm = clampNumber(patch.repeatLengthCm, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
    if (nextLocked) {
      repeatWidthCm = clampNumber(repeatLengthCm * baseRatio, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
    }
    const physLcm = isRotated90 ? repeatWidthCm : repeatLengthCm;
    repeatCountVertical = nextHeightM / (physLcm / 100);
  } else if (patch.repeatWidthCm !== undefined) {
    repeatWidthCm = clampNumber(patch.repeatWidthCm, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
    if (nextLocked) {
      repeatLengthCm = clampNumber(repeatWidthCm / baseRatio, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
    }
    const physLcm = isRotated90 ? repeatWidthCm : repeatLengthCm;
    repeatCountVertical = nextHeightM / (physLcm / 100);
  } else if (patch.heightM !== undefined) {
    if (nextMode === 'repeat_count') {
      const physLcm = (nextHeightM / Math.max(0.25, repeatCountVertical)) * 100;
      const physWcm = nextLocked
        ? physLcm * rotatedRatio
        : isRotated90
          ? roll.repeatLengthCm
          : roll.repeatWidthCm;
      repeatWidthCm = isRotated90 ? physLcm : physWcm;
      repeatLengthCm = isRotated90 ? physWcm : physLcm;
    } else {
      const physLcm = isRotated90 ? repeatWidthCm : repeatLengthCm;
      repeatCountVertical = nextHeightM / Math.max(0.1, physLcm / 100);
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

/**
 * Rotates a roll's pattern orientation (0/90/180/270) while swapping physical width & length
 * and syncing vertical repeat count so rectangular designs never squash or shrink.
 */
export function applyRollOrientationUpdate(
  roll: RollGalleryItem,
  nextOrientation: GalleryPatternOrientation,
): RollGalleryItem {
  const isNext90 = nextOrientation === 90 || nextOrientation === 270;
  const physLcm = isNext90 ? roll.repeatWidthCm : roll.repeatLengthCm;
  const nextCount = clampNumber(
    roll.heightM / Math.max(0.1, physLcm / 100),
    GALLERY_LIMITS.MIN_REPEAT_COUNT,
    GALLERY_LIMITS.MAX_REPEAT_COUNT,
  );
  return {
    ...roll,
    orientationDeg: nextOrientation,
    repeatCountVertical: round2Gallery(nextCount),
  };
}

export interface RollMaterialSourceInput {
  name: string;
  imageUrl: string;
  catalogItemId?: string | null;
  naturalWidth?: number;
  naturalHeight?: number;
  documentedRepeatM?: number;
  heightM?: number;
  isPlainCarpet?: boolean;
  plainCarpetScale?: number;
}

/** Checks whether a gallery roll is a plain carpet roll (explicitly or via linked catalog item). */
export function isRollPlainCarpet(
  roll: Pick<RollGalleryItem, 'isPlainCarpet' | 'catalogItemId'>,
  catalog?: Pick<CatalogItem, 'id' | 'category' | 'isPlainCarpet'>[],
): boolean {
  if (roll.isPlainCarpet !== undefined) return Boolean(roll.isPlainCarpet);
  if (roll.catalogItemId && catalog && catalog.length > 0) {
    const linked = catalog.find((c) => c.id === roll.catalogItemId);
    if (linked) {
      return linked.category === 'موكيت سادة' || Boolean(linked.isPlainCarpet);
    }
  }
  return false;
}

/**
 * Unified material pipeline across upload, catalog pick, quick swap, and replace.
 * Always resets cropRect to full bounds, computes aspect from natural image dimensions,
 * preserves roll placement & geometry (heightM, diameterCm, wrapStartAngleDeg), and swaps cleanly.
 */
export function applyMaterialSourceToRoll(
  roll: RollGalleryItem,
  source: RollMaterialSourceInput,
): RollGalleryItem {
  const hasNatural =
    source.naturalWidth !== undefined &&
    source.naturalHeight !== undefined &&
    source.naturalWidth > 0 &&
    source.naturalHeight > 0;
  const naturalAspect = hasNatural ? source.naturalWidth! / source.naturalHeight! : 1;

  const baseLengthCm =
    source.documentedRepeatM && source.documentedRepeatM > 0
      ? clampNumber(source.documentedRepeatM * 100, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM)
      : clampNumber(roll.repeatLengthCm || 100, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
  const baseWidthCm = clampNumber(
    baseLengthCm * naturalAspect,
    GALLERY_LIMITS.MIN_REPEAT_CM,
    GALLERY_LIMITS.MAX_REPEAT_CM,
  );

  const nextHeightM = clampNumber(
    source.heightM ?? roll.heightM,
    GALLERY_LIMITS.MIN_HEIGHT_M,
    GALLERY_LIMITS.MAX_HEIGHT_M,
  );
  const isRot90 = roll.orientationDeg === 90 || roll.orientationDeg === 270;
  const physLcm = isRot90 ? baseWidthCm : baseLengthCm;
  const nextCount = clampNumber(
    nextHeightM / Math.max(0.1, physLcm / 100),
    GALLERY_LIMITS.MIN_REPEAT_COUNT,
    GALLERY_LIMITS.MAX_REPEAT_COUNT,
  );

  const nextPlainCarpet =
    source.isPlainCarpet !== undefined ? source.isPlainCarpet : roll.isPlainCarpet;
  const nextPlainScale =
    source.plainCarpetScale !== undefined
      ? clampNumber(source.plainCarpetScale, 0.25, 4)
      : roll.plainCarpetScale;

  const { cropRect: _droppedCrop, ...rollWithoutCrop } = roll;
  return {
    ...rollWithoutCrop,
    name: source.name,
    imageUrl: source.imageUrl,
    catalogItemId: source.catalogItemId !== undefined ? source.catalogItemId : null,
    heightM: round2Gallery(nextHeightM),
    repeatWidthCm: round2Gallery(baseWidthCm),
    repeatLengthCm: round2Gallery(baseLengthCm),
    repeatCountVertical: round2Gallery(nextCount),
    aspectLocked: true,
    ...(nextPlainCarpet !== undefined ? { isPlainCarpet: nextPlainCarpet } : {}),
    ...(nextPlainScale !== undefined ? { plainCarpetScale: round2Gallery(nextPlainScale) } : {}),
  };
}

/** Updates cropRect and recalculates unit aspect ratio strictly from the cropped pixel region. */
export function applyRollCropUpdate(
  roll: RollGalleryItem,
  cropRect: GalleryCropRect,
  naturalWidth: number,
  naturalHeight: number,
): RollGalleryItem {
  const norm = normalizeCropRect(cropRect);
  const cw = Math.max(1, norm.width * (naturalWidth > 0 ? naturalWidth : 1000));
  const ch = Math.max(1, norm.height * (naturalHeight > 0 ? naturalHeight : 1000));
  const croppedAspect = cw / ch;

  const baseLengthCm = clampNumber(roll.repeatLengthCm || 100, GALLERY_LIMITS.MIN_REPEAT_CM, GALLERY_LIMITS.MAX_REPEAT_CM);
  const baseWidthCm = clampNumber(
    baseLengthCm * croppedAspect,
    GALLERY_LIMITS.MIN_REPEAT_CM,
    GALLERY_LIMITS.MAX_REPEAT_CM,
  );
  const isRot90 = roll.orientationDeg === 90 || roll.orientationDeg === 270;
  const physLcm = isRot90 ? baseWidthCm : baseLengthCm;
  const nextCount = clampNumber(
    roll.heightM / Math.max(0.1, physLcm / 100),
    GALLERY_LIMITS.MIN_REPEAT_COUNT,
    GALLERY_LIMITS.MAX_REPEAT_COUNT,
  );

  return {
    ...roll,
    cropRect: norm,
    repeatWidthCm: round2Gallery(baseWidthCm),
    repeatLengthCm: round2Gallery(baseLengthCm),
    repeatCountVertical: round2Gallery(nextCount),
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
 * the perspective camera so every roll commands the showroom viewport comfortably.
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
  const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * Math.max(0.5, aspect));
  // Commercial hero framing: frames slatted ceiling & track spots, cornice, tall rolls (~72-78% height), plinth & marble floor
  const paddedHeight = maxHeightM * 1.36 + 0.56;
  const paddedWidth = Math.max(rawWidth + 0.95, 3.2);
  const distV = paddedHeight / (2 * Math.tan(vFovRad / 2));
  const distH = paddedWidth / (2 * Math.tan(hFovRad / 2));
  const cameraDistance = Math.max(distV, distH) * 1.02;

  return {
    positionsX,
    totalSpanM: rawWidth,
    maxHeightM,
    maxDiameterM,
    cameraDistance,
    cameraTargetY: maxHeightM * 0.52 + 0.14,
  };
}

export interface ProjectedRollLabelInput {
  rollId: string;
  index: number;
  name: string;
  sku?: string;
  screenX: number;
  screenY: number;
}

export interface ProjectedRollLabelPlacement extends ProjectedRollLabelInput {
  widthPx: number;
  compact: boolean;
  clampedX: number;
  rowOffsetPx: number;
}

/**
 * Resolves anti-overlap screen-space label placement directly underneath each projected roll.
 * Automatically switches to compact numbered badges when roll density is tight.
 */
export function computeProjectedLabelLayout(
  items: ProjectedRollLabelInput[],
  viewportWidth: number,
  maxAllowedRowOffset = 2,
): { compactMode: boolean; labels: ProjectedRollLabelPlacement[] } {
  if (items.length === 0) return { compactMode: false, labels: [] };
  const sorted = [...items].sort((a, b) => a.screenX - b.screenX);
  let minGap = Infinity;
  for (let i = 1; i < sorted.length; i++) {
    minGap = Math.min(minGap, Math.abs(sorted[i].screenX - sorted[i - 1].screenX));
  }
  const compactMode = items.length >= 7 || minGap < 72 || viewportWidth < 480;
  const pad = compactMode ? 18 : 44;

  const rowEnds: number[] = [];
  const placements: ProjectedRollLabelPlacement[] = sorted.map((it) => {
    const labelText = compactMode ? `${it.index + 1}` : it.name.slice(0, 14);
    const estWidth = compactMode ? 22 : Math.max(54, Math.min(118, labelText.length * 6.5 + 22));
    const clampedX = Math.max(pad, Math.min(viewportWidth - pad, it.screenX));
    const left = clampedX - estWidth / 2;
    const right = clampedX + estWidth / 2;

    let row = 0;
    while (row < maxAllowedRowOffset && rowEnds[row] !== undefined && left < rowEnds[row] + 6) {
      row++;
    }
    rowEnds[row] = right;
    return {
      ...it,
      widthPx: estWidth,
      compact: compactMode,
      clampedX,
      rowOffsetPx: row * (compactMode ? 0 : 20),
    };
  });

  // Restore original roll index order
  placements.sort((a, b) => a.index - b.index);
  return { compactMode, labels: placements };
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

export interface BulkRollUpdatePatch {
  heightM?: number;
  diameterCm?: number;
  repeatCountVertical?: number;
}

/**
 * Applies height, diameter, and/or vertical repeat count updates to the specified subset
 * of rolls (or all rolls when targetIds contains every id), keeping repeat cm/count synced
 * and leaving unselected rolls untouched.
 */
export function applyBulkRollUpdate(
  rolls: RollGalleryItem[],
  targetIds: string[],
  patch: BulkRollUpdatePatch,
): RollGalleryItem[] {
  if (targetIds.length === 0) return rolls;
  const hasAny =
    (patch.heightM !== undefined && Number.isFinite(patch.heightM)) ||
    (patch.diameterCm !== undefined && Number.isFinite(patch.diameterCm)) ||
    (patch.repeatCountVertical !== undefined && Number.isFinite(patch.repeatCountVertical));
  if (!hasAny) return rolls;

  const targetSet = new Set(targetIds);
  return rolls.map((roll) => {
    if (!targetSet.has(roll.id)) return roll;
    let next: RollGalleryItem = roll;
    if (patch.diameterCm !== undefined && Number.isFinite(patch.diameterCm)) {
      next = {
        ...next,
        diameterCm: round2Gallery(
          clampNumber(patch.diameterCm, GALLERY_LIMITS.MIN_DIAMETER_CM, GALLERY_LIMITS.MAX_DIAMETER_CM),
        ),
      };
    }
    const repeatPatch: Partial<Pick<RollGalleryItem, 'heightM' | 'repeatCountVertical' | 'scaleMode'>> = {};
    if (patch.heightM !== undefined && Number.isFinite(patch.heightM)) {
      repeatPatch.heightM = patch.heightM;
    }
    if (patch.repeatCountVertical !== undefined && Number.isFinite(patch.repeatCountVertical)) {
      repeatPatch.scaleMode = 'repeat_count';
      repeatPatch.repeatCountVertical = patch.repeatCountVertical;
    }
    if (repeatPatch.heightM !== undefined || repeatPatch.repeatCountVertical !== undefined) {
      next = applyRollRepeatUpdate(next, repeatPatch);
    }
    return next;
  });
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
    ...(overrides.isPlainCarpet !== undefined ? { isPlainCarpet: overrides.isPlainCarpet } : {}),
    ...(overrides.plainCarpetScale !== undefined
      ? { plainCarpetScale: round2Gallery(clampNumber(overrides.plainCarpetScale, 0.25, 4)) }
      : {}),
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
    spacingCm: 2,
    showCollectionTitle: true,
    showHeightIndicator: true,
    showMaterialNames: true,
    showSideDecorRolls: true,
    neutralLighting: false,
    carpetFloorFromSelectedRoll: false,
    floorMode: 'showroom',
    floorRotationDeg: 0,
    displayMode: 'realistic',
    sideDecorCount: 3,
    sideDecorLightIntensity: 0.65,
    sideDecorPaletteMode: 'neutral',
    qualityPreset: 'auto',
    labelMode: 'names',
    cameraFovDeg: 34,
    selectedRollId: rolls[0]?.id ?? null,
    rolls,
    updatedAt: new Date().toISOString(),
  };
}
