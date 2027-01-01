import { test, expect, type Page } from '@playwright/test';
import { sample } from '../support/sample.js';
test('T155 opposite visitor decisions, captions, keyboard, reset, miss and wrong view', async ({
  browser,
}, info) => {
  test.setTimeout(120000);
  let stop: (() => Promise<void>) | undefined;
  const origin =
    process.env.COUNTERSHOT_SAMPLE_TEST_ORIGIN ??
    (
      await sample({
        after: (fn) => {
          stop = fn;
        },
      })
    ).origin;
  const options = {
    viewport: info.project.use.viewport,
    hasTouch: info.project.use.hasTouch,
    isMobile: info.project.use.isMobile,
  };
  const ca = await browser.newContext(options),
    cb = await browser.newContext(options);
  let partnerCalls=0;
  for (const context of [ca,cb]) context.on('request',r=>{
    if (/countershot-account-adapter|api\.(deepgram|workos)\.com|\/api\/(authkit|solo\/memory\/speech)/.test(r.url())) partnerCalls++;
  });
  const a = await ca.newPage(),
    b = await cb.newPage();
  const press = (p: Page, name: string | RegExp) =>
    p.getByRole('button', { name, exact: true }).press('Enter');
  async function search(page: Page) {
    const start = Date.now();
    const response = page.waitForResponse(
      (r) => r.url().endsWith('/sample/api/wishes') && r.request().method() === 'POST',
      { timeout: 35000 },
    );
    await press(page, 'Find another view');
    const result = await response;
    console.log(info.project.name, 'sample search ms', Date.now() - start, result.status());
    expect(result.ok()).toBe(true);
    expect(result.headers()['cache-control']).toContain('no-store');
    return (await result.json()).state;
  }
  try {
    for (const p of [a, b]) {
      await p.goto(origin + '/sample/try');
      await expect(p.getByText('Simulating Alex')).toBeVisible();
      await expect(p.getByText(/ranks only these sample recordings by sound/)).toBeVisible();
      for (const endpoint of ['saves', 'recordings', 'collection/status', 'pairs/current']) {
        const blocked = await p.request.get(origin + '/sample/api/' + endpoint);
        expect([403, 404]).toContain(blocked.status());
      }
      await expect(p.getByText(/laughter/i).first()).toBeVisible();
      expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(p.locator('input[type=file]')).toHaveCount(0);
      await expect(p.getByRole('button', { name: /save|box|connect|upload|sign in/i })).toHaveCount(0);
      const cookie = (await p.context().cookies(origin + '/sample/api/session')).find(
        (c) => c.httpOnly && c.sameSite === 'Strict',
      );
      expect(cookie).toBeTruthy();
      if (origin.startsWith('https:')) expect(cookie!.secure).toBe(true);
      if (p === a) {
        await press(p, 'Choose Another laugh');
        await expect(p.getByRole('heading', { name: 'Who laughed the second time?' })).toBeVisible();
        await press(p, 'Choose The drawing');
        const time = p.getByRole('slider', { name: 'Recording time' });
        await expect(time).toHaveValue('10000');
        await time.press('ArrowRight');
        await expect(time).toHaveValue('10100');
        await time.press('ArrowLeft');
        await expect(time).toHaveValue('10000');
        await press(p, 'Mute video');
        await press(p, 'Unmute video');
      }
      await search(p);
      await expect(p.getByText('Waiting for Jo')).toBeVisible();
      await expect(p.getByRole('button', { name: 'Show both sides' })).toHaveCount(0);
      await press(p, p === a ? 'Review as Jo' : 'Switch to Jo');
      await expect(p.getByText('Simulating Jo')).toBeVisible();
      await expect(p.getByText(/ranks only these sample recordings by sound/)).toBeVisible();
      await press(p, 'Inspect privately');
      await expect(p.getByText(/laughter/i).first()).toBeVisible();
      if (p === a) {
        await p.screenshot({ path: info.outputPath('review.png'), scale: 'css', fullPage: true });
        await press(p, 'Back to queue');
        await expect(p.getByRole('button', { name: 'Inspect privately' })).toBeFocused();
        await press(p, 'Inspect privately');
      }
    }
    await press(b, 'Decline request');
    await expect(b.getByText('Request declined.')).toBeVisible();
    await press(b, 'Switch to Alex');
    await expect(b.getByText('Request closed')).toBeVisible();
    await press(a, 'Move start later');
    await press(a, 'Move end earlier');
    await press(a, 'Preview cut');
    await expect(a.getByRole('button', { name: 'Play preview with sound' })).toBeFocused({ timeout: 15000 });
    await press(a, 'Play preview with sound');
    await expect(a.locator('.cs-caption-overlay')).toHaveText('A dolphin!');
    await a.getByLabel(/I reviewed/).check();
    await a.getByLabel(/I can see/).check();
    await press(a, /Share .* with Alex/);
    await expect(a.getByText('Shared with Alex.')).toBeVisible();
    await press(a, 'Switch to Alex');
    await press(a, 'Show both sides');
    await press(a, 'Play');
    const src = await a.getByLabel('Shared view from Jo').getAttribute('src');
    expect(src).toMatch(/^\/sample\/api\//);
    expect((await b.request.get(origin + src)).status()).toBe(404);
    await expect(a.getByText('Playing', { exact: true })).toBeVisible();
    await expect(a.locator('.cs-shared-caption')).toHaveText('A dolphin!');
    await press(a, 'Back to my video');
    await expect(a.getByRole('button', { name: 'Show both sides' })).toBeFocused();
    await press(a, 'Show both sides');
    await press(a, 'Play');
    const another = await a.context().newPage();
    await another.goto(origin + '/sample/');
    await expect(another.getByRole('button', { name: 'Show both sides' })).toBeVisible();
    await press(another, 'Reset sample');
    await expect(another.getByRole('button', { name: 'Find another view' })).toBeVisible();
    await another.close();
    await expect(a.getByRole('button', { name: 'Find another view' })).toBeVisible();
    await expect(a.getByRole('button', { name: 'Show both sides' })).toHaveCount(0);
    expect((await a.request.get(origin + src)).status()).toBe(404);
    await b.reload();
    await expect(b.getByText('Request closed')).toBeVisible();
    const moments = a.getByRole('radiogroup', { name: 'Choose a moment' }).getByRole('radio');
    await moments.nth(2).check();
    await expect.poll(() => a.locator('.sample-stage .cs-video')
      .evaluate(v => (v as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2);
    await a.screenshot({ path: info.outputPath('moments.jpg'), scale: 'css', fullPage: true, animations: 'disabled' });
    expect(await search(a)).toBe('needs_input');
    await expect(a.getByText('Try a different moment')).toBeVisible();
    await expect(a.getByText('No matching view')).toHaveCount(0);
    await moments.nth(1).check();
    await search(a);
    await expect(a.getByText('Waiting for Jo')).toBeVisible();
    await expect(moments.first()).toBeDisabled();
    await press(a, 'Switch to Jo');
    await press(a, 'Inspect privately');
    await press(a, 'Subject absent');
    await expect(a.getByText(/Recording skipped/)).toBeVisible();
    const afterDismissal = a.waitForResponse(
      (r) => r.request().method() === 'GET' && /\/sample\/api\/wishes\/[^/]+$/.test(r.url()),
    );
    await press(a, 'Switch to Alex');
    expect((await (await afterDismissal).json()).state).toBe('miss');
    await expect(a.getByText('No matching view')).toBeVisible();
    await a.goto('about:blank');
    await a.goBack();
    await expect(a.getByText('Simulating Alex')).toBeVisible();
    await a.context().clearCookies();
    await press(a, 'Switch to Jo');
    await press(a, 'Start new sample');
    await expect(a.getByText('Simulating Alex')).toBeVisible();
    expect(partnerCalls).toBe(0);
  } finally {
    await ca.close();
    await cb.close();
    await stop?.();
  }
});
