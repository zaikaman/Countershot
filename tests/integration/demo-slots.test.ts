import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Slots } from '../../server/demo/slots.js';
import { openOwners } from '../../server/demo/owner.js';
import { clearedMedia } from '../../server/demo/inputs.js';
import { fakeIndex } from '../support/pinecone.js';
import { testFolder } from '../support/demo-box.js';
import { ok } from '../support/release.js';
import { etag, type Wish } from '../support/follow.js';

test('role, reset, capacity, quarantine, expiry and emergency stop persist across restarts', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-slots-'));
  let now = Date.now();
  const load = () => new Slots(root, ['one', 'two'], now + 3600000, () => now);
  let slots = load();
  t.after(() => {
    slots.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const a = slots.start(),
    b = slots.start();
  assert.throws(() => slots.start());
  const switched = slots.change(a.visit, 'b');
  assert.throws(() => slots.assert(a.visit));
  slots.close();
  slots = load();
  assert.deepEqual(slots.get(a.secret), switched);
  slots.retire(switched);
  assert.throws(() => slots.get(a.secret));
  assert.throws(() => slots.start(), { code: 'sample_cleaning', status: 503, retryAt: undefined });
  await slots.sweep(async () => {
    assert.throws(() => slots.start(), { code: 'sample_cleaning', status: 503, retryAt: undefined });
    throw Error('Cleanup denied');
  });
  assert.throws(() => slots.start(), { code: 'service_unavailable' });
  now += 16000;
  await slots.sweep(async (v) => {
    assert.equal(v.generation, a.visit.generation);
  });
  const fresh = slots.start();
  assert.notEqual(fresh.visit.generation, a.visit.generation);
  assert.throws(() => slots.assert(a.visit, false));
  assert.deepEqual(slots.get(b.secret), b.visit);
  now = b.visit.expiry;
  assert.throws(() => slots.get(b.secret));
  slots.assert(fresh.visit);
  fs.writeFileSync(path.join(root, 'STOP'), '');
  assert.throws(() => slots.assert(fresh.visit));
  await slots.sweep(async () => {});
  assert.equal(slots.counts().length, 0);
});

test('prepared owner pair resumes a queued arrival on restart and verifies removal in both gateways', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-owner-'));
  const { box, flags, data } = testFolder(),
    { index, state } = fakeIndex();
  const media = await clearedMedia();
  const boot = () => openOwners(root, box, index, media, () => {});
  let owner = await boot();
  t.after(async () => {
    await owner.cluster.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const pairAlias = await owner.prepare();
  const { items } = await ok<{ items: { versionId: string; perspectiveLabel: string }[] }>(
    owner.a('/recordings'),
  );
  assert.equal(items.length, 3);
  const versionId = items.find((i) => i.perspectiveLabel === 'The drawing')!.versionId;
  const miss = await ok<Wish>(
    owner.a('/wishes', 'POST', {
      pairAlias,
      versionId,
      startMs: 7000,
      selectedMs: 11000,
      endMs: 15000,
      confirmedQuestion: 'Who laughed?',
    }),
  );
  const url = '/wishes/' + miss.wishId;
  await ok(owner.a(url + '/save', 'POST', {}, { 'if-match': '"' + etag(miss) + '"' }));
  owner.queue.add('seat-01');
  await owner.cluster.stop();
  owner = await boot();
  assert.equal(await owner.prepare(), pairAlias);
  assert.equal(await owner.queue.run(), true);
  assert.equal((await ok<Wish>(owner.a(url))).state, 'review');
  assert.ok(state.docs.size > 0);
  assert.equal(data.size, 1);
  flags.deletion = true;
  await owner.clear();
  assert.equal(state.docs.size, 0);
  assert.equal(data.size, 0);
});
