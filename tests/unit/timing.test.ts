import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeShiftMs,
  computeSourceLagMs,
  fromTrackOffset,
  fullClockOracle,
  intersectApprovedOnB,
  intersectMaxProposalOnB,
  narrowPlaybackWindow,
  restorePlacementOnA,
  toExcerptTime,
  toRelativeLandmarkX,
  toWireQueryCoords,
  validateIntegerMs,
  validateInterval,
  validateSelection,
} from '../../shared/timing.js';

describe('shared/timing (T015)', () => {
  it('validates integer milliseconds and rejects unsafe, fractional or negative values', () => {
    assert.equal(validateIntegerMs(0, 'start'), 0);
    assert.equal(validateIntegerMs(8200, 'selected'), 8200);
    assert.throws(() => validateIntegerMs(8200.5, 'fractional'));
    assert.throws(() => validateIntegerMs(Number.NaN, 'nan'));
    assert.throws(() => validateIntegerMs(Number.POSITIVE_INFINITY, 'inf'));
    assert.throws(() => validateIntegerMs(Number.MAX_SAFE_INTEGER + 1, 'unsafe'));
    assert.throws(() => validateIntegerMs(-1, 'negative'));
    assert.equal(validateIntegerMs(-5400, 'signedLag', { allowNegative: true }), -5400);
  });

  it('enforces start-inclusive, end-exclusive bounds and rejects empty/reversed/exclusive-end selections', () => {
    assert.deepEqual(validateInterval(0, 1000, 1000), { startMs: 0, endMs: 1000 });
    assert.throws(() => validateInterval(1000, 1000, 2000));
    assert.throws(() => validateInterval(1500, 1000, 2000));
    assert.throws(() => validateInterval(0, 2001, 2000));

    assert.deepEqual(validateSelection(5000, 5000, 13000, 20000), {
      startMs: 5000,
      instantMs: 5000,
      endMs: 13000,
    });
    assert.throws(() => validateSelection(5000, 13000, 13000, 20000));
    assert.throws(() => validateSelection(5000, 4999, 13000, 20000));
  });

  it('matches the worked media-contract example across wire serialization without exposing S or durationA', () => {
    const requestStartA = 5000;
    const requestEndA = 13000;
    const durationA = 24000;
    const durationB = 22000;
    const selectedA = 8200;
    const laughB = 13600;

    const wire = toWireQueryCoords({
      startMs: requestStartA,
      instantMs: selectedA,
      endMs: requestEndA,
      durationA,
    });
    assert.deepEqual(wire, { lengthMs: 8000, instantMs: 3200 });
    assert.equal('startMs' in wire, false);
    assert.equal('durationA' in wire, false);

    const x = toRelativeLandmarkX(selectedA, requestStartA, wire.lengthMs);
    assert.equal(x, 3200);
    assert.throws(() => toRelativeLandmarkX(requestStartA - 1, requestStartA, wire.lengthMs));
    assert.throws(() => toRelativeLandmarkX(requestEndA, requestStartA, wire.lengthMs));

    const k = computeShiftMs(laughB, x);
    assert.equal(k, 10400);

    const maxB = intersectMaxProposalOnB(k, wire.lengthMs, durationB);
    assert.deepEqual(maxB, { startB: 10400, endB: 18400 });

    const approvedB = intersectApprovedOnB({
      shiftMs: k,
      lengthMs: wire.lengthMs,
      instantRelMs: wire.instantMs,
      durationB,
      trimStartB: 11400,
      trimEndB: 17400,
    });
    assert.deepEqual(approvedB, {
      startB: 11400,
      endB: 17400,
      startRelMs: 1000,
      durationMs: 6000,
      shiftMs: 10400,
    });

    assert.equal(computeSourceLagMs(k, requestStartA), 5400);

    const restored = restorePlacementOnA({
      requestStartA,
      requestEndA,
      durationA,
      selectedA,
      placement: {
        startRelMs: approvedB.startRelMs,
        durationMs: approvedB.durationMs,
        shiftMs: approvedB.shiftMs,
      },
    });
    assert.deepEqual(restored, {
      sourceLagMs: 5400,
      startA: 6000,
      endA: 12000,
      approvedStartB: 11400,
      approvedEndB: 17400,
      excerptOriginA: 6000,
      instantInExcerptMs: 2200,
    });

    const oracle = fullClockOracle({
      requestStartA,
      requestEndA,
      durationA,
      durationB,
      selectedA,
      timeBAtSelected: laughB,
      approvedStartB: 11400,
      approvedEndB: 17400,
    });
    assert.equal(oracle.d, 5400);
    assert.equal(oracle.startA, restored.startA);
    assert.equal(oracle.endA, restored.endA);
    assert.equal(oracle.excerptTime, restored.instantInExcerptMs);
    assert.equal(toExcerptTime(selectedA, restored.excerptOriginA), 2200);
  });

  it('handles negative, zero and positive source lags separately from nonzero wire shifts', () => {
    const cases = [
      { S: 5000, E: 13000, durA: 25000, durB: 20000, selA: 9000, bAtSel: 6000, trimB: [4000, 10000] as const, expectedLag: -3000, expectedShift: 2000 },
      { S: 5000, E: 13000, durA: 25000, durB: 20000, selA: 9000, bAtSel: 9000, trimB: [7000, 12000] as const, expectedLag: 0, expectedShift: 5000 },
      { S: 2000, E: 10000, durA: 25000, durB: 30000, selA: 6500, bAtSel: 14500, trimB: [11000, 17000] as const, expectedLag: 8000, expectedShift: 10000 },
    ];

    for (const c of cases) {
      const wire = toWireQueryCoords({ startMs: c.S, instantMs: c.selA, endMs: c.E, durationA: c.durA });
      const k = computeShiftMs(c.bAtSel, wire.instantMs);
      assert.equal(k, c.expectedShift);
      assert.notEqual(k, c.expectedLag);
      assert.equal(computeSourceLagMs(k, c.S), c.expectedLag);

      const approved = intersectApprovedOnB({
        shiftMs: k,
        lengthMs: wire.lengthMs,
        instantRelMs: wire.instantMs,
        durationB: c.durB,
        trimStartB: c.trimB[0],
        trimEndB: c.trimB[1],
      });
      const restored = restorePlacementOnA({
        requestStartA: c.S,
        requestEndA: c.E,
        durationA: c.durA,
        selectedA: c.selA,
        placement: approved,
      });
      const oracle = fullClockOracle({
        requestStartA: c.S,
        requestEndA: c.E,
        durationA: c.durA,
        durationB: c.durB,
        selectedA: c.selA,
        timeBAtSelected: c.bAtSel,
        approvedStartB: approved.startB,
        approvedEndB: approved.endB,
      });
      assert.equal(restored.sourceLagMs, oracle.d);
      assert.equal(restored.startA, oracle.startA);
      assert.equal(restored.endA, oracle.endA);
      assert.equal(restored.instantInExcerptMs, oracle.excerptTime);
    }
  });

  it('clips partial overlaps, handles asymmetric track starts and rejects fractional or trimmed-out instants', () => {
    assert.equal(fromTrackOffset(1000, 42), 1042);
    assert.equal(fromTrackOffset(1000, -15), 985);
    assert.equal(intersectMaxProposalOnB(-5000, 4000, 10000), null);
    assert.deepEqual(intersectMaxProposalOnB(-2000, 6000, 10000), { startB: 0, endB: 4000 });
    assert.deepEqual(intersectMaxProposalOnB(7000, 6000, 10000), { startB: 7000, endB: 10000 });

    assert.throws(() =>
      intersectApprovedOnB({
        shiftMs: 10400,
        lengthMs: 8000,
        instantRelMs: 3200,
        durationB: 22000,
        trimStartB: 13601,
        trimEndB: 17400,
      }),
    );

    assert.throws(() =>
      intersectApprovedOnB({
        shiftMs: 10400,
        lengthMs: 8000,
        instantRelMs: 3200,
        durationB: 22000,
        trimStartB: 11400,
        trimEndB: 13600,
      }),
    );

    assert.throws(() =>
      restorePlacementOnA({
        requestStartA: 5000,
        requestEndA: 13000,
        durationA: 24000,
        selectedA: 8200,
        placement: { startRelMs: 1000, durationMs: 2200, shiftMs: 10400 },
      }),
    );

    assert.throws(() => toRelativeLandmarkX(5000.25, 5000, 8000));
  });

  it('keeps the excerpt origin unchanged during a second inward playback adjustment', () => {
    const first = narrowPlaybackWindow({
      excerptOriginA: 6000,
      currentStartA: 6000,
      currentEndA: 12000,
      selectedA: 8200,
      inwardStartA: 6500,
      inwardEndA: 11500,
    });
    assert.deepEqual(first, {
      startA: 6500,
      endA: 11500,
      excerptOriginA: 6000,
      excerptStartOffsetMs: 500,
      instantInExcerptMs: 2200,
    });
    assert.equal(toExcerptTime(8200, first.excerptOriginA), 2200);

    assert.throws(() =>
      narrowPlaybackWindow({
        excerptOriginA: 6000,
        currentStartA: 6500,
        currentEndA: 11500,
        selectedA: 8200,
        inwardStartA: 6000,
        inwardEndA: 11500,
      }),
    );

    assert.throws(() =>
      narrowPlaybackWindow({
        excerptOriginA: 6000,
        currentStartA: 6500,
        currentEndA: 11500,
        selectedA: 8200,
        inwardStartA: 8201,
        inwardEndA: 11500,
      }),
    );
  });
});
