import { demoListener } from './dist/server/demo/host.js';
import { demoApplication } from './dist/server/demo/service.js';
import { demoWatchdog, verifyDemoPackage } from './dist/server/demo/watchdog.js';
import { startDemoQuery } from './dist/server/demo/query.js';
import { testFolder } from './dist/tests/support/demo-box.js';
import { fakeIndex } from './dist/tests/support/pinecone.js';
import { testPlanner } from './dist/tests/support/workspace-planner.js';
import { request } from 'node:http';
import assert from 'node:assert/strict';
import fs from 'node:fs';
process.env.PATH = process.cwd() + '/bin:' + process.env.PATH;
const origin = 'https://countershot-demo-sandbox.sprites.app';
const watchdog = demoWatchdog(() => verifyDemoPackage(process.cwd(), process.argv[2]));
assert.equal(await startDemoQuery(process.argv[2]), true);
const root = '/tmp/visit';
// This rehearsal has its own PID namespace. Check actual worker lifetime
// without relying on timings that depend on host load and filesystem cache.
const queryWorkers = () => fs.readdirSync('/proc').filter(id => {
  if (!/^\d+$/.test(id)) return false;
  try {
    return fs.readFileSync('/proc/' + id + '/cmdline', 'utf8').split('\0').includes('--queries');
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ESRCH') return false;
    throw error;
  }
});
const service = await demoApplication(
  root,
  origin,
  { boxes: [testFolder().box], index: fakeIndex().index },
  Date.now() + 3600000,
  Date.now,
  undefined,
  testPlanner,
  undefined,
  watchdog,
);
const server = demoListener(origin, service.app);
await new Promise((r) => server.listen(8080, '127.0.0.1', r));
const call = (url, method = 'GET', cookie = '', csrf = '', body = {}) =>
  new Promise((resolve, reject) => {
    const req = request(
      'http://127.0.0.1:8080' + url,
      {
        method,
        headers: {
          host: new URL(origin).host,
          origin,
          cookie,
          'x-csrf-token': csrf,
          'content-type': 'application/json',
        },
      },
      (res) => {
        const buffers = [];
        res.on('data', (chunk) => buffers.push(chunk));
        res.on('end', () =>
          resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(buffers)), headers: res.headers }),
        );
      },
    );
    req.on('error', reject);
    req.end(method === 'GET' ? undefined : JSON.stringify(body));
  });
try {
  assert.equal((await call('/health')).json.release, process.argv[2]);
  assert.equal((await call('/ready')).status, 503);
  const r = await call('/api/demo/start', 'POST');
  assert.equal(r.status, 200, r.json.message);
  const cookie = r.headers['set-cookie'][0].split(';')[0];
  assert.ok(cookie.startsWith('__Host-countershot_demo='));
  assert.equal(r.json.live, false);
  assert.equal(r.json.catalog.recordings.length, 6);
  assert.ok(r.json.initial.id);
  {
    const state = async () => (await call('/api/solo', 'GET', cookie, r.json.csrf)).json.memory;
    const end = Date.now() + 15000;
    while ((await state())?.ready !== 6 && Date.now() < end)
      await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal((await state()).ready, 6);
    assert.deepEqual(queryWorkers(), []);
    const lookup = async question => {
      const start = Date.now();
      const response = await call('/api/solo/memory/find', 'POST', cookie, r.json.csrf, {question});
      assert.equal(response.status, 200, response.json.message);
      const hits = response.json.hits;
      assert.ok(hits.every(h => r.json.catalog.recordings.some(v => v.versionId === h.versionId)));
      console.log('Private word search', hits.length, 'suggestions in', Date.now() - start, 'ms');
      return hits;
    };
    assert.ok((await lookup('a remark about binocular eyesight')).some(hit =>
      hit.at >= 6500 && hit.at < 9000 && hit.reasons.some(reason => reason.kind === 'caption')));
    const workers = queryWorkers();
    assert.equal(workers.length, 1);
    // The tail remark belongs to Jo's room-03. Alex has the drawing in room-01.
    const detail = await lookup('Who mentioned a dolphin?');
    assert.ok(detail.some(hit => hit.at >= 7000 && hit.at < 8800 &&
      hit.reasons.some(reason => reason.kind === 'caption' && /dolphin/i.test(reason.text))));
    assert.ok((await lookup('someone talking about a dolphin’s tail')).every(hit =>
      hit.reasons.every(reason => reason.kind !== 'caption' || !/its tail/i.test(reason.text))));
    assert.ok((await lookup('the people at the conference table')).some(hit =>
      hit.reasons.some(reason => reason.kind === 'visual')));
    const laughter = await lookup('people chuckling together');
    assert.ok(laughter.some(hit => hit.at >= 13400 && hit.at < 16300 &&
      hit.reasons.some(reason => reason.kind === 'sound' && /laughter/i.test(reason.text)) &&
      hit.reasons.some(reason => reason.kind === 'caption' && /laughter/i.test(reason.text))));
    assert.deepEqual(await lookup('people applauding together'), []);
    assert.deepEqual(await lookup('dogs barking outdoors'), []);
    assert.deepEqual(queryWorkers(), workers);
    assert.equal((await call('/api/solo/memory/settings', 'POST', cookie, r.json.csrf, {modes:[]})).status, 403);
  }
  const reset = await call('/api/demo/reset', 'POST', cookie, r.json.csrf);
  assert.equal(reset.status, 200);
  assert.equal((await call('/api/demo/status', 'GET', cookie)).status, 401);
  await service.tick();
  assert.equal(service.slots.counts().length, 0);
  assert.deepEqual(queryWorkers(), []);
  assert.equal(
    fs.readdirSync(root).some((n) => n.startsWith('visit-')),
    false,
  );
  console.log(
    'Package verified. Linux listener, secure cookie, prepared account, limited readiness, reset and retirement passed.',
  );
} finally {
  server.closeAllConnections();
  server.close();
  await service.stop();
}
