import assert from 'node:assert/strict';
import test from 'node:test';
import { project, ranges, validProjection } from '../../server/media/projection.js';

test('T197 contiguous windows, final aligned tail, short recordings and silence', () => {
  assert.deepEqual(ranges(13000), [
    [0, 8000],
    [4000, 12000],
    [5000, 13000],
  ]);
  assert.deepEqual(ranges(12000), [
    [0, 8000],
    [4000, 12000],
  ]);
  assert.deepEqual(ranges(870), [[0, 870]]);
  assert.deepEqual(ranges(0), []);
  assert.equal(project([], 0, 8000), null);
  assert.equal(project([{ hash: 0x081003, tMs: 1 }], 0, 100), null);
});
test('T197 golden sparse collisions, exclusive partner bound and 16 by 8 histogram', () => {
  const points = [
    { hash: 0x081003, tMs: 0 },
    { hash: 0x081003, tMs: 20 },
    { hash: 0x202008, tMs: 40 },
    { hash: 0x222203, tMs: 240 },
  ];
  const q = project(points, 0, 300)!;
  assert.deepEqual(q.sparse.indices, [0x081003, 0x202008]);
  const norm = Math.hypot(Math.log(3), Math.log(2));
  assert.ok(Math.abs(q.sparse.values[0]! - Math.log(3) / norm) < 1e-10);
  assert.equal(q.dense.length, 128);
  assert.ok(Math.abs(q.dense[0]! - 2 / Math.sqrt(5)) < 1e-10);
  assert.ok(Math.abs(q.dense[17]! - 1 / Math.sqrt(5)) < 1e-10);
  assert.deepEqual(
    q,
    project(
      points.map((p) => ({ ...p, tMs: p.tMs + 501 })),
      501,
      801,
    ),
  );
  assert.ok(validProjection(q));
  assert.ok(!validProjection({ ...q, dense: Array(128).fill(NaN) }));
  assert.ok(!validProjection({ ...q, sparse: { indices: [1, 1], values: [0.6, 0.8] } }));
  assert.throws(() => project([{ hash: NaN, tMs: 1 }], 0, 200));
});
