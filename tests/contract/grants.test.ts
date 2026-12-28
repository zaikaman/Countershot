import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture, ok, signIn } from '../support/release.js';

async function denied(r: Response) {
  assert.equal(r.ok, false);
  const bytes = Buffer.from(await r.arrayBuffer());
  if (bytes.length) {
    assert.match(r.headers.get('content-type') ?? '', /application\/json/);
    const error = JSON.parse(bytes.toString());
    assert.deepEqual(Object.keys(error).sort(), ['action', 'code', 'message']);
  }
  assert.doesNotMatch(r.headers.get('content-type') ?? '', /video/);
  for (const h of ['accept-ranges', 'content-range', 'etag']) assert.equal(r.headers.get(h), null);
  assert.match(r.headers.get('cache-control')!, /no-store/);
}

test('T084 sessions, scoped action leases, private exchange, HEAD and range transfers', async (t) => {
  const f = await fixture(t);
  const { a, b, cluster, wish } = f;
  await denied(await a(wish + '/media', 'HEAD'));
  await denied(await b(wish + '/media'));
  await f.approve(await f.prepare());
  const { release, action, media, playId, tag } = await f.ready();
  const alias = release.grantAlias;
  const url = cluster.peerUrls.bExchange + '/releases/' + alias;
  await denied(await fetch(url));
  await denied(await fetch(url, { headers: { authorization: 'Bearer ' + cluster.peerSecrets.aToB } }));
  await denied(await media());
  await denied(await fetch(cluster.aUrl + '/api/' + wish + '/media'));
  for (const overrides of [{ grantRevision: 2 }, { grantAlias: 'wrong' }, { action: 'save' }])
    await denied(await action(1, overrides));
  const permission = await ok<{ validForMs: number }>(action());
  assert.ok(permission.validForMs > 0 && permission.validForMs <= 2000);
  await denied(await action());
  const other = await signIn(cluster, 'a');
  await denied(await other(wish + '/media'));
  await denied(
    await other(
      wish + '/playback',
      'POST',
      { action: 'start', grantAlias: alias, grantRevision: 1, playId, sequence: 1 },
      tag,
    ),
  );
  const db = cluster.stores.b.db;
  const delivery = () => db.prepare('SELECT delivered_at FROM grants').get()?.delivered_at;
  assert.equal((await media('HEAD')).status, 200);
  assert.equal((await media('GET', 'bytes=4-1')).status, 416);
  assert.equal(delivery(), null);
  const r = await media('GET', 'bytes=1-20');
  assert.equal(r.status, 206);
  assert.equal((await r.arrayBuffer()).byteLength, 20);
  const first = delivery();
  assert.ok(first);
  f.advance(1000);
  await ok(action(2));
  assert.equal((await media('GET', 'bytes=-10')).status, 206);
  assert.equal(delivery(), first);
  for (const [index, name] of ['resume', 'seek', 'replay', 'reentry'].entries())
    await ok(action(index + 3, { action: name }));
  f.advance(2001);
  await denied(await media('HEAD'));
  await denied(await action(7));
  await ok(action(1, { playId: crypto.randomUUID() }));
  await denied(await a('grants/' + alias, 'DELETE', undefined, 1));
  assert.equal((await b('grants/' + alias, 'DELETE', undefined, 1)).status, 204);
  const head = await media('HEAD');
  await denied(head);
  assert.equal(Number(head.headers.get('content-length')), 0);
  await denied(await media('GET', 'bytes=0-3'));
  await denied(await action(4));
});

test('T084 authenticated exchange still requires exact scope, live session and peer', async (t) => {
  const f = await fixture(t);
  await f.approve(await f.prepare());
  const { release, action, media, playId } = await f.ready();
  await ok(action());
  const { stores, peerUrls, peerSecrets } = f.cluster;
  const w = stores.b.db.prepare('SELECT * FROM wish_instructions').get()!;
  const scope = {
    pairAlias: w.pair_alias,
    pairRevision: w.pair_revision,
    wishAlias: w.wish_alias,
    wishRevision: w.wish_revision,
    aVersionRef: w.a_version_ref,
    sessionRef: stores.a.db.prepare('SELECT session_ref FROM play_sessions').get()!.session_ref,
    recipientLabel: 'Alex',
    purpose: 'moment_match',
    rights: 'playback',
  };
  const peer = (patch: object, method = 'GET', sequence = 1) =>
    fetch(peerUrls.bExchange + '/releases/' + release.grantAlias, {
      method,
      headers: {
        authorization: 'Bearer ' + peerSecrets.aToB,
        'x-release-scope': JSON.stringify({ scope: { ...scope, ...patch }, grantRevision: 1, playId, sequence }),
      },
    });
  assert.equal((await peer({}, 'HEAD')).status, 200);
  for (const change of [
    { recipientLabel: 'other' },
    { purpose: 'save' },
    { rights: 'download' },
    { pairRevision: 2 },
    { wishRevision: 2 },
    { aVersionRef: 'other' },
    { sessionRef: 'other' },
  ])
    await denied(await peer(change));
  await ok(action(2));
  await denied(await peer({}));
  const original = globalThis.fetch;
  const mock = t.mock.method(globalThis, 'fetch', (url: string, init?: RequestInit) => {
    if (url.includes('/active/')) return Promise.reject(Error('offline'));
    return original(url, init);
  });
  await denied(await action(3));
  await denied(await media());
  mock.mock.restore();
  assert.equal((await peer({}, 'HEAD', 2)).status, 200);
  await f.a('session', 'DELETE');
  await denied(await peer({}, 'GET', 2));
  await denied(await media());
});
