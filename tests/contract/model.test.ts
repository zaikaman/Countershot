import assert from 'node:assert/strict';
import test from 'node:test';
import { follow } from '../support/follow.js';
test('T122 policy mode has no paid work and rejects unsolicited consent', async (t) => {
  const { cluster, a } = await follow(t);
  const r = await a('consent');
  assert.equal(((await r.json()) as { modelMode: string }).modelMode, 'policy');
  assert.equal(cluster.stores.a.db.prepare('select count(*) n from model_decisions').get()?.n, 0);
});

import { modelSetup, planWindows } from '../../server/agent/model.js';
import { reconcileDecision, recoverBilling } from '../../server/store/decisions.js';

test('T122 direct and gateway planning, malformed output, dropped response and recovery', async (t) => {
  const { cluster, miss } = await follow(t);
  const db = cluster.stores.a.db;
  const direct = modelSetup({
    aiMode: 'direct',
    aiModel: 'planner',
    aiApiKey: 'private',
    aiBaseUrl: 'https://example.org/v1',
  });
  assert.equal(modelSetup({ aiMode: 'direct', aiModel: 'planner' }).mode, 'unavailable');
  assert.equal(
    modelSetup({ aiMode: 'direct', aiModel: 'planner', aiApiKey: 'private', aiBaseUrl: 'http://unsafe' }).mode,
    'unavailable',
  );
  let calls = 0;
  let result = '{"action":"try_window_3"}';
  let gateway = false;
  const request = async (url: string, init: RequestInit) => {
    ++calls;
    assert.equal(
      url,
      gateway
        ? 'http://sprite.internal/v1/gateway/test/abc/v1/chat/completions'
        : 'https://example.org/v1/chat/completions',
    );
    assert.equal(new Headers(init.headers).get('authorization'), gateway ? null : 'Bearer private');
    const body = JSON.parse(String(init.body));
    assert.deepEqual(body, {
      model: 'planner',
      messages: [
        {
          role: 'user',
          content: JSON.stringify({ signal: 'weak', eligible: ['try_window_2', 'try_window_3'], attemptsLeft: 2 }),
        },
      ],
    });
    if (!result) throw Error('dropped');
    return Response.json({ choices: [{ message: { content: result } }] });
  };
  const run = (key: string, consent = true, setup = direct) =>
    planWindows(db, setup, miss.wishId, 1, key, consent, () => true, request);
  assert.equal(await run('first', false), null);
  assert.equal(calls, 0);
  assert.equal(await run('first'), 'try_window_3');
  assert.equal(await run('first'), 'try_window_3');
  assert.equal(calls, 1);
  result = '{"action":"approve"}';
  assert.equal(await run('invalid'), null);
  result = '{"action":"try_window_2","extra":1}';
  assert.equal(await run('extra'), null);
  gateway = true;
  const gw = modelSetup({ aiMode: 'gateway', aiModel: 'planner', aiConnector: 'test' }, async () => ({
    match: 'connected',
    connector: {
      gateway_base_url: 'http://sprite.internal/v1/gateway/test/abc',
      usage_snippet: 'POST /v1/chat/completions',
    },
  }));
  result = '{"action":"try_window_2"}';
  assert.equal(await run('gateway', true, gw), 'try_window_2');
  gateway = false;
  result = '';
  await run('drop');
  recoverBilling(db);
  const count = calls;
  assert.equal(await run('later'), null);
  assert.equal(calls, count);
  const id = String(db.prepare("SELECT id FROM model_decisions WHERE outcome='unknown'").get()!.id);
  reconcileDecision(db, id, 'charged', 'receipt-verified');
  await run('drop');
  assert.equal(calls, count);
  assert.equal(db.prepare('SELECT state FROM wishes').get()?.state, 'miss');
});

import { reserveDecision } from '../../server/store/decisions.js';
test('T122 timeout and crash after reservation block paid work but permit saved follow-up', async (t) => {
  const { cluster, miss, save, check, box } = await follow(t);
  const db = cluster.stores.a.db;
  const setup = modelSetup({
    aiMode: 'direct',
    aiModel: 'planner',
    aiApiKey: 'fake',
    aiBaseUrl: 'https://planner.invalid/v1',
  });
  let calls = 0;
  const timed = () =>
    planWindows(
      db,
      setup,
      miss.wishId,
      1,
      'timeout',
      true,
      () => true,
      async (_url, options) => {
        calls++;
        return new Promise<Response>((_, reject) =>
          options.signal!.addEventListener('abort', () => reject(Error('timeout'))),
        );
      },
    );
  const reserved = reserveDecision(db, miss.wishId, 1, 'interrupted');
  assert.ok(reserved.id);
  recoverBilling(db);
  assert.equal(await timed(), null);
  assert.equal(calls, 0);
  reconcileDecision(db, reserved.id, 'not_charged', 'verified receipt');
  assert.equal(await timed(), null);
  assert.equal(await timed(), null);
  assert.equal(calls, 1);
  assert.equal((await save()).state, 'waiting');
  box.version = '1';
  assert.equal((await check()).state, 'review');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM model_decisions WHERE outcome='unknown'").get()?.n, 1);
});
