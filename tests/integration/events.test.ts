import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createWorkspaces } from '../../server/workspaces.js';
import type { EventHome, EventReview } from '../../shared/events.js';

test('event waits across restart, checks actual clips, snapshots the audience and revokes independently', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-event-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  let calls = 0;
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
    });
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
    modelConsent: 'event-provider',
  };
  await a.api({ ...request, modelConsent: undefined }, 403);
  assert.equal(calls, 0);
  await b.api(request, 400);
  await a.api(request);
  const miss = (await a.waitFor((g) => g.wishes[0]?.status === 'miss')).wishes[0]!;
  await a.api({ action: 'keep', wishId: miss.id, revision: miss.revision });
  await a.waitFor((g) => g.wishes[0]?.status === 'waiting');
  server.off('request', service.app);
  await service.stop();
  service = open();
  server.on('request', service.app);
  await c.join(invite);
  await b.upload('seat-01');
  await c.upload('seat-01');
  const review = (await b.waitFor((v) => v.reviews.length === 1)).reviews[0]!;
  assert.ok(Math.abs(review.instantMs - 13000) < 100);
  const other = (await c.waitFor((v) => v.reviews.length === 1)).reviews[0]!;
  assert.equal(calls, 1, 'reuse the approved plan on restart and arrival');
  assert.equal((await a.read()).moments.length, 0);
  assert.equal((await a.read()).reviews.length, 0);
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
  const ready = (await b.api(prepare)).events[0]!.reviews[0]!;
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
  const angle = (await a.read()).moments[0]!.angles[0]!;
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
  assert.equal((await a.read()).moments.length, 0);
  await b.api({ action: 'leave', eventId, revision: (await b.read()).revision });
  assert.equal((await b.api()).events.length, 0);
  await a.api({ action: 'leave', eventId, revision: (await a.read()).revision });
  assert.equal((await c.api()).events.length, 0);
});
