import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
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

test('event exports bind separate decisions to one private folder, exact bytes and a single dispatch', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-films-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const box = exportBox();
  const open = () => createWorkspaces(root, origin, undefined, undefined, box.config, testPlanner);
  let service = open();
  server.on('request', service.app);
  t.after(async () => {
    server.close();
    await service.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  async function account(username: string, clip: string) {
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
    const recordingId = ((await uploaded.json()) as { recordingId: string }).recordingId;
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
    b = await account('ownerjo', 'seat-01');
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
  const cut = await b.approve(10000, 16000, 'owneralex');
  const wish = (await a.read()).wishes[0]!;
  await a.event({ action: 'offer', wishId: wish.id, revision: wish.revision });
  const source = await a.approve(8000, 14000, 'ownerjo');
  const connection = (await (await b.call('box/connect', { grant: 'root_readonly' })).json()) as { url: string };
  const callback = (url: string) => 'callback?code=test&state=' + new URL(url).searchParams.get('state');
  assert.equal(new URL(connection.url).searchParams.get('scope'), 'root_readonly');
  await b.call('box/' + callback(connection.url), undefined, 303);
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
  await prepare(false, 409);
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
  await b.call('box/films/' + callback(second.url), undefined, 303);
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
  const { revision } = (await (await b.call('box')).json()) as { revision: string };
  await b.call('box/scope', { roots: ['0'], exclude: [], revision });
  const inventory = async () =>
    (await (await b.call('box')).json()) as { phase: string; imported: number; skipped: number };
  let state = await inventory();
  for (let i = 0; i < 60 && state.phase === 'checking'; i++) {
    await wait(120);
    state = await inventory();
  }
  assert.equal(state.phase, 'current');
  assert.equal(state.imported, 0);
  assert.equal(state.skipped, 2);
  assert.equal(box.flags.movedDownloads, 1);
  assert.deepEqual(fs.readdirSync(path.join(root, 'event-films')), []);
});
