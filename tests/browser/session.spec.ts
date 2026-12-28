import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startTestCluster, type TestCluster } from '../support/cluster.js';

let tmpBase: string;
let cluster: TestCluster;

test.beforeAll(async () => {
  tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-e2e-'));
  cluster = await startTestCluster({ dataRoot: tmpBase });
});

test.afterAll(async () => {
  if (cluster) {
    await cluster.stop();
  }
  if (tmpBase) {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});

test('owner sign-in, keyboard navigation, logout, cross-origin isolation and operation polling (T044)', async ({ browser }, info) => {
  const { viewport, isMobile, hasTouch } = info.project.use;
  const options = { viewport: viewport!, isMobile: !!isMobile, hasTouch: !!hasTouch };
  const ctxA = await browser.newContext(options);
  const ctxB = await browser.newContext(options);
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  try {
    await pageA.goto(cluster.aUrl);
    await expect(pageA.getByRole('heading', { name: /sign in/i })).toBeVisible();

    // Keyboard sign-in on A.
    await pageA.getByLabel(/username/i).fill(cluster.users.a.username);
    await pageA.getByLabel(/password/i).fill(cluster.users.a.password);
    await pageA.getByRole('button', { name: /sign in/i }).press('Enter');
    await expect(pageA.getByRole('button', { name: /sign out/i })).toBeVisible();

    // Separate profile B remains unauthenticated.
    await pageB.goto(cluster.bUrl);
    await expect(pageB.getByRole('heading', { name: /sign in/i })).toBeVisible();

    // Unauthenticated lookup on B returns 401 before metadata.
    const seededOp = cluster.seedOperation({ role: 'a', operationId: 'op-test-a-only', state: 'completed' });
    const unauthCrossOp = await pageB.request.get(`${cluster.bUrl}/api/operations/${seededOp}`);
    expect(unauthCrossOp.status()).toBe(401);

    // Owner A can read its own operation with an ETag.
    const ownOp = await pageA.request.get(`${cluster.aUrl}/api/operations/${seededOp}`);
    expect(ownOp.status()).toBe(200);
    expect(ownOp.headers()['etag']).toBe('"1"');

    // Sign in as owner B in profile B; foreign operation from A still returns 404.
    await pageB.getByLabel(/username/i).fill(cluster.users.b.username);
    await pageB.getByLabel(/password/i).fill(cluster.users.b.password);
    await pageB.getByRole('button', { name: /sign in/i }).press('Enter');
    await expect(pageB.getByRole('button', { name: /sign out/i })).toBeVisible();
    const authCrossOp = await pageB.request.get(`${cluster.bUrl}/api/operations/${seededOp}`);
    expect(authCrossOp.status()).toBe(404);

    // A lost sign-out request must allow a retry with the existing session.
    await pageA.route('**/api/session', route => route.abort(), { times: 1 });
    await pageA.getByRole('button', { name: /sign out/i }).click();
    await expect(pageA.getByText(/could not confirm sign-out/i)).toBeVisible();

    // Successful sign-out clears the private session UI and restores focus.
    await pageA.getByRole('button', { name: /sign out/i }).click();
    await expect(pageA.getByRole('heading', { name: /sign in/i })).toBeVisible();
    await expect(pageA.getByLabel(/username/i)).toBeFocused();
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
});
