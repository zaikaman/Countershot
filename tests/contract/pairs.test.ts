import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { startTestCluster, type TestCluster } from '../support/cluster.js';
import { execFileSync } from 'node:child_process';
import { DISCLOSURE_VERSION } from '../../server/store/pairs.js';

async function login(baseUrl: string, username: string, password: string) {
  const res = await fetch(`${baseUrl}/api/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: baseUrl },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(res.status, 200);
  const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
  const json = (await res.json()) as { csrfToken: string };
  return { cookie, csrf: json.csrfToken };
}

describe('US1 consent, pairing and withdrawal contract (T050)', () => {
  let tmpBase: string;
  let cluster: TestCluster;
  let authA: { cookie: string; csrf: string };
  let authB: { cookie: string; csrf: string };

  before(async () => {
    tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-pairs-'));
    cluster = await startTestCluster({ dataRoot: tmpBase });
    authA = await login(cluster.aUrl, cluster.users.a.username, cluster.users.a.password);
    authB = await login(cluster.bUrl, cluster.users.b.username, cluster.users.b.password);
  });

  after(async () => {
    await cluster.stop();
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  it('refuses acceptance for an unknown invitation scope and invalid event directions', async () => {
    const expiry = new Date(Date.now() + 60_000).toISOString();
    const event = {
      eventId: 'evt-unexpected', operationId: 'op-unexpected', pairAlias: 'pair-unknown',
      pairRevision: 1, resourceRevision: 1, sender: 'a', audience: 'b', sequence: 1, kind: 'pair.accepted',
      expiry, payload: { disclosureVersion: DISCLOSURE_VERSION, expiresAt: expiry },
    };
    const send = (body: object) => fetch(`${cluster.peerUrls.bExchange}/pair`, {
      method: 'POST', headers: { authorization: `Bearer ${cluster.peerSecrets.aToB}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal((await send(event)).status, 409);
    assert.equal((await send({ ...event, audience: 'a' })).status, 403);
    assert.equal(cluster.stores.b.db.prepare('SELECT 1 FROM pairs').get(), undefined);
  });

  it('serves owner consent disclosure, handles unpaired state, rejects missing opt-in and pairs only when both confirm', async () => {
    const consentA = await fetch(`${cluster.aUrl}/api/consent`, { headers: { cookie: authA.cookie } });
    assert.equal(consentA.status, 200);
    const consentABody = (await consentA.json()) as Record<string, unknown>;
    assert.equal(consentABody.disclosureVersion, DISCLOSURE_VERSION);
    assert.equal('inputFolderAlias' in consentABody, false);

    const consentB = await fetch(`${cluster.bUrl}/api/consent`, { headers: { cookie: authB.cookie } });
    assert.equal(consentB.status, 200);
    const consentBBody = (await consentB.json()) as Record<string, unknown>;
    assert.equal(typeof consentBBody.inputFolderAlias, 'string');
    assert.equal(typeof consentBBody.outputFolderAlias, 'string');

    const unpaired = await fetch(`${cluster.aUrl}/api/pairs/current`, { headers: { cookie: authA.cookie } });
    assert.equal(unpaired.status, 200);
    assert.equal(((await unpaired.json()) as { status: string }).status, 'unpaired');

    // Missing featureProcessingConsent must fail.
    const missingOpt = await fetch(`${cluster.aUrl}/api/pairs`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: cluster.aUrl,
        cookie: authA.cookie,
        'x-csrf-token': authA.csrf,
        'idempotency-key': 'pair-bad-1',
      },
      body: JSON.stringify({
        invitation: cluster.invitations.a,
        collectionAlias: 'alex-local',
        searchDisclosureVersion: DISCLOSURE_VERSION,
        featureProcessingConsent: false,
      }),
    });
    assert.equal(missingOpt.status, 400);

    // Owner B tries A's invitation -> rejected.
    const wrongInv = await fetch(`${cluster.bUrl}/api/pairs`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: cluster.bUrl,
        cookie: authB.cookie,
        'x-csrf-token': authB.csrf,
        'idempotency-key': 'pair-wrong-inv',
      },
      body: JSON.stringify({
        invitation: cluster.invitations.a,
        collectionAlias: 'jo-local',
        searchDisclosureVersion: DISCLOSURE_VERSION,
        featureProcessingConsent: true,
      }),
    });
    assert.equal(wrongInv.status, 403);

    // Owner A accepts first -> pending until B also accepts.
    const accA = await fetch(`${cluster.aUrl}/api/pairs`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: cluster.aUrl,
        cookie: authA.cookie,
        'x-csrf-token': authA.csrf,
        'idempotency-key': 'pair-a-1',
      },
      body: JSON.stringify({
        invitation: cluster.invitations.a,
        collectionAlias: 'alex-local',
        searchDisclosureVersion: DISCLOSURE_VERSION,
        featureProcessingConsent: true,
      }),
    });
    assert.equal(accA.status, 201);
    const accABody = (await accA.json()) as { pairAlias: string; status: string; scopeRevision: number };
    assert.equal(accABody.status, 'pending');

    // Reusing the same invitation with a different key is rejected.
    const reused = await fetch(`${cluster.aUrl}/api/pairs`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: cluster.aUrl,
        cookie: authA.cookie,
        'x-csrf-token': authA.csrf,
        'idempotency-key': 'pair-a-reuse',
      },
      body: JSON.stringify({
        invitation: cluster.invitations.a,
        collectionAlias: 'alex-local',
        searchDisclosureVersion: DISCLOSURE_VERSION,
        featureProcessingConsent: true,
      }),
    });
    assert.equal(reused.status, 409);

    // Owner B accepts -> both sides become active.
    const accB = await fetch(`${cluster.bUrl}/api/pairs`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: cluster.bUrl,
        cookie: authB.cookie,
        'x-csrf-token': authB.csrf,
        'idempotency-key': 'pair-b-1',
      },
      body: JSON.stringify({
        invitation: cluster.invitations.b,
        collectionAlias: 'jo-local',
        searchDisclosureVersion: DISCLOSURE_VERSION,
        featureProcessingConsent: true,
      }),
    });
    assert.equal(accB.status, 201);
    const accBBody = (await accB.json()) as { pairAlias: string; status: string; scopeRevision: number };
    assert.equal(accBBody.status, 'active');

    const curA = await fetch(`${cluster.aUrl}/api/pairs/current`, { headers: { cookie: authA.cookie } });
    const curABody = (await curA.json()) as { pairAlias: string; status: string; scopeRevision: number };
    assert.equal(curABody.status, 'active');
    assert.equal(curABody.pairAlias, accBBody.pairAlias);

    // Withdraw on A propagates closure immediately to B.
    const del = await fetch(`${cluster.aUrl}/api/pairs/${encodeURIComponent(curABody.pairAlias)}`, {
      method: 'DELETE',
      headers: {
        origin: cluster.aUrl,
        cookie: authA.cookie,
        'x-csrf-token': authA.csrf,
        'if-match': `"${curABody.scopeRevision}"`,
      },
    });
    assert.equal(del.status, 204);

    const afterA = (await (await fetch(`${cluster.aUrl}/api/pairs/current`, { headers: { cookie: authA.cookie } })).json()) as { status: string };
    const afterB = (await (await fetch(`${cluster.bUrl}/api/pairs/current`, { headers: { cookie: authB.cookie } })).json()) as { status: string };
    assert.equal(afterA.status, 'withdrawn');
    assert.equal(afterB.status, 'withdrawn');
    const replay = await fetch(`${cluster.aUrl}/api/pairs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.aUrl, cookie: authA.cookie,
        'x-csrf-token': authA.csrf, 'idempotency-key': 'pair-a-1' },
      body: JSON.stringify({ invitation: cluster.invitations.a, collectionAlias: 'alex-local',
        searchDisclosureVersion: DISCLOSURE_VERSION, featureProcessingConsent: true }),
    });
    assert.equal(((await replay.json()) as {status: string}).status, 'withdrawn');
    assert.equal(replay.headers.get('etag'), '"2"');

    // Re-issue only the invitations. Neither owner should inherit consent.
    const receipt = execFileSync(process.execPath, ['dist/scripts/bootstrap.js', '--root', tmpBase, '--renew-invitations'], { encoding: 'utf8' });
    const { invitations } = JSON.parse(fs.readFileSync(path.join(tmpBase, 'private', 'bootstrap.json'), 'utf8')) as { invitations: {a: string; b: string} };
    assert.notEqual(invitations.a, cluster.invitations.a);
    assert.notEqual(invitations.b, cluster.invitations.b);
    assert.ok(!receipt.includes(invitations.a) && !receipt.includes(invitations.b));
    for (const role of ['b','a'] as const) {
      const url = role === 'a' ? cluster.aUrl : cluster.bUrl;
      const auth = role === 'a' ? authA : authB;
      const fresh = await fetch(`${url}/api/pairs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: url, cookie: auth.cookie,
          'x-csrf-token': auth.csrf, 'idempotency-key': 'fresh-pair' },
        body: JSON.stringify({ invitation: invitations[role], collectionAlias: 'fresh-local',
          searchDisclosureVersion: DISCLOSURE_VERSION, featureProcessingConsent: true }),
      });
      assert.equal(fresh.status, 201);
      const result = await fresh.json() as { status: string; pairAlias: string };
      assert.notEqual(result.pairAlias, curABody.pairAlias);
      assert.equal(result.status, role === 'b' ? 'pending' : 'active');
    }
  });
});
