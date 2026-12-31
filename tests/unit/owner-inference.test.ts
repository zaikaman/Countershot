import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ownerInference } from '../../server/owner-inference.js';

const recording = {
  file: 'private.mp4', duration: 20000,
  modes: ['speech', 'sound', 'captions', 'visual'], captions: [{ text: 'A private question' }],
};
const question = { question: 'a balloon', visual: true };

test('account inference releases one model process before starting the next and preserves evidence order', async () => {
  const calls: unknown[] = [];
  let active = 0;
  const run = ownerInference(async payload => {
    assert.equal(++active, 1);
    calls.push(payload);
    await new Promise<void>(resolve => setImmediate(resolve));
    active--;
    return payload === question ? { query: true } : [calls.length];
  });
  const signal = new AbortController().signal;
  const [rows, query] = await Promise.all([run(recording, signal), run(question, signal)]);
  assert.deepEqual(calls, [
    { ...recording, modes: ['speech', 'sound', 'captions'] },
    question,
    { file: recording.file, duration: recording.duration, modes: ['visual'] },
  ]);
  assert.deepEqual(rows, [1, 3]);
  assert.deepEqual(query, { query: true });
});

test('withdrawal while running or queued prevents additional private work and frees capacity', async () => {
  const indexing = new AbortController();
  const waiting = new AbortController();
  let release!: () => void;
  const hold = new Promise<void>(done => { release = done; });
  const calls: unknown[] = [];
  const run = ownerInference(async payload => {
    calls.push(payload);
    await hold;
    return [];
  });
  const first = assert.rejects(run(recording, indexing.signal), /busy/);
  const queued = assert.rejects(run(question, waiting.signal), /busy/);
  const signal = new AbortController().signal;
  const rest = Array.from({ length: 3 }, () => run(question, signal));
  await assert.rejects(run(question, signal), /busy/);
  waiting.abort();
  await queued;
  const replacement = run(question, signal);
  indexing.abort();
  assert.equal(calls.length, 1);
  release();
  await Promise.all([first, ...rest, replacement]);
  assert.equal(calls.length, 5);
  assert.ok(calls.slice(1).every(p => p === question));
  await assert.rejects(run(recording, indexing.signal));
  assert.equal(calls.length, 5);
});

test('failure of either pass never returns a partial owner index', async () => {
  for (const failed of [1, 2]) {
    let n = 0;
    const run = ownerInference(async () => {
      if (++n === failed) throw Error('interrupted');
      return ['private evidence'];
    });
    await assert.rejects(run(recording, new AbortController().signal), /interrupted/);
    assert.equal(n, failed);
  }
  const run = ownerInference(async () => []);
  await assert.rejects(run(recording, new AbortController().signal));
  await assert.rejects(run({ ...recording, modes: ['visual'] }, new AbortController().signal));
});
