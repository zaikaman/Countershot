import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import ts from 'typescript';

const files = new Set();
// CI never receives the private prepared indexes or Linux model installation.
// Pin their reviewed hashes here and require the installed copy to match at cutover.
const update = process.argv.length === 3 && process.argv[2] === '--update';
if (!update && process.argv.length !== 2) throw Error('Expected no arguments or --update');
const retained = new Map();
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
if (update && digest(fs.readFileSync('package-lock.json', 'utf8').replaceAll('\r\n', '\n')) !==
    'dfa4266bdeef0bdd52b06815234e2c715e439a8caa0e89b6692af1224f8fcde3')
  throw Error('Rehearse the new runtime and review its dependency lock before automatic rollout');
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
const dir = 'fixtures/party/';
const manifest = fs.readFileSync(dir + 'manifest.json');
if (
  createHash('sha256').update(manifest).digest('hex') !==
  '43438996adf24fe6351cda9a0f684344edadf7edda698aca7e80c27ae82f10f7'
)
  throw Error('Clearance changed');
files.add(dir + 'manifest.json');
const visitorDir = 'fixtures/reveal/';
const visitor = fs.readFileSync(visitorDir + 'manifest.json');
if (
  createHash('sha256').update(visitor).digest('hex') !==
    'ea12db0a0e8e9db8308f730c6ae8799ef1e679dd51dee012663e22c07e77673b'
)
  throw Error('Visitor clearance changed');
files.add(visitorDir + 'manifest.json');
{
  // Bundle prepared features, never evaluation cases or expected answers.
  const { memoryFormat } = await import('../dist/server/memory.js');
  const evidence = {
    'room-01': 'e3f445a67746c642b3a00c36c743c223861df1cb735dcb5a28b81d58b0dba4fb',
    'room-02': 'b48def7b7c1d50991b513a52cc24c7822de2addad128fcba20dd0811e9204905',
    'room-03': '5696ba10f9ffb51ff4eb8a833cd5e96e35da584f25ebcc2cca7a35e19aeb8361',
    'seat-02': '8c80671dfd2cf1ff0dd270cc118c9b87b62807ab807ef9b7fd9a79ac4b174758',
  };
  const games = {
    clue: '67f01cb852c94ca68e79e05d9f7bd6f720d243e1dfefde951a90eb8769089596',
    guess: '21dc3bf18c4a59677ef63b0ac92f93a490e1db5c3dd3497c4ff473edda92b463',
    balloon: '88dbdd5e4b49feee91f2861cf8ad7ca1442a91f40a6ef99cfba3e955e11cac08',
  };
  for (const [alias, expected] of Object.entries({ ...evidence, ...games })) {
    const game = Object.hasOwn(games, alias);
    const item = JSON.parse(game ? visitor : manifest).items.find(i => i.alias === alias);
    const file = 'dist/prepared-memory/' + item.sha256 + '.json';
    if (update) {
      retained.set(file, expected);
      continue;
    }
    const bytes = fs.readFileSync(file);
    const prepared = JSON.parse(bytes);
    if (createHash('sha256').update(bytes).digest('hex') !== expected ||
        prepared.sha256 !== item.sha256 ||
        prepared.format !== memoryFormat ||
        JSON.stringify(prepared.captions) !== JSON.stringify(JSON.parse(fs.readFileSync((game ? visitorDir : dir) + item.captionFile))))
      throw Error('Recheck the private search evidence for ' + alias);
    files.add(file);
  }
  if (update) retained.set('dist/linux/query-files.json', '84c10283a0f0cc53572f8a77e40caf0047bc84aba6594c2723eacdd644339234');
  else files.add('dist/linux/query-files.json');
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
    // Verify the two account-only meeting angles and keep them out of the visitor archive.
    const example = /^dist\/web\/assets\/((?:room|seat)-01)-[\w-]+\.mp4$/.exec(file);
    if (example) {
      const expected = example[1] === 'room-01'
        ? '7b3cd580bf7e46d65d51f4a2462e40f92a779678f95f446caee1cddfd6d133e0'
        : '21813e68a0b80af7098013abe90b1f97775e9ba576a127d812cc2d3562d1afd8';
      if (!entry.isFile() || digest(fs.readFileSync(file)) !== expected) throw Error('Invalid account example');
      continue;
    }
    const jpg = /^dist\/web\/assets\/(\d+-[0-9a-f]+)-[\w-]+\.jpg$/.exec(file);
    const clip = /^dist\/web\/assets\/((?:room|seat)-02)-[\w-]+\.mp4$/.exec(file);
    const photo = /^dist\/web\/assets\/(family|parents|jump|reaction|splash)-[\w-]+\.webp$/.exec(file);
    const source = photo ? 'web/src/photos/' + photo[1] + '.webp' :
      jpg ? 'web/src/photos/' + jpg[1] + '.jpg' : clip ? dir + clip[1] + '.mp4' : null;
    if (!source || !fs.readFileSync(file).equals(fs.readFileSync(source)))
      throw Error('Unexpected account asset');
  }
  files.add(file);
}
for (const file of files) if (!fs.lstatSync(file).isFile()) throw Error('Unexpected link');
const receipt = JSON.stringify(Object.fromEntries(
  [...files, ...retained.keys()].sort().map(file => [file, retained.get(file) ?? digest(fs.readFileSync(file))]),
));
const output = update ? 'dist/visitor-update' : '.';
fs.mkdirSync(output, { recursive: true });
const receiptPath = 'dist/demo-manifest.json';
fs.mkdirSync(path.join(output, 'dist'), { recursive: true });
fs.writeFileSync(path.join(output, receiptPath), receipt);
const archive = update ? 'dist/visitor-update.tgz' : 'dist/demo-trial.tar.gz';
execFileSync('tar', ['-czf', archive, ...files, '-C', output, receiptPath]);
console.log('Demo package SHA256', digest(receipt));
console.log('Packaged', files.size + 1, 'files, retained', retained.size);
