import { DatabaseSync } from 'node:sqlite';
import { registerRecordingVersion } from '../../server/store/pairs.js';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { partnerConfig } from '../../server/integrations/partners.js';
import { createServer, get } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createWorkspaces } from '../../server/workspaces.js';
import { testPlanner } from '../support/workspace-planner.js';
import type { SessionInfo } from '../../shared/contracts.js';

test('Fly sends only public homepage requests to the Sprite without carrying account parameters', async () => {
  for (const demo of [undefined, 'https://countershot-demo-test.sprites.app']) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fly-home-'));
    const service = createWorkspaces(root, 'https://countershot.fly.dev', { publicRegistration: true },
      undefined, undefined, testPlanner, demo);
    const server = createServer(service.app);
    try {
      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
      const addr = server.address();
      assert.ok(addr && typeof addr !== 'string');
      const port = addr.port;
      const visit = (path: string, method = 'GET') => new Promise<import('node:http').IncomingMessage>((resolve, reject) => {
        get({ host: '127.0.0.1', port, path, method, headers: { Host: 'countershot.fly.dev' } }, res => {
          res.resume();
          resolve(res);
        }).on('error', reject);
      });
      for (const path of ['/', '/?next=https://example.org', '/about', '/about/', '/index.html']) {
        const res = await visit(path);
        assert.equal(res.statusCode, 302);
        assert.equal(res.headers.location, (demo ?? 'https://countershot-demo-2qpm.sprites.app') + '/#');
      }
      assert.equal((await visit('/', 'HEAD')).statusCode, 302);
      assert.equal((await visit('/health')).statusCode, 200);
      for (const path of ['/login', '/signup', '/guest', '/recover', '/app'])
        assert.equal((await visit(path)).headers.location, undefined);
    } finally {
      server.close();
      await service.stop();
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    }
  }
});

test('hosted setup requires a code and cannot create a second owner', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hosted-workspaces-'));
  const origin = 'https://workspace.example';
  const setup = randomUUID();
  const hash = createHash('sha256').update(setup).digest('hex');
  assert.throws(() => createWorkspaces(root, origin), /SETUP_SHA256/);
  assert.throws(()=>createWorkspaces(root,origin,hash), /managed search agent/);
  const service = createWorkspaces(root, origin, hash,undefined,undefined,{
    mode:'relay',provider:'test-provider',model:'test',relay:async()=>{throw Error('No calls during registration');}
  });
  const server = createServer(service.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const url = 'http://127.0.0.1:' + addr.port;
  // Exercise the same Host and Origin checks as a proxy terminating TLS.
  const { request } = await import('node:http');
  async function register(username: string, code: string) {
    return new Promise<{ status: number; cookie: string }>((resolve, reject) => {
      const req = request(
        url + '/api/register',
        {
          method: 'POST',
          headers: { Host: new URL(origin).host, Origin: origin, 'Content-Type': 'application/json' },
        },
        (res) => {
          res.resume();
          resolve({ status: res.statusCode!, cookie: res.headers['set-cookie']?.[0] ?? '' });
        },
      );
      req.on('error', reject);
      req.end(JSON.stringify({ name: 'Tester', username, setup: code, password: randomUUID() }));
    });
  }
  try {
    assert.equal((await register('wrong', '')).status, 403);
    assert.equal((await register('wrong', randomUUID())).status, 403);
    const results = await Promise.all([register('first', setup), register('second', setup)]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 403]);
    const cookie = results.find((result) => result.status === 200)!.cookie;
    assert.match(cookie, /^__Host-cs_workspace=/);
    assert.match(cookie, /; Secure/);
    assert.equal((await register('third', setup)).status, 403);
  } finally {
    server.close();
    await service.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('personal workspaces keep credentials, invitation scopes and permissions separate across restarts', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'personal-workspaces-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  assert.throws(()=>createWorkspaces(root,origin),/managed search agent/);
  let service = createWorkspaces(root, origin,undefined,undefined,undefined,testPlanner);
  server.on('request', service.app);
  const signup = { name: 'Morgan', username: 'morgan', password: 'temporary password for this test' };
  type Identity = { cookie: string; csrf: string };
  function call(route: string, payload?: Record<string, unknown>, user?: Identity, source = origin) {
    return fetch(origin + '/api/' + route, {
      method: payload ? 'POST' : 'GET',
      headers: {
        Origin: source,
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
        ...(user ? { Cookie: user.cookie, 'X-CSRF-Token': user.csrf } : {}),
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
  }
  async function identity(res: Response, role: string) {
    assert.equal(res.status, 200);
    const cookie = res.headers.get('set-cookie')!;
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    const data = (await res.json()) as SessionInfo;
    assert.equal(data.role, role);
    assert.ok(!('password' in data));
    return { cookie: cookie.split(';')[0]!, csrf: data.csrfToken };
  }
  try {
    assert.equal((await call('account')).status, 401);
    assert.equal((await call('register', signup, undefined, 'https://other.invalid')).status, 403);
    assert.equal((await call('register', { ...signup, password: 'too short' })).status, 400);
    const owner = await identity(await call('register', signup), 'a');
    assert.equal((await call('register', { ...signup, username: 'MORGAN' })).status, 409);
    assert.equal((await call('account', { action: 'invite' }, { ...owner, csrf: '' })).status, 403);
    const { invite } = (await (await call('account', { action: 'invite' }, owner)).json()) as {
      invite: string;
    };
    const partner = await identity(
      await call('register', { ...signup, invite, name: 'Sasha', username: 'sasha' }),
      'b',
    );
    assert.equal((await call('register', { ...signup, invite, username: 'third' })).status, 410);
    assert.equal((await call('account', { action: 'invite' }, partner)).status, 400);
    assert.equal(
      (await call('account', { action: 'rename', name: 'Cory' }, { ...partner, csrf: owner.csrf })).status,
      403,
    );
    assert.equal(
      (await call('account', { action: 'password', current: 'incorrect', password: signup.password }, owner))
        .status,
      400,
    );
    // An existing one-way connection must never expose the other library
    // automatically. Both owners can upgrade without generating a second link.
    const { disclosureVersion } = (await (await call('consent', undefined, owner)).json()) as {
      disclosureVersion: string;
    };
    for (const [member, collectionAlias] of [
      [owner, 'alex-local'],
      [partner, 'jo-local'],
    ] as const) {
      const { invitation } = (await (await call('account', { action: 'consent' }, member)).json()) as {
        invitation: string;
      };
      const res = await fetch(origin + '/api/pairs', {
        method: 'POST',
        headers: {
          Origin: origin,
          Cookie: member.cookie,
          'X-CSRF-Token': member.csrf,
          'Idempotency-Key': randomUUID(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          invitation,
          collectionAlias,
          searchDisclosureVersion: disclosureVersion,
          featureProcessingConsent: true,
        }),
      });
      assert.equal(res.status, 201, await res.text());
    }
    const state = async (member: Identity) =>
      (await (await call('pairs/current', undefined, member)).json()) as {
        pairAlias: string;
        twoWay: string;
      };
    const { pairAlias, twoWay } = await state(owner);
    assert.equal(twoWay, 'off');
    assert.equal((await call('wishes', {}, partner)).status, 403);
    const permission = { action: 'mutual', pairAlias };
    assert.equal((await call('account', { ...permission, pairAlias: 'stale' }, owner)).status, 409);
    assert.equal((await call('account', permission, owner)).status, 200);
    assert.equal((await state(owner)).twoWay, 'waiting');
    assert.equal((await call('wishes', {}, partner)).status, 403);
    assert.equal((await call('account', permission, partner)).status, 200);
    assert.equal((await state(owner)).twoWay, 'enabled');
    assert.equal((await call('reviews', undefined, owner)).status, 200);
    assert.equal((await call('wishes', {}, { ...partner, csrf: owner.csrf })).status, 403);
    const { key } = (await (
      await call('account', { action: 'recovery', current: signup.password }, owner)
    ).json()) as { key: string };
    assert.ok(key);
    server.off('request', service.app);
    await service.stop();
    // Recreate the previous release's empty directory schema, then seed an
    // upload with private captions in each of this temporary pair's old stores.
    const directory = new DatabaseSync(path.join(root, 'accounts.sqlite'));
    const space = String(
      directory.prepare('SELECT workspace FROM members WHERE username=?').get(signup.username)!.workspace,
    );
    assert.equal(directory.prepare('SELECT COUNT(*) n FROM personal_videos').get()!.n, 0);
    directory.exec('DROP TABLE caption_tracks; DROP TABLE video_access; DROP TABLE personal_videos;');
    directory.close();
    for (const role of ['a', 'b'] as const) {
      const dir = path.join(root, space, role);
      const store = new DatabaseSync(path.join(dir, 'store.sqlite'));
      const privatePath = path.join(dir, 'media', 'rec-' + role + '.mp4');
      fs.mkdirSync(path.dirname(privatePath), { recursive: true });
      fs.writeFileSync(privatePath, role);
      const video = registerRecordingVersion(store, Date.now(), {
        recordingId: 'rec-' + role,
        ownerRole: role,
        collectionAlias: role === 'a' ? 'alex-local' : 'jo-local',
        perspectiveLabel: 'Legacy ' + role,
        byteSize: 1,
        sha256: createHash('sha256').update(role).digest('hex'),
        durationMs: 4000,
        width: 128,
        height: 128,
        displayWidth: 128,
        displayHeight: 128,
        rotationDeg: 0,
        audioStartMs: 0,
        videoStartMs: 0,
        privatePath,
      });
      store
        .prepare("INSERT INTO caption_tracks VALUES(?,3,'[]',?)")
        .run(video.versionId, new Date().toISOString());
      store.close();
    }
    service = createWorkspaces(root, origin,undefined,undefined,undefined,testPlanner);
    server.on('request', service.app);
    const profile = (await (await call('account', undefined, owner)).json()) as { partner: string };
    assert.equal(profile.partner, 'Sasha');
    const videoList = async (member: Identity) =>
      (
        (await (await call('recordings', undefined, member)).json()) as {
          items: { friends: string[]; recordingId: string; versionId: string; revision: number }[];
        }
      ).items;
    const [original] = await videoList(owner);
    assert.equal(original!.recordingId, 'rec-a');
    assert.deepEqual(original!.friends, [space]);
    assert.equal((await videoList(partner))[0]!.recordingId, 'rec-b');
    assert.equal(await (await call('recordings/rec-a/media', undefined, owner)).text(), 'a');
    assert.equal((await call('recordings/rec-a/media', undefined, partner)).status, 404);
    assert.equal((await call('recordings/rec-a/captions', undefined, partner)).status, 404);
    assert.equal((await call('recordings/rec-a/captions', undefined, owner)).headers.get('etag'), '"3"');
    const changeAccess = (who: Identity, friends: string[]) =>
      fetch(origin + '/api/recordings/rec-a/access', {
        method: 'PUT',
        headers: {
          Cookie: who.cookie,
          Origin: origin,
          'X-CSRF-Token': who.csrf,
          'Content-Type': 'application/json',
          'If-Match': original!.versionId + ':1',
        },
        body: JSON.stringify({ friends }),
      });
    assert.equal((await changeAccess(partner, [])).status, 404);
    assert.equal((await changeAccess({ ...owner, csrf: partner.csrf }, [])).status, 403);
    assert.equal((await changeAccess(owner, [randomUUID()])).status, 400);
    assert.equal((await changeAccess(owner, [])).status, 200);
    assert.equal((await changeAccess(owner, [space])).status, 409);
    server.off('request', service.app);
    await service.stop();
    service = createWorkspaces(root, origin,undefined,undefined,undefined,testPlanner);
    server.on('request', service.app);
    const persisted = await videoList(owner);
    assert.equal(persisted.length, 1);
    assert.deepEqual(persisted[0]!.friends, []);
    assert.equal(persisted[0]!.revision, 2);
    const uploadKey = randomUUID();
    const upload = (key: string) =>
      fetch(origin + '/api/recordings', {
        method: 'POST',
        headers: {
          Cookie: owner.cookie,
          Origin: origin,
          'X-CSRF-Token': owner.csrf,
          'Content-Type': 'video/mp4',
          'Idempotency-Key': key,
          'X-Request-Friends': space,
        },
        body: fs.readFileSync('fixtures/cleared/room-01.mp4'),
      });
    const fresh = await upload(uploadKey);
    assert.equal(fresh.status, 201);
    const added = (await fresh.json()) as { recordingId: string; versionId: string; friends: string[] };
    assert.deepEqual(added.friends, [space]);
    assert.deepEqual(await (await upload(uploadKey)).json(), added);
    assert.equal((await upload(randomUUID())).status, 409);
    const both = await videoList(owner);
    assert.equal(both.length, 2);
    assert.deepEqual(both.find((video) => video.recordingId === 'rec-a')!.friends, []);
    const captionRoute = 'recordings/' + added.recordingId + '/captions';
    const cues = [{ startMs: 100, endMs: 800, text: 'Private note' }];
    const put = await fetch(origin + '/api/' + captionRoute, {
      method: 'PUT',
      headers: {
        Cookie: owner.cookie,
        Origin: origin,
        'X-CSRF-Token': owner.csrf,
        'Content-Type': 'application/json',
        'If-Match': '0',
      },
      body: JSON.stringify({ versionId: added.versionId, cues }),
    });
    assert.equal(put.status, 200);
    assert.equal((await call(captionRoute, undefined, partner)).status, 404);
    assert.deepEqual(
      ((await (await call(captionRoute, undefined, owner)).json()) as { cues: unknown }).cues,
      cues,
    );
    assert.equal((await state(partner)).twoWay, 'enabled');
    assert.equal((await call('wishes', undefined, partner)).status, 200);
    const password = 'new private test passphrase';
    const reset = await identity(await call('recover', { username: signup.username, key, password }), 'a');
    assert.equal((await call('account', undefined, owner)).status, 401);
    assert.equal((await call('account', undefined, partner)).status, 200);
    assert.equal((await call('account', undefined, reset)).status, 200);
    assert.equal((await call('recover', { username: signup.username, key, password })).status, 400);
    assert.equal(
      (await call('session', { username: signup.username, password: signup.password })).status,
      401,
    );
    assert.equal((await call('session', { username: signup.username, password })).status, 200);
    const nextOwner = await identity(await call('account', { action: 'new' }, partner), 'a');
    assert.equal((await call('account', undefined, partner)).status, 401);
    const { current } = (await (await call('account', undefined, nextOwner)).json()) as { current: string };
    assert.equal((await call('account', { action: 'switch', space: current }, reset)).status, 404);
    assert.equal((await call('inbox')).status, 401);
    assert.equal((await call('inbox', undefined, partner)).status, 401);
    assert.equal((await call('friends/' + current + '/wishes', undefined, reset)).status, 404);
    assert.equal((await call('friends/' + space + '/pairs/current', undefined, nextOwner)).status, 200);
    assert.equal(
      (await call('friends/' + space + '/account', { action: 'rename', name: 'Other' }, nextOwner)).status,
      403,
    );
    const inbox = (await (await call('inbox', undefined, nextOwner)).json()) as {
      connections: { id: string; canAsk: boolean }[];
    };
    assert.deepEqual(
      inbox.connections.map((c) => [c.id, c.canAsk]),
      [[space, true]],
    );
    assert.equal(
      ((await (await call('account', undefined, nextOwner)).json()) as { current: string }).current,
      current,
    );
    const friend = await identity(await call('register', { ...signup, username: 'mira', name: 'Mira' }), 'a');
    const newLink = (await (await call('account', { action: 'invite' }, nextOwner)).json()) as {
      invite: string;
    };
    assert.equal((await call('account', { action: 'join', ...newLink }, nextOwner)).status, 409);
    assert.equal((await call('account', { action: 'join', ...newLink }, reset)).status, 409);
    const accepted = await identity(await call('account', { action: 'join', ...newLink }, friend), 'b');
    assert.equal((await call('account', { action: 'join', ...newLink }, reset)).status, 410);
    const signedIn = await identity(
      await call('session', { username: 'mira', password: signup.password }),
      'b',
    );
    assert.equal(
      (await call('account', { action: 'password', current: signup.password, password }, accepted)).status,
      200,
    );
    assert.equal((await call('account', undefined, signedIn)).status, 401);
  } finally {
    server.closeAllConnections();
    server.close();
    await service.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('US2 only an independent scheduler can claim due scopes and replay a redacted receipt', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-internal-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const origin = 'http://127.0.0.1:' + addr.port;
  const key = randomUUID() + randomUUID();
  const service = createWorkspaces(
    root,
    origin,
    undefined,
    undefined,
    undefined,
    testPlanner,
    undefined,
    undefined,
    key,
  );
  server.on('request', service.app);
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await service.stop();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const input = { runId: randomUUID(), limit: 4 };
  const post = (headers = {}, data: object = input) =>
    fetch(origin + '/internal/reconcile', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(data),
    });
  for (const h of [
    { Authorization: '' },
    { Authorization: 'Bearer wrong' },
    { Origin: origin },
    { Cookie: 'example=abc' },
    { 'Sec-Fetch-Site': 'same-origin' },
  ])
    assert.equal((await post(h)).status, 403);
  for (const data of [
    { ...input, url: origin },
    { ...input, limit: 13 },
    { ...input, runId: 'no' },
  ])
    assert.equal((await post({}, data)).status, 400);
  const response = await post();
  assert.equal(response.status, 200);
  const receipt = (await response.json()) as Record<string, unknown>;
  assert.deepEqual(await (await post()).json(), receipt);
  assert.equal((await post({}, { ...input, limit: 2 })).status, 409);
  assert.equal(receipt.trigger, 'scheduled');
  assert.equal(receipt.completed, 0);
  assert.equal(receipt.nextDue, null);
});

test('only an explicitly authorized HTTPS account can configure partner operations', () => {
  const origin = 'https://countershot.fly.dev';
  const env = {
    WORKOS_API_KEY: randomUUID(),
    WORKOS_CLIENT_ID: 'client_test',
    WORKOS_REDIRECT_URI: origin + '/auth/workos/callback',
    WORKOS_AUDIT_ORGANIZATION_ID: 'org_test',
    DEEPGRAM_API_KEY: randomUUID(),
  };
  assert.deepEqual(partnerConfig(env, origin), {});
  const enabled = {
    ...env,
    DEEPGRAM_ENABLED: 'true',
    WORKOS_AUTH_ENABLED: 'true',
    WORKOS_AUDIT_ENABLED: 'true',
  };
  assert.deepEqual(partnerConfig(enabled, 'http://127.0.0.1:4100'), {});
  assert.deepEqual(partnerConfig(enabled, 'https://countershot-demo-test.sprites.app'), {});
  assert.deepEqual(partnerConfig({ ...enabled, WORKOS_REDIRECT_URI: origin + '/wrong' }, origin), {});
  assert.deepEqual(
    partnerConfig(
      { ...enabled, WORKOS_API_KEY: 'sk_test_' + randomUUID(), WORKOS_AUDIT_CONTEXT_VERIFIED: 'true' },
      origin,
    ),
    {},
  );
  const configured = partnerConfig(
    {
      ...enabled,
      DEEPGRAM_APPROVED_SECONDS: '45',
      DEEPGRAM_RETENTION_VERIFIED: 'true',
      WORKOS_AUDIT_CONTEXT_VERIFIED: 'true',
    },
    origin,
  );
  assert.equal(configured.speech?.seconds, 45);
  assert.ok(configured.auth && configured.audit);
  assert.throws(
    () =>
      createWorkspaces(
        'unused',
        origin,
        { publicRegistration: true },
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        configured,
      ),
    /managed search agent/,
  );
});

test('production requires speech, Magic Auth and audit credentials before serving', () => {
  const origin = 'https://countershot.fly.dev';
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    DEEPGRAM_API_KEY: randomUUID(),
    DEEPGRAM_ENABLED: 'true',
    DEEPGRAM_APPROVED_SECONDS: '36000',
    DEEPGRAM_RETENTION_VERIFIED: 'true',
    WORKOS_AUTH_ENABLED: 'true',
    WORKOS_API_KEY: 'sk_' + randomUUID(),
    WORKOS_CLIENT_ID: 'client_production',
    WORKOS_REDIRECT_URI: origin + '/auth/workos/callback',
    WORKOS_AUDIT_ENABLED: 'true',
    WORKOS_AUDIT_ORGANIZATION_ID: 'org_production',
    WORKOS_AUDIT_CONTEXT_VERIFIED: 'true',
  };
  const partners = partnerConfig(env, origin);
  assert.ok(partners.auth && partners.audit && partners.speech);
  assert.equal(partners.speech.transport, 'direct');
  assert.deepEqual(partnerConfig({ ...env, DEEPGRAM_TRANSPORT: 'direct' }, origin), partners);
  const sprite = {
    ...env, DEEPGRAM_API_KEY: undefined, DEEPGRAM_TRANSPORT: 'sprite',
    DEEPGRAM_SPRITE_URL: 'https://countershot-account-adapter-2qpm.sprites.app',
    DEEPGRAM_SPRITE_TOKEN: 'fm2_' + randomUUID(), DEEPGRAM_SIGNING_KEY: 'a'.repeat(64),
  };
  assert.equal(partnerConfig(sprite, origin).speech?.transport, 'sprite');
  for (const override of [
    { DEEPGRAM_TRANSPORT: 'proxy' }, { DEEPGRAM_TRANSPORT: undefined },
    { DEEPGRAM_ENABLED: 'false' }, { DEEPGRAM_APPROVED_SECONDS: '36001' },
    { DEEPGRAM_API_KEY: env.DEEPGRAM_API_KEY }, { DEEPGRAM_SIGNING_KEY: 'short' },
    { DEEPGRAM_SPRITE_TOKEN: '' }, { DEEPGRAM_RETENTION_VERIFIED: 'false' },
    { DEEPGRAM_SPRITE_URL: sprite.DEEPGRAM_SPRITE_URL + '/other' },
    { DEEPGRAM_SPRITE_URL: 'https://countershot-demo-2qpm.sprites.app' },
    { WORKOS_AUTH_ENABLED: 'false' },
  ]) assert.throws(() => partnerConfig({ ...sprite, ...override }, origin), /invalid production/);
  for (const key of Object.keys(env).filter((k) => k !== 'NODE_ENV')) {
    assert.throws(() => partnerConfig({ ...env, [key]: undefined }, origin), /invalid production/);
  }
  for (const override of [
    { WORKOS_API_KEY: 'sk_test_' + randomUUID() },
    { DEEPGRAM_API_KEY: ' ' },
    { DEEPGRAM_SPRITE_TOKEN: sprite.DEEPGRAM_SPRITE_TOKEN },
    { DEEPGRAM_TRANSPORT: 'automatic' },
    { WORKOS_REDIRECT_URI: origin + '/other' },
    { DEEPGRAM_APPROVED_SECONDS: '0' },
  ]) assert.throws(() => partnerConfig({ ...env, ...override }, origin), /invalid production/);
  assert.throws(() => partnerConfig(env, 'https://elsewhere.invalid'), /COUNTERSHOT_ORIGIN/);
  assert.deepEqual(partnerConfig({}, 'http://localhost:4100'), {});
});
