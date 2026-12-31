// Mount this check separately from the image. Never accepts account files.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { localModels, validateMemoryQuery } = await import(
  pathToFileURL(path.resolve('dist/server/memory.js')).href
);
const { rankMemories } = await import(pathToFileURL(path.resolve('dist/server/memory-rank.js')).href);
const media = name => import(pathToFileURL(path.resolve('dist/server/media', name + '.js')).href);
const { probeMediaFile } = await media('probe');
const { renderCut } = await media('cut');
const { verifyCut } = await media('verify-cut');
const { renderFilm, filmBytes } = await media('keepsake');
assert.equal(process.env.COUNTERSHOT_OWNER_SEARCH, 'isolated');
assert.equal(process.platform, 'linux');
assert.notEqual(process.getuid(), 0);
assert.equal(process.versions.node, JSON.parse(fs.readFileSync('package.json', 'utf8')).engines.node);
for (const tool of ['ffmpeg', 'ffprobe']) {
  const version = execFileSync(tool, ['-version'], { encoding: 'utf8' }).split(' ')[2];
  assert.equal(version, '8.0.1', tool);
}
const run = localModels();
assert.ok(run);
const controller = new AbortController();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-word-check-'));
const file = path.join(dir, 'signal.mp4');
const portrait = path.join(dir, 'portrait.mp4');
const cut = path.join(dir, 'excerpt.mp4');
const film = path.join(dir, 'both.mp4');
const started = performance.now();
assert.equal(Number(fs.readFileSync('/sys/fs/cgroup/memory.max', 'utf8')), 1024 ** 3);
const [quota, period] = fs.readFileSync('/sys/fs/cgroup/cpu.max', 'utf8').trim().split(/\s+/).map(Number);
assert.ok(quota > 0 && quota === period, 'Apply the one CPU account limit');
let peak = 0;
const meter = setInterval(() => {
  const current = Number(fs.readFileSync('/sys/fs/cgroup/memory.current', 'utf8'));
  const detail = fs.readFileSync('/sys/fs/cgroup/memory.stat', 'utf8');
  const inactive = Number(detail.match(/^inactive_file (\d+)/m)?.[1] ?? 0);
  peak = Math.max(peak, current - inactive);
}, 25);
try {
  execFileSync('ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=352x288:rate=25:duration=4',
    '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=16000:duration=4',
    '-c:v', 'libx264', '-threads', '1', '-c:a', 'aac', '-ar', '48000', file,
  ]);
  execFileSync('ffmpeg', ['-v', 'error', '-display_rotation:v:0', '90', '-i', file, '-c', 'copy', portrait]);
  const view = await probeMediaFile(portrait);
  assert.deepEqual([view.displayWidth, view.displayHeight], [288, 352]);
  // Use the deployed renderers and boundary verifiers. An encoder listing or
  // a successful ingest alone does not exercise the two-camera filter graph.
  const { signal } = controller;
  await renderCut(portrait, cut, 800, 3200, signal);
  const single = await verifyCut(cut, 2400, 288, 352, signal, portrait, 800);
  const pair = await renderFilm(file, cut, film, 800, 2400, signal);
  for (const [output, receipt] of [[cut, single], [film, pair]]) {
    const bytes = await filmBytes(output, receipt.digest, receipt.byteCount);
    assert.equal(bytes.length, receipt.byteCount);
    assert.equal((await probeMediaFile(output)).durationMs, 2400);
  }
  const inputs = { file, duration: 4000 };
  const question = 'where did the river turn';
  const [rows, raw] = await Promise.all([
    run({ ...inputs, modes: ['sound', 'speech', 'visual'] }, controller.signal),
    run({ question, visual: true }, controller.signal),
  ]);
  const query = validateMemoryQuery(raw, question, true);
  const frames = rows.filter(row => row.kind === 'visual');
  assert.equal(frames.length, 8);
  assert.ok(frames.every(row => Buffer.from(row.embedding, 'base64').length === 512));
  const captions = await run({
    ...inputs, modes: ['captions'], captions: [{ startMs: 800, endMs: 1400, text: question }],
  }, controller.signal);
  const hits = rankMemories(question, query, [{ versionId: 'signal', rows: captions }]);
  assert.equal(hits[0]?.at, 1100);
  assert.equal(hits[0]?.versionId, 'signal');
  controller.abort();
  await assert.rejects(run({ question, visual: false }, controller.signal));
  assert.ok(peak > 0 && peak <= 800 * 1024 ** 2,
    `Insufficient account service headroom (sampled ${Math.ceil(peak / 1024 ** 2)} MiB, limit 800 MiB)`);
  assert.match(fs.readFileSync('/sys/fs/cgroup/memory.events', 'utf8'), /^oom_kill 0$/m);
  console.log(JSON.stringify({
    node: process.versions.node, ffmpeg: '8.0.1', excerptBytes: single.byteCount, filmBytes: pair.byteCount,
    frames: frames.length, captionMs: hits[0].at, elapsedMs: Math.round(performance.now() - started),
    sampledWorkingMiB: Math.ceil(peak / 1024 ** 2),
  }));
} finally {
  clearInterval(meter);
  for (const output of [film, cut, portrait, file]) if (fs.existsSync(output)) fs.unlinkSync(output);
  fs.rmdirSync(dir);
}
