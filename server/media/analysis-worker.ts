import fs from 'node:fs';
import path from 'node:path';
import { mediaScope } from './process.js';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import {
  compareLandmarksBatch,
  type BatchComparisonResult,
  type ComparisonThresholds,
} from './compare.js';
import { extractSpectralLandmarks, type ExtractedLandmarks } from './features.js';
import type { StoredLandmark } from '../store/features.js';

export interface WorkerExtractRequest {
  kind: 'extract';
  samples: Float32Array;
  sampleRateHz: number;
  windowStartMs: number;
  windowEndMs: number;
  maxLandmarks?: number | undefined;
}

export interface WorkerCompareRequest {
  kind: 'compare';
  queryLandmarks: StoredLandmark[];
  instantRelMs: number;
  lengthMs: number;
  batchIndex: number;
  batchTotal: number;
  candidates: Array<{ candidateAlias: string; landmarks: StoredLandmark[] }>;
  thresholds: ComparisonThresholds;
}

export type WorkerRequest = WorkerExtractRequest | WorkerCompareRequest;

export type WorkerResponse =
  | {
      ok: true;
      kind: 'extract';
      data: ExtractedLandmarks;
    }
  | {
      ok: true;
      kind: 'compare';
      data: BatchComparisonResult;
    }
  | {
      ok: false;
      error: string;
    };

export type AnalysisWorkerErrorCode = 'cancelled' | 'queue_full' | 'timeout' | 'worker_failed';

export class AnalysisWorkerError extends Error {
  readonly code: AnalysisWorkerErrorCode;
  constructor(code: AnalysisWorkerErrorCode, message: string) {
    super(message);
    this.name = 'AnalysisWorkerError';
    this.code = code;
  }
}

export interface AnalysisWorkerPoolOptions {
  maxWorkers?: number | undefined;
  maxQueue?: number | undefined;
  timeoutMs?: number | undefined;
  maxOldGenerationSizeMb?: number | undefined;
  maxYoungGenerationSizeMb?: number | undefined;
  /** Override worker entry script (used by unit tests for crash/hang fault injection). */
  workerScriptPath?: string | undefined;
}

if (!isMainThread && parentPort) {
  const port = parentPort;
  port.on('message', (msg: WorkerRequest) => {
    try {
      if (msg.kind === 'extract') {
        try {
          const res = extractSpectralLandmarks(
            msg.samples,
            msg.sampleRateHz,
            msg.windowStartMs,
            msg.windowEndMs,
            msg.maxLandmarks !== undefined ? { maxLandmarks: msg.maxLandmarks } : undefined,
          );
          port.postMessage({ ok: true, kind: 'extract', data: res } satisfies WorkerResponse);
        } finally {
          // This is the transferred slice, never the owner's original buffer.
          msg.samples.fill(0);
        }
      } else if (msg.kind === 'compare') {
        const res = compareLandmarksBatch({
          queryLandmarks: msg.queryLandmarks,
          instantRelMs: msg.instantRelMs,
          lengthMs: msg.lengthMs,
          batchIndex: msg.batchIndex,
          batchTotal: msg.batchTotal,
          candidates: msg.candidates,
          thresholds: msg.thresholds,
        });
        port.postMessage({ ok: true, kind: 'compare', data: res } satisfies WorkerResponse);
      } else {
        port.postMessage({ ok: false, error: 'Unsupported analysis worker task.' } satisfies WorkerResponse);
      }
    } catch (err) {
      port.postMessage({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      } satisfies WorkerResponse);
    }
  });
}

function buildMinimalExtractPayload(req: WorkerExtractRequest): WorkerExtractRequest {
  // Clone only the slice needed inside [windowStartMs, windowEndMs) so caller memory isn't pinned
  // and out-of-window audio is never transferred into the worker thread.
  const sr = req.sampleRateHz;
  const sIdx = Math.max(0, Math.floor((req.windowStartMs / 1000) * sr));
  const eIdx = Math.min(req.samples.length, Math.floor((req.windowEndMs / 1000) * sr));
  const bounded = eIdx > sIdx ? req.samples.slice(sIdx, eIdx) : new Float32Array(0);
  const adjustedEndMs = Math.max(0, req.windowEndMs - req.windowStartMs);
  return {
    kind: 'extract',
    samples: bounded,
    sampleRateHz: sr,
    windowStartMs: 0,
    windowEndMs: adjustedEndMs,
    ...(req.maxLandmarks !== undefined ? { maxLandmarks: req.maxLandmarks } : {}),
  };
}

function buildMinimalComparePayload(req: WorkerCompareRequest): WorkerCompareRequest {
  return {
    kind: 'compare',
    queryLandmarks: req.queryLandmarks.map((l) => ({ hash: l.hash, tMs: l.tMs })),
    instantRelMs: req.instantRelMs,
    lengthMs: req.lengthMs,
    batchIndex: req.batchIndex,
    batchTotal: req.batchTotal,
    candidates: req.candidates.map((c) => ({
      candidateAlias: c.candidateAlias,
      landmarks: c.landmarks.map((l) => ({ hash: l.hash, tMs: l.tMs })),
    })),
    thresholds: req.thresholds,
  };
}

function resolveDefaultWorkerScript(): string {
  const selfPath = fileURLToPath(import.meta.url);
  if (!selfPath.endsWith('.ts')) {
    return selfPath;
  }
  // When imported directly from uncompiled TypeScript (e.g. Playwright runner),
  // spawn the compiled ESM worker bundle instead of raw .ts source.
  let cur = path.dirname(selfPath);
  while (true) {
    const candidate = path.join(cur, 'dist', 'server', 'media', 'analysis-worker.js');
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const parent = path.dirname(cur);
    if (parent === cur) {
      return selfPath;
    }
    cur = parent;
  }
}

export class AnalysisWorkerPool {
  private readonly maxWorkers: number;
  private readonly maxQueue: number;
  private readonly timeoutMs: number;
  private readonly maxOldGenerationSizeMb: number;
  private readonly maxYoungGenerationSizeMb: number;
  private readonly workerScriptPath: string;
  private readonly queue: Array<{
    req: WorkerRequest;
    resolve: (v: ExtractedLandmarks | BatchComparisonResult) => void;
    reject: (e: Error) => void;
    signal?: AbortSignal | undefined;
    cleanupAbort?: (() => void) | undefined;
    origWindowStartMs?: number | undefined;
    origWindowEndMs?: number | undefined;
  }> = [];
  private active = 0;
  private stopping?: Promise<void>;
  private readonly idleWorkers: Array<{ worker: Worker; detachIdle: () => void }> = [];
  private readonly liveWorkers = new Set<Worker>();

  constructor(options?: AnalysisWorkerPoolOptions) {
    this.maxWorkers = Math.max(1, options?.maxWorkers ?? 1);
    this.maxQueue = Math.max(0, options?.maxQueue ?? 8);
    this.timeoutMs = Math.max(50, options?.timeoutMs ?? 30_000);
    this.maxOldGenerationSizeMb = Math.max(16, options?.maxOldGenerationSizeMb ?? 256);
    this.maxYoungGenerationSizeMb = Math.max(8, options?.maxYoungGenerationSizeMb ?? 64);
    this.workerScriptPath = options?.workerScriptPath ?? resolveDefaultWorkerScript();
  }

  getStats(): {
    active: number;
    queued: number;
    maxWorkers: number;
    maxQueue: number;
    maxOldGenerationSizeMb: number;
    maxYoungGenerationSizeMb: number;
  } {
    return {
      active: this.active,
      queued: this.queue.length,
      maxWorkers: this.maxWorkers,
      maxQueue: this.maxQueue,
      maxOldGenerationSizeMb: this.maxOldGenerationSizeMb,
      maxYoungGenerationSizeMb: this.maxYoungGenerationSizeMb,
    };
  }

  async runExtract(req: WorkerExtractRequest, signal?: AbortSignal): Promise<ExtractedLandmarks> {
    const minimal = buildMinimalExtractPayload(req);
    const raw = (await this.enqueue(minimal, signal, req.windowStartMs, req.windowEndMs)) as ExtractedLandmarks;
    return {
      extractorVersion: raw.extractorVersion,
      startMs: req.windowStartMs,
      endMs: req.windowEndMs,
      landmarks: raw.landmarks,
    };
  }

  async runCompare(req: WorkerCompareRequest, signal?: AbortSignal): Promise<BatchComparisonResult> {
    const minimal = buildMinimalComparePayload(req);
    return (await this.enqueue(minimal, signal)) as BatchComparisonResult;
  }

  private enqueue(
    req: WorkerRequest,
    signal?: AbortSignal,
    origWindowStartMs?: number,
    origWindowEndMs?: number,
  ): Promise<ExtractedLandmarks | BatchComparisonResult> {
    const scope = mediaScope.getStore()?.signal;
    if (scope && scope !== signal) signal = signal ? AbortSignal.any([scope, signal]) : scope;
    if (this.stopping || signal?.aborted) {
      return Promise.reject(new AnalysisWorkerError('cancelled', 'Analysis cancelled.'));
    }
    if (this.active >= this.maxWorkers && this.queue.length >= this.maxQueue) {
      return Promise.reject(new AnalysisWorkerError('queue_full', 'Analysis worker queue is full. Retry shortly.'));
    }
    return new Promise((resolve, reject) => {
      const entry: (typeof this.queue)[number] = {
        req,
        resolve,
        reject,
        signal,
        origWindowStartMs,
        origWindowEndMs,
      };
      if (signal) {
        const onQueuedAbort = () => {
          const idx = this.queue.indexOf(entry);
          if (idx >= 0) {
            this.queue.splice(idx, 1);
            entry.cleanupAbort?.();
            if (req.kind === 'extract') req.samples.fill(0);
            reject(new AnalysisWorkerError('cancelled', 'Analysis cancelled while queued.'));
          }
        };
        signal.addEventListener('abort', onQueuedAbort, { once: true });
        entry.cleanupAbort = () => signal.removeEventListener('abort', onQueuedAbort);
      }
      this.queue.push(entry);
      this.pump();
    });
  }

  private pump(): void {
    while (!this.stopping && this.active < this.maxWorkers && this.queue.length > 0) {
      const job = this.queue.shift()!;
      job.cleanupAbort?.();
      job.cleanupAbort = undefined;
      if (job.signal?.aborted) {
        job.reject(new AnalysisWorkerError('cancelled', 'Analysis cancelled.'));
        continue;
      }
      this.active += 1;
      this.executeOne(job.req, job.signal)
        .then(job.resolve, job.reject)
        .finally(() => {
          // Drop request buffer references immediately after exit.
          if (job.req.kind === 'extract') {
            job.req.samples = new Float32Array(0);
          }
          this.active -= 1;
          this.pump();
        });
    }
  }

  close(): Promise<void> {
    if (this.stopping) return this.stopping;
    const workers = [...this.liveWorkers];
    this.stopping = Promise.all(workers.map(worker => worker.terminate())).then(() => {});
    for (const job of this.queue.splice(0)) {
      job.cleanupAbort?.();
      if (job.req.kind === 'extract') job.req.samples.fill(0);
      job.reject(new AnalysisWorkerError('cancelled', 'Analysis cancelled.'));
    }
    while (this.idleWorkers.length > 0) {
      const idle = this.idleWorkers.pop()!;
      idle.detachIdle();
    }
    this.liveWorkers.clear();
    return this.stopping;
  }

  private acquireWorker(): Worker {
    while (this.idleWorkers.length > 0) {
      const entry = this.idleWorkers.pop()!;
      entry.detachIdle();
      if (this.liveWorkers.has(entry.worker)) {
        entry.worker.ref();
        return entry.worker;
      }
    }
    // Reused threads must not retain a previous visitor's request context
    // or inherit account service credentials.
    const worker = mediaScope.exit(() => new Worker(this.workerScriptPath, {
      env: {},
      execArgv: [],
      resourceLimits: {
        maxOldGenerationSizeMb: this.maxOldGenerationSizeMb,
        maxYoungGenerationSizeMb: this.maxYoungGenerationSizeMb,
      },
    }));
    this.liveWorkers.add(worker);
    return worker;
  }

  private releaseWorker(worker: Worker, reusable: boolean): void {
    if (this.stopping) return;
    if (!reusable || this.idleWorkers.length >= this.maxWorkers) {
      this.liveWorkers.delete(worker);
      void worker.terminate();
      return;
    }
    const evict = () => {
      detachIdle();
      const idx = this.idleWorkers.findIndex((entry) => entry.worker === worker);
      if (idx >= 0) this.idleWorkers.splice(idx, 1);
      this.liveWorkers.delete(worker);
    };
    const onIdleError = () => {
      evict();
      void worker.terminate();
    };
    const onIdleExit = () => {
      evict();
    };
    const onIdleMessage = () => {
      evict();
      void worker.terminate();
    };
    const detachIdle = () => {
      worker.off('error', onIdleError);
      worker.off('exit', onIdleExit);
      worker.off('message', onIdleMessage);
    };
    worker.on('error', onIdleError);
    worker.on('exit', onIdleExit);
    worker.on('message', onIdleMessage);
    worker.unref();
    this.idleWorkers.push({ worker, detachIdle });
  }

  private executeOne(
    req: WorkerRequest,
    signal?: AbortSignal,
  ): Promise<ExtractedLandmarks | BatchComparisonResult> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const worker = this.acquireWorker();

      const finish = (reusable: boolean, fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        worker.off('message', onMessage);
        worker.off('error', onError);
        worker.off('exit', onExit);
        this.releaseWorker(worker, reusable);
        if (this.stopping) return reject(new AnalysisWorkerError('cancelled', 'Analysis cancelled.'));
        fn();
      };

      const onAbort = () =>
        finish(false, () => reject(new AnalysisWorkerError('cancelled', 'Analysis cancelled.')));
      const timer = setTimeout(
        () => finish(false, () => reject(new AnalysisWorkerError('timeout', 'Analysis worker timed out.'))),
        this.timeoutMs,
      );
      timer.unref();
      signal?.addEventListener('abort', onAbort, { once: true });

      const onMessage = (msg: WorkerResponse) => {
        if (msg.ok) {
          finish(true, () => resolve(msg.data));
        } else {
          finish(false, () => reject(new AnalysisWorkerError('worker_failed', msg.error)));
        }
      };

      const onError = (err: Error) => {
        finish(false, () => reject(new AnalysisWorkerError('worker_failed', err.message)));
      };

      const onExit = (code: number) => {
        if (!settled) {
          finish(false, () =>
            reject(
              new AnalysisWorkerError(
                'worker_failed',
                `Analysis worker exited unexpectedly with status ${code}.`,
              ),
            ),
          );
        }
      };

      worker.once('message', onMessage);
      worker.once('error', onError);
      worker.once('exit', onExit);

      // Transfer ownership of the cloned ArrayBuffer for zero-copy extract dispatch.
      if (req.kind === 'extract' && req.samples.byteLength > 0 && req.samples.buffer instanceof ArrayBuffer) {
        worker.postMessage(req, [req.samples.buffer]);
      } else {
        worker.postMessage(req);
      }
    });
  }
}

let defaultPool: AnalysisWorkerPool | null = null;

export function getDefaultAnalysisWorkerPool(): AnalysisWorkerPool {
  if (!defaultPool) {
    defaultPool = new AnalysisWorkerPool({
      maxWorkers: 1,
      maxQueue: 8,
      timeoutMs: 30_000,
      maxOldGenerationSizeMb: 256,
      maxYoungGenerationSizeMb: 64,
    });
  }
  return defaultPool;
}

/** Process shutdown only. A single visitor ending must leave the shared pool running. */
export async function closeDefaultAnalysisWorkerPool(): Promise<void> {
  await defaultPool?.close();
}
