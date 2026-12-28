import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { scoreEnvelopeBaseline, scoreNearestDateBaseline, type BaselineClip } from '../../scripts/baselines.js';
import { stripTruthForSearch } from '../../scripts/proof.js';

function makeSignal(durationMs: number, events: Array<{ atMs: number; widthMs: number; amp?: number }>, sr = 1600): Float32Array {
  const len = Math.floor((durationMs / 1000) * sr);
  const out = new Float32Array(len);
  for (const ev of events) {
    const start = Math.floor((ev.atMs / 1000) * sr);
    const width = Math.max(1, Math.floor((ev.widthMs / 1000) * sr));
    const amp = ev.amp ?? 0.9;
    for (let i = 0; i < width && start + i < len; i += 1) {
      const env = Math.sin((Math.PI * i) / width);
      const t = (start + i) / sr;
      out[start + i] = (out[start + i] ?? 0) + amp * env * Math.sin(2 * Math.PI * 190 * t);
    }
  }
  return out;
}

describe('scripts/baselines and scripts/proof (T017)', () => {
  const pattern = [
    { atMs: 0, widthMs: 180, amp: 0.9 },
    { atMs: 650, widthMs: 260, amp: 0.6 },
    { atMs: 1550, widthMs: 120, amp: 1.0 },
    { atMs: 2400, widthMs: 320, amp: 0.7 },
    { atMs: 3600, widthMs: 150, amp: 0.85 },
    { atMs: 4900, widthMs: 280, amp: 0.75 },
  ];

  function shifted(offsetMs: number) {
    return pattern.map((e) => ({ ...e, atMs: e.atMs + offsetMs }));
  }

  it('recovers both positive and negative signed lags and ignores misleading recordedAt dates', () => {
    const sr = 1600;
    const queryPos: BaselineClip = {
      alias: 'q-pos',
      samples: makeSignal(10_000, shifted(1500), sr),
      sampleRateHz: sr,
      recordedAt: '2026-12-20T00:00:00Z',
    };
    const rightPos: BaselineClip = {
      alias: 'c-right-old-date',
      samples: makeSignal(12_000, shifted(4200), sr),
      sampleRateHz: sr,
      recordedAt: '2026-01-01T00:00:00Z',
    };
    const wrongDateWinner: BaselineClip = {
      alias: 'c-wrong-same-date',
      samples: makeSignal(12_000, [{ atMs: 800, widthMs: 500, amp: 0.8 }, { atMs: 6200, widthMs: 400, amp: 0.8 }], sr),
      sampleRateHz: sr,
      recordedAt: '2026-12-20T00:00:10Z',
    };

    const resPos = scoreEnvelopeBaseline(queryPos, [wrongDateWinner, rightPos], { windowStartMs: 1000, windowEndMs: 8000 });
    assert.equal(resPos.status, 'matched');
    assert.equal(resPos.topCandidateAlias, 'c-right-old-date');
    assert.ok(Math.abs((resPos.lagMs ?? 9999) - 2700) < 60, `Expected lag ~+2700, got ${resPos.lagMs}`);

    const nearest = scoreNearestDateBaseline(
      { alias: queryPos.alias, recordedAt: queryPos.recordedAt },
      [
        { alias: rightPos.alias, recordedAt: rightPos.recordedAt },
        { alias: wrongDateWinner.alias, recordedAt: wrongDateWinner.recordedAt },
        { alias: 'c-missing-date', recordedAt: undefined },
      ],
    );
    assert.equal(nearest.topCandidateAlias, 'c-wrong-same-date');
    assert.deepEqual(nearest.missingDateAliases, ['c-missing-date']);

    const queryNeg: BaselineClip = {
      alias: 'q-neg',
      samples: makeSignal(12_000, shifted(4600), sr),
      sampleRateHz: sr,
    };
    const rightNeg: BaselineClip = {
      alias: 'c-neg',
      samples: makeSignal(10_000, shifted(1800), sr),
      sampleRateHz: sr,
    };
    const resNeg = scoreEnvelopeBaseline(queryNeg, [rightNeg], { windowStartMs: 4000, windowEndMs: 10500 });
    assert.equal(resNeg.status, 'matched');
    assert.ok(Math.abs((resNeg.lagMs ?? 9999) - -2800) < 60, `Expected lag ~-2800, got ${resNeg.lagMs}`);
  });

  it('refuses silence, ambiguous repeated bursts, and insufficient overlap', () => {
    const sr = 1600;
    const silent: BaselineClip = { alias: 'q-silent', samples: new Float32Array(sr * 6), sampleRateHz: sr };
    const cand: BaselineClip = { alias: 'c-any', samples: makeSignal(8000, shifted(500), sr), sampleRateHz: sr };
    assert.equal(scoreEnvelopeBaseline(silent, [cand]).status, 'quiet');

    const repeatEvents = Array.from({ length: 8 }, (_, idx) => ({ atMs: 400 + idx * 1000, widthMs: 180, amp: 0.9 }));
    const repeatQ: BaselineClip = { alias: 'q-rep', samples: makeSignal(9000, repeatEvents, sr), sampleRateHz: sr };
    const repeatC: BaselineClip = { alias: 'c-rep', samples: makeSignal(9000, repeatEvents, sr), sampleRateHz: sr };
    const ambig = scoreEnvelopeBaseline(repeatQ, [repeatC]);
    assert.ok(ambig.status === 'ambiguous' || ambig.status === 'abstained', `Expected refusal on repeated bursts, got ${ambig.status}`);

    const shortQ: BaselineClip = { alias: 'q-short', samples: makeSignal(3000, pattern.slice(0, 2), sr), sampleRateHz: sr };
    const shortC: BaselineClip = { alias: 'c-short', samples: makeSignal(3000, shifted(2500).slice(0, 2), sr), sampleRateHz: sr };
    const noOv = scoreEnvelopeBaseline(shortQ, [shortC], { minOverlapMs: 2500 });
    assert.notEqual(noOv.status, 'matched');
  });

  it('strips truth offsets, expected answers and publication metadata before calling search', () => {
    const blinded = stripTruthForSearch({
      alias: 'pair-01',
      aPath: '/tmp/a.mp4',
      bPath: '/tmp/b.mp4',
      windowStartMs: 1000,
      windowEndMs: 9000,
      selectedMs: 4200,
      candidates: [{ alias: 'opaque', path: '/tmp/b.mp4', expectedMatch: true, notes: 'private' }],
      expectedLagMs: 5400,
      expectedMatch: true,
      publicationStatus: 'cleared_private',
      participantNames: ['redacted'],
      notes: 'contains clap at 500ms',
    } as Record<string, unknown>);

    assert.equal('expectedLagMs' in blinded, false);
    assert.equal('expectedMatch' in blinded, false);
    assert.equal('publicationStatus' in blinded, false);
    assert.equal('participantNames' in blinded, false);
    assert.equal('notes' in blinded, false);
    assert.deepEqual(blinded.candidates, [{ alias: 'opaque', path: '/tmp/b.mp4' }]);
    assert.equal(blinded.alias, 'pair-01');
  });
});
