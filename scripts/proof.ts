import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractPcmWindow } from '../server/media/audio.js';
import { MediaError } from '../server/media/limits.js';
import { probeMediaFile } from '../server/media/probe.js';
import {
  computeShiftMs,
  computeSourceLagMs,
  intersectApprovedOnB,
  restorePlacementOnA,
  toWireQueryCoords,
} from '../shared/timing.js';
import {
  scoreEnvelopeBaseline,
  scoreNearestDateBaseline,
  type BaselineClip,
} from './baselines.js';

export interface BlindedProofTrial {
  alias: string;
  aPath: string;
  windowStartMs: number;
  windowEndMs: number;
  selectedMs: number;
  recordedAtA?: string | undefined;
  candidates: Array<{ alias: string; path: string; recordedAt?: string | undefined }>;
}

const PERMITTED_BLINDED_KEYS = new Set([
  'alias',
  'aPath',
  'bPath',
  'windowStartMs',
  'windowEndMs',
  'selectedMs',
  'recordedAtA',
  'recordedAtB',
  'candidates',
]);

export function stripTruthForSearch(raw: Record<string, unknown>): Record<string, unknown> {
  const blinded: Record<string, unknown> = {};
  for (const key of Object.keys(raw)) {
    if (PERMITTED_BLINDED_KEYS.has(key)) {
      const value = raw[key];
      blinded[key] = key === 'candidates' && Array.isArray(value)
        ? value.map(({ alias, path, recordedAt }: BlindedProofTrial['candidates'][number]) =>
            ({ alias, path, ...(recordedAt !== undefined ? { recordedAt } : {}) }))
        : value;
    }
  }
  return blinded;
}

interface ManifestTrial {
  alias: string;
  kind: 'positive' | 'negative';
  containsClap?: boolean;
  startOrder?: 'a_first' | 'b_first' | 'simultaneous';
  aPath: string;
  bPath?: string;
  windowStartMs: number;
  windowEndMs: number;
  selectedMs: number;
  expectedLagMs?: number;
  recordedAtA?: string;
  candidates: Array<{ alias: string; path: string; recordedAt?: string }>;
}

interface ProofManifest {
  trials: ManifestTrial[];
}

export interface ProofTrialOutcome {
  alias: string;
  kind: 'positive' | 'negative';
  envelopeStatus: string;
  topCandidateAlias: string | null;
  runnerUpAlias: string | null;
  measuredLagMs: number | null;
  timingErrorMs: number | null;
  overlapMs: number;
  nearestDateChoice: string | null;
  missingDates: string[];
  dualViewCheck: 'ok' | 'not_applicable' | 'failed';
  pass: boolean;
  reason: string;
}

export interface ProofSummaryReport {
  passed: boolean;
  positiveCount: number;
  positiveWithin100Ms: number;
  negativeCount: number;
  negativeRefused: number;
  hasBothStartOrders: boolean;
  hasClapFreeSuccess: boolean;
  medianAbsErrorMs: number | null;
  worstAbsErrorMs: number | null;
  outcomes: ProofTrialOutcome[];
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export async function runProofEvaluation(manifestPath: string): Promise<ProofSummaryReport> {
  if (!manifestPath || !fs.existsSync(manifestPath)) {
    throw new Error(`Proof manifest not found: ${manifestPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as ProofManifest;
  if (!Array.isArray(manifest.trials) || manifest.trials.length === 0) {
    throw new Error('Proof manifest must define a non-empty trials array.');
  }

  const outcomes: ProofTrialOutcome[] = [];
  const absErrors: number[] = [];
  const successOrders = new Set<string>();
  let hasClapFreeSuccess = false;
  let positiveCount = 0;
  let positiveWithin100Ms = 0;
  let negativeCount = 0;
  let negativeRefused = 0;

  for (const rawTrial of manifest.trials) {
    const blinded = stripTruthForSearch(rawTrial as unknown as Record<string, unknown>);
    const alias = String(blinded.alias);
    const aPath = String(blinded.aPath);
    const windowStartMs = Number(blinded.windowStartMs);
    const windowEndMs = Number(blinded.windowEndMs);
    const selectedMs = Number(blinded.selectedMs);
    const rawCandidates = (blinded.candidates as Array<{ alias: string; path: string; recordedAt?: string }>) ?? [];

    let queryClip: BaselineClip;
    const probeA = await probeMediaFile(aPath);
    try {
      const pcmA = await extractPcmWindow(aPath, 0, probeA.durationMs);
      queryClip = { alias, samples: pcmA.samples, sampleRateHz: pcmA.sampleRateHz, recordedAt: rawTrial.recordedAtA };
    } catch (err) {
      const reason = err instanceof MediaError ? `${err.code}: ${err.message}` : String(err);
      outcomes.push({
        alias,
        kind: rawTrial.kind,
        envelopeStatus: 'unusable_input',
        topCandidateAlias: null,
        runnerUpAlias: null,
        measuredLagMs: null,
        timingErrorMs: null,
        overlapMs: 0,
        nearestDateChoice: null,
        missingDates: [],
        dualViewCheck: 'not_applicable',
        pass: false,
        reason,
      });
      if (rawTrial.kind === 'negative') {
        negativeCount += 1;
      } else {
        positiveCount += 1;
      }
      continue;
    }

    const candClips: BaselineClip[] = [];
    const candDurations = new Map<string, number>();
    for (const c of rawCandidates) {
      const probeC = await probeMediaFile(c.path);
      candDurations.set(c.alias, probeC.durationMs);
      const pcmC = await extractPcmWindow(c.path, 0, probeC.durationMs);
      candClips.push({ alias: c.alias, samples: pcmC.samples, sampleRateHz: pcmC.sampleRateHz, recordedAt: c.recordedAt });
    }

    const envRes = scoreEnvelopeBaseline(queryClip, candClips, { windowStartMs, windowEndMs });
    const dateRes = scoreNearestDateBaseline(
      { alias, recordedAt: rawTrial.recordedAtA },
      rawCandidates.map((c) => ({ alias: c.alias, recordedAt: c.recordedAt })),
    );

    if (rawTrial.kind === 'positive') {
      positiveCount += 1;
      const errMs =
        envRes.lagMs !== null && rawTrial.expectedLagMs !== undefined
          ? envRes.lagMs - rawTrial.expectedLagMs
          : null;
      const absErr = errMs !== null ? Math.abs(errMs) : null;
      let dualViewCheck: 'ok' | 'not_applicable' | 'failed' = 'not_applicable';

      if (envRes.status === 'matched' && envRes.topCandidateAlias && envRes.lagMs !== null) {
        const durB = candDurations.get(envRes.topCandidateAlias) ?? 0;
        try {
          const wire = toWireQueryCoords({
            startMs: windowStartMs,
            instantMs: selectedMs,
            endMs: windowEndMs,
            durationA: probeA.durationMs,
          });
          const shiftMs = computeShiftMs(selectedMs + envRes.lagMs, wire.instantMs);
          const approved = intersectApprovedOnB({
            shiftMs,
            lengthMs: wire.lengthMs,
            instantRelMs: wire.instantMs,
            durationB: durB,
            trimStartB: Math.max(0, shiftMs),
            trimEndB: Math.min(durB, shiftMs + wire.lengthMs),
          });
          const restored = restorePlacementOnA({
            requestStartA: windowStartMs,
            requestEndA: windowEndMs,
            durationA: probeA.durationMs,
            selectedA: selectedMs,
            placement: approved,
          });
          dualViewCheck = computeSourceLagMs(shiftMs, windowStartMs) === restored.sourceLagMs ? 'ok' : 'failed';
        } catch {
          dualViewCheck = 'failed';
        }
      }

      const pass =
        envRes.status === 'matched' &&
        absErr !== null &&
        absErr < 100 &&
        dualViewCheck === 'ok';
      if (pass && absErr !== null) {
        positiveWithin100Ms += 1;
        absErrors.push(absErr);
        if (rawTrial.startOrder) successOrders.add(rawTrial.startOrder);
        if (rawTrial.containsClap === false) hasClapFreeSuccess = true;
      }

      outcomes.push({
        alias,
        kind: 'positive',
        envelopeStatus: envRes.status,
        topCandidateAlias: envRes.topCandidateAlias,
        runnerUpAlias: envRes.runnerUpAlias,
        measuredLagMs: envRes.lagMs,
        timingErrorMs: errMs,
        overlapMs: envRes.overlapMs,
        nearestDateChoice: dateRes.topCandidateAlias,
        missingDates: dateRes.missingDateAliases,
        dualViewCheck,
        pass,
        reason: envRes.reason,
      });
    } else {
      negativeCount += 1;
      const refused = envRes.status !== 'matched';
      if (refused) negativeRefused += 1;
      outcomes.push({
        alias,
        kind: 'negative',
        envelopeStatus: envRes.status,
        topCandidateAlias: envRes.topCandidateAlias,
        runnerUpAlias: envRes.runnerUpAlias,
        measuredLagMs: envRes.lagMs,
        timingErrorMs: null,
        overlapMs: envRes.overlapMs,
        nearestDateChoice: dateRes.topCandidateAlias,
        missingDates: dateRes.missingDateAliases,
        dualViewCheck: 'not_applicable',
        pass: refused,
        reason: envRes.reason,
      });
    }
  }

  const hasBothStartOrders = successOrders.has('a_first') && successOrders.has('b_first');
  const passed =
    positiveWithin100Ms >= 3 &&
    negativeRefused >= 3 &&
    negativeRefused === negativeCount &&
    hasBothStartOrders &&
    hasClapFreeSuccess;

  return {
    passed,
    positiveCount,
    positiveWithin100Ms,
    negativeCount,
    negativeRefused,
    hasBothStartOrders,
    hasClapFreeSuccess,
    medianAbsErrorMs: median(absErrors),
    worstAbsErrorMs: absErrors.length > 0 ? Math.max(...absErrors) : null,
    outcomes,
  };
}

function isDirectCli(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (isDirectCli()) {
  const args = process.argv.slice(2);
  const mIdx = args.indexOf('--manifest');
  const manifestPath = (mIdx >= 0 ? args[mIdx + 1] : undefined) ?? process.env.COUNTERSHOT_TEST_MANIFEST ?? '';
  void runProofEvaluation(manifestPath)
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
