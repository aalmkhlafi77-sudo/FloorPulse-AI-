import { CompareMode, MaterialLayerConfig, StudioState } from '../../types';

/**
 * Only `two_models` and `side_by_side` expose a secondary model B in the Studio.
 * In `single` and `before_after`, all edits and renders target side A while preserving
 * `layerB` and `areaRugLayoutB` safely in background state.
 */
export function canEditSecondarySide(compareMode: CompareMode): boolean {
  return compareMode === 'two_models' || compareMode === 'side_by_side';
}

export function resolveEffectiveStudioSide(
  state: Pick<StudioState, 'compareMode' | 'activeSide'>,
): 'A' | 'B' {
  if (!canEditSecondarySide(state.compareMode)) return 'A';
  return state.activeSide === 'B' ? 'B' : 'A';
}

export function resolveEffectiveLayerKey(
  state: Pick<StudioState, 'compareMode' | 'activeSide'>,
): 'layerA' | 'layerB' {
  return resolveEffectiveStudioSide(state) === 'B' ? 'layerB' : 'layerA';
}

export function resolveEffectiveStudioLayer(
  state: Pick<StudioState, 'compareMode' | 'activeSide' | 'layerA' | 'layerB'>,
): MaterialLayerConfig {
  return resolveEffectiveStudioSide(state) === 'B' ? state.layerB : state.layerA;
}
