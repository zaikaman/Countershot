import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { plannerConsentId } from '../../server/agent/planner.js';
import { createWorkspaces } from '../../server/workspaces.js';
import type { SoloResult, SoloState } from '../../shared/solo.js';
import type { SpeechStatus } from '../../shared/memory.js';
import { ownerScanReader, extractPcmWindow } from '../../server/media/audio.js';

test('automatic scans reuse one authorized recording and normalize overlapping slices independently', async () => {
  const file = path.resolve('fixtures/cleared/room-01.mp4');
  let enabled = true;
  const read = ownerScanReader(file, 20000, () => {
    if (!enabled) throw Error('Revoked');
  });
  const first = await read(file, 0, 8000);
  const middle = await read(file, 4000, 12000);
  const last = await read(file, 12000, 20000);
  for (const window of [first, middle, last]) {
    assert.equal(window.samples.length, window.sampleRateHz * 8);
    assert.equal(window.samples.buffer.byteLength, window.samples.byteLength);
    const single = await extractPcmWindow(file, window.startMs, window.endMs);
    let dot = 0, aa = 0, bb = 0;
    for (let i = 0; i < window.samples.length; i++) {
      const a = window.samples[i]!, b = single.samples[i]!;
      dot += a * b;
      aa += a * a;
      bb += b * b;
    }
    assert.ok(dot / Math.sqrt(aa * bb) > 0.999, 'Independent and batched windows should align');
  }
  first.samples.fill(0);
  assert.ok((await read(file, 0, 8000)).samples.some(Boolean));
  await assert.rejects(read('different.mp4', 0, 8000), /Changed scan source/);
  await assert.rejects(read(file, 0, 8001), /Unexpected scan window/);
  enabled = false;
  await assert.rejects(read(file, 4000, 12000), /Revoked/);
});
import { probeMediaFile } from '../../server/media/probe.js';
import { similarFrames } from '../../server/personal-match.js';

test('personal search survives restart, verifies an eight-second request and refuses mixed decoys', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-solo-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  let speechCalls = 0;
  let calls = 0,
    down = false;
  const open = () =>
    createWorkspaces(root, origin, undefined, undefined, undefined, {
      mode: 'relay',
      provider: 'solo-provider',
      model: 'test',
      async relay(signals) {
        calls++;
        if (down) throw Error('Down');
        assert.deepEqual(Object.keys(signals).sort(), ['intent', 'variation']);
        assert.doesNotMatch(JSON.stringify(signals), /privado/i);
        return calls === 2 ? 'lead' : 'whole';
      },
    }, undefined, undefined, undefined, {
      speech: {
        key: 'unit',
        seconds: 20,
        send: async () => {
          speechCalls++;
          const words = [0, 10.9].map(start => ({ word: 'privado', start, end: start + 0.3 }));
          return Response.json({ results: { channels: [
            { alternatives: [{ transcript: 'privado privado', words }] },
          ] } });
        },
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
    async function api<T = SoloState>(url = '', body?: unknown, status = 200) {
      const result = await fetch(origin + '/api/solo' + url, {
        headers: { ...auth, 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
        ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
      });
      const value = await result.text();
      assert.equal(result.status, status, value);
      return JSON.parse(value) as T;
    }
    async function recording(name: string, video = fs.readFileSync('fixtures/cleared/' + name + '.mp4')) {
      const result = await fetch(origin + '/api/recordings', {
        method: 'POST',
        headers: {
          ...auth,
          'Content-Type': 'video/mp4',
          'Idempotency-Key': randomUUID(),
          'X-Perspective-Label': name,
        },
        body: video,
      });
      const text = await result.text();
      assert.equal(result.status, 201, text);
      const item = JSON.parse(text) as { recordingId: string; versionId: string; visualOnly?: boolean; friends: string[] };
      if (name === 'silent') {
        assert.equal(item.visualOnly, true);
        assert.deepEqual(item.friends, []);
      }
      return item;
    }
    async function upload(name: string, video?: Buffer<ArrayBuffer>) {
      return (await recording(name, video)).recordingId;
    }
    async function prepared(count: number) {
      for (let i = 0; i < 300; i++) {
        const data = await api();
        if (data.indexed === count && data.status === 'ready') return data;
        if (data.status === 'interrupted') assert.fail('Index interrupted');
        await delay(400);
      }
      assert.fail('Index did not finish');
    }
    return { api, upload, recording, prepared };
  }
  const { api, upload, recording, prepared } = await account('solo-one');
  const other = await account('solo-two');
  assert.equal((await api()).enabled, false);
  const { recordingId: sourceId, versionId } = await recording('room-01');
  const pathSpeech = '/memory/speech';
  const requestDraft = { versionId, revision: '', action: 'deepgram', language: 'es', phrase: '' };
  await other.api(pathSpeech, requestDraft, 409);
  assert.equal(speechCalls, 0);
  const draft = await api<SpeechStatus>(pathSpeech, requestDraft);
  const revision = draft.items[0]!.revision;
  const find = { ...requestDraft, action: 'find', revision, phrase: 'privado' };
  const { hits } = await api<{ hits: number[] }>(pathSpeech, find);
  assert.deepEqual(hits, [0, 10900]);
  const snapshot = await api();
  assert.deepEqual(snapshot.memory?.speech, draft);
  assert.doesNotMatch(JSON.stringify(snapshot), /privado/);
  assert.deepEqual(snapshot.wishes, []);
  assert.deepEqual((await other.api()).memory?.speech?.items, []);
  await other.api(pathSpeech, find, 409);
  await api(pathSpeech, { ...find, revision: '' }, 409);
  assert.equal(calls, 0);
  assert.equal(speechCalls, 1);
  const query = {
    sourceId,
    instantMs: hits[1]! + 100,
    question: 'Who laughed at the drawing?',
    modelConsent: plannerConsentId('solo-provider'),
  };
  assert.ok(!JSON.stringify(await api()).includes('solo-provider'));
  await api('/search', query, 403);
  await api('/settings', { enabled: true });
  await prepared(1);
  await other.api('/settings', { enabled: true });
  const silentFile = path.join(root, 'silent.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-i', 'fixtures/cleared/seat-01.mp4', '-map', '0:v:0', '-c:v', 'copy', '-an', silentFile]);
  const silent = fs.readFileSync(silentFile);
  const silentId = await other.upload('silent', silent);
  await other.api('/search', { ...query, sourceId: silentId }, 400);
  assert.equal((await other.api()).total, 0);
  assert.equal((await other.api()).indexed, 0);
  await upload('silent', silent);
  assert.equal((await prepared(1)).total, 1);
  await other.api('/search', query, 400);
  await api('/search', { ...query, modelConsent: 'solo-provider' }, 403);
  await api('/search', { ...query, modelConsent: undefined }, 403);
  await api('/search', { ...query, phrase: find.phrase }, 400);
  assert.equal(calls, 0);
  down = true;
  await api('/search', query, 503);
  assert.equal((await api()).wishes.length, 0);
  down = false;
  const miss = await api<SoloResult>('/search', query);
  assert.equal(miss.strategy, 'lead');
  assert.equal(miss.expanded, true);
  assert.equal(miss.status, 'miss');
  assert.ok(miss.wish);
  assert.equal(miss.wish.instantMs, 11000);
  assert.doesNotMatch(JSON.stringify(miss), /privado/);
  await api(pathSpeech, { ...requestDraft, revision, action: 'withdraw' });
  await api(pathSpeech, find, 409);
  const withdrawn = (await api()).memory!.speech!.items[0]!;
  assert.notEqual(withdrawn.revision, revision);
  assert.equal(withdrawn.state, 'off');
  assert.equal(speechCalls, 1);
  const url = '/wishes/' + miss.wish.id;
  const keep = { action: 'keep', deadlineAt: new Date(Date.now() + 3600000).toISOString() };
  await other.api(url, keep, 409);
  await api(url, keep);
  const cancelled = await api<SoloResult>('/search', { ...query, instantMs: 12000 });
  await api('/wishes/' + cancelled.wish!.id, keep);
  await api('/wishes/' + cancelled.wish!.id, { action: 'cancel' });
  server.off('request', service.app);
  await service.stop();
  service = open();
  server.on('request', service.app);
  assert.equal((await api()).wishes[0]?.status, 'waiting');
  const priorCalls = calls;
  const targetId = await upload('seat-01');
  const found = await prepared(2);
  assert.equal(found.wishes[0]?.plan?.strategy, 'lead');
  assert.equal(calls, priorCalls, 'replay the saved strategy without charging again');
  assert.equal(found.wishes.length, 1);
  assert.equal(found.wishes[0]?.id, miss.wish.id);
  assert.equal(found.wishes[0]?.match?.targetId, targetId);
  assert.equal(found.discoveries.length, 1);
  const overlap = found.discoveries[0]!;
  assert.equal(overlap.sourceId, sourceId);
  assert.equal(overlap.targetId, targetId);
  assert.ok(overlap.startMs <= 2100 && overlap.endMs >= 15900, JSON.stringify(overlap));
  assert.ok(overlap.endMs - overlap.startMs > 13000);
  assert.ok(found.wishes[0]!.match!.endMs - found.wishes[0]!.match!.startMs <= 8000);
  for (const name of ['room-02', 'room-03', 'seat-02']) await upload(name);
  await prepared(5);
  const result = await api<SoloResult>('/search', query);
  assert.equal(result.status, 'matched');
  assert.ok(result.match);
  assert.equal(result.match.targetId, targetId);
  assert.equal(result.match.endMs - result.match.startMs, 8000);
  assert.ok(Math.abs(result.match.offsetMs - 2000) < 100);
  assert.equal(similarFrames(new Uint8Array(40 * 144), new Uint8Array(40 * 144).fill(3), result.match), true);
  assert.equal((await api<SoloResult>('/search', { ...query, instantMs: 10000 })).status, 'ambiguous');
  const otherId = await other.upload('room-01');
  for (const name of ['room-02', 'room-03', 'seat-02']) await other.upload(name);
  await other.prepared(4);
  const absent = await other.api<SoloResult>('/search', { ...query, sourceId: otherId });
  assert.equal(absent.status, 'ambiguous');
  assert.equal(absent.match, null);
  assert.equal(absent.wish, null);
  // A shorter edit arrived first. It cannot fulfil the wish or hide a later camera.
  const third = await account('solo-edit');
  const original = await third.upload('room-01');
  await third.api('/settings', { enabled: true });
  await third.prepared(1);
  const request = { ...query, sourceId: original };
  const pending = await third.api<SoloResult>('/search', request);
  await third.api('/wishes/' + pending.wish!.id, keep);
  const editFile = path.join(root, 'shorter.mp4');
  execFileSync('ffmpeg', [
    '-v', 'error', '-ss', '2', '-i', 'fixtures/cleared/room-01.mp4', '-t', '16', '-map', '0:v:0',
    '-map', '0:a:0', '-map_metadata', '-1', '-vf', 'scale=264:216', '-c:v', 'libx264', '-threads', '1',
    '-preset', 'fast', '-crf', '24', '-c:a', 'aac', '-b:a', '96k', editFile,
  ]);
  // No invitation, saved search, provider plan or upload-time assumption.
  const auto = await account('auto-only');
  const callsBefore = calls;
  const dated = path.join(root, 'dated.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-i', 'fixtures/cleared/room-01.mp4', '-c', 'copy',
    '-metadata', 'creation_time=2023-05-01T10:00:02Z', dated]);
  const initial = await auto.upload('dated', fs.readFileSync(dated));
  await auto.upload('shorter', fs.readFileSync(editFile));
  await auto.upload('silent', silent);
  const datedSecond = path.join(root, 'dated-second.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-i', 'fixtures/cleared/seat-01.mp4', '-c', 'copy',
    '-metadata', 'creation_time=2023-05-01T10:00:00Z', datedSecond]);
  const second = await auto.upload('other camera', fs.readFileSync(datedSecond));
  await auto.api('/settings', { enabled: true });
  const automatic = await auto.prepared(3);
  assert.deepEqual(automatic.wishes, []);
  assert.equal(automatic.discoveries.length, 1);
  assert.equal(automatic.discoveries[0]?.sourceId, initial);
  assert.equal(automatic.discoveries[0]?.targetId, second);
  assert.equal(automatic.discoveries[0]?.clocksAgree, true);
  assert.ok(!JSON.stringify(automatic).includes('2023-05-01'));
  await auto.upload('room-02');
  await auto.upload('seat-02');
  const incremental = await auto.prepared(5);
  assert.deepEqual(incremental.wishes, []);
  assert.ok(incremental.discoveries.some(m => m.sourceId === initial && m.clocksAgree));
  assert.ok(incremental.discoveries.some(m => m.sourceId !== initial && !m.clocksAgree));
  assert.equal(calls, callsBefore);
  const metadata = await probeMediaFile(dated, undefined, { allowSilentLibraryVideo: true });
  assert.equal(metadata.captureMs, Date.parse('2023-05-01T10:00:02Z'));
  assert.equal((await probeMediaFile(editFile, undefined, { allowSilentLibraryVideo: true })).captureMs, undefined);
  down = true;
  await auto.api('/search', { ...query, sourceId: initial }, 503);
  const overlapAfterFailure = (await auto.api()).discoveries[0]!;
  assert.deepEqual(overlapAfterFailure, incremental.discoveries[0]);
  await auto.api('/playback', {
    source: overlapAfterFailure.sourceVersionId, grantAlias: overlapAfterFailure.targetVersionId,
    grantRevision: 1, playId: randomUUID(), sequence: 1, action: 'start',
  });
  down = false;
  const edit = await third.upload('shorter', fs.readFileSync(editFile));
  const stillWaiting = await third.prepared(2);
  assert.deepEqual(stillWaiting.discoveries, []);
  assert.equal(stillWaiting.wishes[0]?.status, 'waiting');
  const same = await third.api<SoloResult>('/search', request);
  assert.equal(same.status, 'copy');
  assert.equal(same.wish, null);
  const beforeArrival = calls;
  const genuine = await third.upload('seat-01');
  const arrived = await third.prepared(3);
  assert.equal(calls, beforeArrival);
  assert.equal(arrived.wishes.length, 1);
  assert.equal(arrived.wishes[0]?.id, pending.wish!.id);
  assert.equal(arrived.wishes[0]?.match?.targetId, genuine);
  assert.equal(arrived.discoveries.length, 1);
  assert.equal(arrived.discoveries[0]?.sourceId, original);
  assert.equal(arrived.discoveries[0]?.targetId, genuine);
  for (const [sourceId, instantMs, expectedId, offset] of [
    [original, 11000, genuine, 2000],
    [edit, 9000, genuine, 4000],
    [genuine, 10000, original, -2000],
  ] as const) {
    const answer = await third.api<SoloResult>('/search', { ...request, sourceId, instantMs });
    assert.equal(answer.status, 'matched');
    assert.equal(answer.match?.sourceId, sourceId);
    assert.equal(answer.match?.targetId, expectedId);
    assert.ok(Math.abs(answer.match!.offsetMs - offset) < 100);
  }
  await api('/settings', { enabled: false });
  const off = await api();
  assert.equal(off.indexed, 0);
  assert.deepEqual(off.discoveries, []);
  assert.deepEqual(off.wishes, []);
});
