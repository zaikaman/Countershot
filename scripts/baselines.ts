/**
 * Local proof-only baselines. NEVER import this module from deployed server/media/compare.ts or C.
 */

export interface BaselineClip {
  alias: string;
  samples: Float32Array;
  sampleRateHz: number;
  recordedAt?: string | undefined;
}

export interface EnvelopeBaselineOptions {
  windowStartMs?: number | undefined;
  windowEndMs?: number | undefined;
  frameMs?: number | undefined;
  minOverlapMs?: number | undefined;
  ambiguityRatio?: number | undefined;
  minScore?: number | undefined;
  silenceRmsThreshold?: number | undefined;
}

export interface EnvelopeBaselineResult {
  status: 'matched' | 'abstained' | 'no_overlap' | 'ambiguous' | 'quiet';
  topCandidateAlias: string | null;
  lagMs: number | null;
  overlapMs: number;
  score: number;
  runnerUpAlias: string | null;
  runnerUpLagMs: number | null;
  runnerUpScore: number;
  regionAgreementCount: number;
  reason: string;
}

export interface DateBaselineResult {
  topCandidateAlias: string | null;
  rankedAliases: Array<{ alias: string; diffMs: number }>;
  missingDateAliases: string[];
}

function buildEnvelope(samples: Float32Array, sampleRateHz: number, frameMs: number): Float32Array {
  const frameLen = Math.max(1, Math.round((frameMs / 1000) * sampleRateHz));
  const count = Math.floor(samples.length / frameLen);
  const env = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    let sumSq = 0;
    const base = i * frameLen;
    for (let j = 0; j < frameLen; j += 1) {
      const s = samples[base + j] ?? 0;
      sumSq += s * s;
    }
    env[i] = Math.sqrt(sumSq / frameLen);
  }
  return env;
}

function correlateWindow(
  qEnv: Float32Array,
  qStart: number,
  qLen: number,
  cEnv: Float32Array,
  frameMs: number,
  minOverlapFrames: number,
): Array<{ lagFrames: number; score: number; overlapFrames: number }> {
  const results: Array<{ lagFrames: number; score: number; overlapFrames: number }> = [];
  const minLag = -qLen + minOverlapFrames;
  const maxLag = cEnv.length - minOverlapFrames;

  for (let lag = minLag; lag <= maxLag; lag += 1) {
    const startQ = Math.max(0, -lag);
    const endQ = Math.min(qLen, cEnv.length - lag);
    const overlap = endQ - startQ;
    if (overlap < minOverlapFrames) continue;

    // Downweight silence via active-frame weighting using energy product & local mean removal.
    let sumQ = 0;
    let sumC = 0;
    let active = 0;
    for (let i = startQ; i < endQ; i += 1) {
      const qVal = qEnv[qStart + i] ?? 0;
      const cVal = cEnv[i + lag] ?? 0;
      sumQ += qVal;
      sumC += cVal;
      if (qVal > 0.02 || cVal > 0.02) active += 1;
    }
    if (active < Math.max(4, Math.floor(minOverlapFrames * 0.2))) continue;

    const meanQ = sumQ / overlap;
    const meanC = sumC / overlap;
    let num = 0;
    let denQ = 0;
    let denC = 0;
    for (let i = startQ; i < endQ; i += 1) {
      const dq = (qEnv[qStart + i] ?? 0) - meanQ;
      const dc = (cEnv[i + lag] ?? 0) - meanC;
      num += dq * dc;
      denQ += dq * dq;
      denC += dc * dc;
    }
    const denom = Math.sqrt(denQ * denC);
    if (denom <= 1e-8) continue;
    const corr = num / denom;
    const overlapWeight = Math.min(1, overlap / Math.max(1, qLen));
    results.push({ lagFrames: lag, score: corr * (0.65 + 0.35 * overlapWeight), overlapFrames: overlap });
  }

  // Silence lint unused parameter check for frameMs clarity.
  void frameMs;
  return results;
}

function checkMultiRegion(
  qEnv: Float32Array,
  qStart: number,
  qLen: number,
  cEnv: Float32Array,
  lagFrames: number,
): number {
  const regions = 3;
  const regionLen = Math.floor(qLen / regions);
  if (regionLen < 12) return 0;

  let agreed = 0;
  for (let r = 0; r < regions; r += 1) {
    const rStart = qStart + r * regionLen;
    const localStart = Math.max(0, -(lagFrames + r * regionLen));
    const localEnd = Math.min(regionLen, cEnv.length - (lagFrames + r * regionLen));
    const len = localEnd - localStart;
    if (len < 10) continue;

    let sumQ = 0;
    let sumC = 0;
    for (let i = localStart; i < localEnd; i += 1) {
      sumQ += qEnv[rStart + i] ?? 0;
      sumC += cEnv[r * regionLen + lagFrames + i] ?? 0;
    }
    const mQ = sumQ / len;
    const mC = sumC / len;
    let num = 0;
    let dQ = 0;
    let dC = 0;
    for (let i = localStart; i < localEnd; i += 1) {
      const dq = (qEnv[rStart + i] ?? 0) - mQ;
      const dc = (cEnv[r * regionLen + lagFrames + i] ?? 0) - mC;
      num += dq * dc;
      dQ += dq * dq;
      dC += dc * dc;
    }
    const den = Math.sqrt(dQ * dC);
    if (den > 1e-8 && num / den >= 0.45) {
      agreed += 1;
    }
  }
  return agreed;
}

export function scoreEnvelopeBaseline(
  query: BaselineClip,
  candidates: BaselineClip[],
  options?: EnvelopeBaselineOptions,
): EnvelopeBaselineResult {
  const frameMs = options?.frameMs ?? 10;
  const minOverlapMs = options?.minOverlapMs ?? 2000;
  const ambiguityRatio = options?.ambiguityRatio ?? 0.78;
  const minScore = options?.minScore ?? 0.45;
  const silenceThreshold = options?.silenceRmsThreshold ?? 1e-4;

  const qEnvFull = buildEnvelope(query.samples, query.sampleRateHz, frameMs);
  const startFrame = Math.max(0, Math.floor((options?.windowStartMs ?? 0) / frameMs));
  const endFrame =
    options?.windowEndMs !== undefined
      ? Math.min(qEnvFull.length, Math.floor(options.windowEndMs / frameMs))
      : qEnvFull.length;
  const qLen = endFrame - startFrame;
  if (qLen <= 0) {
    return {
      status: 'quiet',
      topCandidateAlias: null,
      lagMs: null,
      overlapMs: 0,
      score: 0,
      runnerUpAlias: null,
      runnerUpLagMs: null,
      runnerUpScore: 0,
      regionAgreementCount: 0,
      reason: 'Query window is empty.',
    };
  }

  let qRmsSq = 0;
  for (let i = 0; i < qLen; i += 1) {
    const v = qEnvFull[startFrame + i] ?? 0;
    qRmsSq += v * v;
  }
  if (Math.sqrt(qRmsSq / qLen) < silenceThreshold) {
    return {
      status: 'quiet',
      topCandidateAlias: null,
      lagMs: null,
      overlapMs: 0,
      score: 0,
      runnerUpAlias: null,
      runnerUpLagMs: null,
      runnerUpScore: 0,
      regionAgreementCount: 0,
      reason: 'Query interval is silent or near-silent.',
    };
  }

  const minOverlapFrames = Math.max(10, Math.ceil(minOverlapMs / frameMs));
  const separationFrames = Math.max(1, Math.ceil(150 / frameMs));

  interface Peak {
    alias: string;
    lagFrames: number;
    globalLagMs: number;
    score: number;
    overlapMs: number;
    regionAgreement: number;
  }

  const allPeaks: Peak[] = [];
  for (const cand of candidates) {
    const cEnv = buildEnvelope(cand.samples, cand.sampleRateHz, frameMs);
    const corrs = correlateWindow(qEnvFull, startFrame, qLen, cEnv, frameMs, minOverlapFrames);
    corrs.sort((a, b) => b.score - a.score);

    const best = corrs[0];
    if (!best) continue;
    allPeaks.push({
      alias: cand.alias,
      lagFrames: best.lagFrames,
      globalLagMs: (best.lagFrames - startFrame) * frameMs,
      score: best.score,
      overlapMs: best.overlapFrames * frameMs,
      regionAgreement: checkMultiRegion(qEnvFull, startFrame, qLen, cEnv, best.lagFrames),
    });

    const competingLag = corrs.find((p) => Math.abs(p.lagFrames - best.lagFrames) > separationFrames);
    if (competingLag) {
      allPeaks.push({
        alias: cand.alias,
        lagFrames: competingLag.lagFrames,
        globalLagMs: (competingLag.lagFrames - startFrame) * frameMs,
        score: competingLag.score,
        overlapMs: competingLag.overlapFrames * frameMs,
        regionAgreement: 0,
      });
    }
  }

  if (allPeaks.length === 0) {
    return {
      status: 'no_overlap',
      topCandidateAlias: null,
      lagMs: null,
      overlapMs: 0,
      score: 0,
      runnerUpAlias: null,
      runnerUpLagMs: null,
      runnerUpScore: 0,
      regionAgreementCount: 0,
      reason: 'No candidate met the minimum overlap requirement.',
    };
  }

  allPeaks.sort((a, b) => b.score - a.score);
  const top = allPeaks[0]!;
  const runner =
    allPeaks.find(
      (p) => p.alias !== top.alias || Math.abs(p.lagFrames - top.lagFrames) > separationFrames,
    ) ?? null;

  const runnerScore = runner?.score ?? 0;
  if (top.score < minScore) {
    return {
      status: 'abstained',
      topCandidateAlias: top.alias,
      lagMs: top.globalLagMs,
      overlapMs: top.overlapMs,
      score: top.score,
      runnerUpAlias: runner?.alias ?? null,
      runnerUpLagMs: runner?.globalLagMs ?? null,
      runnerUpScore: runnerScore,
      regionAgreementCount: top.regionAgreement,
      reason: `Best normalized correlation (${top.score.toFixed(2)}) is below minimum ${minScore}.`,
    };
  }

  if (runner && runnerScore >= top.score * ambiguityRatio) {
    return {
      status: 'ambiguous',
      topCandidateAlias: top.alias,
      lagMs: top.globalLagMs,
      overlapMs: top.overlapMs,
      score: top.score,
      runnerUpAlias: runner.alias,
      runnerUpLagMs: runner.globalLagMs,
      runnerUpScore: runnerScore,
      regionAgreementCount: top.regionAgreement,
      reason: 'Competing lag or candidate score is too close to distinguish.',
    };
  }

  if (top.regionAgreement < 2) {
    return {
      status: 'abstained',
      topCandidateAlias: top.alias,
      lagMs: top.globalLagMs,
      overlapMs: top.overlapMs,
      score: top.score,
      runnerUpAlias: runner?.alias ?? null,
      runnerUpLagMs: runner?.globalLagMs ?? null,
      runnerUpScore: runnerScore,
      regionAgreementCount: top.regionAgreement,
      reason: 'Peak did not agree across at least two separate query sub-regions.',
    };
  }

  return {
    status: 'matched',
    topCandidateAlias: top.alias,
    lagMs: top.globalLagMs,
    overlapMs: top.overlapMs,
    score: top.score,
    runnerUpAlias: runner?.alias ?? null,
    runnerUpLagMs: runner?.globalLagMs ?? null,
    runnerUpScore: runnerScore,
    regionAgreementCount: top.regionAgreement,
    reason: 'Matched with multi-region agreement and clear runner-up margin.',
  };
}

export function scoreNearestDateBaseline(
  query: { alias: string; recordedAt?: string | undefined },
  candidates: Array<{ alias: string; recordedAt?: string | undefined }>,
): DateBaselineResult {
  const missingDateAliases: string[] = [];
  const rankedAliases: Array<{ alias: string; diffMs: number }> = [];
  const qMs = query.recordedAt ? Date.parse(query.recordedAt) : Number.NaN;

  for (const cand of candidates) {
    const cMs = cand.recordedAt ? Date.parse(cand.recordedAt) : Number.NaN;
    if (!Number.isFinite(qMs) || !Number.isFinite(cMs)) {
      missingDateAliases.push(cand.alias);
      continue;
    }
    rankedAliases.push({ alias: cand.alias, diffMs: Math.abs(cMs - qMs) });
  }

  rankedAliases.sort((a, b) => a.diffMs - b.diffMs);
  return {
    topCandidateAlias: rankedAliases[0]?.alias ?? null,
    rankedAliases,
    missingDateAliases,
  };
}
