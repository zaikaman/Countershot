import path from 'node:path';
import fs from 'node:fs';
import { intersectApprovedOnB } from '../../shared/timing.js';
import type { RecordingVersionRecord } from '../store/pairs.js';
import type { ReviewRecord, WishInstructionRecord } from '../store/wishes.js';
import { ApiError } from '../http/errors.js';
import { RENDER_MAX_BYTES } from './limits.js';
import { mediaScope, runMediaCommand } from './process.js';

export function bounds(
  r: ReviewRecord,
  w: WishInstructionRecord,
  source: RecordingVersionRecord,
  start: number,
  end: number,
) {
  try {
    if (
      start < r.proposedStartMs ||
      end > r.proposedEndMs ||
      end > source.durationMs ||
      end - start < 40 ||
      r.instantOnBMs !== r.shiftMs + w.instantRelMs
    )
      throw new RangeError();
    const p = intersectApprovedOnB({
      shiftMs: r.shiftMs,
      lengthMs: w.lengthMs,
      instantRelMs: w.instantRelMs,
      durationB: source.durationMs,
      trimStartB: start,
      trimEndB: end,
    });
    if (p.startB !== start || p.endB !== end) throw new RangeError();
    return p;
  } catch {
    throw new ApiError(
      'unprocessable_entity',
      'Keep the chosen moment inside the proposed interval.',
      'Adjust the start or end.',
    );
  }
}

// Inspect decoded timestamps, including the next frame for variable-rate spans.
// Only complete pictures are admitted to the frame-rate converter.
export async function pictureBounds(file: string, start: number, end: number, signal: AbortSignal) {
  const { stdout, stderr } = await runMediaCommand({
    binary: 'ffprobe',
    inputPaths: [file],
    signal,
    args: [
      '-v',
      'error',
      '-protocol_whitelist',
      'file',
      '-select_streams',
      'v:0',
      '-show_frames',
      '-show_entries',
      'format=start_time:frame=best_effort_timestamp_time,duration_time',
      '-of',
      'json',
      file,
    ],
  });
  const data = JSON.parse(stdout.toString()) as {
    format: { start_time: string };
    frames: { best_effort_timestamp_time: string; duration_time: string }[];
  };
  const times = data.frames.map((f) =>
    Math.round((Number(f.best_effort_timestamp_time) - Number(data.format.start_time)) * 1e6),
  );
  if (stderr || times.some((t, i) => !Number.isSafeInteger(t) || (i > 0 && times[i - 1]! >= t)))
    throw Error('Invalid media clock');
  const first = times.findIndex((t) => t >= start * 1000);
  let limit = 0;
  if (first >= 0)
    for (let i = first; i < times.length; i++) {
      const pts = times[i]!;
      const next = times[i + 1] ?? pts + Math.round(Number(data.frames[i]!.duration_time) * 1e6);
      if (!Number.isSafeInteger(next) || next <= pts) throw Error('Uncertain frame timestamps');
      if (next > end * 1000) break;
      limit = next;
    }
  if (!limit || first < 0) throw Error('No complete pictures');
  const startMs = Math.floor(times[first]! / 1000);
  const endMs = startMs + 40 * Math.floor((limit - startMs * 1000) / 40000);
  if (endMs <= startMs) throw Error('No verified interval');
  return { startMs, endMs, completeEndUs: limit };
}

export async function renderCut(file: string, out: string, start: number, end: number, signal: AbortSignal) {
  const u = start / 1000,
    v = end / 1000,
    span = (end - start) / 1000;
  const limit = mediaScope.getStore()?.limits.renderMaxBytes ?? RENDER_MAX_BYTES;
  const disk = fs.statfsSync(path.dirname(out));
  if (disk.bavail * disk.bsize < limit) throw Error('Storage unavailable');
  // Trim before resampling. Both tracks use the same elapsed origin, including a delayed audio start.
  await runMediaCommand({
    binary: 'ffmpeg',
    inputPaths: [file],
    signal,
    args: [
      '-v',
      'error',
      '-xerror',
      '-nostdin',
      '-n',
      '-protocol_whitelist',
      'file',
      '-i',
      file,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0',
      '-map_metadata',
      '-1',
      '-map_metadata:s',
      '-1',
      '-map_chapters',
      '-1',
      '-sn',
      '-dn',
      '-vf',
      `settb=AVTB,trim=start=${u}:end=${v},setpts=PTS-${u}/TB,fps=25:start_time=0,format=yuv420p`,
      '-af',
      `atrim=start=${u}:end=${v},asetpts=PTS-${u}/TB,aresample=48000:first_pts=0,atrim=end=${span}`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-threads',
      '2',
      '-bsf:v',
      'filter_units=remove_types=6',
      '-c:a',
      'aac',
      '-ac',
      '1',
      '-b:a',
      '128k',
      '-t',
      String(span),
      '-fs',
      String(limit),
      '-movflags',
      '+faststart',
      '-f',
      'mp4',
      out,
    ],
  });
}
