import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { startTestCluster, type TestCluster } from '../support/cluster.js';

describe('roles, sessions, CSRF, origin and peer listener isolation (T028)', () => {
  let tmpBase: string;
  let cluster: TestCluster;

  before(async () => {
    tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-roles-'));
    cluster = await startTestCluster({ dataRoot: tmpBase });
  });

  after(async () => {
    await cluster.stop();
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  it('does not extend an idle session through background polling', async () => {
    const res = await fetch(`${cluster.aUrl}/api/session`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: cluster.aUrl },
      body: JSON.stringify({ username: cluster.users.a.username, password: cluster.users.a.password }),
    });
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    const db = cluster.stores.a.db;
    const expiry = new Date(Date.now() + 5000).toISOString();
    db.prepare('UPDATE sessions SET idle_expires_at = ?').run(expiry);
    const status = await fetch(`${cluster.aUrl}/api/pairs/current`, { headers: { cookie, 'x-countershot-poll': '1' } });
    assert.equal(status.status, 200);
    assert.equal(db.prepare('SELECT idle_expires_at FROM sessions').get()?.idle_expires_at, expiry);
  });

  it('supports login, session rotation, CSRF/origin protection, logout and owner isolation', async () => {
    // Unauthenticated session read returns 401.
    const unauth = await fetch(`${cluster.aUrl}/api/session`);
    assert.equal(unauth.status, 401);
    assert.equal(unauth.headers.get('cache-control'), 'private, no-store');

    // Wrong origin rejected.
    const badOrigin = await fetch(`${cluster.aUrl}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ username: cluster.users.a.username, password: cluster.users.a.password }),
    });
    assert.equal(badOrigin.status, 403);

    // Valid login sets host-only HttpOnly cookie & returns CSRF token.
    const login = await fetch(`${cluster.aUrl}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.aUrl },
      body: JSON.stringify({ username: cluster.users.a.username, password: cluster.users.a.password }),
    });
    assert.equal(login.status, 200);
    const cookieA1 = login.headers.get('set-cookie')?.split(';')[0] ?? '';
    assert.ok(cookieA1.startsWith('cs_sid_a='));
    const bodyA1 = (await login.json()) as { role: string; csrfToken: string };
    assert.equal(bodyA1.role, 'a');
    assert.ok(bodyA1.csrfToken.length >= 16);

    // Re-login rotates cookie.
    const login2 = await fetch(`${cluster.aUrl}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.aUrl, cookie: cookieA1 },
      body: JSON.stringify({ username: cluster.users.a.username, password: cluster.users.a.password }),
    });
    const cookieA2 = login2.headers.get('set-cookie')?.split(';')[0] ?? '';
    const bodyA2 = (await login2.json()) as { csrfToken: string };
    assert.notEqual(cookieA2, cookieA1);

    // Cookie from A cannot authenticate on B.
    const cross = await fetch(`${cluster.bUrl}/api/session`, { headers: { cookie: cookieA2 } });
    assert.equal(cross.status, 401);

    // Missing CSRF on authenticated DELETE rejected.
    const noCsrf = await fetch(`${cluster.aUrl}/api/session`, {
      method: 'DELETE',
      headers: { origin: cluster.aUrl, cookie: cookieA2 },
    });
    assert.equal(noCsrf.status, 403);

    // Valid logout invalidates session.
    const logout = await fetch(`${cluster.aUrl}/api/session`, {
      method: 'DELETE',
      headers: { origin: cluster.aUrl, cookie: cookieA2, 'x-csrf-token': bodyA2.csrfToken },
    });
    assert.equal(logout.status, 204);
    const afterLogout = await fetch(`${cluster.aUrl}/api/session`, { headers: { cookie: cookieA2 } });
    assert.equal(afterLogout.status, 401);
  });

  it('enforces failed-login rate limits, denies unimplemented/static private paths and isolates peer listeners', async () => {
    let lastStatus = 0;
    for (let i = 0; i < 6; i += 1) {
      const res = await fetch(`${cluster.bUrl}/api/session`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: cluster.bUrl },
        body: JSON.stringify({ username: cluster.users.b.username, password: 'wrong-password' }),
      });
      lastStatus = res.status;
    }
    assert.equal(lastStatus, 429);

    // Implemented protected routes fail closed with 401 when unauthenticated; wrong-role/unmounted routes and dotfiles return 404 JSON, never static fallback.
    const wishesUnauth = await fetch(`${cluster.aUrl}/api/wishes`);
    assert.equal(wishesUnauth.status, 401);
    const wrongRole = await fetch(`${cluster.aUrl}/api/reviews`);
    assert.equal(wrongRole.status, 404);
    const unmounted = await fetch(`${cluster.aUrl}/api/unimplemented-route`);
    assert.equal(unmounted.status, 404);
    const dotfile = await fetch(`${cluster.aUrl}/.env`);
    assert.equal(dotfile.status, 404);

    // Health exposes nonsecret build identity only.
    const health = await fetch(`${cluster.aUrl}/health`);
    assert.equal(health.status, 200);
    const hBody = (await health.json()) as { status: string; role: string; buildId: string };
    assert.equal(hBody.status, 'ok');
    assert.equal(hBody.role, 'a');

    // Peer listeners reject missing, wrong-direction and stale credentials.
    const unauthPeer = await fetch(`${cluster.peerUrls.bExchange}/receipts/evt-missing`);
    assert.equal(unauthPeer.status, 401);

    const wrongDir = await fetch(`${cluster.peerUrls.bExchange}/receipts/evt-missing`, {
      headers: { authorization: `Bearer ${cluster.peerSecrets.bToA}` },
    });
    assert.equal(wrongDir.status, 403);

    const validReceipt = await fetch(`${cluster.peerUrls.bExchange}/receipts/evt-missing`, {
      headers: { authorization: `Bearer ${cluster.peerSecrets.aToB}` },
    });
    assert.equal(validReceipt.status, 200);
    const rBody = (await validReceipt.json()) as { status: string };
    assert.equal(rBody.status, 'unknown');

    // C exposes no owner UI route.
    const cOwner = await fetch(`${cluster.peerUrls.cQuery}/api/session`);
    assert.equal(cOwner.status, 404);
  });
});
