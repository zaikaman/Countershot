import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StoredLandmark } from '../store/features.js';
import { EXTRACTOR_VERSION } from './features.js';

export interface ComparisonThresholds {
  version: string;
  extractorVersion: string;
  lagBinMs: number;
  minAnchors: number;
  minSpreadMs: number;
  minBins: number;
  minWinnerRunnerRatio: number;
  competingSeparationMs: number;
  keyFreqReference?: Record<string, number>;
  calibratedAt?: string;
  tuningManifestDigest?: string;
}

export const DEFAULT_THRESHOLDS: Readonly<ComparisonThresholds> = Object.freeze({
  version: 'default-v1',
  extractorVersion: EXTRACTOR_VERSION,
  lagBinMs: 10,
  minAnchors: 4,
  minSpreadMs: 500,
  minBins: 2,
  minWinnerRunnerRatio: 1.5,
  competingSeparationMs: 100,
});

export interface CandidateMatchResult {
  candidateAlias: string;
  shiftMs: number | null;
  supportCount: number;
  weightedScore: number;
  spreadMs: number;
  binCount: number;
  competingLagScore: number;
  coversInstant: boolean;
}

export interface BatchComparisonResult {
  batchIndex: number;
  batchTotal: number;
  results: CandidateMatchResult[];
}

export function loadThresholds(): ComparisonThresholds {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const candidate = path.join(dir, 'thresholds.json');
  const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as ComparisonThresholds;
  if (parsed.extractorVersion !== EXTRACTOR_VERSION ||
      ![parsed.lagBinMs, parsed.minAnchors, parsed.minSpreadMs, parsed.minBins, parsed.competingSeparationMs]
        .every(n => Number.isSafeInteger(n) && n > 0) ||
      !Number.isFinite(parsed.minWinnerRunnerRatio) || parsed.minWinnerRunnerRatio <= 1) {
    throw new Error('Missing or incompatible comparison thresholds.');
  }
  return parsed;
}

function medianInt(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
  return Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

/**
 * Pure deployed landmark lag voter. Never imports scripts/baselines.ts.
 * Deduplicates anchor votes per lag bin and attenuates widely shared keys via frozen reference frequencies.
 */
export function compareLandmarksBatch(input: {
  queryLandmarks: StoredLandmark[];
  instantRelMs: number;
  lengthMs: number;
  batchIndex: number;
  batchTotal: number;
  candidates: Array<{ candidateAlias: string; landmarks: StoredLandmark[] }>;
  thresholds: ComparisonThresholds;
}): BatchComparisonResult {
  const { queryLandmarks, instantRelMs, lengthMs, batchIndex, batchTotal, candidates, thresholds } = input;
  const binMs = Math.max(1, thresholds.lagBinMs);
  const keyFreq = thresholds.keyFreqReference ?? {};

  // Index query landmarks by hash.
  const qByHash = new Map<number, number[]>();
  for (const l of queryLandmarks) {
    let arr = qByHash.get(l.hash);
    if (!arr) {
      arr = [];
      qByHash.set(l.hash, arr);
    }
    arr.push(l.tMs);
  }

  const results: CandidateMatchResult[] = [];
  for (const cand of candidates) {
    // Accumulate distinct query anchor times per quantized shift bin k = y - x.
    const bins = new Map<number, { anchors: Set<number>; weight: number; rawShifts: number[]; seenAnchorKey: Set<string> }>();

    for (const cl of cand.landmarks) {
      const qTimes = qByHash.get(cl.hash);
      if (!qTimes) continue;
      const weight = 1 / Math.max(1, keyFreq[String(cl.hash)] ?? 1);
      for (const x of qTimes) {
        const shift = cl.tMs - x;
        const bin = Math.round(shift / binMs) * binMs;
        let bucket = bins.get(bin);
        if (!bucket) {
          bucket = { anchors: new Set(), weight: 0, rawShifts: [], seenAnchorKey: new Set() };
          bins.set(bin, bucket);
        }
        const dedup = `${x}`;
        if (bucket.seenAnchorKey.has(dedup)) continue;
        bucket.seenAnchorKey.add(dedup);
        bucket.anchors.add(x);
        bucket.weight += weight;
        bucket.rawShifts.push(shift);
      }
    }

    if (bins.size === 0) {
      results.push({
        candidateAlias: cand.candidateAlias,
        shiftMs: null,
        supportCount: 0,
        weightedScore: 0,
        spreadMs: 0,
        binCount: 0,
        competingLagScore: 0,
        coversInstant: false,
      });
      continue;
    }

    // Score each lag bin combined with adjacent ±1 bin smoothing.
    const scored: Array<{ bin: number; weight: number; anchors: number[]; rawShifts: number[] }> = [];
    for (const [bin, b] of bins.entries()) {
      const combinedAnchors = new Set<number>(b.anchors);
      let combinedWeight = b.weight;
      const raw = [...b.rawShifts];
      for (const neighbor of [bin - binMs, bin + binMs]) {
        const nb = bins.get(neighbor);
        if (!nb) continue;
        for (const a of nb.anchors) {
          if (!combinedAnchors.has(a)) {
            combinedAnchors.add(a);
            combinedWeight += nb.weight / Math.max(1, nb.anchors.size);
          }
        }
        raw.push(...nb.rawShifts);
      }
      scored.push({ bin, weight: combinedWeight, anchors: [...combinedAnchors].sort((a, c) => a - c), rawShifts: raw });
    }

    scored.sort((a, b) => b.weight - a.weight || b.anchors.length - a.anchors.length);
    const top = scored[0]!;
    const competing = scored.find((s) => Math.abs(s.bin - top.bin) > thresholds.competingSeparationMs);
    const refinedShift = medianInt(top.rawShifts);
    const spreadMs =
      top.anchors.length >= 2 ? (top.anchors[top.anchors.length - 1]! - top.anchors[0]!) : 0;
    const oneSecBins = new Set(top.anchors.map((a) => Math.floor(a / 1000))).size;
    // Check that the chosen instant lies inside the proposed overlap on the query clock.
    const coversInstant = instantRelMs >= 0 && instantRelMs < lengthMs && Number.isFinite(refinedShift);

    results.push({
      candidateAlias: cand.candidateAlias,
      shiftMs: refinedShift,
      supportCount: top.anchors.length,
      weightedScore: Number(top.weight.toFixed(6)),
      spreadMs,
      binCount: oneSecBins,
      competingLagScore: competing ? Number(competing.weight.toFixed(6)) : 0,
      coversInstant,
    });
  }

  return { batchIndex, batchTotal, results };
}
