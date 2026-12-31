import fs from 'node:fs';
import { pictureBounds } from './cut.js';
import { verifyCut } from './verify-cut.js';
import { RENDER_MAX_BYTES } from './limits.js';
import { runMediaCommand } from './process.js';
import { hash } from '../store/saves.js';

export function requireDuration(ms: number) {
  if (!Number.isSafeInteger(ms) || ms < 40 || ms > 30000 || ms % 40) throw Error('Unavailable film duration');
}
export function inspectFilm(file: string, ms: number, signal: AbortSignal) {
  requireDuration(ms);
  return verifyCut(file, ms, 960, 480, signal);
}
export function exactBytes(bytes: Buffer, digest: string | null, count: number | null) {
  if (!bytes.length || bytes.length >= RENDER_MAX_BYTES || bytes.length !== count || hash(bytes) !== digest)
    throw Error('Changed film');
  return bytes;
}
export async function filmBytes(file: string, digest: string | null, count: number | null) {
  const info = await fs.promises.lstat(file);
  if (!info.isFile() || info.size !== count || info.size >= RENDER_MAX_BYTES) throw Error('Unavailable film');
  return exactBytes(await fs.promises.readFile(file), digest, count);
}
export async function renderFilm(
  file: string,
  excerpt: string,
  out: string,
  start: number,
  ms: number,
  signal: AbortSignal,
  rightStart = 0,
) {
  requireDuration(ms);
  if (!Number.isSafeInteger(rightStart) || rightStart < 0 || rightStart % 40) throw Error('Invalid right clip');
  const disk = fs.statfsSync(file);
  if (disk.bavail * disk.bsize < RENDER_MAX_BYTES) throw Error('No space for a film');
  const { completeEndUs } = await pictureBounds(file, start, start + ms, signal);
  // Hold the last complete picture only within the approved interval.
  const frame =
    'scale=480:480:force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1,pad=480:480:(ow-iw)/2:(oh-ih)/2,format=yuv420p';
  const span = ms / 1000,
    u = start / 1000;
  const left = `settb=AVTB,trim=start=${u}:end=${completeEndUs / 1e6},setpts=PTS-${u}/TB,fps=25:start_time=0,tpad=stop_mode=clone:stop_duration=${span},trim=end_frame=${ms / 40},${frame}`;
  const right = `trim=start_frame=${rightStart / 40}:end_frame=${(rightStart + ms) / 40},setpts=PTS-STARTPTS,${frame}`;
  const audio = `atrim=start=${u}:end=${(start + ms) / 1000},asetpts=PTS-${u}/TB,aresample=48000:first_pts=0,atrim=end_sample=${ms * 48}`;
  await runMediaCommand({
    binary: 'ffmpeg',
    signal,
    inputPaths: [file, excerpt],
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
      '-protocol_whitelist',
      'file',
      '-i',
      excerpt,
      '-filter_complex',
      `[0:v:0]${left}[a];[1:v:0]${right}[b];[a][b]hstack=inputs=2:shortest=1[v];[0:a:0]${audio}[sound]`,
      '-map',
      '[v]',
      '-map',
      '[sound]',
      '-map_metadata',
      '-1',
      '-map_metadata:s',
      '-1',
      '-map_chapters',
      '-1',
      '-sn',
      '-dn',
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
      String(RENDER_MAX_BYTES),
      '-movflags',
      '+faststart',
      '-f',
      'mp4',
      out,
    ],
  });
  return verifyCut(out, ms, 960, 480, signal, file, start, { left, right, excerpt });
}
