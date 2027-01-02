import { validateSelection, type SelectionBounds } from '../shared/timing.js';
import type { SoloMatch, SoloResult } from '../shared/solo.js';
import { recordingLandmarks } from './agent/index.js';
import { deriveProposalBoundsOnB, mergeCandidateBatches } from './agent/candidates.js';
import { getDefaultAnalysisWorkerPool } from './media/analysis-worker.js';
import { extractPcmWindow } from './media/audio.js';
import { loadThresholds, type BatchComparisonResult } from './media/compare.js';
import { MediaError } from './media/limits.js';
import { runMediaCommand } from './media/process.js';
import type { StoredLandmark } from './store/features.js';
import { recordingIsIntact, type RecordingVersionRecord } from './store/pairs.js';

export interface IndexedVideo {
  video: RecordingVersionRecord & { captureMs?: number };
  landmarks: StoredLandmark[];
  pictures: Uint8Array;
}

const side = 12;
const pixels = side * side;
const thresholds = loadThresholds();

// Keep the first camera as the playback clock even when the other camera
// supplied the stronger vote. All times here are in the owner's two originals.
function reverseWindow(m: SoloMatch): SoloMatch {
  return {
    ...m,
    sourceId: m.targetId,
    sourceVersionId: m.targetVersionId,
    targetId: m.sourceId,
    targetVersionId: m.sourceVersionId,
    startMs: m.startMs + m.offsetMs,
    endMs: m.endMs + m.offsetMs,
    instantMs: m.instantMs + m.offsetMs,
    offsetMs: -m.offsetMs,
  };
}

/** Automatic discoveries only. Explicit selections and shared cuts stay bounded. */
export function coalesceDiscoveries(windows: SoloMatch[]): SoloMatch[] {
  const pairs = new Map<string, SoloMatch[]>();
  for (const m of windows) {
    const key = JSON.stringify([m.sourceVersionId, m.targetVersionId].sort());
    const pair = pairs.get(key);
    if (!pair) pairs.set(key, [m]);
    else pair.push(pair[0]!.sourceVersionId === m.sourceVersionId ? m : reverseWindow(m));
  }
  const matches: SoloMatch[] = [];
  for (const pair of pairs.values()) {
    pair.sort((a, b) => a.startMs - b.startMs);
    const runs: {
      anchor: SoloMatch;
      min: number;
      max: number;
      start: number;
      end: number;
      otherStart: number;
      otherEnd: number;
    }[] = [];
    for (const m of pair) {
      const { startMs: start, endMs: end, offsetMs: offset } = m;
      const otherStart = start + offset, otherEnd = end + offset;
      const run = runs.find((r) =>
        start <= r.end && otherStart <= r.otherEnd && otherEnd >= r.otherStart &&
        Math.max(r.max, offset) - Math.min(r.min, offset) <= 40,
      );
      if (!run) {
        runs.push({ anchor: m, min: offset, max: offset, start, end, otherStart, otherEnd });
        continue;
      }
      run.min = Math.min(run.min, offset);
      run.max = Math.max(run.max, offset);
      run.end = Math.max(run.end, end);
      run.otherStart = Math.min(run.otherStart, otherStart);
      run.otherEnd = Math.max(run.otherEnd, otherEnd);
      if (m.weightedScore > run.anchor.weightedScore) run.anchor = m;
    }
    // Don't count overlapping cues twice or extend past either verified clock.
    for (const { anchor, start, end, otherStart, otherEnd } of runs) {
      const startMs = Math.max(start, otherStart - anchor.offsetMs);
      const endMs = Math.min(end, otherEnd - anchor.offsetMs);
      matches.push({
        ...anchor,
        startMs,
        endMs,
        ...(startMs < anchor.startMs || endMs > anchor.endMs ? {joined: true} : {}),
      });
    }
  }
  return matches;
}

export async function indexVideo(video: RecordingVersionRecord, guard: () => void): Promise<IndexedVideo> {
  if (!(await recordingIsIntact(video))) throw Error('Video changed');
  guard();
  const landmarks = await recordingLandmarks(video, guard);
  guard();
  // Two low-resolution luminance samples per second. Only a veto on re-encodes.
  // They stay in the same store as the owner's local sound patterns.
  const { stdout: pictures } = await runMediaCommand({
    binary: 'ffmpeg',
    args: [
      '-v',
      'error',
      '-nostdin',
      '-protocol_whitelist',
      'file',
      '-i',
      video.privatePath,
      '-map',
      '0:v:0',
      '-an',
      '-dn',
      '-sn',
      '-vf',
      `fps=2,scale=${side}:${side}:flags=area,format=gray`,
      '-f',
      'rawvideo',
      'pipe:1',
    ],
    inputPaths: [video.privatePath],
    maxStdoutBytes: (Math.ceil(video.durationMs / 500) + 2) * pixels,
  });
  guard();
  return { video, landmarks, pictures };
}

export function similarFrames(a: Uint8Array, b: Uint8Array, match: SoloMatch) {
  let count = 0,
    similar = 0;
  for (let t = Math.ceil(match.startMs / 500) * 500; t + 500 <= match.endMs; t += 500) {
    const i = (t / 500) * pixels;
    const j = Math.round((t + match.offsetMs) / 500) * pixels;
    if (i + pixels > a.length || j < 0 || j + pixels > b.length) continue;
    let distance = 0;
    for (let p = 0; p < pixels; p++) distance += Math.abs(a[i + p]! - b[j + p]!);
    if (distance / pixels < 9) similar++;
    count++;
  }
  return count > 0 && similar / count >= 0.75;
}

export async function queryFeatures(video: RecordingVersionRecord, window: SelectionBounds, read = extractPcmWindow) {
  const { startMs, endMs, instantMs } = window;
  validateSelection(startMs, instantMs, endMs, video.durationMs);
  try {
    const pcm = await read(video.privatePath, startMs, endMs);
    const features = await getDefaultAnalysisWorkerPool().runExtract({
      kind: 'extract',
      samples: pcm.samples,
      sampleRateHz: pcm.sampleRateHz,
      windowStartMs: 0,
      windowEndMs: endMs - startMs,
    });
    return features.landmarks;
  } catch (error) {
    if (error instanceof MediaError && error.code === 'quiet_interval') return [];
    throw error;
  }
}

// The caller supplies a complete, authorized snapshot and checks it again on commit.
// A missing or changed item invalidates the run, even if a different item won.
export async function findAngle(
  source: IndexedVideo,
  collection: IndexedVideo[],
  window: SelectionBounds,
  guard: () => void,
  clock = Date.now,
  read = extractPcmWindow,
  delegate?: (page: import('./personal-agent/protocol.js').Page, guard: () => void) => Promise<BatchComparisonResult>,
): Promise<Pick<SoloResult, 'status' | 'match'>> {
  const queryLandmarks = await queryFeatures(source.video, window, read);
  guard();
  if (!queryLandmarks.length) return { status: 'weak', match: null };
  const check = comparison(source, collection, window, queryLandmarks);
  const batches: BatchComparisonResult[] = [];
  for (const page of check.pages) {
    guard();
    batches.push(await (delegate ? delegate(page, guard) : comparePage(page)));
  }
  guard();
  return check.finish(batches, clock);
}

export const comparePage = (page: import('./personal-agent/protocol.js').Page) =>
  getDefaultAnalysisWorkerPool().runCompare({kind:'compare', ...page, thresholds});

export function comparison(source: IndexedVideo, collection: IndexedVideo[], window: SelectionBounds,
  queryLandmarks: StoredLandmark[], alias = (version: string) => version) {
  const { startMs, endMs, instantMs } = window;
  const candidates = collection.filter(
    (c) => c.video.versionId !== source.video.versionId && c.video.sha256 !== source.video.sha256,
  );
  const lengthMs = endMs - startMs;
  const instantRelMs = instantMs - startMs;
  const pages = candidates.flatMap(({ video, landmarks }) => {
    const list = [];
    for (let t = 0; t < video.durationMs; t += 20000) {
      list.push({
        candidateAlias: alias(video.versionId),
        landmarks: landmarks.filter((l) => l.tMs >= t && l.tMs < t + 30000),
      });
      if (t + 30000 >= video.durationMs) break;
    }
    return list;
  });
  function finish(batches: BatchComparisonResult[], clock: () => number): Pick<SoloResult,'status'|'match'> {
    if (batches.length !== pages.length || batches.some((b,i) => b.batchIndex !== i ||
      b.batchTotal !== pages.length || b.results.length !== 1 ||
      b.results[0]?.candidateAlias !== pages[i]!.candidateAlias)) return {status:'incomplete',match:null};
    if (!queryLandmarks.length) return {status:'weak',match:null};
    const result = mergeCandidateBatches(batches, thresholds, new Set());
    if (result.status !== 'matched') return { status: result.status, match: null };
    const winner = candidates.find((c) => alias(c.video.versionId) === result.topCandidateAlias);
    if (!winner || result.shiftMs === null) return { status: 'incomplete', match: null };
    const bounds = deriveProposalBoundsOnB(result.shiftMs, lengthMs, instantRelMs, winner.video.durationMs);
    if (!bounds) return { status: 'weak', match: null };
    const offsetMs = result.shiftMs - startMs;
    const a = source.video.captureMs, b = winner.video.captureMs;
    const match: SoloMatch = {
      ...(a !== undefined && b !== undefined && Math.abs(a - b - offsetMs) <= 1000
        ? { clocksAgree: true as const } : {}),
      sourceId: source.video.recordingId,
      sourceVersionId: source.video.versionId,
      targetId: winner.video.recordingId,
      targetVersionId: winner.video.versionId,
      instantMs,
      startMs: bounds.startB - offsetMs,
      endMs: bounds.endB - offsetMs,
      offsetMs,
      supportCount: result.supportCount,
      weightedScore: result.weightedScore,
      competingScore: result.competingScore,
      foundAt: new Date(clock()).toISOString(),
    };
    if (similarFrames(source.pictures, winner.pictures, match)) return { status: 'copy', match: null };
    return { status: 'matched', match };
  }
  return { finish, pages: pages.map((page,batchIndex) => ({
    queryLandmarks, instantRelMs, lengthMs, batchIndex, batchTotal: pages.length, candidates: [page],
  })) };
}
