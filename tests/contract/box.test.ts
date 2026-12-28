import assert from 'node:assert/strict';
import test from 'node:test';
import { follow, gateway } from '../support/follow.js';
import { ok } from '../support/release.js';

test('T134 low storage pauses before a byte is requested', async (t) => {
  const { save, check, box, b } = await follow(t, Object.assign(gateway(), { ownerStorageMiB: 0 }));
  await save();
  box.version = '1';
  assert.equal((await check()).state, 'paused');
  assert.equal((await ok<{ reason: string }>(b('collection/status'))).reason, 'storage');
  assert.equal(box.downloads, 0);
});

test('T121 rapid replacement during transfer is incomplete and never compared', async (t) => {
  const { box, check, save, db, cluster } = await follow(t);
  await save();
  box.version = '1';
  box.afterRead = () => {
    box.version = '3';
  };
  const w = await check();
  assert.equal(w.state, 'incomplete');
  assert.equal(db.prepare("SELECT count(*) n FROM observations WHERE version='2'").get()?.n, 0);
  assert.equal(cluster.stores.c.db.prepare('SELECT count(*) n FROM rerank_pages').get()?.n, 0);
});
for (const failure of [429, 503, 403])
  test('T121 unavailable list ' + failure, async (t) => {
    const { box, check, save } = await follow(t);
    await save();
    box.failure = failure;
    const w = await check();
    assert.equal(w.state, failure === 403 ? 'paused' : 'incomplete');
    assert.doesNotMatch(JSON.stringify(w), /secret link|90210/);
  });

import { verifyBox, BoxFailure } from '../../server/integrations/box.js';
test('T121 discovery denies unconnected states, wrong account and gateway changes', async () => {
  const box = gateway();
  await verifyBox(box);
  for (const state of ['available', 'none', 'restricted']) {
    box.connected = state;
    await assert.rejects(verifyBox(box), BoxFailure);
  }
  box.connected = 'connected';
  box.identity = '33';
  await assert.rejects(verifyBox(box), BoxFailure);
  box.identity = box.account;
  box.base = 'https://wrong.invalid';
  await assert.rejects(verifyBox(box), BoxFailure);
});
test('T121 marker is durable on missing page, throttle controls retry, resume observes every version', async (t) => {
  const { box, save, check, db, b, advance, read } = await follow(t);
  await save();
  const request = box.request;
  let skip = true;
  box.request = async (url, init) => {
    if (!url.includes('/items?')) return request(url, init);
    if (!url.includes('marker=next'))
      return Response.json({
        entries: [
          { type: 'folder' },
          { type: 'file', id: '555', size: box.bytes.length, parent: { id: box.folder }, file_version: { id: '1' } },
        ],
        next_marker: 'next',
      });
    if (skip) return new Response('hidden', { status: 429, headers: { 'retry-after': '120' } });
    return Response.json({ entries: [], next_marker: null });
  };
  box.version = '1';
  assert.equal((await check()).state, 'incomplete');
  const job = db.prepare('SELECT marker,next_run_at FROM scans JOIN jobs USING(id) WHERE finished IS NULL').get()!;
  assert.equal(job.marker, 'next');
  assert.equal(db.prepare('SELECT outcome FROM observations').get()?.outcome, 'pending');
  skip = false;
  advance(61000);
  await b('collection/check', 'POST', {}, 1);
  assert.equal(box.downloads, 0);
  advance(60000);
  await b('collection/check', 'POST', {}, 1);
  assert.equal((await read()).state, 'review');
  assert.equal(box.downloads, 1);
});
for (const fault of ['redirect', 'short', 'overrun', 'marker'])
  test('T121 reject ' + fault + ' and expose no import details', async (t) => {
    const { box, save, check, db } = await follow(t);
    await save();
    box.version = '11';
    const real = box.request;
    box.request = async (url, init) => {
      if (fault === 'marker' && url.includes('/items?')) return Response.json({ entries: [], next_marker: 'loop' });
      if (!url.includes('/content?')) return real(url, init);
      if (fault === 'redirect') return Response.redirect('https://untrusted.invalid/?secret=private');
      return new Response(new Uint8Array(box.bytes.length + (fault === 'short' ? -1 : 1)));
    };
    const result = await check();
    assert.ok(['incomplete', 'paused'].includes(result.state));
    assert.doesNotMatch(JSON.stringify(result), /untrusted|private-link/);
    assert.equal(db.prepare('SELECT count(*) n FROM recording_versions').get()?.n, 0);
  });
test('T121 observe v1 and v3, exclude moved cached item before comparison and invalidate a stale proposal', async (t) => {
  const { box, save, check, db, b, cluster, read } = await follow(t);
  await save();
  box.version = '1';
  const real = global.fetch;
  t.after(() => {
    global.fetch = real;
  });
  let compares = 0;
  global.fetch = async (url, init) => {
    if (String(url).endsWith('/compare')) {
      compares++;
      assert.doesNotMatch(String(init?.body), /90210|countershot-input|sprite.internal/);
    }
    return real(url, init);
  };
  await check();
  assert.equal(compares, 1);
  box.parent = '42';
  const r = await b('reviews');
  assert.ok(r.status === 503 || r.status === 200);
  assert.equal(db.prepare("SELECT count(*) n FROM reviews WHERE state='pending'").get()?.n, 0);
  await b('pairs/current');
  assert.equal((await read()).state, 'waiting');
  box.parent = box.folder;
  box.version = '3';
  await check();
  assert.equal(compares, 2);
  assert.deepEqual(
    db
      .prepare('SELECT version FROM observations ORDER BY version')
      .all()
      .map((x) => x.version),
    ['1', '3'],
  );
  assert.equal(box.downloads, 2);
  await b('pairs/' + (await read()).pairAlias, 'DELETE', undefined, 1);
  assert.equal(cluster.stores.c.db.prepare('select count(*) n from matcher_queries').get()?.n, 0);
});
