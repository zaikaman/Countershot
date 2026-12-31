import { performance } from 'node:perf_hooks';
import fs from 'node:fs';
import path from 'node:path';
import { readFixtures } from '../server/store/fixtures.js';
import { DEFAULT_MEDIA_LIMITS } from '../server/media/limits.js';
import { clearedMedia } from '../server/demo/inputs.js';
import { localModels, memoryFormat } from '../server/memory.js';
import { rankMemories, type Query, type Evidence } from '../server/memory-rank.js';

// Open development cases. Keep blind evidence and prompts separate from this harness.
const questions: [string, string, number, number][] = [
  ['Who mentioned a dolphin?', 'room-01', 7000, 8800],
  ['a remark about binocular eyesight', 'room-02', 6500, 9000],
  ['which part has the fin', 'room-01', 12800, 14800],
  ['people giggling after the animal guess', 'seat-01', 10800, 13000],
  ['the sound of a marker on a board', 'room-01', 0, 3500],
  ['a burst of laughter', 'seat-02', 13400, 16300],
  ['the people at the conference table', 'room-02', 0, 20000],
  ['a woman smiling by the board', 'seat-01', 10700, 16300],
  ['writing on the white board', 'room-01', 0, 3500],
  ['dogs barking outdoors', '', 0, 0],
  ['a round of applause', '', 0, 0],
  ['a birthday cake with candles', '', 0, 0],
];
const run = localModels();
if (!run) throw Error('Configure local models first.');
const signal = new AbortController().signal;
// Keep the AMI benchmark independent of the current visitor recordings.
const prepare = process.argv.includes('--prepare');
const media = prepare || process.argv.includes('--visitor-only')
  ? await clearedMedia()
  : { ...await readFixtures('fixtures/cleared', DEFAULT_MEDIA_LIMITS), visitor: { files: [] } };
const items: { versionId: string; rows: Evidence[] }[] = [];
let duration = 0;
const start = performance.now();
const gamesOnly = process.argv.includes('--visitor-only');
const inputs = gamesOnly ? media.visitor.files : process.argv.includes('--prepare')
  ? [...media.files, ...media.visitor.files] : media.files;
for (const f of inputs) {
  const ms = performance.now();
  const rows = (await run(
    { modes: ['captions', 'sound', 'visual'], captions: f.cues, file: f.privatePath, duration: f.durationMs },
    signal,
  )) as Evidence[];
  const versionId = path.basename(f.privatePath, '.mp4');
  duration += f.durationMs;
  if (media.files.includes(f)) items.push({ versionId, rows });
  console.log(versionId, rows.length, 'rows', Math.round(performance.now() - ms), 'ms');
  if (process.argv.includes('--prepare')) {
    const dir = path.resolve('dist', 'prepared-memory');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(
      path.join(dir, f.sha256 + '.json'),
      JSON.stringify({ format: memoryFormat, sha256: f.sha256, captions: f.cues, rows }),
      { mode: 0o600 },
    );
  }
}
if (gamesOnly || prepare) process.exit(0);
console.log(
  Math.round((((performance.now() - start) * 60) / duration) * 100) / 100,
  'seconds per source minute',
);
const captions = items.map((item) => ({ ...item, rows: item.rows.filter((r) => r.kind === 'caption') }));
const counts = [
  { found: 0, absent: 0 },
  { found: 0, absent: 0 },
];
const times: number[] = [];
for (const [question, expected, lo, hi] of questions) {
  const ms = performance.now();
  const query = (await run({ question, visual: true }, signal)) as Query;
  const scores = [captions, items].map((set, i) => {
    const hits = rankMemories(question, query, set);
    const ok = expected
      ? hits.some((h) => h.versionId === expected && h.at >= lo && h.at < hi)
      : hits.length === 0;
    if (ok) counts[i]![expected ? 'found' : 'absent']++;
    return ok ? 'pass' : 'miss';
  });
  times.push(Math.round(performance.now() - ms));
  console.log(question, ...scores);
}
console.log(JSON.stringify({ captions: counts[0], combined: counts[1], queryMs: times }));
