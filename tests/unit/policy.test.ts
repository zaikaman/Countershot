import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decideNextAction, rankAuthorizedWindows } from '../../server/agent/policy.js';

function makeAudio(durationMs: number, activeRegions: Array<[number, number]>, sr = 16_000): Float32Array {
  const out = new Float32Array(Math.floor((durationMs / 1000) * sr));
  for (const [s, e] of activeRegions) {
    const start = Math.floor((s / 1000) * sr);
    const end = Math.min(out.length, Math.floor((e / 1000) * sr));
    for (let i = start; i < end; i += 1) {
      const t = i / sr;
      out[i] = 0.6 * Math.sin(2 * Math.PI * (300 + (i % 500)) * t);
    }
  }
  return out;
}

describe('server/agent/policy (T054)', () => {
  it('ranks up to three distinct authorized windows covering instant without widening scope', () => {
    const samples = makeAudio(12_000, [[2000, 9000]]);
    const ranked = rankAuthorizedWindows(samples, 16_000, 2000, 10_000, 5000);
    assert.ok(ranked.length >= 1 && ranked.length <= 3);
    for (const w of ranked) {
      assert.ok(w.startMs >= 2000 && w.endMs <= 10_000);
      assert.ok(w.startMs <= 5000 && 5000 < w.endMs);
    }
  });

  it('handles quiet, weak retries up to 3 attempts, ties, unavailable archive, permission loss, miss and cancellation', () => {
    assert.equal(decideNextAction({ signal: 'quiet', attemptsUsed: 1, maxAttempts: 3, remainingWindows: 0 }).action, 'needs_input');
    assert.equal(decideNextAction({ signal: 'weak', attemptsUsed: 1, maxAttempts: 3, remainingWindows: 2 }).action, 'retry_window');
    assert.equal(decideNextAction({ signal: 'weak', attemptsUsed: 3, maxAttempts: 3, remainingWindows: 2 }).action, 'needs_input');
    assert.equal(decideNextAction({ signal: 'tied', attemptsUsed: 2, maxAttempts: 3, remainingWindows: 0 }).action, 'needs_input');
    assert.equal(decideNextAction({ signal: 'archive_unavailable', attemptsUsed: 1, maxAttempts: 3, remainingWindows: 1 }).action, 'incomplete');
    assert.equal(decideNextAction({ signal: 'permission_lost', attemptsUsed: 1, maxAttempts: 3, remainingWindows: 1 }).action, 'needs_input');
    assert.equal(decideNextAction({ signal: 'miss', attemptsUsed: 1, maxAttempts: 3, remainingWindows: 0 }).action, 'completed_miss');
    assert.equal(decideNextAction({ signal: 'cancelled', attemptsUsed: 1, maxAttempts: 3, remainingWindows: 2 }).action, 'closed');
  });
});
