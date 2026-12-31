import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startTestCluster } from '../support/cluster.js';
import { fixture, markers } from '../support/release.js';

test('T088 two owners trim, confirm, recover a lost reply, watch, revoke, decline and dismiss', async ({
  browser,
}, info) => {
  test.setTimeout(100000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'review-ui-'));
  try {
    const file = markers(root);
    const c = await startTestCluster({ dataRoot: root });
    const { viewport, isMobile, hasTouch } = info.project.use;
    const context = () => browser.newContext({ viewport: viewport!, isMobile: !!isMobile, hasTouch: !!hasTouch });
    const ca = await context(),
      cb = await context();
    const a = await ca.newPage(),
      b = await cb.newPage();
    const button = (name: string) => b.getByRole('button', { name, exact: true });
    const upload = async (page: typeof a, label: string) => {
      await page.getByLabel('Perspective label').fill(label);
      await page.locator('input[type=file]').setInputFiles(file);
      await page.getByRole('button', { name: 'Add recording' }).click();
      await expect(page.locator('.cs-recording-list')).toContainText(label);
    };
    const request = async (question: string) => {
      await a.getByLabel(/Question for Jo/).fill(question);
      await a.getByRole('button', { name: 'Find another view' }).click();
      await expect(a.locator('.cs-wish-list')).toContainText('Waiting for a reply');
      await button('Refresh reviews').click();
      await button('Inspect privately').press('Enter');
      await expect(button('Decline request')).toBeVisible();
    };
    try {
      for (const [page, role] of [
        [a, 'a'],
        [b, 'b'],
      ] as const) {
        await page.goto(role === 'a' ? c.aUrl : c.bUrl);
        await page.getByLabel(/username/i).fill(c.users[role].username);
        await page.getByLabel(/password/i).fill(c.users[role].password);
        await page.getByRole('button', { name: /sign in/i }).click();
        await page.getByLabel(/invitation/i).fill(c.invitations[role]);
        await page.getByLabel(/allow sound pattern comparison/i).check();
        await page.getByRole('button', { name: /agree and connect/i }).click();
        await expect(
          page.locator('main p').getByText(role === 'a' ? /waiting for your partner/i : /connected/i),
        ).toBeVisible();
      }
      await upload(a, 'Front');
      await upload(b, 'Side');
      await a.locator('#cs-req-start').fill('3');
      await a.locator('#cs-req-end').fill('11');
      await a.locator('#cs-req-instant').fill('7');
      await request('Did you see the cue?');
      await expect(b.locator('.cs-stage-question')).toHaveText('Did you see the cue?');
      await expect(button('Share 8 seconds with Alex')).toBeDisabled();
      await button('Move start later').press('Enter');
      await button('Move end earlier').press('Enter');
      await expect(b.getByLabel('Cut start (s)')).toHaveValue('3.1');
      await expect(b.getByLabel('Cut end (s)')).toHaveValue('10.9');
      await b.getByLabel('Cut start (s)').fill('4');
      await b.getByLabel('Cut end (s)').fill('10');
      await button('Preview cut').press('Enter');
      const share = button('Share 6 seconds with Alex');
      await expect(share).toBeDisabled();
      await expect(b.getByLabel(/I reviewed the picture/)).toBeDisabled();
      await button('Play preview with sound').click();
      await b.getByLabel(/I reviewed the picture/).check({ timeout: 15000 });
      await b.getByLabel(/I can see/).check();
      await expect(share).toBeEnabled();
      await b.getByLabel('Shared label').fill('Other side');
      await expect(b.getByLabel(/I reviewed the picture/)).not.toBeChecked();
      await expect(b.getByLabel(/I can see/)).not.toBeChecked();
      await expect(share).toBeDisabled();
      await button('Preview cut').click();
      await button('Play preview with sound').click();
      await b.getByLabel(/I reviewed the picture/).check();
      await b.getByLabel(/I can see/).check();
      await expect(share).toBeEnabled();
      await b.route(
        '**/decision',
        async (route) => {
          const reply = await route.fetch();
          expect(reply.status()).toBe(200);
          await route.abort();
        },
        { times: 1 },
      );
      await share.click();
      await expect(button('Revoke access')).toBeVisible();
      // Slower than the poll interval. A subsequent poll must not discard every valid response.
      const slowGrants = async (route: import('@playwright/test').Route) => {
        const response = await route.fetch();
        await new Promise((resolve) => setTimeout(resolve, 1750));
        await route.fulfill({ response });
      };
      await b.route('**/api/grants', slowGrants);
      await b.reload();
      await expect(button('Revoke access')).toBeVisible();
      await b.unroute('**/api/grants', slowGrants);
      await a.reload();
      const play = a.getByRole('button', { name: 'Show both sides' });
      // Withhold the first authorization past the lease. No source should be attached.
      const stalled = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const finished = Promise.withResolvers<void>();
      await a.route(
        '**/playback',
        async (route) => {
          stalled.resolve();
          await release.promise;
          // Chrome can already have cancelled the request at the lease boundary.
          try {
            await route.abort();
          } catch (err) {
            if (!String(err).includes('Route is already handled')) throw err;
          } finally {
            finished.resolve();
          }
        },
        { times: 1 },
      );
      try {
        await play.click();
        await stalled.promise;
        await expect(a.getByText(/We couldn’t confirm access/)).toBeVisible({ timeout: 3300 });
      } finally {
        release.resolve();
      }
      await finished.promise;
      await expect(a.getByLabel('Shared view from Jo')).toHaveCount(0);
      await expect(play).toBeEnabled();
      await a.route('**/playback', (route) => route.fulfill({ status: 403 }), { times: 1 });
      await play.click();
      await expect(a.getByText("This view isn't available.", { exact: true })).toBeVisible();
      await expect(a.getByLabel('Shared view from Jo')).toHaveCount(0);
      // Cold tunnel: the first permission succeeds, but the media and first
      // renewal cannot return before the deadline. No buffered frame may show.
      const starts: string[] = [];
      let delayed = false;
      const cold = async (route: import('@playwright/test').Route) => {
        const command = route.request().postDataJSON();
        if (command.action === 'start') starts.push(command.playId);
        if (command.action === 'renew' && !delayed) {
          delayed = true;
          await new Promise((resolve) => setTimeout(resolve, 1400));
          await route.abort().catch(() => {});
          return;
        }
        await route.continue();
      };
      await a.route('**/playback', cold);
      await a.route('**/wishes/*/media', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 2700));
        await route.abort().catch(() => {});
      }, { times: 1 });
      // Observe the actual transfer during recovery. On a subsequent open
      // Chrome can reuse a decoded resource after the new permission arrives.
      const transfer = a.waitForResponse(
        (res) => res.url().endsWith('/media') && res.url().includes('/wishes/'),
        { timeout: 8000 },
      ).catch(() => null);
      await a.emulateMedia({ reducedMotion: 'reduce' });
      await play.click();
      await expect.poll(() => starts.length).toBe(2);
      expect(starts[0]).not.toBe(starts[1]);
      expect((await transfer)?.status()).toBe(206);
      await expect(a.getByRole('button', {name:'Play', exact:true})).toBeVisible();
      const theater = a.getByRole('dialog', { name: 'Both sides' });
      await expect(theater.locator('video')).toHaveCount(2);
      await expect(theater.locator('video').last()).toHaveJSProperty('muted', true);
      const pictures = theater.locator('.cs-pictures');
      expect(await pictures.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
      expect(await pictures.evaluate((el) => getComputedStyle(el.lastElementChild!).animationName)).toBe('none');
      const sharedTime = theater.getByRole('slider', { name: 'Shared time' });
      await sharedTime.press('Home');
      await expect(sharedTime).toHaveValue('0');
      await sharedTime.press('ArrowRight');
      await expect(sharedTime).toHaveValue('100');
      await theater.getByRole('button', { name: 'Jo', exact: true }).click();
      await expect(theater.locator('video').first()).toBeHidden();
      await expect(sharedTime).toHaveValue('100');
      await theater.getByRole('button', { name: 'Both', exact: true }).click();
      await expect(theater.locator('video').first()).toBeVisible();
      expect(await pictures.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
      await theater.getByRole('button', { name: 'Replay', exact: true }).click();
      await expect(theater.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
      await a.keyboard.press('Escape');
      await expect(play).toBeFocused();
      await a.emulateMedia({ reducedMotion: 'no-preference' });
      await a.unroute('**/playback', cold);
      const permission = a.waitForResponse((res) => res.url().endsWith('/playback'));
      await a.getByRole('button', { name: 'Show both sides' }).click();
      expect((await permission).status()).toBe(200);
      const video = a.getByLabel('Shared view from Jo');
      await a.getByRole('button', {name:'Play', exact:true}).click();
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(3.2);
      const live = await a.waitForResponse((res) => res.url().endsWith('/playback'), { timeout: 2500 });
      expect(live.status()).toBe(200);
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
      const revokeStart = Date.now();
      await button('Revoke access').click();
      await expect(video).toHaveCount(0, { timeout: 2000 });
      console.log(info.project.name, 'active revoke ms', Date.now() - revokeStart);
      expect(Date.now() - revokeStart).toBeLessThan(2000);
      await expect(b.getByText('Access revoked. Cut removed.')).toBeVisible();
      await expect(a.getByRole('button', { name: 'Show both sides' })).toHaveCount(0);
      await expect(a.locator('.cs-wish-list')).toContainText("This view isn't available");
      await request('Second request');
      await button('Decline request').click();
      await expect(a.locator('.cs-wish-list')).not.toContainText('Waiting for a reply');
      await request('Third request');
      await upload(b, 'Another angle');
      await button('Wrong moment').click();
      await expect(b.getByRole('region', { name: 'Private review queue' }).getByRole('list')).toContainText(
        'Another angle',
      );
      await expect(a.locator('.cs-wish-list')).not.toContainText(/wrong|declined|another angle/i);
      for (const page of [a, b])
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally {
      await ca.close();
      await cb.close();
      await c.stop();
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('T088 fractional-rate preview keeps both endpoints after a label edit and clears on sign-out', async ({
  page,
}) => {
  let dispose: (() => Promise<void>) | undefined = undefined;
  try {
    const f = await fixture(
      {
        after: (fn) => {
          dispose = fn;
        },
      },
      false,
      '30000/1001',
    );
    await page.goto(f.cluster.bUrl);
    await page.getByLabel(/username/i).fill(f.cluster.users.b.username);
    await page.getByLabel(/password/i).fill(f.cluster.users.b.password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.getByRole('button', { name: 'Inspect privately' }).click();
    const start = page.getByLabel('Cut start (s)');
    const end = page.getByLabel('Cut end (s)');
    await start.fill('4');
    await end.fill('10');
    for (const label of ['First angle', 'Changed label']) {
      await page.getByLabel('Shared label').fill(label);
      await page.getByRole('button', { name: 'Preview cut' }).click();
      await expect(page.getByLabel('Exact cut with sound')).toBeVisible();
      await expect(start).toHaveValue('4.004');
      await expect(end).toHaveValue('9.964');
      await expect(page.getByRole('button', { name: 'Share 5.96 seconds with Alex' })).toBeDisabled();
      await expect(page.getByLabel(/I reviewed the picture/)).toBeDisabled();
    }
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByLabel(/username/i)).toBeVisible();
    await expect(page.locator('video')).toHaveCount(0);
    await expect(page.getByText('Changed label')).toHaveCount(0);
    // Drop speculative browser connections before waiting for all six HTTP listeners.
    await test.step('Close the signed-out browser context', () => page.context().close());
  } finally {
    await test.step('Stop the private owners and remove their files', async () => dispose?.());
  }
});
