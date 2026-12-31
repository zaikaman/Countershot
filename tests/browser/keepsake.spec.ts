import { expect, test, type Page } from '@playwright/test';
import { approved } from '../support/output.js';

test('T213 keyboard and touch review, refusal, playback, both formats and uncertain write', async ({
  browser,
}, info) => {
  test.setTimeout(100000);
  let dispose: (() => Promise<void>) | undefined;
  const { viewport, isMobile, hasTouch } = info.project.use;
  const context = () =>
    browser.newContext({
      viewport: viewport!,
      isMobile: !!isMobile,
      hasTouch: !!hasTouch,
      reducedMotion: 'reduce',
    });
  const ca = await context(),
    cb = await context();
  try {
    const f = await approved({
      after(fn) {
        dispose = fn;
      },
    });
    const a = await ca.newPage(),
      b = await cb.newPage();
    const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
    const press = async (page: Page, name: string) => {
      const target = button(page, name);
      await expect(target).toBeEnabled({ timeout: 15000 });
      if (hasTouch) await target.tap();
      else await target.press('Enter');
    };
    for (const [page, role] of [
      [a, 'a'],
      [b, 'b'],
    ] as const) {
      await page.goto(role === 'a' ? f.cluster.aUrl : f.cluster.bUrl);
      await page.getByLabel('Username').fill(f.cluster.users[role].username);
      await page.getByLabel('Password').fill(f.cluster.users[role].password);
      await press(page, 'Sign in');
    }
    const dialog = (p: Page) => p.getByRole('dialog');
    const shot = async (p: Page, name: string) => {
      expect(await dialog(p).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
      await p.screenshot({ path: info.outputPath(name + '.png') });
    };
    await b.route('**/api/saves?destination=1', (route) => route.fulfill({ json: { items: [] } }), {
      times: 1,
    });
    await press(b, 'Keep a copy');
    await expect(dialog(b)).toContainText('Choose a separate private Box folder');
    await expect(button(b, 'Review my clip')).toHaveCount(0);
    await press(b, 'Close');
    f.box.shared = true;
    await press(b, 'Keep a copy');
    await expect(dialog(b)).toContainText('Choose a separate private Box folder');
    await expect(button(b, 'Ask Alex to share both sides')).toHaveCount(0);
    await press(b, 'Close');
    f.box.shared = false;
    const ask = async () => {
      await press(b, 'Keep a copy');
      await expect(dialog(b)).toContainText('Personal films');
      await press(b, 'Both sides');
      await press(b, 'Ask Alex to share both sides');
      await expect(dialog(b)).toContainText('Waiting for Alex');
      await press(a, 'Review film for Jo');
      await expect(dialog(a)).toContainText('6 seconds');
      await expect(dialog(a)).not.toContainText('Personal films');
    };
    const authorization = '**/api/saves/*/authorize';
    let missedRead = false;
    await b.route('**/api/saves/*', async route => {
      if (route.request().method() !== 'GET') return route.continue();
      missedRead = true;
      await route.fulfill({ status: 503 });
    }, { times: 1 });
    await a.route(authorization, async route => {
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      await route.fulfill({ response, json: {
        ...await response.json(),
        cues: [{ startMs: 0, endMs: 6000, text: 'First preview caption' }],
      } });
    }, { times: 1 });
    await ask();
    const caption = dialog(a).getByText('First preview caption');
    await expect(caption).toBeVisible();
    await ca.setOffline(true);
    await expect(button(a, 'Retry preview')).toBeVisible();
    await expect(dialog(a).locator('video')).toBeHidden();
    await ca.setOffline(false);
    await expect(caption).toHaveCount(0);
    const pending = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    await a.route(authorization, async route => {
      pending.resolve();
      await resume.promise;
      await route.continue();
    }, { times: 1 });
    try {
      await press(a, 'Retry preview');
      await pending.promise;
      await expect(dialog(a).getByRole('status')).toContainText('Checking access to this film');
      await expect(caption).toHaveCount(0);
      await expect(dialog(a).locator('video')).not.toHaveAttribute('src');
      await expect(button(a, 'Send to Jo for saving')).toBeDisabled();
      await expect(button(a, 'Play film with sound')).toBeDisabled();
      // No start response means there is no playback lease to expire.
      await expect(button(a, 'Retry preview')).toBeVisible({ timeout: 15000 });
      await expect(dialog(a).locator('video')).not.toHaveAttribute('src');
    } finally {
      resume.resolve();
    }
    await press(a, 'Retry preview');
    await expect(button(a, 'Play film with sound')).toBeEnabled();
    await expect(caption).toHaveCount(0);
    await press(a, 'No thanks');
    await expect(dialog(a)).toHaveCount(0);
    await expect(dialog(b)).toContainText('declined');
    expect(missedRead).toBe(true);
    await expect(dialog(b).getByRole('alert')).toHaveCount(0);
    await press(b, 'Close');
    await expect(button(b, 'Keep a copy')).toBeFocused();
    await press(a, 'Show both sides');
    await expect(a.locator('.cs-theater')).toBeVisible();
    await press(a, 'Back to my video');
    await ask();
    const watch = async (p: Page, decision: string) => {
      await expect(button(p, decision)).toBeDisabled();
      await press(p, 'Play film with sound');
      await expect(dialog(p).locator('video')).toBeVisible();
      await shot(p, p === a ? 'send' : f.box.writes ? 'excerpt' : 'save');
      await press(p, decision);
    };
    await watch(a, 'Send to Jo for saving');
    await expect(dialog(b)).toContainText('6 seconds');
    await watch(b, 'Save to my Box');
    await expect(dialog(b)).toContainText('Saved to your Box');
    await press(b, 'Close');
    await press(b, 'Keep a copy');
    await press(b, 'My clip');
    await press(b, 'Review my clip');
    f.box.lost = true;
    f.box.blocked = true;
    await watch(b, 'Save to my Box');
    await expect(dialog(b)).toContainText('Checking Box');
    await expect(button(b, 'Save to my Box')).toHaveCount(0);
    await expect(dialog(b)).toContainText('There may already be a copy in Box');
    f.box.blocked = false;
    await press(b, 'Check again');
    await expect(dialog(b)).toContainText('Saved to your Box');
    expect(f.box.writes).toBe(2);
  } finally {
    await ca.close();
    await cb.close();
    await dispose?.();
  }
});
