import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectBindings } from '../../server/demo/gateway.js';
import { demoIndex, Pinecone } from '../../server/integrations/pinecone.js';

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
