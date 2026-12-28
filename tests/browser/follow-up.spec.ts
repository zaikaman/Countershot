import { expect, test } from '@playwright/test';
import { follow } from '../support/follow.js';

test('T125 save, sign out, recover in a new zone, check and cancel', async ({ browser }, info) => {
  const cleanup: (() => Promise<void>)[] = [];
  try {
    test.setTimeout(60000);
    const { cluster, box, advance } = await follow({ after: (fn) => cleanup.push(fn) });
    const login = async (timezoneId: string, role: 'a' | 'b' = 'a') => {
      const page = await browser.newPage({
        timezoneId,
        viewport: info.project.use.viewport!,
        hasTouch: !!info.project.use.hasTouch,
        isMobile: !!info.project.use.isMobile,
      });
      cleanup.push(() => page.close());
      await page.goto(role === 'a' ? cluster.aUrl : cluster.bUrl);
      await page.getByLabel(/username/i).fill(cluster.users[role].username);
      await page.getByLabel(/password/i).fill(cluster.users[role].password);
      await page.getByRole('button', { name: /sign in/i }).click();
      return page;
    };
    const first = await login('America/New_York');
    await expect(first.getByText('Finish here')).toBeVisible();
    const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    await first.getByLabel(/look until/i).fill(date + 'T16:45');
    await first.locator('.cs-wish-list').screenshot({ path: info.outputPath('miss.png') });
    await first.getByRole('button', { name: /keep looking/i }).press('Enter');
    await expect(first.getByText(/next check/i)).toBeVisible();
    await first.getByRole('button', { name: /sign out/i }).click();
    const again = await login('America/Los_Angeles');
    await expect(again.locator('.cs-wish-list')).toContainText(/1:45 PM|13:45/i);
    const check = again.getByRole('button', { name: 'Check now' });
    await check.click();
    await again.getByText('Check history').click();
    await expect(again.locator('.cs-wish-list')).toContainText(/manual|Checked by you/i);
    await again.locator('.cs-wish-list').screenshot({ path: info.outputPath('saved.png') });
    box.failure = 503;
    await check.click();
    await expect(again.locator('.cs-wish-list')).toContainText('Check incomplete');
    const jo = await login('UTC', 'b');
    const retry = jo.getByRole('button', { name: 'Check collection now' });
    advance(61000);
    await retry.click();
    await expect(retry).toBeEnabled();
    advance(301000);
    await retry.click();
    await expect(again.locator('.cs-wish-list')).toContainText('Checks paused');
    await expect(jo.getByText(/reconnect/i).first()).toBeVisible();
    await jo.getByRole('region', { name: 'Collection checks' }).screenshot({ path: info.outputPath('pause.png') });
    box.failure = 0;
    box.identity = '99999';
    await jo.getByRole('button', { name: /resume check/i }).click();
    await expect(jo.getByText(/Collection access changed/)).toBeVisible();
    box.identity = box.account;
    await jo.getByRole('button', { name: /resume check/i }).click();
    await expect(jo.getByRole('region', { name: 'Collection checks' })).toContainText('Check complete.');
    box.version = '1';
    await check.click();
    await expect(again.locator('.cs-wish-list')).toContainText('Waiting for a reply');
    await expect(again.locator('main')).not.toContainText(/countershot-input|90210/);
    await jo.getByRole('button', { name: /refresh reviews/i }).click();
    await expect(jo.getByText(/private proposal/i)).toHaveCount(1);
    for (const page of [jo, again])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await again.getByRole('button', { name: 'Cancel wish' }).click();
    await expect(again.locator('.cs-wish-list')).toContainText('Closed');
  } finally {
    for (const fn of cleanup.reverse()) await fn();
  }
});
import path from 'node:path';
import { setupFollow, gateway } from '../support/follow.js';
import { modelSetup } from '../../server/agent/model.js';
import { runWorker } from '../../server/worker.js';
import { loadRoleConfig } from '../../server/config.js';

test('T125 opt in, finish a miss, save another, late scheduled match, release and withdraw', async ({
  browser,
}, info) => {
  test.setTimeout(60000);
  const cleanup: (() => Promise<void>)[] = [];
  const model = modelSetup({
    aiMode: 'direct',
    aiBaseUrl: 'https://planner.invalid/v1',
    aiApiKey: 'fake',
    aiModel: 'fixture',
  });
  const { cluster: c, box, root, clock } = await setupFollow({ after: (fn) => cleanup.push(fn) }, gateway(), model);
  const config = loadRoleConfig({
    COUNTERSHOT_ROLE: 'b',
    COUNTERSHOT_DATA_ROOT: root,
    COUNTERSHOT_PEER_A_STATUS_URL: c.peerUrls.aStatus,
    COUNTERSHOT_SVC_B_TO_A_SECRET: c.peerSecrets.bToA,
    COUNTERSHOT_PEER_C_COMPARE_URL: c.peerUrls.cCompare,
    COUNTERSHOT_SVC_B_TO_C_SECRET: c.peerSecrets.bToC,
  });
  const { viewport, isMobile, hasTouch } = info.project.use;
  const login = async (role: 'a' | 'b') => {
    const page = await browser.newPage({ viewport: viewport!, isMobile: !!isMobile, hasTouch: !!hasTouch });
    cleanup.push(() => page.close());
    await page.goto(role === 'a' ? c.aUrl : c.bUrl);
    await page.getByLabel(/username/i).fill(c.users[role].username);
    await page.getByLabel(/password/i).fill(c.users[role].password);
    await page.getByRole('button', { name: /sign in/i }).click();
    return page;
  };
  const real = global.fetch;
  let paid = 0;
  global.fetch = async (url, init) => {
    if (String(url).startsWith('https://planner.invalid/')) {
      paid++;
      expect(String(init?.body)).not.toContain('Private question');
      throw Error('Unknown completion');
    }
    return real(url, init);
  };
  try {
    let a = await login('a'),
      b = await login('b');
    for (const [page, role] of [
      [a, 'a'],
      [b, 'b'],
    ] as const) {
      await page.getByLabel(/invitation/i).fill(c.invitations[role]);
      if (role === 'b') {
        await page.getByLabel('Collection label').selectOption('countershot-input');
        await expect(page.getByText(/changes between checks/i)).toBeVisible();
        await expect(page.getByText(/Account-wide read and write access, even though/)).toBeVisible();
        expect(box.pages).toBe(0);
      }
      await page.getByLabel(/allow sound pattern comparison/i).check();
      await page.getByRole('button', { name: /agree and connect/i }).click();
      await expect(
        page.locator('main p').getByText(role === 'a' ? /waiting for your partner/i : /connected/i),
      ).toBeVisible();
    }
    await a.locator('input[type=file]').setInputFiles(path.join(root, 'marker.mp4'));
    await a.getByRole('button', { name: 'Add recording' }).click();
    await a.locator('#cs-req-start').fill('3');
    await a.locator('#cs-req-end').fill('11');
    await a.locator('#cs-req-instant').fill('7');
    const choice = a.getByLabel(/Let planner.invalid/);
    await expect(choice).not.toBeChecked();
    const find = a.getByRole('button', { name: 'Find another view' });
    await find.click();
    await a.getByRole('button', { name: 'Finish here' }).click();
    await expect(a.locator('.cs-wish-list')).toContainText('Closed');
    expect(paid).toBe(0);
    await choice.check();
    await a.getByLabel(/Question for Jo/).fill('Private question');
    await find.click();
    await a.getByRole('button', { name: 'Keep looking for 7 days' }).click();
    await expect(a.locator('.cs-wish-list')).toContainText(/charge is unconfirmed/);
    await expect(a.getByText(/Next check/)).toBeVisible();
    expect(paid).toBe(1);
    await a.close();
    await b.close();
    box.version = '4';
    expect((await runWorker(config, 'scan', clock, box)).complete).toBe(true);
    a = await login('a');
    b = await login('b');
    await a.getByRole('button', { name: /saved wishes/i }).click();
    await a.getByText('Check history').click();
    await expect(a.getByText(/Scheduled check/)).toBeVisible();
    const btn = (name: string) => b.getByRole('button', { name, exact: true });
    await btn('Inspect privately').click();
    await b.getByLabel('Cut start (s)').fill('4');
    await b.getByLabel('Cut end (s)').fill('10');
    await btn('Preview cut').click();
    await btn('Play preview with sound').click();
    await b.getByLabel(/I reviewed the picture/).check();
    await b.getByLabel(/I can see/).check();
    await btn('Share 6 seconds with Alex').click();
    await a.getByRole('button', { name: 'Show both sides' }).click();
    await a.getByRole('button', { name: 'Play', exact: true }).click();
    const video = a.getByLabel('Shared view from Jo');
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(3.2);
    await btn('Revoke access').click();
    await expect(video).toHaveCount(0);
    await btn('Disconnect').click();
    await expect(a.getByLabel(/invitation/i)).toBeVisible();
    expect(paid).toBe(1);
    expect(box.downloads).toBe(1);
  } finally {
    global.fetch = real;
    for (const fn of cleanup.reverse()) await fn();
  }
});
