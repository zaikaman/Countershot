import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture, ok, signIn } from '../support/release.js';

test('T083 private revision, digest acknowledgment, conditional edits and decisions', async (t) => {
  const { a, b, review, trim, preview, approval, ack, ready, cluster } = await fixture(t);
  assert.equal((await a(review)).status, 404);
  assert.equal((await b(review)).headers.get('etag'), '"1"');
  for (const edit of [{ startMs: 0 }, { endMs: 7000 }, { startMs: 8000 }, { endMs: 12000 }, { startMs: 4500.5 }])
    assert.equal((await b(review + '/preview', 'POST', { ...trim, ...edit }, 1)).status, 422);
  const first = await preview();
  const decision = (body: object, revision: number, key = crypto.randomUUID() as string) =>
    b(review + '/decision', 'POST', body, revision, { 'idempotency-key': key });
  assert.equal((await b(review + '/media')).status, 200);
  assert.equal((await decision(approval(first), first.revision)).status, 409);
  assert.equal((await ack({ ...first, previewDigest: 'f'.repeat(64) })).status, 409);
  assert.equal((await ack(first)).headers.get('etag'), '"2"');
  const p = await preview({ startMs: 4400 }, 2);
  assert.equal(p.previewedAt, null);
  assert.equal((await ack(first)).status, 409);
  assert.equal((await decision(approval(first), 2)).status, 409);
  assert.equal((await b(review + '/media?revision=2')).ok, false);
  assert.equal((await ack(p)).ok, false);
  assert.equal((await b(review + '/media', 'HEAD')).status, 200);
  assert.equal((await ack(p)).ok, false);
  assert.equal((await b(review + '/media')).status, 200);
  await ok(
    b(review + '/acknowledge', 'POST', { reviewRevision: p.revision, previewDigest: p.previewDigest }, p.revision),
  );
  for (const edit of [
    { recipientLabel: 'Pat' },
    { rights: 'save' },
    { subjectConfirmed: false },
    { previewDigest: first.previewDigest },
    { purpose: 'save' },
  ])
    assert.equal((await decision({ ...approval(p), ...edit }, 3)).ok, false);
  await ok(decision(approval(p), 3, 'same'));
  await ok(decision(approval(p), 3, 'same'));
  assert.equal((await decision(approval(p), 3)).ok, false);
  assert.equal((await b(review + '/preview', 'POST', trim, 3)).ok, false);
  assert.equal((await ready()).release.durationMs, 5600);
  assert.equal((await ok<{ items: unknown[] }>(b('reviews'))).items.length, 0);
  assert.equal((await ok<{ items: unknown[] }>(b('grants'))).items.length, 1);
  assert.equal((await a('grants')).status, 404);
  assert.equal(cluster.stores.b.db.prepare('SELECT count(*) n FROM grants').get()?.n, 1);
  await b('session', 'DELETE');
  assert.equal((await b('grants')).status, 401);
});

test('T083 concurrent approve and decline have one winner', async (t) => {
  const f = await fixture(t);
  const p = await f.prepare();
  const results = await Promise.all(
    [f.approval(p), { decision: 'decline', reviewRevision: p.revision }].map((body) =>
      f.b(f.review + '/decision', 'POST', body, p.revision),
    ),
  );
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal((await ok<{ state: string }>(f.a(f.wish))).state, results[0]!.ok ? 'ready' : 'closed');
});

test('T083 session changes and deadline invalidate pending approval', async (t) => {
  const f = await fixture(t);
  const p = await f.prepare({ expiry: new Date(f.clock() + 1500).toISOString() });
  const other = await signIn(f.cluster, 'b');
  assert.equal((await other(f.review + '/decision', 'POST', f.approval(p), p.revision)).ok, false);
  assert.equal(
    (
      await other(
        f.review + '/acknowledge',
        'POST',
        { reviewRevision: p.revision, previewDigest: p.previewDigest },
        p.revision,
      )
    ).ok,
    false,
  );
  f.advance(1500);
  assert.equal((await f.b(f.review + '/decision', 'POST', f.approval(p), p.revision)).ok, false);
  assert.equal((await f.b(f.review + '/media')).ok, false);
  assert.equal((await f.a(f.wish + '/media')).ok, false);
});
