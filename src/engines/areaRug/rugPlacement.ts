import {
  AreaRugHallConfig,
  AreaRugLayoutState,
  AreaRugShape,
  MaterialLayerConfig,
  StudioAreaRugItem,
  StudioState,
} from '../../types';
import { uid } from '../../utils/format';
import { resolveEffectiveStudioSide } from '../studio/studioSide';

export interface StandardRugPreset {
  id: string;
  label: string;
  widthM: number;
  lengthM: number;
  shape: AreaRugShape;
}

export const STANDARD_RUG_PRESETS: StandardRugPreset[] = [
  { id: '80x150', label: '80 × 150 cm (ممر / مدخل)', widthM: 0.8, lengthM: 1.5, shape: 'rect' },
  { id: '120x180', label: '120 × 180 cm (صغيرة)', widthM: 1.2, lengthM: 1.8, shape: 'rect' },
  { id: '160x230', label: '160 × 230 cm (غرفة متوسطة)', widthM: 1.6, lengthM: 2.3, shape: 'rect' },
  { id: '200x300', label: '200 × 300 cm (قياس شائع)', widthM: 2.0, lengthM: 3.0, shape: 'rect' },
  { id: '240x340', label: '240 × 340 cm (صالة)', widthM: 2.4, lengthM: 3.4, shape: 'rect' },
  { id: '300x400', label: '300 × 400 cm (مجلس كبير)', widthM: 3.0, lengthM: 4.0, shape: 'rect' },
  { id: '400x600', label: '400 × 600 cm (قاعة فاخرة)', widthM: 4.0, lengthM: 6.0, shape: 'rect' },
  { id: 'runner_80x300', label: '80 × 300 cm (مشاية ممر)', widthM: 0.8, lengthM: 3.0, shape: 'runner' },
  { id: 'square_200', label: '200 × 200 cm (مربعة)', widthM: 2.0, lengthM: 2.0, shape: 'square' },
  { id: 'round_200', label: 'قطر 200 cm (دائرية)', widthM: 2.0, lengthM: 2.0, shape: 'round' },
];

export const RUG_ROTATION_PRESETS = [0, 45, 90, 180, 270, 360] as const;

export function createDefaultHallConfig(): AreaRugHallConfig {
  return {
    pattern: 'grid',
    rugLengthM: 2.0,
    rugWidthM: 1.5,
    rugShape: 'rect',
    orientationDeg: 0,
    gapX_M: 0.2,
    gapY_M: 0.2,
    marginFrontM: 0.3,
    marginBackM: 0.3,
    marginLeftM: 0.3,
    marginRightM: 0.3,
    centerAisleWidthM: 1.2,
    crossAisleWidthM: 0,
    sideAisleWidthM: 1.0,
    altCatalogItemId: null,
    altTextureUrl: undefined,
    altName: undefined,
    exclusionZones: [],
  };
}

export function createDefaultAreaRugItem(
  layer: Pick<
    MaterialLayerConfig,
    | 'catalogItemId'
    | 'textureUrl'
    | 'name'
    | 'rugLengthM'
    | 'rugWidthM'
    | 'rugShape'
    | 'rugAspectLocked'
    | 'rugPricingMode'
    | 'rugPiecePrice'
    | 'rotationDeg'
    | 'shadowStrength'
  >,
  overrides?: Partial<StudioAreaRugItem>,
): StudioAreaRugItem {
  const shape: AreaRugShape = overrides?.shape ?? layer.rugShape ?? 'rect';
  const lengthM = overrides?.lengthM ?? (layer.rugLengthM && layer.rugLengthM > 0 ? layer.rugLengthM : 3.0);
  const rawWidthM = overrides?.widthM ?? (layer.rugWidthM && layer.rugWidthM > 0 ? layer.rugWidthM : 2.0);
  const widthM = shape === 'round' || shape === 'square' ? lengthM : rawWidthM;

  return {
    id: overrides?.id ?? uid('rug'),
    name: overrides?.name ?? layer.name ?? 'سجادة قطع',
    catalogItemId: overrides?.catalogItemId !== undefined ? overrides.catalogItemId : layer.catalogItemId,
    textureUrl: overrides?.textureUrl ?? layer.textureUrl,
    shape,
    lengthM,
    widthM,
    aspectLocked: overrides?.aspectLocked ?? layer.rugAspectLocked ?? true,
    quantity: overrides?.quantity ?? 1,
    centerXNorm: overrides?.centerXNorm ?? 0.5,
    centerYNorm: overrides?.centerYNorm ?? 0.5,
    rotationDeg: overrides?.rotationDeg ?? layer.rotationDeg ?? 0,
    perspectiveMode: overrides?.perspectiveMode ?? 'floor_aligned',
    skewX: overrides?.skewX ?? 0,
    skewY: overrides?.skewY ?? 0,
    thicknessMm: overrides?.thicknessMm ?? 10,
    shadowIntensity: overrides?.shadowIntensity ?? layer.shadowStrength ?? 0.55,
    shadowSoftness: overrides?.shadowSoftness ?? 0.5,
    pileSheen: overrides?.pileSheen ?? 0.2,
    fringeEnabled: overrides?.fringeEnabled ?? false,
    neutralColorPreview: overrides?.neutralColorPreview ?? false,
    blendWithRoomLighting: overrides?.blendWithRoomLighting ?? 0.35,
    zIndex: overrides?.zIndex ?? 1,
    locked: overrides?.locked ?? false,
    visible: overrides?.visible ?? true,
    pricingMode: overrides?.pricingMode ?? layer.rugPricingMode,
    piecePrice: overrides?.piecePrice ?? layer.rugPiecePrice,
    ...overrides,
  };
}

export function createInitialAreaRugLayout(
  layer: MaterialLayerConfig,
): AreaRugLayoutState {
  const first = createDefaultAreaRugItem(layer, { id: 'rug-primary-1' });
  return {
    mode: 'single',
    legacyRepeatMode: false,
    selectedRugId: first.id,
    viewMode: 'realistic',
    showBlueprintGrid: true,
    showBlueprintDimensions: true,
    rugs: [first],
    hallConfig: createDefaultHallConfig(),
  };
}

/**
 * Resolves the active AreaRugLayoutState for a StudioState on side A or B,
 * synthesizing a clean default synced with the active layer when none is stored yet.
 */
export function resolveEffectiveAreaRugLayout(
  studio: Pick<StudioState, 'areaRugLayout' | 'areaRugLayoutB' | 'layerA' | 'layerB' | 'activeSide' | 'compareMode'>,
  explicitSide?: 'A' | 'B',
): AreaRugLayoutState {
  const effectiveSide = explicitSide ?? resolveEffectiveStudioSide(studio);
  const activeLayer = effectiveSide === 'B' ? studio.layerB : studio.layerA;
  const storedLayout = effectiveSide === 'B' ? studio.areaRugLayoutB : studio.areaRugLayout;

  if (!storedLayout) {
    return createInitialAreaRugLayout(activeLayer);
  }
  if (storedLayout.rugs.length === 0 && storedLayout.mode === 'single') {
    const fallback = createDefaultAreaRugItem(activeLayer, { id: effectiveSide === 'B' ? 'rug-b-1' : 'rug-primary-1' });
    return {
      ...storedLayout,
      selectedRugId: fallback.id,
      rugs: [fallback],
    };
  }
  return storedLayout;
}

/**
 * Inherits selected single/multi rug dimensions and/or full visual & pricing properties
 * into a Hall layout config while preserving any user-customized gaps/margins/aisles/zones.
 */
export function inheritRugIntoHallConfig(
  hallConfig: AreaRugHallConfig,
  sourceRug: StudioAreaRugItem,
  options: { includeDimensions: boolean; includeDesign: boolean },
): AreaRugHallConfig {
  const next: AreaRugHallConfig = { ...hallConfig };

  if (options.includeDimensions) {
    const isSymmetric = sourceRug.shape === 'round' || sourceRug.shape === 'square';
    const normRot = ((sourceRug.rotationDeg % 180) + 180) % 180;
    const orientationDeg: 0 | 90 = Math.abs(normRot - 90) < 30 ? 90 : 0;

    next.rugLengthM = Number(Math.max(0.2, sourceRug.lengthM).toFixed(2));
    next.rugWidthM = isSymmetric
      ? next.rugLengthM
      : Number(Math.max(0.2, sourceRug.widthM).toFixed(2));
    next.rugShape = sourceRug.shape;
    next.orientationDeg = orientationDeg;
    next.inheritedAspectLocked = sourceRug.aspectLocked;
    next.inheritedFromRugId = sourceRug.id;
  }

  if (options.includeDesign) {
    next.inheritedFromRugId = sourceRug.id;
    next.inheritedCatalogItemId = sourceRug.catalogItemId;
    next.inheritedTextureUrl = sourceRug.textureUrl;
    next.inheritedName = sourceRug.name;
    next.inheritedSku = sourceRug.sku;
    next.inheritedNaturalWidthPx = sourceRug.naturalWidthPx;
    next.inheritedNaturalHeightPx = sourceRug.naturalHeightPx;
    next.inheritedRectifyQuad = sourceRug.rectifyQuad
      ? [
          { ...sourceRug.rectifyQuad[0] },
          { ...sourceRug.rectifyQuad[1] },
          { ...sourceRug.rectifyQuad[2] },
          { ...sourceRug.rectifyQuad[3] },
        ]
      : undefined;
    next.inheritedCropMargins = sourceRug.cropMargins ? { ...sourceRug.cropMargins } : undefined;
    next.inheritedPricingMode = sourceRug.pricingMode;
    next.inheritedPricePerM2 = sourceRug.pricePerM2;
    next.inheritedPiecePrice = sourceRug.piecePrice;
    next.inheritedFinishingType = sourceRug.finishingType;
    next.inheritedThicknessMm = sourceRug.thicknessMm;
    next.inheritedShadowIntensity = sourceRug.shadowIntensity;
    next.inheritedShadowSoftness = sourceRug.shadowSoftness;
    next.inheritedPileSheen = sourceRug.pileSheen;
    next.inheritedFringeEnabled = sourceRug.fringeEnabled;
    next.inheritedNeutralColorPreview = sourceRug.neutralColorPreview;
    next.inheritedBlendWithRoomLighting = sourceRug.blendWithRoomLighting;
  }

  return next;
}

/** Centers a rug cleanly in the middle of the room. */
export function centerRugInRoom(rug: StudioAreaRugItem): StudioAreaRugItem {
  return {
    ...rug,
    centerXNorm: 0.5,
    centerYNorm: 0.5,
  };
}

/** Resets transform (centering, 0° rotation, 0 skew, floor-aligned perspective) keeping dimensions & design. */
export function resetRugTransform(rug: StudioAreaRugItem): StudioAreaRugItem {
  const next: StudioAreaRugItem = {
    ...rug,
    centerXNorm: 0.5,
    centerYNorm: 0.5,
    rotationDeg: 0,
    skewX: 0,
    skewY: 0,
    perspectiveMode: 'floor_aligned',
  };
  delete next.perspectiveQuadOffset;
  return next;
}

/** Aligns selected rug(s) or active rug cleanly inside room bounds (Left / Right / Top / Bottom / CenterX / CenterY). */
export function alignRugInRoom(
  rug: StudioAreaRugItem,
  edge: 'left' | 'right' | 'top' | 'bottom' | 'centerX' | 'centerY',
  roomWidthM: number,
  roomLengthM: number,
  marginM = 0.25,
): StudioAreaRugItem {
  const W = Math.max(0.5, roomWidthM);
  const L = Math.max(0.5, roomLengthM);
  const effW = rug.shape === 'round' || rug.shape === 'square' ? rug.lengthM : rug.widthM;
  const effL = rug.lengthM;
  if (edge === 'centerX') return { ...rug, centerXNorm: 0.5 };
  if (edge === 'centerY') return { ...rug, centerYNorm: 0.5 };
  if (edge === 'left') return { ...rug, centerXNorm: (marginM + effW / 2) / W };
  if (edge === 'right') return { ...rug, centerXNorm: (W - marginM - effW / 2) / W };
  if (edge === 'top') return { ...rug, centerYNorm: (marginM + effL / 2) / L };
  return { ...rug, centerYNorm: (L - marginM - effL / 2) / L };
}

/** Evenly distributes multiple rugs horizontally or vertically inside room bounds. */
export function distributeRugsEvenly(
  rugs: StudioAreaRugItem[],
  axis: 'horizontal' | 'vertical',
): StudioAreaRugItem[] {
  if (rugs.length < 3) return rugs;
  const sorted = [...rugs].sort((a, b) =>
    axis === 'horizontal' ? a.centerXNorm - b.centerXNorm : a.centerYNorm - b.centerYNorm,
  );
  const firstVal = axis === 'horizontal' ? sorted[0].centerXNorm : sorted[0].centerYNorm;
  const lastVal =
    axis === 'horizontal'
      ? sorted[sorted.length - 1].centerXNorm
      : sorted[sorted.length - 1].centerYNorm;
  const posById = new Map<string, number>();
  sorted.forEach((r, idx) => {
    const t = idx / Math.max(1, sorted.length - 1);
    posById.set(r.id, firstVal + t * (lastVal - firstVal));
  });
  return rugs.map((r) => {
    const v = posById.get(r.id);
    if (v === undefined) return r;
    return axis === 'horizontal' ? { ...r, centerXNorm: v } : { ...r, centerYNorm: v };
  });
}

/** Ensures a clean unique copy when duplicating a rug with slight offset. */
export function duplicateRugItem(rug: StudioAreaRugItem, allRugs: StudioAreaRugItem[]): StudioAreaRugItem {
  const maxZ = allRugs.reduce((m, r) => Math.max(m, r.zIndex), 0);
  return {
    ...rug,
    id: uid('rug'),
    centerXNorm: Math.min(0.95, rug.centerXNorm + 0.06),
    centerYNorm: Math.min(0.95, rug.centerYNorm + 0.06),
    zIndex: maxZ + 1,
    locked: false,
  };
}
