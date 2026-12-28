import test from 'node:test';
import os from 'node:os';
import { prepareFixtures } from '../../scripts/fixtures.js';
import { readFixtures } from '../../server/store/fixtures.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { sample } from '../support/sample.js';
import { diskUsage } from '../../server/store/sample.js';
import { validateSampleConfig } from '../../server/config.js';
import { mediaScope, runMediaCommand } from '../../server/media/process.js';
import { DEFAULT_MEDIA_LIMITS } from '../../server/media/limits.js';

test('T156 only publication metadata and matching tracks enter a new sample package', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sample-pack-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const source = path.join(root, 'inputs'),
    out = path.join(root, 'out');
  fs.cpSync('fixtures/cleared', source, { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8'));
  for (const item of manifest.items) {
    item.file = item.alias + '.mp4';
    item.expected = 'omit-private-answer';
  }
  const pack = () => {
    fs.writeFileSync(path.join(source, 'sources.json'), JSON.stringify(manifest));
    return prepareFixtures({
      dataRoot: path.join(root, 'data'),
      clearedInputDir: source,
      clearedManifestOut: path.join(out, 'manifest.json'),
    });
  };
  manifest.items[0].permissionClass = 'test_only';
  assert.throws(pack, /publication/);
  manifest.items[0].permissionClass = 'publication';
  assert.equal(pack().itemCount, 5);
  assert.doesNotMatch(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'), /omit-private-answer/);
  assert.equal((await readFixtures(out, DEFAULT_MEDIA_LIMITS)).files.length, 5);
  fs.appendFileSync(path.join(out, manifest.items[0].captionFile), ' ');
  await assert.rejects(readFixtures(out, DEFAULT_MEDIA_LIMITS), /Changed sample/);
});

async function probe(origin: string) {
  const base = origin + '/sample/';
  const json = async (route: string) => {
    const r = await fetch(base + route);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('cache-control')!, /no-store/);
    return r.json() as Promise<{ role: string; buildId: string; artifact?: string }>;
  };
  const health = await json('api/health'),
    version = await json('version.json');
  assert.equal(health.buildId, version.buildId);
  assert.deepEqual(version, JSON.parse(fs.readFileSync('dist/sample/release.json', 'utf8')));
  assert.match(version.artifact!, /^[a-f0-9]{64}$/);
  assert.equal(health.role, 'sample');
  assert.deepEqual(Object.keys(health).sort(), ['buildId', 'role', 'status']);
  const session = await fetch(base + 'api/session', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: '{}',
  });
  const { csrfToken } = (await session.json()) as { csrfToken: string };
  const value = session.headers.get('set-cookie')!;
  assert.match(value, /HttpOnly/);
  assert.match(value, /SameSite=Strict/);
  assert.doesNotMatch(value, /Domain=/);
  const cookie = value.split(';')[0]!;
  const fixtures = await fetch(base + 'api/fixtures', { headers: { cookie } });
  const { items } = (await fixtures.json()) as { items: { recordingId: string }[] };
  assert.equal(items.length, 3);
  const src = base + 'api/recordings/' + items[0]!.recordingId + '/media';
  const range = await fetch(src, { headers: { cookie, range: 'bytes=0-99' } });
  assert.equal(range.status, 206);
  assert.equal((await range.arrayBuffer()).byteLength, 100);
  assert.match(range.headers.get('cache-control')!, /no-store/);
  assert.equal((await fetch(src, { headers: { cookie, origin: 'https://elsewhere.invalid' } })).status, 403);
  assert.equal((await fetch(base + 'fixtures/cleared/seat-01.mp4')).status, 404);
  return { cookie, src, csrfToken };
}

test('T165 readiness, cookie isolation, private-free assets and restart', async (t) => {
  for (const name of [
    'COUNTERSHOT_DATA_ROOT',
    'COUNTERSHOT_ROLE_ROOT',
    'AI_API_KEY',
    'PINECONE_API_KEY',
    'COUNTERSHOT_BOX_GATEWAY',
    'FLY_ORG',
  ])
    assert.throws(() => validateSampleConfig({ [name]: 'private' }));
  for (const asset of fs.readdirSync('dist/web-sample/assets').filter((f) => f.endsWith('.js'))) {
    assert.doesNotMatch(
      fs.readFileSync(path.join('dist/web-sample/assets', asset), 'utf8'),
      /\/api\/(?:saves|pairs|consent|collection)|Sign in|Add recording|Pinecone|Save to Box|localhost:410[123]|COUNTERSHOT_/i,
    );
  }
  const f = await sample(t);
  const { cookie } = await probe(f.origin);
  const orphan = path.join(f.root, 'visitor-' + randomUUID());
  fs.mkdirSync(orphan);
  fs.writeFileSync(path.join(orphan, 'partial.mp4'), 'unfinished');
  await f.restart();
  assert.equal(fs.existsSync(orphan), false);
  const ended = await fetch(f.origin + '/sample/api/fixtures', { headers: { cookie } });
  assert.equal(ended.status, 401);
  assert.match(await ended.text(), /Start new sample/);
});

test('T165 sessions, writes, queue and disk thresholds recover after pressure', async (t) => {
  const f = await sample(t);
  const a = await f.visitor();
  const reservations = await Promise.all(Array.from({ length: 9 }, () => f.visitor()));
  await assert.rejects(() => f.visitor(), /session/);
  for (let n = 0; n < 30; n++) await a.role(n % 2 ? 'alex' : 'jo');
  const excess = await a.call('role', 'POST', { role: 'jo' });
  assert.equal(excess.status, 429);
  assert.equal(excess.headers.get('retry-after'), '60');
  await f.advance(60000);
  await a.role('alex');
  const dir = path.join(f.root, 'visitor-' + a.info.generation);
  const MiB = 1048576;
  const file = path.join(dir, 'test.bin');
  fs.writeFileSync(file, '');
  fs.truncateSync(file, 127 * MiB - diskUsage(dir));
  assert.equal(diskUsage(dir), 127 * MiB);
  assert.equal((await a.call('wishes', 'POST', {})).status, 404);
  fs.truncateSync(file, fs.statSync(file).size + 1);
  assert.equal((await a.call('wishes', 'POST', {})).status, 429);
  fs.truncateSync(file, 0);
  const pressure = path.join(f.root, 'visitor-' + reservations[0]!.info.generation, 'test.bin');
  fs.writeFileSync(pressure, '');
  fs.truncateSync(pressure, 511 * MiB - diskUsage(f.root));
  assert.equal((await a.call('wishes', 'POST', {})).status, 404);
  fs.truncateSync(pressure, fs.statSync(pressure).size + 1);
  assert.equal((await a.call('wishes', 'POST', {})).status, 429);
  fs.truncateSync(pressure, 0);
  const results = await Promise.allSettled([a.request(), a.request(), a.request()]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 2);
  assert.equal(results.filter((r) => r.status === 'rejected' && String(r.reason).includes('429')).length, 1);
  await f.advance(1800000);
  await f.visitor();
});

test('T165 bounded FFmpeg timeout frees its slot', async () => {
  const run = (ms: number) =>
    mediaScope.run(
      { limits: { ...DEFAULT_MEDIA_LIMITS, mediaTimeoutMs: ms }, signal: new AbortController().signal },
      () =>
        runMediaCommand({
          binary: 'ffmpeg',
          inputPaths: [],
          args: ['-v', 'error', '-re', '-f', 'lavfi', '-i', 'color=s=32x32:d=0.5', '-f', 'null', '-'],
        }),
    );
  await assert.rejects(run(100), /time limit/);
  await run(5000);
});

if (process.env.COUNTERSHOT_SAMPLE_IMAGE)
  test('T165 Linux container on dynamic port, restart and immutable fixtures', async (t) => {
    const name = 'cs-check-' + randomUUID(),
      port = String(20000 + Math.floor(Math.random() * 15000));
    const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
    docker(
      'run',
      '--detach',
      '--name',
      name,
      '--read-only',
      '--memory',
      '1g',
      '--cpus',
      '1',
      '--tmpfs',
      '/work:size=512m,uid=1000',
      '-e',
      'PORT=' + port,
      '-p',
      '127.0.0.1:' + port + ':' + port,
      process.env.COUNTERSHOT_SAMPLE_IMAGE!,
    );
    t.after(() => {
      docker('rm', '-f', name);
    });
    const origin = 'http://' + docker('port', name, port + '/tcp');
    const ready = async () => {
      for (let n = 0; n < 50; n++) {
        if (
          await fetch(origin + '/sample/api/health')
            .then((r) => r.ok)
            .catch(() => false)
        )
          return;
        await new Promise((r) => setTimeout(r, 200));
      }
      assert.fail('Startup timeout');
    };
    await ready();
    assert.notEqual(docker('exec', name, 'id', '-u'), '0');
    const hashes = () => docker('exec', name, 'sh', '-c', 'sha256sum fixtures/cleared/*');
    const before = hashes();
    const { cookie, src, csrfToken } = await probe(origin);
    const post = (route: string, body: object, csrf = '') =>
      fetch(origin + '/sample/api/' + route, {
        method: 'POST',
        headers: {
          origin,
          'content-type': 'application/json',
          ...(csrf && { cookie, 'x-csrf-token': csrf }),
        },
        body: JSON.stringify(body),
      });
    let csrf = csrfToken;
    for (let n = 0; n < 30; n++) {
      const response = await post('role', { role: n % 2 ? 'alex' : 'jo' }, csrf);
      assert.equal(response.status, 200);
      csrf = ((await response.json()) as { csrfToken: string }).csrfToken;
    }
    const limited = await post('role', { role: 'jo' }, csrf);
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    for (let n = 1; n < 10; n++) assert.equal((await post('session', {})).status, 200);
    assert.equal((await post('session', {})).status, 429);
    assert.equal((await fetch(src, { headers: { cookie } })).status, 200);
    docker('restart', name);
    await ready();
    assert.equal((await fetch(src, { headers: { cookie } })).status, 401);
    assert.equal((await post('session', {})).status, 200);
    assert.equal(hashes(), before);
  });
