import { test, expect, chromium, type Page, type Route, type TestInfo } from '@playwright/test';
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createWorkspaces } from '../../server/workspaces.js';
import { skipFirstTour } from '../support/discovery.js';
import { testPlanner } from '../support/workspace-planner.js';
import { exportBox } from '../support/export-box.js';
import { guestInbox } from '../support/guest-inbox.js';
import type { GuestMailer } from '../../server/guest-access.js';

async function boot(box?: ReturnType<typeof exportBox>, planner = testPlanner, mail?: GuestMailer) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-accounts-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error('No address');
  const origin = 'http://127.0.0.1:' + addr.port;
  let service = createWorkspaces(root, origin,undefined,mail,box?.config,planner);
  server.on('request', service.app);
  return {
    origin,
    async restart() {
      server.off('request', service.app);
      await service.stop();
      service = createWorkspaces(root, origin,undefined,mail,box?.config,planner);
      server.on('request', service.app);
    },
    async stop() {
      server.closeAllConnections();
      server.close();
      await service.stop();
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}
const password = 'single use test account';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function checkStepNumbers(page: Page) {
  const help = page.getByRole('link', { name: 'How it works' }).last();
  await help.click();
  await expect(page.getByRole('dialog', { name: 'How it works' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const lineCounts = await page.locator('#how li > span').evaluateAll((numbers) =>
    numbers.map((number) => {
      const range = document.createRange();
      range.selectNodeContents(number);
      return new Set(Array.from(range.getClientRects(), (rect) => rect.top)).size;
    }),
  );
  expect(lineCounts).toEqual([1, 1, 1]);
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 0));
}
async function snap(p: Page, info: TestInfo, name: string) {
  await p.evaluate(() => document.fonts.ready);
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await p.screenshot({
    path: info.outputPath(name + '.jpg'),
    scale: 'css',
    fullPage: true,
    animations: 'disabled',
  });
}
async function signup(p: Page, name: string, passphrase = password, username = name.toLowerCase()) {
  await p.getByLabel('Your name').fill(name);
  await p.getByLabel('Username').fill(username);
  await p.getByLabel('Password', { exact: true }).fill(passphrase);
  await button(p, 'Create account').click();
  await expect(p.getByRole('heading', { name: 'Welcome, ' + name + '.' })).toBeVisible();
}
async function visit(p: Page, name: string) {
  await expect(p.locator('#workspace-navigation')).toBeAttached();
  if (await button(p, 'Menu').isVisible()) await button(p, 'Menu').click();
  const link = p
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('link', { name: new RegExp('^' + name) });
  await link.click();
  await expect(p.locator('nav[aria-label="Workspace"] a[aria-current="page"]')).toHaveText(new RegExp('^' + name));
}

test('landing photos open into two views, reverse and support reduced motion', async ({ page }) => {
  const service = await boot();
  try {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(service.origin);
    const opening = page.locator('.opening');
    const pair = page.locator('.both-sides');
    const reaction = page.locator('.reaction-shot');
    await expect(opening).toBeVisible();
    const photos = page.locator('.cover-art img');
    await expect(photos).toHaveCount(2);
    await photos.evaluateAll(images => Promise.all(images.map(image => (image as HTMLImageElement).decode())));
    await page.evaluate(() => document.fonts.ready);
    const width = () => reaction.evaluate(el => el.getBoundingClientRect().width);
    const original = await width();
    await page.evaluate(() => window.scrollTo(0, innerHeight * 0.67));
    await expect.poll(width).toBeGreaterThan(original * 1.2);
    const midway = await width();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(width).toBeCloseTo(original);
    const explore = opening.getByRole('button', { name: 'Scroll to explore' });
    await explore.press('Enter');
    await expect(pair).toBeFocused();
    await expect(pair.getByRole('heading')).toHaveCSS('opacity', '1');
    expect(await width()).toBeGreaterThan(midway);
    await expect(page.locator('.angle-note')).toHaveCSS('opacity', '0');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Back to the start' }).click();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await expect.poll(width).toBeCloseTo(original);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await explore.click();
    await expect(page.locator('.still-pair img')).toHaveCount(2);
    await expect(page.locator('.still-pair')).toBeInViewport();
    await expect(page.locator('.cover-art')).toHaveCSS('position', 'relative');
    await expect(page.getByText(/AI-generated|Unsplash|Baby Vazquez|Raging Yoni-Hawk|Xuanami|Trimmed and captioned|Illustrative photography|Footage & credits/i)).toHaveCount(0);
    const watch = page.locator('.chapters').getByRole('link', { name: 'Watch example' });
    await watch.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Watch example' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Watch example' }).getByText(/Baby Vazquez|Raging Yoni-Hawk|Trimmed and captioned|permission/i)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(watch).toBeFocused();
    await page.getByRole('link', { name: 'Sign in' }).first().click();
    await page.getByRole('button', { name: 'How it works' }).click();
    await expect(page.getByRole('dialog', { name: 'How it works' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'How it works' }).getByText(/Illustrative photography|Unsplash/i)).toHaveCount(0);
    await expect(page.locator('video')).toHaveCount(0);
  } finally {
    await service.stop();
  }
});

test('public members invite multiple friends, keep one library and choose access per video', async ({
  page: a,
  browser,
}, info) => {
  const target = process.env.COUNTERSHOT_VERIFY_ORIGIN;
  if (target && target !== 'https://countershot.fly.dev') throw Error('Unexpected verification target.');
  if (target && info.project.use.isMobile) test.skip();
  test.setTimeout(370000);
  const service = target ? { origin: target, stop: async () => {} } : await boot();
  const suffix = target ? randomBytes(6).toString('hex') : '';
  const secret = randomBytes(32).toString('hex');
  const b = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const c = await browser.newPage({ viewport: { width: 320, height: 800 }, hasTouch: true, isMobile: true });

  const issue = async (p: Page) => {
    await button(p, 'Create invite link').click();
    return p.getByLabel('Invitation link').inputValue();
  };
  try {
    for (const [p, name] of [
      [a, 'Harper'],
      [b, 'Jordan'],
      [c, 'Vale'],
    ] as const) {
      await p.goto(service.origin + '/signup');
      await expect(p.getByLabel('Owner setup code')).toHaveCount(0);
      await signup(p, name, secret, name.toLowerCase() + suffix);
      if (target && await button(p, 'Continue without a Sprite').isVisible()) {
        await button(p, 'Continue without a Sprite').click();
        await p.getByRole('link', { name: 'Connect with a friend' }).click();
      } else {
        await button(p, 'Invite a partner').click();
        await skipFirstTour(p);
      }
    }
    async function connect(friend: Page) {
      for (const p of [a, friend]) {
        await p.getByLabel(/Allow sound pattern/).check();
        await button(p, 'Agree and connect').click();
        await expect(p.locator('.cs-pairing')).toContainText(
          p === a ? 'Waiting for your partner' : 'Connected',
        );
      }
    }
    async function ask(friend: Page, first: boolean, allowed: boolean) {
      await visit(friend, 'Library');
      if (first) {
        await friend.locator('input[type=file]').setInputFiles('fixtures/cleared/seat-01.mp4');
        await button(friend, 'Add recording').click();
      } else await friend.getByRole('button', { name: /Find a moment/ }).click();
      await expect(friend.getByLabel('Question for Harper (optional)')).toBeVisible({ timeout: 25000 });
      await button(friend, 'Adjust timing').click();
      await friend.getByLabel('Chosen moment (s)').fill('12');
      await button(friend, 'Use automatic timing').click();
      await friend.getByRole('checkbox',{name:/Allow a third-party AI service/}).check();
      await button(friend, 'Find another view').click();
      await expect(friend.locator('#view-inbox .cs-wish-list')).toContainText(
        allowed ? 'Waiting for a reply' : "This view isn't available",
        { timeout: target ? 60000 : 20000 },
      );
    }
    const link = await issue(a);
    await b.goto(link);
    await expect(b.getByRole('heading', { name: 'Join Harper?' })).toBeVisible();
    await snap(b, info, 'join-friend');
    await button(b, 'Accept invitation').click();
    await expect(b.locator('.partner-name')).toContainText('Harper');
    await expect(a.locator('.partner-name')).toContainText('Jordan', { timeout: 12000 });
    await connect(b);
    await visit(a, 'Library');
    await a.locator('input[type=file]').setInputFiles('fixtures/cleared/room-01.mp4');
    await button(a, 'Add recording').click();
    await expect(a.getByLabel('Question for Jordan (optional)')).toBeVisible({ timeout: 20000 });
    await visit(a, 'Library');
    const media = (await a.locator('.cs-recording-item video').getAttribute('src'))!;

    await visit(a, 'Partner');
    await expect(a.locator('.cs-pairing')).toContainText('You can both request and share clips');
    await button(a, 'Invite another friend').click();
    const second = await issue(a);
    await button(c, 'Sign out').click();
    await expect(c.getByLabel('Username')).toBeVisible();
    await c.goto(second);
    await c.getByRole('link', { name: 'Sign in', exact: true }).click();
    await c.getByLabel('Username').fill('vale' + suffix);
    await c.getByLabel('Password', { exact: true }).fill(secret);
    await button(c, 'Sign in').click();
    await button(c, 'Accept invitation').click();
    await expect(c.locator('.partner-name')).toContainText('Harper');
    await expect(a.locator('.partner-name')).toContainText('Vale', { timeout: 12000 });
    await connect(c);
    await snap(a, info, 'two-friends');
    await visit(a, 'Library');
    await expect(a.locator('.cs-recording-item')).toContainText('room-01');
    await expect(a.locator('.video-access')).toContainText('Only you');
    expect((await a.request.get(service.origin + media)).status()).toBe(200);
    for (const p of [b, c]) expect((await p.request.get(service.origin + media)).status()).toBe(404);
    await a.locator('.video-access').click();
    const access = a.getByRole('dialog');
    await access.getByRole('checkbox', { name: /Jordan/ }).check();
    await snap(a, info, 'choose-friends');
    await button(a, 'Save access').click();
    await expect(a.locator('.video-access')).toContainText('Jordan');
    await expect(a.locator('.video-access')).not.toContainText('Vale');
    await snap(a, info, 'personal-library');
    await ask(b, true, true);
    await ask(c, true, false);
    await expect(c.locator('#view-inbox')).not.toContainText('Waiting for a reply');
    await visit(a, 'Inbox');
    await expect(a.locator('.inbox-row')).toContainText('From Jordan');
    await expect(button(a, 'Inspect privately')).toHaveCount(1);
    await visit(a, 'Library');
    await expect(a.locator('.cs-recording-item')).toContainText('room-01');
    await expect(a.locator('.video-access')).toContainText('Jordan');
    await a.locator('.video-access').click();
    await access.getByRole('checkbox', { name: /Vale/ }).check();
    await button(a, 'Save access').click();
    await expect(a.locator('.video-access')).toContainText('Jordan, Vale');
    await a.reload();
    await expect(a.locator('.video-access')).toContainText('Jordan, Vale');
    await ask(c, false, true);
    await a.locator('.video-access').click();
    await access.getByRole('checkbox', { name: /Jordan/ }).uncheck();
    await button(a, 'Save access').click();
    await expect(a.locator('.video-access')).toContainText('Vale');
    await expect(a.locator('.video-access')).not.toContainText('Jordan');
    for (const p of [b, c]) expect((await p.request.get(service.origin + media)).status()).toBe(404);
    await expect(b.locator('#view-inbox .cs-wish-list')).not.toContainText('Waiting for a reply', {
      timeout: 12000,
    });
    await c.reload();
    await expect(c.locator('#view-inbox .cs-wish-list')).toContainText('Waiting for a reply');
    // A fresh grant must allow a fresh match without reviving the old request.
    await a.locator('.video-access').click();
    await access.getByRole('checkbox', { name: /Jordan/ }).check();
    await button(a, 'Save access').click();
    await expect(a.locator('.video-access')).toContainText('Jordan, Vale');
    await ask(b, false, true);
    await expect(
      b.locator('#view-inbox .cs-wish-state').filter({ hasText: 'Waiting for a reply' }),
    ).toHaveCount(1);
    // Both friends allow Harper to find the same instant on their cameras.
    for (const p of [b, c]) {
      await visit(p, 'Library');
      await p.locator('.video-access').click();
      await p
        .getByRole('dialog')
        .getByRole('checkbox', { name: /Harper/ })
        .check();
      await button(p, 'Save access').click();
      await expect(p.locator('.video-access')).toContainText('Harper');
    }
    await a.getByRole('button', { name: /Find a moment/ }).click();
    await button(a, 'Adjust timing').click();
    await a.getByLabel('Chosen moment (s)').fill('10');
    await button(a, 'Use automatic timing').click();
    await button(a, 'Select all').click();
    await a.getByLabel('Question for friends (optional)').fill('What did you see?');
    await snap(a, info, 'ask-two');
    // Model a lost acknowledgement after the server accepted one recipient.
    const retry = !target && info.project.name === 'phone-chrome';
    if (retry)
      await a.route(
        '**/api/friends/*/wishes',
        async (route) => {
          const result = await route.fetch();
          expect(result.ok()).toBeTruthy();
          await route.abort();
        },
        { times: 1 },
      );
    await a.getByRole('checkbox',{name:/Allow a third-party AI service/}).check();
    await button(a, 'Ask 2 friends').click();
    if (retry) {
      await expect(a.getByText(/Only those friends are selected for retry/)).toBeVisible();
      await expect(a.locator('.ask-options input:checked')).toHaveCount(1);
      await a.getByRole('checkbox',{name:/Allow a third-party AI service/}).check();
      await button(a, 'Find another view').click();
    }
    const mail = a.locator('.inbox-row');
    await expect(a.locator('.moment-reply').filter({ hasText: 'Waiting for a reply' })).toHaveCount(2, {
      timeout: target ? 90000 : 30000,
    });
    await expect(button(a, 'Inspect privately')).toHaveCount(2);
    await snap(a, info, 'all-inbox');
    await button(a, 'To review').click();
    await expect(mail).toHaveCount(2);
    await button(a, 'Sent').click();
    await expect(mail).toHaveCount(1);
    await expect(mail).toContainText('To Vale');
    await a.getByLabel('Search inbox').fill('Jordan');
    await expect(mail).toHaveCount(1);
    await expect(mail).toContainText('To Jordan');
    await a.getByLabel('Search inbox').clear();
    await button(a, 'All').click();
    await a.reload();
    await expect(mail).toHaveCount(3);
    for (const p of [b, c]) {
      await visit(p, 'Inbox');
      await expect(p.locator('.inbox-row').filter({ hasText: 'What did you see?' })).toHaveCount(1);
      await expect(p.locator('#view-inbox')).not.toContainText(p === b ? 'Vale' : 'Jordan');
    }
    await mail.filter({ hasText: 'From Jordan' }).getByRole('button', { name: 'Inspect privately' }).click();
    await button(a, 'Decline request').click();
    await expect(button(a, 'Inspect privately')).toHaveCount(1, { timeout: 12000 });
    await expect(mail.filter({ hasText: 'From Vale' })).toHaveCount(1);
    // Same original, two independently trimmed replies. Vale starts half
    // a second later. Check the actual frame-aligned cuts after preview.
    const origins: number[] = [];
    for (const p of [b, c]) {
      await button(p, 'Inspect privately').click();
      if (p === c) {
        const cut = p.getByLabel('Cut start (s)');
        await cut.fill(String(Number(await cut.inputValue()) + 0.5));
      }
      await button(p, 'Preview cut').click();
      await button(p, 'Play preview with sound').click();
      origins.push(Number(await p.getByLabel('Cut start (s)').inputValue()));
      await p.getByLabel(/I reviewed the picture/).check({ timeout: 25000 });
      await p.getByLabel(/I can see/).check();
      await p.getByRole('button', { name: /Share .* seconds with Harper/ }).click();
      await button(p, 'Shared').click();
      await expect(p.locator('.inbox-row')).toContainText('Shared with Harper');
      if (p === b) await expect(button(a, 'Show both sides')).toBeVisible({ timeout: 12000 });
    }
    await button(a, 'Sent').click();
    await expect(button(a, 'Watch 3 angles')).toBeVisible({ timeout: 15000 });
    await a.reload();
    await button(a, 'Sent').click();
    await expect(mail).toHaveCount(1);
    await expect(mail).toContainText('2 of 2 replies ready');
    await snap(a, info, 'thread');
    await button(a, 'Watch 3 angles').click();
    const theater = a.getByRole('dialog', { name: 'All angles' });
    const clock = theater.getByLabel('Shared time');
    const streams = theater.locator('video');
    await expect(streams).toHaveCount(3);
    await expect(clock).toBeVisible({ timeout: 15000 });
    const times = () => streams.evaluateAll((v) => v.map((node) => (node as HTMLVideoElement).currentTime));
    await expect.poll(() => clock.inputValue().then(Number), { timeout: 12000 }).toBeGreaterThan(350);
    await button(a, 'Pause').click();
    await clock.press('Home');
    await expect.poll(() => times().then((t) => t[2]!)).toBeLessThan(0.005);
    const start = await times();
    expect(origins[1]! - origins[0]!).toBeGreaterThan(0.45);
    expect(start[1]! - start[2]!).toBeCloseTo(origins[1]! - origins[0]!, 2);
    expect(start[2]).toBeCloseTo(0, 2);
    await expect.poll(() => theater.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await snap(a, info, 'all-angles');
    await button(a, 'Play').click();
    await expect.poll(() => clock.inputValue().then(Number), { timeout: 12000 }).toBeGreaterThan(650);
    await button(a, 'Jordan').click();
    await expect(a.getByLabel('Shared view from Jordan')).toBeVisible();
    await expect(theater.locator('.angle-tile[aria-hidden=false]')).toHaveCount(1);
    await button(a, 'All angles').click();
    await button(a, 'Pause').click();
    await expect(theater.locator('.cs-player-status')).toHaveText('Paused');
    const moved = (await times()).map((t, i) => t - start[i]!);
    expect(Math.min(...moved)).toBeGreaterThan(0.55);
    expect(Math.max(...moved) - Math.min(...moved)).toBeLessThan(0.1);
    await button(a, 'Jump to chosen moment').click();
    await expect.poll(() => times().then((t) => Math.abs(t[0]! - 10))).toBeLessThan(0.05);
    await clock.press('Home');
    await expect
      .poll(() => times().then((t) => Math.max(...t.map((v, i) => Math.abs(v - start[i]!)))))
      .toBeLessThan(0.05);
    await button(a, 'Replay').click();
    await expect.poll(() => clock.inputValue().then(Number)).toBeGreaterThan(300);
    await a.keyboard.press('Escape');
    await expect(button(a, 'Watch 3 angles')).toBeFocused();
    const permit = async (p: Page, owner = false) => {
      const open = p.waitForResponse(
        (r) =>
          r.request().method() === 'POST' &&
          (owner ? r.url().endsWith('/api/moments') : r.url().endsWith('/prepare')),
        { timeout: 85000 },
      );
      await button(p, owner ? 'Share moment' : 'Review sharing').click({ timeout: 15000 });
      const response = await open;
      if (!response.ok())
        throw Error('Preparing clip ' + response.status() + ' ' + (await response.text()).slice(0, 200));
      const invite = p.locator('dialog.share-permission');
      await expect(invite).toContainText(p === b ? 'Harper' : 'Jordan');
      const approve = button(p, owner ? 'Ask for permission' : 'Allow group playback');
      await expect(approve).toBeDisabled();
      const permission = p.getByLabel(/I agree to share my previewed/);
      await expect(permission).toBeEnabled({ timeout: 20000 });
      await snap(p, info, owner ? 'owner-consent' : 'group-consent-' + (p === b ? 'b' : 'c'));
      const id = (await response.json()).id as string;
      if (owner) {
        await expect(button(b, 'Review sharing')).toHaveCount(0);
        expect((await b.request.get(service.origin + '/api/moments/' + id + '/0/preview')).status()).toBe(
          404,
        );
      }
      await permission.check();
      await approve.click();
      await expect(invite).toHaveCount(0);
      return service.origin + '/api/moments/' + id;
    };
    if (!target && info.project.name === 'phone-chrome') {
      const denied = await permit(a, true);
      await button(c, 'Decline sharing').click({ timeout: 12000 });
      await button(c, 'End group access').click();
      await expect(a.locator('.shared-moment')).toContainText('Group sharing ended', { timeout: 12000 });
      await expect(button(b, 'Review sharing')).toHaveCount(0, { timeout: 12000 });
      expect((await c.request.get(denied + '/0/media')).status()).toBe(404);
      await button(a, 'Sent').click();
    }
    const base = await permit(a, true);
    await expect(button(b, 'Review sharing')).toBeVisible({ timeout: 12000 });
    await expect(button(c, 'Review sharing')).toBeVisible({ timeout: 12000 });
    await button(b, 'To review').click();
    await permit(b);
    await expect(b.locator('.shared-moment').filter({ hasText: 'Waiting for Vale' })).toHaveCount(1);
    if ('restart' in service) await service.restart();
    await b.reload();
    await expect(b.locator('.shared-moment').filter({ hasText: 'Waiting for Vale' })).toHaveCount(1, {
      timeout: 12000,
    });
    await expect(button(a, 'Watch together')).toHaveCount(0);
    for (const p of [a, b, c]) expect((await p.request.get(base + '/0/media')).status()).toBe(404);
    expect((await c.request.get(base + '/1/preview')).status()).toBe(404);
    await permit(c);
    for (const p of [a, b, c]) await expect(button(p, 'Watch together')).toBeVisible({ timeout: 15000 });
    await snap(c, info, 'group-ready');
    if (!target) {
      const outsider = await browser.newPage();
      try {
        await outsider.goto(service.origin + '/signup');
        await signup(outsider, 'Quinn');
        for (const route of ['/0/media', '/0/preview', '/1/media']) {
          expect((await outsider.request.get(base + route)).status()).toBe(404);
        }
        const inbox = await (await outsider.request.get(service.origin + '/api/inbox')).json();
        expect(inbox.moments).toEqual([]);
      } finally {
        await outsider.close();
      }
    }
    for (const p of [b, c]) {
      await button(p, 'Watch together').click();
      const player = p.getByRole('dialog', { name: 'All angles' });
      await expect(player.locator('video')).toHaveCount(3);
      await expect
        .poll(() => player.getByLabel('Shared time').inputValue().then(Number), { timeout: 16000 })
        .toBeGreaterThan(700);
      await button(p, 'Pause').click();
      const sound = player.getByText(/^Sound from /);
      await expect(sound).toBeVisible();
      await expect(sound).not.toHaveText(/^Sound from (.+) \(\1\)$/);
      const played = await player
        .locator('video')
        .evaluateAll((v) => v.map((n) => (n as HTMLVideoElement).currentTime));
      expect(Math.min(...played)).toBeGreaterThan(0.5);
      expect(Math.max(...played) - Math.min(...played)).toBeLessThan(0.1);
      await button(p, 'Jump to chosen moment').click();
      await expect
        .poll(() => player.getByLabel('Shared time').inputValue().then(Number))
        .toBeGreaterThan(2000);
      await snap(p, info, 'contributor-' + (p === b ? 'b' : 'c'));
      if (p === b) await button(p, 'Close').click();
    }
    const revokePrivate = !target && info.project.name === 'phone-chrome';
    if (revokePrivate) await button(b, 'Revoke access').click();
    else {
      await button(b, 'Stop group sharing').click();
      await button(b, 'End group access').click();
    }
    await expect(c.getByRole('dialog', { name: 'All angles' })).toHaveCount(0, { timeout: 8000 });
    for (const p of [a, b, c]) {
      await expect(button(p, 'Watch together')).toHaveCount(0, { timeout: 12000 });
      expect((await p.request.get(base + '/0/media')).status()).toBe(404);
    }
    await button(a, 'Sent').click();
    if (!revokePrivate) {
      await button(a, 'Watch 3 angles').click();
      await expect(clock).toBeVisible({ timeout: 15000 });
      await expect.poll(() => clock.inputValue().then(Number)).toBeGreaterThan(350);
      await button(b, 'Revoke access').click();
      await expect(theater).toHaveCount(0, { timeout: 12000 });
    }
    await expect(button(a, 'Watch 3 angles')).toHaveCount(0, { timeout: 12000 });
    await button(a, 'Show both sides').click();
    await expect(a.getByLabel('Shared view from Vale')).toBeVisible({ timeout: 12000 });
    await button(a, 'Back to my video').click();
    await visit(a, 'Inbox');
    const vale = a.locator('.moment-reply').filter({ hasText: 'From Vale' });
    await vale.getByRole('button', { name: /Details for/ }).press('Enter');
    await expect(vale.getByRole('button', { name: /Hide details/ })).toHaveAttribute('aria-expanded', 'true');
    await vale.getByRole('button', { name: 'Cancel request' }).click();
    await expect(button(c, 'Revoke access')).toHaveCount(0, { timeout: 12000 });
    await expect(mail.filter({ hasText: 'From Vale' })).toHaveCount(1);
    for (const p of [b, c]) {
      await visit(p, 'Library');
      await button(p, 'Delete video').click();
      await button(p, 'Delete permanently').click();
      await expect(p.locator('.cs-recording-item')).toHaveCount(0);
      await visit(p, 'Partner');
    }
    // The invitee can also invite a third user from the same account.
    await button(b, 'Invite another friend').click();
    const third = await issue(b);
    await c.goto(third);
    await expect(c.getByRole('heading', { name: 'Join Jordan?' })).toBeVisible();
    await button(c, 'Accept invitation').click();
    await expect(c.locator('.partner-name')).toContainText('Jordan');
    await expect(c.locator('.friend-settings button')).toHaveCount(3);
    await snap(c, info, 'second-incoming');
    await visit(a, 'Library');
    await button(a, 'Delete video').click();
    await button(a, 'Delete permanently').click();
    await expect(a.locator('.cs-recording-item')).toHaveCount(0);
    for (const p of [a, b, c]) {
      await button(p, 'Sign out').click();
      await expect(p.getByLabel('Username')).toBeVisible();
    }
  } catch (error) {
    await a.screenshot({ path: info.outputPath('owner-error.jpg'), scale: 'css', fullPage: true });
    throw error;
  } finally {
    await b.close();
    await c.close();
    await a.close();
    await service.stop();
  }
});

test('Box explains skipped videos and updates reasons without starting another check', async ({page}, info) => {
  const service = await boot(exportBox());
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(service.origin);
    await page.getByRole('link', { name: 'Create account' }).last().click();
    await signup(page, 'Jamie');
    await page.clock.install();
    let reasons: Record<string, number> = { unsupported: 1, size: 1, exports: 2, unknown: 1 };
    let writes = 0;
    page.on('request', request => {
      if (request.url().includes('/api/box') && request.method() !== 'GET') writes++;
    });
    await page.route('**/api/box', route => route.fulfill({ json: {
      status: 'ready', phase: 'skipped', grant: 'root_readonly', revision: 'one', checked: 1798793100000,
      selection: { roots: ['0'], exclude: [] }, total: 8, imported: 0, skipped: 8, duplicates: 2, removed: 1,
      ...reasons,
    }}));
    await page.route('**/api/box/folders?*', route => route.fulfill({json: {items: [], cursor: null}}));
    await button(page, 'Add my videos').click();
    await skipFirstTour(page);
    const status = page.locator('.box-line').getByRole('status');
    await expect(status).toContainText('Imported 0 videos');
    const details = button(page, 'Review 8 skipped files');
    const manage = button(page, 'Manage');
    const report = page.getByRole('dialog', { name: 'Skipped imports' });
    await expect(details).toBeVisible();
    await expect(page.locator('.library-head')).not.toContainText('\u00b7');
    await expect(page.getByText('Unsupported format', { exact: true })).toHaveCount(0);
    await snap(page, info, 'box-reasons');
    if (info.project.use.isMobile) {
      await page.setViewportSize({width: 320, height: 740});
      await snap(page, info, 'box-narrow');
      await expect(manage).toBeInViewport();
      expect(await manage.evaluate(el => {
        const text = document.createRange();
        text.selectNodeContents(el);
        return text.getClientRects().length;
      })).toBe(1);
    }
    await details.press('Enter');
    const breakdown = report.locator('dl > div');
    await expect(breakdown).toHaveText([
      'Unsupported format1', 'Invalid file size1', 'Unknown reason1', 'Duplicates2', 'Removed here1', 'Saved exports2',
    ]);
    await expect(report).toContainText('H.264 MP4s under 30 MiB');
    await snap(page, info, 'skipped-imports');
    await page.keyboard.press('Escape');
    await expect(details).toBeFocused();
    await manage.focus();
    await manage.press('Enter');
    await expect(button(page, 'Close Box settings')).toBeFocused();
    reasons = { unsupported: 2, size: 1, exports: 1, unknown: 1 };
    // Close triggers its own refresh. Wait for it before advancing the poll clock.
    await page.keyboard.press('Escape');
    await expect(manage).toBeFocused();
    await details.click();
    await expect(breakdown.filter({ hasText: 'Saved export' })).toHaveText('Saved export1');
    await expect(breakdown.filter({ hasText: 'Unsupported format' })).toHaveText('Unsupported format2');
    reasons = {};
    await page.clock.fastForward(31000);
    await expect(breakdown.filter({ hasText: 'Other skipped files' })).toHaveText('Other skipped files5');
    await expect(report).not.toContainText('H.264');
    await page.keyboard.press('Escape');
    expect(writes).toBe(0);
  } finally {
    await service.stop();
  }
});

test('Box selections survive stale tabs and independently selected copies survive removal', async ({page}, info) => {
  test.setTimeout(90000);
  const box = exportBox();
  const original = box.config.request;
  const bytes = fs.readFileSync('fixtures/cleared/seat-01.mp4');
  const folder = (id: string, name: string) => ({
    id, name, type: 'folder', parent: {id: '0'}, owned_by: {id: '101'}, item_status: 'active', is_externally_owned: false,
  });
  const movie = (id: string, parent: string, name: string) => ({
    ...folder(id, name), type: 'file', parent: {id: parent}, file_version: {id: id + '1'},
    size: bytes.length, sha1: createHash('sha1').update(bytes).digest('hex'),
  });
  const entries = [
    folder('14', 'Drawing night'), folder('15', 'From my phone'),
    movie('17', '14', 'The first laugh.mp4'), movie('18', '15', 'From the other chair.mp4'),
  ];
  const downloads: string[] = [];
  box.config.request = async (input, init) => {
    const url = new URL(String(input));
    const match = url.pathname.match(/^\/2\.0\/(?:folders|files)\/(\d+)(?:\/(items|content))?$/);
    if (!match) return original(input, init);
    expect(init?.method).toBe('GET');
    const id = match[1]!;
    if (match[2] === 'items')
      return Response.json({entries: entries.filter(e => e.parent.id === id), next_marker: null});
    if (match[2] === 'content') {
      expect(url.searchParams.get('version')).toBe(id + '1');
      downloads.push(id);
      return new Response(bytes);
    }
    return Response.json(entries.find(e => e.id === id));
  };
  const service = await boot(box);
  const other = await page.context().newPage();
  try {
    await page.goto(service.origin);
    await page.getByRole('link', { name: 'Create account' }).last().click();
    await signup(page, 'Jamie');
    await button(page, 'Add my videos').click();
    await skipFirstTour(page);
    await page.route('https://account.box.com/**', async route => {
      const url = new URL(route.request().url());
      const callback = new URL(url.searchParams.get('redirect_uri')!);
      expect(callback.origin + callback.pathname).toBe(service.origin + '/api/box/callback');
      callback.searchParams.set('state', url.searchParams.get('state')!);
      callback.searchParams.set('code', 'disposable');
      await route.fulfill({status: 303, headers: {location: callback.href}});
    });
    await button(page, 'Connect Box').click();
    await button(page, 'Continue to Box').click();
    await page.getByLabel('All videos I own').check();
    await button(page, 'Add to library').click();
    const summary = page.locator('.box-line').getByRole('status');
    await expect(summary).toContainText(/Imported 1 video.*1 duplicate/, {timeout: 15000});
    await expect(page.locator('.cs-recording-item')).toHaveCount(1);
    await expect(page.locator('.cs-recording-item')).toContainText('The first laugh');
    await service.restart();
    await other.clock.install();
    await other.goto(service.origin + '/app#recordings');
    await button(other, 'Manage').click();
    await expect(other.getByLabel('Drawing night', {exact:true})).toBeChecked();
    await button(page, 'Manage').click();
    await page.getByLabel('Drawing night', {exact:true}).uncheck();
    await button(page, 'Save selection').click();
    await expect(page.locator('.cs-recording-item')).toContainText('From the other chair', {timeout: 15000});
    await expect(page.locator('.cs-recording-item')).toContainText('From Box');
    expect(downloads).toEqual(['17','18','18']);
    // The old tab has a live poll but an older edit. It cannot silently
    // retain every folder under the new revision.
    await other.clock.fastForward(31000);
    const latest = button(other, 'Review current settings');
    await expect(latest).toBeFocused();
    await expect(button(other, 'Save selection')).toHaveCount(0);
    await snap(other, info, 'box-selection-changed');
    await latest.press('Enter');
    await expect(other.getByLabel('Drawing night', {exact:true})).not.toBeChecked();
    await expect(other.getByLabel('From my phone', {exact:true})).toBeChecked();
    await button(other, 'Disconnect').click();
    await button(page, 'Manage').click();
    await page.getByLabel('Drawing night', {exact:true}).check();
    await button(page, 'Save selection').click();
    await expect(summary).toContainText(/Imported 1 video.*1 duplicate/, {timeout: 15000});
    // A stale disconnect before the next poll also fails without changing access.
    const rejected = other.waitForResponse(r => r.url().endsWith('/api/box/disconnect'));
    await button(other, 'Disconnect Box').click();
    expect((await rejected).status()).toBe(409);
    await expect(latest).toBeFocused();
    await button(page, 'Delete video').click();
    await expect(page.getByText(/Your original stays in Box/)).toBeVisible();
    await button(page, 'Delete permanently').click();
    await expect(summary).toContainText('1 removed here');
    await button(page, 'Manage').click();
    await button(page, 'Check now').click();
    await expect(summary).toContainText('1 removed here', {timeout:10000});
    await expect(page.locator('.cs-recording-item')).toHaveCount(0);
    expect(downloads).toEqual(['17','18','18','17']);
    await latest.click();
    await button(other, 'Disconnect').click();
    await button(other, 'Disconnect Box').click();
    await expect(button(other, 'Connect Box')).toBeVisible();
  } finally {
    await other.close();
    await service.stop();
  }
});

test('signup, private invite, independent consent, uploads, decision and synchronized playback', async ({
  page: a,
  browser,
}, info) => {
  const target = process.env.COUNTERSHOT_VERIFY_ORIGIN;
  const providerConsent = /Allow a third-party AI service to choose/;
  if (target && target !== 'https://countershot.fly.dev') throw Error('Unexpected verification target.');
  if (target && info.project.use.isMobile) test.skip();
  test.setTimeout(target ? 240000 : 110000);
  const service = target ? { origin: target, stop: async () => {} } : await boot();
  const pass = () => (target ? randomBytes(32).toString('hex') : password);
  const suffix = target ? randomBytes(6).toString('hex') : '';
  const second = target ? await chromium.launch({ channel: 'msedge' }) : null;
  const { viewport, isMobile, hasTouch } = info.project.use;
  const b = second
    ? await second.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    : await browser.newPage({ viewport: viewport!, isMobile: !!isMobile, hasTouch: !!hasTouch });
  const errors: string[] = [];
  for (const p of [a, b]) p.on('pageerror', (err) => errors.push(err.message));
  try {
    await a.goto(service.origin);
    await expect(a.getByRole('heading', { name: /See what/ })).toBeVisible();
    await checkStepNumbers(a);
    await snap(a, info, 'landing');
    await a.getByRole('link', { name: 'Watch example' }).last().click();
    await button(a, 'Play example').click();
    await expect.poll(() => a.getByLabel('Example time').inputValue().then(Number)).toBeGreaterThan(0.2);
    await button(a, 'Pause example').click();
    await button(a, 'Close').click();
    await expect(a.getByLabel('Example time')).toHaveCount(0);
    await a.getByRole('link', { name: 'Before you start' }).click();
    await expect(a.getByRole('heading', { name: 'What videos work?' })).toBeVisible();
    await expect(a.locator('#questions').getByText(/AAC/)).toBeVisible();
    await a.keyboard.press('Escape');
    await a.getByRole('link', { name: 'Create account' }).last().click();
    await expect(a.getByLabel('Your name')).toBeVisible();
    await snap(a, info, 'signup');
    await signup(a, 'Maya', pass(), 'maya' + suffix);
    await snap(a, info, 'welcome');
    await a.reload();
    await expect(a.getByRole('heading', { name: 'Welcome, Maya.' })).toBeVisible();
    if (target && await button(a, 'Continue without a Sprite').isVisible()) {
      await button(a, 'Continue without a Sprite').click();
    } else {
      await button(a, 'Go to dashboard').click();
      await skipFirstTour(a);
    }
    await expect(a.getByRole('heading', { name: 'Hello, Maya' })).toBeVisible();
    await expect(a.getByRole('link', { name: 'Add my videos' })).toBeVisible();
    await expect(a.getByRole('heading', { name: 'Recent recordings' })).toHaveCount(0);
    await expect(button(a, 'Turn on private discovery')).toHaveCount(0);
    await snap(a, info, 'dashboard');
    await a.getByRole('link', { name: 'Connect with a friend' }).click();
    await snap(a, info, 'invite');
    await button(a, 'Create invite link').click();
    const link = await a.getByLabel('Invitation link').inputValue();
    expect(new URL(link).origin).toBe(service.origin);
    await b.goto(link);
    await expect(b.getByRole('heading', { name: 'Join your partner' })).toBeVisible();
    await signup(b, 'Sam', pass(), 'sam' + suffix);
    await button(b, 'Review connection').click();
    for (const p of [b, a]) {
      await expect(p.getByLabel(/Allow sound pattern/)).toBeVisible({ timeout: 8000 });
      await snap(p, info, p === b ? 'consent' : 'accept');
      await p.getByLabel(/Allow sound pattern/).check();
      await button(p, 'Agree and connect').click();
      await expect(p.locator('.cs-pairing')).toContainText(
        p === b ? 'Waiting for your partner' : 'Connected',
      );
    }
    for (const [p, file] of [
      [b, 'seat-01'],
      [a, 'room-01'],
    ] as const) {
      await visit(p, 'Library');
      if (p === a) await snap(p, info, 'upload');
      await p.locator('input[type=file]').setInputFiles('fixtures/cleared/' + file + '.mp4');
      await expect(p.getByLabel('Video title')).toHaveValue(file);
      await p.getByRole('checkbox', { name: p === a ? /Sam/ : /Maya/ }).check();
      await snap(p, info, p === a ? 'upload-sharing' : 'upload-other');
      await button(p, 'Add recording').click();
      await expect(p.locator('.cs-recording-list')).toContainText(file, { timeout: 20000 });
    }
    await expect(a.getByLabel('Question for Sam (optional)')).toBeVisible();
    await a.getByLabel('Scrub video').press('Home');
    await expect(a.locator('.window-summary')).toContainText('0.0 s');
    await button(a, 'Adjust timing').click();
    await a.getByLabel('Chosen moment (s)').fill('10');
    await button(a, 'Use automatic timing').click();
    await expect(a.locator('.window-summary')).toContainText('6.0 s');
    await a.getByLabel('Question for Sam (optional)').fill('Who laughed at the drawing?');
    await snap(a, info, 'moment');
    await expect(button(a,'Find another view')).toBeDisabled();
    await a.getByRole('checkbox',{name:providerConsent}).check();
    await button(a, 'Find another view').click();
    await expect(a.locator('#view-inbox .cs-wish-list')).toContainText('Waiting for a reply', {
      timeout: target ? 60000 : 15000,
    });
    await snap(a, info, 'sent');
    await visit(b, 'Home');
    await b.getByRole('link', { name: 'Review a request' }).click();
    await button(b, 'Inspect privately').click();
    await expect
      .poll(() => b.locator('.cs-cut video').evaluate((v: HTMLVideoElement) => v.readyState))
      .toBeGreaterThan(1);
    await snap(b, info, 'review');
    await button(b, 'Preview cut').click();
    await button(b, 'Play preview with sound').click();
    await b.getByLabel(/I reviewed the picture/).check({ timeout: 20000 });
    await b.getByLabel(/I can see/).check();
    await b.getByRole('button', { name: /Share .* seconds with Maya/ }).click();
    await expect(button(b, 'Revoke access')).toBeVisible();
    await a.reload();
    await button(a, 'Show both sides').click();
    await expect(a.getByLabel('Shared view from Sam')).toBeVisible({ timeout: 8000 });
    const beforePlay = Number(await a.getByLabel('Shared time').inputValue());
    await button(a, 'Play').click();
    await expect
      .poll(() => a.getByLabel('Shared time').inputValue().then(Number), { timeout: 10000 })
      .toBeGreaterThan(beforePlay + 800);
    await button(a, 'Pause').click();
    await expect(a.locator('.cs-player-status')).toHaveText('Paused');
    await button(a, 'Sam').click();
    await expect(a.getByLabel('Original view from Maya')).toBeHidden();
    await button(a, 'Both').click();
    await expect(a.getByLabel('Original view from Maya')).toBeVisible();
    await snap(a, info, 'playback');
    await button(a, 'Back to my video').click();
    await expect(a.getByLabel('Question for Sam (optional)')).toBeVisible();
    await visit(a, 'Home');
    const home = a.locator('#view-home');
    await expect(home.getByRole('heading', { name: 'Recent recordings' })).toBeVisible();
    await expect(home.getByRole('slider')).toHaveCount(0);
    const recent = home.getByRole('button', { name: /room-01/ });
    await expect
      .poll(() => recent.locator('video').evaluate((v: HTMLVideoElement) => v.readyState))
      .toBeGreaterThan(1);
    await snap(a, info, 'library-home');
    await home.getByRole('link', { name: 'Watch a shared moment' }).click();
    await expect(button(a, 'Show both sides')).toBeVisible();
    // The same invite and recordings work in reverse while the first clip is still shared.
    await visit(b, 'Library');
    await b.getByRole('button', { name: /Find a moment/ }).click();
    await expect(b.getByLabel('Question for Maya (optional)')).toBeVisible();
    await button(b, 'Adjust timing').click();
    await b.getByLabel('Chosen moment (s)').fill('12');
    await button(b, 'Use automatic timing').click();
    await b.getByLabel('Question for Maya (optional)').fill('What was on the screen?');
    await b.getByRole('checkbox',{name:providerConsent}).check();
    await button(b, 'Find another view').click();
    await expect(b.locator('#view-inbox .cs-wish-list')).toContainText('Waiting for a reply', {
      timeout: target ? 60000 : 15000,
    });
    await visit(a, 'Inbox');
    await button(a, 'Inspect privately').click();
    await button(a, 'Preview cut').click();
    await button(a, 'Play preview with sound').click();
    await a.getByLabel(/I reviewed the picture/).check({ timeout: 20000 });
    await a.getByLabel(/I can see/).check();
    await a.getByRole('button', { name: /Share .* seconds with Sam/ }).click();
    await expect(button(a, 'Revoke access')).toBeVisible();
    await b.reload();
    await button(b, 'Show both sides').click();
    await expect(b.getByLabel('Shared view from Maya')).toBeVisible({ timeout: 8000 });
    const reverseStart = Number(await b.getByLabel('Shared time').inputValue());
    await button(b, 'Play').click();
    await expect
      .poll(() => b.getByLabel('Shared time').inputValue().then(Number), { timeout: 10000 })
      .toBeGreaterThan(reverseStart + 800);
    await button(b, 'Pause').click();
    await snap(b, info, 'reverse-playback');
    await button(b, 'Back to my video').click();
    // Removing Sam from this video's audience ends his access, not Maya's.
    await visit(b, 'Inbox');
    await expect(button(b, 'Show both sides')).toBeVisible();
    await visit(a, 'Library');
    await a.locator('.video-access').click();
    await button(a, 'Clear all').click();
    await button(a, 'Save access').click();
    await expect(a.locator('.video-access')).toContainText('Only you');
    await expect(button(b, 'Show both sides')).toHaveCount(0, { timeout: 12000 });
    await visit(a, 'Inbox');
    await expect(button(a, 'Show both sides')).toBeVisible();
    await visit(b, 'Inbox');
    await button(b, 'Revoke access').click();
    await expect(button(a, 'Show both sides')).toHaveCount(0, { timeout: 10000 });
    await visit(a, 'Inbox');
    await expect(button(a, 'Revoke access')).toHaveCount(0);
    await visit(a, 'Partner');
    await button(a, 'Disconnect').click();
    await expect(a.locator('.cs-pairing')).toContainText('disconnected');
    await visit(b, 'Partner');
    await expect(b.locator('.cs-pairing')).toContainText('disconnected');
    await visit(b, 'Inbox');
    await expect(button(b, 'Show both sides')).toHaveCount(0);
    await visit(b, 'Partner');
    for (const p of [a, b]) {
      await p.getByLabel(/Allow sound pattern/).check();
      await button(p, 'Agree and connect').click();
      await expect(p.locator('.cs-pairing')).toContainText(
        p === a ? 'Waiting for your partner' : 'Connected',
      );
    }
    if (target) {
      for (const p of [a, b]) {
        await visit(p, 'Library');
        await button(p, 'Delete video').click();
        await button(p, 'Delete permanently').click();
        await expect(p.locator('.cs-recording-item')).toHaveCount(0);
        await button(p, 'Sign out').click();
        await expect(p.getByLabel('Username')).toBeVisible();
      }
    }
    expect(errors).toEqual([]);
  } finally {
    await b.close();
    await second?.close();
    await a.close();
    await service.stop();
  }
});

test('private event survives restart and only the confirmed audience can watch until withdrawal', async ({page:a,browser},info)=>{
 test.setTimeout(110000);
 const box=exportBox();
 const service=await boot(box);
 const b=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 const c=await browser.newPage({viewport:{width:768,height:920}});
 const link=(p:Page,name:string)=>p.getByRole('link',{name,exact:true}).last();
 async function add(p:Page,name:string){
   await p.locator('input[type=file]').setInputFiles('fixtures/cleared/'+name+'.mp4');
   await button(p,'Add recording').click();
   await expect(p.locator('.cs-recording-item')).toHaveCount(1,{timeout:15000});
 }
 async function join(p:Page,name:string,url:string){
   await p.goto(url);
   await signup(p,name);
   await button(p,'Review event invitation').click();
   await expect(p.getByText(/Hosted by Alice/)).toBeVisible();
   const consent=p.getByRole('checkbox',{name:/Allow automatic sound comparisons/});
   await expect(consent).not.toBeChecked();
   await consent.check();
   await button(p,'Join event').click();
   await expect(link(p,'Add videos')).toBeVisible();
 }
 try{
   await a.goto(service.origin);
   await link(a,'Create account').click();
   await signup(a,'Alice');
   await button(a,'Add my videos').click();
   await skipFirstTour(a);
   await add(a,'room-01');
   await visit(a,'Events');
   await link(a,'Create event').click();
   await a.getByLabel('Event name').fill('The December workshop');
   await a.getByRole('checkbox',{name:/Allow automatic sound comparisons/}).check();
   await button(a,'Create event').click();
   await button(a,'Create invitation link').click();
   const url=await a.getByLabel('Invitation link',{exact:true}).inputValue();
   await join(b,'Jon',url);
   await link(a,'Open event').click();
   await link(a,'Find another angle').click();
   const mark=a.getByRole('slider',{name:/Marked instant/});
   await mark.press('Home');
   for(let i=0;i<5;i++)await mark.press('PageUp');
   const marked=Number(await mark.inputValue());
   expect(marked).toBeGreaterThan(8800);
   expect(marked).toBeLessThan(12000);
   await a.getByLabel('Private note').fill('Who was laughing?');
   await expect(button(a,'Search this event')).toBeDisabled();
   await a.getByRole('checkbox',{name:/Allow a third-party AI service/}).check();
   await button(a,'Search this event').click();
   await button(a,'Keep looking').click();
   await expect(a.getByText(/Watching for new recordings/)).toBeVisible();
   await service.restart();
   await link(b,'Add videos').click();
   await add(b,'seat-01');
   await visit(b,'Library');
   await b.route('https://account.box.com/**', async route=>{
     const url=new URL(route.request().url());
     const callback=new URL(url.searchParams.get('redirect_uri')!);
     expect(callback.origin).toBe(service.origin);
     expect(callback.pathname).toBe(url.searchParams.get('scope')==='root_readonly'?'/api/box/callback':'/api/box/films/callback');
     callback.searchParams.set('state',url.searchParams.get('state')!);
     callback.searchParams.set('code','disposable-test-code');
     await route.fulfill({status:303,headers:{location:callback.href}});
   });
   await button(b,'Connect Box').click();
   await button(b,'Continue to Box').click();
   await button(b,'Close Box settings').click();
   await expect(button(b,'Choose folders')).toBeVisible();
   await visit(b,'Events');
   await b.getByRole('link',{name:/Ready for review/}).click({timeout:25000});
   await expect(b.getByText(/Who was laughing/)).toHaveCount(0);
   await b.getByRole('link',{name:/Alice’s moment/}).click();
   await b.getByLabel('Start (seconds)').fill('10');
   await b.getByLabel('End (seconds)').fill('14');
   await button(b,'Prepare preview').click();
   const preview=b.getByLabel('Exact clip preview');
   await preview.waitFor({timeout:15000});
   await expect(button(b,'Review sharing')).toHaveCount(0);
   await preview.click();
   const alice=b.getByRole('checkbox',{name:/Alice/});
   await alice.waitFor({timeout:10000});
   await alice.check();
   await button(b,'Review sharing').click();
   await expect(button(b,'Approve and share')).toBeVisible();
   await join(c,'Mia',url);
   await expect(b.getByText(/The event changed/)).toBeVisible();
   await expect(alice).not.toBeChecked();
   await expect(button(b,'Approve and share')).toHaveCount(0);
   await alice.check();
   await button(b,'Review sharing').click();
   await snap(b,info,'event-named-approval');
   await button(b,'Approve and share').click();
   await expect(button(b,'Withdraw access')).toBeVisible();
   expect(box.flags.uploads).toBe(0);
   await link(b,'Back to event').click();
   await button(b,'My clip only').click();
   const copy=b.getByRole('dialog');
   await copy.getByRole('checkbox').check();
   await button(b,'Prepare my clip').click();
   const film=copy.getByLabel('Exact copy for Box');
   await expect(film).toBeVisible();
   await expect(copy.getByRole('checkbox')).toBeDisabled();
   await expect(button(b,'Continue to Box')).toBeDisabled();
   await expect.poll(()=>film.evaluate((v:HTMLVideoElement)=>v.readyState)).toBeGreaterThan(1);
   await film.press('Space');
   await expect(copy.getByRole('checkbox')).toBeEnabled({timeout:10000});
   await copy.getByRole('checkbox').check();
   await snap(b,info,'copy-confirm');
   box.flags.dropped=true;
   await button(b,'Continue to Box').click();
   await expect(b.getByText('Saved and verified in Box')).toBeVisible();
   expect(box.flags.uploads).toBe(1);
   await b.getByRole('link',{name:/Alice’s moment/}).click();
   await button(a,'Show both sides').click();
   await button(a,'Replay').click();
   await expect(a.locator('dialog[open] video')).toHaveCount(2);
   await expect(a.getByText('Playing',{exact:true})).toBeVisible();
   await snap(a,info,'event-playing');
   await c.reload();
   await expect(link(c,'Add videos')).toBeVisible();
   await expect(c.getByText(/Shared moments|seat-01|Who was laughing/)).toHaveCount(0);
   await button(b,'Withdraw access').click();
   const blocked = Promise.withResolvers<void>();
   const delayFeed = async (route: Route) => {
     if (route.request().method() === 'GET') {
       await route.fulfill({status:503, json:{}});
       blocked.resolve();
       return;
     }
     await route.continue();
   };
   await a.route('**/api/events', delayFeed);
   try {
     await blocked.promise;
     await button(a,'Replay').click();
     await expect(a.getByText('Playing',{exact:true})).toBeVisible();
     const ack=b.waitForResponse(r=>r.url()===service.origin+'/api/events'&&r.request().method()==='POST'&&r.ok());
     await button(b,'Yes, withdraw').click();
     await ack;
     const confirmed=performance.now();
     await a.locator('dialog[open]').waitFor({state:'hidden',timeout:2000});
     expect(performance.now()-confirmed).toBeLessThan(2000);
     const checking = a.getByText('Playback stopped. Reconnect to check which angles are available.');
     await expect(checking).toBeVisible();
     await expect(checking).toBeFocused();
     await expect(a.locator('video[src*="/api/events/"]')).toHaveCount(0);
     await expect(a.getByText(/^2 angles/)).toHaveCount(0);
     await expect(a.getByText(/Another angle is ready/)).toHaveCount(0);
     await expect(button(a,'Show both sides')).toHaveCount(0);
   } finally {
     await a.unroute('**/api/events', delayFeed);
   }
    await expect(a.getByText('Playback stopped. This moment is no longer shared with you.')).toBeVisible();
    await button(a, 'Dismiss').click();
    const permissions = button(a, 'Search permissions');
    await expect(permissions).toBeFocused();
    await permissions.press('Enter');
    const roster = a.getByRole('dialog', { name: 'Members and permissions' });
    await expect(roster).toContainText('Original videos stay private');
    await roster.screenshot({ path: info.outputPath('permissions.png') });
    await roster.getByRole('button', { name: /^(Close|Leave) event$/ }).click();
    await a.keyboard.press('Escape');
    await expect(permissions).toBeFocused();
    await permissions.click();
    await expect(roster.getByRole('button', { name: /^Yes,/ })).toHaveCount(0);
    await a.keyboard.press('Escape');
   await visit(b,'Library');
   await button(b,'Box save history').click();
   await expect(b.getByRole('dialog', { name: 'Box save history' })).toContainText('Verified on delivery');
   expect(box.flags.uploads).toBe(1);
   await a.reload();
   await expect(a.getByText(/Watching for new recordings/)).toBeVisible();
   await expect(button(a,'Show both sides')).toHaveCount(0);
 } finally{
   await b.close(); await c.close();await service.stop();
 }
});

test('a newer scan can reopen a private event draft but a membership revision cannot', async ({ page }) => {
  test.setTimeout(75000);
  const service = await boot();
  const other = await page.context().newPage();
  try {
    await page.goto(service.origin);
    await page.getByRole('link', { name: 'Create account' }).last().click();
    await signup(page, 'Cora');
    await button(page, 'Add my videos').click();
    await skipFirstTour(page);
    await page.getByLabel('Recording file (MP4)').setInputFiles('fixtures/cleared/room-01.mp4');
    await button(page, 'Add recording').click();
    await expect(page.locator('.cs-recording-item')).toHaveCount(1);
    await visit(page, 'Events');
    await page.getByRole('link', { name: 'Create event' }).click();
    await page.getByLabel('Event name').fill('Drawing the remote');
    await page.getByRole('checkbox', { name: /Allow automatic sound comparisons/ }).check();
    await button(page, 'Create event').click();
    await page.getByRole('link', { name: 'Open event' }).click();
    await page.getByRole('link', { name: 'Find another angle' }).click();
    const mark = page.getByRole('slider', { name: /Marked instant/ });
    await mark.press('Home');
    for (let i = 0; i < 5; i++) await mark.press('PageUp');
    await page.getByRole('checkbox', { name: /Allow a third-party AI service/ }).check();
    await button(page, 'Search this event').click();
    await expect(button(page, 'Check again')).toBeVisible();
    await other.goto(page.url());
    await expect(button(other, 'Check again')).toBeVisible();

    let offers = 0;
    let membership = true;
    await page.route('**/api/events', async (route) => {
      const req = route.request();
      if (req.method() === 'POST' && req.postDataJSON().action === 'offer') {
        offers++;
        if (offers === 1 || offers === 2) {
          await button(other, 'Check again').click();
          await expect(button(other, 'Check again')).toBeVisible();
          if (membership) {
            await other.getByRole('link', { name: 'Invite friends' }).click();
            await button(other, 'Create invitation link').click();
            await expect(other.getByLabel('Invitation link', { exact: true })).toBeVisible();
            await other.getByRole('link', { name: 'Open event' }).click();
          }
        }
      }
      await route.continue();
    });
    await button(page, 'Offer my angle').click();
    await expect(page.getByText(/This event changed/)).toBeVisible();
    expect(offers).toBe(1);
    membership = false;
    await page.reload();
    await button(page, 'Offer my angle').click();
    await expect(page.getByLabel('Start (seconds)')).toBeVisible({ timeout: 12000 });
    expect(offers).toBe(3);
    await expect(button(page, 'Approve and share')).toHaveCount(0);
  } finally {
    await other.close();
    await page.close();
    await service.stop();
  }
});

test('a moment without a partner opens private search at the same instant', async ({page: p}, info) => {
  test.setTimeout(60000);
  const service = await boot();
  try {
    await p.goto(service.origin);
    await p.getByRole('link', { name: 'Create account' }).last().click();
    await signup(p, 'Morgan');
    await button(p, 'Add my videos').click();
    await skipFirstTour(p);
    await p.locator('input[type=file]').setInputFiles('fixtures/cleared/room-01.mp4');
    await button(p, 'Add recording').click();
    const mark = p.getByRole('slider', { name: 'Mark an instant' });
    await expect(mark).toBeVisible({timeout: 20000});
    // A bookmarked partner screen can outlive the connection.
    await p.goto(service.origin + '/app#moment');
    await expect(button(p, 'Search my own library')).toBeVisible();
    await expect(p.getByLabel(/Question for/)).toHaveCount(0);
    await button(p, 'Adjust timing').click();
    await p.getByLabel('Chosen moment (s)').fill('11');
    await snap(p, info, 'private-choice');
    await button(p, 'Search my own library').click();
    await expect(mark).toHaveAttribute('aria-valuetext', '11 s');
    await expect(button(p, 'Turn on private discovery')).toBeVisible();
  } finally {
    await p.close();
    await service.stop();
  }
});

test('welcome tour shows real destinations, closes and replays without changing permissions', async ({ page }, info) => {
  const service = await boot();
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(service.origin + '/signup');
    await signup(page, 'Mira');
    const writes: string[] = [];
    page.on('request', req => {
      if (req.method() !== 'GET') writes.push(new URL(req.url()).pathname);
    });
    const start = button(page, 'Take a tour');
    await button(page, 'Go to dashboard').press('Enter');
    const tour = page.locator('.cs-tour');
    const next = tour.getByRole('button', { name: 'Next', exact: true });
    for (const [index, title] of ['Library', 'Discoveries', 'Wishes', 'Events'].entries()) {
      await expect(tour).toContainText((index + 1) + ' of 4');
      await expect(page.locator('#workspace-navigation .driver-active-element')).toHaveText(title);
      await expect(tour).toBeInViewport({ ratio: 1 });
      if (index === 0) await snap(page, info, 'workspace-tour');
      if (index < 3) await next.click();
    }
    await tour.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(start).toBeFocused();
    await expect(tour).toHaveCount(0);
    if (info.project.use.isMobile) await expect(button(page, 'Menu')).toHaveAttribute('aria-expanded', 'false');
    await start.press('Enter');
    await expect(tour).toContainText('Start in Library');
    await page.keyboard.press('Escape');
    await expect(start).toBeFocused();
    expect(writes).toEqual(['/api/account']);
    await page.reload();
    await expect(start).toBeVisible();
    await expect(tour).toHaveCount(0);
    await page.getByRole('link', { name: 'Add my videos' }).click();
    await expect(page.getByRole('heading', { name: 'Your library' })).toBeVisible();
    await visit(page, 'Home');
    await expect(start).toBeVisible();
    await expect(tour).toHaveCount(0);
  } finally {
    await page.close();
    await service.stop();
  }
});

test('Home distinguishes an unavailable library from first use and keeps search in Discoveries', async ({ page }) => {
  const service = await boot();
  try {
    await page.goto(service.origin + '/signup');
    await signup(page, 'Mira');
    let calls = 0;
    page.on('request', req => { if (req.url().endsWith('/api/recordings')) calls++; });
    await page.route('**/api/recordings', route => route.abort());
    await button(page, 'Go to dashboard').click();
    await skipFirstTour(page);
    await expect(button(page, 'Reload Home')).toBeVisible();
    const add = page.getByRole('link', { name: 'Add my videos' });
    await expect(add).toHaveCount(0);
    await page.unroute('**/api/recordings');
    // An inbox refresh must not clear the failed Home state by refetching recordings before Reload Home.
    await page.waitForResponse(res => res.url().endsWith('/api/inbox') && res.ok());
    await expect(button(page, 'Reload Home')).toBeVisible();
    expect(calls).toBe(1);
    await button(page, 'Reload Home').click();
    await expect(add).toBeVisible();
    await add.click();
    await expect(page.getByRole('heading', { name: 'Your library' })).toBeVisible();
    await visit(page, 'Discoveries');
    await expect(button(page, 'Turn on private discovery')).toBeVisible();
    await expect(add).toHaveCount(0);
    await visit(page, 'Home');
    await expect(add).toBeVisible();
    await expect(button(page, 'Turn on private discovery')).toHaveCount(0);
  } finally {
    await page.close();
    await service.stop();
  }
});

test('a saved personal search explains its own decision and an automatic discovery claims none', async ({ page: p }, info) => {
  test.setTimeout(90000);
  let attempts = 0;
  const service = await boot(undefined, {
    ...testPlanner,
    async relay() {
      if (++attempts === 1) throw Error('Offline for one request');
      return 'whole';
    },
  });
  const add = async (name: string) => {
    await p.locator('input[type=file]').setInputFiles('fixtures/cleared/' + name + '.mp4');
    await button(p, 'Add recording').click();
    await expect(p.getByRole('slider', { name: 'Mark an instant' })).toBeVisible({ timeout: 15000 });
  };
  try {
    await p.goto(service.origin);
    await p.getByRole('link', { name: 'Create account' }).last().click();
    await signup(p, 'Ray');
    await button(p, 'Add my videos').click();
    await skipFirstTour(p);
    await add('room-01');
    await button(p, 'Turn on private discovery').click();
    await expect(button(p, 'Turn on private discovery')).toHaveCount(0);
    const slider = p.getByRole('slider', { name: 'Mark an instant' });
    for (let i = 0; i < 10; i++) await slider.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuetext', '11 s');
    const openSearch = button(p, 'Find another angle');
    const title = p.getByLabel('Name your wish (optional)');
    await expect(title).toBeHidden();
    await openSearch.press('Enter');
    await title.fill('Before the drawing');
    const consent = p.getByRole('checkbox', { name: /Allow a third-party AI service/ });
    await consent.check();
    await consent.press('Escape');
    await expect(openSearch).toBeFocused();
    await expect(title).toBeHidden();
    await openSearch.click();
    await expect(title).toHaveValue('Before the drawing');
    await expect(consent).not.toBeChecked();
    expect(attempts).toBe(0);
    await snap(p, info, 'discovery-search');
    await button(p, 'Adjust timing').click();
    await p.getByRole('spinbutton', { name: 'End (s)' }).fill('10');
    await expect(p.getByText(/Include the marked instant/)).toBeVisible();
    await button(p, 'Auto timing').click();
    await expect(p.getByText(/Include the marked instant/)).toBeHidden();
    await expect(consent).toBeVisible({ timeout: 15000 });
    await expect(button(p, 'Search my library')).toBeDisabled();
    await consent.check();
    await button(p, 'Search my library').click();
    const failure = p.getByText(/search agent is unavailable/i);
    await expect(failure).toBeInViewport({ ratio: 0.99 });
    await expect(button(p, 'Keep looking')).toHaveCount(0);
    await expect(consent).not.toBeChecked();
    await expect(button(p, 'Search my library')).toBeDisabled();
    await expect(p.getByLabel('Name your wish (optional)')).toHaveValue('Before the drawing');
    await consent.check();
    await button(p, 'Search my library').click();
    await button(p, 'Keep looking').click();
    await expect(failure).toHaveCount(0);
    expect(attempts).toBe(2);
    await expect(button(p, 'Cancel wish')).toBeVisible();
    await visit(p, 'Home');
    await expect(p.getByRole('heading', { name: 'Still looking' })).toBeVisible();
    await expect(p.getByRole('link', { name: /Before the drawing/ })).toBeVisible();
    await expect(slider).toHaveCount(0);
    await expect(button(p, 'Search my library')).toHaveCount(0);
    await expect.poll(() => p.locator('#view-home video').evaluateAll(videos =>
      videos.filter(video => (video as HTMLVideoElement).readyState >= 2).length)).toBe(2);
    await snap(p, info, 'waiting-home');
    await visit(p, 'Library');
    await add('seat-01');
    await p.reload();
    await visit(p, 'Wishes');
    const reveal = button(p, 'Show both sides');
    await expect(reveal).toBeVisible({ timeout: 25000 });
    await reveal.click();
    const how = button(p, 'How we found this');
    await how.click();
    const details = p.getByRole('dialog', { name: 'How we found this' });
    await expect(details).toContainText('The agent chose your full selection first.');
    await expect(details).toContainText('Mark at 11 s');
    await snap(p, info, 'saved-plan');
    await p.keyboard.press('Escape');
    await expect(how).toBeFocused();
    await p.keyboard.press('Escape');
    await visit(p, 'Home');
    const pair = p.getByRole('button', { name: /Show both sides/ });
    await expect(pair).toBeVisible({ timeout: 15000 });
    await expect(pair).toContainText('Before the drawing');
    await expect(pair).toContainText('room-01');
    await expect(pair).toContainText('seat-01');
    await expect.poll(() => pair.locator('video').evaluateAll(videos =>
      videos.filter(video => (video as HTMLVideoElement).readyState >= 2).length)).toBe(2);
    await snap(p, info, 'matched-home');
    await pair.press('Enter');
    await expect(how).toBeVisible();
    await how.click();
    await expect(details).toContainText('Mark at 11 s');
    await expect(details).toContainText('The agent chose your full selection first.');
    await p.keyboard.press('Escape');
    await p.keyboard.press('Escape');
    await expect(pair).toBeFocused();
    await p.getByRole('link', { name: 'All wishes' }).click();
    await button(p, 'Remove wish').click();
    await expect(button(p, 'Remove wish')).toHaveCount(0);
    await visit(p, 'Home');
    await expect(p.getByRole('heading', { name: 'Latest discovery' })).toBeVisible({ timeout: 15000 });
    await expect(pair).not.toContainText('Before the drawing');
    await p.getByRole('region', { name: 'Recent recordings' }).getByRole('button', { name: /room-01/ }).click();
    await expect(p.getByRole('heading', { name: 'Discoveries' })).toBeVisible();
    await expect(p.getByLabel('Your recording, room-01')).toBeVisible();
    await expect(slider).toBeVisible();
    await expect(p.getByRole('heading', { name: 'Recent recordings' })).toHaveCount(0);
    await expect(p.getByRole('region', { name: 'Automatic matches' }).locator('video')).toHaveCount(2);
    await expect(title).toBeHidden();
    await expect.poll(() => p.locator('canvas.cs-marker-range').evaluate((el: HTMLCanvasElement) =>
      el.getContext('2d')!.getImageData(el.width - 2, 2, 1, 1).data[3])).toBe(255);
    await snap(p, info, 'discoveries');
    const viewport = p.viewportSize()!;
    await p.setViewportSize(info.project.use.isMobile ? { width: 320, height: 640 } : { width: 1536, height: 730 });
    await button(p, 'seat-01').click();
    await expect(p.getByLabel('Your recording, seat-01')).toBeVisible();
    await expect.poll(() => p.locator('canvas.cs-marker-range').evaluate((el: HTMLCanvasElement) =>
      el.getContext('2d')!.getImageData(el.width - 2, 2, 1, 1).data[3])).toBe(255);
    await snap(p, info, 'discoveries-switched');
    await p.setViewportSize(viewport);
    await p.getByRole('region', { name: 'Automatic matches' }).getByRole('button', { name: /Show both sides/ }).first().click();
    await how.click();
    await expect(details).toContainText('matching sound cues');
    await expect(details).toContainText('We joined sections');
    await expect(details).not.toContainText('The agent');
  } finally {
    await p.close();
    await service.stop();
  }
});

test('existing friends can upgrade a one-way connection without another link', async ({
  page: a,
  browser,
}, info) => {
  const service = await boot();
  const b = await browser.newPage();
  try {
    await a.goto(service.origin + '/signup');
    await signup(a, 'Maya');
    await button(a, 'Invite a partner').click();
    await skipFirstTour(a);
    await button(a, 'Create invite link').click();
    await b.goto(await a.getByLabel('Invitation link').inputValue());
    await signup(b, 'Sam');
    await button(b, 'Review connection').click();
    await expect(b.locator('#view-partner')).toBeVisible();
    await expect(b.locator('.cs-tour')).toHaveCount(0);
    for (const p of [a, b]) {
      // Simulate the legacy client, which only agreed to a single search direction.
      await p.route('**/api/pairs', async (route) => {
        const body = route.request().postDataJSON();
        delete body.twoWay;
        await route.continue({ postData: JSON.stringify(body) });
      });
      await p.getByLabel(/Allow sound pattern/).check();
      await button(p, 'Agree and connect').click();
      await expect(p.locator('.cs-pairing')).toContainText(
        p === a ? 'Waiting for your partner' : 'Connected',
      );
    }
    await expect(button(a, 'Allow requests both ways')).toBeVisible();
    await snap(a, info, 'upgrade');
    await button(a, 'Allow requests both ways').click();
    await expect(a.locator('.cs-pairing')).toContainText('Waiting for Sam');
    await button(b, 'Allow requests both ways').click();
    for (const p of [a, b]) {
      await expect(p.locator('.cs-pairing')).toContainText('You can both request and share clips');
      await expect(p.getByLabel('Active friend')).toHaveCount(0);
    }
  } finally {
    await b.close();
    await a.close();
    await service.stop();
  }
});

test('guest can retry a rejected email, join explicitly and return through a fresh private link', async ({ page, browser }) => {
  test.setTimeout(75000);
  const inbox = await guestInbox();
  const service = await boot(undefined, testPlanner, inbox.mail);
  const email = 'guest@example.test';
  const openLetter = async (p: Page, count: number) => {
    await expect.poll(() => inbox.messages.length).toBe(count);
    const link = inbox.messages.at(-1)!.split(/\s+/).find(word => word.startsWith(service.origin + '/guest#verify='));
    if (!link) throw Error('Missing local mail link');
    await p.goto(link);
    await expect(p.getByRole('heading', { name: 'Confirm your email' })).toBeVisible();
    await expect.poll(() => p.url().includes('verify=')).toBe(false);
    await p.getByLabel('Email address').fill(email);
    await button(p, 'Sign in').click();
  };
  const host = await browser.newPage();
  try {
    await host.goto(service.origin + '/signup');
    await signup(host, 'Olive');
    await button(host, 'Add my videos').click();
    await skipFirstTour(host);
    await visit(host, 'Events');
    await host.getByRole('link', { name: 'Create event', exact: true }).last().click();
    await host.getByLabel('Event name').fill('Sunday walk');
    await host.getByRole('checkbox', { name: /Allow automatic sound comparisons/ }).check();
    await button(host, 'Create event').click();
    await button(host, 'Create invitation link').click();
    await page.goto(await host.getByLabel('Invitation link', { exact: true }).inputValue());
    await page.getByLabel('Your name').fill('Pip');
    await page.getByLabel('Email address').fill(email);
    inbox.refuseNext();
    await button(page, 'Email me a link').click();
    const error = page.getByRole('alert');
    await expect(error).toContainText('couldn’t send');
    await expect(error).toBeFocused();
    await expect(page.getByLabel('Email address')).toHaveValue(email);
    await expect(page.getByLabel('Your name')).toHaveValue('Pip');
    expect(inbox.messages).toHaveLength(0);
    await button(page, 'Email me a link').click();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeFocused();
    await openLetter(page, 1);
    await expect(page.getByText(/Hosted by Olive/)).toBeVisible();
    const nav = page.locator('#workspace-navigation');
    await expect(nav).toContainText('Your videos');
    await expect(nav.locator('.side-group')).toHaveCount(2);
    await expect(nav.locator('a[href="#inbox"], a[href="#partner"]')).toHaveCount(0);
    const consent = page.getByRole('checkbox', { name: /Allow automatic sound comparisons/ });
    await expect(consent).not.toBeChecked();
    await consent.check();
    await button(page, 'Join event').click();
    await page.getByRole('link', { name: 'Add videos' }).click();
    let interrupted = false;
    await page.route('**/api/recordings', async route => {
      const request = route.request();
      if (!interrupted && request.method() === 'POST' && request.headers()['x-perspective-label'] === 'seat-02') {
        interrupted = true;
        return route.abort('failed');
      }
      return route.continue();
    });
    await page.locator('input[type=file]').setInputFiles(['fixtures/cleared/seat-01.mp4', 'fixtures/cleared/seat-02.mp4']);
    await button(page, 'Add 2 recordings').click();
    await expect(page.getByText('1 of 2 added')).toBeVisible({ timeout: 15000 });
    await button(page, 'Retry').click();
    await expect(page.getByText('2 of 2 added')).toBeVisible({ timeout: 15000 });
    expect(interrupted).toBe(true);
    await page.close();
    await service.restart();
    const returning = await browser.newPage();
    try {
      await returning.goto(service.origin + '/guest');
      await returning.getByLabel('Email address').fill(email);
      await button(returning, 'Email me a link').click();
      await expect(returning.getByRole('heading', { name: 'Check your email' })).toBeVisible();
      await openLetter(returning, 2);
      await expect(returning.getByText('Sunday walk', { exact: true }).first()).toBeVisible();
      await visit(returning, 'Library');
      await expect(returning.locator('.cs-recording-item')).toHaveCount(2);
    } finally {
      await returning.close();
    }
  } finally {
    await host.close();
    await service.stop();
    await inbox.stop();
  }
});

test('library search, private media isolation, delete confirmation, tab sign-out and responsive layout', async ({
  page: p,
  browser,
}, info) => {
  test.setTimeout(90000);
  const service = await boot();
  const visitor = await browser.newPage();
  try {
    await p.setViewportSize(
      info.project.use.isMobile ? { width: 320, height: 720 } : { width: 768, height: 1024 },
    );
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.goto(service.origin);
    await expect(p.getByRole('heading', { name: /See what/ })).toBeVisible();
    await checkStepNumbers(p);
    await snap(p, info, 'narrow');
    await p.goto(service.origin + '/signup');
    await signup(p, 'Fran');
    await button(p, 'Go to dashboard').click();
    await skipFirstTour(p);
    await expect(p.getByRole('heading', { name: 'Hello, Fran' })).toBeVisible();
    await expect(p.getByRole('link', { name: 'Add my videos' })).toBeVisible();
    await snap(p, info, 'narrow-home');
    await visit(p, 'Partner');
    await button(p, 'Create invite link').click();
    const first = await p.getByLabel('Invitation link').inputValue();
    await button(p, 'Replace link').click();
    await expect(p.getByLabel('Invitation link')).not.toHaveValue(first);
    await visitor.goto(first);
    await visitor.getByLabel('Your name').fill('Leo');
    await visitor.getByLabel('Username').fill('leotest');
    await visitor.getByLabel('Password', { exact: true }).fill(password);
    await button(visitor, 'Create account').click();
    await expect(visitor.getByRole('alert')).toContainText('expired');
    await visitor.goto(service.origin + '/signup');
    await signup(visitor, 'Leo');
    for (const alias of ['room-01', 'room-02']) {
      await visit(p, 'Library');
      await p.locator('input[type=file]').setInputFiles('fixtures/cleared/' + alias + '.mp4');
      await button(p, 'Add recording').click();
      await expect(p.getByRole('heading', { name: alias })).toBeVisible({ timeout: 15000 });
    }
    await visit(p, 'Library');
    const search = p.getByLabel('Search recordings');
    await search.fill('room-01');
    await expect(p.locator('.cs-recording-item')).toHaveCount(1);
    await snap(p, info, 'library');
    const media = await p.locator('.cs-recording-item video').getAttribute('src');
    expect((await visitor.request.get(service.origin + media)).status()).toBe(404);
    await button(p, 'Delete video').click();
    await expect(button(p, 'Keep video')).toBeFocused();
    await p.keyboard.press('Escape');
    await expect(button(p, 'Delete video')).toBeFocused();
    await button(p, 'Delete video').click();
    await button(p, 'Delete permanently').click();
    await expect(p.getByRole('dialog')).toHaveCount(0);
    await p.reload();
    await expect(p.locator('.cs-recording-list')).toContainText('room-02');
    await expect(p.locator('.cs-recording-list')).not.toContainText('room-01');
    expect((await p.request.get(service.origin + media)).status()).toBe(404);
    const other = await p.context().newPage();
    await other.goto(service.origin + '/app');
    await expect(other.getByRole('heading', { name: 'Hello, Fran' })).toBeVisible();
    await button(p, 'Sign out').click();
    await expect(other.getByLabel('Username')).toBeVisible();
    await other.close();
  } finally {
    await visitor.close();
    await p.close();
    await service.stop();
  }
});

test('workspace groups fit a short laptop and stay keyboard accessible on phones', async ({ page, isMobile }, info) => {
  const service = await boot();
  try {
    await page.goto(service.origin + '/signup');
    await signup(page, 'Morgan Williams', password, 'morganwilliams');
    await button(page, 'Add my videos').click();
    await skipFirstTour(page);
    await page.locator('input[type=file]').setInputFiles('fixtures/cleared/room-01.mp4');
    await button(page, 'Add recording').click();
    await expect(page.getByRole('slider', { name: 'Mark an instant' })).toBeVisible({ timeout: 20000 });
    // Opening a saved moment exposes the full set of destinations.
    await page.goto(service.origin + '/app#moment');
    const menu = button(page, 'Menu');
    const nav = page.getByRole('navigation', { name: 'Workspace' });
    const aside = page.locator('.desk aside');
    if (isMobile) await menu.press('Enter');
    await expect(nav.getByRole('group', { name: 'Explore' })).toBeVisible();
    await expect(nav.getByRole('group', { name: 'Your videos' }).getByRole('link', { name: 'Moment' }))
      .toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('group', { name: 'Sharing' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const sizes = isMobile ? [[768, 1024], [390, 844], [320, 640]] : [[1440, 900], [1280, 720], [1024, 640]];
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await expect(aside).toBeInViewport({ ratio: 1 });
      expect(await aside.evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
      await expect(button(page, 'Sign out')).toBeInViewport({ ratio: 1 });
      await aside.screenshot({ path: info.outputPath('navigation-' + width + '.png'), scale: 'css' });
    }
    const guide = button(page, 'How it works');
    const guideLines = () => guide.evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el.firstChild!);
      return range.getClientRects().length;
    });
    expect(await guideLines()).toBe(1);
    await guide.press('Enter');
    await expect(page.getByRole('dialog', { name: 'How it works' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(guide).toBeFocused();
    if (isMobile) {
      const enlarged = await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
      expect(await aside.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await guideLines()).toBe(1);
      await aside.screenshot({ path: info.outputPath('large-text.png'), scale: 'css' });
      await enlarged.evaluate(el => el.remove());
      await page.keyboard.press('Escape');
      await expect(menu).toBeFocused();
    } else {
      await page.setViewportSize({ width: 1024, height: 480 });
      await button(page, 'Sign out').scrollIntoViewIfNeeded();
      await expect(button(page, 'Sign out')).toBeInViewport({ ratio: 1 });
      expect(await aside.evaluate(el => window.scrollY > 0 && el.scrollTop === 0)).toBe(true);
      await page.setViewportSize({ width: 1440, height: 730 });
    }
    await visit(page, 'Home');
    if (isMobile) await menu.click();
    await aside.screenshot({ path: info.outputPath('home.png'), scale: 'css' });
    await nav.getByRole('link', { name: 'Account' }).press('Enter');
    await expect(page.locator('#view-account')).toBeVisible();
    if (isMobile) await expect(menu).toHaveAttribute('aria-expanded', 'false');
  } finally {
    await service.stop();
  }
});

test('account settings, recovery, session invalidation and restart', async ({ page: p }, info) => {
  test.setTimeout(65000);
  const service = await boot();
  try {
    await p.goto(service.origin + '/signup');
    await signup(p, 'Robin');
    await button(p, 'Go to dashboard').click();
    await skipFirstTour(p);
    await visit(p, 'Account');
    await p.getByLabel('Your name').fill('Raine');
    await button(p, 'Save name').click();
    await expect(p.getByText('Name saved.')).toBeVisible();
    await snap(p, info, 'account');
    await p.locator('#recovery').getByLabel('Current password').fill(password);
    await button(p, 'Generate recovery code').click();
    const key = await p.getByLabel('New recovery code').inputValue();
    await button(p, 'Sign out').click();
    await expect(p.getByLabel('Username')).toBeFocused();
    await service.restart();
    await p.getByRole('link', { name: 'Forgot password?' }).click();
    await p.getByLabel('Username').fill('Robin');
    await p.getByLabel('Recovery code').fill(key);
    await p.getByLabel('New password').fill(password + ' updated');
    await button(p, 'Reset and sign in').click();
    await expect(p.getByRole('heading', { name: 'Hello, Raine' })).toBeVisible();
    await visit(p, 'Account');
    await p
      .locator('#password')
      .getByLabel('Current password')
      .fill(password + ' updated');
    await p.getByLabel('New password').fill(password + ' again');
    await button(p, 'Update and sign out').click();
    await expect(p.getByLabel('Username')).toBeVisible();
    await snap(p, info, 'login');
    await p.getByRole('link', { name: 'Forgot password?' }).click();
    await p.getByLabel('Username').fill('Robin');
    await p.getByLabel('Recovery code').fill(key);
    await p.getByLabel('New password').fill(password + ' retry');
    await button(p, 'Reset and sign in').click();
    await expect(p.getByRole('alert')).toContainText('Each code works once');
    await p.getByRole('link', { name: 'Sign in' }).click();
    await p.getByLabel('Username').fill('robin');
    await p.getByLabel('Password', { exact: true }).fill(password);
    await button(p, 'Sign in').click();
    await expect(p.getByRole('alert')).toContainText('Invalid username or password');
    await p.getByLabel('Password', { exact: true }).fill(password + ' again');
    await button(p, 'Sign in').click();
    await expect(p.getByRole('heading', { name: 'Hello, Raine' })).toBeVisible();
  } finally {
    await p.close();
    await service.stop();
  }
});

test('silent video survives reload with private playback and no sharing or sound search', async ({ page: p }, info) => {
  const service = await boot();
  try {
    const file = info.outputPath('Quiet.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-i', 'fixtures/cleared/seat-01.mp4', '-map', '0:v:0', '-c:v', 'copy', '-an', file]);
    await p.goto(service.origin);
    await p.getByRole('link', { name: 'Create account' }).last().click();
    await signup(p, 'May');
    await button(p, 'Add my videos').click();
    await skipFirstTour(p);
    await p.locator('input[type=file]').setInputFiles([file, 'fixtures/cleared/room-01.mp4']);
    await button(p, 'Add 2 recordings').click();
    await expect(p.getByText('2 of 2 added')).toBeVisible({ timeout: 15000 });
    await expect(p.getByText('Added privately without audio')).toBeVisible();
    await p.reload();
    const quiet = p.getByRole('button', { name: /Quiet.*Watch video/ });
    await expect(quiet).toBeVisible();
    const access = p.getByRole('button', { name: /Manage access/ });
    await expect(access).toHaveCount(1);
    await expect(p.getByRole('listitem').filter({ has: quiet }).getByRole('button', { name: /Manage access/ })).toHaveCount(0);
    await quiet.click();
    await expect(p.getByText('Watch without sound')).toBeVisible();
    await expect(button(p, 'Search my library')).toHaveCount(0);
    await expect(button(p, 'Turn on private discovery')).toHaveCount(0);
    const mark = p.getByRole('slider', { name: 'Mark an instant' });
    const player = p.locator('video[aria-label^="Your recording"]');
    const current = () => player.evaluate((v: HTMLVideoElement) => v.currentTime);
    await expect.poll(current).toBe(10);
    await mark.press('ArrowRight');
    await expect.poll(current).toBe(10.1);
    await p.reload();
    await expect(p.getByText('Watch without sound')).toBeVisible();
    await expect.poll(current).toBe(10.1);
    await expect(mark).toHaveAttribute('aria-valuetext', '10.1 s');
    await snap(p, info, 'private-silent');
    await button(p, 'room-01').click();
    await expect(player).toHaveAttribute('aria-label', 'Your recording, room-01');
    await expect.poll(current).toBe(10);
    await expect(mark).toHaveAttribute('aria-valuetext', '10 s');
  } finally {
    await p.context().close();
    await service.stop();
  }
});

test('skipping the library tour respects a new focus target before the next frame', async ({ page }) => {
  const service = await boot();
  try {
    await page.goto(service.origin + '/signup');
    await signup(page, 'Reese');
    await button(page, 'Add my videos').click();
    const skip = button(page, 'Skip tour');
    await expect(skip).toBeVisible();
    const menu = page.locator('button[aria-controls="workspace-navigation"]');
    const next = await menu.isVisible() ? menu
      : page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Home' });
    await expect(next).toBeVisible();
    // Close and focus in the same task to exercise the race even on fast displays.
    await skip.evaluate(async (button, control) => {
      if (!(button instanceof HTMLButtonElement)) throw Error('Missing skip button');
      button.click();
      control.focus();
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }, await next.elementHandle());
    await expect(next).toBeFocused();
  } finally {
    await service.stop();
  }
});

test('owner batch recovers a lost receipt and keeps three distinct private videos', async ({ page: p }, info) => {
  const service = await boot();
  const sent: string[] = [];
  try {
    await p.goto(service.origin);
    await p.getByRole('link', { name: 'Create account' }).last().click();
    await signup(p, 'Reese');
    await button(p, 'Add my videos').click();
    await skipFirstTour(p);
    await expect(p.getByRole('heading', { name: 'Your library' })).toBeVisible();
    if (await button(p, 'Menu').isVisible()) {
      // The tour returns focus to the view before the first keyboard action.
      await expect(p.locator('#view-recordings')).toBeFocused();
      await button(p, 'Menu').press('Enter');
      await button(p, 'Close').press('Escape');
      await expect(button(p, 'Menu')).toBeFocused();
    }
    await p.route('**/api/recordings', async route => {
      const req = route.request();
      if (req.method() !== 'POST') return route.continue();
      sent.push(req.headers()['idempotency-key']!);
      if (sent.length !== 2) return route.continue();
      // Chromium omits a file-backed XHR body from the intercepted request.
      // Deliver these same selected bytes, then drop the server's response.
      expect(req.headers()['x-perspective-label']).toBe('seat-01');
      const receipt = await route.fetch({postData: fs.readFileSync('fixtures/cleared/seat-01.mp4')});
      expect(receipt.status()).toBe(201);
      await route.abort('failed');
    });
    const files = ['room-01','seat-01','seat-02'].map(name=>'fixtures/cleared/'+name+'.mp4');
    const picker = p.locator('input[type=file]');
    await picker.setInputFiles(files);
    await p.getByLabel('Video title 1').fill('The drawing');
    await button(p,'Add 3 recordings').click();
    await expect(p.getByText('2 of 3 added')).toBeVisible();
    await snap(p, info, 'batch-lost-receipt');
    await button(p,'Retry').click();
    await expect(p.getByText('3 of 3 added')).toBeVisible();
    expect(sent).toHaveLength(4);
    expect(new Set(sent).size).toBe(3);
    expect(sent[3]).toEqual(sent[1]);
    await p.reload();
    const items = p.locator('.cs-recording-item');
    await expect(items).toHaveCount(3);
    await expect(items.filter({hasText:'Only you'})).toHaveCount(3);
    await expect(p.locator('.cs-recording-list')).toContainText('The drawing');
    await picker.setInputFiles(files[0]!);
    await button(p,'Add recording').click();
    await expect(p.getByText(/already in your library/)).toBeVisible();
    await expect(items).toHaveCount(3);
  } finally {
    await service.stop();
  }
});

test('opening prints appear before session lookup and release the page when ready', async ({
  page,
}, info) => {
  const service = await boot();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    if (info.project.use.isMobile) await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/health', async (route) => {
      await pending;
      await route.continue();
    });
    await page.goto(service.origin, { waitUntil: 'domcontentloaded' });
    const opening = page.getByRole('status', { name: 'Opening Countershot' });
    await expect(opening).toBeVisible();
    await opening
      .locator('img')
      .evaluateAll((images) => Promise.all(images.map((img) => (img as HTMLImageElement).decode())));
    if (info.project.use.isMobile)
      expect(await opening.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
    await snap(page, info, 'opening');
    release();
    await expect(page.locator('#opening')).toBeHidden();
    await page.getByRole('link', { name: 'Create account' }).last().click();
    await expect(page.getByLabel('Your name')).toBeVisible();
  } finally {
    release();
    await page.close();
    await service.stop();
  }
});
