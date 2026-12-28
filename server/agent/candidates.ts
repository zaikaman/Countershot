import { intersectMaxProposalOnB } from '../../shared/timing.js';
import type { BatchComparisonResult, CandidateMatchResult, ComparisonThresholds } from '../media/compare.js';

export interface MergedMatchDecision {
  status: 'matched' | 'weak' | 'ambiguous' | 'miss' | 'incomplete';
  topCandidateAlias: string | null;
  shiftMs: number | null;
  supportCount: number;
  weightedScore: number;
  competingScore: number;
  alternatives: CandidateMatchResult[];
  reason: string;
}

/**
 * Combines all paged comparison batches across the entire eligible corpus on B.
 * Never needs A's absolute origin S or durationA.
 */
export function mergeCandidateBatches(
  batches: BatchComparisonResult[],
  thresholds: ComparisonThresholds,
  dismissedVersions: Set<string>,
): MergedMatchDecision {
  if (batches.length === 0) {
    return {
      status: 'miss',
      topCandidateAlias: null,
      shiftMs: null,
      supportCount: 0,
      weightedScore: 0,
      competingScore: 0,
      alternatives: [],
      reason: 'No eligible candidate batches were available.',
    };
  }

  const expectedTotal = batches[0]!.batchTotal;
  const seenIndices = new Map<number, string>();
  const pool = new Map<string, CandidateMatchResult>();

  for (const batch of batches) {
    const fingerprint = JSON.stringify(batch.results);
    if (
      !Number.isSafeInteger(expectedTotal) ||
      !Number.isSafeInteger(batch.batchIndex) ||
      batch.batchIndex < 0 ||
      batch.batchIndex >= expectedTotal ||
      batch.batchTotal !== expectedTotal ||
      (seenIndices.has(batch.batchIndex) && seenIndices.get(batch.batchIndex) !== fingerprint)
    ) {
      return {
        status: 'incomplete',
        topCandidateAlias: null,
        shiftMs: null,
        supportCount: 0,
        weightedScore: 0,
        competingScore: 0,
        alternatives: [],
        reason: 'Batch total changed mid-comparison.',
      };
    }
    seenIndices.set(batch.batchIndex, fingerprint);
    for (const r of batch.results) {
      if (
        ![r.weightedScore, r.competingLagScore, r.supportCount, r.binCount, r.spreadMs].every(
          (v) => Number.isFinite(v) && v >= 0,
        ) ||
        (r.shiftMs !== null && !Number.isSafeInteger(r.shiftMs))
      ) {
        return {
          status: 'incomplete',
          topCandidateAlias: null,
          shiftMs: null,
          supportCount: 0,
          weightedScore: 0,
          competingScore: 0,
          alternatives: [],
          reason: 'Invalid comparison evidence.',
        };
      }
      if (dismissedVersions.has(r.candidateAlias)) continue;
      const existing = pool.get(r.candidateAlias);
      if (!existing) {
        pool.set(r.candidateAlias, r);
        continue;
      }
      // Overlapping pages of one long version can support the same lag.
      // A separate lag on any other page still competes with the winner.
      const [best, other] = r.weightedScore > existing.weightedScore ? [r, existing] : [existing, r];
      const rival =
        best.shiftMs !== null &&
        other.shiftMs !== null &&
        Math.abs(best.shiftMs - other.shiftMs) > thresholds.competingSeparationMs;
      pool.set(r.candidateAlias, {
        ...best,
        competingLagScore: Math.max(best.competingLagScore, rival ? other.weightedScore : other.competingLagScore),
      });
    }
  }

  if (seenIndices.size < expectedTotal) {
    return {
      status: 'incomplete',
      topCandidateAlias: null,
      shiftMs: null,
      supportCount: 0,
      weightedScore: 0,
      competingScore: 0,
      alternatives: [],
      reason: 'One or more comparison batches are missing.',
    };
  }

  const ranked = [...pool.values()]
    .filter((c) => c.shiftMs !== null && c.weightedScore > 0)
    .sort((a, b) => b.weightedScore - a.weightedScore || b.supportCount - a.supportCount);

  if (ranked.length === 0) {
    return {
      status: 'miss',
      topCandidateAlias: null,
      shiftMs: null,
      supportCount: 0,
      weightedScore: 0,
      competingScore: 0,
      alternatives: [],
      reason: 'No candidate had matching timed sound anchors.',
    };
  }

  const top = ranked[0]!;
  const runnerClip = ranked[1];
  const competingScore = Math.max(top.competingLagScore, runnerClip?.weightedScore ?? 0);

  if (competingScore > 0 && top.weightedScore === competingScore) {
    return {
      status: 'ambiguous',
      topCandidateAlias: top.candidateAlias,
      shiftMs: top.shiftMs,
      supportCount: top.supportCount,
      weightedScore: top.weightedScore,
      competingScore,
      alternatives: ranked.slice(1),
      reason: 'Competing candidate or offset tied with the leading match.',
    };
  }

  if (
    top.supportCount < thresholds.minAnchors ||
    top.spreadMs < thresholds.minSpreadMs ||
    top.binCount < thresholds.minBins ||
    !top.coversInstant
  ) {
    return {
      status: 'weak',
      topCandidateAlias: top.candidateAlias,
      shiftMs: top.shiftMs,
      supportCount: top.supportCount,
      weightedScore: top.weightedScore,
      competingScore,
      alternatives: ranked.slice(1),
      reason: 'Sound evidence lacked enough distinct anchors or temporal spread.',
    };
  }

  if (competingScore > 0 && top.weightedScore < competingScore * thresholds.minWinnerRunnerRatio) {
    return {
      status: 'ambiguous',
      topCandidateAlias: top.candidateAlias,
      shiftMs: top.shiftMs,
      supportCount: top.supportCount,
      weightedScore: top.weightedScore,
      competingScore,
      alternatives: ranked.slice(1),
      reason: 'Lead over the best competing lag or clip was below threshold.',
    };
  }

  return {
    status: 'matched',
    topCandidateAlias: top.candidateAlias,
    shiftMs: top.shiftMs,
    supportCount: top.supportCount,
    weightedScore: top.weightedScore,
    competingScore,
    alternatives: ranked.slice(1),
    reason: 'Clear multi-region landmark agreement covering the selected instant.',
  };
}

export function deriveProposalBoundsOnB(
  shiftMs: number,
  lengthMs: number,
  instantRelMs: number,
  durationB: number,
): { startB: number; endB: number; instantOnB: number } | null {
  const overlap = intersectMaxProposalOnB(shiftMs, lengthMs, durationB);
  if (!overlap) return null;
  const instantOnB = shiftMs + instantRelMs;
  if (instantOnB < overlap.startB || instantOnB >= overlap.endB) {
    return null;
  }
  return { startB: overlap.startB, endB: overlap.endB, instantOnB };
}
