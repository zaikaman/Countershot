import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoGateways, inspectBindings } from '../../server/demo/gateway.js';
import { demoIndex, Pinecone } from '../../server/integrations/pinecone.js';
import { openOwners } from '../../server/demo/owner.js';
import { clearedMedia } from '../../server/demo/inputs.js';
import { testPlanner } from '../support/workspace-planner.js';
import { fakeIndex } from '../support/pinecone.js';
import { testFolder } from '../support/demo-box.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const policy = { name_prefix: 'countershot-demo', sprite_labels: ['role:demo'] };
const root = 'http://sprite.internal/v1/gateway/';
const box = { provider: 'box', access_policy: policy, gateway_base_url: root + 'box/first' };
const host = 'countershot-demo-windows-test.svc.us-east-1.pinecone.io';
const index = {
  provider: 'custom_api',
  access_policy: policy,
  gateway_base_url: root + 'custom_api/second',
  upstream_host: host,
  base_api_url: 'https://' + host,
  provider_account_id: 'countershot-demo-sound',
  provider_info: {
    auth_method: 'custom_header',
    auth_custom_header_name: 'Api-Key',
    base_api_url: 'https://' + host,
  },
};
test('the planning gateway cannot substitute for the sound index, lose its label or change host', () => {
  const planner = {
    provider: 'custom_api',
    provider_account_id: 'countershot-demo-planning',
    gateway_base_url: root + 'custom_api/third',
    access_policy: { ...policy, sprite_labels: ['planner:countershot-demo', 'role:demo'] },
    upstream_host: 'cheapkeyai.shop',
    base_api_url: 'https://cheapkeyai.shop',
    provider_info: {
      auth_method: 'header',
      auth_header_prefix: 'Bearer',
      base_api_url: 'https://cheapkeyai.shop',
    },
  };
  const inspect = (change: object) =>
    inspectBindings({ connections: [{ ...planner, ...change }, box, index] });
  assert.equal(inspect({}).plannerGateway, planner.gateway_base_url);
  assert.equal(inspect({}).pineconeGateway, index.gateway_base_url);
  for (const change of [
    { access_policy: policy },
    { upstream_host: 'other.example' },
    { gateway_base_url: index.gateway_base_url },
    { provider_info: { ...planner.provider_info, auth_header_prefix: 'OTHER' } },
    { provider_account_id: 'countershot-production-planning' },
  ])
    assert.throws(() => inspect(change));
});
test('demo admission rejects broader grants, other hosts, extra connections and standard private gateways', () => {
  assert.equal(inspectBindings({ connections: [box, index] }).pineconeHost, host);
  for (const wrong of [
    { access_policy: { ...policy, allow_all: true } },
    { access_policy: { ...policy, sprite_labels: ['role:b'] } },
    { access_policy: { ...policy, name_prefix: '' } },
    { gateway_base_url: root + 'pinecone/private' },
    { provider_account_id: 'private' },
    { base_api_url: 'https://api.pinecone.io' },
    { provider_info: { ...index.provider_info, auth_method: 'header' } },
    { upstream_host: host + '.example.org' },
    { upstream_host: 'countershot-windows-test.svc.us-east-1.pinecone.io' },
  ])
    assert.throws(() => inspectBindings({ connections: [box, { ...index, ...wrong }] }));
  assert.throws(() => inspectBindings({ connections: [box, index, { provider: 'fly' }] }));
  assert.throws(() => inspectBindings({ connections: [index, { ...box, access_policy: {} }] }));
});
test('only the demo document gateway can contact its data plane and it rechecks on each request', async () => {
  let permitted = true,
    calls = 0;
  const base = index.gateway_base_url;
  const discover = async () => ({
    match: permitted ? 'connected' : 'restricted',
    connector: { gateway_base_url: base, usage_snippet: '' },
  });
  const request = async (url: string, init: RequestInit) => {
    calls++;
    assert.ok(url.startsWith(base + '/namespaces/'));
    assert.equal(url.includes('/indexes'), false);
    assert.equal(new Headers(init.headers).has('api-key'), false);
    assert.equal(init.redirect, 'error');
    return Response.json({ matches: [] });
  };
  assert.throws(() => new Pinecone({ base, index: 'countershot-windows', discover, request }));
  assert.throws(() => demoIndex(base, 'api.pinecone.io', discover, request));
  assert.throws(() => demoIndex(root + 'pinecone/private', host, discover, request));
  const client = demoIndex(base, host, discover, request);
  await client.verify();
  permitted = false;
  await assert.rejects(client.verify());
  assert.equal(calls, 1);
});

test('a visitor gateway refuses a changed planner binding during arrival or recovery', async (t) => {
  const original = global.fetch;
  t.after(() => {
    global.fetch = original;
  });
  global.fetch = async () => Response.json({ connections: [box, index] });
  const gateway = demoGateways({
    ...inspectBindings({ connections: [box, index] }),
    plannerGateway: root + 'custom_api/third',
  });
  await assert.rejects(gateway.box());
});

test('US2 staged visitor input survives restart, scheduled verification, replay and retirement', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-visit-schedule-'));
  const { box, flags, data } = testFolder();
  const { index, state } = fakeIndex();
  const media = await clearedMedia();
  let now = Date.now();
  let plans = 0;
  const start = () =>
    openOwners(
      dir,
      box,
      index,
      media,
      () => {},
      () => now,
      {
        ...testPlanner,
        relay: async (...args) => {
          plans++;
          return testPlanner.relay!(...args);
        },
      },
    );
  let owner = await start();
  t.after(async () => {
    await owner.cluster.stop();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  const wish = await owner.prepareWish(await owner.prepare(), now + 2400000);
  await owner.cluster.stop();
  owner = await start();
  await owner.stageForSchedule('seat-01');
  const pin = data.get('1')!;
  const db = owner.cluster.stores.b.db;
  assert.equal(db.prepare('SELECT count(*) n FROM demo_checks').get()?.n, 0);
  now += 901000;
  pin.version = '22';
  await assert.rejects(owner.queue.scheduled());
  assert.equal(db.prepare('SELECT count(*) n FROM reviews').get()?.n, 0);
  pin.version = '21';
  assert.equal(await owner.queue.scheduled(), 'complete');
  assert.equal(await owner.queue.scheduled(), 'idle');
  const reviews = db.prepare('SELECT wish_alias,instant_on_b_ms FROM reviews').all();
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0]!.wish_alias, wish.id);
  assert.ok(Math.abs(Number(reviews[0]!.instant_on_b_ms) - 7200) < 100);
  assert.equal(plans, 1);
  assert.ok(state.docs.size > 0);
  assert.equal(
    db.prepare("SELECT count(*) n FROM scans WHERE trigger='scheduled' AND finished IS NOT NULL").get()?.n,
    1,
  );
  flags.deletion = true;
  await owner.clear();
  assert.equal(state.docs.size, 0);
  assert.equal(data.size, 0);
});
