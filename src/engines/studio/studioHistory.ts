import { StudioHistorySnapshot, StudioState } from '../../types';

export const MAX_STUDIO_HISTORY = 35;

/**
 * Captures a complete, self-contained Studio undo/redo snapshot including
 * room dimensions, shape, comparison mode, geometry, material layers, and props.
 */
export function cloneStudioSnapshot(s: StudioState): StudioHistorySnapshot {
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
    layerA: { ...s.layerA },
    layerB: { ...s.layerB },
    props: s.props.map((p) => ({ ...p })),
  };
}

export function applyStudioSnapshot(prev: StudioState, snap: StudioHistorySnapshot): StudioState {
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
    layerA: { ...snap.layerA },
    layerB: { ...snap.layerB },
    props: snap.props.map((p) => ({ ...p })),
    selectedPropId:
      prev.selectedPropId && snap.props.some((p) => p.id === prev.selectedPropId)
        ? prev.selectedPropId
        : null,
    updatedAt: new Date().toISOString(),
  };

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
