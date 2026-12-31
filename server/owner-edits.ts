import type { IndexedVideo } from './personal-match.js';

type Samples = Pick<IndexedVideo, 'pictures' | 'landmarks'> & { video: { durationMs: number } };
const frameMs = 500;
const pixels = 12 * 12;

// Group only a whole, uniquely placed re-encode in one owner's private index.
// The looser per-window resemblance check in findAngle is only a veto. It
// cannot remove a rival and let another camera win.
export function editStart(short: Samples, full: Samples): number | undefined {
  const duration = short.video.durationMs;
  const frames = Math.floor(duration / frameMs);
  if (frames < 8 || short.pictures.length < frames * pixels || !short.landmarks.length) return;
  const last = Math.floor((full.video.durationMs - duration) / frameMs);
  let start: number | undefined;
  positions: for (let pos = 0; pos <= last; pos++) {
    const origin = pos * pixels;
    if (origin + frames * pixels > full.pictures.length) break;
    let changes = 0;
    for (let i = 0; i < frames; i++) {
      let distance = 0, moving = false;
      for (let j = i * pixels; j < (i + 1) * pixels; j++) {
        const a = short.pictures[j]!, b = full.pictures[origin + j]!;
        if (Math.abs(a - b) > 5) continue positions;
        distance += Math.abs(a - b);
        if (i && Math.abs(a - short.pictures[j - pixels]!) >= 8 &&
            Math.abs(b - full.pictures[origin + j - pixels]!) >= 8) moving = true;
      }
      if (distance > pixels) continue positions;
      if (moving) changes++;
    }
    // Still slides, repeated sequences and incomplete evidence stay eligible.
    if (changes < 3 || start !== undefined) return;
    start = pos * frameMs;
  }
  if (start === undefined) return;
  // Require exact hash AND timestamp agreement across the shorter recording,
  // including both ends. A similar-looking scene with unrelated sound stays in.
  const bins = Array.from({length: Math.floor(duration / 2000)}, () => ({
    total: 0, exact: 0, times: new Set<number>(),
  }));
  let cursor = 0;
  for (const {hash, tMs} of short.landmarks) {
    const bin = bins[Math.floor(tMs * bins.length / duration)];
    if (!bin) return;
    bin.total++;
    const time = tMs + start;
    while (cursor < full.landmarks.length && full.landmarks[cursor]!.tMs < time) cursor++;
    for (let k = cursor; k < full.landmarks.length && full.landmarks[k]!.tMs === time; k++) {
      if (full.landmarks[k]!.hash !== hash) continue;
      bin.exact++;
      bin.times.add(tMs);
      break;
    }
  }
  if (bins.every(b => b.times.size >= 8 && b.exact >= b.total * 0.6)) return start;
}

export function ownerViews(entries: IndexedVideo[]) {
  const originals: IndexedVideo[] = [];
  const edits = new Map<IndexedVideo, { original: IndexedVideo; start: number }>();
  for (const clip of [...entries].sort((a, b) => b.video.durationMs - a.video.durationMs)) {
    let parent;
    for (const original of originals) {
      const start = editStart(clip, original);
      if (start === undefined) continue;
      if (parent) {
        parent = undefined;
        break;
      }
      parent = { original, start };
    }
    if (parent) edits.set(clip, parent);
    else originals.push(clip);
  }
  // Preserve upload order within each priority. An explicit selection in
  // an edit keeps its own clock and is never compared with its parent.
  const views = entries.filter(e => !edits.has(e));
  // Start with likely concurrent cameras. Unknown or disagreeing clocks
  // never exclude a recording or remove a competing sound match.
  const concurrent = new Set<IndexedVideo>();
  for (const a of views) {
    const start = a.video.captureMs;
    if (start === undefined) continue;
    if (views.some(b => b !== a && b.video.captureMs !== undefined &&
      b.video.captureMs < start + a.video.durationMs && start < b.video.captureMs + b.video.durationMs))
      concurrent.add(a);
  }
  views.sort((a, b) => Number(concurrent.has(b)) - Number(concurrent.has(a)));
  return {
    views,
    candidates(source: IndexedVideo) {
      const parent = edits.get(source)?.original;
      return parent ? views.filter(v => v !== parent) : views;
    },
    hasEditAt(source: IndexedVideo, instant: number) {
      if (edits.has(source)) return true;
      for (const [edit, { original, start }] of edits) {
        if (source === original && instant >= start && instant < start + edit.video.durationMs) return true;
      }
      return false;
    },
  };
}
