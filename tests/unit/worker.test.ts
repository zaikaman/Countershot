import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { AnalysisWorkerError, AnalysisWorkerPool } from '../../server/media/analysis-worker.js';
import { compareLandmarksBatch, DEFAULT_THRESHOLDS } from '../../server/media/compare.js';
import { extractSpectralLandmarks } from '../../server/media/features.js';
import { startTestCluster, type TestCluster } from '../support/cluster.js';

function makeSignal(durationMs: number, sr = 16_000): Float32Array {
  const len = Math.floor((durationMs / 1000) * sr);
  const out = new Float32Array(len);
  const notes = [
    [1500, 420], [1900, 780], [2500, 1140], [3200, 560],
    [4000, 1420], [4900, 880], [5800, 620], [6700, 1290],
  ] as const;
  for (const [ms, freq] of notes) {
    const start = Math.floor((ms / 1000) * sr);
    const width = Math.floor(0.25 * sr);
    for (let i = 0; i < width && start + i < len; i += 1) {
      out[start + i] = (out[start + i] ?? 0) + 0.6 * Math.sin((2 * Math.PI * freq * i) / sr);
    }
  }
  return out;
}

describe('AnalysisWorkerPool extraction, comparison, backpressure, cancellation, crash and restart (T062)', () => {
  let tmpDir: string;
  let faultWorkerPath: string;
  let cluster: TestCluster;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-worker-'));
    faultWorkerPath = path.join(tmpDir, 'fault-worker.mjs');
    // Fault-injection worker supporting crash, hang, slow reply and normal echo.
    fs.writeFileSync(
      faultWorkerPath,
      [
        "import { parentPort } from 'node:worker_threads';",
        'parentPort.on("message", (msg) => {',
        '  const mode = msg.windowEndMs;',
        '  if (mode === 111) process.exit(42);',
        '  if (mode === 222) { setTimeout(() => {}, 5000); return; }',
        '  if (mode === 333) {',
        '    setTimeout(() => parentPort.postMessage({ ok: true, kind: "extract", data: { extractorVersion: "fault-v1", startMs: 0, endMs: 333, landmarks: [{ hash: 1, tMs: 0 }] } }), 250);',
        '    return;',
        '  }',
        '  if (mode === 444) {',
        '    parentPort.postMessage({ ok: false, error: "simulated extraction failure" });',
        '    return;',
        '  }',
        '  parentPort.postMessage({ ok: true, kind: "extract", data: { extractorVersion: "fault-v1", startMs: 0, endMs: mode, landmarks: [{ hash: 7, tMs: 10 }] } });',
        '});',
      ].join('\n'),
      'utf8',
    );
    cluster = await startTestCluster({ dataRoot: tmpDir });
  });

  after(async () => {
    await cluster.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('matches pure extraction and comparison output while isolating caller buffers and reporting bounds', async () => {
    const pool = new AnalysisWorkerPool({
      maxWorkers: 1,
      maxQueue: 2,
      timeoutMs: 15_000,
      maxOldGenerationSizeMb: 256,
      maxYoungGenerationSizeMb: 64,
    });
    const stats = pool.getStats();
    assert.equal(stats.maxWorkers, 1);
    assert.equal(stats.maxQueue, 2);
    assert.equal(stats.maxOldGenerationSizeMb, 256);

    const signal = makeSignal(9_000);
    const originalLen = signal.length;
    const expected = extractSpectralLandmarks(signal, 16_000, 1000, 8000);
    const actual = await pool.runExtract({
      kind: 'extract',
      samples: signal,
      sampleRateHz: 16_000,
      windowStartMs: 1000,
      windowEndMs: 8000,
    });

    // Caller's Float32Array must stay intact because the worker receives a cloned bounded slice.
    assert.equal(signal.length, originalLen);
    assert.deepEqual(actual, expected);

    const cands = [
      { candidateAlias: 'cand-1', landmarks: expected.landmarks.map((l) => ({ hash: l.hash, tMs: l.tMs + 3200 })) },
    ];
    const expectedCmp = compareLandmarksBatch({
      queryLandmarks: expected.landmarks,
      instantRelMs: 3000,
      lengthMs: 7000,
      batchIndex: 0,
      batchTotal: 1,
      candidates: cands,
      thresholds: DEFAULT_THRESHOLDS,
    });
    const actualCmp = await pool.runCompare({
      kind: 'compare',
      queryLandmarks: expected.landmarks,
      instantRelMs: 3000,
      lengthMs: 7000,
      batchIndex: 0,
      batchTotal: 1,
      candidates: cands,
      thresholds: DEFAULT_THRESHOLDS,
    });
    assert.deepEqual(actualCmp, expectedCmp);
    assert.equal(pool.getStats().active, 0);
    assert.equal(pool.getStats().queued, 0);
  });

  it('enforces queue saturation, active/queued cancellation, timeout, crash recovery and keeps HTTP responsive', async () => {
    const pool = new AnalysisWorkerPool({
      maxWorkers: 1,
      maxQueue: 1,
      timeoutMs: 400,
      workerScriptPath: faultWorkerPath,
    });
    const tiny = new Float32Array(160);

    // 1. Queue saturation: 1 active + 1 queued succeed; 3rd rejects with queue_full while /health stays fast.
    const j1 = pool.runExtract({ kind: 'extract', samples: tiny, sampleRateHz: 16_000, windowStartMs: 0, windowEndMs: 333 });
    const j2 = pool.runExtract({ kind: 'extract', samples: tiny, sampleRateHz: 16_000, windowStartMs: 0, windowEndMs: 500 });
    await assert.rejects(
      () => pool.runExtract({ kind: 'extract', samples: tiny, sampleRateHz: 16_000, windowStartMs: 0, windowEndMs: 500 }),
      (err: unknown) => err instanceof AnalysisWorkerError && err.code === 'queue_full',
    );
    const healthStart = Date.now();
    const healthRes = await fetch(`${cluster.aUrl}/health`);
    assert.equal(healthRes.status, 200);
    assert.ok(Date.now() - healthStart < 200, 'Health endpoint should remain responsive while worker runs.');
    const [r1, r2] = await Promise.all([j1, j2]);
    assert.equal(r1.landmarks.length, 1);
    assert.equal(r2.endMs, 500);
    assert.equal(pool.getStats().active, 0);

    // 2. Cancellation of both active and queued jobs frees the pool immediately.
    const ctrlActive = new AbortController();
    const ctrlQueued = new AbortController();
    const activeJob = pool.runExtract(
      { kind: 'extract', samples: tiny, sampleRateHz: 16_000, windowStartMs: 0, windowEndMs: 222 },
      ctrlActive.signal,
    );
    const queuedJob = pool.runExtract(
      { kind: 'extract', samples: tiny, sampleRateHz: 16_000, windowStartMs: 0, windowEndMs: 500 },
      ctrlQueued.signal,
    );
    ctrlQueued.abort();
    await assert.rejects(
      () => queuedJob,
      (err: unknown) => err instanceof AnalysisWorkerError && err.code === 'cancelled',
    );
    ctrlActive.abort();
    await assert.rejects(
      () => activeJob,
      (err: unknown) => err instanceof AnalysisWorkerError && err.code === 'cancelled',
    );
    assert.equal(pool.getStats().active, 0);
    assert.equal(pool.getStats().queued, 0);

    // 3. Timeout terminates hung worker cleanly.
    const fastTimeoutPool = new AnalysisWorkerPool({
      maxWorkers: 1,
      maxQueue: 1,
      timeoutMs: 120,
      workerScriptPath: faultWorkerPath,
    });
    await assert.rejects(
      () => fastTimeoutPool.runExtract({ kind: 'extract', samples: tiny, sampleRateHz: 16_000, windowStartMs: 0, windowEndMs: 222 }),
      (err: unknown) => err instanceof AnalysisWorkerError && err.code === 'timeout',
    );

    // 4. Hard worker crash (exit 42) and structured error fail only their job; pool restarts cleanly on next request.
    await assert.rejects(
      () => pool.runExtract({ kind: 'extract', samples: tiny, sampleRateHz: 16_000, windowStartMs: 0, windowEndMs: 111 }),
      (err: unknown) => err instanceof AnalysisWorkerError && err.code === 'worker_failed',
    );
    await assert.rejects(
      () => pool.runExtract({ kind: 'extract', samples: tiny, sampleRateHz: 16_000, windowStartMs: 0, windowEndMs: 444 }),
      (err: unknown) => err instanceof AnalysisWorkerError && err.code === 'worker_failed' && err.message.includes('simulated extraction failure'),
    );
    const recovered = await pool.runExtract({
      kind: 'extract',
      samples: tiny,
      sampleRateHz: 16_000,
      windowStartMs: 0,
      windowEndMs: 600,
    });
    assert.equal(recovered.landmarks[0]?.hash, 7);
    assert.equal(pool.getStats().active, 0);
    assert.equal(pool.getStats().queued, 0);
  });
});
