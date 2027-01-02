import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const origin = 'https://countershot-demo-2qpm.sprites.app';
const directory = '/home/sprite/visitor-access';
const archive = 'dist/visitor-update.tgz';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function get(url) {
  const response = await fetch(url, {
    redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw Error('Visitor check failed at ' + url);
  return response;
}

export async function verifyVisitor(pin, read = get, files) {
  const health = await (await read(origin + '/health')).json();
  const ready = await (await read(origin + '/ready')).json();
  assert(health.demo === true && health.release === pin, 'Visitor health identity mismatch');
  assert(ready.ready === true && ready.release === pin && ready.availability === 'available',
    'Visitor is not accepting new visits');
  if (files) {
    const { landingAsset, landingMedia } = await import('../dist/shared/landing-media.js');
    const checks = new Map();
    for (const [name, digest] of Object.entries(files)) {
      if (/^dist\/web-demo\/(index\.html|assets\/[\w-]+\.(?:css|js|woff2|svg))$/.test(name))
        checks.set(name.endsWith('/index.html') ? '/' : name.slice('dist/web-demo'.length), digest);
      const prefix = 'dist/web/assets/';
      const url = name.startsWith(prefix) && landingAsset(name.slice(prefix.length));
      if (url) {
        assert(!checks.has(url), 'Duplicate landing media');
        checks.set(url, digest);
      }
    }
    assert(checks.has('/') && Object.values(landingMedia).every(url => checks.has(url)),
      'Incomplete visitor landing page');
    await Promise.all(
      [...checks].map(async ([url, expected]) => {
        const response = await read(origin + url);
        assert.equal(hash(new Uint8Array(await response.arrayBuffer())), expected, 'Wrong visitor asset ' + url);
      }),
    );
  }
}

// Both sides of the stop are guarded. Never interrupt a new visit to roll back.
export async function synchronize(previous, next, ops) {
  assert.match(previous, /^[a-f0-9]{64}$/);
  assert.match(next, /^[a-f0-9]{64}$/);
  await ops.verify(previous);
  if (previous === next) return;
  ops.remote('check');
  ops.upload();
  ops.remote('stage');
  ops.stop();
  try {
    ops.remote('activate');
  } catch (error) {
    ops.start();
    throw error;
  }
  try {
    ops.register(next);
    await ops.verify(next);
  } catch (error) {
    ops.remote('check-new');
    ops.stop();
    try {
      ops.remote('rollback');
    } catch (rollbackError) {
      ops.start();
      throw rollbackError;
    }
    ops.register(previous);
    await ops.verify(previous);
    throw error;
  }
}

async function main() {
  const next = process.env.VISITOR_PIN;
  assert.match(next, /^[a-f0-9]{64}$/);
  const archiveHash = hash(fs.readFileSync(archive));
  assert.equal(archiveHash, process.env.VISITOR_ARCHIVE_SHA256);
  const receipt = execFileSync('tar', ['-xOzf', archive, 'dist/demo-manifest.json']);
  assert.equal(hash(receipt), next, 'Unexpected visitor update');
  const files = JSON.parse(receipt);
  if (process.argv[2] === '--verify') {
    await verifyVisitor(next, get, files);
    const { availability } = await (await get('https://countershot.fly.dev/demo-status')).json();
    assert.equal(availability, 'available', 'Check account admission and the Fly release pin');
    return;
  }
  assert.equal(process.argv[2], '--sync');
  assert(process.env.SPRITE_TOKEN, 'Missing dedicated Sprite deployment credential');
  const id = randomUUID();
  const fly = (...args) => execFileSync('./flyctl', ['sprites', ...args], {
    encoding: 'utf8', timeout: 180000, stdio: ['ignore', 'pipe', 'inherit'],
  });
  const sprite = ['-s', 'countershot-demo'];
  const service = (action, ...args) => fly('services', action, ...sprite, 'http', ...args);
  const svc = JSON.parse(service('status', '--json')).data;
  const env = svc.process.env;
  assert.deepEqual(svc.process.argv, [directory + '/bin/node', 'infra/demo-agent.mjs', '--serve']);
  assert(svc.process.cwd === directory && svc.restart === 'on-failure' && svc.stop_grace_ms === 20000 &&
    Object.keys(env).length === 2 && env.COUNTERSHOT_DEMO_URL === origin, 'Unexpected visitor configuration');
  const previous = env.COUNTERSHOT_DEMO_SHA256;
  const installer = fs.readFileSync('infra/visitor-install.mjs', 'utf8');
  const allowActiveVisitors = process.env.COUNTERSHOT_FORCE_VISITOR_SYNC === 'true';
  console.log('Visitor deployment', id, 'previous', previous, 'candidate', next, allowActiveVisitors ? '(allow active)' : '');
  await synchronize(previous, next, {
    remote(action) {
      const args = action === 'check-new' ? ['check', next, previous] : [action, previous, next];
      const code = installer + '\nawait install(...' + JSON.stringify([...args, archiveHash, id, allowActiveVisitors]) + ');';
      fly('exec', ...sprite, '--dir', directory, '--', directory + '/bin/node', '--input-type=module', '-e', code);
    },
    upload: () => fly('file', 'push', ...sprite, archive, '/home/sprite/visitor-stage-' + id + '.tgz'),
    stop: () => service('stop'),
    start: () => service('start'),
    register: pin => service('register', '--port', '8080', '--protocol', 'http', '--restart', 'on-failure',
      '--stop-grace', '20s', '--state', 'running', '--cwd', directory,
      '--env', 'COUNTERSHOT_DEMO_SHA256=' + pin, '--env', 'COUNTERSHOT_DEMO_URL=' + origin,
      '--', directory + '/bin/node', 'infra/demo-agent.mjs', '--serve'),
    async verify(pin) {
      for (let attempt = 0; ; attempt++) {
        try {
          await verifyVisitor(pin, get, pin === next ? files : undefined);
          return;
        } catch (error) {
          if (attempt >= 6) throw error;
          await delay(4000);
        }
      }
    },
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
