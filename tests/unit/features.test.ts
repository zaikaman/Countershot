import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mergeCandidateBatches } from '../../server/agent/candidates.js';
import { compareLandmarksBatch, DEFAULT_THRESHOLDS } from '../../server/media/compare.js';
import { EXTRACTOR_VERSION, extractSpectralLandmarks } from '../../server/media/features.js';

function makeChirpSignal(durationMs: number, sr = 16_000, outsidePulse?: 'a' | 'b'): Float32Array {
  const len = Math.floor((durationMs / 1000) * sr);
  const out = new Float32Array(len);
  const notes = [
    [1500, 420], [1850, 760], [2300, 1120], [2900, 580],
    [3600, 1480], [4200, 920], [5100, 640], [5900, 1340], [6700, 810],
  ] as const;
  for (const [ms, freq] of notes) {
    const start = Math.floor((ms / 1000) * sr);
    const width = Math.floor(0.22 * sr);
    for (let i = 0; i < width && start + i < len; i += 1) {
      const env = Math.sin((Math.PI * i) / width);
      out[start + i] = (out[start + i] ?? 0) + 0.7 * env * Math.sin((2 * Math.PI * freq * i) / sr);
    }
  }
  if (outsidePulse) {
    const freq = outsidePulse === 'a' ? 2200 : 3100;
    for (const ms of [200, durationMs - 250]) {
      const start = Math.floor((ms / 1000) * sr);
      for (let i = 0; i < 800 && start + i < len; i += 1) {
        out[start + i] = 0.9 * Math.sin((2 * Math.PI * freq * i) / sr);
      }
    }
  }
  return out;
}

describe('server/media features and comparison voting (T055)', () => {
  it('produces identical in-window query landmarks when only outside-window sounds change', () => {
    const sigA = makeChirpSignal(10_000, 16_000, 'a');
    const sigB = makeChirpSignal(10_000, 16_000, 'b');

    const lmA = extractSpectralLandmarks(sigA, 16_000, 1000, 9000);
    const lmB = extractSpectralLandmarks(sigB, 16_000, 1000, 9000);
    assert.equal(lmA.extractorVersion, EXTRACTOR_VERSION);
    assert.ok(lmA.landmarks.length > 0);
    assert.deepEqual(lmA.landmarks, lmB.landmarks);
    for (const l of lmA.landmarks) {
      assert.ok(l.tMs >= 0 && l.tMs < 8000);
    }
  });

  it('merges batches deterministically, enforces spread/bins/ratio/ties and handles zero competitor', () => {
    const query = [
      { hash: 11, tMs: 200 },
      { hash: 12, tMs: 900 },
      { hash: 13, tMs: 1700 },
      { hash: 14, tMs: 2400 },
      { hash: 15, tMs: 3100 },
      { hash: 16, tMs: 3800 },
    ];
    const batch0 = compareLandmarksBatch({
      queryLandmarks: query,
      instantRelMs: 2000,
      lengthMs: 6000,
      batchIndex: 0,
      batchTotal: 2,
      candidates: [{ candidateAlias: 'winner', landmarks: query.map((l) => ({ hash: l.hash, tMs: l.tMs + 5400 })) }],
      thresholds: DEFAULT_THRESHOLDS,
    });
    const batch1 = compareLandmarksBatch({
      queryLandmarks: query,
      instantRelMs: 2000,
      lengthMs: 6000,
      batchIndex: 1,
      batchTotal: 2,
      candidates: [{ candidateAlias: 'weak-decoy', landmarks: query.slice(0, 2).map((l) => ({ hash: l.hash, tMs: l.tMs + 1000 })) }],
      thresholds: DEFAULT_THRESHOLDS,
    });

    const merged = mergeCandidateBatches([batch1, batch0], DEFAULT_THRESHOLDS, new Set());
    assert.equal(merged.status, 'matched');
    assert.equal(merged.topCandidateAlias, 'winner');
    assert.equal(merged.shiftMs, 5400);

    // Missing batch fails closed as incomplete.
    const missingBatch = mergeCandidateBatches([batch0], DEFAULT_THRESHOLDS, new Set());
    assert.equal(missingBatch.status, 'incomplete');

    assert.equal(mergeCandidateBatches([batch0, { ...batch1, batchIndex: 2 }], DEFAULT_THRESHOLDS, new Set()).status, 'incomplete');
    assert.equal(mergeCandidateBatches([batch0, batch1, { ...batch1, results: [] }], DEFAULT_THRESHOLDS, new Set()).status, 'incomplete');

    // Zero competitor yields infinite ratio and still accepts strong single match.
    const soloBatch = compareLandmarksBatch({
      queryLandmarks: query,
      instantRelMs: 2000,
      lengthMs: 6000,
      batchIndex: 0,
      batchTotal: 1,
      candidates: [{ candidateAlias: 'winner', landmarks: query.map((l) => ({ hash: l.hash, tMs: l.tMs + 5400 })) }],
      thresholds: DEFAULT_THRESHOLDS,
    });
    const solo = mergeCandidateBatches([soloBatch], DEFAULT_THRESHOLDS, new Set());
    assert.equal(solo.status, 'matched');

    // Exact tie abstains.
    const tieBatch = compareLandmarksBatch({
      queryLandmarks: query,
      instantRelMs: 2000,
      lengthMs: 6000,
      batchIndex: 0,
      batchTotal: 1,
      candidates: [
        { candidateAlias: 'c1', landmarks: query.map((l) => ({ hash: l.hash, tMs: l.tMs + 4000 })) },
        { candidateAlias: 'c2', landmarks: query.map((l) => ({ hash: l.hash, tMs: l.tMs + 7000 })) },
      ],
      thresholds: DEFAULT_THRESHOLDS,
    });
    const tieRes = mergeCandidateBatches([tieBatch], DEFAULT_THRESHOLDS, new Set());
    assert.equal(tieRes.status, 'ambiguous');
  });
});
