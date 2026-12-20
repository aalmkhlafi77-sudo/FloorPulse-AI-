import { AreaRugLayoutState, MaterialLayerConfig, StudioHistorySnapshot, StudioState } from '../../types';

export const MAX_STUDIO_HISTORY = 35;

function cloneLayer(layer: MaterialLayerConfig): MaterialLayerConfig {
  return {
    ...layer,
    ...(layer.plainCarpet
      ? {
          plainCarpet: {
            ...layer.plainCarpet,
            cropMargins: { ...layer.plainCarpet.cropMargins },
            ...(layer.plainCarpet.rectifyQuad
              ? {
                  rectifyQuad: [
                    { ...layer.plainCarpet.rectifyQuad[0] },
                    { ...layer.plainCarpet.rectifyQuad[1] },
                    { ...layer.plainCarpet.rectifyQuad[2] },
                    { ...layer.plainCarpet.rectifyQuad[3] },
                  ] as [
                    typeof layer.plainCarpet.rectifyQuad[0],
                    typeof layer.plainCarpet.rectifyQuad[1],
                    typeof layer.plainCarpet.rectifyQuad[2],
                    typeof layer.plainCarpet.rectifyQuad[3],
                  ],
                }
              : {}),
          },
        }
      : {}),
    ...(layer.paletteConfig
      ? {
          paletteConfig: {
            ...layer.paletteConfig,
            swatches: layer.paletteConfig.swatches.map((sw) => ({
              ...sw,
              ...(sw.mergedOriginalHexes
                ? { mergedOriginalHexes: [...sw.mergedOriginalHexes] }
                : {}),
            })),
          },
        }
      : {}),
  };
}

function cloneAreaRugLayout(layout?: AreaRugLayoutState): AreaRugLayoutState | undefined {
  if (!layout) return undefined;
  return {
    ...layout,
    rugs: layout.rugs.map((r) => ({
      ...r,
      ...(r.rectifyQuad
        ? {
            rectifyQuad: [
              { ...r.rectifyQuad[0] },
              { ...r.rectifyQuad[1] },
              { ...r.rectifyQuad[2] },
              { ...r.rectifyQuad[3] },
            ] as [typeof r.rectifyQuad[0], typeof r.rectifyQuad[1], typeof r.rectifyQuad[2], typeof r.rectifyQuad[3]],
          }
        : {}),
      ...(r.cropMargins ? { cropMargins: { ...r.cropMargins } } : {}),
      ...(r.perspectiveQuadOffset
        ? {
            perspectiveQuadOffset: [
              { ...r.perspectiveQuadOffset[0] },
              { ...r.perspectiveQuadOffset[1] },
              { ...r.perspectiveQuadOffset[2] },
              { ...r.perspectiveQuadOffset[3] },
            ] as [
              typeof r.perspectiveQuadOffset[0],
              typeof r.perspectiveQuadOffset[1],
              typeof r.perspectiveQuadOffset[2],
              typeof r.perspectiveQuadOffset[3],
            ],
          }
        : {}),
    })),
    hallConfig: {
      ...layout.hallConfig,
      ...(layout.hallConfig.inheritedCropMargins
        ? { inheritedCropMargins: { ...layout.hallConfig.inheritedCropMargins } }
        : {}),
      ...(layout.hallConfig.inheritedRectifyQuad
        ? {
            inheritedRectifyQuad: [
              { ...layout.hallConfig.inheritedRectifyQuad[0] },
              { ...layout.hallConfig.inheritedRectifyQuad[1] },
              { ...layout.hallConfig.inheritedRectifyQuad[2] },
              { ...layout.hallConfig.inheritedRectifyQuad[3] },
            ] as [
              typeof layout.hallConfig.inheritedRectifyQuad[0],
              typeof layout.hallConfig.inheritedRectifyQuad[1],
              typeof layout.hallConfig.inheritedRectifyQuad[2],
              typeof layout.hallConfig.inheritedRectifyQuad[3],
            ],
          }
        : {}),
      exclusionZones: layout.hallConfig.exclusionZones.map((z) => ({ ...z })),
    },
  };
}

/**
 * Captures a complete, self-contained Studio undo/redo snapshot including
 * room dimensions, shape, comparison mode, geometry, material layers, areaRugLayout, areaRugLayoutB, and props.
 */
export function cloneStudioSnapshot(s: StudioState): StudioHistorySnapshot {
  const clonedLayout = cloneAreaRugLayout(s.areaRugLayout);
  const clonedLayoutB = cloneAreaRugLayout(s.areaRugLayoutB);
  return {
    sceneId: s.sceneId,
    ...(s.customSceneName !== undefined ? { customSceneName: s.customSceneName } : {}),
    roomShape: s.roomShape,
    roomLengthM: s.roomLengthM,
    roomWidthM: s.roomWidthM,
    cutLengthM: s.cutLengthM,
    cutWidthM: s.cutWidthM,
    floorPoly: s.floorPoly.map((p) => ({ x: p.x, y: p.y })),
    perspectiveQuad: [
      { ...s.perspectiveQuad[0] },
      { ...s.perspectiveQuad[1] },
      { ...s.perspectiveQuad[2] },
      { ...s.perspectiveQuad[3] },
    ],
    maskUrl: s.maskUrl,
    compareMode: s.compareMode,
    activeSide: s.activeSide,
    layerA: cloneLayer(s.layerA),
    layerB: cloneLayer(s.layerB),
    ...(clonedLayout ? { areaRugLayout: clonedLayout } : {}),
    ...(clonedLayoutB ? { areaRugLayoutB: clonedLayoutB } : {}),
    props: s.props.map((p) => ({ ...p })),
  };
}

export function applyStudioSnapshot(prev: StudioState, snap: StudioHistorySnapshot): StudioState {
  const restoredLayout = cloneAreaRugLayout(snap.areaRugLayout);
  const restoredLayoutB = cloneAreaRugLayout(snap.areaRugLayoutB);
  const next: StudioState = {
    ...prev,
    sceneId: snap.sceneId,
    roomShape: snap.roomShape,
    roomLengthM: snap.roomLengthM,
    roomWidthM: snap.roomWidthM,
    cutLengthM: snap.cutLengthM,
    cutWidthM: snap.cutWidthM,
    floorPoly: snap.floorPoly.map((p) => ({ x: p.x, y: p.y })),
    perspectiveQuad: [
      { ...snap.perspectiveQuad[0] },
      { ...snap.perspectiveQuad[1] },
      { ...snap.perspectiveQuad[2] },
      { ...snap.perspectiveQuad[3] },
    ],
    maskUrl: snap.maskUrl,
    compareMode: snap.compareMode,
    activeSide: snap.activeSide,
    layerA: cloneLayer(snap.layerA),
    layerB: cloneLayer(snap.layerB),
    props: snap.props.map((p) => ({ ...p })),
    selectedPropId:
      prev.selectedPropId && snap.props.some((p) => p.id === prev.selectedPropId)
        ? prev.selectedPropId
        : null,
    updatedAt: new Date().toISOString(),
  };

  if (restoredLayout) {
    next.areaRugLayout = restoredLayout;
  } else {
    delete next.areaRugLayout;
  }

  if (restoredLayoutB) {
    next.areaRugLayoutB = restoredLayoutB;
  } else {
    delete next.areaRugLayoutB;
  }

  if (snap.customSceneName !== undefined) {
    next.customSceneName = snap.customSceneName;
  } else {
    delete next.customSceneName;
  }
  return next;
}

export interface StudioHistoryStack {
  entries: StudioHistorySnapshot[];
  index: number;
}

export function createInitialStudioHistory(state: StudioState): StudioHistoryStack {
  return {
    entries: [cloneStudioSnapshot(state)],
    index: 0,
  };
}

export function pushStudioHistory(stack: StudioHistoryStack, state: StudioState): StudioHistoryStack {
  const snap = cloneStudioSnapshot(state);
  const sliced = stack.entries.slice(0, stack.index + 1);
  sliced.push(snap);
  if (sliced.length > MAX_STUDIO_HISTORY) {
    sliced.shift();
  }
  return {
    entries: sliced,
    index: sliced.length - 1,
  };
}

export function stepStudioHistory(
  stack: StudioHistoryStack,
  current: StudioState,
  delta: -1 | 1,
): { stack: StudioHistoryStack; state: StudioState } | null {
  const nextIndex = stack.index + delta;
  if (nextIndex < 0 || nextIndex >= stack.entries.length) return null;
  const snap = stack.entries[nextIndex];
  if (!snap) return null;
  return {
    stack: { entries: stack.entries, index: nextIndex },
    state: applyStudioSnapshot(current, snap),
  };
}
