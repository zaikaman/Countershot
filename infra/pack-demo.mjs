import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import ts from 'typescript';

const files = new Set();
if (process.argv.length !== 2) throw Error('The demo packer takes no arguments');
function include(file) {
  if (files.has(file)) return;
  if (
    !/^(dist\/(server|shared|scripts)\/[\w/-]+\.js|infra\/demo-(loopback|schedule|cleaner|agent|agent-ui)\.mjs)$/.test(
      file,
    )
  )
    throw Error('Unexpected import');
  files.add(file);
  const js = fs.readFileSync(file, 'utf8');
  for (const { fileName: dep } of ts.preProcessFile(js, true, true).importedFiles) {
    if (dep.startsWith('.')) include(path.posix.join(path.posix.dirname(file), dep));
    else if (!dep.startsWith('node:') && !['express', 'fft.js'].includes(dep))
      throw Error('Unexpected dependency ' + dep);
  }
}
include('infra/demo-agent-ui.mjs');
include('infra/demo-loopback.mjs');
include('infra/demo-schedule.mjs');
include('infra/demo-agent.mjs');
for (const file of ['dist/server/store/schema.sql', 'dist/server/media/thresholds.json', 'package.json'])
  files.add(file);
for (const entry of fs.readdirSync('dist/web-demo', { recursive: true, withFileTypes: true })) {
  if (entry.isDirectory()) continue;
  const file = path.relative('.', path.join(entry.parentPath, entry.name)).replaceAll('\\', '/');
  if (
    !/^dist\/web-demo\/(?:index\.html|version\.json|[a-zA-Z]+-OFL\.txt|assets\/[\w-]+\.(?:woff2|js|css|svg))$/.test(
      file,
    )
  )
    throw Error('Unexpected web asset');
  files.add(file);
}
const dir = 'fixtures/cleared/';
const manifest = fs.readFileSync(dir + 'manifest.json');
if (
  createHash('sha256').update(manifest).digest('hex') !==
  'ebc1bbc091329495cc60b302d48a5a25bafbf208a46550bbab01a41185b5ba94'
)
  throw Error('Clearance changed');
files.add(dir + 'manifest.json');
const visitorDir = 'fixtures/visitor/';
const visitor = fs.readFileSync(visitorDir + 'manifest.json');
if (
  createHash('sha256').update(visitor).digest('hex') !==
    '58ce9e559d30a3169bbf89fb697ef9e1ba338eba7d3cafcccd864a0eeca9732e'
)
  throw Error('Visitor clearance changed');
files.add(visitorDir + 'manifest.json');
{
  // Bundle prepared features, never evaluation cases or expected answers.
  const { memoryFormat } = await import('../dist/server/memory.js');
  const evidence = {
    'room-01': 'cc5b00a1345a30dc1908625d9f0d14068d616af3b9df3d1624f08ecf4d552df0',
    'room-02': 'd5a32daeaede2df017bbc369d51ce41da7322b4fcb04fa2fbe64afcd6539a3c8',
    'room-03': '112279117854632da19f0154f04bd4c59636c97dce2c7728efe73437938fa5b3',
    'seat-02': 'f3c6c2918c8eea8f8619523eccc2e97a159c9885db385f79d8755ab7f9dbc4a8',
  };
  const games = {
    clue: 'dd3d16c5afc2ab0547a314ab7be9fabf04426c0d5ada88d3efa369506ccb79c1',
    guess: 'f2d1f93e8e1af5f87413285921cebac02e8bee6c437ae0f0d8dba4a0e4ad04a8',
    balloon: '0cd949875b014945508a1fead5c6d254927b6494c7fc2eb901013d260bb88927',
  };
  for (const [alias, expected] of Object.entries({ ...evidence, ...games })) {
    const game = Object.hasOwn(games, alias);
    const item = JSON.parse(game ? visitor : manifest).items.find(i => i.alias === alias);
    const file = 'dist/prepared-memory/' + item.sha256 + '.json';
    const bytes = fs.readFileSync(file);
    const prepared = JSON.parse(bytes);
    if (createHash('sha256').update(bytes).digest('hex') !== expected ||
        prepared.sha256 !== item.sha256 ||
        prepared.format !== memoryFormat ||
        JSON.stringify(prepared.captions) !== JSON.stringify(JSON.parse(fs.readFileSync((game ? visitorDir : dir) + item.captionFile))))
      throw Error('Recheck the private search evidence for ' + alias);
    files.add(file);
  }
  files.add('dist/linux/query-files.json');
  files.add('scripts/memory-models.py');
}
for (const [folder, receipt] of [[dir, manifest], [visitorDir, visitor]]) {
  for (const item of JSON.parse(receipt).items) {
    for (const [file, hash] of [
      [item.alias + '.mp4', item.sha256],
      [item.captionFile, item.captionSha256],
    ]) {
      if (
        createHash('sha256')
          .update(fs.readFileSync(folder + file))
          .digest('hex') !== hash
      )
        throw Error('Clearance mismatch');
      files.add(folder + file);
    }
  }
}
for (const entry of fs.readdirSync('dist/web', { recursive: true, withFileTypes: true })) {
  if (entry.isDirectory()) continue;
  const file = path.relative('.', path.join(entry.parentPath, entry.name)).replaceAll('\\', '/');
  if (!/^dist\/web\/(?:index\.html|[a-zA-Z]+-OFL\.txt|assets\/[\w-]+\.(?:woff2|js|css|svg))$/.test(file)) {
    const jpg = /^dist\/web\/assets\/(\d+-[0-9a-f]+)-[\w-]+\.jpg$/.exec(file);
    const clip = /^dist\/web\/assets\/((?:room|seat)-01)-[\w-]+\.mp4$/.exec(file);
    const source = jpg ? 'web/src/photos/' + jpg[1] + '.jpg' : clip ? dir + clip[1] + '.mp4' : null;
    if (!source || !fs.readFileSync(file).equals(fs.readFileSync(source)))
      throw Error('Unexpected account asset');
  }
  files.add(file);
}
for (const file of files) if (!fs.lstatSync(file).isFile()) throw Error('Unexpected link');
const receipt = JSON.stringify(
  Object.fromEntries(
    [...files].sort().map((file) => [file, createHash('sha256').update(fs.readFileSync(file)).digest('hex')]),
  ),
);
fs.writeFileSync('dist/demo-manifest.json', receipt);
files.add('dist/demo-manifest.json');
execFileSync('tar', ['-czf', 'dist/demo-trial.tar.gz', ...files]);
console.log('Demo package SHA256', createHash('sha256').update(receipt).digest('hex'));
console.log('Packaged private trial', files.size, 'files');
