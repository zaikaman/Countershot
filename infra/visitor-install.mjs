import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

// Executed on the visitor Sprite by the production job. No provider credentials,
// changes to service exposure or writes to the visitor and spending databases.
const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

export function requireIdle(root, stopped, allowActiveVisitors = false) {
  const entries = fs.readdirSync(path.join(root, 'visitors'));
  assert(!entries.includes('STOP'), 'Visitor shutdown is in effect');
  if (!allowActiveVisitors) {
    assert(!entries.some(name => name.startsWith('visit-')), 'Visitor directories remain');
  }
  if (stopped) assert(!entries.includes('worker.sock'), 'Worker is still running');
  const checks = allowActiveVisitors
    ? [['ai-trial', 'SELECT COUNT(*) n FROM inference WHERE input IS NULL OR output IS NULL']]
    : [
        ['visitors/sessions', 'SELECT COUNT(*) n FROM slots'],
        ['ai-trial', 'SELECT (SELECT COUNT(*) FROM visit_holds) + (SELECT COUNT(*) FROM inference WHERE input IS NULL OR output IS NULL) n'],
      ];
  for (const [database, query] of checks) {
    const db = new DatabaseSync(path.join(root, database + '.sqlite'), { readOnly: true });
    try {
      assert.equal(db.prepare(query).get().n, 0, 'Unsettled visits or planner receipts');
    } finally {
      db.close();
    }
  }
}

export function restoreIndexes(current, stage, expected) {
  const manifest = 'dist/demo-manifest.json';
  assert.equal(digest(path.join(stage, manifest)), expected);
  const files = JSON.parse(fs.readFileSync(path.join(stage, manifest)));
  const names = Object.keys(files).filter(name => /^dist\/prepared-memory\/[a-f0-9]{64}\.json$/.test(name));
  assert.equal(names.length, 7);
  for (const name of [...names, 'dist/linux/query-files.json']) {
    const source = path.join(current, name);
    const dest = path.join(stage, name);
    assert(fs.lstatSync(source).isFile() && digest(source) === files[name], 'Private search inputs changed');
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(source, dest, fs.constants.COPYFILE_EXCL);
  }
}

export function swap(current, candidate, backup) {
  assert(!fs.existsSync(backup));
  fs.renameSync(current, backup);
  try {
    fs.renameSync(candidate, current);
  } catch (error) {
    fs.renameSync(backup, current);
    throw error;
  }
}

export async function install(action, previous, next, archiveHash, id, allowActiveVisitors = false) {
  for (const hash of [previous, next, archiveHash]) assert.match(hash, /^[a-f0-9]{64}$/);
  assert.match(id, /^[0-9a-f-]{36}$/);
  const current = '/home/sprite/visitor-access';
  const stage = '/home/sprite/visitor-stage-' + id;
  const backup = '/home/sprite/visitor-rollback-' + id;
  const archive = stage + '.tgz';
  assert.equal(process.cwd(), current);
  const { verifyDemoPackage } = await import('./dist/server/demo/watchdog.js');
  const root = '/home/sprite/.countershot-demo';
  if (action === 'rollback') {
    verifyDemoPackage(backup, previous);
    requireIdle(root, true, allowActiveVisitors);
    swap(current, backup, stage);
    return;
  }
  verifyDemoPackage(current, previous);
  requireIdle(root, action === 'activate', allowActiveVisitors);
  if (action === 'check') return;
  if (action === 'stage') {
    assert.equal(digest('runtime.sha256'), '8a7b998728018940544c1a1e7094a1bbc1e207a507bc8ac8728ae7135efce08f');
    execFileSync('sha256sum', ['-c', '--quiet', 'runtime.sha256']);
    assert(fs.lstatSync(archive).isFile() && digest(archive) === archiveHash);
    fs.mkdirSync(stage, { mode: 0o700 });
    execFileSync('tar', ['-xzf', archive, '-C', stage]);
    fs.unlinkSync(archive);
    restoreIndexes(current, stage, next);
    for (const name of ['bin', 'lib', 'node_modules']) {
      const target = '/home/sprite/countershot/' + name;
      assert.equal(fs.readlinkSync(name), target);
      fs.symlinkSync(target, path.join(stage, name));
    }
    fs.copyFileSync('runtime.sha256', path.join(stage, 'runtime.sha256'), fs.constants.COPYFILE_EXCL);
    // Share the read-only, independently verified model files across releases.
    execFileSync('cp', ['-al', 'query', path.join(stage, 'query')]);
    verifyDemoPackage(stage, next);
    const { verifyQueryFiles } = await import('./dist/server/demo/query.js');
    verifyQueryFiles(path.join(stage, 'query'), JSON.parse(fs.readFileSync('dist/linux/query-files.json')));
    requireIdle(root, false, allowActiveVisitors);
    return;
  }
  assert.equal(action, 'activate');
  verifyDemoPackage(stage, next);
  swap(current, stage, backup);
}
