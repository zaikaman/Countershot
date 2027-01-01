import test from 'node:test';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { demoApplication } from '../../server/demo/service.js';
import type { EventHome } from '../../shared/events.js';
import type { SoloState } from '../../shared/solo.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Slots } from '../../server/demo/slots.js';
import { openOwners } from '../../server/demo/owner.js';
import { clearedMedia } from '../../server/demo/inputs.js';
import { fakeIndex } from '../support/pinecone.js';
import { testFolder } from '../support/demo-box.js';
import { ok } from '../support/release.js';
import { etag, type Wish } from '../support/follow.js';

test('role, reset, capacity, quarantine, expiry and emergency stop persist across restarts', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-slots-'));
  let now = Date.now();
  const load = () => new Slots(root, ['one', 'two'], now + 7200000, () => now);
  let slots = load();
  t.after(() => {
    slots.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const a = slots.start(),
    b = slots.start();
  assert.throws(() => slots.start());
  const switched = slots.change(a.visit, 'b');
  assert.throws(() => slots.assert(a.visit));
  slots.close();
  slots = load();
  assert.deepEqual(slots.get(a.secret), switched);
  slots.retire(switched);
  assert.throws(() => slots.get(a.secret));
  assert.throws(() => slots.start(), { code: 'sample_cleaning', status: 503, retryAt: undefined });
  await slots.sweep(async () => {
    assert.throws(() => slots.start(), { code: 'sample_cleaning', status: 503, retryAt: undefined });
    throw Error('Cleanup denied');
  });
  assert.throws(() => slots.start(), { code: 'service_unavailable' });
  now += 16000;
  await slots.sweep(async (v) => {
    assert.equal(v.generation, a.visit.generation);
  });
  const fresh = slots.start();
  assert.notEqual(fresh.visit.generation, a.visit.generation);
  assert.throws(() => slots.assert(a.visit, false));
  assert.deepEqual(slots.get(b.secret), b.visit);
  now = b.visit.expiry;
  assert.throws(() => slots.get(b.secret));
  slots.assert(fresh.visit);
  fs.writeFileSync(path.join(root, 'STOP'), '');
  assert.throws(() => slots.assert(fresh.visit));
  await slots.sweep(async () => {});
  assert.equal(slots.counts().length, 0);
});

test('failed cleanup stays quarantined after four tries and hourly admission survives restart', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'slot-limit-'));
  let now = Date.now();
  const open = () => new Slots(root, ['a', 'b'], now + 10800000, () => now);
  let slots = open();
  t.after(() => {
    slots.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  slots.retire(slots.start().visit);
  let failures = 0;
  for (let i = 0; i < 5; i++) {
    await slots.sweep(async () => { failures++; throw Error('denied'); });
    now += 610000;
  }
  assert.equal(failures, 4);
  for (let i = 0; i < 11; i++) {
    const next = slots.start();
    assert.equal(next.visit.slot, 1);
    slots.retire(next.visit);
    await slots.sweep(async () => {});
  }
  slots.close();
  slots = open();
  assert.throws(() => slots.start(), { status: 429 });
  assert.equal(slots.availability(), 'limited');
  now += 3600000;
  assert.equal(slots.availability(), 'available');
  const survivor = slots.start();
  assert.equal(slots.availability(), 'full');
  now = survivor.visit.expiry;
  assert.equal(slots.availability(), 'cleaning');
  assert.throws(() => slots.get(survivor.secret), { status: 401 });
});

test('prepared owner pair resumes a queued arrival on restart and verifies removal in both gateways', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-owner-'));
  const { box, flags, data } = testFolder(),
    { index, state } = fakeIndex();
  const media = await clearedMedia();
  const boot = () => openOwners(root, box, index, media, () => {});
  let owner = await boot();
  t.after(async () => {
    await owner.cluster.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const pairAlias = await owner.prepare();
  const { items } = await ok<{ items: { versionId: string; perspectiveLabel: string }[] }>(
    owner.a('/recordings'),
  );
  assert.equal(items.length, 3);
  const versionId = items.find((i) => i.perspectiveLabel === 'The first look')!.versionId;
  const miss = await ok<Wish>(
    owner.a('/wishes', 'POST', {
      pairAlias,
      versionId,
      startMs: 4000,
      selectedMs: 8000,
      endMs: 12000,
      confirmedQuestion: 'Did he kiss her hand?',
    }),
  );
  const url = '/wishes/' + miss.wishId;
  await ok(owner.a(url + '/save', 'POST', {}, { 'if-match': '"' + etag(miss) + '"' }));
  owner.queue.add('seat-01');
  await owner.cluster.stop();
  owner = await boot();
  assert.equal(await owner.prepare(), pairAlias);
  assert.equal(await owner.queue.run(), true);
  assert.equal((await ok<Wish>(owner.a(url))).state, 'review');
  assert.ok(state.docs.size > 0);
  assert.equal(data.size, 1);
  flags.deletion = true;
  await owner.clear();
  assert.equal(state.docs.size, 0);
  assert.equal(data.size, 0);
});

test('opposite party decisions and a reset leave the other approval intact', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'slot-decisions-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const bound = server.address();
  assert.ok(bound && typeof bound !== 'string');
  const origin = 'http://127.0.0.1:' + bound.port;
  const app = await demoApplication(root, origin, {
    boxes: [testFolder('205').box, testFolder('206').box], index: fakeIndex().index,
  }, Date.now() + 3600000);
  server.on('request', app.app);
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await app.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  async function visit() {
    let cookie = '', csrf = '';
    const call = (route: string, body?: object) => fetch(origin + '/api/' + route, {
      headers: { origin, cookie, 'content-type': 'application/json', 'x-csrf-token': csrf },
      ...(body && { method: 'POST', body: JSON.stringify(body) }),
    });
    const start = async () => {
      const res = await call('demo/start', {});
      assert.equal(res.status, 200);
      cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      const data = await res.json() as { csrf: string; catalog: { feature?: { peaks: number[] }; recordings: { perspectiveLabel: string }[] } };
      if (!csrf) {
        const peaks = data.catalog.feature!.peaks;
        assert.equal(peaks.length, 120);
        assert.ok(new Set(peaks).size > 10 && peaks.every((p) => p >= 0 && p <= 100));
      } else assert.equal(data.catalog.feature, undefined);
      csrf = data.csrf;
      return data.catalog.recordings.map((v) => v.perspectiveLabel);
    };
    const alex = await start();
    let state: SoloState;
    // Two complete libraries are fingerprinted concurrently on shared runners.
    const scanDeadline = Date.now() + 60_000;
    for (;;) {
      state = await (await call('solo')).json() as SoloState;
      if (state.status === 'ready' || Date.now() >= scanDeadline) break;
      await delay(200);
    }
    assert.equal(state.status, 'ready', `Indexed ${state.indexed} of ${state.total} recordings`);
    assert.equal(state.discoveries.length, 1);
    assert.equal(state.discoveries[0]!.instantMs, 7100);
    assert.ok(Math.abs(state.discoveries[0]!.offsetMs + 2000) < 100);
    assert.equal((await call('demo/role', { role: 'b' })).status, 200);
    assert.equal((await call('solo')).status, 401);
    const jo = await start();
    assert.ok(!jo.includes('Before the countdown') && alex.includes('Before the countdown'));
    assert.ok(!jo.includes('Garden camera'));
    const read = async () => ((await (await call('events')).json()) as EventHome).events[0]!;
    const reviewDeadline = Date.now() + 60_000;
    while (Date.now() < reviewDeadline && !(await read()).reviews.length) await delay(200);
    const event = await read();
    assert.ok(event.reviews.length, 'No workshop clip ready for review');
    const clip = event.reviews[0]!;
    assert.ok(Math.abs(clip.instantMs - 12400) < 100);
    return { call, read, clip };
  }
  const [left, right] = await Promise.all([visit(), visit()]);
  const decline = { action: 'decline', clipId: left.clip.id, revision: left.clip.revision };
  assert.equal((await right.call('events', decline)).status, 404);
  assert.equal((await left.call('events', decline)).status, 200);
  const c = right.clip;
  assert.equal((await right.call('events', {
    action: 'prepare', clipId: c.id, revision: c.revision, startMs: c.startMs, endMs: c.endMs,
  })).status, 200);
  const event = await right.read();
  const cut = event.reviews[0]!;
  const preview = 'events/' + cut.id + '/preview?revision=' + cut.revision;
  assert.equal((await left.call(preview)).status, 404);
  assert.ok((await (await right.call(preview)).arrayBuffer()).byteLength > 1000);
  assert.equal((await right.call('events', {
    action: 'approve', clipId: cut.id, revision: cut.revision, eventRevision: event.revision,
    viewers: ['a'], confirmed: true,
  })).status, 200);
  assert.equal((await left.read()).reviews.length, 0);
  assert.equal((await left.call('demo/reset', {})).status, 200);
  await app.tick();
  assert.equal((await left.call('events')).status, 401);
  assert.equal((await right.read()).reviews[0]!.state, 'approved');
});

test('five independent hour-long visits survive restart and close at the window boundary', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'five-visits-'));
  let now = Date.now();
  const end = now + 3700000;
  const bindings = ['1', '2', '3', '4', '5'];
  assert.throws(() => new Slots(root, [...bindings, '6'], end));
  const open = () => new Slots(root, bindings, end, () => now);
  let slots = open();
  t.after(() => {
    slots.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const visits = bindings.map(() => slots.start());
  assert.equal(new Set(visits.map(v => v.visit.slot)).size, 5);
  assert.equal(slots.availability(), 'full');
  assert.throws(() => slots.start(), { code: 'service_unavailable' });
  slots.close();
  slots = open();
  now += 3599999;
  for (const v of visits) assert.deepEqual(slots.get(v.secret), v.visit);
  now++;
  for (const v of visits) assert.throws(() => slots.get(v.secret));
  await slots.sweep(async () => {});
  assert.equal(slots.start().visit.expiry, end);
});

test('reset during an in-flight request stays in cleaning and cleans up as soon as the request finishes', async (t) => {
  const { plannerConsentId } = await import('../../server/agent/planner.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'slot-reset-race-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const bound = server.address();
  assert.ok(bound && typeof bound !== 'string');
  const origin = 'http://127.0.0.1:' + bound.port;
  let hold = false;
  let resolveEntered!: () => void;
  let resolveRelease!: () => void;
  const entered = new Promise<void>((resolve) => {
    resolveEntered = resolve;
  });
  const release = new Promise<void>((resolve) => {
    resolveRelease = resolve;
  });
  const model = {
    mode: 'relay' as const,
    provider: 'Test provider',
    model: 'test',
    async relay() {
      if (hold) {
        resolveEntered();
        await release;
      }
      return 'whole' as const;
    },
  };
  const app = await demoApplication(
    root,
    origin,
    { boxes: [testFolder('207').box], index: fakeIndex().index },
    Date.now() + 3600000,
    Date.now,
    undefined,
    model,
  );
  server.on('request', app.app);
  t.after(async () => {
    resolveRelease();
    server.closeAllConnections();
    server.close();
    await app.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const call = (route: string, cookie = '', csrf = '', body?: object, headers?: Record<string, string>) =>
    fetch(origin + '/api/' + route, {
      headers: { origin, cookie, 'content-type': 'application/json', 'x-csrf-token': csrf, ...headers },
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    });
  const startRes = await call('demo/start', '', '', {});
  assert.equal(startRes.status, 200);
  const cookie = startRes.headers.get('set-cookie')!.split(';')[0]!;
  const started = (await startRes.json()) as {
    csrf: string;
    pairAlias: string;
    event: { versionId: string; perspectiveLabel: string }[];
  };
  const firstGen = app.slots.active()[0]!.generation;
  const video = started.event.find((r) => r.perspectiveLabel === 'The first look')!;
  hold = true;
  const pendingWish = call(
    'wishes',
    cookie,
    started.csrf,
    {
      pairAlias: started.pairAlias,
      versionId: video.versionId,
      startMs: 4000,
      selectedMs: 8000,
      endMs: 12000,
      confirmedQuestion: 'Did he kiss her hand?',
      modelConsent: plannerConsentId('Test provider'),
    },
    { 'idempotency-key': 'race-reset-wish' },
  ).then(async (r) => {
    await r.body?.cancel();
    return r.status;
  });
  await entered;
  assert.equal((await call('demo/reset', cookie, started.csrf, {})).status, 200);
  await app.tick();
  assert.equal(app.slots.availability(), 'cleaning');
  assert.deepEqual(
    app.slots.counts().map((row) => ({ status: row.status, n: Number(row.n) })),
    [{ status: 'closing', n: 1 }],
  );
  const during = await call('demo/start', '', '', {});
  assert.equal(during.status, 503);
  assert.equal(((await during.json()) as { code: string }).code, 'sample_cleaning');
  resolveRelease();
  assert.equal(await pendingWish, 401);
  // Cleanup runs immediately once active drains, well before the 15s failure backoff.
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && app.slots.unused().length === 0) await delay(50);
  assert.equal(app.slots.unused().length, 1);
  const reopened = await call('demo/start', '', '', {});
  assert.equal(reopened.status, 200);
  await reopened.body?.cancel();
  assert.notEqual(app.slots.active()[0]!.generation, firstGen);
});
