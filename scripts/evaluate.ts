// Local reference runner. It cannot produce live sponsor or deployed latency evidence.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { extractPcmWindow } from '../server/media/audio.js';
import { recordingLandmarks } from '../server/agent/index.js';
import { extractSpectralLandmarks, EXTRACTOR_VERSION } from '../server/media/features.js';
import { DEFAULT_RESOURCE_LIMITS, MediaError } from '../server/media/limits.js';
import { project, ranges, PROJECTION, type Projection } from '../server/media/projection.js';
import { probeMediaFile } from '../server/media/probe.js';
import { compareLandmarksBatch, loadThresholds } from '../server/media/compare.js';
import { deriveProposalBoundsOnB, mergeCandidateBatches } from '../server/agent/candidates.js';
import { computeSourceLagMs, toWireQueryCoords } from '../shared/timing.js';
import { scoreEnvelopeBaseline, scoreNearestDateBaseline } from './baselines.js';
import { methods, rankings, score, type Prediction, type Truth, type Decision } from './evaluation-score.js';

type Clip = { alias: string; file: string; sha256: string; recordedAt?: string };
type Trial = {
  id: string;
  query: Clip;
  candidates: Clip[];
  startMs: number;
  endMs: number;
  selectedMs: number;
  dependencies: string[];
};
type Manifest = {
  kind: 'synthetic' | 'held-out';
  trials: Trial[];
  answersDigest: string;
  excludedEvents: string[];
};
const hash = (x: string | Buffer) => createHash('sha256').update(x).digest('hex');
const opaque = (id: string) => typeof id === 'string' && /^[\w-]{1,64}$/.test(id);
function check(value: unknown): asserts value {
  if (!value) throw Error('Invalid private evaluation input');
}
function media(clip: Clip, base: string) {
  check(opaque(clip.alias) && typeof clip.file === 'string');
  const file = fs.realpathSync(path.resolve(base, clip.file));
  check(file.startsWith(base + path.sep) && fs.statSync(file).isFile() && fs.statSync(file).size < 31457280);
  check(hash(fs.readFileSync(file)) === clip.sha256);
  return file;
}
function rank(q: Projection, windows: { alias: string; start: number; end: number; vector: Projection }[]) {
  const sparse = new Map(q.sparse.indices.map((n, i) => [n, q.sparse.values[i]!]));
  const items = windows.map(({ alias, start, end, vector }) => ({
    hit: { alias, start, end },
    sparse: vector.sparse.indices.reduce(
      (sum, n, i) => sum + (sparse.get(n) ?? 0) * vector.sparse.values[i]!,
      0,
    ),
    dense: vector.dense.reduce((sum, n, i) => sum + n * q.dense[i]!, 0),
    fused: 0,
  }));
  for (const k of ['sparse', 'dense'] as const) {
    [...items]
      .sort((a, b) => b[k] - a[k])
      .forEach((item, i) => {
        if (item[k] > 0) item.fused += 1 / (61 + i);
      });
  }
  return (k: (typeof rankings)[number]) =>
    [...items]
      .filter((i) => i[k] > 0)
      .sort((a, b) => b[k] - a[k])
      .slice(0, 80)
      .map((i) => i.hit);
}
async function predict(trial: Trial, base: string): Promise<Prediction> {
  const { id, selectedMs, startMs, endMs, dependencies } = trial;
  const begun = performance.now();
  const thresholds = loadThresholds();
  const queryFile = media(trial.query, base);
  const { durationMs: durationA } = await probeMediaFile(queryFile);
  const { instantMs, lengthMs } = toWireQueryCoords({ instantMs: selectedMs, startMs, endMs, durationA });
  const query = await extractPcmWindow(queryFile, startMs, endMs).catch((e: unknown) => {
    if (e instanceof MediaError && e.code === 'quiet_interval') return null;
    throw e;
  });
  const candidates: Array<
    import('./baselines.js').BaselineClip & {
      durationMs: number;
      landmarks: Awaited<ReturnType<typeof recordingLandmarks>>;
    }
  > = [];
  for (const clip of trial.candidates) {
    const file = media(clip, base);
    const { durationMs } = await probeMediaFile(file);
    const pcm = await extractPcmWindow(file, 0, durationMs, undefined, { silenceRmsThreshold: 0 });
    const landmarks = await recordingLandmarks({ durationMs, privatePath: file }, () => {});
    candidates.push({
      alias: clip.alias,
      recordedAt: clip.recordedAt,
      durationMs,
      samples: pcm.samples,
      sampleRateHz: pcm.sampleRateHz,
      landmarks,
    });
  }
  const prepared = performance.now();
  const covered = (alias: string | null, lag: number | null) =>
    lag !== null &&
    alias !== null &&
    !!deriveProposalBoundsOnB(
      lag + startMs,
      lengthMs,
      instantMs,
      candidates.find((c) => c.alias === alias)!.durationMs,
    );
  const date = scoreNearestDateBaseline(trial.query, candidates);
  const top = date.topCandidateAlias;
  const lag = top
    ? Date.parse(trial.query.recordedAt!) - Date.parse(candidates.find((c) => c.alias === top)!.recordedAt!)
    : null;
  const dateDecision: Decision = {
    top,
    lag,
    state: covered(top, lag) ? 'matched' : 'abstained',
    covered: covered(top, lag),
    runner: date.rankedAliases[1]?.alias ?? null,
    ms: performance.now() - prepared,
    missingDates: date.missingDateAliases,
  };
  if (!query) {
    const quiet: Decision = {
      top: null,
      runner: null,
      lag: null,
      state: 'quiet',
      covered: false,
      ms: 0,
      first: [],
    };
    return {
      id,
      selectedMs,
      dependencies,
      preparationMs: prepared - begun,
      methods: {
        date: dateDecision,
        envelope: quiet,
        exhaustive: quiet,
        sparse: quiet,
        dense: quiet,
        fused: quiet,
      },
    };
  }
  const before = performance.now();
  const env = scoreEnvelopeBaseline(
    { alias: trial.query.alias, samples: query.samples, sampleRateHz: query.sampleRateHz },
    candidates,
  );
  const envLag = env.lagMs === null ? null : computeSourceLagMs(env.lagMs, startMs);
  const envelope: Decision = {
    top: env.topCandidateAlias,
    runner: env.runnerUpAlias,
    lag: envLag,
    state: env.status,
    covered: covered(env.topCandidateAlias, envLag),
    ms: performance.now() - before,
  };
  const start = performance.now();
  const { landmarks: queryLandmarks } = extractSpectralLandmarks(
    query.samples,
    query.sampleRateHz,
    0,
    lengthMs,
  );
  const pages: (typeof candidates)[] = [];
  let count = 0;
  for (const original of candidates) {
    for (let start = 0; start < original.durationMs; start += 20000) {
      const end = start + 30000;
      const c = { ...original, landmarks: original.landmarks.filter((l) => l.tMs >= start && l.tMs < end) };
      const n = c.landmarks.length;
      check(n <= DEFAULT_RESOURCE_LIMITS.comparisonMaxLandmarks);
      if (
        !pages.length ||
        pages.at(-1)!.some((v) => v.alias === c.alias) ||
        pages.at(-1)!.length >= 10 ||
        count + n > DEFAULT_RESOURCE_LIMITS.comparisonMaxLandmarks
      ) {
        pages.push([]);
        count = 0;
      }
      pages.at(-1)!.push(c);
      count += n;
      if (end >= original.durationMs) break;
    }
  }
  const results = pages.map((page, batchIndex) =>
    compareLandmarksBatch({
      queryLandmarks,
      instantRelMs: instantMs,
      lengthMs,
      batchIndex,
      batchTotal: pages.length,
      candidates: page.map((c) => ({ candidateAlias: c.alias, landmarks: c.landmarks })),
      thresholds,
    }),
  );
  const result = mergeCandidateBatches(results, thresholds, new Set());
  const offset = result.shiftMs === null ? null : computeSourceLagMs(result.shiftMs, startMs);
  const exhaustive: Decision = {
    top: result.topCandidateAlias,
    lag: offset,
    runner: result.alternatives[0]?.candidateAlias ?? null,
    state: result.status,
    covered: covered(result.topCandidateAlias, offset),
    ms: performance.now() - start,
  };
  const retrievalStart = performance.now();
  const q = project(queryLandmarks, 0, lengthMs);
  const windows = candidates.flatMap((c) =>
    ranges(c.durationMs).flatMap(([start, end]) => {
      const vector = project(c.landmarks, start, end);
      return vector ? [{ alias: c.alias, start, end, vector }] : [];
    }),
  );
  const ordered = q ? rank(q, windows) : () => [];
  const sharedRankingMs = performance.now() - retrievalStart;
  const decisions = { date: dateDecision, envelope, exhaustive } as Prediction['methods'];
  for (const mode of rankings) {
    const tick = performance.now();
    const hits = ordered(mode),
      first = hits.slice(0, 20);
    const rival = result.alternatives
      .filter(
        (r) =>
          r.coversInstant &&
          r.supportCount >= thresholds.minAnchors &&
          r.spreadMs >= thresholds.minSpreadMs &&
          r.binCount >= thresholds.minBins,
      )
      .map((r) => r.candidateAlias);
    if (result.topCandidateAlias && ['matched', 'ambiguous'].includes(result.status))
      rival.push(result.topCandidateAlias);
    const missing = rival.some((a) => !first.some((h) => h.alias === a));
    const blocked = rival.some((a) => !hits.some((h) => h.alias === a));
    decisions[mode] = {
      ...exhaustive,
      first,
      ...(missing ? { expanded: hits } : {}),
      state: blocked ? 'incomplete' : result.status,
      ms: exhaustive.ms + sharedRankingMs + performance.now() - tick,
    };
  }
  return { id, selectedMs, dependencies, methods: decisions, preparationMs: prepared - begun } as Prediction;
}
export async function evaluate(file: string, freeze?: string) {
  const manifestPath = fs.realpathSync(file),
    base = path.dirname(manifestPath),
    repo = fs.realpathSync(process.cwd());
  check(base !== repo && !base.startsWith(repo + path.sep) && base !== path.parse(base).root);
  const bytes = fs.readFileSync(manifestPath);
  const m = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')) as Manifest;
  check(m.kind === 'synthetic' || (m.kind === 'held-out' && freeze === hash(bytes)));
  check(Array.isArray(m.trials) && m.trials.length > 0 && (m.kind === 'synthetic' || m.trials.length === 40));
  check(
    new Set(m.trials.map((t) => t.id)).size === m.trials.length && /^[a-f0-9]{64}$/.test(m.answersDigest),
  );
  const predictions: Prediction[] = [];
  for (const t of m.trials) {
    check(
      opaque(t.id) &&
        t.candidates.length > 0 &&
        new Set([t.query, ...t.candidates].map((c) => c.alias)).size === t.candidates.length + 1,
    );
    check(
      t.dependencies.length > 0 && t.dependencies.every((d) => opaque(d) && !m.excludedEvents.includes(d)),
    );
    try {
      predictions.push(await predict(t, base));
    } catch {
      const decisions = Object.fromEntries(
        methods.map((method): [string, Decision] => [
          method,
          { state: 'incomplete', ms: 0, top: null, lag: null, runner: null, covered: false, first: [] },
        ]),
      ) as Prediction['methods'];
      predictions.push({
        id: t.id,
        selectedMs: t.selectedMs,
        dependencies: t.dependencies,
        methods: decisions,
      });
    }
  }
  const evidence = {
    mode: 'local-reference',
    manifest: hash(bytes),
    thresholds: loadThresholds().version,
    extractor: EXTRACTOR_VERSION,
    projection: PROJECTION,
    providerCalls: 0,
    providerCostUsd: 0,
    predictions,
  };
  const target = path.join(base, 'predictions-' + hash(bytes).slice(0, 16) + '.json');
  fs.writeFileSync(target, JSON.stringify(evidence), { mode: 0o600, flag: 'wx', flush: true });
  const labels = path.join(base, 'answers.json');
  check(fs.lstatSync(labels).isFile());
  const answers = fs.readFileSync(labels);
  check(hash(answers) === m.answersDigest);
  const scored = score(predictions, JSON.parse(answers.toString('utf8')) as Truth[]);
  check(m.kind === 'synthetic' || (scored.positives === 20 && scored.negatives === 20));
  const result = { ...evidence, ...scored };
  fs.writeFileSync(path.join(base, 'results-' + hash(bytes).slice(0, 16) + '.json'), JSON.stringify(result), {
    flag: 'wx',
    mode: 0o600,
  });
  return result;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [flag, file, opt, freeze, ...rest] = process.argv.slice(2);
  if (
    flag !== '--manifest' ||
    !file ||
    rest.length ||
    (opt !== undefined && (opt !== '--freeze' || !freeze))
  ) {
    console.error('Use --manifest <private manifest> and --freeze <approved digest> for held-out work.');
    process.exitCode = 2;
  } else {
    try {
      const { mode, positives, negatives, metrics } = await evaluate(file, freeze);
      console.log(JSON.stringify({ mode, positives, negatives, metrics }));
      const fused = metrics.find((m) => m.method === 'fused')!;
      if (
        fused.incomplete ||
        (positives === 20 && (fused.correct < 18 || fused.falseAccepts || fused.recall[2]!.window < 18))
      )
        process.exitCode = 1;
    } catch {
      console.error('Evaluation refused. Check the private inputs, freeze and existing receipts.');
      process.exitCode = 2;
    }
  }
}
