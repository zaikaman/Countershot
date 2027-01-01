import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { createWorkspaces } from '../../server/workspaces.js';
import { testPlanner } from '../support/workspace-planner.js';
import type { GuestMailer } from '../../server/guest-access.js';
import { guestMail } from '../../server/guest-mail.js';
import type { EventHome } from '../../shared/events.js';

async function guestServer(t: TestContext, deliver?: GuestMailer, send?: typeof fetch) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-guest-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const letters: Parameters<GuestMailer>[0][] = [];
  const mail: GuestMailer = async (m) => {
    letters.push(m);
    await deliver?.(m);
  };
  const open = (setupHash?: string) => createWorkspaces(root, origin, setupHash, mail,undefined,testPlanner,undefined,undefined,undefined,
    send ? {auth:{client:'client_test',key:randomUUID(),callback:origin+'/auth/workos/callback',send}} : {});
  let work = open();
  server.on('request', work.app);
  t.after(async () => {
    server.close();
    await work.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const call = async (
    url: string,
    body?: unknown,
    headers: Record<string, string> = {},
    status = 200,
    method = body ? 'POST' : 'GET',
  ) => {
    const res = await fetch(origin + '/api/' + url, {
      method,
      headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, status, url);
    return res;
  };
  async function login(res: Response) {
    const session = (await res.json()) as { username: string; csrfToken: string };
    return {
      username: session.username,
      headers: { Cookie: res.headers.get('set-cookie')!.split(';')[0]!, 'X-CSRF-Token': session.csrfToken },
    };
  }
  const creds = { username: 'rae', password: randomUUID() };
  const host = await login(await call('register', { name: 'Rae', ...creds }));
  const event = async (body?: unknown) =>
    (await (await call('events', body, host.headers)).json()) as EventHome;
  const g = (await event({ action: 'create', name: 'Private meeting', consent: true })).events[0]!;
  const renew = async () =>
    (await event({ action: 'invite', eventId: g.id, revision: (await event()).events[0]!.revision })).invite!;
  async function restart(setupHash?: string) {
    server.removeListener('request', work.app);
    await work.stop();
    work = open(setupHash);
    server.on('request', work.app);
  }
  return { origin, root, letters, call, login, host, creds, event, g, renew, restart };
}

test('guest links require proof and current invitation, never link accounts, and survive restart', async (t) => {
  const { root, letters, call, login, host, creds, event, g, renew, restart } = await guestServer(t);
  const email = 'rae@example.test';
  const link = async (invite = '') => {
    const res = await call('guest/link', { email, name: 'Rae', invite }, {}, 202);
    assert.deepEqual(await res.json(), { accepted: true });
    return { email, invite, code: letters.at(-1)?.text.match(/#verify=([A-Za-z0-9_-]{43})/)?.[1] };
  };
  await link();
  assert.equal(letters.length, 0);
  const stale = await link(await renew());
  const invite = await renew();
  await call('guest/verify', stale, {}, 410);
  const old = await link(invite);
  const db = new DatabaseSync(path.join(root, 'accounts.sqlite'));
  try {
    assert.notEqual(db.prepare('SELECT hash FROM guest_links').get()!.hash, old.code);
    db.exec('UPDATE guest_links SET expiry=0');
  } finally {
    db.close();
  }
  await call('guest/verify', old, {}, 410);
  await restart();
  const replaced = await link(invite);
  const fresh = await link(invite);
  await call('guest/verify', replaced, {}, 410);
  await call('guest/verify', { ...fresh, email: 'other@example.test' }, {}, 410);
  const guest = await login(await call('guest/verify', fresh));
  const h = guest.headers;
  assert.notEqual(host.username, guest.username);
  await call('guest/verify', fresh, {}, 410);
  await call('guest/link', { email }, h, 409);
  assert.deepEqual(((await (await call('events', undefined, h)).json()) as EventHome).events, []);
  await call('events', { action: 'join', invite, consent: false }, h, 400);
  await call('events', { action: 'join', invite, consent: true }, h);
  await call('events', { action: 'create', name: 'Invalid', consent: true }, h, 403);
  for (const action of ['recovery', 'new', 'password', 'invite']) await call('account', { action }, h, 403);
  await call('account', { action: 'notices', enabled: true }, { Cookie: h.Cookie }, 403);
  const settings = (await (await call('account', { action: 'notices', enabled: true }, h)).json()) as {
    guest: { notices: boolean };
  };
  assert.equal(settings.guest.notices, true);
  assert.ok(!JSON.stringify(await event()).includes(email));
  await call('session', undefined, h, 204, 'DELETE');
  await call('account', undefined, h, 401);
  await restart();
  const returning = await login(await call('guest/verify', await link()));
  assert.equal(returning.username, guest.username);
  const again = (await (await call('events', undefined, returning.headers)).json()) as EventHome;
  assert.equal(again.events[0]?.id, g.id);
  await call('account', { action: 'notices', enabled: false }, returning.headers);
  assert.equal((await login(await call('session', creds))).username, host.username);
});

test('an invited guest sees a refused delivery and can retry without exposing the mailbox', async (t) => {
  let failed = true;
  const { letters, call, renew, restart } = await guestServer(t, async ({ to }) => {
    if (failed) throw Error('Private delivery detail for ' + to);
  });
  const email = 'friend@example.test';
  const invite = await renew();
  const body = { email, invite, name: 'June' };
  const proof = () => ({ email, invite, code: letters.at(-1)!.text.match(/#verify=([\w-]+)/)![1] });
  const rejected = await call('guest/link', body, {}, 503);
  const message = await rejected.text();
  assert.match(message, /couldn’t send/);
  assert.doesNotMatch(message, /Private delivery|friend@|verify=/);
  await call('guest/verify', proof(), {}, 410);
  failed = false;
  await call('guest/link', body, {}, 202);
  await call('guest/verify', proof());
  failed = true;
  const known = await call('guest/link', { email }, {}, 202);
  const unknown = await call('guest/link', { email: 'new@example.test' }, {}, 202);
  assert.equal(await known.text(), await unknown.text());
  await restart();
  assert.equal(letters.length, 3);
  await call('guest/verify', { ...proof(), invite: '' }, {}, 410);
});

test('late refusal cannot erase a newer link and a revoked invitation cannot report success', async (t) => {
  function gate() {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => { resolve = done; });
    return { promise, resolve };
  }
  const pending = gate();
  const started = gate();
  const slow = gate();
  const queued = gate();
  let calls = 0;
  const { letters, call, renew } = await guestServer(t, async () => {
    calls++;
    if (calls === 1) {
      started.resolve();
      await pending.promise;
      throw Error('Rejected');
    }
    if (calls === 3) {
      queued.resolve();
      await slow.promise;
    }
  });
  const invite = await renew();
  const email = 'return@example.test';
  const body = { email, invite, name: 'May' };
  try {
    const first = call('guest/link', body, {}, 503);
    await Promise.race([started.promise, first.then(() => assert.fail('Request completed before delivery'))]);
    await call('guest/link', body, {}, 202);
    pending.resolve();
    await first;
    const code = letters[1]!.text.match(/#verify=([\w-]+)/)![1];
    await call('guest/verify', { email, invite, code });
    const inFlight = call('guest/link', body, {}, 410);
    await Promise.race([queued.promise, inFlight.then(() => assert.fail('Request completed before delivery'))]);
    await renew();
    slow.resolve();
    await inFlight;
    await call('guest/verify', { email, invite, code: letters[2]!.text.match(/#verify=([\w-]+)/)![1] }, {}, 410);
  } finally {
    pending.resolve();
    slow.resolve();
  }
});

test('guest mail requires explicit activation and validates the implicit TLS port', () => {
  const env = {
    COUNTERSHOT_SMTP_HOST: 'smtp.example.test',
    COUNTERSHOT_MAIL_FROM: 'team@example.test',
    COUNTERSHOT_SMTP_USER: 'test',
    COUNTERSHOT_SMTP_PASSWORD: randomUUID(),
  };
  assert.equal(guestMail(env), undefined);
  const enabled = { ...env, COUNTERSHOT_GUEST_MAIL: 'enabled' };
  assert.equal(typeof guestMail(enabled), 'function');
  for (const port of ['0', ' 465', '65536', '465.0', '465x', ''])
    assert.throws(() => guestMail({ ...enabled, COUNTERSHOT_SMTP_PORT: port }), /Invalid guest mail port/);
});

test('idle and revoked sessions allow fresh WorkOS and guest sign-in without reviving the old session', async (t) => {
  const { root, host, call, login, creds } = await guestServer(t, undefined, async () => {
    throw Error('Starting sign-in should not exchange a code');
  });
  const start = { invite: '', name: '' };
  const guest = { email: 'return@example.test', ...start };
  const profile = await (await call('account', undefined, host.headers)).json() as { current: string };
  const store = new DatabaseSync(path.join(root, profile.current, 'a', 'store.sqlite'));
  try {
    const idle = new Date(Date.now() + 60000).toISOString();
    store.prepare('UPDATE sessions SET idle_expires_at=?').run(idle);
    await call('authkit', start, host.headers, 403);
    await call('guest/link', guest, host.headers, 409);
    assert.equal(store.prepare('SELECT idle_expires_at FROM sessions').get()?.idle_expires_at, idle);
    store.prepare('UPDATE sessions SET idle_expires_at=?').run(new Date(Date.now() - 1000).toISOString());
    await call('session', undefined, host.headers, 401);
    const next = await call('authkit', start, host.headers);
    assert.ok(next.headers.get('set-cookie')?.includes('_workos='));
    await call('session', undefined, host.headers, 401);
    const other = await login(await call('session', creds));
    store.prepare('UPDATE sessions SET revoked_at=?').run(new Date().toISOString());
    await call('guest/link', guest, other.headers, 202);
    await call('session', undefined, other.headers, 401);
  } finally {
    store.close();
  }
});

test('AuthKit binds both proofs, rotates sessions, rejects replay and never consumes an event', async (t) => {
  let subject = 'user_host',
    verified = true,
    exchanges = 0;
  const { origin, host, call, renew } = await guestServer(t, undefined, async (url, init) => {
    assert.equal(String(url), 'https://api.workos.com/user_management/authenticate');
    assert.equal(JSON.parse(String(init?.body)).code_verifier.length, 43);
    exchanges++;
    return Response.json({
      authentication_method: 'MagicAuth',
      access_token: randomUUID(),
      user: { id: subject, email: 'same@example.test', email_verified: verified },
    });
  });
  const invite = await renew();
  async function start(link = false, event = invite, guest = false) {
    const r = link
      ? await call('account', { action: 'authkit' }, host.headers)
      : await call('authkit', { invite: event, name: event ? 'Kai' : '', guest });
    const target = new URL(((await r.json()) as { url: string }).url);
    assert.ok(!target.href.includes(invite));
    assert.equal(target.searchParams.get('code_challenge_method'), 'S256');
    const cookie = r.headers.get('set-cookie')!.split(';')[0]!;
    const url = origin + '/auth/workos/callback?code=unit&state=' + target.searchParams.get('state');
    return (wrong = false) =>
      fetch(url, {
        redirect: 'manual',
        headers: { Cookie: wrong ? '' : cookie + (link ? '; ' + host.headers.Cookie : '') },
      });
  }
  // The callback alone never grants access to an unconnected owner's library.
  const firstLogin = await start(false, '');
  const setup = await firstLogin();
  assert.equal(setup.status, 303);
  assert.equal(setup.headers.get('location'), '/signup?workos=finish');
  assert.equal(setup.headers.get('set-cookie'), null);
  assert.equal((await firstLogin()).status, 403);
  assert.equal(((await (await call('account', undefined, host.headers)).json()) as {authKit: string}).authKit, 'available');
  const link = await start(true);
  assert.equal((await link()).headers.get('location'), '/app#account');
  await call('account', undefined, host.headers, 401);
  assert.equal((await link()).status, 403);
  const login = await start();
  assert.equal((await login(true)).status, 403);
  assert.equal(exchanges, 2);
  const direct = await (await start(false, ''))();
  assert.equal(direct.headers.get('location'), '/app');
  const result = await (await start())();
  assert.equal(result.headers.get('location'), '/app#event=' + invite);
  const headers = { Cookie: result.headers.get('set-cookie')!.split(';')[0]! };
  assert.equal(
    ((await (await call('session', undefined, headers)).json()) as { username: string }).username,
    host.username,
  );
  subject = 'user_other';
  verified = false;
  assert.equal((await (await start(false, ''))()).status, 403);
  assert.equal((await (await start())()).status, 403);
  verified = true;
  const unlinked = await (await start(false, '', true))();
  assert.equal(unlinked.headers.get('location'), '/guest?workos=unlinked');
  assert.equal(unlinked.headers.get('set-cookie'), null);
  const guest = await (await start())();
  const h = { Cookie: guest.headers.get('set-cookie')!.split(';')[0]! };
  const session = (await (await call('session', undefined, h)).json()) as {
    username: string;
    csrfToken: string;
  };
  assert.notEqual(session.username, host.username);
  assert.deepEqual(((await (await call('events', undefined, h)).json()) as EventHome).events, []);
  await call('session', undefined, { ...h, 'X-CSRF-Token': session.csrfToken }, 204, 'DELETE');
  await call('account', undefined, h, 401);
});

test('WorkOS first use is browser-bound, one-use and survives restart without password migration', async (t) => {
  let subject = 'user_new';
  const { origin, call, host, creds, login, restart, renew } = await guestServer(t, undefined, async () =>
    Response.json({
      authentication_method: 'MagicAuth', access_token: randomUUID(),
      user: { id: subject, email: 'owner@example.test', email_verified: true },
    }));
  async function verify(restricted = false) {
    const start = await call('authkit', { signup: true });
    const url = new URL(((await start.json()) as { url: string }).url);
    assert.equal(url.searchParams.get('screen_hint'), restricted ? null : 'sign-up');
    const headers = { Cookie: start.headers.get('set-cookie')!.split(';')[0]! };
    const response = await fetch(origin + '/auth/workos/callback?code=test&state=' + url.searchParams.get('state'),
      { headers, redirect: 'manual' });
    assert.equal(response.status, 303);
    return { headers, response };
  }
  const { headers } = await verify();
  const proof = async (h: typeof headers) =>
    (await (await call('authkit/verified', {}, h)).json()) as { id: string; email: string };
  const { id, email } = await proof(headers);
  assert.equal(email, 'owner@example.test');
  const signup = { username: 'new-owner', name: 'Jo', workos: id };
  await call('authkit/verified', {}, {}, 403);
  await call('register', signup, {}, 403);
  await call('register', { ...signup, password: randomUUID() }, headers, 403);
  await call('register', signup, { Cookie: headers.Cookie + '; ' + host.headers.Cookie }, 401);
  await call('register', { ...signup, invite: await renew() }, headers, 403);
  await call('register', { ...signup, username: host.username }, headers, 409);
  const other = await verify();
  await call('register', signup, other.headers, 403);
  const created = await login(await call('register', signup, headers));
  assert.equal(created.username, 'new-owner');
  await call('register', { ...signup, username: 'duplicate' }, headers, 403);
  await call('session', { ...creds, workos: (await proof(other.headers)).id }, other.headers, 409);
  const profile = async (h: typeof headers) => (await (await call('account', undefined, h)).json()) as {
    current: string; passwordless?: boolean; authKit: string;
  };
  const first = await profile(created.headers);
  assert.equal(first.passwordless, true);
  assert.equal(first.authKit, 'linked');
  assert.notEqual(first.current, (await profile(host.headers)).current);
  assert.equal((await profile(host.headers)).authKit, 'available');
  await restart();
  const returned = await verify();
  assert.equal(returned.response.headers.get('location'), '/app');
  const cookie = returned.response.headers.get('set-cookie')!.split(';')[0]!;
  assert.equal((await profile({ Cookie: cookie })).current, first.current);
  subject = 'user_distinct';
  const fresh = await verify();
  assert.equal(fresh.response.headers.get('location'), '/signup?workos=finish');
  const link = { ...creds, workos: (await proof(fresh.headers)).id };
  await call('session', { ...link, password: 'wrong' }, fresh.headers, 401);
  const linked = await login(await call('session', link, fresh.headers));
  assert.equal(linked.username, host.username);
  assert.equal((await profile(linked.headers)).authKit, 'linked');
  await call('session', link, fresh.headers, 403);
  assert.equal((await login(await call('session', creds))).username, host.username);
  subject = 'user_expired';
  const expired = await verify();
  const stale = (await proof(expired.headers)).id;
  const future = Date.now() + 601000;
  const clock = t.mock.method(Date, 'now', () => future);
  try {
    await call('authkit/verified', {}, expired.headers, 403);
    await call('register', { ...signup, workos: stale }, expired.headers, 403);
  } finally {
    clock.mock.restore();
  }
  await restart('a'.repeat(64));
  const restricted = await verify(true);
  assert.equal(restricted.response.headers.get('location'), '/login?workos=finish');
  const restrictedProof = await proof(restricted.headers);
  await call('register', { username: 'blocked', name: 'Jo', workos: restrictedProof.id }, restricted.headers, 403);
});
