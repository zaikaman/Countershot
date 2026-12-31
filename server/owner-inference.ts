import { ApiError } from './http/errors.js';

type Run = (payload: unknown, signal: AbortSignal) => Promise<unknown>;
const busy = () => new ApiError(
  'service_unavailable',
  'Word search is busy.',
  'Try again shortly or mark the moment by hand.',
);

// An owner installation has one memory budget across all accounts. Split
// decoding from image inference and release the process between passes.
// A waiting query can run between passes. Only publish a complete result.
export function ownerInference(run: Run): Run {
  let active = false;
  const waiting: (() => void)[] = [];
  async function execute(payload: unknown, signal: AbortSignal) {
    if (signal.aborted || waiting.length >= 4) throw busy();
    if (active) {
      await new Promise<void>((resolve, reject) => {
        const cancel = () => {
          const index = waiting.indexOf(wake);
          if (index !== -1) waiting.splice(index, 1);
          signal.removeEventListener('abort', cancel);
          clearTimeout(timer);
          reject(busy());
        };
        const wake = () => {
          signal.removeEventListener('abort', cancel);
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(cancel, 15000);
        waiting.push(wake);
        signal.addEventListener('abort', cancel, { once: true });
      });
    }
    active = true;
    try {
      if (signal.aborted) throw busy();
      const result = await run(payload, signal);
      if (signal.aborted) throw busy();
      return result;
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active = false;
    }
  }
  return async (payload, signal) => {
    const request = payload as { file?: string; modes?: string[]; duration?: number };
    if (!request.file || !request.modes?.includes('visual')) return execute(payload, signal);
    if (request.modes.length === 1) {
      const frames = await execute(payload, signal);
      if (!Array.isArray(frames) || !frames.length) throw busy();
      return frames;
    }
    const other = await execute({ ...request, modes: request.modes.filter(m => m !== 'visual') }, signal);
    if (!Array.isArray(other)) throw busy();
    const frames = await execute({
      file: request.file, duration: request.duration, modes: ['visual'],
    }, signal);
    if (!Array.isArray(frames) || !frames.length) throw busy();
    return [...other, ...frames];
  };
}
