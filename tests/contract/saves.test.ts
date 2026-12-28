import assert from 'node:assert/strict';
import test from 'node:test';
import { approved, review, type Save } from '../support/output.js';
import { ok } from '../support/release.js';

async function denied(r: Promise<Response>) {
  const response = await r;
  assert.ok([400, 401, 403, 404, 409, 412, 422, 503].includes(response.status), String(response.status));
}
test('T207 owner, stage, exact digest, purpose, role and independent refusal', async (t) => {
  const f = await approved(t);
  assert.deepEqual((await ok<{ items: Save[] }>(f.b('saves'))).items, []);
  await denied(f.a(f.start, 'POST', {}, 1));
  await denied(f.offer(true, { renderPermission: false }));
  await denied(f.offer(false, { purpose: 'playback' }));
  await denied(f.offer(false, { releaseRevision: 2 }));
  await denied(f.offer(false, { outputAlias: 'countershot-input' }));
  const s = await ok<Save>(f.offer()),
    b = review(f.b, s);
  await denied(fetch(f.cluster.bUrl + '/api/' + b.url));
  await denied(f.a(b.url));
  await denied(f.b(b.url + '/preview'));
  await denied(b.auth({ grantRevision: 4 }));
  await denied(b.ack());
  await denied(b.decide('authorize_upload'));
  await b.watch();
  await denied(b.ack({ digest: '0'.repeat(64) }));
  await denied(b.decide('allow_transfer'));
  await denied(b.decide('authorize_upload', { saveRevision: 2 }));
  await denied(b.decide('authorize_upload', { digest: '0'.repeat(64) }));
  await ok(b.decide('decline'));
  await denied(b.decide('authorize_upload'));
  await denied(b.auth());
  await ok(f.action());
  assert.equal(f.box.writes, 0);
});
test('T207 combined consent is one way and revocable before transfer', async (t) => {
  const f = await approved(t),
    s = await ok<Save>(f.offer(true));
  const b = review(f.b, s);
  await denied(b.auth());
  await denied(f.b(b.url + '/preview'));
  const onA = await ok<Save>(f.a(b.url));
  assert.doesNotMatch(JSON.stringify(onA), /7654|Personal films|countershot-output/);
  const a = review(f.a, onA);
  await a.watch();
  await denied(a.decide('authorize_upload'));
  const db = f.cluster.stores.b.db;
  assert.equal(db.prepare('SELECT digest FROM saves').get()?.digest, null);
  await ok(a.decide('decline'));
  await denied(a.decide('allow_transfer'));
  assert.equal((await ok<Save>(f.b(b.url))).state, 'declined');
  await ok(f.action());
  assert.equal(f.box.writes, 0);
});
test('T207 folder, expiry, cancellation and revoked release block dispatch', async (t) => {
  const f = await approved(t);
  f.box.shared = true;
  await denied(f.offer());
  f.box.shared = false;
  for (const cause of ['folder', 'sharing', 'cancel', 'expire', 'revoke']) {
    const s = await ok<Save>(f.offer()),
      b = review(f.b, s);
    await b.watch();
    if (cause === 'folder') f.box.output = '7655';
    if (cause === 'sharing') f.box.shared = true;
    if (cause === 'expire') f.advance(600001);
    if (cause === 'cancel') assert.ok((await f.b(b.url, 'DELETE', undefined, 1)).ok);
    if (cause === 'revoke') assert.ok((await f.b('grants/' + s.grantAlias, 'DELETE', undefined, 1)).ok);
    await denied(b.decide('authorize_upload'));
    f.box.output = '7654';
    f.box.shared = false;
    await denied(b.auth());
  }
  assert.equal(f.box.writes, 0);
});

test('T207 visitor, peer and role isolation, leased ranges and live authority', async (t) => {
  const f = await approved(t),
    s = await ok<Save>(f.offer(true));
  const a = review(f.a, await ok<Save>(f.a('saves/' + s.saveId)));
  await denied(fetch(f.cluster.aUrl + '/sample/api/saves'));
  await denied(fetch(f.cluster.bUrl + '/sample/api/' + a.url + '/preview'));
  await denied(
    fetch(f.cluster.peerUrls.cCompare + '/' + a.url + '/active', {
      headers: { authorization: 'Bearer ' + f.cluster.peerSecrets.bToC },
    }),
  );
  await denied(
    fetch(f.cluster.peerUrls.aStatus + '/' + a.url + '/active', {
      headers: { authorization: 'Bearer ' + f.cluster.peerSecrets.bToA },
    }),
  );
  await denied(
    fetch(f.cluster.peerUrls.bExchange + '/' + a.url + '/film', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + f.cluster.peerSecrets.bToA, 'content-type': 'video/mp4' },
      body: 'unexpected',
    }),
  );
  const lease = await ok<{ validForMs: number }>(a.auth());
  assert.ok(lease.validForMs > 0 && lease.validForMs <= 2000);
  const head = await f.a(a.url + '/preview', 'HEAD');
  assert.equal(head.status, 200);
  const part = await f.a(a.url + '/preview', 'GET', undefined, undefined, { range: 'bytes=0-9' });
  assert.equal(part.status, 206);
  assert.equal((await part.arrayBuffer()).byteLength, 10);
  await denied(a.ack());
  f.advance(2001);
  await denied(f.a(a.url + '/preview'));
  await a.watch();
  await ok(a.decide('allow_transfer'));
  const b = review(f.b, await ok<Save>(f.b(a.url)));
  await b.watch();
  await ok(f.a(a.url, 'DELETE', undefined, 1));
  await denied(b.decide('authorize_upload'));
  assert.equal(f.box.writes, 0);
  await ok(f.action());
});

test('T214 lost film acknowledgment uses the existing receipt and never repeats the stream', async (t) => {
  const f = await approved(t);
  const s = await ok<Save>(f.offer(true)),
    url = 'saves/' + s.saveId;
  const a = review(f.a, await ok<Save>(f.a(url)));
  await a.watch();
  const original = global.fetch;
  let streams = 0,
    lookups = 0;
  global.fetch = async (input, init) => {
    const r = await original(input, init);
    if (String(input).startsWith(f.cluster.peerUrls.bExchange + '/receipts/')) lookups++;
    if (String(input) === f.cluster.peerUrls.bExchange + '/' + url + '/film' && r.ok) {
      streams++;
      await r.body?.cancel();
      throw Error('Simulated lost reply');
    }
    return r;
  };
  try {
    const r = await ok<Save>(a.decide('allow_transfer'));
    assert.equal(r.state, 'jo_review');
    assert.equal(streams, 1);
    assert.equal(lookups, 2);
    assert.equal((await ok<Save>(f.b(url))).digest, r.digest);
    const b = review(f.b, await ok<Save>(f.b(url)));
    await ok(b.decide('decline'));
    assert.equal(f.box.writes, 0);
    await ok(f.action());
  } finally {
    global.fetch = original;
  }
});
