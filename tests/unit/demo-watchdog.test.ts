import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { demoWatchdog, verifyDemoPackage } from '../../server/demo/watchdog.js';
import { verifyQueryFiles } from '../../server/demo/query.js';

test('offline search rejects changed, missing and unlisted files before loading Python', (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'demo-query-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const weights = path.join(root, 'models', 'weights');
  const manifest = { 'models/weights': createHash('sha256').update('original').digest('hex') };
  fs.mkdirSync(path.dirname(weights));
  assert.throws(() => verifyQueryFiles(root, manifest));
  fs.writeFileSync(weights, 'original');
  verifyQueryFiles(root, manifest);
  fs.writeFileSync(weights, 'modified');
  assert.throws(() => verifyQueryFiles(root, manifest));
  fs.writeFileSync(weights, 'original');
  fs.writeFileSync(path.join(root, 'extra.py'), 'extra');
  assert.throws(() => verifyQueryFiles(root, manifest));
});

test('private demo watchdog pins the server and browser, detects stalls and latches changed files', (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'demo-bundle-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const files: Record<string, string> = {};
  const digest = (s: string) => createHash('sha256').update(s).digest('hex');
  for (const name of [
    'dist/web-demo/version.json',
    'dist/web-demo/index.html',
    'dist/server/demo/service.js',
    'infra/demo-agent.mjs',
    'infra/demo-agent-ui.mjs',
    'fixtures/party/manifest.json',
    'fixtures/reveal/manifest.json',
  ]) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const data = name.endsWith('version.json')
      ? JSON.stringify({ role: 'demo', artifact: digest('web') })
      : name;
    fs.writeFileSync(file, data);
    files[name] = digest(data);
  }
  const manifest = JSON.stringify(files);
  fs.writeFileSync(path.join(root, 'dist/demo-manifest.json'), manifest);
  assert.throws(() => verifyDemoPackage(root, digest('other')));
  const verify = () => verifyDemoPackage(root, digest(manifest));
  let time = 0;
  const monitor = demoWatchdog(verify, () => time);
  assert.equal(monitor.inspect().release, digest(manifest));
  time += 120000;
  assert.equal(monitor.inspect().responsive, false);
  monitor.heartbeat();
  assert.equal(monitor.inspect().responsive, true);
  fs.writeFileSync(path.join(root, 'dist/web-demo/extra.js'), 'extra');
  assert.throws(verify);
  fs.unlinkSync(path.join(root, 'dist/web-demo/extra.js'));
  const server = path.join(root, 'dist/server/demo/service.js');
  fs.writeFileSync(server, 'edited');
  time += 60000;
  assert.equal(monitor.inspect().intact, false);
  fs.writeFileSync(server, 'dist/server/demo/service.js');
  assert.equal(verify(), digest(manifest));
  assert.equal(monitor.inspect().intact, false);
});
