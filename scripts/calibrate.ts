import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeCandidateBatches } from '../server/agent/candidates.js';
import { extractPcmWindow } from '../server/media/audio.js';
import { compareLandmarksBatch, type ComparisonThresholds } from '../server/media/compare.js';
import { EXTRACTOR_VERSION, extractSpectralLandmarks } from '../server/media/features.js';
import { probeMediaFile } from '../server/media/probe.js';
import { computeSourceLagMs, toWireQueryCoords } from '../shared/timing.js';

interface TuningTrial {
  alias: string;
  kind: 'positive' | 'negative';
  startOrder?: 'a_first' | 'b_first' | 'simultaneous';
  aPath: string;
  windowStartMs: number;
  windowEndMs: number;
  selectedMs: number;
  expectedLagMs?: number;
  expectedWinnerAlias?: string;
  candidates: Array<{ alias: string; path: string }>;
}

interface TuningManifest {
  trials: TuningTrial[];
}

function findRepoRoot(startDir: string): string {
  let cur = path.resolve(startDir);
  while (true) {
    if (fs.existsSync(path.join(cur, 'package.json'))) return cur;
    const parent = path.dirname(cur);
    if (parent === cur) return path.resolve(startDir);
    cur = parent;
  }
}

export async function runCalibration(manifestPath: string, outPath?: string): Promise<{
  selected: ComparisonThresholds;
  score: { correctPositives: number; totalPositives: number; falseAccepts: number; worstErrorMs: number };
}> {
  if (!manifestPath || !fs.existsSync(manifestPath)) {
    throw new Error(`Tuning manifest not found: ${manifestPath}`);
  }
  const rawText = fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, '');
  const manifestDigest = crypto.createHash('sha256').update(rawText).digest('hex');
  const manifest = JSON.parse(rawText) as TuningManifest;

  const positives = manifest.trials.filter((t) => t.kind === 'positive');
  const negatives = manifest.trials.filter((t) => t.kind === 'negative');
  if (positives.length < 6 || negatives.length < 6) {
    throw new Error(`Calibration requires at least 6 true overlaps and 6 hard negatives (got ${positives.length}+${negatives.length}).`);
  }

  // Extract features once per unique file path.
  const candCache = new Map<string, { landmarks: ReturnType<typeof extractSpectralLandmarks>['landmarks']; durationMs: number }>();
  async function getCandFeatures(filePath: string) {
    const cached = candCache.get(filePath);
    if (cached) return cached;
    const p = await probeMediaFile(filePath);
    const pcm = await extractPcmWindow(filePath, 0, p.durationMs);
    const lm = extractSpectralLandmarks(pcm.samples, pcm.sampleRateHz, 0, p.durationMs);
    const entry = { landmarks: lm.landmarks, durationMs: p.durationMs };
    candCache.set(filePath, entry);
    return entry;
  }

  const prepared: Array<{
    trial: TuningTrial;
    queryLandmarks: ReturnType<typeof extractSpectralLandmarks>['landmarks'];
    instantRelMs: number;
    lengthMs: number;
    candidates: Array<{ candidateAlias: string; landmarks: ReturnType<typeof extractSpectralLandmarks>['landmarks'] }>;
  }> = [];

  for (const trial of manifest.trials) {
    const pA = await probeMediaFile(trial.aPath);
    const wire = toWireQueryCoords({
      startMs: trial.windowStartMs,
      instantMs: trial.selectedMs,
      endMs: trial.windowEndMs,
      durationA: pA.durationMs,
    });
    const pcmA = await extractPcmWindow(trial.aPath, trial.windowStartMs, trial.windowEndMs);
    const qLm = extractSpectralLandmarks(pcmA.samples, pcmA.sampleRateHz, 0, pcmA.endMs - pcmA.startMs);
    const cands: Array<{ candidateAlias: string; landmarks: ReturnType<typeof extractSpectralLandmarks>['landmarks'] }> = [];
    for (const c of trial.candidates) {
      const cf = await getCandFeatures(c.path);
      cands.push({ candidateAlias: c.alias, landmarks: cf.landmarks });
    }
    prepared.push({ trial, queryLandmarks: qLm.landmarks, instantRelMs: wire.instantMs, lengthMs: wire.lengthMs, candidates: cands });
  }

  const gridAnchors = [4, 8, 12];
  const gridSpreads = [500, 1000, 1500];
  const gridRatios = [1.25, 1.5, 2.0];

  let best: {
    thresholds: ComparisonThresholds;
    correct: number;
    worstErrorMs: number;
    startOrders: Set<string>;
  } | null = null;

  for (const minAnchors of gridAnchors) {
    for (const minSpreadMs of gridSpreads) {
      for (const minWinnerRunnerRatio of gridRatios) {
        const thresholds: ComparisonThresholds = {
          version: `cal-a${minAnchors}-s${minSpreadMs}-r${minWinnerRunnerRatio}`,
          extractorVersion: EXTRACTOR_VERSION,
          lagBinMs: 10,
          minAnchors,
          minSpreadMs,
          minBins: 2,
          minWinnerRunnerRatio,
          competingSeparationMs: 100,
          calibratedAt: new Date().toISOString(),
          tuningManifestDigest: manifestDigest,
        };

        let falseAccepts = 0;
        let correct = 0;
        let worstErrorMs = 0;
        let badError = false;
        const startOrders = new Set<string>();

        for (const item of prepared) {
          const batch = compareLandmarksBatch({
            queryLandmarks: item.queryLandmarks,
            instantRelMs: item.instantRelMs,
            lengthMs: item.lengthMs,
            batchIndex: 0,
            batchTotal: 1,
            candidates: item.candidates,
            thresholds,
          });
          const merged = mergeCandidateBatches([batch], thresholds, new Set());
          if (item.trial.kind === 'negative') {
            if (merged.status === 'matched') falseAccepts += 1;
          } else if (merged.status === 'matched' && merged.shiftMs !== null) {
            const lag = computeSourceLagMs(merged.shiftMs, item.trial.windowStartMs);
            const absErr = item.trial.expectedLagMs !== undefined ? Math.abs(lag - item.trial.expectedLagMs) : 9999;
            const winnerOk = !item.trial.expectedWinnerAlias || merged.topCandidateAlias === item.trial.expectedWinnerAlias;
            if (!winnerOk || absErr >= 100) {
              badError = true;
              falseAccepts += 1;
            } else {
              correct += 1;
              if (absErr > worstErrorMs) worstErrorMs = absErr;
              if (item.trial.startOrder) startOrders.add(item.trial.startOrder);
            }
          }
        }

        if (falseAccepts > 0 || badError || correct === 0) continue;
        if (!startOrders.has('a_first') || !startOrders.has('b_first')) continue;

        if (
          !best ||
          correct > best.correct ||
          (correct === best.correct && worstErrorMs < best.worstErrorMs) ||
          (correct === best.correct && worstErrorMs === best.worstErrorMs && minAnchors > best.thresholds.minAnchors) ||
          (correct === best.correct &&
            worstErrorMs === best.worstErrorMs &&
            minAnchors === best.thresholds.minAnchors &&
            minSpreadMs > best.thresholds.minSpreadMs) ||
          (correct === best.correct &&
            worstErrorMs === best.worstErrorMs &&
            minAnchors === best.thresholds.minAnchors &&
            minSpreadMs === best.thresholds.minSpreadMs &&
            minWinnerRunnerRatio > best.thresholds.minWinnerRunnerRatio)
        ) {
          best = { thresholds, correct, worstErrorMs, startOrders };
        }
      }
    }
  }

  if (!best) {
    throw new Error('No calibration grid configuration satisfied zero false accepts, <100 ms error, and both start orders.');
  }

  const repoRoot = findRepoRoot(path.dirname(fileURLToPath(import.meta.url)));
  const targetOut = outPath ?? path.join(repoRoot, 'server', 'media', 'thresholds.json');
  fs.mkdirSync(path.dirname(targetOut), { recursive: true });
  fs.writeFileSync(targetOut, `${JSON.stringify(best.thresholds, null, 2)}\n`, 'utf8');

  return {
    selected: best.thresholds,
    score: {
      correctPositives: best.correct,
      totalPositives: positives.length,
      falseAccepts: 0,
      worstErrorMs: best.worstErrorMs,
    },
  };
}

function isDirectCli(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (isDirectCli()) {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--manifest');
  const manifestPath = (idx >= 0 ? args[idx + 1] : undefined) ?? process.env.COUNTERSHOT_TEST_MANIFEST ?? '';
  void runCalibration(manifestPath)
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
