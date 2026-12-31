import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeIndex } from '../support/pinecone.js';
import { follow } from '../support/follow.js';
import { ok } from '../support/release.js';
import { mergeCandidateBatches } from '../../server/agent/candidates.js';
import { loadThresholds } from '../../server/media/compare.js';
import { bindIndex } from '../../server/store/windows.js';

test('T199 a fixture cannot take over a provider generation or skip a new consent', async (t) => {
  const { index, state } = fakeIndex();
  const { box, save, check, b, db } = await follow(t, undefined, index);
  await save();
  box.version = '1';
  bindIndex(db, 'fixture');
  assert.equal((await check()).state, 'paused');
  assert.equal(state.calls.length, 0);
  assert.equal(db.prepare('SELECT count(*) n FROM reviews').get()?.n, 0);
  db.prepare("UPDATE pairs SET disclosure_version='2026-12-27.v1'").run();
  await b('pairs/current');
  assert.equal((await ok<{ state: string }>(b('collection/search'))).state, 'retired');
  assert.equal(state.calls.length, 0);
});

test('T199 two eligible originals tie even when the first shortlist hides one', async (t) => {
  const { index, state } = fakeIndex();
  const { box, save, check, db } = await follow(t, undefined, index);
  await save();
  box.version = '1';
  const request = box.request;
  box.request = async (url, init) => {
    const response = await request(url.replace('/files/556', '/files/555'), init);
    if (url.includes('/items?')) {
      const { entries } = (await response.json()) as { entries: Record<string, unknown>[] };
      return Response.json({ entries: [...entries, { ...entries[0], id: '556' }], next_marker: null });
    }
    if (url.includes('/files/556?')) return Response.json({ ...((await response.json()) as object), id: '556' });
    return response;
  };
  const rank = index.search.bind(index);
  index.search = async (...args) => {
    const ids = await rank(...args);
    return args[3] === 'fused' && args[2] === 20 ? ids.slice(0, 1) : ids;
  };
  assert.equal((await check()).state, 'incomplete');
  assert.equal(box.downloads, 2);
  assert.equal(state.docs.size, 4);
  assert.equal(db.prepare('SELECT count(*) n FROM scans WHERE finished IS NULL').get()?.n, 0);
  assert.equal((await check()).state, 'incomplete');
  assert.equal(box.downloads, 2);
  assert.equal(
    db.prepare("SELECT count(*) n FROM retrieval_attempts WHERE expanded=1 AND outcome='ambiguous'").get()?.n,
    1,
  );
  assert.equal(db.prepare('SELECT count(*) n FROM reviews').get()?.n, 0);
});

for (const fault of ['omitted', 'expand', 'decoy', 'stale', 'partial', 'page', 'ok'])
  test('T199 scoped search ' + fault, async (t) => {
    const { index, state } = fakeIndex();
    const { box, save, check, db, b, a, advance, read, pair } = await follow(t, undefined, index);
    assert.equal(state.calls.length, 0);
    await save();
    box.version = '1';
    state.omit = fault === 'expand' ? 20 : fault === 'omitted' ? 80 : 0;
    state.decoy = fault === 'decoy';
    state.stale = fault === 'stale';
    state.partial = fault === 'partial';
    if (fault === 'page') state.fail = 'page';
    const result = await check();
    assert.equal(result.state, ['ok', 'expand'].includes(fault) ? 'review' : 'incomplete');
    assert.equal((await a('collection/search')).status, 404);
    const status = await ok<{ state: string }>(b('collection/search'));
    assert.doesNotMatch(JSON.stringify(status), /gateway|namespace|90210|sparse|dense|555/);
    assert.equal(state.calls.filter((c) => c.name === 'upsert').length, 1);
    if (state.omit) {
      assert.deepEqual(
        state.calls.filter((c) => c.body.fusion).map((c) => c.body.top_k),
        [20, 80],
      );
      const attempt = db.prepare('SELECT * FROM retrieval_attempts WHERE expanded=1').get()!;
      assert.equal(attempt.first_hits, '[]');
      assert.throws(() => db.prepare("UPDATE retrieval_attempts SET outcome='changed' WHERE id=?").run(attempt.id!));
      if (fault === 'expand')
        assert.equal(
          db
            .prepare("SELECT count(*) n FROM retrieval_evaluation WHERE pass='expanded' AND rank=1 AND start_ms<end_ms")
            .get()?.n,
          1,
        );
      assert.doesNotMatch(JSON.stringify(attempt), /indices|landmarks|dense/);
    }
    if (fault === 'stale' || fault === 'partial' || fault === 'page') {
      state.fail = '';
      const original = [...state.docs.keys()][0]!;
      state.stale = state.partial = false;
      advance(61000);
      await ok(b('collection/check', 'POST', {}, 1));
      assert.equal((await read()).state, 'review');
      assert.equal(state.docs.has(original), true);
      assert.equal(state.calls.filter((c) => c.name === 'upsert').length, fault === 'partial' ? 2 : 1);
    }
    if (fault === 'ok') {
      await ok(b('collection/check', 'POST', {}, 1));
      assert.equal(state.calls.filter((c) => c.name === 'upsert').length, 1);
      const old = [...state.docs.keys()];
      box.version = '3';
      await ok(b('collection/check', 'POST', {}, 1));
      assert.ok(old.every((k) => !state.docs.has(k)));
    }
    await b('pairs/' + pair.pairAlias, 'DELETE', undefined, 1);
    assert.equal(state.docs.size, 0);
    assert.equal(db.prepare("SELECT count(*) n FROM search_windows WHERE state='visible'").get()?.n, 0);
  });
test('T199 retirement races a write, deletion outage stays overdue until verified', async (t) => {
  const { index, state } = fakeIndex();
  const { box, b, pair, save, check, advance, db } = await follow(t, undefined, index);
  await save();
  box.version = '1';
  state.beforeWrite = async () => {
    state.fail = 'delete';
    assert.equal((await b('pairs/' + pair.pairAlias, 'DELETE', undefined, 1)).status, 204);
  };
  await check();
  assert.ok(state.docs.size > 0);
  assert.equal(db.prepare('SELECT count(*) n FROM reviews').get()?.n, 0);
  advance(901000);
  await b('pairs/current');
  assert.equal((await ok<{ removal: string }>(b('collection/search'))).removal, 'overdue');
  state.fail = '';
  await b('pairs/current');
  assert.equal(state.docs.size, 0);
  assert.equal((await ok<{ removal: string | null }>(b('collection/search'))).removal, null);
  assert.ok(db.prepare('SELECT 1 FROM cleanup_breaches').get());
});
test('T199 full rival veto includes final page and respects dismissal and missing pages', () => {
  const result = {
    candidateAlias: 'winner',
    shiftMs: 1000,
    weightedScore: 100,
    competingLagScore: 0,
    spreadMs: 3000,
    binCount: 3,
    supportCount: 10,
    coversInstant: true,
  };
  const pages = [
    { batchIndex: 0, batchTotal: 2, results: [result] },
    { batchIndex: 1, batchTotal: 2, results: [{ ...result, candidateAlias: 'rival' }] },
  ];
  assert.equal(mergeCandidateBatches(pages, loadThresholds(), new Set()).status, 'ambiguous');
  assert.equal(mergeCandidateBatches(pages.slice(0, 1), loadThresholds(), new Set()).status, 'incomplete');
  assert.equal(mergeCandidateBatches(pages, loadThresholds(), new Set(['rival'])).status, 'matched');
});
