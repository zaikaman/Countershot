import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fixture, digest, ok } from '../support/release.js';
import { revoke } from '../../server/consent/revoke.js';
import { recoverRenders, runCleanupSweep } from '../../server/store/cleanup.js';
import { openRoleDatabase } from '../../server/store/database.js';

test('T087 trim, dismissal, decline, overlapping grants, expiry and withdrawal preserve originals', async (t) => {
  const f = await fixture(t);
  const { a, b, cluster } = f;
  const db = cluster.stores.b.db;
  const cut = () =>
    String(
      db.prepare('SELECT file_path FROM review_revisions WHERE file_path IS NOT NULL ORDER BY rowid DESC').get()
        ?.file_path,
    );
  const p = await f.prepare();
  const file = cut();
  assert.ok(fs.existsSync(file));
  const next = await f.preview({ startMs: 4200 }, p.revision);
  assert.ok(!fs.existsSync(file));
  const replaced = cut();
  await ok(
    b(f.review + '/decision', 'POST', { decision: 'subject_absent', reviewRevision: next.revision }, next.revision),
  );
  assert.ok(!fs.existsSync(replaced));
  assert.equal((await ok<{ state: string }>(a(f.wish))).state, 'miss');
  const decline = await f.request();
  const d = await decline.prepare();
  const declined = cut();
  await ok(b(decline.review + '/decision', 'POST', { decision: 'decline', reviewRevision: d.revision }, d.revision));
  assert.ok(!fs.existsSync(declined));
  const one = await f.request(),
    two = await f.request();
  await one.approve(await one.prepare({ expiry: new Date(f.clock() + 5000).toISOString() }));
  const first = cut();
  await two.approve(await two.prepare());
  const second = cut();
  f.advance(5000);
  await ok(b('grants'));
  assert.ok(!fs.existsSync(first) && fs.existsSync(second));
  const play = await two.ready();
  await ok(play.action());
  assert.equal((await b('pairs/' + f.pairAlias, 'DELETE', undefined, 1)).status, 204);
  assert.equal((await play.media()).ok, false);
  assert.ok(!fs.existsSync(second));
  for (const [db, table] of [
    [cluster.stores.a.db, 'local_queries'],
    [cluster.stores.c.db, 'matcher_queries'],
    [cluster.stores.b.db, 'review_revisions'],
    [cluster.stores.b.db, 'local_feature_index'],
  ] as const)
    assert.equal(db.prepare('SELECT count(*) n FROM ' + table).get()?.n, 0, table);
  for (const { db } of [cluster.stores.a, cluster.stores.b]) {
    for (const row of db.prepare('SELECT private_path FROM recording_versions').all())
      assert.equal(digest(fs.readFileSync(String(row.private_path))), digest(f.bytes));
    assert.equal(db.prepare('SELECT count(*) n FROM play_start_orders').get()?.n, 0);
    assert.equal(db.prepare("SELECT count(*) n FROM cleanup_obligations WHERE status!='verified'").get()?.n, 0);
  }
});

test('T087 outstanding cleanup survives restart and a missed deadline stays recorded', async (t) => {
  const f = await fixture(t);
  const store = f.cluster.stores.b;
  await f.approve(await f.prepare());
  const play = await f.ready();
  await ok(play.action());
  const file = String(store.db.prepare('SELECT file_path FROM grants').get()!.file_path);
  // Stop after the durable local invalidation, before notification and deletion.
  // A still holds a live lease and must fail closed on its next read.
  revoke(store.db, f.clock, play.release.grantAlias, play.release.grantRevision);
  const id = store.db.prepare('SELECT id FROM cleanup_obligations WHERE target_ref=?').get('file:' + file)!.id!;
  assert.ok(fs.existsSync(file));
  assert.equal((await play.media()).ok, false);
  assert.equal((await play.action(2, { action: 'replay' })).ok, false);
  const reopened = openRoleDatabase({ role: 'b', dbPath: store.dbPath });
  try {
    const row = () => store.db.prepare('SELECT status,attempt FROM cleanup_obligations WHERE id=?').get(id)!;
    for (const minutes of [0, 5, 15, 16]) {
      f.advance(minutes === 0 ? 0 : minutes === 5 ? 300000 : minutes === 15 ? 600000 : 60000);
      await runCleanupSweep(reopened.db, f.clock, {
        deleteTarget: async () => {
          throw Error('offline');
        },
      });
      assert.ok(fs.existsSync(file));
      assert.equal(row().status, minutes < 15 ? 'pending' : 'overdue');
    }
    await runCleanupSweep(reopened.db, f.clock);
    assert.equal(row().status, 'verified');
    assert.equal(row().attempt, 5);
    assert.ok(!fs.existsSync(file));
    assert.ok(store.db.prepare('SELECT 1 FROM cleanup_breaches WHERE obligation_id=?').get(id));
  } finally {
    reopened.close();
  }
});

test('T087 failed verification and orphaned renders get durable removal receipts', async (t) => {
  const f = await fixture(t);
  const db = f.cluster.stores.b.db;
  db.exec('UPDATE recording_versions SET display_width=7');
  assert.equal((await f.b(f.review + '/preview', 'POST', f.trim, 1)).status, 422);
  assert.equal(db.prepare('SELECT state FROM review_revisions').get()?.state, 'failed');
  assert.deepEqual(fs.readdirSync(f.root + '/b/renders'), []);
  const orphan = f.root + '/b/renders/' + crypto.randomUUID() + '.mp4';
  fs.writeFileSync(orphan, 'orphan');
  recoverRenders(db, f.clock);
  await runCleanupSweep(db, f.clock);
  assert.equal(fs.existsSync(orphan), false);
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM cleanup_obligations WHERE cause IN ('interrupted','failed') AND status='verified'",
      )
      .get()?.n,
    2,
  );
});
