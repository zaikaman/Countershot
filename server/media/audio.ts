import { validateInterval } from '../../shared/timing.js';
import { DEFAULT_MEDIA_LIMITS, MediaError, type MediaLimits } from './limits.js';
import { probeMediaFile } from './probe.js';
import { runMediaCommand } from './process.js';

export interface ExtractedPcmWindow {
  samples: Float32Array;
  sampleRateHz: number;
  startMs: number;
  endMs: number;
  blockCount: number;
  dcOffset: number;
  rms: number;
  peak: number;
}

const SILENCE_RMS_THRESHOLD = 1e-4;

export async function extractPcmWindow(
  filePath: string,
  windowStartMs: number,
  windowEndMs: number,
  limits?: Partial<MediaLimits>,
  options?: { signal?: AbortSignal; workDir?: string; silenceRmsThreshold?: number },
): Promise<ExtractedPcmWindow> {
  const data = await decodePcm(filePath, windowStartMs, windowEndMs, limits, options);
  return normalizeWindow(data, options?.silenceRmsThreshold);
}

// For consecutive automatic scans of one owner's original only. Do not use this
// reader for a wish, a shared recording or any other limited authorization.
export function ownerScanReader(file: string, durationMs: number, guard: () => void) {
  let decoded: Awaited<ReturnType<typeof decodePcm>> | undefined;
  return async (filePath: string, start: number, end: number) => {
    guard();
    if (filePath !== file) throw Error('Changed scan source');
    const bounds = validateInterval(start, end, durationMs);
    if (end - start > 8000) throw Error('Unexpected scan window');
    if (!decoded || start < decoded.bounds.startMs || end > decoded.bounds.endMs) {
      decoded = await decodePcm(file, start, Math.min(start + 28000, durationMs));
      guard();
    }
    const { sampleRateHz, samples } = decoded;
    const first = Math.floor(((start - decoded.bounds.startMs) / 1000) * sampleRateHz);
    const last = first + Math.floor(((end - start) / 1000) * sampleRateHz);
    const slice = samples.slice(first, last);
    return normalizeWindow({
      samples: slice, bounds, sampleRateHz,
      blockCount: Math.ceil(slice.length / DEFAULT_MEDIA_LIMITS.pcmBlockSamples),
    });
  };
}

async function decodePcm(
  filePath: string,
  windowStartMs: number,
  windowEndMs: number,
  limits?: Partial<MediaLimits>,
  options?: { signal?: AbortSignal; workDir?: string },
) {
  const effective: MediaLimits = { ...DEFAULT_MEDIA_LIMITS, ...limits };
  const probe = await probeMediaFile(filePath, effective, options);
  const bounds = validateInterval(windowStartMs, windowEndMs, probe.durationMs);

  const sampleRateHz = effective.sampleRateHz;
  const maxAllowedSamples = Math.floor(((bounds.endMs - bounds.startMs) / 1000) * sampleRateHz);
  if (maxAllowedSamples <= 0) {
    throw new MediaError('quiet_interval', 'Selected window is too short for audio analysis.', 'Widen the interval.');
  }
  const maxRolling = Math.max(1, effective.pcmRollingSamples);
  const blockSamples = Math.max(1, effective.pcmBlockSamples);
  if (maxAllowedSamples > maxRolling) {
    throw new MediaError('output_limit_exceeded', 'Analysis interval exceeds the PCM buffer.', 'Use a shorter interval.');
  }
  const targetSamples = maxAllowedSamples;

  const collected: Float32Array[] = [];
  let totalSamples = 0;
  let blockCount = 0;
  let currentBlockSamples = 0;
  let oddByte: number | null = null;

  const startSec = (bounds.startMs / 1000).toFixed(3);
  const durationSec = ((bounds.endMs - bounds.startMs) / 1000).toFixed(3);

  await runMediaCommand({
    binary: 'ffmpeg',
    args: [
      '-hide_banner',
      '-loglevel', 'error',
      '-nostdin',
      '-protocol_whitelist', 'file',
      '-ss', startSec,
      '-t', durationSec,
      '-i', probe.filePath,
      '-map', '0:a:0',
      '-vn', '-sn', '-dn',
      // Preserve leading silence when the audio track begins after the video.
      '-af', `aresample=${sampleRateHz}:first_pts=0`,
      '-ac', '1',
      '-ar', String(sampleRateHz),
      '-f', 's16le',
      '-acodec', 'pcm_s16le',
      'pipe:1',
    ],
    inputPaths: [probe.filePath],
    limits: effective,
    timeoutMs: effective.mediaTimeoutMs,
    maxStdoutBytes: Math.max(2 * maxAllowedSamples + 65_536, 131_072),
    signal: options?.signal,
    workDir: options?.workDir,
    onStdoutChunk: (rawChunk: Buffer) => {
      if (totalSamples >= targetSamples) {
        return;
      }
      let buf = rawChunk;
      if (oddByte !== null) {
        buf = Buffer.concat([Buffer.from([oddByte]), rawChunk]);
        oddByte = null;
      }
      if (buf.length % 2 === 1) {
        oddByte = buf[buf.length - 1] ?? 0;
        buf = buf.subarray(0, buf.length - 1);
      }
      const incomingCount = Math.floor(buf.length / 2);
      const takeCount = Math.min(incomingCount, targetSamples - totalSamples);
      if (takeCount <= 0) {
        return;
      }

      const floats = new Float32Array(takeCount);
      for (let i = 0; i < takeCount; i += 1) {
        floats[i] = buf.readInt16LE(i * 2) / 32_768;
      }
      collected.push(floats);
      totalSamples += takeCount;

      let remaining = takeCount;
      while (remaining > 0) {
        if (currentBlockSamples === 0) {
          blockCount += 1;
        }
        const space = blockSamples - currentBlockSamples;
        const used = Math.min(remaining, space);
        currentBlockSamples += used;
        remaining -= used;
        if (currentBlockSamples >= blockSamples) {
          currentBlockSamples = 0;
        }
      }
    },
  });

  const samples = new Float32Array(totalSamples);
  let cursor = 0;
  for (const part of collected) {
    samples.set(part, cursor);
    cursor += part.length;
  }
  return { samples, bounds, sampleRateHz, blockCount };
}

function normalizeWindow(
  { samples, bounds, sampleRateHz, blockCount }: Awaited<ReturnType<typeof decodePcm>>,
  threshold = SILENCE_RMS_THRESHOLD,
): ExtractedPcmWindow {
  const totalSamples = samples.length;
  if (totalSamples === 0) {
    throw new MediaError(
      'quiet_interval',
      'No decodable audio samples were present in the selected interval.',
      'Choose a louder portion of the recording.',
    );
  }

  let sum = 0;
  for (let i = 0; i < totalSamples; i++) sum += samples[i]!;

  const dcOffset = sum / totalSamples;
  let sqSum = 0;
  let peak = 0;
  for (let i = 0; i < totalSamples; i += 1) {
    const centered = (samples[i] ?? 0) - dcOffset;
    samples[i] = centered;
    sqSum += centered * centered;
    const abs = Math.abs(centered);
    if (abs > peak) peak = abs;
  }

  const rms = Math.sqrt(sqSum / totalSamples);
  if (rms < threshold) {
    throw new MediaError(
      'quiet_interval',
      'The selected interval is silent or nearly silent.',
      'Pick a louder interval with distinct shared sound.',
    );
  }

  const normScale = Math.max(peak, 1e-6);
  for (let i = 0; i < totalSamples; i += 1) {
    samples[i] = (samples[i] ?? 0) / normScale;
  }

  return {
    samples,
    sampleRateHz,
    startMs: bounds.startMs,
    endMs: bounds.endMs,
    blockCount,
    dcOffset,
    rms,
    peak,
  };
}
