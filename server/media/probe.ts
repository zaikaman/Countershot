import fs from 'node:fs';
import { DEFAULT_MEDIA_LIMITS, MediaError, type MediaLimits } from './limits.js';
import { runMediaCommand, validateLocalInputPath } from './process.js';

export interface MediaProbeInfo {
  /** Private hint for owner searches only. Never an upload or filesystem date. */
  captureMs?: number;
  filePath: string;
  byteSize: number;
  formatName: string;
  durationMs: number;
  hasVideo: boolean;
  hasAudio: boolean;
  videoCodec: string;
  audioCodec: string;
  width: number;
  height: number;
  displayWidth: number;
  displayHeight: number;
  rotationDeg: number;
  frameRate: number;
  videoStartMs: number;
  audioStartMs: number;
  audioSampleRateHz: number;
  audioChannels: number;
}

interface RawFfprobeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  start_time?: string;
  duration?: string;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  sample_rate?: string;
  channels?: number;
  tags?: { rotate?: string; creation_time?: string };
  side_data_list?: Array<{ side_data_type?: string; rotation?: number }>;
}

interface RawFfprobeOutput {
  format?: {
    tags?: { creation_time?: string };
    format_name?: string;
    duration?: string;
  };
  streams?: RawFfprobeStream[];
}

function parseRatio(raw: string | undefined): number {
  if (!raw || !raw.includes('/')) {
    return 0;
  }
  const [numStr, denStr] = raw.split('/');
  const num = Number(numStr);
  const den = Number(denStr);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) {
    return 0;
  }
  return num / den;
}

function parseRotationDeg(stream: RawFfprobeStream): number {
  if (Array.isArray(stream.side_data_list)) {
    for (const sd of stream.side_data_list) {
      if (typeof sd.rotation === 'number' && Number.isFinite(sd.rotation)) {
        const normalized = ((Math.round(sd.rotation) % 360) + 360) % 360;
        return normalized === 270 ? -90 : normalized;
      }
    }
  }
  if (stream.tags?.rotate) {
    const parsed = Number(stream.tags.rotate);
    if (Number.isFinite(parsed)) {
      const normalized = ((Math.round(parsed) % 360) + 360) % 360;
      return normalized === 270 ? -90 : normalized;
    }
  }
  return 0;
}

function hasMp4FtypBox(filePath: string): boolean {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, header, 0, 12, 0);
    if (bytesRead < 8) {
      return false;
    }
    return header.subarray(4, 8).toString('ascii') === 'ftyp';
  } finally {
    fs.closeSync(fd);
  }
}

function parseSecondsToMs(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.round(parsed * 1000);
}

export async function probeMediaFile(
  filePath: string,
  limits?: Partial<MediaLimits>,
  options?: { signal?: AbortSignal; workDir?: string; allowSilentLibraryVideo?: boolean },
): Promise<MediaProbeInfo> {
  const effective: MediaLimits = { ...DEFAULT_MEDIA_LIMITS, ...limits };
  const safePath = validateLocalInputPath(filePath);
  const stat = fs.statSync(safePath);

  if (stat.size >= effective.inputMaxBytes) {
    throw new MediaError(
      'oversized_media',
      `File is ${stat.size} bytes; recordings must be strictly below ${effective.inputMaxBytes} bytes (30 MiB).`,
      'Trim or re-export the recording under 30 MiB and try again.',
    );
  }
  if (stat.size < 16) {
    throw new MediaError(
      'unreadable_media',
      'File is empty or truncated.',
      'Re-export a complete MP4 recording and try again.',
    );
  }

  const probeRes = await runMediaCommand({
    binary: 'ffprobe',
    args: [
      '-v', 'error',
      '-protocol_whitelist', 'file',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      '--',
      safePath,
    ],
    inputPaths: [safePath],
    limits: effective,
    timeoutMs: effective.probeTimeoutMs,
    maxStdoutBytes: 2 * 1024 * 1024,
    signal: options?.signal,
    workDir: options?.workDir,
  });

  let parsed: RawFfprobeOutput;
  try {
    parsed = JSON.parse(probeRes.stdout.toString('utf8')) as RawFfprobeOutput;
  } catch {
    throw new MediaError(
      'unreadable_media',
      'FFprobe returned unreadable metadata.',
      'Re-export the file as a valid MP4 recording.',
    );
  }

  const formatName = parsed.format?.format_name ?? '';
  const formatTokens = formatName.split(',').map((t) => t.trim().toLowerCase());
  if (!formatTokens.includes('mp4') || !hasMp4FtypBox(safePath)) {
    throw new MediaError(
      'unsupported_media',
      'This file isn’t an MP4.',
      options?.allowSilentLibraryVideo
        ? 'Export an H.264 MP4 under 30 MiB. Use AAC if it has sound.'
        : 'Export an H.264 MP4 with AAC audio under 30 MiB.',
    );
  }

  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');

  if (!videoStream) {
    throw new MediaError(
      'missing_video',
      'Recording has no video track.',
      options?.allowSilentLibraryVideo
        ? 'Choose an MP4 with H.264 video.'
        : 'Choose a normal-speed MP4 recording with both H.264 video and AAC audio.',
    );
  }
  if (!audioStream && !options?.allowSilentLibraryVideo) {
    throw new MediaError(
      'missing_audio',
      'Recording has no audio track for sound matching.',
      'Choose a recording with original overlapping audio.',
    );
  }

  const videoCodec = (videoStream.codec_name ?? '').toLowerCase();
  const audioCodec = (audioStream?.codec_name ?? '').toLowerCase();
  if (videoCodec !== 'h264' || (audioStream && audioCodec !== 'aac')) {
    throw new MediaError(
      'unsupported_media',
      videoCodec === 'hevc'
        ? 'This video uses HEVC (H.265).'
        : videoCodec !== 'h264' ? 'This video format isn’t supported.' : 'This audio format isn’t supported.',
      audioStream
        ? 'Export a copy as an H.264 MP4 with AAC audio, then choose the copy.'
        : 'Export a copy as an H.264 MP4, then choose the copy.',
    );
  }

  const width = videoStream.width ?? 0;
  const height = videoStream.height ?? 0;
  if (width <= 0 || height <= 0) {
    throw new MediaError(
      'unreadable_media',
      'Video stream dimensions are missing or invalid.',
      'Re-export the recording as a valid MP4.',
    );
  }

  const frameRate = parseRatio(videoStream.avg_frame_rate) || parseRatio(videoStream.r_frame_rate);
  if (!Number.isFinite(frameRate) || frameRate < 1 || frameRate > 240) {
    throw new MediaError(
      'unsupported_media',
      'Unsupported or abnormal video frame rate.',
      'Use a normal-speed phone recording (typically 24–60 fps).',
    );
  }

  const durationMs = parseSecondsToMs(
    parsed.format?.duration ?? videoStream.duration ?? audioStream?.duration,
    0,
  );
  if (durationMs <= 0) {
    throw new MediaError(
      'unreadable_media',
      'Recording duration could not be determined.',
      'Re-export the recording as a complete MP4.',
    );
  }

  const rotationDeg = parseRotationDeg(videoStream);
  const swapped = Math.abs(rotationDeg) === 90;

  // Camera clocks can be wrong. Only use corroborated, zoned container
  // and track timestamps as hints. Ignore epoch defaults and future dates.
  const raw = parsed.format?.tags?.creation_time;
  const time = raw && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(raw) ? Date.parse(raw) : NaN;
  const dated = time >= Date.UTC(1990, 0) && time <= Date.now() &&
    time === Date.parse(videoStream.tags?.creation_time ?? '') &&
    (!audioStream?.tags?.creation_time || time === Date.parse(audioStream.tags.creation_time));
  return {
    ...(dated && options?.allowSilentLibraryVideo ? { captureMs: time } : {}),
    filePath: safePath,
    byteSize: stat.size,
    formatName,
    durationMs,
    hasVideo: true,
    hasAudio: !!audioStream,
    videoCodec,
    audioCodec,
    width,
    height,
    displayWidth: swapped ? height : width,
    displayHeight: swapped ? width : height,
    rotationDeg,
    frameRate,
    videoStartMs: parseSecondsToMs(videoStream.start_time, 0),
    audioStartMs: parseSecondsToMs(audioStream?.start_time, 0),
    audioSampleRateHz: Number(audioStream?.sample_rate ?? 0),
    audioChannels: audioStream?.channels ?? 0,
  };
}
