import type { ChildProcessByStdio } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';

type Worker = ChildProcessByStdio<Writable, Readable, null>;
type Question = { question: string; visual: boolean };
type Pending = {
  resolve: (row: unknown) => void;
  reject: (error: Error) => void;
  release: () => void;
};

// One pipe per disposable visitor library. Never multiplex visitors, retries
// or simultaneous queries. Discard the pipe if a reply becomes ambiguous.
export function visitQueries(launch: () => Worker, idleMs = 60000, timeoutMs = 20000) {
  let active: Worker | undefined;
  let closing: Promise<void> | undefined;
  let pending: Pending | undefined;
  let idle: NodeJS.Timeout | undefined;
  let stopped = false;
  const unavailable = () => Error('Sample query unavailable');

  function discard() {
    clearTimeout(idle);
    const worker = active;
    active = undefined;
    if (pending) {
      pending.release();
      pending.reject(unavailable());
      pending = undefined;
    }
    if (worker && worker.exitCode === null && worker.signalCode === null) worker.kill('SIGKILL');
  }
  function open() {
    const worker = launch();
    active = worker;
    let line = '';
    const failed = () => {
      if (worker === active) discard();
    };
    closing = new Promise<void>(resolve => worker.once('close', () => {
      failed();
      closing = undefined;
      resolve();
    }));
    worker.once('error', failed);
    worker.stdin.on('error', failed);
    worker.stdout.on('error', failed);
    worker.stdout.setEncoding('utf8');
    worker.stdout.on('data', (chunk: string) => {
      if (worker !== active) return;
      line += chunk;
      if (!pending || line.length > 4096) return discard();
      if (!line.includes('\n')) return;
      try {
        if (line.indexOf('\n') !== line.length - 1) return discard();
        const result: unknown = JSON.parse(line);
        line = '';
        pending.release();
        pending.resolve(result);
        pending = undefined;
        idle = setTimeout(discard, idleMs).unref();
      } catch {
        discard();
      }
    });
    return worker;
  }
  return {
    async ask(request: Question, signal: AbortSignal) {
      if (stopped || pending || signal.aborted || (!active && closing)) throw unavailable();
      clearTimeout(idle);
      const worker = active ?? open();
      return new Promise<unknown>((resolve, reject) => {
        const timer = setTimeout(discard, timeoutMs);
        const release = () => {
          signal.removeEventListener('abort', discard);
          clearTimeout(timer);
        };
        pending = { resolve, reject, release };
        signal.addEventListener('abort', discard, { once: true });
        worker.stdin.write(JSON.stringify(request) + '\n');
      });
    },
    async stop() {
      stopped = true;
      discard();
      await closing;
    },
  };
}
