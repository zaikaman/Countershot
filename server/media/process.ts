import { AsyncLocalStorage } from 'node:async_hooks';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_MEDIA_LIMITS, MediaError, type MediaLimits } from './limits.js';

export type MediaBinary = 'ffmpeg' | 'ffprobe';

export interface MediaCommandOptions {
  binary: MediaBinary;
  args: string[];
  inputPaths: string[];
  workDir?: string | undefined;
  limits?: Partial<MediaLimits> | undefined;
  timeoutMs?: number | undefined;
  maxStdoutBytes?: number | undefined;
  onStdoutChunk?: ((chunk: Buffer) => void) | undefined;
  signal?: AbortSignal | undefined;
}

export interface MediaCommandResult {
  stdout: Buffer;
  stderr: string;
  durationMs: number;
}

const FORBIDDEN_PROTOCOL_RE = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/|\\\\\?\\pipe\\)/;
const activeByLimit = { count: 0 };
const waitQueue: Array<() => void> = [];

function isWindowsDrivePath(p: string): boolean {
  return process.platform === 'win32' && /^[a-zA-Z]:[\\/]/.test(p);
}

export function validateLocalInputPath(candidate: string): string {
  if (!candidate || typeof candidate !== 'string' || candidate.includes('\0')) {
    throw new MediaError('invalid_path', 'Input path is invalid.', 'Choose a local MP4 recording.');
  }
  const trimmed = candidate.trim();
  if (trimmed !== candidate || trimmed.startsWith('-')) {
    throw new MediaError('invalid_path', 'Input path format is rejected.', 'Choose a valid local recording.');
  }
  if (!isWindowsDrivePath(trimmed) && FORBIDDEN_PROTOCOL_RE.test(trimmed)) {
    throw new MediaError(
      'invalid_path',
      'Non-local media protocols are forbidden.',
      'Supply a validated local file.',
    );
  }
  if (/^(?:concat|subfile|pipe|tcp|udp|http|https|rtmp|rtsp|ftp|data|crypto):/i.test(trimmed)) {
    throw new MediaError('invalid_path', 'Disallowed media protocol.', 'Supply a validated local file.');
  }
  const resolved = path.resolve(trimmed);
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(resolved);
  } catch {
    throw new MediaError(
      'unreadable_media',
      'Media file could not be accessed.',
      'Verify the file exists and retry.',
    );
  }
  if (!stat.isFile()) {
    throw new MediaError('invalid_path', 'Input path must refer to a regular file.', 'Choose an MP4 file.');
  }
  return fs.realpathSync(resolved);
}

async function acquireSlot(maxConcurrent: number, signal?: AbortSignal): Promise<() => void> {
  if (signal?.aborted) {
    throw new MediaError('cancelled', 'Media operation was cancelled.', 'Retry when ready.');
  }
  const limit = Math.max(1, maxConcurrent);
  if (activeByLimit.count < limit) {
    activeByLimit.count += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      activeByLimit.count -= 1;
      const next = waitQueue.shift();
      if (next) next();
    };
  }
  await new Promise<void>((resolve, reject) => {
    const onWait = () => {
      cleanup();
      resolve();
    };
    const onAbort = () => {
      const idx = waitQueue.indexOf(onWait);
      if (idx >= 0) waitQueue.splice(idx, 1);
      cleanup();
      reject(new MediaError('cancelled', 'Media operation was cancelled while queued.', 'Retry when ready.'));
    };
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };
    waitQueue.push(onWait);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
  activeByLimit.count += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeByLimit.count -= 1;
    const next = waitQueue.shift();
    if (next) next();
  };
}

interface WinProbeEntry {
  aborted: boolean;
  resolve: (rss: number | null) => void;
  timer: ReturnType<typeof setTimeout>;
}

let winProbeProc: ReturnType<typeof spawn> | undefined;
let winProbeBuf = '';
let winProbeIdleTimer: ReturnType<typeof setTimeout> | undefined;
const winProbePending: WinProbeEntry[] = [];
let winProbeExitHookRegistered = false;

function teardownWinProbe(): void {
  if (winProbeIdleTimer) {
    clearTimeout(winProbeIdleTimer);
    winProbeIdleTimer = undefined;
  }
  const proc = winProbeProc;
  winProbeProc = undefined;
  winProbeBuf = '';
  while (winProbePending.length > 0) {
    const entry = winProbePending.shift()!;
    clearTimeout(entry.timer);
    if (!entry.aborted) {
      entry.aborted = true;
      entry.resolve(null);
    }
  }
  if (proc) {
    try {
      proc.stdin?.end();
    } catch {
      // Ignore already closed stream.
    }
    try {
      proc.kill();
    } catch {
      // Ignore already exited probe.
    }
  }
}

function scheduleWinProbeIdleCleanup(): void {
  if (winProbeIdleTimer) {
    clearTimeout(winProbeIdleTimer);
  }
  if (!winProbeProc || winProbePending.length > 0) {
    winProbeIdleTimer = undefined;
    return;
  }
  winProbeIdleTimer = setTimeout(() => {
    winProbeIdleTimer = undefined;
    if (winProbePending.length === 0) {
      teardownWinProbe();
    }
  }, 5000);
  winProbeIdleTimer.unref();
}

function ensureWinProbe(): ReturnType<typeof spawn> | undefined {
  if (winProbeProc && winProbeProc.exitCode === null && !winProbeProc.killed) {
    return winProbeProc;
  }
  teardownWinProbe();
  if (!winProbeExitHookRegistered) {
    winProbeExitHookRegistered = true;
    process.once('exit', () => teardownWinProbe());
  }
  const script =
    "$ErrorActionPreference='SilentlyContinue';while(($l=[Console]::In.ReadLine()) -ne $null){if($l -eq ''){continue};try{$p=[System.Diagnostics.Process]::GetProcessById([int]$l);if($p -and -not $p.HasExited){[Console]::Out.WriteLine($p.WorkingSet64)}else{[Console]::Out.WriteLine('0')}}catch{[Console]::Out.WriteLine('0')}}";
  try {
    const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      shell: false,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    proc.unref();
    (proc.stdin as { unref?: () => void } | null)?.unref?.();
    (proc.stdout as { unref?: () => void } | null)?.unref?.();
    proc.stdout?.on('data', (chunk: Buffer) => {
      winProbeBuf += chunk.toString('utf8');
      const lines = winProbeBuf.split(/\r?\n/);
      winProbeBuf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const entry = winProbePending.shift();
        if (!entry) continue;
        clearTimeout(entry.timer);
        if (!entry.aborted) {
          entry.aborted = true;
          const num = Number(trimmed);
          entry.resolve(Number.isFinite(num) && num > 0 ? num : null);
        }
      }
      scheduleWinProbeIdleCleanup();
    });
    proc.on('error', () => {
      if (winProbeProc === proc) teardownWinProbe();
    });
    proc.on('exit', () => {
      if (winProbeProc === proc) teardownWinProbe();
    });
    winProbeProc = proc;
    return proc;
  } catch {
    return undefined;
  }
}

function readProcessRssBytes(pid: number): { promise: Promise<number | null>; cancel: () => void } {
  if (process.platform === 'linux') {
    let cancelled = false;
    const promise = new Promise<number | null>((resolve) => {
      fs.readFile(`/proc/${pid}/status`, 'utf8', (err, content) => {
        if (err || cancelled) {
          resolve(null);
          return;
        }
        const match = /^VmRSS:\s+(\d+)\s+kB$/m.exec(content);
        if (!match?.[1]) {
          resolve(null);
          return;
        }
        resolve(Number(match[1]) * 1024);
      });
    });
    return {
      promise,
      cancel: () => {
        cancelled = true;
      },
    };
  }
  if (process.platform === 'win32') {
    if (winProbeIdleTimer) {
      clearTimeout(winProbeIdleTimer);
      winProbeIdleTimer = undefined;
    }
    const proc = ensureWinProbe();
    if (!proc?.stdin?.writable) {
      return { promise: Promise.resolve(null), cancel: () => {} };
    }
    let entryRef: WinProbeEntry | undefined;
    const promise = new Promise<number | null>((resolve) => {
      const timer = setTimeout(() => {
        // Persistent helper timed out; reset it so later probes remain unblocked.
        if (entryRef && !entryRef.aborted) {
          entryRef.aborted = true;
          resolve(null);
          teardownWinProbe();
        }
      }, 1500);
      timer.unref();
      entryRef = { aborted: false, resolve, timer };
      winProbePending.push(entryRef);
      try {
        proc.stdin!.write(`${pid}\n`);
      } catch {
        clearTimeout(timer);
        if (!entryRef.aborted) {
          entryRef.aborted = true;
          const idx = winProbePending.indexOf(entryRef);
          if (idx >= 0) winProbePending.splice(idx, 1);
          resolve(null);
        }
        teardownWinProbe();
      }
    });
    return {
      promise,
      cancel: () => {
        if (entryRef && !entryRef.aborted) {
          entryRef.aborted = true;
          clearTimeout(entryRef.timer);
          entryRef.resolve(null);
        }
        scheduleWinProbeIdleCleanup();
      },
    };
  }
  return { promise: Promise.resolve(null), cancel: () => {} };
}

function killChildProcess(pid: number | undefined, killFn: () => boolean): void {
  if (!pid) {
    return;
  }
  try {
    // On Windows PATH may resolve to a Chocolatey shim. Killing just that
    // process leaves FFmpeg running and holding the output pipes open.
    if (process.platform === 'win32') {
      execFile(
        'taskkill.exe',
        ['/PID', String(pid), '/T', '/F'],
        { windowsHide: true, timeout: 2500 },
        (err) => {
          if (err) killFn();
        },
      );
    } else {
      killFn();
    }
  } catch {
    // Ignore already-exited race.
  }
}

function buildFfmpegArgs(rawArgs: string[], scoped: boolean): string[] {
  const envThreads = process.env.COUNTERSHOT_FFMPEG_THREADS;
  const threadCap = envThreads && /^[1-9]\d*$/.test(envThreads) ? envThreads : scoped ? '1' : null;
  if (!threadCap) {
    return rawArgs;
  }
  const adjusted = [...rawArgs];
  if (envThreads) {
    for (let i = 0; i < adjusted.length - 1; i += 1) {
      if (adjusted[i] === '-threads') {
        adjusted[i + 1] = threadCap;
      }
    }
  }
  const prefix = ['-threads', threadCap, '-filter_threads', threadCap];
  if (envThreads && adjusted.includes('-filter_complex')) {
    prefix.push('-filter_complex_threads', threadCap);
  }
  return [...prefix, ...adjusted];
}

export const mediaScope = new AsyncLocalStorage<{ limits: MediaLimits; signal: AbortSignal }>();
export async function runMediaCommand(options: MediaCommandOptions): Promise<MediaCommandResult> {
  const scope = mediaScope.getStore();
  if (scope)
    options = {
      ...options,
      limits: scope.limits,
      timeoutMs: Math.min(
        options.timeoutMs ?? Infinity,
        options.binary === 'ffprobe' ? scope.limits.probeTimeoutMs : scope.limits.mediaTimeoutMs,
      ),
      signal: options.signal ? AbortSignal.any([scope.signal, options.signal]) : scope.signal,
    };
  const limits: MediaLimits = { ...DEFAULT_MEDIA_LIMITS, ...options.limits };
  const timeoutMs =
    options.timeoutMs ?? (options.binary === 'ffprobe' ? limits.probeTimeoutMs : limits.mediaTimeoutMs);
  const maxStdoutBytes = options.maxStdoutBytes ?? limits.renderMaxBytes;
  const maxStderrBytes = limits.stderrMaxBytes;
  const maxMemoryBytes = limits.mediaMemoryMiB * 1024 * 1024;

  // Validate all caller-supplied input paths before acquiring resources or spawning.
  for (const inputPath of options.inputPaths) {
    validateLocalInputPath(inputPath);
  }

  let createdWorkDir: string | undefined;
  if (options.workDir) {
    const resolvedWorkDir = path.resolve(options.workDir);
    if (!fs.existsSync(resolvedWorkDir)) {
      fs.mkdirSync(resolvedWorkDir, { recursive: true });
      createdWorkDir = resolvedWorkDir;
    }
  }

  let release: (() => void) | undefined;
  const startedAt = Date.now();

  try {
    release = await acquireSlot(limits.maxMediaProcesses, options.signal);
    return await new Promise<MediaCommandResult>((resolve, reject) => {
      if (options.signal?.aborted) {
        reject(new MediaError('cancelled', 'Media operation was cancelled.', 'Retry when ready.'));
        return;
      }

      const args =
        options.binary === 'ffmpeg' ? buildFfmpegArgs(options.args, Boolean(scope)) : options.args;
      const child = spawn(options.binary, args, {
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        // Decoders never need the account server's provider or mail credentials.
        env: {
          PATH: process.env.PATH,
          SystemRoot: process.env.SystemRoot,
          TEMP: process.env.TEMP,
          TMP: process.env.TMP,
          TMPDIR: process.env.TMPDIR,
          LC_ALL: 'C',
        },
      });

      const stdoutChunks: Buffer[] = [];
      let stdoutBytes = 0;
      const stderrChunks: Buffer[] = [];
      let stderrBytes = 0;
      let settled = false;
      let memoryChecking = false;
      let cancelMemProbe: (() => void) | undefined;

      let failure: MediaError | undefined;
      const failAndKill = (err: MediaError) => {
        if (settled || failure) return;
        failure = err;
        cleanupTimers();
        killChildProcess(child.pid, () => child.kill('SIGKILL'));
      };

      const onAbort = () => {
        failAndKill(new MediaError('cancelled', 'Media operation was cancelled.', 'Retry when ready.'));
      };

      const timer = setTimeout(() => {
        failAndKill(
          new MediaError(
            'timeout',
            `${options.binary} exceeded the ${timeoutMs} ms time limit.`,
            'Try a shorter clip or retry once the workstation is idle.',
          ),
        );
      }, timeoutMs);
      timer.unref();

      const memTimer = setInterval(() => {
        if (settled || memoryChecking || !child.pid) return;
        memoryChecking = true;
        const probe = readProcessRssBytes(child.pid);
        cancelMemProbe = probe.cancel;
        void probe.promise
          .then((rss) => {
            if (!settled && rss !== null && rss > maxMemoryBytes) {
              failAndKill(
                new MediaError(
                  'memory_limit_exceeded',
                  `${options.binary} exceeded the ${limits.mediaMemoryMiB} MiB memory ceiling.`,
                  'Use a smaller supported clip within the documented budget.',
                ),
              );
            }
          })
          .finally(() => {
            memoryChecking = false;
            cancelMemProbe = undefined;
          });
      }, 150);
      memTimer.unref();

      const cleanupTimers = () => {
        clearTimeout(timer);
        clearInterval(memTimer);
        cancelMemProbe?.();
        cancelMemProbe = undefined;
        options.signal?.removeEventListener('abort', onAbort);
      };

      options.signal?.addEventListener('abort', onAbort, { once: true });

      child.stdout.on('data', (chunk: Buffer) => {
        if (settled || failure) return;
        stdoutBytes += chunk.length;
        if (stdoutBytes > maxStdoutBytes) {
          failAndKill(
            new MediaError(
              'output_limit_exceeded',
              `Media output exceeded the ${maxStdoutBytes}-byte limit.`,
              'Shorten the selected interval and try again.',
            ),
          );
          return;
        }
        if (options.onStdoutChunk) {
          try {
            options.onStdoutChunk(chunk);
          } catch (err) {
            const mediaErr =
              err instanceof MediaError
                ? err
                : new MediaError(
                    'process_failed',
                    'Stream processing failed.',
                    'Retry with a valid recording.',
                  );
            failAndKill(mediaErr);
          }
        } else {
          stdoutChunks.push(chunk);
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        if (settled || failure) return;
        stderrBytes += chunk.length;
        if (stderrBytes > maxStderrBytes) {
          failAndKill(
            new MediaError(
              'stderr_limit_exceeded',
              `${options.binary} stderr exceeded the ${maxStderrBytes}-byte cap.`,
              'Check whether the input recording is damaged or unsupported.',
            ),
          );
          return;
        }
        stderrChunks.push(chunk);
      });

      child.on('error', (err) => {
        failAndKill(
          new MediaError(
            'process_failed',
            `Could not launch ${options.binary}: ${err.message}`,
            'Confirm FFmpeg and FFprobe are installed on PATH.',
          ),
        );
      });

      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        cleanupTimers();
        if (failure) {
          reject(failure);
          return;
        }
        const stderr = Buffer.concat(stderrChunks).toString('utf8');
        if (code !== 0) {
          reject(
            new MediaError(
              'unreadable_media',
              `${options.binary} exited with status ${String(code)}.`,
              'Check that the file is a readable H.264/AAC MP4 recording.',
            ),
          );
          return;
        }
        resolve({
          stdout: options.onStdoutChunk ? Buffer.alloc(0) : Buffer.concat(stdoutChunks),
          stderr,
          durationMs: Date.now() - startedAt,
        });
      });
    });
  } finally {
    release?.();
    if (createdWorkDir) {
      fs.rmSync(createdWorkDir, { recursive: true, force: true });
    }
  }
}
