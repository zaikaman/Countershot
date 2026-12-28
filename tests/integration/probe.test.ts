import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { extractPcmWindow } from '../../server/media/audio.js';
import { DEFAULT_MEDIA_LIMITS, INPUT_MAX_BYTES, MediaError } from '../../server/media/limits.js';
import { probeMediaFile } from '../../server/media/probe.js';
import { runMediaCommand } from '../../server/media/process.js';

function sha256(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

describe('server/media probe, process and audio (T016)', () => {
  let tmpDir: string;
  let validMp4: string;
  let rotatedMp4: string;
  let noAudioMp4: string;
  let silentMp4: string;
  let webmNamedMp4: string;
  let corruptMp4: string;
  let longToneMp4: string;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-probe-'));
    validMp4 = path.join(tmpDir, 'valid.mp4');
    rotatedMp4 = path.join(tmpDir, 'rotated.mp4');
    noAudioMp4 = path.join(tmpDir, 'no-audio.mp4');
    silentMp4 = path.join(tmpDir, 'silent.mp4');
    webmNamedMp4 = path.join(tmpDir, 'deceptive.mp4');
    corruptMp4 = path.join(tmpDir, 'corrupt.mp4');
    longToneMp4 = path.join(tmpDir, 'long-tone.mp4');

    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x240:rate=30',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
      '-c:a', 'aac', '-ar', '48000', '-ac', '1',
      validMp4,
    ]);

    const rotatedBase = path.join(tmpDir, 'rotated-base.mp4');
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x180:rate=30',
      '-f', 'lavfi', '-i', 'sine=frequency=520:duration=2',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
      '-c:a', 'aac', '-ar', '48000', '-ac', '1',
      rotatedBase,
    ]);
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-display_rotation', '90',
      '-i', rotatedBase,
      '-c', 'copy',
      rotatedMp4,
    ]);

    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=2:size=160x120:rate=30',
      '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
      noAudioMp4,
    ]);

    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=2:size=160x120:rate=30',
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono:d=2',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
      '-c:a', 'aac', '-shortest',
      silentMp4,
    ]);

    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=1:size=160x120:rate=30',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
      '-c:v', 'libvpx', '-c:a', 'libopus',
      '-f', 'webm',
      webmNamedMp4,
    ]);

    fs.writeFileSync(corruptMp4, Buffer.from('not a real mp4 file at all'));

    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=12:size=160x120:rate=30',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6',
      '-f', 'lavfi', '-i', 'sine=frequency=1760:duration=6',
      '-filter_complex', '[1:a][2:a]concat=n=2:v=0:a=1[aout]',
      '-map', '0:v', '-map', '[aout]',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
      '-c:a', 'aac', '-ar', '48000', '-ac', '1',
      longToneMp4,
    ]);
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('accepts valid H.264/AAC MP4, detects rotation and leaves source bytes unchanged', async () => {
    const beforeHash = sha256(validMp4);
    const info = await probeMediaFile(validMp4);
    assert.equal(info.hasVideo, true);
    assert.equal(info.hasAudio, true);
    assert.equal(info.videoCodec, 'h264');
    assert.equal(info.audioCodec, 'aac');
    assert.ok(info.durationMs >= 1900 && info.durationMs <= 2200);
    assert.equal(sha256(validMp4), beforeHash);

    const rot = await probeMediaFile(rotatedMp4);
    assert.equal(Math.abs(rot.rotationDeg), 90);
    assert.equal(rot.displayWidth, 180);
    assert.equal(rot.displayHeight, 320);
  });

  it('classifies corrupt, deceptive container, missing audio, exact 30 MiB and one-byte-below limits', async () => {
    await assert.rejects(
      () => probeMediaFile(corruptMp4),
      (err: unknown) => err instanceof MediaError && err.code === 'unreadable_media',
    );
    await assert.rejects(
      () => probeMediaFile(webmNamedMp4),
      (err: unknown) => err instanceof MediaError && err.code === 'unsupported_media',
    );
    await assert.rejects(
      () => probeMediaFile(noAudioMp4),
      (err: unknown) => err instanceof MediaError && err.code === 'missing_audio',
    );

    const exactLimit = path.join(tmpDir, 'exact-30mib.mp4');
    const underLimit = path.join(tmpDir, 'under-30mib.mp4');
    const fd1 = fs.openSync(exactLimit, 'w');
    fs.ftruncateSync(fd1, INPUT_MAX_BYTES);
    fs.closeSync(fd1);
    const fd2 = fs.openSync(underLimit, 'w');
    fs.ftruncateSync(fd2, INPUT_MAX_BYTES - 1);
    fs.closeSync(fd2);

    await assert.rejects(
      () => probeMediaFile(exactLimit),
      (err: unknown) => err instanceof MediaError && err.code === 'oversized_media',
    );
    await assert.rejects(
      () => probeMediaFile(underLimit),
      (err: unknown) => err instanceof MediaError && err.code === 'unreadable_media',
    );
  });

  it('flags near-silence intervals and chunks PCM across blocks without spilling past allowed interval', async () => {
    await assert.rejects(
      () => extractPcmWindow(silentMp4, 0, 1500),
      (err: unknown) => err instanceof MediaError && err.code === 'quiet_interval',
    );

    const extracted = await extractPcmWindow(
      longToneMp4,
      0,
      5000,
      { ...DEFAULT_MEDIA_LIMITS, pcmBlockSamples: 32_000 },
    );
    assert.ok(extracted.blockCount >= 3);
    assert.equal(extracted.sampleRateHz, 16_000);
    assert.ok(extracted.samples.length <= 80_000);
    assert.ok(Math.abs(extracted.dcOffset) < 0.05);

    // Zero crossings for a 440 Hz tone are ~880 per second; if any 1760 Hz leaked from >=6000 ms, crossings would jump.
    let zeroCrossings = 0;
    for (let i = 1; i < extracted.samples.length; i += 1) {
      const prev = extracted.samples[i - 1] ?? 0;
      const cur = extracted.samples[i] ?? 0;
      if ((prev <= 0 && cur > 0) || (prev >= 0 && cur < 0)) {
        zeroCrossings += 1;
      }
    }
    const estHz = (zeroCrossings / 2) / (extracted.samples.length / extracted.sampleRateHz);
    assert.ok(estHz > 380 && estHz < 520, `Expected ~440 Hz inside [0,5000), got ${estHz.toFixed(1)} Hz`);
  });

  it('keeps delayed audio on the video timeline and rejects silent truncation', async () => {
    const delayed = path.join(tmpDir, 'delayed.mp4');
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-i', validMp4, '-itsoffset', '0.65',
      '-i', validMp4, '-map', '0:v', '-map', '1:a', '-c', 'copy', delayed,
    ]);
    const pcm = await extractPcmWindow(delayed, 0, 1600);
    assert.ok(pcm.samples.subarray(0, 8000).every(v => Math.abs(v) < 0.01));
    assert.ok(pcm.samples.subarray(12000).some(v => Math.abs(v) > 0.5));
    await assert.rejects(extractPcmWindow(validMp4, 0, 1600, { pcmRollingSamples: 8000 }),
      (error: unknown) => error instanceof MediaError && error.code === 'output_limit_exceeded');
  });

  it('enforces cancellation, stderr cap, timeout, and rejects non-local protocol paths with temp cleanup', async () => {
    await assert.rejects(
      () =>
        runMediaCommand({
          binary: 'ffprobe',
          args: ['-version'],
          inputPaths: ['http://example.com/clip.mp4'],
          workDir: tmpDir,
        }),
      (err: unknown) => err instanceof MediaError && err.code === 'invalid_path',
    );

    const controller = new AbortController();
    const cancelTimer = setTimeout(() => controller.abort(), 50);
    const cancelWorkDir = path.join(tmpDir, 'cancel-job');
    try {
      await assert.rejects(
        () =>
          runMediaCommand({
            binary: 'ffmpeg',
            args: ['-hide_banner', '-re', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=60', '-f', 'null', '-'],
            inputPaths: [],
            workDir: cancelWorkDir,
            signal: controller.signal,
            limits: { ...DEFAULT_MEDIA_LIMITS, mediaTimeoutMs: 5000 },
          }),
        (err: unknown) => err instanceof MediaError && err.code === 'cancelled',
      );
      assert.equal(fs.existsSync(cancelWorkDir), false);
    } finally {
      clearTimeout(cancelTimer);
    }

    await assert.rejects(
      () =>
        runMediaCommand({
          binary: 'ffmpeg',
          args: ['-hide_banner', '-loglevel', 'debug', '-f', 'lavfi', '-i', 'testsrc=duration=3:size=160x120:rate=30', '-f', 'null', '-'],
          inputPaths: [],
          workDir: path.join(tmpDir, 'stderr-job'),
          limits: { ...DEFAULT_MEDIA_LIMITS, stderrMaxBytes: 512 },
        }),
      (err: unknown) => err instanceof MediaError && err.code === 'stderr_limit_exceeded',
    );

    await assert.rejects(
      () =>
        runMediaCommand({
          binary: 'ffmpeg',
          args: ['-hide_banner', '-re', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=10', '-f', 'null', '-'],
          inputPaths: [],
          workDir: path.join(tmpDir, 'timeout-job'),
          limits: { ...DEFAULT_MEDIA_LIMITS, mediaTimeoutMs: 120 },
        }),
      (err: unknown) => err instanceof MediaError && err.code === 'timeout',
    );

    await assert.rejects(
      () =>
        runMediaCommand({
          binary: 'ffmpeg',
          args: ['-hide_banner', '-re', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=5', '-f', 'null', '-'],
          inputPaths: [],
          workDir: path.join(tmpDir, 'mem-job'),
          limits: { ...DEFAULT_MEDIA_LIMITS, mediaMemoryMiB: 1 },
        }),
      (err: unknown) => err instanceof MediaError && err.code === 'memory_limit_exceeded',
    );
  });
});
