import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { plannerConsentId } from '../../server/agent/planner.js';
import { auditHistory } from '../../server/reconciliation.js';
import { accountDirectory } from '../../server/workspace-accounts.js';
import { createWorkspaces } from '../../server/workspaces.js';
import type { EventHome, EventReview } from '../../shared/events.js';
import { testPlanner } from '../support/workspace-planner.js';

for (const [first, success] of [['B', 'B'], ['A', 'B'], ['A', 'A'], ['B', 'A']] as const) {
  test(`audit claim expiry: ${first} finishes first, only ${success} confirms delivery`, async (t) => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-audit-'));
    const file = path.join(root, 'accounts.sqlite');
    const db = new DatabaseSync(file);
    const other = new DatabaseSync(file);
    db.exec("CREATE TABLE accounts(username TEXT PRIMARY KEY); INSERT INTO accounts VALUES('owner')");
    let now = 1_800_000_000_000;
    const requests: { key: string | null; body: string }[] = [];
    function worker(connection: DatabaseSync) {
      let finish!: (response: Response) => void;
      const response = new Promise<Response>((resolve) => { finish = resolve; });
      const history = auditHistory(connection, {
        key: 'test',
        organization: 'org_private',
        send: async (_, init) => {
          requests.push({ key: new Headers(init?.headers).get('Idempotency-Key'), body: String(init?.body) });
          return response;
        },
      }, () => now);
      return { history, finish: (ok: boolean) => finish(new Response(null, { status: ok ? 204 : 503 })) };
    }
    const workers = { A: worker(db), B: worker(other) };
    t.after(async () => {
      for (const w of Object.values(workers)) w.finish(false);
      await Promise.all(Object.values(workers).map(w => w.history.stop()));
      other.close();
      db.close();
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    });
    const state = () => ({ ...db.prepare('SELECT attempts,delivery,due FROM cut_decisions').get() });
    const a = workers.A.history, b = workers.B.history;
    a.record('owner', randomUUID(), 2, 'cut.approved');
    const pendingA = a.tick();
    await b.tick();
    assert.equal(requests.length, 1);
    now += 30001;
    const pendingB = b.tick();
    await Promise.resolve();
    assert.equal(requests.length, 2);
    assert.ok(requests[0]!.key);
    assert.deepEqual(requests[0], requests[1]);
    const pending = { A: pendingA, B: pendingB };
    const second = first === 'A' ? 'B' : 'A';
    workers[first].finish(first === success);
    await pending[first];
    if (first === 'A' && success === 'B')
      assert.deepEqual(state(), { attempts: 2, delivery: 'pending', due: now + 30000 });
    const exhaust = first === 'B' && success === 'A';
    if (exhaust) {
      // The replacement worker exhausts its retries before the original confirmation arrives.
      for (const wait of [10000, 100000]) {
        now += wait;
        await b.tick();
      }
      assert.deepEqual(state(), { attempts: 4, delivery: 'unconfirmed', due: null });
    }
    workers[second].finish(second === success);
    await pending[second];
    const attempts = exhaust ? 4 : 2;
    assert.deepEqual(state(), { attempts, delivery: 'delivered', due: null });
    now += 60000;
    await b.tick();
    assert.equal(requests.length, attempts);
    for (const request of requests) assert.deepEqual(request, requests[0]);
  });
}

test('scheduled wake after restart retries only due remote decisions with the original key and bytes', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-wake-audit-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const token = randomUUID() + randomUUID();
  const requests: { key: string | null; body: string }[] = [];
  const audit = {
    key: 'test', organization: 'org_private',
    send: async (_, init) => {
      requests.push({ key: new Headers(init?.headers).get('Idempotency-Key'), body: String(init?.body) });
      return new Response(null, { status: requests.length === 1 ? 503 : 204 });
    },
  } satisfies NonNullable<Parameters<typeof auditHistory>[1]>;
  const { db } = accountDirectory(root);
  t.after(async () => {
    server.close();
    if (db.isOpen) db.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  db.exec(`INSERT INTO accounts(username,name,workspace,role) VALUES('jo','Private name','space','a');
    INSERT INTO workos_identities VALUES('client_test/user_jo','jo')`);
  const cut = randomUUID();
  const now = Date.now();
  const local = auditHistory(db, undefined, () => now - 90000);
  local.record('jo', cut, 2, 'cut.approved');
  await local.stop();
  const before = auditHistory(db, audit, () => now - 60000);
  before.record('jo', cut, 3, 'cut.revoked');
  await before.tick();
  await before.stop();
  assert.equal(before.list('jo')[0]?.delivery, 'pending');
  db.close();
  const service = createWorkspaces(root, origin, undefined, undefined, undefined, testPlanner,
    undefined, undefined, token, { audit });
  server.on('request', service.app);
  const wake = (key: string) => fetch(origin + '/internal/reconcile', {
    method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
    body: JSON.stringify({ runId: randomUUID(), limit: 1 }),
  });
  try {
    assert.equal((await wake('wrong')).status, 403);
    assert.equal(requests.length, 1);
    assert.equal((await wake(token)).status, 200);
    assert.equal((await wake(token)).status, 200);
    assert.equal(requests.length, 2);
    assert.deepEqual(requests[1], requests[0]);
  } finally {
    await service.stop();
  }
  const restored = accountDirectory(root).db;
  try {
    const history = auditHistory(restored, undefined);
    assert.deepEqual(history.list('jo').map(d => [d.action, d.delivery]), [
      ['cut.revoked', 'delivered'], ['cut.approved', 'local'],
    ]);
    assert.deepEqual(history.list('alex'), []);
    await history.stop();
  } finally {
    restored.close();
  }
});

test('audit respects the retry schedule, organization, age and batch limits', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE accounts(username TEXT PRIMARY KEY); INSERT INTO accounts VALUES('jo')");
  let now = Date.now();
  const sent: string[] = [];
  const open = (organization: string) => auditHistory(db, {
    key: 'test', organization,
    send: async (_, init) => {
      sent.push(String(init?.body));
      throw Error('offline');
    },
  }, () => now);
  const old = open('org_old');
  old.record('jo', randomUUID(), 1, 'cut.approved');
  await old.stop();
  const history = open('org_new');
  t.after(async () => { await history.stop(); db.close(); });
  await history.tick();
  history.record('jo', randomUUID(), 1, 'cut.approved');
  now += 23 * 3600000;
  await history.tick();
  assert.deepEqual(history.list('jo').map(d => d.delivery), ['unconfirmed', 'unconfirmed']);
  assert.equal(sent.length, 0);
  history.record('jo', randomUUID(), 2, 'cut.revoked');
  await history.tick();
  for (const [i, wait] of [1000, 10000, 100000].entries()) {
    now += wait - 1;
    await history.tick();
    assert.equal(sent.length, i + 1);
    now++;
    await history.tick();
  }
  now += 3600000;
  await history.tick();
  assert.equal(sent.length, 4);
  assert.equal(new Set(sent).size, 1);
  assert.equal(history.list('jo')[0]?.delivery, 'unconfirmed');
  for (let i = 0; i < 5; i++) history.record('jo', randomUUID(), 1, 'cut.approved');
  await history.tick();
  assert.equal(sent.length, 8);
  await history.tick();
  assert.equal(sent.length, 9);
});

test('event waits across restart, checks actual clips, snapshots the audience and revokes independently', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-event-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  let calls = 0;
  const attempts: {key:string;body:string}[] = [];
  const open = () =>
    createWorkspaces(root, origin, undefined, undefined, undefined, {
      provider: 'event-provider',
      model: 'test',
      mode: 'relay',
      async relay(signals) {
        calls++;
        assert.equal(signals.intent, 'neutral');
        assert.equal(JSON.stringify(signals).includes('sketch'), false);
        return 'whole';
      },
    },undefined,undefined,undefined,{audit:{key:randomUUID(),organization:'org_private',send:async (url,init)=>{
      assert.equal(String(url),'https://api.workos.com/audit_logs/events');
      attempts.push({key:new Headers(init!.headers).get('idempotency-key')!,body:String(init!.body)});
      return new Response(null,{status:attempts.length===1 ? 503 : 204});
    }}});
  let service = open();
  server.on('request', service.app);
  t.after(async () => {
    server.close();
    await service.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  async function account(username: string) {
    const response = await fetch(origin + '/api/register', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: username, username, password: randomUUID() }),
    });
    assert.equal(response.status, 200);
    const auth = {
      Origin: origin,
      Cookie: response.headers.get('set-cookie')!.split(';')[0]!,
      'X-CSRF-Token': ((await response.json()) as { csrfToken: string }).csrfToken,
    };
    async function call(body?: unknown, url = '') {
      return fetch(origin + '/api/events' + url, {
        headers: { ...auth, 'Content-Type': 'application/json' },
        ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
      });
    }
    async function api(body?: unknown, status = 200) {
      const r = await call(body);
      const s = await r.text();
      assert.equal(r.status, status, s);
      return JSON.parse(s) as EventHome;
    }
    async function read() {
      return (await api()).events[0]!;
    }
    async function waitFor(fn: (g: EventHome['events'][number]) => boolean) {
      for (let i = 0; i < 120; i++) {
        const g = await read();
        if (fn(g)) return g;
        await delay(150);
      }
      throw Error('Event job did not finish');
    }
    async function upload(alias: string) {
      const r = await fetch(origin + '/api/recordings', {
        method: 'POST',
        headers: {
          ...auth,
          'Content-Type': 'video/mp4',
          'Idempotency-Key': randomUUID(),
          'X-Perspective-Label': alias,
        },
        body: fs.readFileSync('fixtures/cleared/' + alias + '.mp4'),
      });
      assert.equal(r.status, 201);
      return ((await r.json()) as { recordingId: string }).recordingId;
    }
    const join = (invite: string, status?: number) => api({ action: 'join', invite, consent: true }, status);
    return { api, call, read, waitFor, upload, join };
  }
  const a = await account('ev-alex'),
    b = await account('ev-jo'),
    c = await account('ev-kai'),
    d = await account('ev-tam');
  const name = 'December gathering';
  await a.api({ action: 'create', name, consent: false }, 400);
  const g = (await a.api({ action: 'create', name, consent: true })).events[0]!;
  const eventId = g.id;
  const first = (await a.api({ action: 'invite', eventId, revision: g.revision })).invite!;
  const invite = (await a.api({ action: 'invite', eventId, revision: (await a.read()).revision })).invite!;
  await b.join(first, 410);
  await b.api({ action: 'join', invite, consent: false }, 400);
  await b.join(invite);
  const recordingId = await a.upload('room-01');
  const request = {
    action: 'request',
    eventId,
    recordingId,
    instantMs: 11000,
    question: 'Who laughed at the sketch?',
    modelConsent: plannerConsentId('event-provider'),
  };
  const home = await a.api();
  assert.ok(!JSON.stringify(home).includes('event-provider'));
  await a.api({ ...request, modelConsent: 'event-provider' }, 403);
  await a.api({ ...request, modelConsent: undefined }, 403);
  assert.equal(calls, 0);
  await b.api(request, 400);
  await a.api(request);
  const miss = (await a.waitFor((g) => g.wishes[0]?.status === 'miss')).wishes[0]!;
  assert.ok(!JSON.stringify(miss).includes('event-provider'));
  await a.api({ action: 'keep', wishId: miss.id, revision: miss.revision });
  await a.waitFor((g) => g.wishes[0]?.status === 'waiting');
  server.off('request', service.app);
  await service.stop();
  service = open();
  server.on('request', service.app);
  await c.join(invite);
  await b.upload('seat-01');
  await c.upload('seat-01');
  const review = (await b.waitFor((v) => v.reviews.some((r) => r.origin === 'wish'))).reviews.find(
    (r) => r.origin === 'wish',
  )!;
  assert.ok(Math.abs(review.instantMs - 13000) < 100);
  const other = (await c.waitFor((v) => v.reviews.some((r) => r.origin === 'wish'))).reviews.find(
    (r) => r.origin === 'wish',
  )!;
  assert.equal(calls, 1, 'reuse the approved plan on restart and arrival');
  assert.equal((await a.read()).moments.length, 0);
  assert.equal((await a.read()).reviews.filter((r) => r.origin === 'wish').length, 0);
  assert.ok(!JSON.stringify(await b.read()).includes(request.question));
  assert.ok(!JSON.stringify(await a.read()).includes(review.recordingId));
  await c.api({ action: 'decline', clipId: other.id, revision: other.revision });
  const prepare = {
    action: 'prepare',
    clipId: review.id,
    revision: review.revision,
    startMs: 10000,
    endMs: 16000,
  };
  await c.api(prepare, 404);
  const ready = (await b.api(prepare)).events[0]!.reviews.find((r) => r.id === review.id)!;
  const url = (r: EventReview, type = 'preview') => '/' + r.id + '/' + type + '?revision=' + r.revision;
  const approve = {
    action: 'approve',
    clipId: ready.id,
    revision: ready.revision,
    eventRevision: (await b.read()).revision,
    confirmed: true,
    viewers: ['ev-alex'],
  };
  await b.api(approve, 409);
  assert.equal((await a.call(undefined, url(ready))).status, 404);
  const preview = await b.call(undefined, url(ready));
  assert.equal(preview.status, 200);
  const bytes = Buffer.from(await preview.arrayBuffer());
  assert.ok(bytes.length > 1000);
  await d.join(invite);
  await b.api(approve, 409);
  approve.eventRevision = (await b.read()).revision;
  await b.api(approve);
  assert.deepEqual((await a.api()).decisions,[]);
  assert.equal((await b.api()).decisions?.[0]?.action,'cut.approved');
  const angle = (await a.read()).moments.find((m) => m.origin === 'wish')!.angles[0]!;
  assert.equal(angle.durationMs, 6000);
  assert.equal((await c.read()).moments.length, 0);
  assert.equal((await d.read()).moments.length, 0);
  const play = {
    action: 'start',
    sequence: 1,
    playId: randomUUID(),
    grantAlias: angle.id,
    grantRevision: angle.revision,
  };
  const playPath = '/' + angle.id + '/playback';
  const media = '/' + angle.id + '/media?revision=' + angle.revision;
  assert.equal((await c.call(play, playPath)).status, 404);
  assert.equal((await a.call(undefined, media)).status, 404);
  assert.equal((await a.call(play, playPath)).status, 200);
  assert.deepEqual(Buffer.from(await (await a.call(undefined, media)).arrayBuffer()), bytes);
  await b.api({ action: 'revoke', clipId: angle.id, revision: angle.revision });
  assert.equal((await a.call(undefined, media)).status, 404);
  assert.equal((await a.call({ ...play, action: 'renew', sequence: 2 }, playPath)).status, 404);
  assert.equal((await a.call({ ...play, playId: randomUUID() }, playPath)).status, 404);
  for (const viewer of [a, c, d]) assert.deepEqual((await viewer.api()).decisions, []);
  assert.equal((await a.read()).moments.length, 0);
  for(let i=0;i<60 && attempts.length<3;i++) await delay(100);
  assert.equal(attempts.length,3);
  const keys=new Set(attempts.map(a=>a.key));
  assert.equal(keys.size,2);
  const approved=attempts.filter(a=>a.body.includes('cut.approved'));
  assert.equal(approved.length,2);
  assert.deepEqual(approved[0],approved[1]);
  const decisions = (await b.api()).decisions!;
  for (const {body} of attempts) {
    assert.doesNotMatch(body,/ev-|sketch|room-01|seat-01|December|@|https:|token|email|\d+\.\d+\.\d+\.\d+/i);
    const payload=JSON.parse(body);
    const decision = decisions.find(d => d.action === payload.event.action)!;
    assert.match(payload.event.actor.id, /^[a-f0-9-]{36}$/);
    assert.deepEqual(payload, {
      organization_id: 'org_private',
      event: {
        action: decision.action,
        occurred_at: new Date(decision.occurred).toISOString(),
        actor: { type: 'owner', id: payload.event.actor.id },
        targets: [{ type: 'cut', id: angle.id }],
        metadata: { revision: decision.revision },
        context: { location: 'Countershot account service' },
      },
    });
  }
  assert.deepEqual(decisions.map(d=>[d.action,d.delivery]),
    [['cut.revoked','delivered'],['cut.approved','delivered']]);
  await b.api({ action: 'leave', eventId, revision: (await b.read()).revision });
  assert.equal((await b.api()).events.length, 0);
  await a.api({ action: 'leave', eventId, revision: (await a.read()).revision });
  assert.equal((await c.api()).events.length, 0);
});

test('proactive zero-wish event discovery handles join, late arrival, deduplication, declines, revocation and incomplete scope', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-event-auto-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const wakeToken = randomUUID() + randomUUID();
  let plannerCalls = 0;
  const open = (scheduled = false) =>
    createWorkspaces(
      root,
      origin,
      undefined,
      undefined,
      undefined,
      {
        provider: 'event-provider',
        model: 'test',
        mode: 'relay',
        async relay() {
          plannerCalls++;
          throw Error('Automatic discovery must never call the planner');
        },
      },
      undefined,
      undefined,
      scheduled ? wakeToken : undefined,
    );
  let service = open(false);
  server.on('request', service.app);
  t.after(async () => {
    server.close();
    await service.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  async function account(username: string) {
    const response = await fetch(origin + '/api/register', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: username, username, password: randomUUID() }),
    });
    assert.equal(response.status, 200);
    const auth = {
      Origin: origin,
      Cookie: response.headers.get('set-cookie')!.split(';')[0]!,
      'X-CSRF-Token': ((await response.json()) as { csrfToken: string }).csrfToken,
    };
    const call = (body?: unknown, url = '') =>
      fetch(origin + '/api/events' + url, {
        headers: { ...auth, 'Content-Type': 'application/json' },
        ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
      });
    const api = async (body?: unknown, status = 200) => {
      const r = await call(body);
      const s = await r.text();
      assert.equal(r.status, status, s);
      return JSON.parse(s) as EventHome;
    };
    const read = async () => (await api()).events[0]!;
    const waitFor = async (fn: (g: EventHome['events'][number]) => boolean) => {
      for (let i = 0; i < 120; i++) {
        const g = await read();
        if (fn(g)) return g;
        await delay(150);
      }
      throw Error('Automatic discovery did not settle');
    };
    const upload = async (alias: string) => {
      const r = await fetch(origin + '/api/recordings', {
        method: 'POST',
        headers: {
          ...auth,
          'Content-Type': 'video/mp4',
          'Idempotency-Key': randomUUID(),
          'X-Perspective-Label': alias,
        },
        body: fs.readFileSync('fixtures/cleared/' + alias + '.mp4'),
      });
      assert.equal(r.status, 201);
      return ((await r.json()) as { recordingId: string }).recordingId;
    };
    return { api, call, read, waitFor, upload };
  }

  const alex = await account('auto-alex');
  const jo = await account('auto-jo');
  const kai = await account('auto-kai');
  const late = await account('auto-late');
  const outsider = await account('auto-out');

  // Alex uploads before creating the event; Jo uploads before joining. Zero wishes.
  await alex.upload('room-01');
  await jo.upload('seat-01');
  const created = (await alex.api({ action: 'create', name: 'Birthday table', consent: true })).events[0]!;
  const eventId = created.id;
  const invite = (await alex.api({ action: 'invite', eventId, revision: created.revision })).invite!;
  await jo.api({ action: 'join', invite, consent: true });

  // Automatic discovery triggers on join with zero wishes and zero planner calls.
  const alexAuto = (
    await alex.waitFor((g) => g.reviews.some((r) => r.origin === 'discovery'))
  ).reviews.find((r) => r.origin === 'discovery')!;
  const joAuto = (
    await jo.waitFor((g) => g.reviews.some((r) => r.origin === 'discovery'))
  ).reviews.find((r) => r.origin === 'discovery')!;
  assert.equal((await alex.read()).wishes.length, 0);
  assert.equal((await jo.read()).wishes.length, 0);
  assert.equal(plannerCalls, 0);
  assert.equal(alexAuto.requester, undefined);
  assert.equal(joAuto.requester, undefined);
  assert.equal(alexAuto.momentId, joAuto.momentId);
  assert.ok(!JSON.stringify(await alex.read()).includes(joAuto.recordingId));
  assert.ok(!JSON.stringify(await jo.read()).includes(alexAuto.recordingId));

  const countBefore = (await alex.read()).reviews.length;

  // Third member arrives later after uploading a matching take -> joins the same auto parent.
  await kai.api({ action: 'join', invite, consent: true });
  await kai.upload('seat-01');
  const kaiAuto = (
    await kai.waitFor((g) => g.reviews.some((r) => r.origin === 'discovery'))
  ).reviews.find((r) => r.origin === 'discovery')!;
  assert.equal(kaiAuto.momentId, alexAuto.momentId);
  assert.equal((await alex.read()).reviews.length, countBefore, 'no duplicate auto review for Alex');
  assert.equal((await jo.read()).reviews.length, countBefore, 'no duplicate auto review for Jo');

  // Kai declines -> decline stays suppressed across restart and scheduled wake.
  await kai.api({ action: 'decline', clipId: kaiAuto.id, revision: kaiAuto.revision });
  server.off('request', service.app);
  await service.stop();
  service = open(true);
  server.on('request', service.app);
  const db = new DatabaseSync(path.join(root, 'accounts.sqlite'));
  try {
    db.prepare("UPDATE event_scans SET due=0,corpus='',status='scanning' WHERE event=?").run(eventId);
  } finally {
    db.close();
  }
  const wakeRes = await fetch(origin + '/internal/reconcile', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + wakeToken, 'content-type': 'application/json' },
    body: JSON.stringify({ runId: randomUUID(), limit: 12 }),
  });
  assert.equal(wakeRes.status, 200);
  assert.equal((await kai.read()).reviews.length, 0, 'declined discovery must stay suppressed');
  assert.equal((await alex.read()).reviews.length, countBefore);
  assert.equal((await jo.read()).reviews.length, countBefore);
  assert.equal(plannerCalls, 0);

  // Owner-only previews, stale eventRevision check on late joiner, and independent revocation.
  const alexStart = Math.max(alexAuto.minMs, alexAuto.instantMs - 1000);
  const alexEnd = Math.min(alexAuto.maxMs, alexAuto.instantMs + 1000);
  const joStart = Math.max(joAuto.minMs, joAuto.instantMs - 1000);
  const joEnd = Math.min(joAuto.maxMs, joAuto.instantMs + 1000);
  const alexReady = (
    await alex.api({
      action: 'prepare',
      clipId: alexAuto.id,
      revision: alexAuto.revision,
      startMs: alexStart,
      endMs: alexEnd,
    })
  ).events[0]!.reviews.find((r) => r.id === alexAuto.id)!;
  const joReady = (
    await jo.api({
      action: 'prepare',
      clipId: joAuto.id,
      revision: joAuto.revision,
      startMs: joStart,
      endMs: joEnd,
    })
  ).events[0]!.reviews.find((r) => r.id === joAuto.id)!;
  const previewPath = (r: EventReview) => '/' + r.id + '/preview?revision=' + r.revision;
  assert.equal((await jo.call(undefined, previewPath(alexReady))).status, 404);
  assert.equal((await outsider.call(undefined, previewPath(alexReady))).status, 404);
  assert.equal((await alex.call(undefined, previewPath(alexReady))).status, 200);
  assert.equal((await jo.call(undefined, previewPath(joReady))).status, 200);

  const staleRev = (await alex.read()).revision;
  await late.api({ action: 'join', invite, consent: true });
  await alex.api(
    {
      action: 'approve',
      clipId: alexReady.id,
      revision: alexReady.revision,
      eventRevision: staleRev,
      confirmed: true,
      viewers: ['auto-jo'],
    },
    409,
  );
  await alex.api({
    action: 'approve',
    clipId: alexReady.id,
    revision: alexReady.revision,
    eventRevision: (await alex.read()).revision,
    confirmed: true,
    viewers: ['auto-jo'],
  });
  await jo.api({
    action: 'approve',
    clipId: joReady.id,
    revision: joReady.revision,
    eventRevision: (await jo.read()).revision,
    confirmed: true,
    viewers: ['auto-alex'],
  });

  // Late joiner and declining member see zero approved moments.
  assert.equal((await late.read()).moments.length, 0);
  assert.equal((await kai.read()).moments.length, 0);
  const alexShared = (await jo.read()).moments[0]!.angles.find((a) => a.owner.username === 'auto-alex')!;
  const joShared = (await alex.read()).moments[0]!.angles.find((a) => a.owner.username === 'auto-jo')!;
  assert.equal((await alex.read()).moments[0]!.origin, 'discovery');
  const startPlay = (a: { id: string; revision: number }) => ({
    action: 'start',
    sequence: 1,
    playId: randomUUID(),
    grantAlias: a.id,
    grantRevision: a.revision,
  });
  assert.equal((await late.call(startPlay(alexShared), '/' + alexShared.id + '/playback')).status, 404);
  assert.equal((await late.call(undefined, '/' + alexShared.id + '/media?revision=' + alexShared.revision)).status, 404);
  assert.equal((await jo.call(startPlay(alexShared), '/' + alexShared.id + '/playback')).status, 200);
  assert.equal((await alex.call(startPlay(joShared), '/' + joShared.id + '/playback')).status, 200);

  // Revoking Alex's angle stops Jo immediately while Alex can still play Jo's angle.
  await alex.api({ action: 'revoke', clipId: alexShared.id, revision: alexShared.revision });
  assert.equal((await jo.call(undefined, '/' + alexShared.id + '/media?revision=' + alexShared.revision)).status, 404);
  assert.equal((await alex.call(undefined, '/' + joShared.id + '/media?revision=' + joShared.revision)).status, 200);
  assert.equal(
    (await jo.read()).moments.flatMap((m) => m.angles).some((a) => a.owner.username === 'auto-alex'),
    false,
  );
  assert.equal(
    (await alex.read()).moments.flatMap((m) => m.angles).some((a) => a.owner.username === 'auto-jo'),
    true,
  );

  // Verify incomplete member scope marks event_scans incomplete without leaking identity or erasing reviews.
  const dbCheck = new DatabaseSync(path.join(root, 'accounts.sqlite'));
  try {
    dbCheck.exec(`
      CREATE TABLE IF NOT EXISTS box_sync(username TEXT PRIMARY KEY, due INTEGER);
      INSERT OR REPLACE INTO box_sync VALUES('auto-late', 0);
    `);
  } finally {
    dbCheck.close();
  }
  server.off('request', service.app);
  await service.stop();
  service = open(true);
  server.on('request', service.app);
  const dbScan = new DatabaseSync(path.join(root, 'accounts.sqlite'));
  try {
    dbScan.prepare("UPDATE event_scans SET due=0,corpus='',status='scanning' WHERE event=?").run(eventId);
  } finally {
    dbScan.close();
  }
  const incompleteWake = await fetch(origin + '/internal/reconcile', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + wakeToken, 'content-type': 'application/json' },
    body: JSON.stringify({ runId: randomUUID(), limit: 12 }),
  });
  assert.equal(incompleteWake.status, 200);
  const alexAfterIncomplete = await alex.read();
  assert.equal(alexAfterIncomplete.discoveryStatus, 'incomplete');
  assert.equal(alexAfterIncomplete.moments.length, 1);
  assert.equal(plannerCalls, 0);
});

test('authorized pages reject partial, forged and ambiguous evidence and veto a visual copy',async()=>{
  const {comparison,comparePage}=await import('../../server/personal-match.js');
  const points=Array.from({length:8},(_,i)=>({hash:i+50,tMs:i*500}));
  const video=(versionId:string,shade:number,sha256=versionId)=>({
    video:{versionId,recordingId:versionId,durationMs:40000,sha256} as import('../../server/store/pairs.js').RecordingVersionRecord,
    landmarks:points,pictures:new Uint8Array(2*40*144).fill(shade),
  });
  const source=video('source',20);
  const run=(...pool:ReturnType<typeof video>[])=>comparison(source,pool,
    {startMs:0,endMs:4000,instantMs:2000},points,id=>'opaque-'+id);
  assert.equal(run(video('duplicate',200,'source')).pages.length,0);
  const one=run(video('alternate',200));
  const pages=await Promise.all(one.pages.map(comparePage));
  assert.equal(pages.length,2);
  assert.equal(one.finish(pages,Date.now).status,'matched');
  assert.equal(one.finish(pages.slice(1),Date.now).status,'incomplete');
  const forged=structuredClone(pages);
  forged[0]!.results[0]!.candidateAlias='unknown';
  assert.equal(one.finish(forged,Date.now).status,'incomplete');
  const tied=run(video('alternate',200),video('rival',180));
  assert.equal(tied.finish(await Promise.all(tied.pages.map(comparePage)),Date.now).status,'ambiguous');
  const copy=run(video('reencoded',20));
  assert.equal(copy.finish(await Promise.all(copy.pages.map(comparePage)),Date.now).status,'copy');
});
