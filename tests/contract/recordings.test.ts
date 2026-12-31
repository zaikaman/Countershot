import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { startTestCluster, type TestCluster } from '../support/cluster.js';
import { cachedSyntheticMp4 } from '../support/release.js';

async function login(baseUrl: string, username: string, password: string) {
  const res = await fetch(`${baseUrl}/api/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: baseUrl },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(res.status, 200);
  return {
    cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '',
    csrf: ((await res.json()) as { csrfToken: string }).csrfToken,
  };
}

describe('US1 recordings, streaming import, byte ranges and captions (T051)', () => {
  let tmpBase: string;
  let validMp4: Buffer;
  let validMp4Sha: string;
  let cluster: TestCluster;
  let authA: { cookie: string; csrf: string };
  let authB: { cookie: string; csrf: string };

  before(async () => {
    tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-rec-'));
    const mp4Path = path.join(tmpBase, 'sample.mp4');
    cachedSyntheticMp4({ kind: 'contract-rec-sample' }, mp4Path, (out) => {
      execFileSync('ffmpeg', [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-f', 'lavfi', '-i', 'testsrc=duration=3:size=160x120:rate=15',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
        '-c:a', 'aac', '-ar', '48000', '-ac', '1',
        out,
      ]);
    });
    validMp4 = fs.readFileSync(mp4Path);
    validMp4Sha = crypto.createHash('sha256').update(validMp4).digest('hex');
    cluster = await startTestCluster({ dataRoot: tmpBase });
    authA = await login(cluster.aUrl, cluster.users.a.username, cluster.users.a.password);
    authB = await login(cluster.bUrl, cluster.users.b.username, cluster.users.b.password);
  });

  after(async () => {
    await cluster.stop();
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  it('imports MP4 preserving exact bytes, serves HEAD/206/416 post-auth, denies cross-owner and guards invalid replacements', async () => {
    const upload = await fetch(`${cluster.aUrl}/api/recordings`, {
      method: 'POST',
      headers: {
        'content-type': 'video/mp4',
        origin: cluster.aUrl,
        cookie: authA.cookie,
        'x-csrf-token': authA.csrf,
        'idempotency-key': 'rec-a-1',
        'x-collection-alias': 'alex-local',
        'x-perspective-label': "Alex's camera",
      },
      body: new Uint8Array(validMp4),
    });
    assert.equal(upload.status, 201);
    const upBody = (await upload.json()) as { recordingId: string; versionId: string; sha256: string; durationMs: number };
    assert.equal(upBody.sha256, validMp4Sha);
    assert.ok(upBody.durationMs >= 2900);

    const replay = (label: string) => fetch(`${cluster.aUrl}/api/recordings`, {
      method: 'POST',
      headers: { 'content-type': 'video/mp4', origin: cluster.aUrl, cookie: authA.cookie,
        'x-csrf-token': authA.csrf, 'idempotency-key': 'rec-a-1',
        'x-collection-alias': 'alex-local', 'x-perspective-label': label },
      body: new Uint8Array(validMp4),
    });
    assert.equal((await replay('different')).status, 409);
    const same = await replay("Alex's camera");
    assert.equal(same.status, 201);
    assert.equal(same.headers.get('etag'), `"${upBody.versionId}"`);
    assert.equal(fs.readdirSync(path.join(tmpBase, 'a', 'media')).length, 1);

    // Owner B cannot read A's original and gets no content-length metadata.
    const crossHead = await fetch(`${cluster.bUrl}/api/recordings/${upBody.recordingId}/media`, {
      method: 'HEAD',
      headers: { cookie: authB.cookie },
    });
    assert.equal(crossHead.status, 404);
    assert.equal(crossHead.headers.get('content-length'), '0');

    // Authorized HEAD, single range 206 and invalid range 416.
    const head = await fetch(`${cluster.aUrl}/api/recordings/${upBody.recordingId}/media`, {
      method: 'HEAD',
      headers: { cookie: authA.cookie },
    });
    assert.equal(head.status, 200);
    assert.equal(Number(head.headers.get('content-length')), validMp4.length);

    const rangeOk = await fetch(`${cluster.aUrl}/api/recordings/${upBody.recordingId}/media`, {
      headers: { cookie: authA.cookie, range: 'bytes=0-99' },
    });
    assert.equal(rangeOk.status, 206);
    assert.equal((await rangeOk.arrayBuffer()).byteLength, 100);

    const rangeBad = await fetch(`${cluster.aUrl}/api/recordings/${upBody.recordingId}/media`, {
      headers: { cookie: authA.cookie, range: `bytes=${validMp4.length + 50}-` },
    });
    assert.equal(rangeBad.status, 416);

    // Invalid replacement leaves previous version intact.
    const badReplace = await fetch(`${cluster.aUrl}/api/recordings`, {
      method: 'POST',
      headers: {
        'content-type': 'video/mp4',
        origin: cluster.aUrl,
        cookie: authA.cookie,
        'x-csrf-token': authA.csrf,
        'idempotency-key': 'rec-a-bad-rep',
        'x-collection-alias': 'alex-local',
        'x-recording-id': upBody.recordingId,
        'if-match': `"${upBody.versionId}"`,
      },
      body: Buffer.from('corrupt bytes'),
    });
    assert.equal(badReplace.status, 422);

    const listA = (await (await fetch(`${cluster.aUrl}/api/recordings`, { headers: { cookie: authA.cookie } })).json()) as {
      items: Array<{ recordingId: string; versionId: string }>;
    };
    assert.equal(listA.items.length, 1);
    assert.equal(listA.items[0]?.versionId, upBody.versionId);

    // Captions: reject active markup and out-of-bounds cue, accept plain text with ETag.
    const capGet1 = await fetch(`${cluster.aUrl}/api/recordings/${upBody.recordingId}/captions`, {
      headers: { cookie: authA.cookie },
    });
    assert.equal(capGet1.status, 200);
    const capEtag = capGet1.headers.get('etag') ?? '"0"';

    const badHtml = await fetch(`${cluster.aUrl}/api/recordings/${upBody.recordingId}/captions`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        origin: cluster.aUrl,
        cookie: authA.cookie,
        'x-csrf-token': authA.csrf,
        'if-match': capEtag,
      },
      body: JSON.stringify({
        versionId: upBody.versionId,
        cues: [{ startMs: 100, endMs: 900, text: '<script>alert(1)</script>' }],
      }),
    });
    assert.equal(badHtml.status, 400);

    const capPut = await fetch(`${cluster.aUrl}/api/recordings/${upBody.recordingId}/captions`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        origin: cluster.aUrl,
        cookie: authA.cookie,
        'x-csrf-token': authA.csrf,
        'if-match': capEtag,
      },
      body: JSON.stringify({
        versionId: upBody.versionId,
        cues: [{ startMs: 500, endMs: 1800, text: '[laughs] Right there!' }],
      }),
    });
    assert.equal(capPut.status, 200);
    const capBody = (await capPut.json()) as { cueRevision: number; cues: Array<{ text: string }> };
    assert.equal(capBody.cueRevision, 1);
    assert.equal(capBody.cues[0]?.text, '[laughs] Right there!');

    // Stale ETag rejected.
    const stalePut = await fetch(`${cluster.aUrl}/api/recordings/${upBody.recordingId}/captions`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        origin: cluster.aUrl,
        cookie: authA.cookie,
        'x-csrf-token': authA.csrf,
        'if-match': capEtag,
      },
      body: JSON.stringify({ versionId: upBody.versionId, cues: [] }),
    });
    assert.equal(stalePut.status, 409);

    const replace = (key: string) => fetch(`${cluster.aUrl}/api/recordings`, {
      method: 'POST',
      headers: { 'content-type': 'video/mp4', origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf,
        'idempotency-key': key, 'x-collection-alias': 'alex-local', 'x-recording-id': upBody.recordingId,
        'if-match': `"${upBody.versionId}"` },
      body: new Uint8Array(validMp4),
    });
    const race = await Promise.all([replace('first'), replace('second')]);
    assert.deepEqual(race.map(r => r.status).sort(), [201, 409]);
    const retry = await replace(race[0]!.ok ? 'first' : 'second');
    assert.equal(retry.status, 201);
    assert.equal(retry.headers.get('etag'), race.find(r => r.ok)?.headers.get('etag'));
    assert.equal((await replay("Alex's camera")).status, 409);
    const obsolete = await fetch(`${cluster.aUrl}/api/recordings/${upBody.recordingId}/media?version=${upBody.versionId}`,
      { headers: { cookie: authA.cookie, range: 'bytes=0-1' } });
    assert.equal(obsolete.status, 404);
    assert.equal(fs.readdirSync(path.join(tmpBase, 'a', 'media')).length, 2);
  });
  it('refuses to publish an in-flight import after sign-out', async () => {
    const dir = path.join(tmpBase, 'b', 'media');
    const headers = { origin: cluster.bUrl, cookie: authB.cookie, 'x-csrf-token': authB.csrf };
    const request = http.request(cluster.bUrl + '/api/recordings', {
      method: 'POST',
      headers: { ...headers, 'content-type': 'video/mp4', 'x-collection-alias': 'jo-local',
        'idempotency-key': 'interrupted-upload' },
    });
    const result = new Promise<number | undefined>((resolve, reject) => {
      request.on('error', reject);
      request.on('response', response => {
        response.resume();
        resolve(response.statusCode);
      });
    });
    try {
      request.write(validMp4.subarray(0, 128));
      const started = () => fs.existsSync(dir) && fs.readdirSync(dir).some(name => name.startsWith('.upload-'));
      for (let i = 0; i < 100 && !started(); i++) await new Promise(resolve => setTimeout(resolve, 10));
      assert.ok(started());
      assert.equal((await fetch(cluster.bUrl + '/api/session', { method: 'DELETE', headers })).status, 204);
      request.end(validMp4.subarray(128));
      assert.equal(await result, 401);
      assert.deepEqual(fs.readdirSync(dir), []);
      assert.equal(cluster.stores.b.db.prepare('SELECT COUNT(*) AS n FROM recording_versions').get()?.n, 0);
    } finally {
      request.destroy();
    }
  });
});
