import { test } from 'node:test';
import { requesterCheck } from '../../server/demo/checks.js';
import type { ContributorCheck } from '../../shared/demo-checks.js';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { demoOrigin, demoListener, probeDemo, visitorAvailability, visitorWindow } from '../../server/demo/host.js';
import { createWorkspaces } from '../../server/workspaces.js';
import { testPlanner } from '../support/workspace-planner.js';
import { verifyPreparedIndexes } from '../../server/demo/query.js';

test('the requester sees check timing and outcome without contributor details', () => {
  const queued = '2027-01-02T00:00:00.000Z';
  const publicCheck = {
    status: 'completed', queued, attempt: 1, retry: null, started: queued, checked: queued,
    outcome: 'waiting', uncertain: 1, reason: 'ambiguous',
  } as const;
  const contributor: ContributorCheck = {
    ...publicCheck, choice: 'seat-02', arrived: queued, comparedRecordings: 1,
  };
  assert.deepEqual(requesterCheck(contributor), publicCheck);
  const future = { ...contributor, privateNote: 'never expose' };
  assert.deepEqual(requesterCheck(future), publicCheck);
});

test('visitor startup requires both personal catalogs and excludes the withheld arrival', () => {
  const files: Record<string, string> = {};
  const sources = ['party/room-01', 'party/room-02', 'party/room-03', 'party/seat-02',
    'reveal/clue', 'reveal/guess', 'reveal/balloon'];
  const indexes = sources.map((source, i) => {
    const hash = String(i).repeat(64);
    files['fixtures/' + source + '.mp4'] = hash;
    const index = 'dist/prepared-memory/' + hash + '.json';
    files[index] = 'a'.repeat(64);
    return index;
  });
  files['fixtures/party/seat-01.mp4'] = 'f'.repeat(64);
  verifyPreparedIndexes(files);
  const withheld = 'dist/prepared-memory/' + 'f'.repeat(64) + '.json';
  assert.throws(() => verifyPreparedIndexes({ ...files, [withheld]: 'b'.repeat(64) }));
  for (const name of indexes) {
    const missing = { ...files };
    delete missing[name];
    assert.throws(() => verifyPreparedIndexes(missing));
    assert.throws(() => verifyPreparedIndexes({ ...missing, [withheld]: 'b'.repeat(64) }));
  }
});

const origin = 'https://countershot-demo-abcdef.sprites.app';
const release = 'a'.repeat(64);
test('demo link accepts only a dedicated host and leaves a cleanup window', () => {
  const config = {
    account: '23',
    folders: ['1', '2'],
    boxGateway: '',
    pineconeGateway: '',
    pineconeHost: '',
    stopAt: Date.parse('2027-02-02T08:00:00Z'),
  };
  assert.equal(visitorWindow(config, config.stopAt - 3600000), config.stopAt - 1800000);
  assert.throws(() => visitorWindow({ ...config, folders: ['1', '1'] }, 0));
  const five = { ...config, folders: ['1', '2', '3', '4', '5'] };
  assert.equal(visitorWindow(five, config.stopAt - 3600000), Date.parse('2027-02-02T07:30:00Z'));
  assert.throws(() => visitorWindow({ ...five, folders: [...five.folders, '6'] }, 0));
  assert.throws(() => visitorWindow({ ...five, folders: ['1', '2', '3', '4', '4'] }, 0));
  const manual = { ...five, manualShutdown: true as const, stopAt: Number.MAX_SAFE_INTEGER };
  assert.equal(visitorWindow(manual, config.stopAt + 1), Number.MAX_SAFE_INTEGER);
  assert.throws(() => visitorWindow({ ...manual, folders: config.folders }, 0));
  assert.throws(() => visitorWindow({ ...five, stopAt: manual.stopAt }, 0));
  assert.throws(() => visitorWindow({ ...manual, stopAt: config.stopAt }, 0));
  assert.throws(() => visitorWindow(config, config.stopAt));
  assert.throws(() => visitorWindow({ ...config, stopAt: config.stopAt + 1 }, 0));
  assert.equal(demoOrigin(origin), origin);
  for (const url of [
    'http://localhost:4590',
    origin + '/',
    origin + '?token=abc',
    origin + '.example.com',
    origin + '#visit',
    'https://countershot-planner-abc.sprites.app',
    'https://name@countershot-demo-abc.sprites.app',
  ]) {
    assert.throws(() => demoOrigin(url));
    assert.throws(
      () =>
        createWorkspaces(
          '',
          'https://workspace.example',
          { publicRegistration: true },
          undefined,
          undefined,
          testPlanner,
          url,
        ),
      /separate Countershot sample/,
    );
  }
});
test('hosted demo accepts the configured host and rejects authorization credentials', async (t) => {
  let calls = 0;
  const server = demoListener(origin, (_req, res) => {
    calls++;
    res.end('ok');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const call = (headers: Record<string, string>) =>
    new Promise<number | undefined>((resolve, reject) => {
      const req = request('http://127.0.0.1:' + addr.port + '/health', { headers }, (r) => {
        assert.equal(r.headers['referrer-policy'], 'no-referrer');
        r.resume();
        resolve(r.statusCode);
      });
      req.on('error', reject);
      req.end();
    });
  const host = new URL(origin).host;
  assert.equal(await call({ host }), 200);
  assert.equal(await call({ host: 'workspace.example' }), 403);
  assert.equal(await call({ host, authorization: 'Bearer invalid' }), 403);
  assert.equal(calls, 1);
});
test('admission rejects inconsistent readiness and a stale worker', async () => {
  await assert.rejects(visitorAvailability(origin, undefined, async () => assert.fail()), /Missing visitor release pin/);
  await assert.rejects(probeDemo(origin, release, async (url) =>
    Response.json(String(url).endsWith('/health') ? { demo: true, release } :
      { ready: true, availability: 'full', release })));
  const { demoWatchdog } = await import('../../server/demo/watchdog.js');
  let now = 1000;
  const guard = demoWatchdog(() => release, () => now);
  now += 120000;
  assert.equal(guard.inspect().responsive, false);
  guard.heartbeat();
  assert.equal(guard.inspect().responsive, true);
  now -= 1;
  assert.equal(guard.inspect().responsive, false);
});

test('external demo check distinguishes an unavailable slot from wrong builds and outages', async () => {
  const routes: string[] = [];
  const probe = (ready: boolean, expected = release) =>
    probeDemo(origin, expected, async (url, init) => {
      assert.equal(init?.credentials, 'omit');
      assert.equal(init?.redirect, 'error');
      assert.equal(init?.headers, undefined);
      routes.push(String(url));
      if (url === origin + '/health') return Response.json({ release, demo: true });
      assert.equal(url, origin + '/ready');
      return Response.json({ release, ready }, { status: ready ? 200 : 503 });
    });
  assert.equal(await probe(true), true);
  assert.equal(await probe(false), false);
  assert.deepEqual(routes, [origin + '/health', origin + '/ready', origin + '/health', origin + '/ready']);
  await assert.rejects(probe(true, 'b'.repeat(64)));
  await assert.rejects(
    probeDemo(origin, release, async () => Response.json({ demo: true, release }, { status: 503 })),
  );
  await assert.rejects(
    probeDemo(origin, release, async () => Response.json({ release, demo: true, pad: 'X'.repeat(600) })),
  );
});
