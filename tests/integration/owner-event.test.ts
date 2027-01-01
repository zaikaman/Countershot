import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer, request as post } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { plannerConsentId } from '../../server/agent/planner.js';
import { createWorkspaces } from '../../server/workspaces.js';
import type { EventHome } from '../../shared/events.js';
import type { Pilot } from '../../server/personal-agent/bindings.js';
import { install } from './owner-fixture.js';
import { testPlanner } from '../support/workspace-planner.js';

test('two packaged agents: wrong arrival, restart, real match, private review, guarded approval and withdrawal', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-event-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  let calls = 0;

  const open = (pilot?: Pilot) =>
    createWorkspaces(
      root,
      origin,
      undefined,
      undefined,
      undefined,
      {
        ...testPlanner,
        async relay(signals) {
          calls++;
          assert.equal(JSON.stringify(signals).includes('sketch'), false);
          assert.ok(signals.variation.lead);
          return 'lead';
        },
      },
      undefined,
      undefined,
      undefined,
      {},
      pilot,
    );
  let service = open();
  server.on('request', service.app);
  async function close() {
    server.off('request', service.app);
    await service.stop();
  }
  t.after(async () => {
    server.close();
    if (server.listenerCount('request')) await close();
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
      assert.equal(r.status, status);
      return JSON.parse(s) as EventHome;
    }
    async function read() {
      return (await api()).events[0]!;
    }
    const versions = new Map<string, string>();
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
      const { recordingId, versionId } = (await r.json()) as { recordingId: string; versionId: string };
      versions.set(recordingId, versionId);
      return recordingId;
    }
    async function remove(id: string) {
      const r = await fetch(origin + '/api/recordings/' + id, {
        method: 'DELETE', headers: { ...auth, 'If-Match': versions.get(id)! },
      });
      assert.equal(r.status, 204);
    }
    const join = (invite: string, status?: number) => api({ action: 'join', invite, consent: true }, status);
    return { api, call, read, upload, join, remove };
  }

  const a = await account('ev-alex'),
    b = await account('ev-jo'),
    c = await account('ev-kai');
  const g = (await a.api({ action: 'create', name: 'Test', consent: true })).events[0]!;
  const eventId = g.id;
  const invite = (await a.api({ action: 'invite', eventId, revision: g.revision })).invite!;
  await b.join(invite);
  const revision = (await a.read()).revision;
  await close();
  const agents = await install(root, origin, eventId, revision);
  let last = '';
  server.prependListener('request', (req) => {
    if (req.url !== '/internal/owner-agent/complete') return;
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      if (JSON.parse(data).role === 'contributor') last = data;
    });
  });
  const submit = (body: string, route = 'complete') =>
    new Promise<{ status: number; data: string }>((resolve, reject) => {
      const r = post(
        origin + '/internal/owner-agent/' + route,
        {
          method: 'POST',
          headers: {
            authorization: 'Bearer ' + agents.tokens[1],
            'content-type': 'application/json',
          },
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          res.on('end', () => resolve({ status: res.statusCode!, data }));
        },
      );
      r.on('error', reject);
      r.end(body);
    });
  const reopen = () => {
    service = open(agents.pilot);
    server.on('request', service.app);
  };
  reopen();
  const recordingId = await a.upload('room-01');
  const other = await a.upload('room-03');
  const request = {
    action: 'request',
    eventId,
    recordingId,
    instantMs: 8000,
    question: 'Before the sketch?',
    modelConsent: plannerConsentId(testPlanner.provider),
  };
  await a.api({ ...request, recordingId: other }, 409);
  const wrong = await b.upload('seat-02');
  await a.api(request);
  await a.api(request);
  assert.equal((await a.read()).wishes.length, 1);
  await a.api({ ...request, question: 'Not the reserved wish' }, 409);
  await agents.jo();
  assert.equal(calls, 0);
  const pid = await agents.alex();
  assert.equal(calls, 1);
  await close();
  reopen();
  assert.notEqual(pid, await agents.jo());
  assert.equal((await b.read()).reviews.length, 0);
  assert.equal((await a.read()).wishes[0]!.status, 'waiting');
  const db = new DatabaseSync(path.join(root, 'accounts.sqlite'), { readOnly: true });
  t.after(() => {
    if (db.isOpen) db.close();
  });
  const count = (table: string, where = '1') =>
    db.prepare('SELECT count(*) n FROM ' + table + ' WHERE ' + where).get()!.n;
  assert.equal(
    count('owner_work', "role='contributor' AND receipt IS NOT NULL"),
    2,
    'focused miss received a full retry',
  );
  assert.equal(count('event_scans'), 0);
  assert.equal(count('event_wishes', 'due IS NOT NULL'), 0);
  const wrongBatch = JSON.parse(last).batches[0];
  await b.upload('seat-01');
  await close();
  service = open();
  server.on('request', service.app);
  await assert.rejects(agents.jo());
  assert.equal((await b.read()).reviews.length, 0);
  await close();
  reopen();
  await agents.alex();
  const ask = () => submit(JSON.stringify({ version: 1, generation: 1, request: randomUUID() }), 'claim');
  const claim = JSON.parse((await ask()).data);
  const send = (parts: unknown[]) =>
    submit(JSON.stringify({ ...claim, effect: randomUUID(), batches: parts }));
  const stale = [0, 1].map(batchIndex => ({ ...wrongBatch, batchIndex, batchTotal: 2 }));
  assert.equal((await send([{ ...wrongBatch, batchTotal: 1 }])).status, 409);
  assert.equal((await send(stale)).status, 409, 'old job aliases cannot be reused');
  const page = () => submit(JSON.stringify({ ...claim, index: 0 }), 'page');
  assert.equal((await page()).status, 200);
  await b.remove(wrong);
  assert.equal((await page()).status, 409);
  assert.equal((await send(stale)).status, 409);
  assert.equal(count('event_clips'), 0);
  await b.upload('seat-02');
  await agents.alex();
  await agents.jo();
  await agents.jo();
  assert.equal(calls, 1);
  for (const role of ['requester', 'contributor'])
    assert.deepEqual(fs.readdirSync(path.join(root, role)).sort(), [
      'identity.json',
      'owner.mjs',
      'thresholds.json',
      'wake.json',
    ]);
  const original = last;
  const replay = await submit(original);
  assert.equal(replay.status, 200);
  assert.deepEqual(await submit(original), replay);
  const changed = JSON.parse(original);
  changed.batches[0].results[0].candidateAlias = 'a'.repeat(64);
  assert.equal((await submit(JSON.stringify(changed))).status, 409);
  assert.equal(count('event_clips'), 1);
  const review = (await b.read()).reviews[0]!;
  assert.equal(review.origin, 'wish');
  assert.ok(Math.abs(review.instantMs - 10000) < 100);
  assert.equal((await a.read()).moments.length, 0);
  assert.equal((await a.read()).reviews.length, 0);
  assert.ok(!JSON.stringify(await b.read()).includes(request.question));
  assert.ok(!JSON.stringify(await a.read()).includes(review.recordingId));
  const prepare = {
    action: 'prepare',
    clipId: review.id,
    revision: review.revision,
    startMs: review.minMs,
    endMs: review.maxMs,
  };
  await a.api(prepare, 404);
  const ready = (await b.api(prepare)).events[0]!.reviews[0]!;
  const approve = {
    action: 'approve',
    clipId: ready.id,
    revision: ready.revision,
    eventRevision: revision,
    confirmed: true,
    viewers: ['ev-alex'],
  };
  await b.api(approve, 409);
  const url = '/' + ready.id + '/preview?revision=' + ready.revision;
  assert.equal((await a.call(undefined, url)).status, 404);
  const preview = await b.call(undefined, url);
  assert.ok((await preview.arrayBuffer()).byteLength > 1000);
  await close();
  reopen();
  await b.api(approve, 409);
  assert.ok((await (await b.call(undefined, url)).arrayBuffer()).byteLength > 1000);
  await b.api(approve);
  const angle = (await a.read()).moments[0]!.angles[0]!;
  assert.equal(angle.durationMs, ready.endMs - ready.startMs);
  const play = {
    action: 'start',
    sequence: 1,
    playId: randomUUID(),
    grantAlias: angle.id,
    grantRevision: angle.revision,
  };
  const playPath = '/' + angle.id + '/playback';
  const media = '/' + angle.id + '/media?revision=' + angle.revision;
  const grant = await a.call(play, playPath);
  assert.equal(grant.status, 200);
  assert.ok(((await grant.json()) as { validForMs: number }).validForMs <= 2000);
  assert.equal((await a.call(undefined, media)).status, 200);
  await b.api({ action: 'revoke', clipId: angle.id, revision: angle.revision });
  assert.equal((await a.call(undefined, media)).status, 404);
  assert.equal((await a.call({ ...play, action: 'renew', sequence: 2 }, playPath)).status, 404);
  const w = (await a.read()).wishes[0]!;
  await a.api({ action: 'retry', wishId: w.id, revision: w.revision });
  await agents.alex();
  const batches = JSON.parse(original).batches;
  assert.equal(batches.length, 2);
  assert.equal((await ask()).status, 204, 'withdrawal ends peer transfers even on requester retry');
  assert.deepEqual(await submit(original), replay);
  assert.equal(count('owner_proposal'), 1);
  await b.remove(review.recordingId);
  await b.upload('seat-01');
  await agents.alex();
  assert.equal((await ask()).status, 204);
  assert.equal(count('event_clips'), 0);
  await c.join(invite);
  assert.equal((await send(batches)).status, 403);
  await assert.rejects(agents.jo());
  assert.equal((await c.read()).moments.length, 0);
  assert.equal(count('event_clips', "state!='declined'"), 0);
  assert.equal(count('event_wishes', "origin='auto'"), 0);
  db.close();
});
