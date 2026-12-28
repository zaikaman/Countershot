import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { startTestCluster, type TestCluster } from '../support/cluster.js';
import { EXTRACTOR_VERSION } from '../../server/media/features.js';
import { computeSourceLagMs, toWireQueryCoords } from '../../shared/timing.js';

describe('US1 peer comparison, query isolation, batching and closure contract (T053)', () => {
  let tmpBase: string;
  let cluster: TestCluster;

  before(async () => {
    tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-cmp-'));
    cluster = await startTestCluster({ dataRoot: tmpBase });
  });

  after(async () => {
    await cluster.stop();
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  it('accepts bounded relative query on C, rejects forbidden fields/out-of-window landmarks, compares paged batches and purges on DELETE', async () => {
    const wire = toWireQueryCoords({ startMs: 5000, instantMs: 8200, endMs: 13000, durationA: 24000 });
    const expiry = new Date(Date.now() + 3_600_000).toISOString();

    const queryBody = {
      pairAlias: 'pair-cmp-1',
      pairRevision: 1,
      wishAlias: 'wish-cmp-1',
      wishRevision: 1,
      saved: false,
      attempt: 1,
      lengthMs: wire.lengthMs,
      instantMs: wire.instantMs,
      extractorVersion: EXTRACTOR_VERSION,
      expiry,
      landmarks: [
        { hash: 1001, tMs: 500 },
        { hash: 1002, tMs: 1200 },
        { hash: 1003, tMs: 2100 },
        { hash: 1004, tMs: 3200 },
        { hash: 1005, tMs: 4100 },
      ],
    };

    // Forbidden S / durationA / transcript / media rejected by C.
    const leakTry = await fetch(`${cluster.peerUrls.cQuery}/queries/q-bad`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cluster.peerSecrets.aToC}` },
      body: JSON.stringify({ ...queryBody, startMs: 5000 }),
    });
    assert.equal(leakTry.status, 400);

    // Out-of-window landmark rejected.
    const oobTry = await fetch(`${cluster.peerUrls.cQuery}/queries/q-oob`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cluster.peerSecrets.aToC}` },
      body: JSON.stringify({ ...queryBody, landmarks: [{ hash: 1, tMs: 8000 }] }),
    });
    assert.equal(oobTry.status, 400);

    // Valid query PUT returns acknowledgment only.
    const putOk = await fetch(`${cluster.peerUrls.cQuery}/queries/q-1`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cluster.peerSecrets.aToC}` },
      body: JSON.stringify(queryBody),
    });
    assert.ok(putOk.status === 200 || putOk.status === 201);
    const ack = (await putOk.json()) as Record<string, unknown>;
    assert.equal(ack.acknowledged, true);
    assert.equal('landmarks' in ack, false);

    // B alone may ask for this untimed projection (T199).
    const featureScope = {
      pairAlias: queryBody.pairAlias,
      pairRevision: 1,
      wishAlias: queryBody.wishAlias,
      wishRevision: 1,
      attempt: 1,
      extractorVersion: EXTRACTOR_VERSION,
      deadlineAt: expiry,
    };
    const features = (changes = {}, secret = cluster.peerSecrets.bToC) =>
      fetch(cluster.peerUrls.cCompare + '/queries/q-1/features', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + secret },
        body: JSON.stringify({ ...featureScope, ...changes }),
      });
    assert.ok([401, 403].includes((await features({}, cluster.peerSecrets.aToC)).status));
    assert.ok([401, 403].includes((await features({}, 'visitor')).status));
    assert.equal((await features({ attempt: 2 })).status, 409);
    assert.equal((await features({ deadlineAt: new Date().toISOString() })).status, 409);
    const projection = await features();
    assert.equal(projection.status, 200);
    assert.match(projection.headers.get('cache-control')!, /no-store/);
    const { project } = await import('../../server/media/projection.js');
    assert.deepEqual(await projection.json(), project(queryBody.landmarks, 0, wire.lengthMs));
    // B compares shifted landmarks (k = 10400 ms -> d = k - 5000 = +5400 ms).
    const cmpRes = await fetch(`${cluster.peerUrls.cCompare}/compare`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cluster.peerSecrets.bToC}` },
      body: JSON.stringify({
        queryAlias: 'q-1',
        pairAlias: 'pair-cmp-1',
        pairRevision: 1,
        wishAlias: 'wish-cmp-1',
        wishRevision: 1,
        attempt: 1,
        extractorVersion: EXTRACTOR_VERSION,
        batchIndex: 0,
        batchTotal: 1,
        candidates: [
          {
            candidateAlias: 'cand-1',
            landmarks: queryBody.landmarks.map((l) => ({ hash: l.hash, tMs: l.tMs + 10400 })),
          },
        ],
      }),
    });
    assert.equal(cmpRes.status, 200);
    const cmpBody = (await cmpRes.json()) as {
      batchIndex: number;
      batchTotal: number;
      results: Array<{ candidateAlias: string; shiftMs: number | null; supportCount: number }>;
    };
    assert.equal(cmpBody.results[0]?.candidateAlias, 'cand-1');
    assert.equal(cmpBody.results[0]?.shiftMs, 10400);
    assert.equal(computeSourceLagMs(10400, 5000), 5400);
    assert.equal(cmpBody.results[0]?.supportCount, 5);

    for (const changed of [{ pairRevision: 2 }, { wishRevision: 2 }, { attempt: 2 }]) {
      const stale = await fetch(`${cluster.peerUrls.cCompare}/compare`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${cluster.peerSecrets.bToC}` },
        body: JSON.stringify({
          queryAlias: 'q-1',
          pairAlias: queryBody.pairAlias,
          pairRevision: 1,
          wishAlias: queryBody.wishAlias,
          wishRevision: 1,
          attempt: 1,
          extractorVersion: EXTRACTOR_VERSION,
          batchIndex: 0,
          batchTotal: 1,
          candidates: [{ candidateAlias: 'cand-1', landmarks: queryBody.landmarks }],
          ...changed,
        }),
      });
      assert.equal(stale.status, 409);
    }
    const retry = (changes: object) =>
      fetch(`${cluster.peerUrls.cQuery}/queries/q-1`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${cluster.peerSecrets.aToC}` },
        body: JSON.stringify({ ...queryBody, ...changes }),
      });
    assert.equal((await retry({})).status, 200);
    assert.equal((await retry({ instantMs: 100 })).status, 409);
    assert.equal((await retry({ attempt: 4 })).status, 400);

    // Wrong caller (A) denied on C compare listener.
    const aCompare = await fetch(`${cluster.peerUrls.cCompare}/compare`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cluster.peerSecrets.aToC}` },
      body: JSON.stringify({}),
    });
    assert.equal(aCompare.status, 403);

    const changedPage = await fetch(`${cluster.peerUrls.cCompare}/compare`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cluster.peerSecrets.bToC}` },
      body: JSON.stringify({
        queryAlias: 'q-1',
        pairAlias: queryBody.pairAlias,
        pairRevision: 1,
        wishAlias: queryBody.wishAlias,
        wishRevision: 1,
        attempt: 1,
        extractorVersion: EXTRACTOR_VERSION,
        batchIndex: 0,
        batchTotal: 1,
        candidates: [{ candidateAlias: 'changed', landmarks: queryBody.landmarks }],
      }),
    });
    assert.equal(changedPage.status, 409);
    // Authorized purge deletes query cleanly with 204.
    const del = await fetch(`${cluster.peerUrls.cCompare}/queries/q-1`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${cluster.peerSecrets.bToC}` },
    });
    assert.equal(del.status, 204);
    assert.equal((await retry({})).status, 410);
  });
});
