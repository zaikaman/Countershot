import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { evaluate } from '../../scripts/evaluate.js';
test('opaque development trials exercise real decoding, filters, matching and scoring without a provider', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-evaluation-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 }));
  const sha = (file: string) =>
    createHash('sha256')
      .update(fs.readFileSync(path.join(root, file)))
      .digest('hex');
  const clip = (alias: string, seed: number, delay: number) => {
    const file = alias + '.mp4';
    // Deterministic short test tones. Continuous broadband noise lacks salient peaks.
    const samples = new Int16Array(16000 * 14 - 16 * delay);
    for (let pos = 0; pos < samples.length - 1500; pos += 2100 + (seed % 1333)) {
      seed = (seed * 16807) % 2147483647;
      const frequency = 350 + (seed % 3600);
      for (let n = 0; n < 1500; n++)
        samples[pos + n] = Math.round(
          20000 * Math.sin((Math.PI * n) / 1500) * Math.sin((2 * Math.PI * frequency * n) / 16000),
        );
    }
    execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=size=160x120:rate=25:duration=14',
        '-f',
        's16le',
        '-ar',
        '16000',
        '-ac',
        '1',
        '-i',
        'pipe:0',
        '-af',
        'adelay=' + delay,
        '-t',
        '14',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        path.join(root, file),
      ],
      { input: Buffer.from(samples.buffer) },
    );
    return { alias, file, sha256: sha(file) };
  };
  const query = clip('a', 111, 0),
    right = clip('b', 111, 2000),
    wrong = clip('c', 446, 0),
    silent = clip('d', 123, 12000);
  const trial = { query, startMs: 1000, selectedMs: 5000, endMs: 9000, dependencies: ['event-a'] };
  const trials = [
    { ...trial, id: 'one', candidates: [wrong, right] },
    { ...trial, id: 'two', candidates: [wrong] },
    { ...trial, query: silent, id: 'three', candidates: [wrong] },
  ];
  fs.writeFileSync(
    path.join(root, 'answers.json'),
    JSON.stringify([
      { id: 'one', source: 'b', lag: 2000 },
      { id: 'two', source: null, lag: null },
      { id: 'three', source: null, lag: null },
    ]),
  );
  const file = path.join(root, 'request.json');
  const write = (kind: string) =>
    fs.writeFileSync(
      file,
      JSON.stringify({ kind, trials, answersDigest: sha('answers.json'), excludedEvents: [] }),
    );
  write('tuning');
  await assert.rejects(evaluate(file));
  write('held-out');
  await assert.rejects(evaluate(file));
  write('synthetic');
  const r = await evaluate(file);
  const f = r.metrics.at(-1)!;
  assert.equal(f.incomplete, 0);
  assert.equal(f.correct, 1);
  assert.equal(f.negativeAccepts, 0);
  assert.equal(r.predictions[2]!.methods.fused.state, 'quiet');
  assert.equal(r.rows[2]!.decisions.at(-1)!.abstain, true);
  assert.equal(f.recall[2]!.window, 1);
  assert.equal(r.predictions[0]!.methods.date.missingDates?.length, 2);
  assert.equal(JSON.stringify(r).includes(root), false);
  assert.equal(fs.readdirSync(root).filter((k) => k.startsWith('predictions-')).length, 1);
});
