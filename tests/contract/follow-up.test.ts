import assert from 'node:assert/strict';
import test from 'node:test';
import { follow, etag } from '../support/follow.js';
import { ok } from '../support/release.js';

test('T120 confirmed miss, clamped deadline, separate permissions, trigger and stale writes', async (t) => {
  const { a, b, pair, url, miss, save, check, cluster, advance } = await follow(t);
  assert.equal((await a('collection/status')).status, 404);
  assert.equal((await b(url + '/save', 'POST', {}, etag(miss))).status, 404);
  assert.equal((await a(url + '/save', 'POST', { deadlineAt: new Date(0).toISOString() }, etag(miss))).status, 422);
  assert.equal((await a(url + '/save', 'POST', { startMs: 1 }, etag(miss))).status, 400);
  advance(1000);
  const w = await save({ deadlineAt: new Date(Date.now() + 10 * 86400000).toISOString() });
  assert.equal(w.deadlineAt, pair.expiresAt);
  assert.equal(w.state, 'waiting');
  assert.ok(w.keepLooking && w.nextCheckAt);
  assert.equal((await a(url + '/check', 'POST', {}, etag(miss))).status, 409);
  const checked = await check();
  assert.ok(checked.history.some((h) => h.trigger === 'manual'));
  assert.doesNotMatch(JSON.stringify(checked), /countershot-input|555-private|sprite.internal|90210/);
  const s = await b('collection/status');
  assert.equal(s.status, 200);
  assert.equal((await b('collection/check', 'POST', {}, s.headers.get('etag')!.replaceAll('"', ''))).status, 200);
  const bad = await fetch(cluster.peerUrls.bExchange + '/check', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + cluster.peerSecrets.aToB, 'content-type': 'application/json' },
    body: JSON.stringify({ wishAlias: w.wishId, wishRevision: 1, trigger: 'scheduled' }),
  });
  assert.ok([400, 409].includes(bad.status));
  advance(8 * 86400000);
  assert.ok([401, 409, 410].includes((await a(url + '/check', 'POST', {}, etag(checked))).status));
});
test('T120 access pause requires exact revision, same account and successful reconnect', async (t) => {
  const { b, save, check, box, read } = await follow(t);
  await save();
  box.connected = 'restricted';
  await check();
  assert.equal((await read()).state, 'paused');
  const s = await ok<{ collectionRevision: number; pausedCheckId: string }>(b('collection/status'));
  const body = { collectionRevision: s.collectionRevision, pausedCheckId: s.pausedCheckId };
  assert.ok(body.pausedCheckId);
  const resume = (edits = {}) => b('collection/resume', 'POST', { ...body, ...edits }, s.collectionRevision);
  assert.equal((await resume({ folder: 'elsewhere' })).status, 400);
  assert.equal((await resume({ collectionRevision: 42 })).status, 409);
  box.connected = 'connected';
  box.identity = '999';
  assert.equal((await resume()).status, 409);
  box.identity = box.account;
  assert.equal((await resume()).status, 200);
  assert.equal((await read()).state, 'waiting');
});
