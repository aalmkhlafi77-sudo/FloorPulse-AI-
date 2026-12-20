export type AppPage =
  | 'dashboard'
  | 'studio'
  | 'gallery'
  | 'calculator'
  | 'catalog'
  | 'projects'
  | 'tracking'
  | 'schedule'
  | 'settings';

export type MaterialCategory = 'سجاد' | 'موكيت' | 'موكيت سادة' | 'باركيه' | 'فينيل' | 'عشب صناعي';

export type PileDirection = 'directional' | 'bidirectional' | 'free';

export type RoomShape = 'rect' | 'lshape';

export type FlooringSystem = 'roll' | 'mosque' | 'tiles' | 'area_rug';

export type TilePattern = 'monolithic' | 'quarter_turn' | 'ashlar' | 'brick' | 'herringbone';

export type AreaRugShape = 'rect' | 'square' | 'round' | 'oval' | 'runner' | 'free_alpha';

export type RugPricingMode = 'per_m2' | 'per_piece';

export type AreaRugLayoutMode = 'single' | 'multi' | 'hall';

export type HallLayoutPattern =
  | 'grid'
  | 'full_coverage'
  | 'center_aisle'
  | 'side_aisles'
  | 'alternating'
  | 'custom';

export type AreaRugPerspectiveMode = 'floor_aligned' | 'free_quad';

export type RugFinishingType = 'none' | 'overlock' | 'binding' | 'fringe';

export type LayingMode =
  | 'wall_to_wall'
  | 'plain_carpet'
  | 'center_rug'
  | 'mosque_rows'
  | 'tiles_grid'
  | 'blank';

export type PlainCarpetStretchMode = 'texture_preserving' | 'direct_stretch';

export type PlainCarpetStretchFit = 'cover' | 'free';

export type PlainCarpetPileMode =
  | 'longitudinal'
  | 'transverse'
  | 'rot90'
  | 'rot180'
  | 'rot270'
  | 'free';

export type PlainCarpetColorFidelityMode = 'original_color' | 'realistic_lighting';

export type CompareMode = 'before_after' | 'two_models' | 'side_by_side' | 'single';

export type StudioTool = 'split' | 'pan' | 'poly' | 'perspective' | 'prop' | 'rug';

export type BlendModeOption = 'multiply' | 'soft-light' | 'source-over';

export type PieceStatus =
  | 'قيد الانتظار'
  | 'تم القص'
  | 'جاهز للتحميل'
  | 'تم التحميل'
  | 'وصل إلى الموقع'
  | 'تم التركيب'
  | 'تم التسليم';

export type ProjectStatus = 'مسودة' | 'مُرسل للعميل' | 'معتمد' | 'قيد التنفيذ' | 'مكتمل';

export type ScheduleStatus = 'مجدول' | 'في الموقع' | 'مكتمل' | 'مؤجل';

export interface Point2D {
  x: number;
  y: number;
}

export interface RoomScene {
  id: string;
  name: string;
  category: string;
  imageUrl: string;
  thumbUrl: string;
  maskUrl?: string;
  isCustom?: boolean;
  /** Default physical dimensions (meters) for quick reference; user calibrates actual values */
  defaultLengthM: number;
  defaultWidthM: number;
  /** Polygon vertices in 1280x720 canonical scene coordinates */
  floorPoly: Point2D[];
  /** 4 perspective quad corners (TL, TR, BR, BL) in 1280x720 scene space */
  perspectiveQuad: [Point2D, Point2D, Point2D, Point2D];
  createdAt?: string;
}

export interface FurnitureAsset {
  id: string;
  name: string;
  category: 'كنب' | 'كراسي' | 'طاولات' | 'أسرة' | 'نباتات' | 'إضاءة' | 'خزائن' | 'ديكور';
  imageUrl: string;
  defaultWidth: number;
  assetType: 'photo_png' | 'vector_svg' | 'custom';
}

export interface StudioProp {
  id: string;
  assetId: string;
  name: string;
  imageUrl: string;
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  rotation: number;
  /** Continuous horizontal facing / yaw tilt angle in degrees (-60 facing left .. +60 facing right). */
  yawDeg?: number;
  flipX: boolean;
  zIndex: number;
  opacity: number;
  shadow: number;
  locked: boolean;
}

export interface CatalogItem {
  id: string;
  sku: string;
  name: string;
  collection: string;
  color: string;
  category: MaterialCategory;
  pricePerM2: number;
  pricingMode?: RugPricingMode;
  piecePrice?: number;
  defaultRugLengthM?: number;
  defaultRugWidthM?: number;
  defaultRugShape?: AreaRugShape;
  rollWidthM: number;
  rollLengthM: number;
  patternRepeatM: number;
  pileDirection: PileDirection;
  specs: string;
  imageUrl: string;
  textureUrl: string;
  flooringSystem?: FlooringSystem;
  tileWidthCm?: number;
  tileLengthCm?: number;
  boxCoverageM2?: number;
  piecesPerBox?: number;
  defaultTilePattern?: TilePattern;
  defaultRowWidthM?: number;
  defaultFinishingRatePerM?: number;
  isPlainCarpet?: boolean;
  colorCode?: string;
  yarnType?: string;
  pileType?: string;
  pileHeightMm?: number;
  totalThicknessMm?: number;
  installPricePerM2?: number;
  underlayPricePerM2?: number;
  /** Optional 2-8 color dye recipe with % share saved from Studio Palette Recolor. */
  colorRecipe?: CarpetPaletteSwatch[];
  isSeed?: boolean;
  createdAt: string;
}

export interface AreaRugCropMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface StudioAreaRugItem {
  id: string;
  name: string;
  sku?: string;
  catalogItemId: string | null;
  textureUrl: string;
  naturalWidthPx?: number;
  naturalHeightPx?: number;
  /** Normalized 4 corners [TL, TR, BR, BL] in source image space [0..1] for perspective rectification */
  rectifyQuad?: [Point2D, Point2D, Point2D, Point2D];
  /** Optional normalized outer margin trim [0..0.45] */
  cropMargins?: AreaRugCropMargins;
  shape: AreaRugShape;
  lengthM: number;
  widthM: number;
  aspectLocked: boolean;
  quantity: number;
  /** Normalized center X (0..1 across room width; 0.5 = centered) */
  centerXNorm: number;
  /** Normalized center Y (0..1 across room length; 0.5 = centered) */
  centerYNorm: number;
  rotationDeg: number;
  perspectiveMode: AreaRugPerspectiveMode;
  /** Optional normalized UV delta on each of the 4 floor corners when perspectiveMode === 'free_quad' */
  perspectiveQuadOffset?: [Point2D, Point2D, Point2D, Point2D];
  skewX: number;
  skewY: number;
  thicknessMm: number;
  shadowIntensity: number;
  shadowSoftness: number;
  pileSheen: number;
  fringeEnabled: boolean;
  neutralColorPreview: boolean;
  blendWithRoomLighting: number;
  zIndex: number;
  locked: boolean;
  visible: boolean;
  pricingMode?: RugPricingMode;
  pricePerM2?: number;
  piecePrice?: number;
  finishingType?: RugFinishingType;
  designGroup?: 'A' | 'B';
}

export interface AreaRugExclusionZone {
  id: string;
  label: string;
  /** Normalized center X (0..1 across room width) */
  xNorm: number;
  /** Normalized center Y (0..1 across room length) */
  yNorm: number;
  widthM: number;
  lengthM: number;
}

export interface AreaRugHallConfig {
  pattern: HallLayoutPattern;
  rugLengthM: number;
  rugWidthM: number;
  rugShape: AreaRugShape;
  orientationDeg: 0 | 90;
  gapX_M: number;
  gapY_M: number;
  marginFrontM: number;
  marginBackM: number;
  marginLeftM: number;
  marginRightM: number;
  centerAisleWidthM: number;
  crossAisleWidthM: number;
  sideAisleWidthM: number;
  altCatalogItemId?: string | null;
  altTextureUrl?: string;
  altName?: string;
  exclusionZones: AreaRugExclusionZone[];
  hallCustomized?: boolean;
  inheritedFromRugId?: string | null;
  inheritedShape?: AreaRugShape;
  inheritedAspectLocked?: boolean;
  inheritedCatalogItemId?: string | null;
  inheritedTextureUrl?: string;
  inheritedName?: string;
  inheritedSku?: string;
  inheritedNaturalWidthPx?: number;
  inheritedNaturalHeightPx?: number;
  inheritedRectifyQuad?: [Point2D, Point2D, Point2D, Point2D];
  inheritedCropMargins?: AreaRugCropMargins;
  inheritedPricingMode?: RugPricingMode;
  inheritedPricePerM2?: number;
  inheritedPiecePrice?: number;
  inheritedFinishingType?: RugFinishingType;
  inheritedThicknessMm?: number;
  inheritedShadowIntensity?: number;
  inheritedShadowSoftness?: number;
  inheritedPileSheen?: number;
  inheritedFringeEnabled?: boolean;
  inheritedNeutralColorPreview?: boolean;
  inheritedBlendWithRoomLighting?: number;
}

export interface AreaRugLayoutState {
  mode: AreaRugLayoutMode;
  legacyRepeatMode?: boolean;
  selectedRugId: string | null;
  viewMode: 'realistic' | 'blueprint_2d' | 'side_by_side';
  showBlueprintGrid: boolean;
  showBlueprintDimensions: boolean;
  rugs: StudioAreaRugItem[];
  hallConfig: AreaRugHallConfig;
}

export interface PlainCarpetConfig {
  stretchMode: PlainCarpetStretchMode;
  stretchFit: PlainCarpetStretchFit;
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
  rotationDeg: number;
  pileMode: PlainCarpetPileMode;
  pileAngleDeg: number;
  flipPileVisual: boolean;
  directionalSheen: number;
  pileDensity: number;
  colorFidelityMode: PlainCarpetColorFidelityMode;
  disableExtractedLighting: boolean;
  brightness: number;
  contrast: number;
  saturation: number;
  softness: number;
  detailClarity: number;
  shadowStrength: number;
  cropMargins: AreaRugCropMargins;
  rectifyQuad?: [Point2D, Point2D, Point2D, Point2D];
  sku?: string;
  colorCode?: string;
  yarnType?: string;
  pileType?: string;
  pileHeightMm?: number;
  totalThicknessMm?: number;
  rollWidthM?: number;
  rollLengthM?: number;
  pricePerM2?: number;
  installPricePerM2?: number;
  underlayPricePerM2?: number;
  notes?: string;
  swatchWidthCm?: number;
  swatchLengthCm?: number;
  detailScale?: number;
  preserveStippling?: boolean;
  preserveFineLines?: boolean;
  colorUniformity?: number;
}

export interface CarpetPaletteSwatch {
  id: string;
  originalHex: string;
  targetHex: string;
  sharePct: number;
  locked: boolean;
  mergedOriginalHexes?: string[];
}

export interface CarpetPaletteConfig {
  enabled: boolean;
  sourceTextureUrl: string;
  maxColors: number;
  mergeThreshold: number;
  chromaWeight: number;
  shadowPreserve: number;
  intensity: number;
  swatches: CarpetPaletteSwatch[];
}

export interface MaterialLayerConfig {
  catalogItemId: string | null;
  textureUrl: string;
  name: string;
  tileSizeM: number;
  tileWidthM?: number;
  /** Physical pattern repeat width in cm (Studio exact scale mode). */
  repeatWidthCm?: number;
  /** Physical pattern repeat length in cm (Studio exact scale mode). */
  repeatLengthCm?: number;
  /** Lock aspect ratio between repeatWidthCm and repeatLengthCm (default true). */
  repeatAspectLocked?: boolean;
  tilePattern?: TilePattern;
  mosqueRowWidthM?: number;
  qiblaAngleDeg?: number;
  rugLengthM?: number;
  rugWidthM?: number;
  rugShape?: AreaRugShape;
  rugPresetId?: string;
  rugAspectLocked?: boolean;
  rugPricingMode?: RugPricingMode;
  rugPiecePrice?: number;
  opacity: number;
  rotationDeg: number;
  offsetX: number;
  offsetY: number;
  skewX: number;
  perspectiveDepth: number;
  blendMode: BlendModeOption;
  shadowStrength: number;
  layingMode: LayingMode;
  rugMarginRatio: number;
  plainCarpet?: PlainCarpetConfig;
  paletteConfig?: CarpetPaletteConfig;
}

export interface StudioState {
  sceneId: string;
  customSceneName?: string;
  roomShape: RoomShape;
  roomLengthM: number;
  roomWidthM: number;
  cutLengthM: number;
  cutWidthM: number;
  floorPoly: Point2D[];
  perspectiveQuad: [Point2D, Point2D, Point2D, Point2D];
  maskUrl: string | null;
  compareMode: CompareMode;
  activeSide: 'A' | 'B';
  splitRatio: number;
  layerA: MaterialLayerConfig;
  layerB: MaterialLayerConfig;
  areaRugLayout?: AreaRugLayoutState;
  areaRugLayoutB?: AreaRugLayoutState;
  props: StudioProp[];
  selectedPropId: string | null;
  updatedAt: string;
}

export interface StudioHistorySnapshot {
  sceneId: string;
  customSceneName?: string;
  roomShape: RoomShape;
  roomLengthM: number;
  roomWidthM: number;
  cutLengthM: number;
  cutWidthM: number;
  floorPoly: Point2D[];
  perspectiveQuad: [Point2D, Point2D, Point2D, Point2D];
  maskUrl: string | null;
  compareMode: CompareMode;
  activeSide: 'A' | 'B';
  layerA: MaterialLayerConfig;
  layerB: MaterialLayerConfig;
  areaRugLayout?: AreaRugLayoutState;
  areaRugLayoutB?: AreaRugLayoutState;
  props: StudioProp[];
}

export interface RoomInput {
  id: string;
  name: string;
  shape: RoomShape;
  lengthM: number;
  widthM: number;
  cutLengthM: number;
  cutWidthM: number;
  catalogItemId?: string | null;
  materialName?: string;
  layingMode?: LayingMode;
  flooringSystem?: FlooringSystem;
  tilePattern?: TilePattern;
  rugShape?: AreaRugShape;
  quantity?: number;
  pricingMode?: RugPricingMode;
  piecePrice?: number;
  referenceRoomLengthM?: number;
  referenceRoomWidthM?: number;
  referenceRoomAreaM2?: number;
  coveredUnionAreaM2?: number;
  sourceRugIds?: string[];
  columnCount?: number;
  columnAreaM2?: number;
  mosqueRowWidthM?: number;
  pileDirectionOverride?: PileDirection;
  /** Optional per-room roll & pricing specs so rooms can use distinct materials in one project. */
  rollWidthM?: number;
  rollLengthM?: number;
  patternRepeatM?: number;
  /** Known pattern phase start offset (meters) on roll edge for seam phase alignment. */
  patternStartOffsetM?: number;
  cuttingAllowanceM?: number;
  materialPricePerM2?: number;
  lotNumber?: string;
  allowAutoRotate?: boolean;
  allowSeams?: boolean;
  isPlainCarpet?: boolean;
  sourceSceneId?: string;
  status: PieceStatus;
}

export type PatternMatchStatus = 'none' | 'matched' | 'needs_field_check';

export interface CutStripPiece {
  pieceId: string;
  roomId: string;
  roomName: string;
  stripIndex: number;
  totalStrips: number;
  rollNumber: number;
  rollWidthM: number;
  rollLengthM?: number;
  cutLengthM: number;
  cutWidthM: number;
  usedWidthM: number;
  remnantWidthM: number;
  isRotated: boolean;
  isLShapeCutout: boolean;
  cutoutLengthM: number;
  cutoutWidthM: number;
  /** Offset of cutout start from piece run start (m). */
  cutoutOffsetRunM?: number;
  /** Offset of cutout start from piece span start (m). */
  cutoutOffsetSpanM?: number;
  /** Installed segment length before cutting allowance and pattern repeat extra (m). */
  installedLengthM?: number;
  /** Cutting allowance portion added to this piece (m). */
  allowanceLengthM?: number;
  /** Extra length added by pattern repeat rounding/matching (m). */
  patternMatchExtraM?: number;
  /** Alignment waste needed to match pattern start phase across seam (m). */
  patternAlignmentWasteM?: number;
  /** Pattern phase start offset within the repeat cycle (m). */
  patternPhaseStartM?: number;
  patternMatchStatus?: PatternMatchStatus;
  /** Strip run coordinates along room run axis (m). */
  runStartM?: number;
  runEndM?: number;
  /** Strip span coordinates along room span axis (m). */
  spanStartM?: number;
  spanEndM?: number;
  /** Placement offsets along the physical packed roll (m). */
  rollStartOffsetM?: number;
  rollEndOffsetM?: number;
  /** Compatibility group metadata for cross-room packing & pricing. */
  materialKey?: string;
  materialName?: string;
  lotNumber?: string;
  netAreaM2: number;
  stripAreaM2: number;
  wasteAreaM2: number;
  status: PieceStatus;
}

export interface RollPackEntry {
  rollNumber: number;
  groupKey: string;
  materialName: string;
  lotNumber?: string;
  rollWidthM: number;
  rollLengthM: number;
  usedLengthM: number;
  tailLengthM: number;
  pieceIds: string[];
}

export interface MaterialCutGroup {
  groupKey: string;
  materialName: string;
  catalogItemId: string | null;
  lotNumber?: string;
  rollWidthM: number;
  rollLengthM: number;
  patternRepeatM: number;
  cuttingAllowanceM: number;
  pileConstraint: string;
  materialPricePerM2: number;
  roomIds: string[];
  netAreaM2: number;
  orderedAreaM2: number;
  wasteAreaM2: number;
  wastePct: number;
  rollsNeeded: number;
  materialCost: number;
  patternMatchStatus: PatternMatchStatus;
  rolls: RollPackEntry[];
  warnings: string[];
}

export interface RoomCutPlan {
  roomId: string;
  roomName: string;
  shape: RoomShape;
  netAreaM2: number;
  orderedAreaM2: number;
  wasteAreaM2: number;
  wastePct: number;
  orientation: 'normal' | 'rotated';
  rollWidthM: number;
  rollLengthM: number;
  rollsNeeded: number;
  materialKey?: string;
  materialName?: string;
  materialPricePerM2?: number;
  lotNumber?: string;
  patternMatchStatus?: PatternMatchStatus;
  strips: CutStripPiece[];
  warnings: string[];
  isValid?: boolean;
}

export interface ProjectCuttingSummary {
  rooms: RoomCutPlan[];
  allPieces: CutStripPiece[];
  rollPacks?: RollPackEntry[];
  materialGroups?: MaterialCutGroup[];
  totalNetAreaM2: number;
  totalOrderedAreaM2: number;
  totalWasteAreaM2: number;
  totalWastePct: number;
  totalRollsNeeded: number;
  warnings: string[];
  isValid?: boolean;
}

export interface PricingInput {
  orderedAreaM2: number;
  netAreaM2: number;
  materialPricePerM2: number;
  underlayPricePerM2: number;
  installPricePerM2: number;
  transportCost: number;
  discountAmount: number;
  vatRatePct: number;
  hasRooms: boolean;
  extraFixedCost?: number;
  materialCostOverride?: number;
}

export interface PricingSummary {
  materialCost: number;
  underlayCost: number;
  installCost: number;
  extrasCost: number;
  transportCost: number;
  discountAmount: number;
  subtotalBeforeTax: number;
  vatAmount: number;
  grandTotal: number;
  warnings: string[];
}

export interface ProjectConfig {
  rollWidthM: number;
  rollLengthM: number;
  allowAutoRotate: boolean;
  allowSeams?: boolean;
  patternRepeatM: number;
  cuttingAllowanceM: number;
  materialPricePerM2: number;
  underlayPricePerM2: number;
  installPricePerM2: number;
  transportCost: number;
  discountAmount: number;
  vatRatePct: number;
  flooringSystem?: FlooringSystem;
  tileWidthCm?: number;
  tileLengthCm?: number;
  boxCoverageM2?: number;
  piecesPerBox?: number;
  tilePattern?: TilePattern;
  tileWasteOverridePct?: number;
  mosqueRowWidthM?: number;
  qiblaAngleDeg?: number;
  rugFinishingType?: RugFinishingType;
  rugFinishingRatePerM?: number;
  skirtingLinearM?: number;
  skirtingRatePerM?: number;
  removalRatePerM2?: number;
  adhesiveRatePerM2?: number;
  isPlainCarpetMode?: boolean;
  unifyPileDirection?: boolean;
}

export interface ProjectRecord {
  id: string;
  name: string;
  clientName: string;
  clientPhone: string;
  status: ProjectStatus;
  notes: string;
  quoteNumber?: string;
  validityDays?: number;
  paymentTerms?: string;
  config: ProjectConfig;
  rooms: RoomInput[];
  pieceStatuses: Record<string, PieceStatus>;
  pieceFingerprints?: Record<string, string>;
  previewImageUrl?: string | null;
  linkedStudioSceneId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleRecord {
  id: string;
  projectId: string | null;
  projectName: string;
  clientName: string;
  clientPhone: string;
  address: string;
  installDate: string;
  installTime: string;
  teamName: string;
  warrantyYears: number;
  warrantyTerms: string;
  status: ScheduleStatus;
  createdAt: string;
}

export type GalleryTemplate =
  | 'dark_showroom'
  | 'light_gallery'
  | 'premium_gallery'
  | 'studio_neutral';

export type GalleryScaleMode = 'repeat_cm' | 'repeat_count';

export type GalleryPatternOrientation = 0 | 90 | 180 | 270;

export type GalleryDisplayMode = 'accurate' | 'realistic' | 'commercial';

export type GalleryFloorMode = 'showroom' | 'full' | 'front_area' | 'runner' | 'unrolled';

export type GalleryQualityPreset = 'auto' | 'performance' | 'balanced' | 'high' | 'ultra';

export type GalleryLabelMode = 'clean' | 'names' | 'numbers' | 'title_only';

export type GallerySideDecorPaletteMode = 'neutral' | 'catalog';

export interface GalleryLightingConfig {
  displayMode: GalleryDisplayMode;
  exposure: number;
  ambientIntensity: number;
  directIntensity: number;
  envIntensity: number;
  temperatureK: number;
  contrast: number;
  preserveOriginalColor: boolean;
}

export interface GalleryCustomCamera {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface GalleryCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RollGalleryItem {
  id: string;
  name: string;
  catalogItemId: string | null;
  imageUrl: string;
  heightM: number;
  diameterCm: number;
  scaleMode: GalleryScaleMode;
  repeatWidthCm: number;
  repeatLengthCm: number;
  repeatCountVertical: number;
  aspectLocked: boolean;
  orientationDeg: GalleryPatternOrientation;
  wrapStartAngleDeg: number;
  isSeamless: boolean;
  cropRect?: GalleryCropRect;
  isPlainCarpet?: boolean;
  plainCarpetScale?: number;
  sku?: string;
  colorCode?: string;
  verticalOffset?: number;
  pileIntensity?: number;
  edgeShadeIntensity?: number;
  detailSharpness?: number;
}

export interface RollGalleryState {
  collectionName: string;
  template: GalleryTemplate;
  spacingCm: number;
  showCollectionTitle: boolean;
  showHeightIndicator: boolean;
  showMaterialNames: boolean;
  showSideDecorRolls?: boolean;
  neutralLighting?: boolean;
  carpetFloorFromSelectedRoll?: boolean;
  floorMode?: GalleryFloorMode;
  floorRotationDeg?: GalleryPatternOrientation;
  displayMode?: GalleryDisplayMode;
  lighting?: GalleryLightingConfig;
  sideDecorCount?: number;
  sideDecorLightIntensity?: number;
  sideDecorPaletteMode?: GallerySideDecorPaletteMode;
  qualityPreset?: GalleryQualityPreset;
  labelMode?: GalleryLabelMode;
  customCamera?: GalleryCustomCamera;
  cameraFovDeg?: number;
  selectedRollId: string | null;
  rolls: RollGalleryItem[];
  updatedAt: string;
}

export interface BackupEnvelope {
  app: 'FloorPulse AI';
  schemaVersion: 2;
  exportedAt: string;
  designer: 'عبدالله المخلافي';
  data: {
    projects: ProjectRecord[];
    activeProjectId: string | null;
    catalog: CatalogItem[];
    customScenes: RoomScene[];
    schedules: ScheduleRecord[];
    studio: StudioState;
    gallery?: RollGalleryState;
  };
}

export interface UiPreferences {
  theme: 'dark' | 'light';
  locale?: 'ar' | 'en' | 'tr';
  sidebarCollapsed: boolean;
  studioSplitPct: number;
  studioPanelVisible: boolean;
}

export interface StorageStatus {
  state: 'ready' | 'saving' | 'saved' | 'error';
  message: string | null;
  lastSavedAt: string | null;
}
