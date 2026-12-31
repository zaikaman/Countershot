import { spawn } from 'node:child_process';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { visitQueries } from '../../server/demo/query-worker.js';

const sample = { question: 'a line\nwith a break', visual: true };
const signal = new AbortController().signal;
const start = () => spawn(process.execPath, ['-e', [
  "const input = require('node:readline').createInterface({ input: process.stdin });",
  "input.on('line', line => {",
  '  const row = JSON.parse(line);',
  "  if (row.question === 'wait') return;",
  "  if (row.question === 'bad') return console.log('invalid');",
  "  process.stdout.write('{');",
  '  setTimeout(() => console.log(JSON.stringify({pid: process.pid, ...row}).slice(1)), 10);',
  '});',
].join('\n')], { stdio: ['pipe', 'pipe', 'ignore'] });

test('queries reuse only their visitor process, and closing the visit erases that boundary', async t => {
  const first = visitQueries(start);
  const second = visitQueries(start);
  t.after(async () => { await Promise.all([first.stop(), second.stop()]); });
  const [a, b] = await Promise.all([first.ask(sample, signal), second.ask(sample, signal)]) as {pid:number}[];
  assert.notEqual(a!.pid, b!.pid);
  const next = { question: 'a different question', visual: false };
  assert.deepEqual(await first.ask(next, signal), {pid: a!.pid, ...next});
  await first.stop();
  await assert.rejects(first.ask(next, signal), /unavailable/);
  assert.deepEqual(await second.ask(next, signal), {pid: b!.pid, ...next});
});

test('a pending visitor query cannot be overwritten or reused after cancellation, timeout or a broken reply', async t => {
  const clients: ReturnType<typeof start>[] = [];
  const pipe = visitQueries(() => {
    const process = start();
    clients.push(process);
    return process;
  }, 60000, 3000);
  t.after(() => pipe.stop());
  const controller = new AbortController();
  const pending = pipe.ask({ ...sample, question: 'wait' }, controller.signal);
  const closed = once(clients[0]!, 'close');
  await assert.rejects(pipe.ask(sample, signal), /unavailable/);
  controller.abort();
  await assert.rejects(pending, /unavailable/);
  await closed;
  const broken = pipe.ask({ ...sample, question: 'bad' }, signal);
  const discarded = once(clients[1]!, 'close');
  await assert.rejects(broken, /unavailable/);
  await discarded;
  await pipe.ask(sample, signal);
  assert.equal(clients.length, 3);
  const stalled = visitQueries(start, 60000, 25);
  t.after(() => stalled.stop());
  await assert.rejects(stalled.ask({ ...sample, question: 'wait' }, signal), /unavailable/);
  await stalled.stop();
});

test('an idle visitor releases the model and may search again', async t => {
  const children: ReturnType<typeof start>[] = [];
  const pipe = visitQueries(() => {
    const process = start();
    children.push(process);
    return process;
  }, 60);
  t.after(() => pipe.stop());
  const reply = pipe.ask(sample, signal);
  const closed = once(children[0]!, 'close');
  await reply;
  await closed;
  await pipe.ask(sample, signal);
  assert.equal(children.length, 2);
});
