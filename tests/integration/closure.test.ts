import assert from 'node:assert/strict';
import test from 'node:test';
import { follow, etag } from '../support/follow.js';
import { ok } from '../support/release.js';

for (const end of ['cancel', 'withdraw', 'expire', 'decline', 'wrong_moment'] as const)
  test('T124 follow-up ' + end, async (t) => {
    const { a, b, url, box, save, read, db, cluster, pair, check, advance } = await follow(t);
    const w = await save();
    box.version = '1';
    if (end === 'cancel') assert.ok((await a(url, 'DELETE', undefined, etag(w))).ok);
    else if (end === 'withdraw') assert.ok((await b('pairs/' + pair.pairAlias, 'DELETE', undefined, 1)).ok);
    else if (end === 'expire') advance(8 * 86400000);
    else {
      await check();
      const r = await ok<{ items: { reviewId: string }[] }>(b('reviews'));
      await ok(b('reviews/' + r.items[0]!.reviewId + '/decision', 'POST', { reviewRevision: 1, decision: end }, 1));
      assert.equal((await read()).state, end === 'decline' ? 'closed' : 'waiting');
    }
    await b('collection/check', 'POST', {}, 1);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM reviews WHERE state='pending'").get()?.n, 0);
    if (end === 'wrong_moment') {
      box.version = '2';
      await check();
      assert.equal((await read()).state, 'review');
    } else if (end !== 'expire') {
      assert.equal((await read()).state, 'closed');
      assert.equal(cluster.stores.c.db.prepare('SELECT count(*) n FROM matcher_queries').get()?.n, 0);
    }
  });

test('T124 stale comparison result and a metadata outage cannot open review or count as a miss', async (t) => {
  const { box, save, check, advance, b, read, db, cluster } = await follow(t);
  await save();
  box.version = '1';
  const real = global.fetch;
  let comparisons = 0;
  t.after(() => {
    global.fetch = real;
  });
  global.fetch = async (url, init) => {
    const result = await real(url, init);
    if (String(url) === cluster.peerUrls.cCompare + '/compare') {
      comparisons++;
      if (comparisons === 1) box.version = '3';
    }
    return result;
  };
  assert.equal((await check()).state, 'incomplete');
  assert.equal(comparisons, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM reviews').get()?.n, 0);
  assert.deepEqual(
    db
      .prepare('SELECT version FROM observations ORDER BY version')
      .all()
      .map((o) => o.version),
    ['1', '3'],
  );
  const request = box.request;
  box.request = async (url, init) =>
    url.includes('/files/555?') ? new Response(null, { status: 503 }) : request(url, init);
  advance(60001);
  await ok(b('collection/check', 'POST', {}, 1));
  assert.equal((await read()).state, 'incomplete');
  assert.equal(comparisons, 1);
  advance(300001);
  await ok(b('collection/check', 'POST', {}, 1));
  assert.equal((await read()).state, 'paused');
  const status = await ok<{ pausedCheckId: string; collectionRevision: number }>(b('collection/status'));
  box.request = request;
  const { pausedCheckId, collectionRevision } = status;
  await ok(b('collection/resume', 'POST', { pausedCheckId, collectionRevision }, 1));
  assert.equal((await read()).state, 'review');
  assert.equal(comparisons, 2);
});

test('T124 cancellation overtakes an in-flight comparison, stale work and replay', async (t) => {
  const { a, url, box, save, check, read, db, cluster } = await follow(t);
  const w = await save();
  box.version = '1';
  const real = global.fetch;
  let comparisons = 0;
  t.after(() => {
    global.fetch = real;
  });
  global.fetch = async (target, init) => {
    const result = await real(target, init);
    if (String(target).endsWith('/compare')) {
      comparisons++;
      assert.equal((await a(url, 'DELETE', undefined, etag(w))).status, 204);
    }
    return result;
  };
  await check();
  assert.equal((await read()).state, 'closed');
  assert.equal(comparisons, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM reviews').get()?.n, 0);
  assert.equal(cluster.stores.c.db.prepare('SELECT count(*) n FROM matcher_queries').get()?.n, 0);
  assert.equal((await a(url + '/check', 'POST', {}, etag(w))).status, 409);
  assert.equal(comparisons, 1);
});
