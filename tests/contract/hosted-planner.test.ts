import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { hostedPlanner, hostedProvider, hostedModel, requesterPlanner } from '../../server/agent/hosted.js';
import { meteredPlanner } from '../../server/agent/budget.js';

const origin = 'https://countershot-planner-test.sprites.app';
const token = 'fm2_' + randomUUID();
test('the requester reads only a private service capability from a separate file', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-proxy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'planner.token');
  assert.throws(() => requesterPlanner(origin, file));
  fs.writeFileSync(file, 'unusable', { mode: 0o600 });
  assert.throws(() => requesterPlanner(origin, file));
  fs.writeFileSync(file, token + '\n');
  const { setup } = requesterPlanner(origin, file);
  assert.equal(setup.mode, 'relay');
  assert.ok(!JSON.stringify(setup).includes(token));
  if (process.getuid) {
    fs.chmodSync(file, 0o644);
    assert.throws(() => requesterPlanner(origin, file));
  }
});
const data = { intent: 'before', variation: { whole: 'high', lead: 'medium' } } as const;
test('the app sends only fixed categories to a private planning Sprite and rejects unsupported decisions', async () => {
  assert.throws(() => hostedPlanner(origin, undefined));
  assert.throws(() => hostedPlanner(origin + '.example.com', token));
  assert.throws(() => hostedPlanner('https://countershot-demo-test.sprites.app', token));
  let count = 0;
  const p = hostedPlanner(origin, token, async (url, init) => {
    count++;
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer ' + token);
    assert.equal(init?.redirect, 'error');
    if (count === 1) assert.equal(url, origin + '/ready');
    else {
      assert.equal(url, origin + '/plan');
      assert.deepEqual(JSON.parse(String(init?.body)), data);
    }
    return Response.json({
      provider: hostedProvider,
      model: hostedModel,
      action: count === 2 ? 'lead' : 'follow',
    });
  });
  const signal = AbortSignal.timeout(4000);
  await p.verify();
  assert.equal(await p.setup.relay!(data, signal), 'lead');
  await assert.rejects(p.setup.relay!(data, signal));
  await assert.rejects(p.setup.relay!(Object.assign({ question: 'my words' }, data), signal));
  assert.equal(count, 3);
});

test('lifetime reservations survive concurrent calls, restart, and an unknown charge', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'planning-'));
  let calls = 0;
  const s = createServer((req, res) => {
    assert.equal(req.headers.authorization, undefined);
    calls++;
    res.end(
      JSON.stringify({
        choices: [{ finish_reason: 'stop', message: { content: '{"action":"whole"}' } }],
        ...(calls < 3 ? { usage: { prompt_tokens: 210, completion_tokens: 11 } } : {}),
      }),
    );
  });
  await new Promise<void>((resolve) => s.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const a = s.address();
  assert.ok(a && typeof a !== 'string');
  const open = (file: string) =>
    meteredPlanner(
      path.join(dir, file),
      {
        mode: 'gateway',
        provider: 'test',
        model: 'test',
        endpoint: async () => 'http://127.0.0.1:' + a.port,
      },
      2,
    );
  let m = open('usage');
  const run = () => m.setup.relay!(data, AbortSignal.timeout(4000));
  const results = await Promise.allSettled([run(), run(), run()]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 2);
  await m.close();
  m = open('usage');
  await assert.rejects(run(), /limit/);
  await m.close();
  assert.equal(calls, 2);
  m = open('uncertain');
  await assert.rejects(run(), /Usage/);
  await m.close();
  m = open('uncertain');
  await assert.rejects(run(), /pending/);
  await m.close();
  assert.equal(calls, 3);
});

test('visit planning holds survive restart, isolate users and release only unused attempts', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visit-budget-'));
  let calls = 0;
  const server = createServer((req, res) => {
    req.resume();
    calls++;
    res.end(
      JSON.stringify({
        choices: [{ finish_reason: 'stop', message: { content: '{"action":"whole"}' } }],
        usage: { prompt_tokens: 211, completion_tokens: 9 },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const open = () =>
    meteredPlanner(
      path.join(dir, 'usage'),
      {
        mode: 'gateway',
        model: 'test',
        provider: 'test',
        endpoint: async () => 'http://127.0.0.1:' + address.port,
      },
      8,
    );
  let meter = open();
  t.after(async () => {
    await meter.close();
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const a = randomUUID(),
    b = randomUUID();
  const first = meter.visit(a)!;
  assert.ok(meter.visit(b));
  assert.deepEqual(meter.capacity(), { free: 0, uncertain: false });
  assert.equal(meter.visit(randomUUID()), undefined);
  const signal = AbortSignal.timeout(6000);
  await assert.rejects(meter.setup.relay!(data, signal), /limit/);
  assert.equal(await first.relay!(data, signal), 'whole');
  await meter.close();
  meter = open();
  const restored = meter.visit(a)!;
  const attempts = await Promise.allSettled(Array.from({ length: 4 }, () => restored.relay!(data, signal)));
  assert.equal(attempts.filter((r) => r.status === 'fulfilled').length, 3);
  const second = meter.visit(b)!;
  assert.equal(await second.relay!(data, signal), 'whole');
  meter.release(a);
  meter.release(b);
  await assert.rejects(second.relay!(data, signal), /allowance/);
  assert.equal(meter.capacity().free, 3);
  assert.equal(meter.visit(randomUUID()), undefined);
  assert.equal(calls, 5);
});

test('installed planners refuse missing, redirected or rolled back usage history', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'planning-resume-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'usage.sqlite');
  const resume = (minimum: number) =>
    meteredPlanner(
      file,
      {
        mode: 'gateway',
        provider: 'test',
        model: 'test',
        endpoint: async () => {
          throw Error();
        },
      },
      8,
      undefined,
      minimum,
    );
  assert.throws(() => resume(1), /unsafe/);
  assert.ok(!fs.existsSync(file));
  fs.writeFileSync(file, '', { mode: 0o600 });
  assert.throws(() => resume(1), /history/);
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file);
  db.exec(
    'CREATE TABLE inference(id INTEGER PRIMARY KEY, started INTEGER, input INTEGER, output INTEGER); INSERT INTO inference VALUES(1,1,210,9)',
  );
  db.close();
  assert.throws(() => resume(2), /history/);
  const meter = resume(1);
  assert.deepEqual(meter.capacity(), { free: 7, uncertain: false });
  await meter.close();
  fs.linkSync(file, path.join(dir, 'copy'));
  assert.throws(() => resume(1), /unsafe/);
});

test('US2 a failed cold readiness probe blocks new signals until provider identity is verified', async () => {
  let ready = false,
    calls = 0;
  const p = hostedPlanner(origin, token, async (url) => {
    if (url === origin + '/ready' && !ready) return new Response(null, { status: 503 });
    if (url === origin + '/plan') calls++;
    return Response.json({ provider: hostedProvider, model: hostedModel, action: 'whole' });
  });
  await assert.rejects(p.verify());
  await assert.rejects(p.setup.relay!(data, AbortSignal.timeout(2000)));
  assert.equal(calls, 0);
  ready = true;
  assert.equal(await p.setup.relay!(data, AbortSignal.timeout(2000)), 'whole');
  assert.equal(calls, 1);
});

test('US2 the account entry point still serves a cold wake during a planner outage', async (t) => {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const address = listener.address();
  assert.ok(address && typeof address !== 'string');
  const local = 'http://127.0.0.1:' + address.port;
  await new Promise<void>((resolve) => listener.close(() => resolve()));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-degraded-'));
  const wakeKey = randomUUID() + randomUUID();
  // Exercise the actual account entry point with no outbound provider request.
  const child = spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    globalThis.fetch = async () => new Response(null,{status:503});
    await import('./dist/scripts/workspace.js');
  `,
    ],
    {
      windowsHide: true,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        PORT: String(address.port),
        COUNTERSHOT_WORKSPACES: root,
        COUNTERSHOT_WAKE_INTERVAL: '900',
        COUNTERSHOT_WAKE_TOKEN: wakeKey,
        COUNTERSHOT_PLANNER_URL: origin,
        COUNTERSHOT_PLANNER_TOKEN: token,
      },
    },
  );
  const exit = once(child, 'close');
  t.after(async () => {
    child.kill();
    await exit;
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 });
  });
  let diagnostics = '';
  child.stderr.on('data', (chunk) => {
    diagnostics += String(chunk);
  });
  const ready = await Promise.race([
    once(child.stdout, 'data', { signal: AbortSignal.timeout(15000) }).then(([bytes]) => String(bytes)),
    exit.then(() => 'exited'),
  ]);
  assert.match(ready, /Countershot is ready/);
  assert.equal((await fetch(local + '/health')).status, 200);
  const response = await fetch(local + '/internal/reconcile', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + wakeKey, 'content-type': 'application/json' },
    body: JSON.stringify({ runId: randomUUID(), limit: 1 }),
  });
  assert.equal(response.status, 200);
  assert.equal(((await response.json()) as { trigger: string }).trigger, 'scheduled');
  assert.match(diagnostics, /Planner readiness unavailable/);
  assert.ok(!diagnostics.includes(wakeKey) && !diagnostics.includes(token));
});
