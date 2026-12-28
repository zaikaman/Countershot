import { narrowPlaybackWindow, restorePlacementOnA, type RelativePlacement } from './timing.js';

export interface WindowBounds {
  startA: number;
  endA: number;
  excerptOriginA: number;
}
export interface Selection {
  requestStartA: number;
  requestEndA: number;
  durationA: number;
  selectedA: number;
}

export function restoreApproval(selection: Selection, placement: RelativePlacement) {
  const { startA, endA, excerptOriginA, sourceLagMs } = restorePlacementOnA({ ...selection, placement });
  return { startA, endA, excerptOriginA, sourceLagMs };
}

export function adjustWindow(window: WindowBounds, selectedA: number, inwardStartA: number, inwardEndA: number) {
  return narrowPlaybackWindow({
    excerptOriginA: window.excerptOriginA,
    currentStartA: window.startA,
    currentEndA: window.endA,
    selectedA,
    inwardStartA,
    inwardEndA,
  });
}

export function entryTime(window: WindowBounds, current: number) {
  return current >= window.startA && current < window.endA ? current : window.startA;
}
