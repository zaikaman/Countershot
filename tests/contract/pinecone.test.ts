import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { fakeIndex } from '../support/pinecone.js';
import { project } from '../../server/media/projection.js';
import { configuredIndex } from '../../server/integrations/pinecone.js';
import { loadRoleConfig, validateSampleConfig } from '../../server/config.js';
import os from 'node:os';

const ns = randomUUID();
const q = project(
  [
    { hash: 0x081003, tMs: 0 },
    { hash: 0x101003, tMs: 12 },
  ],
  0,
  200,
)!;
const docs = [randomUUID(), randomUUID()].map((_id) => ({
  _id,
  scope: ns,
  feature: q.projectionVersion,
  dense: q.dense,
  sparse: q.sparse,
}));
const ids = docs.map((d) => d._id);
test('a lagging search replica is rechecked after insert and removal without repeating writes', async () => {
  const { index, state } = fakeIndex();
  const lsn = await index.upsert(ns, docs);
  state.behind = 1;
  await index.visible(ns, docs, lsn);
  state.behind = 1;
  await index.remove(ns, ids);
  await index.checkInventory(ns, []);
  assert.equal(state.calls.filter(c => c.name === 'search').length, 4);
  assert.equal(state.calls.filter(c => c.name === 'delete').length, 1);
  assert.equal(state.calls.filter(c => c.name === 'upsert').length, 1);
});
test('T149 headerless gateway requires scoped batch hits, read-back and retirement inventory', async () => {
  const { index, state } = fakeIndex();
  state.noSequence = true;
  const marker = await index.upsert(ns, docs);
  await index.visible(ns, docs, marker);
  assert.deepEqual((state.calls.find((c) => c.name === 'search')?.body.filter as { window: unknown }).window, { $in: ids });
  await assert.rejects(index.search(ns, q, 20, 'dense', '4'));
  await assert.rejects(index.checkInventory(ns, ids, undefined, true));
  await index.remove(ns, [ids[0]!]);
  await index.checkInventory(ns, [ids[1]!]);
  assert.equal(state.docs.size, 1);
});
test('T199 an exact sound match in another scope cannot displace or leak into a weaker authorized result', async () => {
  const { index, state } = fakeIndex();
  const other = randomUUID();
  const decoy = { ...docs[0]!, _id: randomUUID(), scope: other };
  const local = { ...docs[1]!, dense: [...q.dense].reverse(), sparse: { indices: [9], values: [1] } };
  await index.verify();
  await index.upsert(other, [decoy]);
  const lsn = await index.upsert(ns, [local]);
  for (const limit of [20, 80])
    assert.deepEqual(await index.search(ns, q, limit, 'fused', lsn), [local._id]);
  const queries = state.calls.filter(c => c.body.fusion);
  assert.deepEqual(queries.map(c => [c.ns, c.body.top_k]), [[ns, 20], [ns, 80]]);
  for (const { body } of queries) {
    assert.deepEqual(body.fusion, { type: 'rrf', rank_constant: 60 });
    assert.deepEqual((body.score_by as { type: string }[]).map(v => v.type), ['sparse_vector', 'dense_vector']);
    assert.doesNotMatch(JSON.stringify(body), /summary|compared|attempt|eligible|retrievalMs/);
  }
  assert.equal((await index.fetch(ns, [decoy._id])).size, 0);
  await index.remove(ns, [local._id]);
  assert.equal(state.docs.size, 1);
  assert.ok(state.docs.has(other + '/' + decoy._id));
});
test('T198 operator scope and pinned settings, no secret, sample or fallback', () => {
  const env = {
    COUNTERSHOT_ROLE: 'b',
    COUNTERSHOT_CONNECTOR_MODE: 'sprites_gateway',
    COUNTERSHOT_DATA_ROOT: os.tmpdir(),
    COUNTERSHOT_PINECONE_GATEWAY: 'http://sprite.internal/v1/gateway/pinecone/selected',
    COUNTERSHOT_PINECONE_INDEX: 'countershot-windows',
  };
  assert.ok(configuredIndex(loadRoleConfig(env)));
  for (const change of [
    { COUNTERSHOT_ROLE: 'c' },
    { COUNTERSHOT_ROLE: 'a' },
    { PINECONE_API_KEY: 'forbidden' },
    { COUNTERSHOT_PINECONE_GATEWAY: 'https://elsewhere.invalid' },
    { COUNTERSHOT_PINECONE_API_VERSION: 'other' },
    { COUNTERSHOT_DEPLOYED: '1', COUNTERSHOT_CONNECTOR_MODE: 'fixture' },
  ])
    assert.throws(() => loadRoleConfig({ ...env, ...change }));
  assert.throws(() => validateSampleConfig({ COUNTERSHOT_PINECONE_GATEWAY: env.COUNTERSHOT_PINECONE_GATEWAY }));
});
test('T198 schema, isolated document operations, visibility and exact deletion', async () => {
  const { index, state } = fakeIndex();
  await index.verify();
  const lsn = await index.upsert(ns, docs);
  await index.visible(ns, docs, lsn);
  await index.checkInventory(ns, ids);
  await assert.rejects(index.checkInventory(ns, [ids[1]!]));
  for (const kind of ['dense', 'sparse', 'fused'] as const)
    assert.deepEqual(await index.search(ns, q, 20, kind, lsn), ids);
  assert.deepEqual(await index.search(randomUUID(), q, 20, 'fused', '0'), []);
  const request = state.calls.find((c) => c.body.fusion)?.body;
  assert.deepEqual(request?.fusion, { type: 'rrf', rank_constant: 60 });
  assert.deepEqual(request?.include_fields, []);
  assert.doesNotMatch(JSON.stringify(state.calls), /box|time|tMs|filename|mp4|wish|Alex|Jo|question|landmarks/i);
  state.stale = true;
  await assert.rejects(index.visible(ns, docs, lsn));
  state.stale = false;
  await index.remove(ns, [ids[0]!]);
  assert.equal(state.docs.size, 1);
  state.fail = 'delete';
  await assert.rejects(index.remove(ns, [ids[1]!]), { delay: 120000 });
  await assert.rejects(index.upsert(ns, Array(101).fill(docs[0])));
  await assert.rejects(index.search('../outside', q, 20, 'dense', '0'));
});
test('T198 missing grant, schema mismatch and partial visibility fail closed', async () => {
  const { state, index } = fakeIndex();
  state.mode = 'restricted';
  await assert.rejects(index.verify());
  assert.equal(state.calls.length, 0);
  state.mode = 'connected';
  state.wrongSchema = true;
  await assert.rejects(index.verify());
  state.wrongSchema = false;
  state.partial = true;
  const lsn = await index.upsert(ns, docs);
  await assert.rejects(index.visible(ns, docs, lsn));
});
