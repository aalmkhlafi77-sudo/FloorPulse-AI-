import {
  AreaRugCropMargins,
  AreaRugExclusionZone,
  AreaRugHallConfig,
  AreaRugLayoutMode,
  AreaRugLayoutState,
  AreaRugPerspectiveMode,
  AreaRugShape,
  BackupEnvelope,
  BlendModeOption,
  CarpetPaletteConfig,
  CarpetPaletteSwatch,
  CatalogItem,
  CompareMode,
  FlooringSystem,
  GalleryCropRect,
  GalleryCustomCamera,
  GalleryDisplayMode,
  GalleryFloorMode,
  GalleryLabelMode,
  GalleryLightingConfig,
  GalleryPatternOrientation,
  GalleryQualityPreset,
  GalleryScaleMode,
  GallerySideDecorPaletteMode,
  GalleryTemplate,
  HallLayoutPattern,
  LayingMode,
  MaterialLayerConfig,
  PieceStatus,
  PileDirection,
  PlainCarpetColorFidelityMode,
  PlainCarpetConfig,
  PlainCarpetPileMode,
  PlainCarpetStretchFit,
  PlainCarpetStretchMode,
  Point2D,
  ProjectRecord,
  RollGalleryItem,
  RollGalleryState,
  RoomInput,
  RoomScene,
  RoomShape,
  RugFinishingType,
  RugPricingMode,
  ScheduleRecord,
  StudioAreaRugItem,
  StudioProp,
  StudioState,
  TilePattern,
} from '../../types';
import { GALLERY_LIMITS } from '../../engines/gallery/rollGalleryMath';
import { createInitialStudioState } from '../../data/seed';
import {
  CUTTING_LIMITS,
  isFiniteNonNegative,
  isFinitePositive,
  validateRollConfig,
  validateRoomInput,
} from '../../engines/cutting/cuttingEngine';
import { isSimplePolygon, isValidQuad } from '../../engines/visualization/homography';
import { idbSetBatch, STORAGE_KEYS } from '../storage/indexedDb';
import {
  estimateUtf8Bytes,
  isAllowedImageSource,
  MAX_BACKUP_BYTES,
} from '../images/imagePolicy';

export { MAX_BACKUP_BYTES };

const VALID_PIECE_STATUSES: PieceStatus[] = [
  'قيد الانتظار',
  'تم القص',
  'جاهز للتحميل',
  'تم التحميل',
  'وصل إلى الموقع',
  'تم التركيب',
  'تم التسليم',
];

const VALID_PILE_DIRECTIONS: PileDirection[] = ['directional', 'bidirectional', 'free'];
const VALID_LAYING_MODES: LayingMode[] = [
  'wall_to_wall',
  'plain_carpet',
  'center_rug',
  'mosque_rows',
  'tiles_grid',
  'blank',
];
const VALID_PLAIN_STRETCH_MODES: PlainCarpetStretchMode[] = ['texture_preserving', 'direct_stretch'];
const VALID_PLAIN_STRETCH_FITS: PlainCarpetStretchFit[] = ['cover', 'free'];
const VALID_PLAIN_PILE_MODES: PlainCarpetPileMode[] = [
  'longitudinal',
  'transverse',
  'rot90',
  'rot180',
  'rot270',
  'free',
];
const VALID_PLAIN_COLOR_MODES: PlainCarpetColorFidelityMode[] = [
  'original_color',
  'realistic_lighting',
];
const VALID_FLOORING_SYSTEMS: FlooringSystem[] = ['roll', 'mosque', 'tiles', 'area_rug'];
const VALID_TILE_PATTERNS: TilePattern[] = ['monolithic', 'quarter_turn', 'ashlar', 'brick', 'herringbone'];
const VALID_RUG_SHAPES: AreaRugShape[] = ['rect', 'square', 'round', 'oval', 'runner', 'free_alpha'];
const VALID_RUG_PRICING_MODES: RugPricingMode[] = ['per_m2', 'per_piece'];
const VALID_AREA_RUG_LAYOUT_MODES: AreaRugLayoutMode[] = ['single', 'multi', 'hall'];
const VALID_HALL_PATTERNS: HallLayoutPattern[] = [
  'grid',
  'full_coverage',
  'center_aisle',
  'side_aisles',
  'alternating',
  'custom',
];
const VALID_RUG_PERSPECTIVE_MODES: AreaRugPerspectiveMode[] = ['floor_aligned', 'free_quad'];
const VALID_RUG_FINISHINGS: RugFinishingType[] = ['none', 'overlock', 'binding', 'fringe'];
const VALID_COMPARE_MODES: CompareMode[] = ['before_after', 'two_models', 'side_by_side', 'single'];
const VALID_BLEND_MODES: BlendModeOption[] = ['multiply', 'soft-light', 'source-over'];
const VALID_ROOM_SHAPES: RoomShape[] = ['rect', 'lshape'];
const VALID_GALLERY_TEMPLATES: GalleryTemplate[] = [
  'dark_showroom',
  'light_gallery',
  'premium_gallery',
  'studio_neutral',
];
const VALID_GALLERY_SCALE_MODES: GalleryScaleMode[] = ['repeat_cm', 'repeat_count'];
const VALID_GALLERY_ORIENTATIONS: GalleryPatternOrientation[] = [0, 90, 180, 270];
const VALID_GALLERY_DISPLAY_MODES: GalleryDisplayMode[] = ['accurate', 'realistic', 'commercial'];
const VALID_GALLERY_FLOOR_MODES: GalleryFloorMode[] = ['showroom', 'full', 'front_area', 'runner', 'unrolled'];
const VALID_GALLERY_QUALITY_PRESETS: GalleryQualityPreset[] = ['auto', 'performance', 'balanced', 'high', 'ultra'];
const VALID_GALLERY_LABEL_MODES: GalleryLabelMode[] = ['clean', 'names', 'numbers', 'title_only'];
const VALID_GALLERY_SIDE_PALETTES: GallerySideDecorPaletteMode[] = ['neutral', 'catalog'];

const MAX_POLY_POINTS = 200;
const MAX_STUDIO_PROPS = 150;

export interface ParsedBackupResult {
  ok: boolean;
  envelope?: BackupEnvelope;
  migratedFrom?: 'v2_legacy' | 'v1_export' | null;
  error?: string;
}

export interface SerializedBackupResult {
  ok: boolean;
  json?: string;
  byteLength?: number;
  error?: string;
}

export function buildBackupEnvelope(data: BackupEnvelope['data']): BackupEnvelope {
  return {
    app: 'FloorPulse AI',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    designer: 'عبدالله المخلافي',
    data,
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isSafeString(v: unknown, maxLen = 4000): v is string {
  return typeof v === 'string' && v.length <= maxLen;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isValidPoint(v: unknown): v is Point2D {
  return isObject(v) && isFiniteNumber(v.x) && isFiniteNumber(v.y);
}

function validatePlainCarpetConfig(raw: unknown): PlainCarpetConfig | null {
  if (!isObject(raw)) return null;
  if (!VALID_PLAIN_STRETCH_MODES.includes(raw.stretchMode as PlainCarpetStretchMode)) return null;
  if (!VALID_PLAIN_STRETCH_FITS.includes(raw.stretchFit as PlainCarpetStretchFit)) return null;
  if (!isFinitePositive(raw.scaleX) || raw.scaleX < 0.2 || raw.scaleX > 4) return null;
  if (!isFinitePositive(raw.scaleY) || raw.scaleY < 0.2 || raw.scaleY > 4) return null;
  if (!isFiniteNumber(raw.offsetX) || Math.abs(raw.offsetX) > 2) return null;
  if (!isFiniteNumber(raw.offsetY) || Math.abs(raw.offsetY) > 2) return null;
  if (!isFiniteNumber(raw.rotationDeg) || Math.abs(raw.rotationDeg) > 360) return null;
  if (!VALID_PLAIN_PILE_MODES.includes(raw.pileMode as PlainCarpetPileMode)) return null;
  if (!isFiniteNumber(raw.pileAngleDeg) || Math.abs(raw.pileAngleDeg) > 360) return null;
  if (typeof raw.flipPileVisual !== 'boolean') return null;
  if (!isFiniteNumber(raw.directionalSheen) || raw.directionalSheen < 0 || raw.directionalSheen > 1) return null;
  if (!isFinitePositive(raw.pileDensity) || raw.pileDensity < 0.2 || raw.pileDensity > 4) return null;
  if (!VALID_PLAIN_COLOR_MODES.includes(raw.colorFidelityMode as PlainCarpetColorFidelityMode)) return null;
  if (typeof raw.disableExtractedLighting !== 'boolean') return null;
  if (!isFinitePositive(raw.brightness) || raw.brightness < 0.2 || raw.brightness > 2.5) return null;
  if (!isFinitePositive(raw.contrast) || raw.contrast < 0.2 || raw.contrast > 2.5) return null;
  if (!isFiniteNumber(raw.saturation) || raw.saturation < 0 || raw.saturation > 2.5) return null;
  if (!isFiniteNumber(raw.softness) || raw.softness < 0 || raw.softness > 1.5) return null;
  if (!isFiniteNumber(raw.detailClarity) || raw.detailClarity < 0 || raw.detailClarity > 2.5) return null;
  if (!isFiniteNumber(raw.shadowStrength) || raw.shadowStrength < 0 || raw.shadowStrength > 1) return null;
  if (!isObject(raw.cropMargins)) return null;
  const cm = raw.cropMargins as Record<string, unknown>;
  if (
    !isFiniteNumber(cm.top) || cm.top < 0 || cm.top > 0.45 ||
    !isFiniteNumber(cm.right) || cm.right < 0 || cm.right > 0.45 ||
    !isFiniteNumber(cm.bottom) || cm.bottom < 0 || cm.bottom > 0.45 ||
    !isFiniteNumber(cm.left) || cm.left < 0 || cm.left > 0.45
  ) {
    return null;
  }

  const out: PlainCarpetConfig = {
    stretchMode: raw.stretchMode as PlainCarpetStretchMode,
    stretchFit: raw.stretchFit as PlainCarpetStretchFit,
    scaleX: raw.scaleX,
    scaleY: raw.scaleY,
    offsetX: raw.offsetX,
    offsetY: raw.offsetY,
    rotationDeg: raw.rotationDeg,
    pileMode: raw.pileMode as PlainCarpetPileMode,
    pileAngleDeg: raw.pileAngleDeg,
    flipPileVisual: raw.flipPileVisual,
    directionalSheen: raw.directionalSheen,
    pileDensity: raw.pileDensity,
    colorFidelityMode: raw.colorFidelityMode as PlainCarpetColorFidelityMode,
    disableExtractedLighting: raw.disableExtractedLighting,
    brightness: raw.brightness,
    contrast: raw.contrast,
    saturation: raw.saturation,
    softness: raw.softness,
    detailClarity: raw.detailClarity,
    shadowStrength: raw.shadowStrength,
    cropMargins: { top: cm.top, right: cm.right, bottom: cm.bottom, left: cm.left },
  };
  if (raw.rectifyQuad !== undefined) {
    if (!Array.isArray(raw.rectifyQuad) || raw.rectifyQuad.length !== 4 || !raw.rectifyQuad.every(isValidPoint)) {
      return null;
    }
    out.rectifyQuad = raw.rectifyQuad.map((p) => ({ x: p.x, y: p.y })) as [Point2D, Point2D, Point2D, Point2D];
  }
  if (raw.sku !== undefined) {
    if (!isSafeString(raw.sku, 80)) return null;
    out.sku = raw.sku;
  }
  if (raw.colorCode !== undefined) {
    if (!isSafeString(raw.colorCode, 80)) return null;
    out.colorCode = raw.colorCode;
  }
  if (raw.yarnType !== undefined) {
    if (!isSafeString(raw.yarnType, 120)) return null;
    out.yarnType = raw.yarnType;
  }
  if (raw.pileType !== undefined) {
    if (!isSafeString(raw.pileType, 120)) return null;
    out.pileType = raw.pileType;
  }
  if (raw.pileHeightMm !== undefined) {
    if (!isFiniteNonNegative(raw.pileHeightMm) || raw.pileHeightMm > 80) return null;
    out.pileHeightMm = raw.pileHeightMm;
  }
  if (raw.totalThicknessMm !== undefined) {
    if (!isFiniteNonNegative(raw.totalThicknessMm) || raw.totalThicknessMm > 100) return null;
    out.totalThicknessMm = raw.totalThicknessMm;
  }
  if (raw.rollWidthM !== undefined) {
    if (!isFinitePositive(raw.rollWidthM)) return null;
    out.rollWidthM = raw.rollWidthM;
  }
  if (raw.rollLengthM !== undefined) {
    if (!isFinitePositive(raw.rollLengthM)) return null;
    out.rollLengthM = raw.rollLengthM;
  }
  if (raw.pricePerM2 !== undefined) {
    if (!isFiniteNonNegative(raw.pricePerM2)) return null;
    out.pricePerM2 = raw.pricePerM2;
  }
  if (raw.installPricePerM2 !== undefined) {
    if (!isFiniteNonNegative(raw.installPricePerM2)) return null;
    out.installPricePerM2 = raw.installPricePerM2;
  }
  if (raw.swatchWidthCm !== undefined) {
    if (!isFinitePositive(raw.swatchWidthCm) || raw.swatchWidthCm > 500) return null;
    out.swatchWidthCm = raw.swatchWidthCm;
  }
  if (raw.swatchLengthCm !== undefined) {
    if (!isFinitePositive(raw.swatchLengthCm) || raw.swatchLengthCm > 500) return null;
    out.swatchLengthCm = raw.swatchLengthCm;
  }
  if (raw.detailScale !== undefined) {
    if (!isFinitePositive(raw.detailScale) || raw.detailScale < 0.25 || raw.detailScale > 4) return null;
    out.detailScale = raw.detailScale;
  }
  if (raw.preserveStippling !== undefined) {
    if (typeof raw.preserveStippling !== 'boolean') return null;
    out.preserveStippling = raw.preserveStippling;
  }
  if (raw.preserveFineLines !== undefined) {
    if (typeof raw.preserveFineLines !== 'boolean') return null;
    out.preserveFineLines = raw.preserveFineLines;
  }
  if (raw.colorUniformity !== undefined) {
    if (!isFiniteNumber(raw.colorUniformity) || raw.colorUniformity < 0 || raw.colorUniformity > 1) return null;
    out.colorUniformity = raw.colorUniformity;
  }
  if (raw.underlayPricePerM2 !== undefined) {
    if (!isFiniteNonNegative(raw.underlayPricePerM2)) return null;
    out.underlayPricePerM2 = raw.underlayPricePerM2;
  }
  if (raw.notes !== undefined) {
    if (!isSafeString(raw.notes, 600)) return null;
    out.notes = raw.notes;
  }
  return out;
}

function validateMaterialLayerObj(raw: unknown): MaterialLayerConfig | null {
  if (!isObject(raw)) return null;

  const catalogItemId = raw.catalogItemId === null
    ? null
    : isSafeString(raw.catalogItemId, 120) && raw.catalogItemId
      ? raw.catalogItemId
      : undefined;
  if (catalogItemId === undefined) return null;

  if (!isAllowedImageSource(raw.textureUrl, { allowEmpty: true })) return null;
  if (!isSafeString(raw.name, 200)) return null;
  if (!isFinitePositive(raw.tileSizeM)) return null;
  if (!isFiniteNumber(raw.opacity) || raw.opacity < 0 || raw.opacity > 1) return null;
  if (!isFiniteNumber(raw.rotationDeg)) return null;
  if (!isFiniteNumber(raw.offsetX) || !isFiniteNumber(raw.offsetY) || !isFiniteNumber(raw.skewX)) return null;
  if (!isFinitePositive(raw.perspectiveDepth)) return null;
  if (!VALID_BLEND_MODES.includes(raw.blendMode as BlendModeOption)) return null;
  if (!isFiniteNumber(raw.shadowStrength) || raw.shadowStrength < 0 || raw.shadowStrength > 1) return null;
  if (!VALID_LAYING_MODES.includes(raw.layingMode as LayingMode)) return null;
  if (!isFiniteNumber(raw.rugMarginRatio) || raw.rugMarginRatio < 0 || raw.rugMarginRatio > 0.45) return null;

  const layer: MaterialLayerConfig = {
    catalogItemId,
    textureUrl: raw.textureUrl,
    name: raw.name,
    tileSizeM: raw.tileSizeM,
    opacity: raw.opacity,
    rotationDeg: raw.rotationDeg,
    offsetX: raw.offsetX,
    offsetY: raw.offsetY,
    skewX: raw.skewX,
    perspectiveDepth: raw.perspectiveDepth,
    blendMode: raw.blendMode as BlendModeOption,
    shadowStrength: raw.shadowStrength,
    layingMode: raw.layingMode as LayingMode,
    rugMarginRatio: raw.rugMarginRatio,
  };
  if (raw.tileWidthM !== undefined) {
    if (!isFinitePositive(raw.tileWidthM)) return null;
    layer.tileWidthM = raw.tileWidthM;
  }
  if (raw.repeatWidthCm !== undefined) {
    if (!isFinitePositive(raw.repeatWidthCm) || raw.repeatWidthCm < 5 || raw.repeatWidthCm > 1000) return null;
    layer.repeatWidthCm = raw.repeatWidthCm;
  }
  if (raw.repeatLengthCm !== undefined) {
    if (!isFinitePositive(raw.repeatLengthCm) || raw.repeatLengthCm < 5 || raw.repeatLengthCm > 1000) return null;
    layer.repeatLengthCm = raw.repeatLengthCm;
  }
  if (raw.repeatAspectLocked !== undefined) {
    if (typeof raw.repeatAspectLocked !== 'boolean') return null;
    layer.repeatAspectLocked = raw.repeatAspectLocked;
  }
  if (raw.tilePattern !== undefined) {
    if (!VALID_TILE_PATTERNS.includes(raw.tilePattern as TilePattern)) return null;
    layer.tilePattern = raw.tilePattern as TilePattern;
  }
  if (raw.mosqueRowWidthM !== undefined) {
    if (!isFinitePositive(raw.mosqueRowWidthM) || raw.mosqueRowWidthM < 0.9 || raw.mosqueRowWidthM > 2.0) return null;
    layer.mosqueRowWidthM = raw.mosqueRowWidthM;
  }
  if (raw.qiblaAngleDeg !== undefined) {
    if (!isFiniteNumber(raw.qiblaAngleDeg) || Math.abs(raw.qiblaAngleDeg) > 90) return null;
    layer.qiblaAngleDeg = raw.qiblaAngleDeg;
  }
  if (raw.rugLengthM !== undefined) {
    if (!isFinitePositive(raw.rugLengthM)) return null;
    layer.rugLengthM = raw.rugLengthM;
  }
  if (raw.rugWidthM !== undefined) {
    if (!isFinitePositive(raw.rugWidthM)) return null;
    layer.rugWidthM = raw.rugWidthM;
  }
  if (raw.rugShape !== undefined) {
    if (!VALID_RUG_SHAPES.includes(raw.rugShape as AreaRugShape)) return null;
    layer.rugShape = raw.rugShape as AreaRugShape;
  }
  if (raw.rugPresetId !== undefined) {
    if (!isSafeString(raw.rugPresetId, 120)) return null;
    layer.rugPresetId = raw.rugPresetId;
  }
  if (raw.rugAspectLocked !== undefined) {
    if (typeof raw.rugAspectLocked !== 'boolean') return null;
    layer.rugAspectLocked = raw.rugAspectLocked;
  }
  if (raw.rugPricingMode !== undefined) {
    if (!VALID_RUG_PRICING_MODES.includes(raw.rugPricingMode as RugPricingMode)) return null;
    layer.rugPricingMode = raw.rugPricingMode as RugPricingMode;
  }
  if (raw.rugPiecePrice !== undefined) {
    if (!isFiniteNonNegative(raw.rugPiecePrice)) return null;
    layer.rugPiecePrice = raw.rugPiecePrice;
  }
  if (raw.plainCarpet !== undefined) {
    const validPlain = validatePlainCarpetConfig(raw.plainCarpet);
    if (!validPlain) return null;
    layer.plainCarpet = validPlain;
  }
  if (raw.paletteConfig !== undefined) {
    const validPal = validateCarpetPaletteConfig(raw.paletteConfig);
    if (!validPal) return null;
    layer.paletteConfig = validPal;
  }
  return layer;
}

const VALID_HEX_RE = /^#[0-9a-fA-F]{6}$/;

function validatePaletteSwatches(raw: unknown): CarpetPaletteSwatch[] | null {
  if (!Array.isArray(raw) || raw.length > 8) return null;
  const out: CarpetPaletteSwatch[] = [];
  for (const item of raw) {
    if (!isObject(item)) return null;
    if (!isSafeString(item.id, 60) || !item.id) return null;
    if (typeof item.originalHex !== 'string' || !VALID_HEX_RE.test(item.originalHex)) return null;
    if (typeof item.targetHex !== 'string' || !VALID_HEX_RE.test(item.targetHex)) return null;
    if (!isFiniteNonNegative(item.sharePct) || item.sharePct > 100.5) return null;
    if (typeof item.locked !== 'boolean') return null;
    const sw: CarpetPaletteSwatch = {
      id: item.id,
      originalHex: item.originalHex.toUpperCase(),
      targetHex: item.targetHex.toUpperCase(),
      sharePct: item.sharePct,
      locked: item.locked,
    };
    if (item.mergedOriginalHexes !== undefined) {
      if (!Array.isArray(item.mergedOriginalHexes) || item.mergedOriginalHexes.length > 12) return null;
      if (!item.mergedOriginalHexes.every((h) => typeof h === 'string' && VALID_HEX_RE.test(h))) return null;
      sw.mergedOriginalHexes = item.mergedOriginalHexes.map((h) => h.toUpperCase());
    }
    out.push(sw);
  }
  return out;
}

function validateCarpetPaletteConfig(raw: unknown): CarpetPaletteConfig | null {
  if (!isObject(raw)) return null;
  if (typeof raw.enabled !== 'boolean') return null;
  if (!isAllowedImageSource(raw.sourceTextureUrl, { allowEmpty: true })) return null;
  if (!isFinitePositive(raw.maxColors) || raw.maxColors < 2 || raw.maxColors > 8) return null;
  if (!isFinitePositive(raw.mergeThreshold) || raw.mergeThreshold < 0.01 || raw.mergeThreshold > 0.35) return null;
  if (!isFinitePositive(raw.chromaWeight) || raw.chromaWeight < 1 || raw.chromaWeight > 4.5) return null;
  if (!isFiniteNonNegative(raw.shadowPreserve) || raw.shadowPreserve > 1) return null;
  if (!isFiniteNonNegative(raw.intensity) || raw.intensity > 1) return null;
  const swatches = validatePaletteSwatches(raw.swatches);
  if (!swatches) return null;
  return {
    enabled: raw.enabled,
    sourceTextureUrl: raw.sourceTextureUrl,
    maxColors: Math.round(raw.maxColors),
    mergeThreshold: raw.mergeThreshold,
    chromaWeight: raw.chromaWeight,
    shadowPreserve: raw.shadowPreserve,
    intensity: raw.intensity,
    swatches,
  };
}

function validateStudioAreaRugItem(raw: unknown): StudioAreaRugItem | null {
  if (!isObject(raw)) return null;
  if (!isSafeString(raw.id, 120) || !raw.id) return null;
  if (!isSafeString(raw.name, 200)) return null;
  const catalogItemId =
    raw.catalogItemId === null
      ? null
      : isSafeString(raw.catalogItemId, 120) && raw.catalogItemId
        ? raw.catalogItemId
        : undefined;
  if (catalogItemId === undefined) return null;
  if (!isAllowedImageSource(raw.textureUrl, { allowEmpty: true })) return null;
  if (!VALID_RUG_SHAPES.includes(raw.shape as AreaRugShape)) return null;
  if (!isFinitePositive(raw.lengthM) || !isFinitePositive(raw.widthM)) return null;
  if (typeof raw.aspectLocked !== 'boolean') return null;
  if (!isFinitePositive(raw.quantity) || !Number.isInteger(raw.quantity) || raw.quantity > 10000) return null;
  if (!isFiniteNumber(raw.centerXNorm) || !isFiniteNumber(raw.centerYNorm)) return null;
  if (!isFiniteNumber(raw.rotationDeg)) return null;
  if (!VALID_RUG_PERSPECTIVE_MODES.includes(raw.perspectiveMode as AreaRugPerspectiveMode)) return null;
  if (!isFiniteNumber(raw.skewX) || !isFiniteNumber(raw.skewY)) return null;
  if (!isFiniteNonNegative(raw.thicknessMm) || raw.thicknessMm > 80) return null;
  if (!isFiniteNumber(raw.shadowIntensity) || raw.shadowIntensity < 0 || raw.shadowIntensity > 1) return null;
  if (!isFiniteNumber(raw.shadowSoftness) || raw.shadowSoftness < 0 || raw.shadowSoftness > 1) return null;
  if (!isFiniteNumber(raw.pileSheen) || raw.pileSheen < 0 || raw.pileSheen > 1) return null;
  if (typeof raw.fringeEnabled !== 'boolean' || typeof raw.neutralColorPreview !== 'boolean') return null;
  if (!isFiniteNumber(raw.blendWithRoomLighting) || raw.blendWithRoomLighting < 0 || raw.blendWithRoomLighting > 1) {
    return null;
  }
  if (!isFiniteNumber(raw.zIndex)) return null;
  if (typeof raw.locked !== 'boolean' || typeof raw.visible !== 'boolean') return null;

  const item: StudioAreaRugItem = {
    id: raw.id,
    name: raw.name,
    catalogItemId,
    textureUrl: raw.textureUrl,
    shape: raw.shape as AreaRugShape,
    lengthM: raw.lengthM,
    widthM: raw.widthM,
    aspectLocked: raw.aspectLocked,
    quantity: raw.quantity,
    centerXNorm: raw.centerXNorm,
    centerYNorm: raw.centerYNorm,
    rotationDeg: raw.rotationDeg,
    perspectiveMode: raw.perspectiveMode as AreaRugPerspectiveMode,
    skewX: raw.skewX,
    skewY: raw.skewY,
    thicknessMm: raw.thicknessMm,
    shadowIntensity: raw.shadowIntensity,
    shadowSoftness: raw.shadowSoftness,
    pileSheen: raw.pileSheen,
    fringeEnabled: raw.fringeEnabled,
    neutralColorPreview: raw.neutralColorPreview,
    blendWithRoomLighting: raw.blendWithRoomLighting,
    zIndex: raw.zIndex,
    locked: raw.locked,
    visible: raw.visible,
  };

  if (raw.sku !== undefined) {
    if (!isSafeString(raw.sku, 80)) return null;
    item.sku = raw.sku;
  }
  if (raw.naturalWidthPx !== undefined) {
    if (!isFinitePositive(raw.naturalWidthPx)) return null;
    item.naturalWidthPx = raw.naturalWidthPx;
  }
  if (raw.naturalHeightPx !== undefined) {
    if (!isFinitePositive(raw.naturalHeightPx)) return null;
    item.naturalHeightPx = raw.naturalHeightPx;
  }
  if (raw.rectifyQuad !== undefined) {
    if (!Array.isArray(raw.rectifyQuad) || raw.rectifyQuad.length !== 4 || !raw.rectifyQuad.every(isValidPoint)) {
      return null;
    }
    item.rectifyQuad = raw.rectifyQuad.map((p) => ({ x: p.x, y: p.y })) as [Point2D, Point2D, Point2D, Point2D];
  }
  if (raw.cropMargins !== undefined) {
    if (!isObject(raw.cropMargins)) return null;
    const cm = raw.cropMargins as Record<string, unknown>;
    if (
      !isFiniteNumber(cm.top) || cm.top < 0 || cm.top > 0.45 ||
      !isFiniteNumber(cm.right) || cm.right < 0 || cm.right > 0.45 ||
      !isFiniteNumber(cm.bottom) || cm.bottom < 0 || cm.bottom > 0.45 ||
      !isFiniteNumber(cm.left) || cm.left < 0 || cm.left > 0.45
    ) {
      return null;
    }
    item.cropMargins = { top: cm.top, right: cm.right, bottom: cm.bottom, left: cm.left } as AreaRugCropMargins;
  }
  if (raw.perspectiveQuadOffset !== undefined) {
    if (
      !Array.isArray(raw.perspectiveQuadOffset) ||
      raw.perspectiveQuadOffset.length !== 4 ||
      !raw.perspectiveQuadOffset.every(isValidPoint)
    ) {
      return null;
    }
    item.perspectiveQuadOffset = raw.perspectiveQuadOffset.map((p) => ({ x: p.x, y: p.y })) as [
      Point2D,
      Point2D,
      Point2D,
      Point2D,
    ];
  }
  if (raw.pricingMode !== undefined) {
    if (!VALID_RUG_PRICING_MODES.includes(raw.pricingMode as RugPricingMode)) return null;
    item.pricingMode = raw.pricingMode as RugPricingMode;
  }
  if (raw.pricePerM2 !== undefined) {
    if (!isFiniteNonNegative(raw.pricePerM2)) return null;
    item.pricePerM2 = raw.pricePerM2;
  }
  if (raw.piecePrice !== undefined) {
    if (!isFiniteNonNegative(raw.piecePrice)) return null;
    item.piecePrice = raw.piecePrice;
  }
  if (raw.finishingType !== undefined) {
    if (!VALID_RUG_FINISHINGS.includes(raw.finishingType as RugFinishingType)) return null;
    item.finishingType = raw.finishingType as RugFinishingType;
  }
  if (raw.designGroup !== undefined) {
    if (raw.designGroup !== 'A' && raw.designGroup !== 'B') return null;
    item.designGroup = raw.designGroup;
  }

  return item;
}

function validateAreaRugExclusionZone(raw: unknown): AreaRugExclusionZone | null {
  if (!isObject(raw)) return null;
  if (!isSafeString(raw.id, 120) || !raw.id) return null;
  if (!isSafeString(raw.label, 200)) return null;
  if (!isFiniteNumber(raw.xNorm) || !isFiniteNumber(raw.yNorm)) return null;
  if (!isFinitePositive(raw.widthM) || !isFinitePositive(raw.lengthM)) return null;
  return {
    id: raw.id,
    label: raw.label,
    xNorm: raw.xNorm,
    yNorm: raw.yNorm,
    widthM: raw.widthM,
    lengthM: raw.lengthM,
  };
}

function validateAreaRugHallConfig(raw: unknown): AreaRugHallConfig | null {
  if (!isObject(raw)) return null;
  if (!VALID_HALL_PATTERNS.includes(raw.pattern as HallLayoutPattern)) return null;
  if (!isFinitePositive(raw.rugLengthM) || !isFinitePositive(raw.rugWidthM)) return null;
  if (!VALID_RUG_SHAPES.includes(raw.rugShape as AreaRugShape)) return null;
  if (raw.orientationDeg !== 0 && raw.orientationDeg !== 90) return null;
  if (
    !isFiniteNonNegative(raw.gapX_M) ||
    !isFiniteNonNegative(raw.gapY_M) ||
    !isFiniteNonNegative(raw.marginFrontM) ||
    !isFiniteNonNegative(raw.marginBackM) ||
    !isFiniteNonNegative(raw.marginLeftM) ||
    !isFiniteNonNegative(raw.marginRightM) ||
    !isFiniteNonNegative(raw.centerAisleWidthM) ||
    !isFiniteNonNegative(raw.crossAisleWidthM) ||
    !isFiniteNonNegative(raw.sideAisleWidthM)
  ) {
    return null;
  }
  if (!Array.isArray(raw.exclusionZones) || raw.exclusionZones.length > 100) return null;
  const exclusionZones: AreaRugExclusionZone[] = [];
  for (const z of raw.exclusionZones) {
    const validZone = validateAreaRugExclusionZone(z);
    if (!validZone) return null;
    exclusionZones.push(validZone);
  }

  const hall: AreaRugHallConfig = {
    pattern: raw.pattern as HallLayoutPattern,
    rugLengthM: raw.rugLengthM,
    rugWidthM: raw.rugWidthM,
    rugShape: raw.rugShape as AreaRugShape,
    orientationDeg: raw.orientationDeg,
    gapX_M: raw.gapX_M,
    gapY_M: raw.gapY_M,
    marginFrontM: raw.marginFrontM,
    marginBackM: raw.marginBackM,
    marginLeftM: raw.marginLeftM,
    marginRightM: raw.marginRightM,
    centerAisleWidthM: raw.centerAisleWidthM,
    crossAisleWidthM: raw.crossAisleWidthM,
    sideAisleWidthM: raw.sideAisleWidthM,
    exclusionZones,
  };

  if (raw.altCatalogItemId !== undefined) {
    if (raw.altCatalogItemId !== null && (!isSafeString(raw.altCatalogItemId, 120) || !raw.altCatalogItemId)) {
      return null;
    }
    hall.altCatalogItemId = raw.altCatalogItemId;
  }
  if (raw.altTextureUrl !== undefined) {
    if (!isAllowedImageSource(raw.altTextureUrl, { allowEmpty: true })) return null;
    hall.altTextureUrl = raw.altTextureUrl;
  }
  if (raw.altName !== undefined) {
    if (!isSafeString(raw.altName, 200)) return null;
    hall.altName = raw.altName;
  }
  if (raw.hallCustomized !== undefined) {
    if (typeof raw.hallCustomized !== 'boolean') return null;
    hall.hallCustomized = raw.hallCustomized;
  }
  if (raw.inheritedFromRugId !== undefined) {
    if (raw.inheritedFromRugId !== null && (!isSafeString(raw.inheritedFromRugId, 120) || !raw.inheritedFromRugId)) {
      return null;
    }
    hall.inheritedFromRugId = raw.inheritedFromRugId;
  }
  if (raw.inheritedShape !== undefined) {
    if (!VALID_RUG_SHAPES.includes(raw.inheritedShape as AreaRugShape)) return null;
    hall.inheritedShape = raw.inheritedShape as AreaRugShape;
  }
  if (raw.inheritedAspectLocked !== undefined) {
    if (typeof raw.inheritedAspectLocked !== 'boolean') return null;
    hall.inheritedAspectLocked = raw.inheritedAspectLocked;
  }
  if (raw.inheritedCatalogItemId !== undefined) {
    if (raw.inheritedCatalogItemId !== null && (!isSafeString(raw.inheritedCatalogItemId, 120) || !raw.inheritedCatalogItemId)) {
      return null;
    }
    hall.inheritedCatalogItemId = raw.inheritedCatalogItemId;
  }
  if (raw.inheritedTextureUrl !== undefined) {
    if (!isAllowedImageSource(raw.inheritedTextureUrl, { allowEmpty: true })) return null;
    hall.inheritedTextureUrl = raw.inheritedTextureUrl;
  }
  if (raw.inheritedName !== undefined) {
    if (!isSafeString(raw.inheritedName, 200)) return null;
    hall.inheritedName = raw.inheritedName;
  }
  if (raw.inheritedSku !== undefined) {
    if (!isSafeString(raw.inheritedSku, 80)) return null;
    hall.inheritedSku = raw.inheritedSku;
  }
  if (raw.inheritedNaturalWidthPx !== undefined) {
    if (!isFinitePositive(raw.inheritedNaturalWidthPx)) return null;
    hall.inheritedNaturalWidthPx = raw.inheritedNaturalWidthPx;
  }
  if (raw.inheritedNaturalHeightPx !== undefined) {
    if (!isFinitePositive(raw.inheritedNaturalHeightPx)) return null;
    hall.inheritedNaturalHeightPx = raw.inheritedNaturalHeightPx;
  }
  if (raw.inheritedRectifyQuad !== undefined) {
    if (!Array.isArray(raw.inheritedRectifyQuad) || raw.inheritedRectifyQuad.length !== 4 || !raw.inheritedRectifyQuad.every(isValidPoint)) {
      return null;
    }
    hall.inheritedRectifyQuad = raw.inheritedRectifyQuad.map((p) => ({ x: p.x, y: p.y })) as [Point2D, Point2D, Point2D, Point2D];
  }
  if (raw.inheritedCropMargins !== undefined) {
    if (!isObject(raw.inheritedCropMargins)) return null;
    const cm = raw.inheritedCropMargins as Record<string, unknown>;
    if (
      !isFiniteNumber(cm.top) || cm.top < 0 || cm.top > 0.45 ||
      !isFiniteNumber(cm.right) || cm.right < 0 || cm.right > 0.45 ||
      !isFiniteNumber(cm.bottom) || cm.bottom < 0 || cm.bottom > 0.45 ||
      !isFiniteNumber(cm.left) || cm.left < 0 || cm.left > 0.45
    ) {
      return null;
    }
    hall.inheritedCropMargins = { top: cm.top, right: cm.right, bottom: cm.bottom, left: cm.left };
  }
  if (raw.inheritedPricingMode !== undefined) {
    if (!VALID_RUG_PRICING_MODES.includes(raw.inheritedPricingMode as RugPricingMode)) return null;
    hall.inheritedPricingMode = raw.inheritedPricingMode as RugPricingMode;
  }
  if (raw.inheritedPricePerM2 !== undefined) {
    if (!isFiniteNonNegative(raw.inheritedPricePerM2)) return null;
    hall.inheritedPricePerM2 = raw.inheritedPricePerM2;
  }
  if (raw.inheritedPiecePrice !== undefined) {
    if (!isFiniteNonNegative(raw.inheritedPiecePrice)) return null;
    hall.inheritedPiecePrice = raw.inheritedPiecePrice;
  }
  if (raw.inheritedFinishingType !== undefined) {
    if (!VALID_RUG_FINISHINGS.includes(raw.inheritedFinishingType as RugFinishingType)) return null;
    hall.inheritedFinishingType = raw.inheritedFinishingType as RugFinishingType;
  }
  if (raw.inheritedThicknessMm !== undefined) {
    if (!isFiniteNonNegative(raw.inheritedThicknessMm) || raw.inheritedThicknessMm > 80) return null;
    hall.inheritedThicknessMm = raw.inheritedThicknessMm;
  }
  if (raw.inheritedShadowIntensity !== undefined) {
    if (!isFiniteNumber(raw.inheritedShadowIntensity) || raw.inheritedShadowIntensity < 0 || raw.inheritedShadowIntensity > 1) return null;
    hall.inheritedShadowIntensity = raw.inheritedShadowIntensity;
  }
  if (raw.inheritedShadowSoftness !== undefined) {
    if (!isFiniteNumber(raw.inheritedShadowSoftness) || raw.inheritedShadowSoftness < 0 || raw.inheritedShadowSoftness > 1) return null;
    hall.inheritedShadowSoftness = raw.inheritedShadowSoftness;
  }
  if (raw.inheritedPileSheen !== undefined) {
    if (!isFiniteNumber(raw.inheritedPileSheen) || raw.inheritedPileSheen < 0 || raw.inheritedPileSheen > 1) return null;
    hall.inheritedPileSheen = raw.inheritedPileSheen;
  }
  if (raw.inheritedFringeEnabled !== undefined) {
    if (typeof raw.inheritedFringeEnabled !== 'boolean') return null;
    hall.inheritedFringeEnabled = raw.inheritedFringeEnabled;
  }
  if (raw.inheritedNeutralColorPreview !== undefined) {
    if (typeof raw.inheritedNeutralColorPreview !== 'boolean') return null;
    hall.inheritedNeutralColorPreview = raw.inheritedNeutralColorPreview;
  }
  if (raw.inheritedBlendWithRoomLighting !== undefined) {
    if (!isFiniteNumber(raw.inheritedBlendWithRoomLighting) || raw.inheritedBlendWithRoomLighting < 0 || raw.inheritedBlendWithRoomLighting > 1) return null;
    hall.inheritedBlendWithRoomLighting = raw.inheritedBlendWithRoomLighting;
  }

  return hall;
}

export function validateAreaRugLayoutState(raw: unknown): AreaRugLayoutState | null {
  if (!isObject(raw)) return null;
  if (!VALID_AREA_RUG_LAYOUT_MODES.includes(raw.mode as AreaRugLayoutMode)) return null;
  if (raw.legacyRepeatMode !== undefined && typeof raw.legacyRepeatMode !== 'boolean') return null;
  const selectedRugId =
    raw.selectedRugId === null
      ? null
      : isSafeString(raw.selectedRugId, 120) && raw.selectedRugId
        ? raw.selectedRugId
        : undefined;
  if (selectedRugId === undefined) return null;
  if (raw.viewMode !== 'realistic' && raw.viewMode !== 'blueprint_2d' && raw.viewMode !== 'side_by_side') {
    return null;
  }
  if (typeof raw.showBlueprintGrid !== 'boolean' || typeof raw.showBlueprintDimensions !== 'boolean') {
    return null;
  }
  if (!Array.isArray(raw.rugs) || raw.rugs.length > 500) return null;
  const rugs: StudioAreaRugItem[] = [];
  for (const r of raw.rugs) {
    const valid = validateStudioAreaRugItem(r);
    if (!valid) return null;
    rugs.push(valid);
  }
  const hallConfig = validateAreaRugHallConfig(raw.hallConfig);
  if (!hallConfig) return null;

  return {
    mode: raw.mode as AreaRugLayoutMode,
    ...(raw.legacyRepeatMode !== undefined ? { legacyRepeatMode: raw.legacyRepeatMode } : {}),
    selectedRugId,
    viewMode: raw.viewMode,
    showBlueprintGrid: raw.showBlueprintGrid,
    showBlueprintDimensions: raw.showBlueprintDimensions,
    rugs,
    hallConfig,
  };
}

function validateStudioPropObj(raw: unknown): StudioProp | null {
  if (!isObject(raw)) return null;

  if (!isSafeString(raw.id, 120) || !raw.id) return null;
  if (!isSafeString(raw.assetId, 120) || !raw.assetId) return null;
  if (!isSafeString(raw.name, 200)) return null;
  if (!isAllowedImageSource(raw.imageUrl, { allowEmpty: false })) return null;
  if (!isFiniteNumber(raw.x) || !isFiniteNumber(raw.y)) return null;
  if (!isFinitePositive(raw.width) || !isFinitePositive(raw.height)) return null;
  if (!isFinitePositive(raw.scale)) return null;
  if (!isFiniteNumber(raw.rotation) || !isFiniteNumber(raw.zIndex)) return null;
  if (typeof raw.flipX !== 'boolean' || typeof raw.locked !== 'boolean') return null;
  if (!isFiniteNumber(raw.opacity) || raw.opacity < 0 || raw.opacity > 1) return null;
  if (!isFiniteNumber(raw.shadow) || raw.shadow < 0 || raw.shadow > 1) return null;

  const prop: StudioProp = {
    id: raw.id,
    assetId: raw.assetId,
    name: raw.name,
    imageUrl: raw.imageUrl,
    x: raw.x,
    y: raw.y,
    width: raw.width,
    height: raw.height,
    scale: raw.scale,
    rotation: raw.rotation,
    flipX: raw.flipX,
    zIndex: raw.zIndex,
    opacity: raw.opacity,
    shadow: raw.shadow,
    locked: raw.locked,
  };
  if (raw.yawDeg !== undefined) {
    if (!isFiniteNumber(raw.yawDeg) || raw.yawDeg < -75 || raw.yawDeg > 75) return null;
    prop.yawDeg = raw.yawDeg;
  }
  return prop;
}

/**
 * Strict runtime validator for StudioState, shared by both backup restore
 * and IndexedDB hydration. Rejects empty objects (`{}`), missing layers/polygons,
 * non-finite geometry, invalid enums, and unauthorized external image URLs.
 */
export function validateStudioState(raw: unknown): StudioState | null {
  if (!isObject(raw)) return null;

  if (!isSafeString(raw.sceneId, 120) || !raw.sceneId) return null;
  if (raw.customSceneName !== undefined && !isSafeString(raw.customSceneName, 200)) return null;

  if (!VALID_ROOM_SHAPES.includes(raw.roomShape as RoomShape)) return null;
  const roomShape = raw.roomShape as RoomShape;

  if (!isFinitePositive(raw.roomLengthM) || !isFinitePositive(raw.roomWidthM)) return null;
  if (!isFiniteNonNegative(raw.cutLengthM) || !isFiniteNonNegative(raw.cutWidthM)) return null;
  if (roomShape === 'lshape' && (raw.cutLengthM >= raw.roomLengthM || raw.cutWidthM >= raw.roomWidthM)) {
    return null;
  }

  if (!Array.isArray(raw.floorPoly) || raw.floorPoly.length < 3 || raw.floorPoly.length > MAX_POLY_POINTS) {
    return null;
  }
  if (!raw.floorPoly.every(isValidPoint) || !isSimplePolygon(raw.floorPoly)) return null;

  if (!Array.isArray(raw.perspectiveQuad) || raw.perspectiveQuad.length !== 4) return null;
  if (!raw.perspectiveQuad.every(isValidPoint) || !isValidQuad(raw.perspectiveQuad)) return null;

  if (raw.maskUrl !== null) {
    if (!isAllowedImageSource(raw.maskUrl, { allowEmpty: false, requireAlphaCapable: true })) {
      return null;
    }
  }

  if (!VALID_COMPARE_MODES.includes(raw.compareMode as CompareMode)) return null;
  if (raw.activeSide !== 'A' && raw.activeSide !== 'B') return null;
  if (!isFiniteNumber(raw.splitRatio) || raw.splitRatio < 0 || raw.splitRatio > 1) return null;

  const layerA = validateMaterialLayerObj(raw.layerA);
  const layerB = validateMaterialLayerObj(raw.layerB);
  if (!layerA || !layerB) return null;

  if (!Array.isArray(raw.props) || raw.props.length > MAX_STUDIO_PROPS) return null;
  const props: StudioProp[] = [];
  for (const p of raw.props) {
    const validProp = validateStudioPropObj(p);
    if (!validProp) return null;
    props.push(validProp);
  }

  const selectedPropId = raw.selectedPropId === null
    ? null
    : isSafeString(raw.selectedPropId, 120) && raw.selectedPropId
      ? raw.selectedPropId
      : undefined;
  if (selectedPropId === undefined) return null;

  if (!isSafeString(raw.updatedAt, 60) || !raw.updatedAt) return null;

  let areaRugLayout: AreaRugLayoutState | undefined;
  if (raw.areaRugLayout !== undefined) {
    const validAreaRug = validateAreaRugLayoutState(raw.areaRugLayout);
    if (!validAreaRug) return null;
    areaRugLayout = validAreaRug;
  }

  let areaRugLayoutB: AreaRugLayoutState | undefined;
  if (raw.areaRugLayoutB !== undefined) {
    const validAreaRugB = validateAreaRugLayoutState(raw.areaRugLayoutB);
    if (!validAreaRugB) return null;
    areaRugLayoutB = validAreaRugB;
  }

  const normalized: StudioState = {
    sceneId: raw.sceneId,
    roomShape,
    roomLengthM: raw.roomLengthM,
    roomWidthM: raw.roomWidthM,
    cutLengthM: raw.cutLengthM,
    cutWidthM: raw.cutWidthM,
    floorPoly: raw.floorPoly.map((p) => ({ x: p.x, y: p.y })),
    perspectiveQuad: raw.perspectiveQuad.map((p) => ({ x: p.x, y: p.y })) as StudioState['perspectiveQuad'],
    maskUrl: raw.maskUrl,
    compareMode: raw.compareMode as CompareMode,
    activeSide: raw.activeSide,
    splitRatio: raw.splitRatio,
    layerA,
    layerB,
    ...(areaRugLayout ? { areaRugLayout } : {}),
    ...(areaRugLayoutB ? { areaRugLayoutB } : {}),
    props,
    selectedPropId,
    updatedAt: raw.updatedAt,
  };

  if (raw.customSceneName !== undefined) {
    normalized.customSceneName = raw.customSceneName;
  }

  return normalized;
}

export function validateRoomObj(raw: unknown): RoomInput | null {
  if (!isObject(raw)) return null;
  const id = isSafeString(raw.id, 120) && raw.id ? raw.id : null;
  const name = isSafeString(raw.name, 200) && raw.name.trim() ? raw.name.trim() : null;
  const shape = raw.shape === 'lshape' ? 'lshape' : raw.shape === 'rect' ? 'rect' : null;
  const lengthM = typeof raw.lengthM === 'number' ? raw.lengthM : typeof raw.len === 'number' ? raw.len : NaN;
  const widthM = typeof raw.widthM === 'number' ? raw.widthM : typeof raw.wid === 'number' ? raw.wid : NaN;
  const cutLengthM = typeof raw.cutLengthM === 'number' ? raw.cutLengthM : typeof raw.cutLen === 'number' ? raw.cutLen : 0;
  const cutWidthM = typeof raw.cutWidthM === 'number' ? raw.cutWidthM : typeof raw.cutWid === 'number' ? raw.cutWid : 0;

  if (!id || !name || !shape) return null;
  const check = validateRoomInput({ name, shape, lengthM, widthM, cutLengthM, cutWidthM });
  if (!check.ok) return null;

  let pileDirectionOverride: PileDirection | undefined;
  if (raw.pileDirectionOverride !== undefined) {
    if (!VALID_PILE_DIRECTIONS.includes(raw.pileDirectionOverride as PileDirection)) {
      return null;
    }
    pileDirectionOverride = raw.pileDirectionOverride as PileDirection;
  }

  let layingMode: LayingMode | undefined;
  if (raw.layingMode !== undefined) {
    if (!VALID_LAYING_MODES.includes(raw.layingMode as LayingMode)) {
      return null;
    }
    layingMode = raw.layingMode as LayingMode;
  }

  let sourceSceneId: string | undefined;
  if (raw.sourceSceneId !== undefined) {
    if (!isSafeString(raw.sourceSceneId, 120)) return null;
    sourceSceneId = raw.sourceSceneId;
  }

  const statusRaw = raw.status;
  const status: PieceStatus = VALID_PIECE_STATUSES.includes(statusRaw as PieceStatus)
    ? (statusRaw as PieceStatus)
    : 'قيد الانتظار';

  const room: RoomInput = {
    id,
    name,
    shape,
    lengthM,
    widthM,
    cutLengthM,
    cutWidthM,
    catalogItemId: isSafeString(raw.catalogItemId, 120) ? raw.catalogItemId : null,
    materialName: isSafeString(raw.materialName, 200) ? raw.materialName : undefined,
    status,
  };

  if (layingMode !== undefined) room.layingMode = layingMode;
  if (pileDirectionOverride !== undefined) room.pileDirectionOverride = pileDirectionOverride;
  if (sourceSceneId !== undefined) room.sourceSceneId = sourceSceneId;

  if (raw.flooringSystem !== undefined) {
    if (!VALID_FLOORING_SYSTEMS.includes(raw.flooringSystem as FlooringSystem)) return null;
    room.flooringSystem = raw.flooringSystem as FlooringSystem;
  }
  if (raw.tilePattern !== undefined) {
    if (!VALID_TILE_PATTERNS.includes(raw.tilePattern as TilePattern)) return null;
    room.tilePattern = raw.tilePattern as TilePattern;
  }
  if (raw.rugShape !== undefined) {
    if (!VALID_RUG_SHAPES.includes(raw.rugShape as AreaRugShape)) return null;
    room.rugShape = raw.rugShape as AreaRugShape;
  }
  if (raw.quantity !== undefined) {
    if (!isFinitePositive(raw.quantity) || !Number.isInteger(raw.quantity) || raw.quantity > 10000) return null;
    room.quantity = raw.quantity;
  }
  if (raw.columnCount !== undefined) {
    if (!isFiniteNonNegative(raw.columnCount) || !Number.isInteger(raw.columnCount) || raw.columnCount > 500) return null;
    room.columnCount = raw.columnCount;
  }
  if (raw.columnAreaM2 !== undefined) {
    if (!isFiniteNonNegative(raw.columnAreaM2) || raw.columnAreaM2 > 1000) return null;
    room.columnAreaM2 = raw.columnAreaM2;
  }
  if (raw.mosqueRowWidthM !== undefined) {
    if (!isFinitePositive(raw.mosqueRowWidthM) || raw.mosqueRowWidthM < 0.9 || raw.mosqueRowWidthM > 2.0) return null;
    room.mosqueRowWidthM = raw.mosqueRowWidthM;
  }
  if (raw.rollWidthM !== undefined) {
    if (!isFinitePositive(raw.rollWidthM) || raw.rollWidthM < CUTTING_LIMITS.MIN_ROLL_WIDTH_M || raw.rollWidthM > CUTTING_LIMITS.MAX_ROLL_WIDTH_M) {
      return null;
    }
    room.rollWidthM = raw.rollWidthM;
  }
  if (raw.rollLengthM !== undefined) {
    if (!isFinitePositive(raw.rollLengthM) || raw.rollLengthM < CUTTING_LIMITS.MIN_ROLL_LENGTH_M || raw.rollLengthM > CUTTING_LIMITS.MAX_ROLL_LENGTH_M) {
      return null;
    }
    room.rollLengthM = raw.rollLengthM;
  }
  if (raw.patternRepeatM !== undefined) {
    if (!isFiniteNonNegative(raw.patternRepeatM) || raw.patternRepeatM > CUTTING_LIMITS.MAX_PATTERN_REPEAT_M) return null;
    room.patternRepeatM = raw.patternRepeatM;
  }
  if (raw.patternStartOffsetM !== undefined) {
    if (!isFiniteNonNegative(raw.patternStartOffsetM) || raw.patternStartOffsetM > CUTTING_LIMITS.MAX_PATTERN_REPEAT_M) {
      return null;
    }
    room.patternStartOffsetM = raw.patternStartOffsetM;
  }
  if (raw.cuttingAllowanceM !== undefined) {
    if (!isFiniteNonNegative(raw.cuttingAllowanceM) || raw.cuttingAllowanceM > CUTTING_LIMITS.MAX_CUTTING_ALLOWANCE_M) {
      return null;
    }
    room.cuttingAllowanceM = raw.cuttingAllowanceM;
  }
  if (raw.materialPricePerM2 !== undefined) {
    if (!isFiniteNonNegative(raw.materialPricePerM2)) return null;
    room.materialPricePerM2 = raw.materialPricePerM2;
  }
  if (raw.lotNumber !== undefined) {
    if (!isSafeString(raw.lotNumber, 80)) return null;
    room.lotNumber = raw.lotNumber;
  }
  if (raw.allowAutoRotate !== undefined) {
    if (typeof raw.allowAutoRotate !== 'boolean') return null;
    room.allowAutoRotate = raw.allowAutoRotate;
  }
  if (raw.allowSeams !== undefined) {
    if (typeof raw.allowSeams !== 'boolean') return null;
    room.allowSeams = raw.allowSeams;
  }
  if (raw.isPlainCarpet !== undefined) {
    if (typeof raw.isPlainCarpet !== 'boolean') return null;
    room.isPlainCarpet = raw.isPlainCarpet;
  }
  if (raw.pricingMode !== undefined) {
    if (!VALID_RUG_PRICING_MODES.includes(raw.pricingMode as RugPricingMode)) return null;
    room.pricingMode = raw.pricingMode as RugPricingMode;
  }
  if (raw.piecePrice !== undefined) {
    if (!isFiniteNonNegative(raw.piecePrice)) return null;
    room.piecePrice = raw.piecePrice;
  }
  if (raw.referenceRoomLengthM !== undefined) {
    if (!isFinitePositive(raw.referenceRoomLengthM)) return null;
    room.referenceRoomLengthM = raw.referenceRoomLengthM;
  }
  if (raw.referenceRoomWidthM !== undefined) {
    if (!isFinitePositive(raw.referenceRoomWidthM)) return null;
    room.referenceRoomWidthM = raw.referenceRoomWidthM;
  }
  if (raw.referenceRoomAreaM2 !== undefined) {
    if (!isFinitePositive(raw.referenceRoomAreaM2)) return null;
    room.referenceRoomAreaM2 = raw.referenceRoomAreaM2;
  }
  if (raw.coveredUnionAreaM2 !== undefined) {
    if (!isFiniteNonNegative(raw.coveredUnionAreaM2)) return null;
    room.coveredUnionAreaM2 = raw.coveredUnionAreaM2;
  }
  if (raw.sourceRugIds !== undefined) {
    if (!Array.isArray(raw.sourceRugIds) || raw.sourceRugIds.length > 500) return null;
    const ids: string[] = [];
    for (const sid of raw.sourceRugIds) {
      if (!isSafeString(sid, 120) || !sid) return null;
      ids.push(sid);
    }
    room.sourceRugIds = ids;
  }

  return room;
}

export function validateCatalogObj(raw: unknown): CatalogItem | null {
  if (!isObject(raw)) return null;
  const id = isSafeString(raw.id, 120) && raw.id ? raw.id : null;
  const name = isSafeString(raw.name, 200) && raw.name.trim() ? raw.name.trim() : null;
  const pricePerM2 =
    typeof raw.pricePerM2 === 'number' ? raw.pricePerM2 : typeof raw.price === 'number' ? raw.price : NaN;
  const rollWidthM =
    typeof raw.rollWidthM === 'number' ? raw.rollWidthM : typeof raw.rollWidth === 'number' ? raw.rollWidth : NaN;
  const rollLengthM = typeof raw.rollLengthM === 'number' ? raw.rollLengthM : 25;

  const patternRepeatM = raw.patternRepeatM === undefined ? 0 : Number(raw.patternRepeatM);
  if (
    !id ||
    !name ||
    !isFiniteNonNegative(pricePerM2) ||
    !validateRollConfig({ rollWidthM, rollLengthM, patternRepeatM, cuttingAllowanceM: 0 }).ok
  ) {
    return null;
  }

  let imageUrl = '';
  if (raw.imageUrl !== undefined) {
    if (!isAllowedImageSource(raw.imageUrl, { allowEmpty: true })) return null;
    imageUrl = raw.imageUrl;
  } else if (raw.image !== undefined) {
    if (!isAllowedImageSource(raw.image, { allowEmpty: true })) return null;
    imageUrl = raw.image;
  }

  let textureUrl = imageUrl;
  if (raw.textureUrl !== undefined) {
    if (!isAllowedImageSource(raw.textureUrl, { allowEmpty: true })) return null;
    textureUrl = raw.textureUrl;
  }

  if (raw.pileDirection !== undefined && !VALID_PILE_DIRECTIONS.includes(raw.pileDirection as PileDirection)) {
    return null;
  }

  const catStr = String(raw.category ?? 'سجاد');
  const category: CatalogItem['category'] = catStr.includes('باركيه')
    ? 'باركيه'
    : catStr.includes('فينيل')
      ? 'فينيل'
      : catStr.includes('عشب')
        ? 'عشب صناعي'
        : catStr === 'موكيت سادة' || catStr.includes('سادة')
          ? 'موكيت سادة'
          : catStr.includes('موكيت')
            ? 'موكيت'
            : 'سجاد';

  const item: CatalogItem = {
    id,
    sku: isSafeString(raw.sku, 80) ? raw.sku : '',
    name,
    collection: isSafeString(raw.collection, 120) ? raw.collection : 'عام',
    color: isSafeString(raw.color, 120) ? raw.color : '-',
    category,
    pricePerM2,
    rollWidthM,
    rollLengthM,
    patternRepeatM,
    pileDirection: (raw.pileDirection as PileDirection | undefined) ?? 'directional',
    specs: isSafeString(raw.specs, 600) ? raw.specs : '',
    imageUrl,
    textureUrl,
    isSeed: typeof raw.isSeed === 'boolean' ? raw.isSeed : undefined,
    createdAt: isSafeString(raw.createdAt, 60) ? raw.createdAt : new Date().toISOString(),
  };
  if (raw.flooringSystem !== undefined) {
    if (!VALID_FLOORING_SYSTEMS.includes(raw.flooringSystem as FlooringSystem)) return null;
    item.flooringSystem = raw.flooringSystem as FlooringSystem;
  }
  if (raw.tileWidthCm !== undefined) {
    if (!isFinitePositive(raw.tileWidthCm) || raw.tileWidthCm < 5 || raw.tileWidthCm > 300) return null;
    item.tileWidthCm = raw.tileWidthCm;
  }
  if (raw.tileLengthCm !== undefined) {
    if (!isFinitePositive(raw.tileLengthCm) || raw.tileLengthCm < 5 || raw.tileLengthCm > 300) return null;
    item.tileLengthCm = raw.tileLengthCm;
  }
  if (raw.piecesPerBox !== undefined) {
    if (!isFinitePositive(raw.piecesPerBox) || !Number.isInteger(raw.piecesPerBox) || raw.piecesPerBox > 500) return null;
    item.piecesPerBox = raw.piecesPerBox;
  }
  if (raw.boxCoverageM2 !== undefined) {
    if (!isFinitePositive(raw.boxCoverageM2)) return null;
    const tw = item.tileWidthCm ?? 50;
    const tl = item.tileLengthCm ?? 50;
    const ppb = item.piecesPerBox ?? 20;
    const expected = (tw / 100) * (tl / 100) * ppb;
    const tol = Math.max(0.01, expected * 0.02);
    if (Math.abs(raw.boxCoverageM2 - expected) > tol) return null;
    item.boxCoverageM2 = raw.boxCoverageM2;
  }
  if (raw.defaultTilePattern !== undefined) {
    if (!VALID_TILE_PATTERNS.includes(raw.defaultTilePattern as TilePattern)) return null;
    item.defaultTilePattern = raw.defaultTilePattern as TilePattern;
  }
  if (raw.defaultRowWidthM !== undefined) {
    if (!isFinitePositive(raw.defaultRowWidthM) || raw.defaultRowWidthM < 0.9 || raw.defaultRowWidthM > 2.0) return null;
    item.defaultRowWidthM = raw.defaultRowWidthM;
  }
  if (raw.defaultFinishingRatePerM !== undefined) {
    if (!isFiniteNonNegative(raw.defaultFinishingRatePerM)) return null;
    item.defaultFinishingRatePerM = raw.defaultFinishingRatePerM;
  }
  if (raw.pricingMode !== undefined) {
    if (!VALID_RUG_PRICING_MODES.includes(raw.pricingMode as RugPricingMode)) return null;
    item.pricingMode = raw.pricingMode as RugPricingMode;
  }
  if (raw.piecePrice !== undefined) {
    if (!isFiniteNonNegative(raw.piecePrice)) return null;
    item.piecePrice = raw.piecePrice;
  }
  if (raw.defaultRugLengthM !== undefined) {
    if (!isFinitePositive(raw.defaultRugLengthM)) return null;
    item.defaultRugLengthM = raw.defaultRugLengthM;
  }
  if (raw.defaultRugWidthM !== undefined) {
    if (!isFinitePositive(raw.defaultRugWidthM)) return null;
    item.defaultRugWidthM = raw.defaultRugWidthM;
  }
  if (raw.defaultRugShape !== undefined) {
    if (!VALID_RUG_SHAPES.includes(raw.defaultRugShape as AreaRugShape)) return null;
    item.defaultRugShape = raw.defaultRugShape as AreaRugShape;
  }
  if (raw.isPlainCarpet !== undefined) {
    if (typeof raw.isPlainCarpet !== 'boolean') return null;
    item.isPlainCarpet = raw.isPlainCarpet;
  }
  if (raw.colorCode !== undefined) {
    if (!isSafeString(raw.colorCode, 80)) return null;
    item.colorCode = raw.colorCode;
  }
  if (raw.yarnType !== undefined) {
    if (!isSafeString(raw.yarnType, 120)) return null;
    item.yarnType = raw.yarnType;
  }
  if (raw.pileType !== undefined) {
    if (!isSafeString(raw.pileType, 120)) return null;
    item.pileType = raw.pileType;
  }
  if (raw.pileHeightMm !== undefined) {
    if (!isFiniteNonNegative(raw.pileHeightMm) || raw.pileHeightMm > 80) return null;
    item.pileHeightMm = raw.pileHeightMm;
  }
  if (raw.totalThicknessMm !== undefined) {
    if (!isFiniteNonNegative(raw.totalThicknessMm) || raw.totalThicknessMm > 100) return null;
    item.totalThicknessMm = raw.totalThicknessMm;
  }
  if (raw.colorRecipe !== undefined) {
    const recipe = validatePaletteSwatches(raw.colorRecipe);
    if (!recipe) return null;
    item.colorRecipe = recipe;
  }
  if (raw.installPricePerM2 !== undefined) {
    if (!isFiniteNonNegative(raw.installPricePerM2)) return null;
    item.installPricePerM2 = raw.installPricePerM2;
  }
  if (raw.underlayPricePerM2 !== undefined) {
    if (!isFiniteNonNegative(raw.underlayPricePerM2)) return null;
    item.underlayPricePerM2 = raw.underlayPricePerM2;
  }
  return item;
}

export function validateScheduleObj(raw: unknown): ScheduleRecord | null {
  if (!isObject(raw)) return null;
  const id = isSafeString(raw.id, 120) && raw.id ? raw.id : null;
  const clientName =
    isSafeString(raw.clientName, 200) && raw.clientName.trim()
      ? raw.clientName.trim()
      : isSafeString(raw.client, 200) && raw.client.trim()
        ? raw.client.trim()
        : null;
  const installDate =
    isSafeString(raw.installDate, 40) && raw.installDate
      ? raw.installDate
      : isSafeString(raw.date, 40) && raw.date
        ? raw.date
        : null;

  if (!id || !clientName || !installDate) return null;

  const wRaw = Number(raw.warrantyYears ?? raw.warranty ?? 5);
  const warrantyYears = Number.isFinite(wRaw) && wRaw >= 0 && wRaw <= 50 ? wRaw : 5;

  return {
    id,
    projectId: isSafeString(raw.projectId, 120) ? raw.projectId : null,
    projectName: isSafeString(raw.projectName, 200) ? raw.projectName : 'مشروع مستورد',
    clientName,
    clientPhone: isSafeString(raw.clientPhone ?? raw.phone, 40) ? String(raw.clientPhone ?? raw.phone) : '',
    address: isSafeString(raw.address, 400) ? raw.address : '',
    installDate,
    installTime: isSafeString(raw.installTime, 20) ? raw.installTime : '10:00',
    teamName: isSafeString(raw.teamName ?? raw.team, 120) ? String(raw.teamName ?? raw.team) : 'Team A',
    warrantyYears,
    warrantyTerms: isSafeString(raw.warrantyTerms, 1000) ? raw.warrantyTerms : 'ضمان قياسي على عيوب التصنيع والتركيب.',
    status:
      raw.status === 'في الموقع' || raw.status === 'مكتمل' || raw.status === 'مؤجل' ? raw.status : 'مجدول',
    createdAt: isSafeString(raw.createdAt, 60) ? raw.createdAt : new Date().toISOString(),
  };
}

function validateGalleryCropRect(raw: unknown): GalleryCropRect | null {
  if (!isObject(raw)) return null;
  if (!isFiniteNumber(raw.x) || !isFiniteNumber(raw.y) || !isFiniteNumber(raw.width) || !isFiniteNumber(raw.height)) {
    return null;
  }
  if (raw.x < 0 || raw.y < 0 || raw.width <= 0.01 || raw.height <= 0.01) return null;
  if (raw.x + raw.width > 1.0001 || raw.y + raw.height > 1.0001) return null;
  return {
    x: raw.x,
    y: raw.y,
    width: Math.min(1 - raw.x, raw.width),
    height: Math.min(1 - raw.y, raw.height),
  };
}

function validateRollGalleryItem(raw: unknown): RollGalleryItem | null {
  if (!isObject(raw)) return null;
  if (!isSafeString(raw.id, 120) || !raw.id) return null;
  if (!isSafeString(raw.name, 200)) return null;
  const catalogItemId =
    raw.catalogItemId === null
      ? null
      : isSafeString(raw.catalogItemId, 120) && raw.catalogItemId
        ? raw.catalogItemId
        : undefined;
  if (catalogItemId === undefined) return null;
  if (!isAllowedImageSource(raw.imageUrl, { allowEmpty: false })) return null;
  if (!isFiniteNumber(raw.heightM) || raw.heightM < GALLERY_LIMITS.MIN_HEIGHT_M || raw.heightM > GALLERY_LIMITS.MAX_HEIGHT_M) {
    return null;
  }
  if (!isFiniteNumber(raw.diameterCm) || raw.diameterCm < GALLERY_LIMITS.MIN_DIAMETER_CM || raw.diameterCm > GALLERY_LIMITS.MAX_DIAMETER_CM) {
    return null;
  }
  if (!VALID_GALLERY_SCALE_MODES.includes(raw.scaleMode as GalleryScaleMode)) return null;
  if (!isFiniteNumber(raw.repeatWidthCm) || raw.repeatWidthCm < GALLERY_LIMITS.MIN_REPEAT_CM || raw.repeatWidthCm > GALLERY_LIMITS.MAX_REPEAT_CM) {
    return null;
  }
  if (!isFiniteNumber(raw.repeatLengthCm) || raw.repeatLengthCm < GALLERY_LIMITS.MIN_REPEAT_CM || raw.repeatLengthCm > GALLERY_LIMITS.MAX_REPEAT_CM) {
    return null;
  }
  if (
    !isFiniteNumber(raw.repeatCountVertical) ||
    raw.repeatCountVertical < GALLERY_LIMITS.MIN_REPEAT_COUNT ||
    raw.repeatCountVertical > GALLERY_LIMITS.MAX_REPEAT_COUNT
  ) {
    return null;
  }
  if (typeof raw.aspectLocked !== 'boolean') return null;
  if (!VALID_GALLERY_ORIENTATIONS.includes(raw.orientationDeg as GalleryPatternOrientation)) return null;
  if (!isFiniteNumber(raw.wrapStartAngleDeg) || Math.abs(raw.wrapStartAngleDeg) > 720) return null;
  if (typeof raw.isSeamless !== 'boolean') return null;

  let cropRect: GalleryCropRect | undefined;
  if (raw.cropRect !== undefined) {
    const validatedCrop = validateGalleryCropRect(raw.cropRect);
    if (!validatedCrop) return null;
    cropRect = validatedCrop;
  }

  if (raw.isPlainCarpet !== undefined && typeof raw.isPlainCarpet !== 'boolean') return null;
  if (
    raw.plainCarpetScale !== undefined &&
    (!isFinitePositive(raw.plainCarpetScale) || raw.plainCarpetScale < 0.25 || raw.plainCarpetScale > 4)
  ) {
    return null;
  }

  if (raw.sku !== undefined && !isSafeString(raw.sku, 80)) return null;
  if (raw.colorCode !== undefined && !isSafeString(raw.colorCode, 80)) return null;
  if (raw.verticalOffset !== undefined && (!isFiniteNumber(raw.verticalOffset) || Math.abs(raw.verticalOffset) > 10)) return null;
  if (raw.pileIntensity !== undefined && (!isFiniteNumber(raw.pileIntensity) || raw.pileIntensity < 0 || raw.pileIntensity > 2)) return null;
  if (raw.edgeShadeIntensity !== undefined && (!isFiniteNumber(raw.edgeShadeIntensity) || raw.edgeShadeIntensity < 0 || raw.edgeShadeIntensity > 2)) return null;
  if (raw.detailSharpness !== undefined && (!isFiniteNumber(raw.detailSharpness) || raw.detailSharpness < 0 || raw.detailSharpness > 2)) return null;

  return {
    id: raw.id,
    name: raw.name,
    catalogItemId,
    imageUrl: raw.imageUrl,
    heightM: raw.heightM,
    diameterCm: raw.diameterCm,
    scaleMode: raw.scaleMode as GalleryScaleMode,
    repeatWidthCm: raw.repeatWidthCm,
    repeatLengthCm: raw.repeatLengthCm,
    repeatCountVertical: raw.repeatCountVertical,
    aspectLocked: raw.aspectLocked,
    orientationDeg: raw.orientationDeg as GalleryPatternOrientation,
    wrapStartAngleDeg: raw.wrapStartAngleDeg,
    isSeamless: raw.isSeamless,
    ...(cropRect ? { cropRect } : {}),
    ...(raw.isPlainCarpet !== undefined ? { isPlainCarpet: raw.isPlainCarpet } : {}),
    ...(raw.plainCarpetScale !== undefined ? { plainCarpetScale: raw.plainCarpetScale } : {}),
    ...(typeof raw.sku === 'string' ? { sku: raw.sku } : {}),
    ...(typeof raw.colorCode === 'string' ? { colorCode: raw.colorCode } : {}),
    ...(isFiniteNumber(raw.verticalOffset) ? { verticalOffset: raw.verticalOffset } : {}),
    ...(isFiniteNumber(raw.pileIntensity) ? { pileIntensity: raw.pileIntensity } : {}),
    ...(isFiniteNumber(raw.edgeShadeIntensity) ? { edgeShadeIntensity: raw.edgeShadeIntensity } : {}),
    ...(isFiniteNumber(raw.detailSharpness) ? { detailSharpness: raw.detailSharpness } : {}),
  };
}

function validateGalleryLightingConfig(raw: unknown): GalleryLightingConfig | null {
  if (!isObject(raw)) return null;
  if (!VALID_GALLERY_DISPLAY_MODES.includes(raw.displayMode as GalleryDisplayMode)) return null;
  if (!isFiniteNumber(raw.exposure) || raw.exposure < 0.4 || raw.exposure > 2) return null;
  if (!isFiniteNumber(raw.ambientIntensity) || raw.ambientIntensity < 0 || raw.ambientIntensity > 2) return null;
  if (!isFiniteNumber(raw.directIntensity) || raw.directIntensity < 0 || raw.directIntensity > 3) return null;
  if (!isFiniteNumber(raw.envIntensity) || raw.envIntensity < 0 || raw.envIntensity > 2) return null;
  if (!isFiniteNumber(raw.temperatureK) || raw.temperatureK < 2500 || raw.temperatureK > 9000) return null;
  if (!isFiniteNumber(raw.contrast) || raw.contrast < 0.5 || raw.contrast > 2) return null;
  if (typeof raw.preserveOriginalColor !== 'boolean') return null;
  return {
    displayMode: raw.displayMode as GalleryDisplayMode,
    exposure: raw.exposure,
    ambientIntensity: raw.ambientIntensity,
    directIntensity: raw.directIntensity,
    envIntensity: raw.envIntensity,
    temperatureK: raw.temperatureK,
    contrast: raw.contrast,
    preserveOriginalColor: raw.preserveOriginalColor,
  };
}

function validateGalleryCustomCamera(raw: unknown): GalleryCustomCamera | null {
  if (!isObject(raw)) return null;
  if (
    !Array.isArray(raw.position) ||
    raw.position.length !== 3 ||
    !raw.position.every(isFiniteNumber)
  ) return null;
  if (
    !Array.isArray(raw.target) ||
    raw.target.length !== 3 ||
    !raw.target.every(isFiniteNumber)
  ) return null;
  if (!isFiniteNumber(raw.fov) || raw.fov < 12 || raw.fov > 95) return null;
  return {
    position: [raw.position[0], raw.position[1], raw.position[2]],
    target: [raw.target[0], raw.target[1], raw.target[2]],
    fov: raw.fov,
  };
}

export function validateRollGalleryState(raw: unknown): RollGalleryState | null {
  if (!isObject(raw)) return null;
  if (!isSafeString(raw.collectionName, 200)) return null;
  if (!VALID_GALLERY_TEMPLATES.includes(raw.template as GalleryTemplate)) return null;
  if (
    !isFiniteNumber(raw.spacingCm) ||
    raw.spacingCm < GALLERY_LIMITS.MIN_SPACING_CM ||
    raw.spacingCm > GALLERY_LIMITS.MAX_SPACING_CM
  ) {
    return null;
  }
  if (typeof raw.showCollectionTitle !== 'boolean') return null;
  if (typeof raw.showHeightIndicator !== 'boolean') return null;
  if (typeof raw.showMaterialNames !== 'boolean') return null;
  if (raw.showSideDecorRolls !== undefined && typeof raw.showSideDecorRolls !== 'boolean') return null;
  if (raw.neutralLighting !== undefined && typeof raw.neutralLighting !== 'boolean') return null;
  if (raw.carpetFloorFromSelectedRoll !== undefined && typeof raw.carpetFloorFromSelectedRoll !== 'boolean') return null;
  if (raw.floorMode !== undefined && !VALID_GALLERY_FLOOR_MODES.includes(raw.floorMode as GalleryFloorMode)) return null;
  if (raw.floorRotationDeg !== undefined && !VALID_GALLERY_ORIENTATIONS.includes(raw.floorRotationDeg as GalleryPatternOrientation)) return null;
  if (raw.displayMode !== undefined && !VALID_GALLERY_DISPLAY_MODES.includes(raw.displayMode as GalleryDisplayMode)) return null;
  let lighting: GalleryLightingConfig | undefined;
  if (raw.lighting !== undefined) {
    const validLight = validateGalleryLightingConfig(raw.lighting);
    if (!validLight) return null;
    lighting = validLight;
  }
  if (raw.sideDecorCount !== undefined && (!isFiniteNumber(raw.sideDecorCount) || raw.sideDecorCount < 0 || raw.sideDecorCount > 5)) return null;
  if (raw.sideDecorLightIntensity !== undefined && (!isFiniteNumber(raw.sideDecorLightIntensity) || raw.sideDecorLightIntensity < 0 || raw.sideDecorLightIntensity > 2)) return null;
  if (raw.sideDecorPaletteMode !== undefined && !VALID_GALLERY_SIDE_PALETTES.includes(raw.sideDecorPaletteMode as GallerySideDecorPaletteMode)) return null;
  if (raw.qualityPreset !== undefined && !VALID_GALLERY_QUALITY_PRESETS.includes(raw.qualityPreset as GalleryQualityPreset)) return null;
  if (raw.labelMode !== undefined && !VALID_GALLERY_LABEL_MODES.includes(raw.labelMode as GalleryLabelMode)) return null;
  let customCamera: GalleryCustomCamera | undefined;
  if (raw.customCamera !== undefined) {
    const validCam = validateGalleryCustomCamera(raw.customCamera);
    if (!validCam) return null;
    customCamera = validCam;
  }
  if (raw.cameraFovDeg !== undefined && (!isFiniteNumber(raw.cameraFovDeg) || raw.cameraFovDeg < 18 || raw.cameraFovDeg > 70)) return null;

  const selectedRollId =
    raw.selectedRollId === null
      ? null
      : isSafeString(raw.selectedRollId, 120) && raw.selectedRollId
        ? raw.selectedRollId
        : undefined;
  if (selectedRollId === undefined) return null;
  if (!Array.isArray(raw.rolls) || raw.rolls.length > GALLERY_LIMITS.MAX_ROLLS) return null;
  const rolls: RollGalleryItem[] = [];
  for (const item of raw.rolls) {
    const valid = validateRollGalleryItem(item);
    if (!valid) return null;
    rolls.push(valid);
  }
  if (!isSafeString(raw.updatedAt, 60) || !raw.updatedAt) return null;

  return {
    collectionName: raw.collectionName,
    template: raw.template as GalleryTemplate,
    spacingCm: raw.spacingCm,
    showCollectionTitle: raw.showCollectionTitle,
    showHeightIndicator: raw.showHeightIndicator,
    showMaterialNames: raw.showMaterialNames,
    ...(raw.showSideDecorRolls !== undefined ? { showSideDecorRolls: raw.showSideDecorRolls } : {}),
    ...(raw.neutralLighting !== undefined ? { neutralLighting: raw.neutralLighting } : {}),
    ...(raw.carpetFloorFromSelectedRoll !== undefined
      ? { carpetFloorFromSelectedRoll: raw.carpetFloorFromSelectedRoll }
      : {}),
    ...(raw.floorMode !== undefined ? { floorMode: raw.floorMode as GalleryFloorMode } : {}),
    ...(raw.floorRotationDeg !== undefined ? { floorRotationDeg: raw.floorRotationDeg as GalleryPatternOrientation } : {}),
    ...(raw.displayMode !== undefined ? { displayMode: raw.displayMode as GalleryDisplayMode } : {}),
    ...(lighting ? { lighting } : {}),
    ...(isFiniteNumber(raw.sideDecorCount) ? { sideDecorCount: raw.sideDecorCount } : {}),
    ...(isFiniteNumber(raw.sideDecorLightIntensity) ? { sideDecorLightIntensity: raw.sideDecorLightIntensity } : {}),
    ...(raw.sideDecorPaletteMode !== undefined ? { sideDecorPaletteMode: raw.sideDecorPaletteMode as GallerySideDecorPaletteMode } : {}),
    ...(raw.qualityPreset !== undefined ? { qualityPreset: raw.qualityPreset as GalleryQualityPreset } : {}),
    ...(raw.labelMode !== undefined ? { labelMode: raw.labelMode as GalleryLabelMode } : {}),
    ...(customCamera ? { customCamera } : {}),
    ...(isFiniteNumber(raw.cameraFovDeg) ? { cameraFovDeg: raw.cameraFovDeg } : {}),
    selectedRollId,
    rolls,
    updatedAt: raw.updatedAt,
  };
}

export function validateProjectObj(raw: unknown): ProjectRecord | null {
  if (!isObject(raw)) return null;
  const id = isSafeString(raw.id, 120) && raw.id ? raw.id : null;
  const name = isSafeString(raw.name, 200) && raw.name.trim() ? raw.name.trim() : null;
  if (!id || !name || !isObject(raw.config) || !Array.isArray(raw.rooms)) return null;

  const cfg = raw.config;
  const rollWidthM = Number(cfg.rollWidthM);
  const rollLengthM = Number(cfg.rollLengthM);
  const patternRepeatM = cfg.patternRepeatM === undefined ? 0 : Number(cfg.patternRepeatM);
  const cuttingAllowanceM = cfg.cuttingAllowanceM === undefined ? 0 : Number(cfg.cuttingAllowanceM);
  const materialPricePerM2 = Number(cfg.materialPricePerM2);
  const underlayPricePerM2 = Number(cfg.underlayPricePerM2);
  const installPricePerM2 = Number(cfg.installPricePerM2);
  const transportCost = Number(cfg.transportCost);
  const discountAmount = Number(cfg.discountAmount);
  const vatRatePct = Number(cfg.vatRatePct);

  if (
    !validateRollConfig({ rollWidthM, rollLengthM, patternRepeatM, cuttingAllowanceM }).ok ||
    raw.rooms.length > CUTTING_LIMITS.MAX_ROOMS_PER_PROJECT ||
    !isFiniteNonNegative(materialPricePerM2) ||
    !isFiniteNonNegative(underlayPricePerM2) ||
    !isFiniteNonNegative(installPricePerM2) ||
    !isFiniteNonNegative(transportCost) ||
    !isFiniteNonNegative(discountAmount) ||
    !isFiniteNonNegative(vatRatePct) ||
    vatRatePct > 100
  ) {
    return null;
  }

  if (cfg.allowSeams !== undefined && typeof cfg.allowSeams !== 'boolean') {
    return null;
  }

  let previewImageUrl: string | null = null;
  if (raw.previewImageUrl !== undefined && raw.previewImageUrl !== null) {
    if (!isAllowedImageSource(raw.previewImageUrl, { allowEmpty: false })) {
      return null;
    }
    previewImageUrl = raw.previewImageUrl;
  }

  const rooms: RoomInput[] = [];
  for (const r of raw.rooms) {
    const valid = validateRoomObj(r);
    if (!valid) return null;
    rooms.push(valid);
  }

  const pieceStatuses: Record<string, PieceStatus> = {};
  if (isObject(raw.pieceStatuses)) {
    for (const [k, v] of Object.entries(raw.pieceStatuses)) {
      if (isSafeString(k, 200) && VALID_PIECE_STATUSES.includes(v as PieceStatus)) {
        pieceStatuses[k] = v as PieceStatus;
      }
    }
  }

  const pieceFingerprints: Record<string, string> = {};
  if (raw.pieceFingerprints !== undefined) {
    if (!isObject(raw.pieceFingerprints)) return null;
    for (const [k, v] of Object.entries(raw.pieceFingerprints)) {
      if (!isSafeString(k, 200) || !isSafeString(v, 300)) return null;
      pieceFingerprints[k] = v;
    }
  }

  // Strict validation of all defined optional project config fields (never silently discard corrupt values)
  if (cfg.flooringSystem !== undefined && !VALID_FLOORING_SYSTEMS.includes(cfg.flooringSystem as FlooringSystem)) {
    return null;
  }
  if (cfg.tileWidthCm !== undefined && (!isFinitePositive(cfg.tileWidthCm) || cfg.tileWidthCm < 5 || cfg.tileWidthCm > 300)) {
    return null;
  }
  if (cfg.tileLengthCm !== undefined && (!isFinitePositive(cfg.tileLengthCm) || cfg.tileLengthCm < 5 || cfg.tileLengthCm > 300)) {
    return null;
  }
  if (
    cfg.piecesPerBox !== undefined &&
    (!isFinitePositive(cfg.piecesPerBox) || !Number.isInteger(cfg.piecesPerBox) || cfg.piecesPerBox > 500)
  ) {
    return null;
  }
  if (cfg.boxCoverageM2 !== undefined) {
    if (!isFinitePositive(cfg.boxCoverageM2)) return null;
    const tw = typeof cfg.tileWidthCm === 'number' ? cfg.tileWidthCm : 50;
    const tl = typeof cfg.tileLengthCm === 'number' ? cfg.tileLengthCm : 50;
    const ppb = typeof cfg.piecesPerBox === 'number' ? cfg.piecesPerBox : 20;
    const expected = (tw / 100) * (tl / 100) * ppb;
    const tol = Math.max(0.01, expected * 0.02);
    if (Math.abs(cfg.boxCoverageM2 - expected) > tol) return null;
  }
  if (cfg.tilePattern !== undefined && !VALID_TILE_PATTERNS.includes(cfg.tilePattern as TilePattern)) {
    return null;
  }
  if (
    cfg.tileWasteOverridePct !== undefined &&
    (!isFiniteNonNegative(cfg.tileWasteOverridePct) || cfg.tileWasteOverridePct > 50)
  ) {
    return null;
  }
  if (
    cfg.mosqueRowWidthM !== undefined &&
    (!isFinitePositive(cfg.mosqueRowWidthM) || cfg.mosqueRowWidthM < 0.9 || cfg.mosqueRowWidthM > 2.0)
  ) {
    return null;
  }
  if (cfg.qiblaAngleDeg !== undefined && (!isFiniteNumber(cfg.qiblaAngleDeg) || Math.abs(cfg.qiblaAngleDeg) > 90)) {
    return null;
  }
  if (cfg.rugFinishingType !== undefined && !VALID_RUG_FINISHINGS.includes(cfg.rugFinishingType as RugFinishingType)) {
    return null;
  }
  if (cfg.rugFinishingRatePerM !== undefined && !isFiniteNonNegative(cfg.rugFinishingRatePerM)) {
    return null;
  }
  if (cfg.skirtingLinearM !== undefined && !isFiniteNonNegative(cfg.skirtingLinearM)) {
    return null;
  }
  if (cfg.skirtingRatePerM !== undefined && !isFiniteNonNegative(cfg.skirtingRatePerM)) {
    return null;
  }
  if (cfg.removalRatePerM2 !== undefined && !isFiniteNonNegative(cfg.removalRatePerM2)) {
    return null;
  }
  if (cfg.adhesiveRatePerM2 !== undefined && !isFiniteNonNegative(cfg.adhesiveRatePerM2)) {
    return null;
  }
  if (raw.validityDays !== undefined && (!isFinitePositive(raw.validityDays) || raw.validityDays > 365)) {
    return null;
  }

  if (cfg.isPlainCarpetMode !== undefined && typeof cfg.isPlainCarpetMode !== 'boolean') {
    return null;
  }
  if (cfg.unifyPileDirection !== undefined && typeof cfg.unifyPileDirection !== 'boolean') {
    return null;
  }

  return {
    id,
    name,
    clientName: isSafeString(raw.clientName, 200) ? raw.clientName : '',
    clientPhone: isSafeString(raw.clientPhone, 40) ? raw.clientPhone : '',
    status:
      raw.status === 'مُرسل للعميل' ||
      raw.status === 'معتمد' ||
      raw.status === 'قيد التنفيذ' ||
      raw.status === 'مكتمل'
        ? raw.status
        : 'مسودة',
    notes: isSafeString(raw.notes, 2000) ? raw.notes : '',
    quoteNumber: isSafeString(raw.quoteNumber, 60) ? raw.quoteNumber : undefined,
    validityDays: typeof raw.validityDays === 'number' ? Math.round(raw.validityDays) : undefined,
    paymentTerms: isSafeString(raw.paymentTerms, 300) ? raw.paymentTerms : undefined,
    config: {
      rollWidthM,
      rollLengthM,
      allowAutoRotate: Boolean(cfg.allowAutoRotate),
      ...(typeof cfg.allowSeams === 'boolean' ? { allowSeams: cfg.allowSeams } : {}),
      patternRepeatM,
      cuttingAllowanceM,
      materialPricePerM2,
      underlayPricePerM2,
      installPricePerM2,
      transportCost,
      discountAmount,
      vatRatePct,
      ...(cfg.flooringSystem !== undefined ? { flooringSystem: cfg.flooringSystem as FlooringSystem } : {}),
      ...(cfg.tileWidthCm !== undefined ? { tileWidthCm: cfg.tileWidthCm } : {}),
      ...(cfg.tileLengthCm !== undefined ? { tileLengthCm: cfg.tileLengthCm } : {}),
      ...(cfg.boxCoverageM2 !== undefined ? { boxCoverageM2: cfg.boxCoverageM2 } : {}),
      ...(cfg.piecesPerBox !== undefined ? { piecesPerBox: cfg.piecesPerBox } : {}),
      ...(cfg.tilePattern !== undefined ? { tilePattern: cfg.tilePattern as TilePattern } : {}),
      ...(cfg.tileWasteOverridePct !== undefined ? { tileWasteOverridePct: cfg.tileWasteOverridePct } : {}),
      ...(cfg.mosqueRowWidthM !== undefined ? { mosqueRowWidthM: cfg.mosqueRowWidthM } : {}),
      ...(cfg.qiblaAngleDeg !== undefined ? { qiblaAngleDeg: cfg.qiblaAngleDeg } : {}),
      ...(cfg.rugFinishingType !== undefined ? { rugFinishingType: cfg.rugFinishingType as RugFinishingType } : {}),
      ...(cfg.rugFinishingRatePerM !== undefined ? { rugFinishingRatePerM: cfg.rugFinishingRatePerM } : {}),
      ...(cfg.skirtingLinearM !== undefined ? { skirtingLinearM: cfg.skirtingLinearM } : {}),
      ...(cfg.skirtingRatePerM !== undefined ? { skirtingRatePerM: cfg.skirtingRatePerM } : {}),
      ...(cfg.removalRatePerM2 !== undefined ? { removalRatePerM2: cfg.removalRatePerM2 } : {}),
      ...(cfg.adhesiveRatePerM2 !== undefined ? { adhesiveRatePerM2: cfg.adhesiveRatePerM2 } : {}),
      ...(typeof cfg.isPlainCarpetMode === 'boolean' ? { isPlainCarpetMode: cfg.isPlainCarpetMode } : {}),
      ...(typeof cfg.unifyPileDirection === 'boolean' ? { unifyPileDirection: cfg.unifyPileDirection } : {}),
    },
    rooms,
    pieceStatuses,
    ...(raw.pieceFingerprints !== undefined ? { pieceFingerprints } : {}),
    previewImageUrl,
    linkedStudioSceneId: isSafeString(raw.linkedStudioSceneId, 120) ? raw.linkedStudioSceneId : undefined,
    createdAt: isSafeString(raw.createdAt, 60) ? raw.createdAt : new Date().toISOString(),
    updatedAt: isSafeString(raw.updatedAt, 60) ? raw.updatedAt : new Date().toISOString(),
  };
}

export function validateCustomSceneObj(raw: unknown): RoomScene | null {
  if (!isObject(raw)) return null;
  if (!isSafeString(raw.id, 120) || !raw.id) return null;
  if (!isSafeString(raw.name, 200) || !raw.name.trim()) return null;
  if (!isAllowedImageSource(raw.imageUrl, { allowEmpty: false })) return null;
  if (!Array.isArray(raw.floorPoly) || raw.floorPoly.length < 3 || raw.floorPoly.length > MAX_POLY_POINTS) return null;
  if (!Array.isArray(raw.perspectiveQuad) || raw.perspectiveQuad.length !== 4) return null;

  if (!raw.floorPoly.every(isValidPoint) || !isSimplePolygon(raw.floorPoly)) return null;
  if (!raw.perspectiveQuad.every(isValidPoint) || !isValidQuad(raw.perspectiveQuad)) return null;

  let thumbUrl = raw.imageUrl;
  if (raw.thumbUrl !== undefined) {
    if (!isAllowedImageSource(raw.thumbUrl, { allowEmpty: false })) return null;
    thumbUrl = raw.thumbUrl;
  }

  let maskUrl: string | undefined;
  if (raw.maskUrl !== undefined && raw.maskUrl !== null) {
    if (!isAllowedImageSource(raw.maskUrl, { allowEmpty: false, requireAlphaCapable: true })) return null;
    maskUrl = raw.maskUrl;
  }

  return {
    id: raw.id,
    name: raw.name.trim(),
    category: isSafeString(raw.category, 80) ? raw.category : 'مشاهد مخصصة',
    imageUrl: raw.imageUrl,
    thumbUrl,
    maskUrl,
    isCustom: true,
    defaultLengthM: isFinitePositive(raw.defaultLengthM) ? raw.defaultLengthM : 6,
    defaultWidthM: isFinitePositive(raw.defaultWidthM) ? raw.defaultWidthM : 4,
    floorPoly: raw.floorPoly.map((p) => ({ x: p.x, y: p.y })),
    perspectiveQuad: raw.perspectiveQuad.map((p) => ({ x: p.x, y: p.y })) as RoomScene['perspectiveQuad'],
    createdAt: isSafeString(raw.createdAt, 60) ? raw.createdAt : new Date().toISOString(),
  };
}

/**
 * Strictly validates JSON backups (v2 full envelope or legacy V2 HTML export).
 * Never mutates app state on invalid input.
 */
export function parseAndValidateBackup(jsonText: string): ParsedBackupResult {
  const maxMb = Math.round(MAX_BACKUP_BYTES / 1024 / 1024);
  if (estimateUtf8Bytes(jsonText) > MAX_BACKUP_BYTES) {
    return { ok: false, error: `حجم ملف النسخة الاحتياطية يتجاوز الحد المسموح به (${maxMb} MB).` };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'ملف JSON غير صالح أو تالف ولا يمكن قراءته. لم يتم تعديل بياناتك الحالية.' };
  }

  if (!isObject(parsed)) {
    return { ok: false, error: 'بنية النسخة الاحتياطية غير صالحة (المتوقع كائن JSON).' };
  }

  // Case 1: FloorPulse AI schemaVersion === 2
  if (parsed.schemaVersion === 2 && isObject(parsed.data)) {
    const d = parsed.data;
    if (!Array.isArray(d.projects) || !Array.isArray(d.catalog) || !Array.isArray(d.schedules)) {
      return { ok: false, error: 'ملف النسخة الاحتياطية يفتقر إلى الجداول الأساسية المطلوبة (projects / catalog / schedules).' };
    }

    const projects: ProjectRecord[] = [];
    for (const p of d.projects) {
      const valid = validateProjectObj(p);
      if (!valid) {
        return {
          ok: false,
          error: 'يحتوي ملف النسخة على بيانات مشروع غير صالحة (أبعاد أو أسعار أو اتجاه وبرة أو مصدر صورة مرفوض). أُلغيت الاستعادة.',
        };
      }
      projects.push(valid);
    }

    const catalog: CatalogItem[] = [];
    for (const c of d.catalog) {
      const valid = validateCatalogObj(c);
      if (!valid) {
        return { ok: false, error: 'يحتوي ملف النسخة على صنف خامة غير صالح أو مصدر صورة غير مصرح به. أُلغيت الاستعادة لحماية البيانات.' };
      }
      catalog.push(valid);
    }

    const schedules: ScheduleRecord[] = [];
    for (const s of d.schedules) {
      const valid = validateScheduleObj(s);
      if (!valid) {
        return { ok: false, error: 'يحتوي ملف النسخة على سجل موعد تركيب غير صالح. أُلغيت الاستعادة.' };
      }
      schedules.push(valid);
    }

    const customScenes: RoomScene[] = [];
    if (d.customScenes !== undefined && !Array.isArray(d.customScenes)) {
      return { ok: false, error: 'حقل المشاهد المخصصة (customScenes) تالف أو غير صالح.' };
    }
    if (Array.isArray(d.customScenes)) {
      for (const sc of d.customScenes) {
        const valid = validateCustomSceneObj(sc);
        if (!valid) {
          return { ok: false, error: 'يحتوي ملف النسخة على مشهد مخصص تالف أو مصدر صورة غير مصرح به.' };
        }
        customScenes.push(valid);
      }
    }

    const studio = validateStudioState(d.studio);
    if (!studio) {
      return {
        ok: false,
        error: 'بيانات الاستوديو (studio) مفقودة أو تالفة أو تحتوي على مصادر صور غير صالحة. أُلغيت الاستعادة لحماية بياناتك الحالية.',
      };
    }

    const activeProjectId =
      isSafeString(d.activeProjectId, 120) && projects.some((p) => p.id === d.activeProjectId)
        ? d.activeProjectId
        : projects[0]?.id ?? null;

    // Gallery is optional for backward compatibility with older v2 backups.
    let gallery: RollGalleryState | undefined;
    if (d.gallery !== undefined) {
      const validGallery = validateRollGalleryState(d.gallery);
      if (!validGallery) {
        return {
          ok: false,
          error: 'بيانات معرض الرولات (gallery) غير صالحة أو تحتوي على صور غير مصرح بها. أُلغيت الاستعادة لحماية بياناتك الحالية.',
        };
      }
      gallery = validGallery;
    }

    return {
      ok: true,
      migratedFrom: null,
      envelope: {
        app: 'FloorPulse AI',
        schemaVersion: 2,
        exportedAt: isSafeString(parsed.exportedAt, 60) ? parsed.exportedAt : new Date().toISOString(),
        designer: 'عبدالله المخلافي',
        data: {
          projects,
          activeProjectId,
          catalog,
          customScenes,
          schedules,
          studio,
          ...(gallery ? { gallery } : {}),
        },
      },
    };
  }

  // Case 2: Legacy FloorPulse-AI-V2 HTML export: { rooms, catalog, schedules }
  if (Array.isArray(parsed.rooms) && Array.isArray(parsed.catalog) && Array.isArray(parsed.schedules)) {
    const rooms: RoomInput[] = [];
    for (const r of parsed.rooms) {
      const valid = validateRoomObj(r);
      if (!valid) {
        return { ok: false, error: 'ملف V2 المرفق يحتوي على غرفة بأبعاد أو خصائص غير صالحة. أُلغي الترحيل.' };
      }
      rooms.push(valid);
    }

    const catalog: CatalogItem[] = [];
    for (const c of parsed.catalog) {
      const valid = validateCatalogObj(c);
      if (!valid) {
        return { ok: false, error: 'ملف V2 المرفق يحتوي على صنف خامة غير صالح أو مصدر صورة غير مصرح به. أُلغي الترحيل.' };
      }
      catalog.push(valid);
    }

    const schedules: ScheduleRecord[] = [];
    for (const s of parsed.schedules) {
      const valid = validateScheduleObj(s);
      if (!valid) {
        return { ok: false, error: 'ملف V2 المرفق يحتوي على موعد تركيب غير صالح. أُلغي الترحيل.' };
      }
      schedules.push(valid);
    }

    const importedProject: ProjectRecord = {
      id: `migrated-v2-${Date.now()}`,
      name: 'مشروع مستورد من V2',
      clientName: 'ترحيل محلي',
      clientPhone: '',
      status: 'مسودة',
      notes: 'تم الترحيل من نسخة FloorPulse AI V2 (مع الاحتفاظ بالإعدادات الافتراضية للتسعير).',
      config: {
        rollWidthM: 4,
        rollLengthM: 25,
        allowAutoRotate: false,
        patternRepeatM: 0,
        cuttingAllowanceM: 0,
        materialPricePerM2: 85,
        underlayPricePerM2: 15,
        installPricePerM2: 12,
        transportCost: 250,
        discountAmount: 0,
        vatRatePct: 15,
      },
      rooms,
      pieceStatuses: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    return {
      ok: true,
      migratedFrom: 'v2_legacy',
      envelope: buildBackupEnvelope({
        projects: [importedProject],
        activeProjectId: importedProject.id,
        catalog,
        customScenes: [],
        schedules,
        studio: createInitialStudioState(),
      }),
    };
  }

  return {
    ok: false,
    error: 'صيغة الملف غير مدعومة أو ناقصة الحقول المطلوبة. تأكد من رفع نسخة احتياطية خاصة بـ FloorPulse AI.',
  };
}

/**
 * Serializes a backup envelope and verifies it fits within MAX_BACKUP_BYTES
 * and passes `parseAndValidateBackup`, preventing export of backups that
 * the app itself cannot restore.
 */
export function serializeAndValidateBackup(envelope: BackupEnvelope): SerializedBackupResult {
  let json: string;
  try {
    json = JSON.stringify(envelope, null, 2);
  } catch {
    return {
      ok: false,
      error: 'تعذر تسلسل بيانات النسخة الاحتياطية إلى JSON.',
    };
  }

  const byteLength = estimateUtf8Bytes(json);
  const maxMb = Math.round(MAX_BACKUP_BYTES / 1024 / 1024);
  if (byteLength > MAX_BACKUP_BYTES) {
    return {
      ok: false,
      byteLength,
      error: `حجم النسخة الاحتياطية (${(byteLength / 1024 / 1024).toFixed(1)} MB) يتجاوز الحد الأقصى المسموح به (${maxMb} MB) ولا يمكن استعادتها لاحقاً. قلّل عدد أو حجم الصور المرفقة قبل التصدير.`,
    };
  }

  const check = parseAndValidateBackup(json);
  if (!check.ok) {
    return {
      ok: false,
      byteLength,
      error: check.error ?? 'تعذر التحقق من صلاحية النسخة الاحتياطية قبل التصدير.',
    };
  }

  return { ok: true, json, byteLength };
}

/**
 * Atomically persists a validated backup into IndexedDB inside a single transaction.
 * Existing data remains completely untouched if validation or commit fails.
 */
export async function commitBackupAtomically(envelope: BackupEnvelope): Promise<{ ok: boolean; error?: string }> {
  const entries: Record<string, unknown> = {
    [STORAGE_KEYS.projects]: envelope.data.projects,
    [STORAGE_KEYS.activeProjectId]: envelope.data.activeProjectId,
    [STORAGE_KEYS.catalog]: envelope.data.catalog,
    [STORAGE_KEYS.customScenes]: envelope.data.customScenes,
    [STORAGE_KEYS.schedules]: envelope.data.schedules,
    [STORAGE_KEYS.studio]: envelope.data.studio,
  };
  if (envelope.data.gallery) {
    entries[STORAGE_KEYS.gallery] = envelope.data.gallery;
  }
  const res = await idbSetBatch(entries);
  return res;
}
