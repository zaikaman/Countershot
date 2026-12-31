import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { startTestCluster, type TestCluster } from '../support/cluster.js';
import { cachedSyntheticMp4 } from '../support/release.js';
import { DISCLOSURE_VERSION } from '../../server/store/pairs.js';

async function login(baseUrl: string, username: string, password: string) {
  const res = await fetch(`${baseUrl}/api/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: baseUrl },
    body: JSON.stringify({ username, password }),
  });
  return {
    cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '',
    csrf: ((await res.json()) as { csrfToken: string }).csrfToken,
  };
}

describe('US1 wishes API, redaction, idempotency and cancellation (T052)', () => {
  let tmpBase: string;
  let cluster: TestCluster;
  let authA: { cookie: string; csrf: string };
  let authB: { cookie: string; csrf: string };
  let pairAlias: string;
  let recA: { recordingId: string; versionId: string };

  before(async () => {
    tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-wish-'));
    const mp4Path = path.join(tmpBase, 'tone-a.mp4');
    cachedSyntheticMp4({ kind: 'contract-wish-tone-a' }, mp4Path, (out) => {
      execFileSync('ffmpeg', [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-f', 'lavfi', '-i', 'testsrc=duration=10:size=160x120:rate=15',
        '-f', 'lavfi', '-i', 'aevalsrc=0.5*sin(2*PI*440*t)+0.4*sin(2*PI*880*t)*gt(sin(2*PI*1.3*t)\\,0):d=10',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
        '-c:a', 'aac', '-ar', '48000', '-ac', '1',
        out,
      ]);
    });
    cluster = await startTestCluster({ dataRoot: tmpBase });
    authA = await login(cluster.aUrl, cluster.users.a.username, cluster.users.a.password);
    authB = await login(cluster.bUrl, cluster.users.b.username, cluster.users.b.password);

    const accA = await fetch(`${cluster.aUrl}/api/pairs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf, 'idempotency-key': 'pw-a' },
      body: JSON.stringify({ invitation: cluster.invitations.a, collectionAlias: 'alex-local', searchDisclosureVersion: DISCLOSURE_VERSION, featureProcessingConsent: true }),
    });
    pairAlias = ((await accA.json()) as { pairAlias: string }).pairAlias;
    await fetch(`${cluster.bUrl}/api/pairs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.bUrl, cookie: authB.cookie, 'x-csrf-token': authB.csrf, 'idempotency-key': 'pw-b' },
      body: JSON.stringify({ invitation: cluster.invitations.b, collectionAlias: 'jo-local', searchDisclosureVersion: DISCLOSURE_VERSION, featureProcessingConsent: true }),
    });

    const up = await fetch(`${cluster.aUrl}/api/recordings`, {
      method: 'POST',
      headers: { 'content-type': 'video/mp4', origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf, 'idempotency-key': 'up-a', 'x-collection-alias': 'alex-local', 'x-perspective-label': 'Alex view' },
      body: new Uint8Array(fs.readFileSync(mp4Path)),
    });
    recA = (await up.json()) as { recordingId: string; versionId: string };
  });

  after(async () => {
    await cluster.stop();
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  it('validates bounds, creates a one-time wish with idempotency, hides B private details and cancels cleanly', async () => {
    // Out-of-bounds interval rejected.
    const badBounds = await fetch(`${cluster.aUrl}/api/wishes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf, 'idempotency-key': 'w-bad' },
      body: JSON.stringify({ pairAlias, versionId: recA.versionId, startMs: 1000, selectedMs: 9000, endMs: 8000, confirmedQuestion: 'Did Dad laugh?' }),
    });
    assert.equal(badBounds.status, 422);

    const payload = {
      pairAlias,
      versionId: recA.versionId,
      startMs: 1000,
      selectedMs: 4500,
      endMs: 9000,
      confirmedQuestion: 'Did you catch the laugh?',
    };
    for (const changed of [{ selectedMs: 1000.5 }, { startMs: null }, { confirmedQuestion: 'a'.repeat(241) }]) {
      const invalid = await fetch(`${cluster.aUrl}/api/wishes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: cluster.aUrl, cookie: authA.cookie,
          'x-csrf-token': authA.csrf, 'idempotency-key': 'w-invalid' },
        body: JSON.stringify({ ...payload, ...changed }),
      });
      assert.ok([400, 422].includes(invalid.status));
    }
    const create1 = await fetch(`${cluster.aUrl}/api/wishes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf, 'idempotency-key': 'w-1' },
      body: JSON.stringify(payload),
    });
    assert.ok(create1.status === 200 || create1.status === 201 || create1.status === 202);
    const w1 = (await create1.json()) as Record<string, unknown>;
    const wishId = String(w1.wishId ?? w1.resourceId);

    // Idempotent retry yields the same wish.
    const create2 = await fetch(`${cluster.aUrl}/api/wishes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf, 'idempotency-key': 'w-1' },
      body: JSON.stringify(payload),
    });
    assert.equal(create2.status, create1.status);

    // Fetch detail: no candidate IDs, thumbnails, counts or private reasons leaked to A.
    const detailRes = await fetch(`${cluster.aUrl}/api/wishes/${wishId}`, { headers: { cookie: authA.cookie } });
    assert.equal(detailRes.status, 200);
    const detail = (await detailRes.json()) as Record<string, unknown>;
    for (const forbidden of ['candidateId', 'candidates', 'candidateCount', 'thumbnail', 'rejectionReason', 'shiftMs', 'durationB']) {
      assert.equal(forbidden in detail, false, `Unexpected private field "${forbidden}" in A's wish detail`);
    }
    assert.equal(detail.keepLooking, false);

    // List persists across calls.
    const listRes = await fetch(`${cluster.aUrl}/api/wishes`, { headers: { cookie: authA.cookie } });
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as { items: Array<{ wishId: string }> };
    assert.equal(listBody.items.some((i) => i.wishId === wishId), true);

    // Owner B cannot view A's wish route.
    const bTry = await fetch(`${cluster.bUrl}/api/wishes/${wishId}`, { headers: { cookie: authB.cookie } });
    assert.equal(bTry.status, 404);

    const stale = await fetch(`${cluster.aUrl}/api/wishes/${wishId}`, {
      method: 'DELETE',
      headers: { origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf, 'if-match': '"1:0"' },
    });
    assert.equal(stale.status, 409);
    // Cancel wish -> terminal closed state.
    const delRes = await fetch(`${cluster.aUrl}/api/wishes/${wishId}`, {
      method: 'DELETE',
      headers: { origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf },
    });
    assert.equal(delRes.status, 204);
    const afterCancel = (await (await fetch(`${cluster.aUrl}/api/wishes/${wishId}`, { headers: { cookie: authA.cookie } })).json()) as { state: string };
    assert.equal(afterCancel.state, 'closed');
    const replay = await fetch(`${cluster.aUrl}/api/wishes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf, 'idempotency-key': 'w-1' },
      body: JSON.stringify(payload),
    });
    assert.equal(((await replay.json()) as {state: string}).state, 'closed');
    assert.equal(cluster.stores.c.db.prepare('SELECT COUNT(*) AS n FROM matcher_queries').get()?.n, 0);
  });
});
