import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { createServer } from 'node:http';
import { createWorkspaces } from '../../server/workspaces.js';
import { plannerConsentId } from '../../server/agent/planner.js';
import { testPlanner } from '../support/workspace-planner.js';
import { exportBox } from '../support/export-box.js';
import type { EventHome } from '../../shared/events.js';
import type { EventCopies, EventCopy } from '../../shared/event-films.js';
import { inspectFilm } from '../../server/media/keepsake.js';
import { nextWake } from '../../server/reconciliation.js';

test('scheduled Box arrival answers a saved wish and independently approved exports stay out of discovery', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-films-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const box = exportBox();
  const token = randomBytes(32).toString('hex');
  let now = nextWake(Date.now()) - 60000;
  t.mock.method(Date, 'now', () => now);
  const open = () => createWorkspaces(root, origin, undefined, undefined, box.config, testPlanner,
    undefined, undefined, token);
  const wake = async (runId = randomUUID()) => {
    const response = await fetch(origin + '/internal/reconcile', {
      method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ runId, limit: 12 }),
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const input = new Map<string, { bytes: Buffer; version: string }>();
  const downloadVersions: string[] = [];
  const request = box.config.request;
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  box.config.request = async (url, options) => {
    const path = new URL(String(url)).pathname;
    const entries = [...input].map(([id, { bytes, version }]) => ({
      id, file_version: { id: version }, type: 'file', name: 'Camera ' + id + '.mp4',
      parent: { id: '0' }, owned_by: { id: '101' }, item_status: 'active', is_externally_owned: false,
      size: bytes.length, sha1: createHash('sha1').update(bytes).digest('hex'),
    }));
    if (path === '/2.0/folders/0/items' && entries.length) {
      const listing = await (await request(url, options)).json() as { entries: unknown[] };
      return Response.json({ entries: [...listing.entries, ...entries], next_marker: null });
    }
    const entry = entries.find(e => path === '/2.0/files/' + e.id || path === '/2.0/files/' + e.id + '/content');
    if (entry) {
      if (!path.endsWith('/content')) return Response.json(entry);
      const version = new URL(String(url)).searchParams.get('version');
      assert.equal(version, entry.file_version.id);
      downloadVersions.push(version);
      return new Response(Buffer.from(input.get(entry.id)!.bytes));
    }
    if (path === '/api/2.0/files/content' && box.flags.dropped) {
      // The write reaches Box before its response is lost.
      try { return await request(url, options); } finally { await delayed; }
    }
    return request(url, options);
  };
  let service = open();
  server.on('request', service.app);
  t.after(async () => {
    server.close();
    await service.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  async function account(username: string, clip?: string) {
    const response = await fetch(origin + '/api/register', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, name: username, password: randomUUID() }),
    });
    const headers = {
      Origin: origin,
      Cookie: response.headers.get('set-cookie')!.split(';')[0]!,
      'X-CSRF-Token': ((await response.json()) as { csrfToken: string }).csrfToken,
    };
    async function call(route: string, body?: unknown, status = 200) {
      const r = await fetch(origin + '/api/' + route, {
        redirect: 'manual',
        headers: { ...headers, 'Content-Type': 'application/json' },
        ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
      });
      if (r.status !== status)
        assert.fail(
          route.split('?')[0] + ' ' + r.status + ' expected ' + status + ' ' + (await r.text()).slice(0, 230),
        );
      return r;
    }
    async function event(body?: unknown) {
      return (await (await call('events', body)).json()) as EventHome;
    }
    async function upload(clip: string) {
      const uploaded = await fetch(origin + '/api/recordings', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'video/mp4',
          'Idempotency-Key': randomUUID(),
          'X-Perspective-Label': clip,
        },
        body: fs.readFileSync('fixtures/cleared/' + clip + '.mp4'),
      });
      assert.equal(uploaded.status, 201);
      return ((await uploaded.json()) as { recordingId: string }).recordingId;
    }
    const recordingId = clip ? await upload(clip) : undefined;
    const read = async () => (await event()).events[0]!;
    async function approve(startMs: number, endMs: number, viewer: string) {
      let r = (await read()).reviews.find((x) => x.origin === 'wish');
      for (let i = 0; !r && i < 120; i++) {
        await wait(150);
        r = (await read()).reviews.find((x) => x.origin === 'wish');
      }
      assert.ok(r);
      const g = (await event({ action: 'prepare', clipId: r.id, revision: r.revision, startMs, endMs }))
        .events[0]!;
      const cut = g.reviews.find((x) => x.id === r!.id)!;
      const bytes = Buffer.from(
        await (await call('events/' + r.id + '/preview?revision=' + cut.revision)).arrayBuffer(),
      );
      const result = (
        await event({
          action: 'approve',
          clipId: r.id,
          revision: cut.revision,
          eventRevision: g.revision,
          confirmed: true,
          viewers: [viewer],
        })
      ).events[0]!;
      return { ...result.reviews.find((x) => x.id === r!.id)!, bytes };
    }
    async function decision(r: EventCopy, action: string, status = 200) {
      return (
        await call(
          'box/films/' + r.id + '/decision',
          { action, confirmed: true, revision: r.revision },
          status,
        )
      ).json() as Promise<{ url: string }>;
    }
    async function preview(r: EventCopy, status = 200) {
      const response = await call('box/films/' + r.id + '/preview?revision=' + r.revision, undefined, status);
      return Buffer.from(await response.arrayBuffer());
    }
    return { call, event, read, approve, decision, preview, recordingId };
  }
  const a = await account('owneralex', 'room-01'),
    b = await account('ownerjo');
  const connection = (await (await b.call('box/connect', { grant: 'root_readonly' })).json()) as { url: string };
  const callback = (url: string) => 'callback?code=test&state=' + new URL(url).searchParams.get('state');
  assert.equal(new URL(connection.url).searchParams.get('scope'), 'root_readonly');
  await b.call('box/' + callback(connection.url), undefined, 303);
  const inventory = async () => (await b.call('box')).json() as Promise<{
    phase: string; revision: string; imported: number; skipped: number; exports: number;
  }>;
  const settled = async () => {
    for (let i = 0; i < 120; i++) {
      const state = await inventory();
      if (state.phase === 'current') return state;
      await wait(50);
    }
    assert.fail('Expected a complete Box inventory');
  };
  await b.call('box/scope', { roots: ['0'], exclude: [], revision: (await inventory()).revision });
  const { revision, imported } = await settled();
  assert.equal(imported, 0);
  const g = (await a.event({ action: 'create', name: 'Monday', consent: true })).events[0]!;
  const eventId = g.id;
  const invite = (await a.event({ action: 'invite', eventId, revision: g.revision })).invite!;
  await b.event({ action: 'join', invite, consent: true });
  await a.event({
    action: 'request',
    recordingId: a.recordingId,
    eventId,
    instantMs: 11000,
    question: 'Drawing',
    modelConsent: plannerConsentId(testPlanner.provider),
  });
  const waitForWish = async (status: string) => {
    for (let i = 0; i < 120; i++) {
      const w = (await a.read()).wishes[0]!;
      if (w.status === status) return w;
      await wait(100);
    }
    assert.fail('Expected wish ' + status);
  };
  const miss = await waitForWish('miss');
  await a.event({ action: 'keep', wishId: miss.id, revision: miss.revision });
  await waitForWish('waiting');
  assert.deepEqual((await b.read()).reviews, []);
  // No browser traffic between saving the wish and scheduled completion.
  server.off('request', service.app);
  await service.stop();
  input.set('42', { bytes: fs.readFileSync('fixtures/cleared/seat-01.mp4'), version: '420' });
  now = nextWake(now);
  service = open();
  server.on('request', service.app);
  const run = randomUUID();
  assert.deepEqual(await wake(run), await wake(run));
  await wake();
  const proposals = (await b.read()).reviews;
  const forWish = proposals.filter(r => r.momentId === miss.id);
  assert.equal(forWish.length, 1);
  assert.equal(forWish[0]!.state, 'pending');
  assert.deepEqual(forWish[0]!.viewers, []);
  const returned = await a.read();
  assert.ok(returned.wishes[0]!.history.some(h => h.trigger === 'scheduled'));
  assert.equal(returned.moments.length, 0);
  assert.equal((await inventory()).imported, 1);
  assert.deepEqual(downloadVersions, ['420']);
  const cut = await b.approve(10000, 16000, 'owneralex');
  const wish = (await a.read()).wishes[0]!;
  await a.event({ action: 'offer', wishId: wish.id, revision: wish.revision });
  const source = await a.approve(8000, 14000, 'ownerjo');
  const list = async () =>
    ((await (await b.call('box/films/?event=' + eventId)).json()) as EventCopies).items;
  const latest = async () => (await list())[0]!;
  const prepare = async (both: boolean, status = 200) =>
    (
      await b.call(
        'box/films/prepare',
        {
          clip: cut.id,
          revision: cut.revision,
          other: both ? source.id : null,
          otherRevision: both ? source.revision : null,
          confirmed: true,
        },
        status,
      )
    ).json() as Promise<EventCopy>;
  box.flags.shared = true;
  const shared = (await a.read()).moments;
  assert.ok(shared.length);
  await prepare(false, 409);
  assert.deepEqual((await a.read()).moments, shared);
  box.flags.shared = false;
  const own = await prepare(false);
  await a.preview(own, 409);
  await b.decision(own, 'save', 409);
  assert.deepEqual(await b.preview(own), cut.bytes);
  const first = await b.decision(own, 'save');
  assert.equal(new URL(first.url).searchParams.get('scope'), 'root_readwrite');
  box.flags.wrong = true;
  await b.call('box/films/' + callback(first.url), undefined, 303);
  assert.equal(box.flags.uploads, 0);
  box.flags.wrong = false;
  const fresh = await latest();
  assert.equal(fresh.state, 'owner');
  await b.preview(fresh);
  const second = await b.decision(fresh, 'save');
  box.flags.dropped = true;
  box.flags.corrupt = true;
  const sending = b.call('box/films/' + callback(second.url), undefined, 303);
  const checkCopy = async () => {
    await b.call('box/check', { revision });
    const state = await settled();
    assert.equal(state.imported, 1);
    assert.equal(state.exports, 1);
    assert.equal(state.skipped, 1);
    assert.deepEqual((await b.read()).reviews.map(r => r.id), proposals.map(r => r.id));
  };
  try {
    for (let i = 0; !box.files.size && i < 100; i++) await wait(50);
    assert.equal((await latest()).state, 'checking');
    input.set('43', { bytes: [...box.files.values()][0]!, version: '430' });
    await checkCopy();
    await checkCopy();
    assert.deepEqual(downloadVersions, ['420', '430']);
  } finally {
    release();
    await sending;
  }
  assert.equal((await latest()).state, 'checking');
  assert.equal(box.flags.uploads, 1);
  await b.call('box/films/' + callback(second.url), undefined, 303);
  assert.equal(box.flags.uploads, 1);
  server.off('request', service.app);
  await service.stop();
  service = open();
  server.on('request', service.app);
  box.flags.corrupt = false;
  await b.decision(await latest(), 'check');
  assert.equal((await latest()).state, 'verified');
  input.get('43')!.version = '431';
  await checkCopy();
  await wake();
  assert.deepEqual((await b.read()).reviews.map(r => r.id), proposals.map(r => r.id));
  assert.deepEqual(downloadVersions, ['420', '430', '431']);
  assert.equal(box.flags.uploads, 1);
  assert.deepEqual([...box.files.values()][0], cut.bytes);
  await prepare(false, 409);
  const cancelled = await prepare(true);
  await b.preview(cancelled, 409);
  await a.decision(cancelled, 'cancel');
  await a.preview(cancelled, 409);
  assert.equal((await b.read()).moments[0]?.angles.length, 2);
  const joint = await prepare(true);
  const film = await a.preview(joint);
  await a.decision(joint, 'approve');
  await a.decision(joint, 'approve', 409);
  const authorized = await latest();
  assert.deepEqual(await b.preview(authorized), film);
  const grant = await b.decision(authorized, 'save');
  box.flags.shared = true;
  await b.call('box/films/' + callback(grant.url), undefined, 303);
  assert.equal(box.flags.uploads, 1);
  box.flags.shared = false;
  const again = await latest();
  await b.preview(again);
  const finish = await b.decision(again, 'save');
  box.flags.dropped = false;
  box.flags.revokeFailure = true;
  await b.call('box/films/' + callback(finish.url), undefined, 303);
  assert.equal((await latest()).state, 'verified');
  assert.equal((await latest()).warning, true);
  assert.equal(box.flags.uploads, 2);
  assert.equal(box.flags.revoked, 4);
  assert.deepEqual([...box.files.values()][1], film);
  const output = path.join(root, 'combined.mp4');
  fs.writeFileSync(output, film);
  await inspectFilm(output, joint.duration, AbortSignal.timeout(20000));
  assert.ok(joint.duration <= 6000 && joint.duration >= 5800);
  await b.event({ action: 'revoke', clipId: cut.id, revision: cut.revision });
  await b.event({ action: 'leave', eventId, revision: (await b.read()).revision });
  const history = (await (await b.call('box/films/history')).json()) as { items: Record<string, unknown>[] };
  assert.equal(history.items.length, 2);
  assert.equal(history.items.filter((h) => h.combined && h.warning).length, 1);
  assert.ok(!JSON.stringify(history).includes('owneralex'));
  assert.deepEqual(await (await a.call('box/films/history')).json(), { items: [] });
  await b.preview(authorized, 409);
  // One saved file moves out of the excluded folder, and someone copies
  // the second under a new file ID and title. Neither can enter discovery.
  box.flags.moved = true;
  input.clear();
  await b.call('box/check', { revision });
  const state = await settled();
  assert.equal(state.imported, 0);
  assert.equal(state.skipped, 2);
  assert.equal(state.exports, 2);
  assert.equal(box.flags.movedDownloads, 1);
  assert.deepEqual(fs.readdirSync(path.join(root, 'event-films')), []);
});
