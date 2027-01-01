import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { clearedMedia } from '../../server/demo/inputs.js';
import { testFolder } from '../support/demo-box.js';
import { fakeIndex } from '../support/pinecone.js';
import { openOwners } from '../../server/demo/owner.js';
import { listOwnerRecordings } from '../../server/store/pairs.js';
import { plannerConsentId, safeSignals, type Strategy } from '../../server/agent/planner.js';

test('a mandatory agent chooses the first tool, recovers a narrow miss and fails closed without consent or a plan', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-agent-check-'));
  const { box } = testFolder();
  const { index } = fakeIndex();
  let calls = 0,
    fail = false;
  const owner = await openOwners(root, box, index, await clearedMedia(), () => {}, Date.now, {
    mode: 'relay',
    model: 'test',
    provider: 'test-provider',
    async relay(signals) {
      calls++;
      assert.deepEqual(safeSignals(signals), signals);
      assert.equal(signals.intent, calls === 2 ? 'neutral' : 'before');
      if (fail) throw Error('Provider disconnected');
      return 'lead' as Strategy;
    },
  });
  t.after(async () => {
    await owner.cluster.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 });
  });
  const pairAlias = await owner.prepare();
  const db = owner.cluster.stores.a.db;
  const { versionId } = listOwnerRecordings(db, 'a')[0]!;
  const payload = {
    pairAlias,
    versionId,
    startMs: 1200,
    selectedMs: 5200,
    endMs: 9200,
    confirmedQuestion: 'Before he turned around',
  };
  assert.equal((await owner.a('/wishes', 'POST', payload)).status, 403);
  const consent = await (await owner.a('/consent')).text();
  assert.ok(!consent.includes('test-provider'));
  assert.equal((await owner.a('/wishes', 'POST', { ...payload, modelConsent: 'test-provider' })).status, 409);
  assert.equal(calls, 0);
  const send = async () =>
    (await (
      await owner.a('/wishes', 'POST', { ...payload, modelConsent: plannerConsentId('test-provider') })
    ).json()) as {
      state: string;
      strategy: Strategy;
      attemptsUsed: number;
      canSave: boolean;
      wishId: string;
    };
  const result = await send();
  assert.equal(result.strategy, 'lead');
  assert.equal(result.state, 'miss');
  assert.equal(result.attemptsUsed, 2);
  assert.equal(owner.cluster.stores.b.db.prepare('SELECT attempt FROM wish_instructions').get()?.attempt, 2);
  const { id } = await owner.prepareWish(pairAlias, Date.now() + 3600000);
  assert.equal(((await (await owner.a('/wishes/' + id)).json()) as { state: string }).state, 'waiting');
  fail = true;
  const failure = await send();
  assert.equal(failure.state, 'incomplete');
  assert.equal(failure.attemptsUsed, 0);
  assert.equal(failure.canSave, false);
  // A failed request cannot consume the previously authorized search or leak
  // the original question to the provider.
  assert.equal(((await (await owner.a('/wishes/' + id)).json()) as { state: string }).state, 'waiting');
  assert.equal((await owner.a('/wishes', 'POST', { ...payload, modelConsent: 'other-provider' })).status, 409);
  assert.equal(calls, 3);
  assert.equal(db.prepare('select 1 from local_queries where wish_id=?').get(failure.wishId), undefined);
  assert.throws(() => safeSignals({ intent: 'after', variation: { whole: 'high' }, question: 'private' }));
});
