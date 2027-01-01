import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { request } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { speechAdapter } from '../../scripts/speech-adapter.js';
import { adapterOrigin, transcribe } from '../../server/integrations/speech-transport.js';
import { maxPcm, signature } from '../../server/integrations/speech-wire.js';

const connector = 'test_connection_id';
const gateway = 'http://sprite.internal/v1/gateway/deepgram/' + connector;
const grant = {
  provider: 'deepgram', connection_type: 'api_key', upstream_host: 'api.deepgram.com',
  id: connector, gateway_base_url: gateway, access_policy: {
    allow_all: false, name_prefix: 'countershot-account-adapter',
    sprite_labels: ['role:account-adapter'], allowed_endpoints: ['/v1/listen'],
  },
};
const key = 'a'.repeat(64);
const pcm = new Uint8Array([42, 1, 0, 0]);
const success = () => Response.json({ results: { channels: [{ alternatives: [{
  transcript: 'private', words: [{ word: 'private', start: 0, end: 1 }],
}] }] } });

async function fixture(t: TestContext, upstream: typeof fetch = async () => success(), db = new DatabaseSync(':memory:')) {
  const calls: string[] = [];
  const receipts: number[][] = [];
  let connections: unknown[] = [grant];
  const server = speechAdapter(db, key, connector, async (url, init) => {
    if (String(url) === 'http://sprite.internal/v1/gateway/list') return Response.json({ connections });
    calls.push(String(url));
    return upstream(url, init);
  }, (...args) => receipts.push(args));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const endpoint = 'http://127.0.0.1:' + addr.port + '/speech';
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    if (db.isOpen) db.close();
  });
  const send: typeof fetch = async (url, init) => {
    assert.equal(url, adapterOrigin + '/speech');
    assert.equal(init?.redirect, 'error');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer proxy');
    return fetch(endpoint, init);
  };
  const run = (id = randomUUID(), signal = new AbortController().signal, ttl = 60000) =>
    transcribe({ transport: 'sprite', origin: adapterOrigin, seconds: 42, signingKey: key, token: 'proxy', send },
      pcm, 'es', signal, id, Date.now() + ttl + 5000);
  return { run, calls, receipts, endpoint, db, inventory(entries: unknown[]) { connections = entries; } };
}

test('one authenticated fixed listen, no forwarding of client secrets or body logging', async t => {
  const f = await fixture(t, async (_, init) => {
    assert.equal(init?.method, 'POST');
    assert.equal(init?.redirect, 'error');
    assert.deepEqual(init?.body, pcm);
    assert.deepEqual(init?.headers, { 'content-type': 'application/octet-stream' });
    return success();
  });
  const id = randomUUID();
  const [a, b] = await Promise.all([f.run(id), f.run(id)]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  assert.deepEqual(f.calls, [gateway + '/v1/listen?model=nova-3&language=es&encoding=linear16&channels=1&sample_rate=16000&punctuate=true&utterances=true&mip_opt_out=true']);
  assert.equal(f.receipts.length, 2);
  assert.ok(f.receipts.every(row => row.length === 3 && row.every(Number.isInteger)));
  assert.deepEqual(Object.keys(f.db.prepare('SELECT * FROM used').get()!), ['id', 'expires']);
  const restarted = await fixture(t, undefined, f.db);
  assert.equal((await restarted.run(id)).status, 409);
  assert.deepEqual(restarted.calls, []);
});

test('no dispatch on invalid identity, expiry, audio, language, path or grant', async t => {
  const f = await fixture(t);
  const id = randomUUID();
  const expires = Date.now() + 30000;
  const headers = { 'content-type': 'application/octet-stream', 'x-speech-language': 'es',
    'x-speech-operation': id, 'x-speech-expires': String(expires),
    'x-speech-signature': signature(key, id, expires, 'es', pcm).toString('hex') };
  const post = (extra = {}, body = pcm, suffix = '') =>
    fetch(f.endpoint + suffix, { method: 'POST', headers: { ...headers, ...extra }, body });
  assert.equal((await fetch(f.endpoint)).status, 404);
  assert.equal((await post({}, pcm, '?url=outside')).status, 404);
  assert.equal((await post({}, pcm, '/v1/projects')).status, 404);
  for (const extra of [{ 'x-speech-operation': 'visitor' }, { 'x-speech-signature': '0'.repeat(64) },
    { 'x-speech-expires': String(Date.now() - 1) }, { 'x-speech-language': 'en' }])
    assert.equal((await post(extra)).status, 403);
  assert.equal((await post({}, new Uint8Array(4))).status, 403);
  for (const extra of [{ 'x-speech-language': 'auto' }, { 'content-type': 'application/json' },
    { 'content-encoding': 'gzip' }]) assert.equal((await post(extra)).status, 400);
  for (const size of [0, 3]) {
    const response = await post({}, new Uint8Array(size));
    assert.equal(response.status, 400);
  }
  // Reject on headers, without racing a 19 MB upload against an early socket close.
  const oversized = request(f.endpoint, { method: 'POST', headers: { ...headers, 'content-length': maxPcm + 2 } });
  oversized.flushHeaders();
  const [denied] = await once(oversized, 'response');
  assert.equal(denied.statusCode, 400);
  denied.resume();
  oversized.destroy();
  for (const entries of [[], [grant, grant], [{ ...grant, id: 'another' }],
    [{ ...grant, gateway_base_url: 'https://example.invalid' }],
    [{ ...grant, access_policy: { ...grant.access_policy, allow_all: true } }],
    [{ ...grant, access_policy: { ...grant.access_policy, allowed_endpoints: ['/v1/listen', '/v1/projects'] } }]]) {
    f.inventory(entries);
    assert.equal((await f.run()).status, 502);
  }
  assert.equal(f.calls.length, 0);
});

test('denials, redirects, malformed and oversized replies do not retry or expose upstream details', async t => {
  const responses = [
    new Response('secret', { status: 403 }), new Response('secret', { status: 429 }),
    Response.redirect('https://example.invalid'), Response.json({ error: 'secret' }),
    Response.json({ results: { channels: [] }, data: 'a'.repeat(3000001) }),
  ];
  const f = await fixture(t, async () => responses.shift()!);
  for (const status of [403, 429, 502, 502, 502]) {
    const id = randomUUID();
    const response = await f.run(id);
    assert.equal(response.status, status);
    assert.equal(await response.text(), '');
    assert.equal((await f.run(id)).status, 409);
  }
  assert.equal(f.calls.length, 5);
});

test('two requests at a time, upstream cancelled on disconnect and timeout', async t => {
  let ready!: () => void;
  const started = new Promise<void>(resolve => { ready = resolve; });
  let count = 0, cancelled = 0;
  const f = await fixture(t, async (_, init) => {
    if (++count === 2) ready();
    await once(init!.signal!, 'abort');
    cancelled++;
    throw Error('cancelled');
  });
  const stop = new AbortController();
  const disconnected = assert.rejects(f.run(randomUUID(), stop.signal));
  const timeout = f.run(randomUUID(), undefined, 1500);
  await started;
  assert.equal((await f.run()).status, 429);
  stop.abort();
  await disconnected;
  assert.equal((await timeout).status, 504);
  assert.equal(cancelled, 2);
  assert.equal(f.calls.length, 2);
});
