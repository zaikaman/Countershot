import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fixture, digest, ok } from '../support/release.js';

test('T085 T105 decode actual recipient bytes with VFR, delayed AAC, rotation and hidden tracks', async (t) => {
  const f = await fixture(t, true);
  const p = await f.prepare();
  assert.equal(p.durationMs, 6000);
  await f.approve(p);
  const { media, action } = await f.ready();
  await ok(action());
  const bytes = Buffer.from(await (await media()).arrayBuffer());
  assert.equal(digest(bytes), p.previewDigest);
  const probe = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_streams', '-show_chapters', '-show_format', '-of', 'json', 'pipe:0'],
    { input: bytes },
  ).toString();
  assert.doesNotMatch(probe, /Secret|"location|Confidential|rotation|marker\.mp4/i);
  const data = JSON.parse(probe);
  assert.equal(data.streams.length, 2);
  assert.deepEqual(data.chapters, []);
  assert.equal(data.streams[0].width, 120);
  assert.equal(data.streams[0].height, 160);
  assert.equal(Number(data.format.duration), 6);
  const decode = (args: string[]) =>
    execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', ...args, 'pipe:1'], { input: bytes });
  const frames = decode(['-an', '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo']);
  assert.equal(frames.length, 3 * 150);
  for (let i = 0; i < frames.length; i += 3) assert.ok(frames[i]! < 30 && frames[i + 2]! > 220);
  const pcm = decode(['-vn', '-ac', '1', '-ar', '48000', '-f', 's16le']);
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
  assert.ok(samples.length >= 288000 && samples.length < 289024);
  assert.ok(samples.some((s) => Math.abs(s) > 8000));
  for (const edge of [samples.slice(0, 4800), samples.slice(-4800)]) assert.ok(edge.every((s) => Math.abs(s) < 500));
  t.diagnostic(
    JSON.stringify({
      bytes: bytes.length,
      frames: frames.length / 3,
      samples: samples.length,
      digest: p.previewDigest,
    }),
  );
});

test('T085 a partial frame at either edge forces an inward preview', async (t) => {
  const f = await fixture(t);
  const p = await f.preview({ startMs: 4001, endMs: 9999 });
  assert.deepEqual([p.startMs, p.endMs, p.durationMs, p.previewedAt], [4040, 9960, 5920, null]);
  assert.equal((await f.b(f.review + '/decision', 'POST', f.approval(p), p.revision)).ok, false);
});

test('T085 no empty or uncertain sub-frame release', async (t) => {
  const f = await fixture(t);
  for (const endMs of [7000, 7001])
    assert.equal((await f.b(f.review + '/preview', 'POST', { ...f.trim, startMs: 7000, endMs }, 1)).ok, false);
  assert.equal((await f.b(f.review + '/media')).ok, false);
});

test('T085 label-only changes keep the reviewed interval at fractional frame rates', async (t) => {
  const f = await fixture(t, false, '30000/1001');
  const first = await f.prepare();
  const { startMs, endMs } = first;
  assert.ok(startMs >= f.trim.startMs && endMs <= f.trim.endMs);
  const next = await f.preview({ startMs, endMs, label: 'New angle' }, first.revision);
  assert.equal(next.revision, first.revision + 1);
  assert.deepEqual([next.startMs, next.endMs, next.previewDigest], [startMs, endMs, first.previewDigest]);
  assert.equal(next.previewedAt, null);
  assert.equal((await f.ack(next)).ok, false);
});
