import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankMotion } from '../../scripts/check-picture-timing.js';

test('motion cross-check recovers either start order despite different scale and brightness', () => {
  const x = [0, 0, 2, 15, 10, 3, 2, 5, 11, 0, 0, 7, 3, 8, 6, 0, 1, 0, 0, 1];
  const y = [1, 2, 3, ...x.map((v) => 2 * v + 5)];
  assert.equal(rankMotion(x, y, 5, 15, 5).lagFrames, 3);
  assert.equal(rankMotion(y, x, 5, 15, 5).lagFrames, -3);
});
test('motion cross-check refuses unequal coverage, missing frames, static or repeating motion', () => {
  const x = Array.from({ length: 40 }, (_, i) => i % 3);
  assert.throws(() => rankMotion(x, x, 3, 35, 5), /Incomplete/);
  assert.throws(() => rankMotion(x, x, 5, 36, 5), /Incomplete/);
  assert.throws(() => rankMotion(x, x, 5, 35, 5), /unique/);
  assert.throws(
    () =>
      rankMotion(
        x,
        x.map(() => 1),
        5,
        35,
        5,
      ),
    /unique/,
  );
  assert.throws(() => rankMotion(x, x.with(20, NaN), 5, 35, 5), /Missing/);
});
