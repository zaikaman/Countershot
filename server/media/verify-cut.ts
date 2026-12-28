import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { RENDER_MAX_BYTES } from './limits.js';
import { mediaScope, runMediaCommand } from './process.js';

interface Frame {
  media_type: string;
  best_effort_timestamp_time: string;
  duration_time: string;
  nb_samples: number;
}
interface Stream {
  codec_name: string;
  start_time: string;
  duration: string;
  width: number;
  height: number;
  sample_rate: string;
  tags: Record<string, string>;
  side_data_list?: unknown[];
}

// Compare the two decoded endpoints with the approved input. Keep only tiny
// downscaled frames and short mono windows in memory, never a second media file.
async function endpoints(
  file: string,
  start: number,
  ms: number,
  signal: AbortSignal,
  video?: string,
  crop = '',
) {
  const from = start / 1000,
    to = (start + ms) / 1000;
  const input = ['-v', 'error', '-xerror', '-nostdin', '-protocol_whitelist', 'file', '-i', file];
  const picture = await runMediaCommand({
    binary: 'ffmpeg',
    signal,
    inputPaths: [file],
    maxStdoutBytes: 1536,
    args: [
      ...input,
      '-map',
      '0:v:0',
      '-vf',
      (video ?? `settb=AVTB,trim=start=${from}:end=${to},setpts=PTS-${from}/TB,fps=25:start_time=0`) +
        crop +
        `,select='eq(n,0)+eq(n,${ms / 40 - 1})',scale=16:16`,
      '-fps_mode',
      'passthrough',
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      'pipe:1',
    ],
  });
  const total = ms * 96,
    window = Math.min(ms * 48, 9600);
  const audio = Buffer.alloc(window * 2);
  let offset = 0;
  await runMediaCommand({
    binary: 'ffmpeg',
    signal,
    inputPaths: [file],
    maxStdoutBytes: total,
    args: [
      ...input,
      '-map',
      '0:a:0',
      '-af',
      `atrim=start=${from}:end=${to},asetpts=PTS-${from}/TB,aresample=48000:first_pts=0,atrim=end_sample=${ms * 48}`,
      '-ac',
      '1',
      '-f',
      's16le',
      'pipe:1',
    ],
    onStdoutChunk(chunk) {
      if (offset < window) chunk.copy(audio, offset, 0, window - offset);
      if (offset + chunk.length > total - window)
        chunk.copy(
          audio,
          window + Math.max(0, offset - (total - window)),
          Math.max(0, total - window - offset),
        );
      offset += chunk.length;
    },
  });
  if (picture.stdout.length !== (ms === 40 ? 768 : 1536) || offset !== total)
    throw Error('Incomplete decoded endpoints');
  return { picture: picture.stdout, audio };
}

function compareEndpoints(
  source: Awaited<ReturnType<typeof endpoints>>,
  cut: Awaited<ReturnType<typeof endpoints>>,
) {
  // Permit lossy codec noise, but reject an inconsistent picture or sound window.
  for (let offset = 0; offset < source.picture.length; offset += 768) {
    let error = 0;
    for (let i = offset; i < offset + 768; i++) error += Math.abs(source.picture[i]! - cut.picture[i]!);
    if (error / 768 > 12) throw Error('Unexpected boundary picture');
  }
  for (let offset = 0; offset < source.audio.length; offset += 960) {
    let error = 0,
      energy = 0;
    for (let i = offset; i < offset + 960; i += 2) {
      const a = source.audio.readInt16LE(i);
      energy += a * a;
      error += (a - cut.audio.readInt16LE(i)) ** 2;
    }
    if (error > 0.25 * energy + 480 * 400 ** 2) throw Error('Unexpected boundary sound');
  }
}

export async function verifyCut(
  file: string,
  ms: number,
  width: number,
  height: number,
  signal: AbortSignal,
  source?: string,
  startMs = 0,
  combined?: { left: string; right: string; excerpt: string },
) {
  const stat = await fs.promises.lstat(file);
  if (
    !stat.isFile() ||
    !stat.size ||
    stat.size >= (mediaScope.getStore()?.limits.renderMaxBytes ?? RENDER_MAX_BYTES)
  )
    throw Error('Invalid cut size');
  // -show_frames decodes both streams independently of the render. Verify every
  // presented timestamp and the decoded AAC tail, including the final padded packet.
  const { stdout, stderr } = await runMediaCommand({
    binary: 'ffprobe',
    signal,
    inputPaths: [file],
    args: [
      '-v',
      'error',
      '-protocol_whitelist',
      'file',
      '-show_streams',
      '-show_format',
      '-show_chapters',
      '-show_frames',
      '-show_entries',
      'frame=media_type,best_effort_timestamp_time,duration_time,nb_samples',
      '-of',
      'json',
      file,
    ],
  });
  const data = JSON.parse(stdout.toString()) as {
    frames: Frame[];
    streams: Stream[];
    format: { tags: Record<string, string> };
    chapters: unknown[];
  };
  const [v, a] = data.streams;
  if (
    stderr ||
    data.chapters.length ||
    data.streams.length !== 2 ||
    v?.codec_name !== 'h264' ||
    a?.codec_name !== 'aac' ||
    v.width !== width ||
    v.height !== height ||
    v.side_data_list?.length ||
    Number(a.sample_rate) !== 48000 ||
    data.streams.some(
      (s) =>
        Number(s.start_time) !== 0 ||
        Math.abs(Number(s.duration) * 1000 - ms) > 1 ||
        !Number.isFinite(Number(s.duration)),
    ) ||
    Object.keys(data.format.tags).some(
      (k) => !['major_brand', 'minor_version', 'compatible_brands', 'encoder'].includes(k),
    ) ||
    data.streams.some((s) =>
      Object.keys(s.tags ?? {}).some(
        (k) => !['language', 'handler_name', 'vendor_id', 'encoder'].includes(k),
      ),
    )
  )
    throw Error('Unexpected streams or metadata');
  let videoMs = 0,
    samples = 0;
  for (const f of data.frames) {
    const pts = Number(f.best_effort_timestamp_time) * 1000;
    if (!Number.isFinite(pts)) throw Error('Missing timestamp');
    if (f.media_type === 'video') {
      if (Math.abs(pts - videoMs) > 0.01 || Number(f.duration_time) !== 0.04) throw Error('Video drift');
      videoMs += 40;
    } else {
      if (Math.abs(pts - samples / 48) > 0.03 || !(f.nb_samples > 0 && f.nb_samples <= 1024))
        throw Error('Audio drift');
      samples += f.nb_samples;
    }
  }
  if (videoMs !== ms || samples < ms * 48 || samples >= ms * 48 + 1024)
    throw Error('Unverified media boundary');
  if (source) {
    const original = await endpoints(source, startMs, ms, signal, combined?.left);
    compareEndpoints(
      original,
      await endpoints(file, 0, ms, signal, undefined, combined ? ',crop=iw/2:ih:0:0' : ''),
    );
    if (combined) {
      const jo = await endpoints(combined.excerpt, 0, ms, signal, combined.right);
      compareEndpoints(
        { ...original, picture: jo.picture },
        await endpoints(file, 0, ms, signal, undefined, ',crop=iw/2:ih:iw/2:0'),
      );
    }
  }
  const digest = createHash('sha256')
    .update(await fs.promises.readFile(file))
    .digest('hex');
  return { digest, byteCount: stat.size };
}
