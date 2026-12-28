import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, ok } from '../support/release.js';

test('T039 automatic playback renewals do not extend an idle owner session', async (t) => {
  const f = await fixture(t);
  await f.approve(await f.prepare());
  const { action, media } = await f.ready();
  const db = f.cluster.stores.a.db;
  const session = () => db.prepare('SELECT last_seen_at, idle_expires_at FROM sessions').get()!;
  assert.equal((await action()).status, 200);
  const before = session();
  f.advance(1000);
  assert.equal((await action(2)).status, 200);
  assert.deepEqual(session(), before);
  assert.equal((await action(3, { action: 'seek' })).status, 200);
  assert.equal(session().idle_expires_at, new Date(f.clock() + 30 * 60_000).toISOString());
  db.prepare('UPDATE sessions SET idle_expires_at=?').run(new Date(f.clock() + 1100).toISOString());
  f.advance(1000);
  assert.equal((await action(4)).status, 200);
  f.advance(100);
  assert.equal((await action(5)).status, 401);
  assert.equal((await media('HEAD')).status, 401);
});

test('T107 only a current recipient sees approved placement and confirmation, even in lists', async (t) => {
  const f = await fixture(t);
  const read = () => ok<{ release?: Record<string, unknown> }>(f.a(f.wish));
  async function hidden() {
    assert.equal((await read()).release, undefined);
    const list = await ok<{ items: object[] }>(f.a('wishes'));
    assert.ok(list.items.every((item) => !('release' in item)));
  }
  const p = await f.prepare();
  await hidden();
  await f.approve(p);
  const { release } = await f.ready();
  const expected = {
    grantAlias: release.grantAlias,
    grantRevision: 1,
    startA: 4000,
    endA: 10000,
    excerptOriginA: 4000,
    durationMs: p.durationMs,
    sourceLagMs: 0,
    adjustmentMs: 0,
    label: 'Side view',
    sourceLabel: "Alex's camera",
    confirmedAt: new Date(f.clock()).toISOString(),
    expiry: f.trim.expiry,
  };
  assert.deepEqual(release, expected);
  const other = await f.b(f.wish);
  assert.equal(other.status, 404);
  assert.doesNotMatch(await other.text(), /release|Side view|startA/);
  assert.equal((await f.b('grants/' + release.grantAlias, 'DELETE', undefined, 1)).status, 204);
  await hidden();
});

test('T107 revalidate stored bounds and scope for disclosure and playback', async (t) => {
  const f = await fixture(t);
  await f.approve(await f.prepare({ expiry: new Date(f.clock() + 60000).toISOString() }));
  const { release, action } = await f.ready();
  const db = f.cluster.stores.a.db;
  const original = JSON.parse(String(db.prepare('SELECT placement FROM releases').get()!.placement));
  const set = (patch: object) =>
    db.prepare('UPDATE releases SET placement=?').run(JSON.stringify({ ...original, ...patch }));
  const read = async () => (await ok<{ release?: object }>(f.a(f.wish))).release;
  set({ adjustmentMs: 200 });
  assert.deepEqual(await read(), {
    ...release,
    adjustmentMs: 200,
    startA: 4200,
    endA: 10000,
    excerptOriginA: 4000,
    durationMs: 5800,
  });
  for (const patch of [
    { durationMs: 5999 },
    { adjustmentMs: -1 },
    { adjustmentMs: 3001 },
    { grantAlias: 'wrong' },
    { sourceVersionId: 'wrong' },
    { pairRevision: 99 },
    { scopeRevision: 99 },
  ]) {
    set(patch);
    assert.equal(await read(), undefined);
    assert.equal((await action()).ok, false);
  }
  set({});
  f.advance(60000);
  assert.equal(await read(), undefined);
});
