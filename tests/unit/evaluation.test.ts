import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  score,
  latency,
  type Prediction,
  type PreparedRun,
  type Decision,
} from '../../scripts/evaluation-score.js';

function prediction(id: string, lag: number): Prediction {
  const first = [
    { alias: 'other', start: 0, end: 8000 },
    { alias: 'x', start: 0, end: 5000 },
    { alias: 'x', start: 5000, end: 13000 },
  ];
  const d: Decision = { top: 'x', runner: 'other', lag, covered: true, state: 'matched', ms: 50, first };
  return {
    id,
    selectedMs: 5000,
    dependencies: ['capture'],
    methods: { date: d, envelope: d, exhaustive: d, dense: d, sparse: d, fused: d },
  };
}
test('a refused visual subject never erases a false acoustic proposal, and 100 ms fails', () => {
  const predictions = [prediction('one', 99), prediction('two', 100), prediction('three', 0)];
  const result = score(predictions, [
    { id: 'one', source: 'x', lag: 0, subject: 'other' },
    { id: 'two', source: 'x', lag: 0 },
    { id: 'three', source: null, lag: null },
  ]);
  const f = result.metrics.at(-1)!;
  assert.equal(f.correct, 1);
  assert.equal(f.negativeAccepts, 1);
  assert.equal(f.falseAccepts, 2);
  assert.equal(f.median, 99.5);
  assert.equal(f.worst, 100);
  assert.equal(f.recall[0]!.window, 0);
  assert.equal(f.recall[1]!.window, 2);
  predictions[0]!.methods.fused.first!.pop();
  assert.equal(
    score(predictions.slice(0, 1), [{ id: 'one', source: 'x', lag: 0 }]).metrics.at(-1)!.recall[2]!.window,
    0,
  );
  assert.throws(() => score(predictions, []));
});
test('only correct rendered outcomes under three seconds count and errors are infinite', () => {
  const runs: PreparedRun[] = Array.from({ length: 100 }, (_, i) => ({
    operation: 'run-' + i,
    expected: i % 2 ? 'miss' : 'review',
    rendered: i % 2 ? 'miss' : 'review',
    elapsedMs: 2999,
  }));
  for (let i = 0; i < 5; i++) runs[i]!.rendered = 'failed';
  assert.equal(latency(runs).passed, true);
  runs[6]!.elapsedMs = 3000;
  assert.equal(latency(runs).passed, false);
  assert.equal(latency(runs).p95, 3000);
  runs[6]!.rendered = 'miss';
  assert.equal(latency(runs).p95, 'infinite');
  runs[6]!.operation = runs[7]!.operation;
  assert.throws(() => latency(runs));
});
