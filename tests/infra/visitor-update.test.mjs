import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { URL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { requireIdle, restoreIndexes, swap } from '../../infra/visitor-install.mjs';
import { synchronize, verifyVisitor } from '../../infra/sync-visitor.mjs';
import { verifyDemoPackage } from '../../dist/server/demo/watchdog.js';

const old = 'a'.repeat(64);
const next = 'b'.repeat(64);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function temporary(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cs-visitor-release-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('update pins both current web bundles and the shared server without uploading private indexes', t => {
  const stage = temporary(t);
  execFileSync('tar', ['-xzf', 'dist/visitor-update.tgz', '-C', stage]);
  const receipt = fs.readFileSync('dist/visitor-update/dist/demo-manifest.json');
  assert.deepEqual(fs.readFileSync(path.join(stage, 'dist/demo-manifest.json')), receipt);
  const files = JSON.parse(receipt);
  for (const file of ['dist/web/index.html', 'dist/web-demo/index.html', 'dist/server/demo/service.js',
    'dist/server/solo.js', 'dist/server/events.js', 'dist/server/store/schema.sql']) {
    assert.equal(files[file], hash(fs.readFileSync(file)));
  }
  for (const photo of ['jump', 'reaction', 'parents', 'family', 'splash']) {
    const match = Object.keys(files).filter(name =>
      new RegExp('^dist/web/assets/' + photo + '-[\\w-]+\\.webp$').test(name),
    );
    assert.equal(match.length, 1, 'Expected packaged landing photo ' + photo);
    assert.equal(files[match[0]], hash(fs.readFileSync(match[0])), match[0]);
  }
  for (const [file, expected] of Object.entries(files)) {
    const target = path.join(stage, file);
    if (/^dist\/(prepared-memory|linux)\//.test(file)) assert(!fs.existsSync(target));
    else assert.equal(hash(fs.readFileSync(target)), expected, file);
  }
  assert.throws(() => verifyDemoPackage(stage, hash(receipt)));
  assert.throws(() => restoreIndexes(stage, stage, old));
  // On a private packaging host also exercise the real retained data.
  if (fs.existsSync('dist/linux/query-files.json') && fs.existsSync('dist/prepared-memory')) {
    restoreIndexes('.', stage, hash(receipt));
    assert.equal(verifyDemoPackage(stage, hash(receipt)), hash(receipt));
  }
});

test('a missing or modified retained file cannot be used for a new installation', t => {
  const current = temporary(t), stage = temporary(t);
  const files = {};
  for (const name of ['dist/linux/query-files.json', ...Array.from({ length: 7 }, (_, i) =>
    'dist/prepared-memory/' + String(i).repeat(64) + '.json')]) {
    fs.mkdirSync(path.dirname(path.join(current, name)), { recursive: true });
    fs.writeFileSync(path.join(current, name), name);
    files[name] = hash(name);
  }
  const receipt = JSON.stringify(files);
  fs.mkdirSync(path.join(stage, 'dist'));
  fs.writeFileSync(path.join(stage, 'dist/demo-manifest.json'), receipt);
  restoreIndexes(current, stage, hash(receipt));
  for (const name of Object.keys(files)) assert.equal(fs.readFileSync(path.join(stage, name), 'utf8'), name);
  const bad = temporary(t);
  fs.mkdirSync(path.join(bad, 'dist'));
  fs.writeFileSync(path.join(bad, 'dist/demo-manifest.json'), receipt);
  fs.writeFileSync(path.join(current, 'dist/linux/query-files.json'), 'changed');
  assert.throws(() => restoreIndexes(current, bad, hash(receipt)), /inputs changed/);
});

test('operator shutdown, residual work, a running worker or unsettled charges prevent replacement', t => {
  const root = temporary(t);
  const visits = path.join(root, 'visitors');
  fs.mkdirSync(visits);
  const sessions = new DatabaseSync(path.join(visits, 'sessions.sqlite'));
  const meter = new DatabaseSync(path.join(root, 'ai-trial.sqlite'));
  try {
    sessions.exec('CREATE TABLE slots(status TEXT)');
    meter.exec('CREATE TABLE visit_holds(id INTEGER); CREATE TABLE inference(input INTEGER,output INTEGER)');
    requireIdle(root, true);
    for (const name of ['STOP', 'visit-test', 'worker.sock']) {
      const item = path.join(visits, name);
      fs.writeFileSync(item, '');
      assert.throws(() => requireIdle(root, true));
      fs.unlinkSync(item);
    }
    for (const status of ['open', 'closing', 'quarantine']) {
      sessions.prepare('INSERT INTO slots VALUES(?)').run(status);
      assert.throws(() => requireIdle(root, false));
      sessions.exec('DELETE FROM slots');
    }
    meter.exec('INSERT INTO visit_holds VALUES(1)');
    assert.throws(() => requireIdle(root, false));
    meter.exec('DELETE FROM visit_holds; INSERT INTO inference VALUES(12,NULL)');
    assert.throws(() => requireIdle(root, false));
    meter.exec('UPDATE inference SET output=2');
    requireIdle(root, true);
    // Opt-in restart allows existing visitor directories, slots and holds,
    // while still blocking operator shutdown, a running worker or unsettled inference.
    const active = path.join(visits, 'visit-live');
    fs.mkdirSync(active);
    sessions.prepare('INSERT INTO slots VALUES(?)').run('open');
    meter.exec('INSERT INTO visit_holds VALUES(2)');
    assert.throws(() => requireIdle(root, true, false));
    requireIdle(root, true, true);
    for (const name of ['STOP', 'worker.sock']) {
      const item = path.join(visits, name);
      fs.writeFileSync(item, '');
      assert.throws(() => requireIdle(root, true, true));
      fs.unlinkSync(item);
    }
    meter.exec('INSERT INTO inference VALUES(13,NULL)');
    assert.throws(() => requireIdle(root, true, true));
    meter.exec('UPDATE inference SET output=3 WHERE input=13');
    requireIdle(root, true, true);
  } finally {
    sessions.close();
    meter.close();
  }
});

test('a failed directory promotion puts the existing installation back', t => {
  const root = temporary(t);
  const current = path.join(root, 'current'), candidate = path.join(root, 'candidate'), backup = path.join(root, 'backup');
  fs.mkdirSync(current);
  assert.throws(() => swap(current, candidate, backup));
  assert(fs.existsSync(current));
  fs.mkdirSync(candidate);
  fs.writeFileSync(path.join(candidate, 'revision'), next);
  swap(current, candidate, backup);
  assert.equal(fs.readFileSync(path.join(current, 'revision'), 'utf8'), next);
  swap(current, backup, candidate);
  assert(!fs.existsSync(path.join(current, 'revision')));
});

test('health and readiness must both report the tested release without creating a session', async () => {
  const read = (health, ready, available = true) => async url => {
    assert.match(url, /^https:\/\/countershot-demo-2qpm\.sprites\.app\/(health|ready)$/);
    return globalThis.Response.json(url.endsWith('/health') ? { demo: true, release: health } :
      { ready: available, availability: available ? 'available' : 'limited', release: ready });
  };
  await verifyVisitor(next, read(next, next));
  const files = { 'dist/web-demo/index.html': hash('index'), 'dist/web-demo/assets/app.js': hash('app') };
  const { landingMedia } = await import('../../dist/shared/landing-media.js');
  for (const url of Object.values(landingMedia)) {
    const file = path.basename(url).replace('.', '-123.');
    files['dist/web/assets/' + file] = hash(url);
  }
  const serve = script => async url => url.includes('/entry-media/') ? new globalThis.Response(new URL(url).pathname) :
    url.endsWith('/') ? new globalThis.Response('index') :
    url.endsWith('/assets/app.js') ? new globalThis.Response(script) : read(next, next)(url);
  await verifyVisitor(next, serve('app'), files);
  await assert.rejects(verifyVisitor(next, serve('stale'), files), /Wrong visitor asset/);
  await assert.rejects(verifyVisitor(next, serve('app'), {
    ...files, 'dist/web/assets/jump-123.webp': hash('stale'),
  }), /Wrong visitor asset/);
  await assert.rejects(verifyVisitor(next, read(old, next)));
  await assert.rejects(verifyVisitor(next, read(next, old)));
  await assert.rejects(verifyVisitor(next, read(next, next, false)));
});

test('same pin skips restart, a new release is verified, and failed startup rolls back', async () => {
  const log = [];
  const push = action => log.push(action);
  const ops = { verify: push, remote: push, upload: () => push('upload'), stop: () => push('stop'),
    start: () => push('start'), register: pin => push('install ' + pin) };
  await synchronize(old, old, ops);
  assert.deepEqual(log.splice(0), [old]);
  await synchronize(old, next, ops);
  assert.deepEqual(log.splice(0), [old, 'check', 'upload', 'stage', 'stop', 'activate', 'install ' + next, next]);
  await assert.rejects(synchronize(old, next, { ...ops, remote(action) {
    if (action === 'activate') throw Error('visit started during staging');
    push(action);
  }}));
  assert.deepEqual(log.splice(0), [old, 'check', 'upload', 'stage', 'stop', 'start']);
  await assert.rejects(synchronize(old, next, { ...ops, verify(pin) {
    if (pin === next) throw Error('unhealthy');
    push(pin);
  }}));
  assert.deepEqual(log.slice(-5), ['check-new', 'stop', 'rollback', 'install ' + old, old]);
});
