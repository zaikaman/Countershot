import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustWindow, entryTime, restoreApproval } from '../../shared/placement.js';
import { toExcerptTime } from '../../shared/timing.js';

const selection = { requestStartA: 5000, requestEndA: 13000, durationA: 15000, selectedA: 8200 };
const placement = { shiftMs: 10400, durationMs: 6000, startRelMs: 1000 };

test('T106 restore serialized request coordinates once, preserve the excerpt clock through two trims', () => {
  for (const lag of [5400, -5400, 0]) {
    const wire = JSON.parse(JSON.stringify({ ...placement, shiftMs: selection.requestStartA + lag }));
    const window = restoreApproval(selection, wire);
    assert.equal(window.startA, 6000);
    assert.equal(window.endA, 12000);
    assert.equal(window.sourceLagMs, lag);
    if (lag === 5400) assert.deepEqual([window.startA + lag, window.endA + lag], [11400, 17400]);
    assert.equal(toExcerptTime(8200, window.excerptOriginA), 2200);
    for (const t of [5999, 12000, 14000]) assert.equal(entryTime(window, t), 6000);
    for (const t of [6000, 8200, 11999]) assert.equal(entryTime(window, t), t);
    const first = adjustWindow(window, 8200, 6100, 11900);
    const second = adjustWindow(first, 8200, 6200, 11800);
    assert.equal(second.excerptStartOffsetMs, 200);
    assert.equal(second.instantInExcerptMs, 2200);
    assert.throws(() => adjustWindow(second, 8200, 6199, 11800));
    assert.throws(() => adjustWindow(second, 8200, 6200, 11801));
    assert.throws(() => adjustWindow(second, 8200, 6200, 8200));
    assert.throws(() => adjustWindow(second, 8200, 8201, 11800));
  }
});

test('T106 reject unsafe, unplayable and lost-instant releases', () => {
  for (const edit of [
    { durationMs: 2200 },
    { startRelMs: 3201 },
    { durationMs: 7001 },
    { shiftMs: -1001 },
    { shiftMs: Number.MAX_SAFE_INTEGER },
    { durationMs: 5000.5 },
  ]) {
    assert.throws(() => restoreApproval(selection, { ...placement, ...edit }));
  }
  assert.throws(() => restoreApproval({ ...selection, durationA: 12999 }, placement));
});
