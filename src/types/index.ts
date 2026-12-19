export type AppPage =
  | 'dashboard'
  | 'studio'
  | 'calculator'
  | 'catalog'
  | 'projects'
  | 'tracking'
  | 'schedule'
  | 'settings';

export type MaterialCategory = 'سجاد' | 'موكيت' | 'باركيه' | 'فينيل' | 'عشب صناعي';

export type PileDirection = 'directional' | 'bidirectional' | 'free';

export type RoomShape = 'rect' | 'lshape';

export type FlooringSystem = 'roll' | 'mosque' | 'tiles' | 'area_rug';

export type TilePattern = 'monolithic' | 'quarter_turn' | 'ashlar' | 'brick' | 'herringbone';

export type AreaRugShape = 'rect' | 'round' | 'oval';

export type RugFinishingType = 'none' | 'overlock' | 'binding' | 'fringe';

export type LayingMode = 'wall_to_wall' | 'center_rug' | 'mosque_rows' | 'tiles_grid' | 'blank';

export type CompareMode = 'before_after' | 'two_models' | 'side_by_side' | 'single';

export type StudioTool = 'split' | 'pan' | 'poly' | 'perspective' | 'prop';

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
  isSeed?: boolean;
  createdAt: string;
}

export interface MaterialLayerConfig {
  catalogItemId: string | null;
  textureUrl: string;
  name: string;
  tileSizeM: number;
  tileWidthM?: number;
  tilePattern?: TilePattern;
  mosqueRowWidthM?: number;
  qiblaAngleDeg?: number;
  rugLengthM?: number;
  rugWidthM?: number;
  rugShape?: AreaRugShape;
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
  columnCount?: number;
  columnAreaM2?: number;
  mosqueRowWidthM?: number;
  pileDirectionOverride?: PileDirection;
  sourceSceneId?: string;
  status: PieceStatus;
}

export interface CutStripPiece {
  pieceId: string;
  roomId: string;
  roomName: string;
  stripIndex: number;
  totalStrips: number;
  rollNumber: number;
  rollWidthM: number;
  cutLengthM: number;
  cutWidthM: number;
  usedWidthM: number;
  remnantWidthM: number;
  isRotated: boolean;
  isLShapeCutout: boolean;
  cutoutLengthM: number;
  cutoutWidthM: number;
  netAreaM2: number;
  stripAreaM2: number;
  wasteAreaM2: number;
  status: PieceStatus;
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
  strips: CutStripPiece[];
  warnings: string[];
  isValid?: boolean;
}

export interface ProjectCuttingSummary {
  rooms: RoomCutPlan[];
  allPieces: CutStripPiece[];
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
  };
}

export interface UiPreferences {
  theme: 'dark' | 'light';
  sidebarCollapsed: boolean;
  studioSplitPct: number;
  studioPanelVisible: boolean;
}

export interface StorageStatus {
  state: 'ready' | 'saving' | 'saved' | 'error';
  message: string | null;
  lastSavedAt: string | null;
}
