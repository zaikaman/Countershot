import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeIndex } from '../support/pinecone.js';
import type { WindowDocument } from '../../server/integrations/pinecone.js';
import { outputBox } from '../support/output.js';
import { digest, fingerprint } from '../../scripts/release.js';
import { checkBox, checkGrants, checkIndex, trace } from '../../scripts/inspect.js';
import { follow } from '../support/follow.js';
import { gatewayRead } from '../../server/integrations/discovery.js';

test('T152 retry a cold read with a fresh deadline and preserve explicit denials', async () => {
  for (const status of [0, 500, 403, 429]) {
    const signals = new Set<unknown>();
    const response = await gatewayRead(async (_, init) => {
      signals.add(init.signal);
      if (signals.size === 1 && !status) throw new DOMException('wake', 'TimeoutError');
      return new Response(null, { status: signals.size === 1 ? status : 200 });
    }, 'http://sprite.internal/', {});
    assert.equal(signals.size, status === 403 || status === 429 ? 1 : 2);
    assert.equal(response.status, signals.size === 1 ? status : 200);
  }
});

test('T148 a reset requires an independent complete grant inventory', () => {
  const none = {service_grants: [], service_grants_truncated: false};
  checkGrants('c', none);
  assert.throws(() => checkGrants('a', none));
  assert.throws(() => checkGrants('c', {...none, service_grants_truncated: true}));
  assert.throws(() => checkGrants('c', {...none, service_grants: [
    {id: 'c-to-b-http', source_ref: 'default/countershot-c', target_ref: 'default/countershot-b/http', service_name: 'http'},
  ]}));
});

test('T025, T149 pinned read, private write and fail closed on version or scope change', async () => {
  const box = outputBox();
  box.bytes = Buffer.from('disposable');
  box.version = '3';
  const pin = { item: '555', version: '3', sha256: digest(box.bytes) };
  await checkBox(box, pin, false);
  assert.equal(box.writes, 0);
  await checkBox(box, pin, true);
  assert.equal(box.writes, 1);
  box.parent = '4321';
  await assert.rejects(checkBox(box, pin, true));
  box.parent = box.folder;
  box.afterRead = () => {
    box.version = '4';
  };
  await assert.rejects(checkBox(box, pin, true));
  assert.equal(box.writes, 1);
});
test('T025 follows every Box marker and refuses incomplete or duplicate listings before transfer', async () => {
  const box = outputBox();
  box.bytes = Buffer.from('disposable');
  box.version = '3';
  const pin = { item: '555', version: '3', sha256: digest(box.bytes) };
  const read = box.request;
  const marker = 'next+/?&=';
  let mode = 'later';
  box.request = async (url, init) => {
    const u = new URL(url);
    if (!u.pathname.endsWith('/folders/1234/items')) return read(url, init);
    const page = (await (await read(url, init)).json()) as { entries: unknown[] };
    if (!u.searchParams.has('marker')) {
      return Response.json({ entries: mode === 'later' ? [] : page.entries, next_marker: marker });
    }
    assert.equal(u.searchParams.get('marker'), marker);
    if (mode === 'broken') return new Response(null, { status: 503 });
    if (mode === 'loop') return Response.json({ entries: [], next_marker: marker });
    if (mode === 'missing') return Response.json({ entries: [] });
    if (mode === 'offset') return Response.json({ entries: [], limit: 100, offset: 0 });
    if (mode === 'terminal') return Response.json({ entries: [], limit: 100, order: [] });
    return Response.json(page);
  };
  await checkBox(box, pin, false);
  assert.equal(box.pages, 2);
  for (mode of ['duplicate', 'broken', 'loop', 'missing', 'offset']) await assert.rejects(checkBox(box, pin, true));
  mode = 'terminal';
  await checkBox(box, pin, false);
  assert.equal(box.downloads, 2);
  assert.equal(box.writes, 0);
});
test('T025 provider evidence requires all rankings, scoped results and cleanup on failure', async () => {
  const { index, state } = fakeIndex();
  await checkIndex(index);
  assert.equal(state.docs.size, 0);
  const writes = state.calls.filter((x) => x.name === 'upsert');
  assert.equal(new Set(writes.map((x) => x.ns)).size, 2);
  const groups = writes.map((w) => w.body.documents as WindowDocument[]);
  assert.deepEqual(groups.map((docs) => docs.length), [2, 1]);
  const [first, second] = groups[0]!;
  const decoy = groups[1]![0]!;
  const searches = state.calls.filter(
    (c) => c.name === 'search' && c.body.top_k === 20 && c.body.score_by instanceof Array && c.body.score_by.length === 2,
  );
  assert.equal(searches.length, 1);
  assert.equal(searches[0]!.ns, first!.scope);
  assert.notEqual(first!.scope, decoy.scope);
  const scores = searches[0]!.body.score_by as [{ sparse_values: unknown }, { values: unknown }];
  assert.deepEqual(scores[0].sparse_values, decoy.sparse);
  assert.deepEqual(scores[1].values, decoy.dense);
  const similarity = (d: WindowDocument) => [
    d.dense.reduce((sum, v, i) => sum + v * decoy.dense[i]!, 0),
    d.sparse.indices.reduce((sum, id, i) => {
      const weight = decoy.sparse.values[decoy.sparse.indices.indexOf(id)] ?? 0;
      return sum + weight * d.sparse.values[i]!;
    }, 0),
  ];
  for (const i of [0, 1]) {
    assert.ok(similarity(decoy)[i]! > similarity(first!)[i]!);
    assert.ok(similarity(first!)[i]! > similarity(second!)[i]!);
  }
  const query = index.search.bind(index);
  index.search = async (...args) => (await query(...args)).reverse();
  await assert.rejects(checkIndex(index));
  assert.equal(state.docs.size, 0);
  index.search = query;
  state.partial = true;
  await assert.rejects(checkIndex(index));
  assert.equal(state.docs.size, 0);
  state.partial = false;
  state.decoy = true;
  await assert.rejects(checkIndex(index));
  assert.equal(state.docs.size, 0);
});
test('T147 private service secrets do not enter deployment fingerprints', () => {
  const env = { COUNTERSHOT_ROLE: 'a', COUNTERSHOT_SVC_A_TO_C_SECRET: 'first' };
  assert.equal(fingerprint(env), fingerprint({ ...env, COUNTERSHOT_SVC_A_TO_C_SECRET: 'second' }));
  assert.notEqual(fingerprint(env), fingerprint({ ...env, COUNTERSHOT_ROLE: 'b' }));
});

test('T151 and T215 link only a scheduled review to its own ranked Box version', async (t) => {
  const { index } = fakeIndex();
  const { save, db, cluster, box, advance } = await follow(t, undefined, index);
  const wish = await save();
  await assert.rejects(trace(db, wish.wishId));
  box.version = '1';
  advance(900001);
  await cluster.maintain(true);
  const evidence = await trace(db, wish.wishId);
  assert.equal(evidence.review, true);
  assert.equal(evidence.combined, false);
  await assert.rejects(trace(db, wish.wishId, box));
  db.exec("UPDATE scans SET trigger='manual'");
  await assert.rejects(trace(db, wish.wishId));
});
