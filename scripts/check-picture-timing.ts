/** Local development cross-check only. No sound, matcher input, predicted offset or score labels. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fps = 25;
const frames = 500;
function crop(name: string, hash: string, x: number, y: number, width: number, height: number) {
  const file = path.resolve('fixtures/cleared', name + '.mp4');
  if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== hash)
    throw Error('Use only the verified development excerpts.');
  const timestamps = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'frame=best_effort_timestamp_time',
      '-of',
      'json',
      file,
    ],
    { encoding: 'utf8' },
  );
  const pts = (JSON.parse(timestamps) as { frames: { best_effort_timestamp_time: string }[] }).frames;
  if (pts.length !== frames || pts.some((p, i) => Number(p.best_effort_timestamp_time) !== i / fps))
    throw Error('Expected a complete 25 fps timebase starting at zero.');
  const size = width * height;
  const samples = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      '-i',
      file,
      '-map',
      '0:v:0',
      '-an',
      '-sn',
      '-dn',
      '-vf',
      'crop=' + [width, height, x, y].join(':') + ',format=gray',
      '-fps_mode',
      'passthrough',
      '-f',
      'rawvideo',
      'pipe:1',
    ],
    { maxBuffer: size * (frames + 1) },
  );
  if (samples.length !== frames * size) throw Error('Unexpected visual sample length.');
  return (distance: number) =>
    Array.from({ length: frames }, (_, i) => {
      if (i < distance) return NaN;
      let sum = 0;
      for (let j = i * size; j < (i + 1) * size; j++)
        sum += Math.abs(samples[j]! - samples[j - distance * size]!);
      return sum / size;
    });
}

// Every lag must compare exactly the same number of frames. Short overlaps can spuriously win.
export function rankMotion(a: number[], b: number[], start: number, end: number, radius: number) {
  if (
    ![start, end, radius].every(Number.isSafeInteger) ||
    radius < 1 ||
    start < radius ||
    end - start < 3 ||
    end > a.length ||
    end + radius > b.length
  )
    throw Error('Incomplete motion window.');
  const scores: { lag: number; correlation: number }[] = [];
  for (let lag = -radius; lag <= radius; lag++) {
    let x = 0,
      y = 0,
      xx = 0,
      xy = 0,
      yy = 0;
    const n = end - start;
    for (let i = start; i < end; i++) {
      const l = a[i]!,
        r = b[i + lag]!;
      if (!Number.isFinite(l) || !Number.isFinite(r)) throw Error('Missing frame.');
      x += l;
      y += r;
      xx += l * l;
      xy += l * r;
      yy += r * r;
    }
    const varianceA = n * xx - x * x,
      varianceB = n * yy - y * y;
    if (varianceA <= 0 || varianceB <= 0) continue;
    const correlation = (n * xy - x * y) / Math.sqrt(varianceA * varianceB);
    scores.push({ lag, correlation });
  }
  scores.sort((l, r) => r.correlation - l.correlation);
  const [first, second] = scores;
  if (!first || !second || first.correlation <= 0 || first.correlation - second.correlation < 1e-9)
    throw Error('No unique positive motion peak.');
  return { lagFrames: first.lag, peak: first.correlation, runner: second.correlation };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const room = crop(
    'room-01',
    '7b3cd580bf7e46d65d51f4a2462e40f92a779678f95f446caee1cddfd6d133e0',
    126,
    78,
    30,
    32,
  );
  const seat = crop(
    'seat-01',
    '21813e68a0b80af7098013abe90b1f97775e9ba576a127d812cc2d3562d1afd8',
    30,
    100,
    230,
    186,
  );
  for (const distance of [1, 2, 3, 4]) {
    const a = room(distance),
      b = seat(distance);
    for (const [start, end] of [
      [5, 15],
      [7, 15],
      [8, 14],
    ] as const) {
      const result = rankMotion(a, b, start * fps, end * fps, 5 * fps - 4);
      console.log(
        JSON.stringify({ start, end, distance, ...result, offsetMs: (result.lagFrames * 1000) / fps }),
      );
    }
  }
}
