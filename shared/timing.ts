export interface ValidateIntOptions {
  allowNegative?: boolean;
}

export interface IntervalBounds {
  startMs: number;
  endMs: number;
}

export interface SelectionBounds extends IntervalBounds {
  instantMs: number;
}

export interface WireQueryCoords {
  lengthMs: number;
  instantMs: number;
}

export interface RelativePlacement {
  startRelMs: number;
  durationMs: number;
  shiftMs: number;
}

export interface ApprovedPlacementOnB extends RelativePlacement {
  startB: number;
  endB: number;
}

export interface RestoredPlacementOnA {
  sourceLagMs: number;
  startA: number;
  endA: number;
  approvedStartB: number;
  approvedEndB: number;
  excerptOriginA: number;
  instantInExcerptMs: number;
}

export interface NarrowedPlaybackWindow {
  startA: number;
  endA: number;
  excerptOriginA: number;
  excerptStartOffsetMs: number;
  instantInExcerptMs: number;
}

export function validateIntegerMs(
  value: number,
  label = 'timeMs',
  options?: ValidateIntOptions,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a finite safe integer in milliseconds.`);
  }
  if (!options?.allowNegative && value < 0) {
    throw new RangeError(`${label} must be non-negative.`);
  }
  return value;
}

export function validateInterval(
  startMs: number,
  endMs: number,
  durationMs: number,
): IntervalBounds {
  const s = validateIntegerMs(startMs, 'startMs');
  const e = validateIntegerMs(endMs, 'endMs');
  const d = validateIntegerMs(durationMs, 'durationMs');
  if (s >= e) {
    throw new RangeError('Interval must be positive (startMs < endMs).');
  }
  if (e > d) {
    throw new RangeError('Interval end exceeds source duration.');
  }
  return { startMs: s, endMs: e };
}

export function validateSelection(
  startMs: number,
  instantMs: number,
  endMs: number,
  durationMs: number,
): SelectionBounds {
  const bounds = validateInterval(startMs, endMs, durationMs);
  const q = validateIntegerMs(instantMs, 'instantMs');
  if (q < bounds.startMs || q >= bounds.endMs) {
    throw new RangeError('Selected instant must lie within [startMs, endMs).');
  }
  return { startMs: bounds.startMs, instantMs: q, endMs: bounds.endMs };
}

export function fromTrackOffset(mediaClockMs: number, trackStartOffsetMs: number): number {
  const m = validateIntegerMs(mediaClockMs, 'mediaClockMs', { allowNegative: true });
  const offset = validateIntegerMs(trackStartOffsetMs, 'trackStartOffsetMs', { allowNegative: true });
  return validateIntegerMs(m + offset, 'adjustedClockMs', { allowNegative: true });
}

export function toWireQueryCoords(selection: {
  startMs: number;
  instantMs: number;
  endMs: number;
  durationA: number;
}): WireQueryCoords {
  const checked = validateSelection(
    selection.startMs,
    selection.instantMs,
    selection.endMs,
    selection.durationA,
  );
  const lengthMs = validateIntegerMs(checked.endMs - checked.startMs, 'lengthMs');
  const instantMs = validateIntegerMs(checked.instantMs - checked.startMs, 'instantRelMs');
  // Intentionally omit requestStartA (S) and durationA from wire coordinates.
  return { lengthMs, instantMs };
}

export function toRelativeLandmarkX(
  timeA: number,
  requestStartA: number,
  lengthMs: number,
): number {
  const t = validateIntegerMs(timeA, 'timeA');
  const s = validateIntegerMs(requestStartA, 'requestStartA');
  const l = validateIntegerMs(lengthMs, 'lengthMs');
  if (l <= 0) {
    throw new RangeError('lengthMs must be positive.');
  }
  const x = t - s;
  if (x < 0 || x >= l) {
    throw new RangeError('Landmark time lies outside the authorized selection [S, S + L).');
  }
  return x;
}

export function computeShiftMs(timeB: number, relativeX: number): number {
  const y = validateIntegerMs(timeB, 'timeB');
  const x = validateIntegerMs(relativeX, 'relativeX');
  return validateIntegerMs(y - x, 'shiftMs', { allowNegative: true });
}

export function computeSourceLagMs(shiftMs: number, requestStartA: number): number {
  const k = validateIntegerMs(shiftMs, 'shiftMs', { allowNegative: true });
  const s = validateIntegerMs(requestStartA, 'requestStartA');
  return validateIntegerMs(k - s, 'sourceLagMs', { allowNegative: true });
}

export function intersectMaxProposalOnB(
  shiftMs: number,
  lengthMs: number,
  durationB: number,
): { startB: number; endB: number } | null {
  const k = validateIntegerMs(shiftMs, 'shiftMs', { allowNegative: true });
  const l = validateIntegerMs(lengthMs, 'lengthMs');
  const durB = validateIntegerMs(durationB, 'durationB');
  if (l <= 0 || durB <= 0) {
    return null;
  }
  const startB = Math.max(k, 0);
  const endB = Math.min(k + l, durB);
  if (startB >= endB) {
    return null;
  }
  return { startB, endB };
}

export function intersectApprovedOnB(params: {
  shiftMs: number;
  lengthMs: number;
  instantRelMs: number;
  durationB: number;
  trimStartB: number;
  trimEndB: number;
  encoderStartB?: number | undefined;
  encoderEndB?: number | undefined;
}): ApprovedPlacementOnB {
  const k = validateIntegerMs(params.shiftMs, 'shiftMs', { allowNegative: true });
  const l = validateIntegerMs(params.lengthMs, 'lengthMs');
  const q = validateIntegerMs(params.instantRelMs, 'instantRelMs');
  const durB = validateIntegerMs(params.durationB, 'durationB');
  if (l <= 0 || q >= l) {
    throw new RangeError('instantRelMs must satisfy 0 <= q < lengthMs.');
  }
  const proposal = intersectMaxProposalOnB(k, l, durB);
  if (!proposal) {
    throw new RangeError('No overlap exists between the request window and source B.');
  }
  const trimStart = validateIntegerMs(params.trimStartB, 'trimStartB');
  const trimEnd = validateIntegerMs(params.trimEndB, 'trimEndB');
  const encStart = params.encoderStartB !== undefined ? validateIntegerMs(params.encoderStartB, 'encoderStartB') : proposal.startB;
  const encEnd = params.encoderEndB !== undefined ? validateIntegerMs(params.encoderEndB, 'encoderEndB') : proposal.endB;

  const u = Math.max(proposal.startB, trimStart, encStart);
  const v = Math.min(proposal.endB, trimEnd, encEnd);
  if (u >= v) {
    throw new RangeError('Approved interval is empty after intersection.');
  }
  const instantOnB = k + q;
  if (instantOnB < u || instantOnB >= v) {
    throw new RangeError('Approved trim removes the selected instant.');
  }
  return {
    startB: u,
    endB: v,
    startRelMs: validateIntegerMs(u - k, 'startRelMs'),
    durationMs: validateIntegerMs(v - u, 'durationMs'),
    shiftMs: k,
  };
}

export function restorePlacementOnA(params: {
  requestStartA: number;
  requestEndA: number;
  durationA: number;
  selectedA: number;
  placement: RelativePlacement;
}): RestoredPlacementOnA {
  const sel = validateSelection(
    params.requestStartA,
    params.selectedA,
    params.requestEndA,
    params.durationA,
  );
  const l = sel.endMs - sel.startMs;
  const q = sel.instantMs - sel.startMs;
  const startRelMs = validateIntegerMs(params.placement.startRelMs, 'startRelMs');
  const durationMs = validateIntegerMs(params.placement.durationMs, 'durationMs');
  const shiftMs = validateIntegerMs(params.placement.shiftMs, 'shiftMs', { allowNegative: true });

  if (durationMs <= 0) {
    throw new RangeError('Placement durationMs must be positive.');
  }
  const endRelMs = startRelMs + durationMs;
  if (startRelMs < 0 || endRelMs > l) {
    throw new RangeError('Placement falls outside the authorized request interval.');
  }
  if (q < startRelMs || q >= endRelMs) {
    throw new RangeError('Placement does not cover the selected instant.');
  }

  const d = computeSourceLagMs(shiftMs, sel.startMs);
  const startA = validateIntegerMs(sel.startMs + startRelMs, 'startA');
  const endA = validateIntegerMs(startA + durationMs, 'endA');
  const approvedStartB = validateIntegerMs(startA + d, 'approvedStartB');
  const approvedEndB = validateIntegerMs(endA + d, 'approvedEndB');
  const excerptOriginA = startA;

  return {
    sourceLagMs: d,
    startA,
    endA,
    approvedStartB,
    approvedEndB,
    excerptOriginA,
    instantInExcerptMs: toExcerptTime(sel.instantMs, excerptOriginA),
  };
}

export function toExcerptTime(currentA: number, excerptOriginA: number): number {
  const cur = validateIntegerMs(currentA, 'currentA');
  const origin = validateIntegerMs(excerptOriginA, 'excerptOriginA');
  return validateIntegerMs(cur - origin, 'excerptTime');
}

export function narrowPlaybackWindow(params: {
  excerptOriginA: number;
  currentStartA: number;
  currentEndA: number;
  selectedA: number;
  inwardStartA: number;
  inwardEndA: number;
}): NarrowedPlaybackWindow {
  const origin = validateIntegerMs(params.excerptOriginA, 'excerptOriginA');
  const curStart = validateIntegerMs(params.currentStartA, 'currentStartA');
  const curEnd = validateIntegerMs(params.currentEndA, 'currentEndA');
  const sel = validateIntegerMs(params.selectedA, 'selectedA');
  const nextStart = validateIntegerMs(params.inwardStartA, 'inwardStartA');
  const nextEnd = validateIntegerMs(params.inwardEndA, 'inwardEndA');

  if (nextStart < curStart || nextEnd > curEnd) {
    throw new RangeError('Playback adjustment may only narrow the current window inward.');
  }
  if (nextStart >= nextEnd) {
    throw new RangeError('Narrowed playback window must be positive.');
  }
  if (sel < nextStart || sel >= nextEnd) {
    throw new RangeError('Narrowed playback window must retain the selected instant.');
  }

  return {
    startA: nextStart,
    endA: nextEnd,
    excerptOriginA: origin,
    excerptStartOffsetMs: validateIntegerMs(nextStart - origin, 'excerptStartOffsetMs'),
    instantInExcerptMs: toExcerptTime(sel, origin),
  };
}

export function fullClockOracle(params: {
  requestStartA: number;
  requestEndA: number;
  durationA: number;
  durationB: number;
  selectedA: number;
  timeBAtSelected: number;
  approvedStartB: number;
  approvedEndB: number;
}): { d: number; startA: number; endA: number; excerptTime: number } {
  const sel = validateSelection(
    params.requestStartA,
    params.selectedA,
    params.requestEndA,
    params.durationA,
  );
  const durB = validateIntegerMs(params.durationB, 'durationB');
  const bAtSel = validateIntegerMs(params.timeBAtSelected, 'timeBAtSelected');
  const appStartB = validateIntegerMs(params.approvedStartB, 'approvedStartB');
  const appEndB = validateIntegerMs(params.approvedEndB, 'approvedEndB');
  if (appStartB >= appEndB || appEndB > durB) {
    throw new RangeError('Approved B interval is invalid.');
  }

  const d = bAtSel - sel.instantMs;
  const startA = Math.max(sel.startMs, 0, -d, appStartB - d);
  const endA = Math.min(sel.endMs, params.durationA, durB - d, appEndB - d);
  if (startA >= endA || sel.instantMs < startA || sel.instantMs >= endA) {
    throw new RangeError('Full-clock intersection does not cover the selected instant.');
  }
  return {
    d,
    startA,
    endA,
    excerptTime: sel.instantMs - (appStartB - d),
  };
}
