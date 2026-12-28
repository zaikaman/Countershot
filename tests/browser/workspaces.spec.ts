import { test, expect, chromium, type Page, type TestInfo } from '@playwright/test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createWorkspaces } from '../../server/workspaces.js';

async function boot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-accounts-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error('No address');
  const origin = 'http://127.0.0.1:' + addr.port;
  let service = createWorkspaces(root, origin);
  server.on('request', service.app);
  return {
    origin,
    async restart() {
      server.off('request', service.app);
      await service.stop();
      service = createWorkspaces(root, origin);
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
  await page.evaluate(() => document.fonts.ready);
  const lineCounts = await page.locator('#how li > span').evaluateAll((numbers) =>
    numbers.map((number) => {
      const range = document.createRange();
      range.selectNodeContents(number);
      return new Set(Array.from(range.getClientRects(), (rect) => rect.top)).size;
    }),
  );
  expect(lineCounts).toEqual([1, 1, 1]);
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
  const link = p
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('link', { name: new RegExp('^' + name) });
  await link.click();
  await expect(link).toHaveAttribute('aria-current', 'page');
}

test('signup, private invite, independent consent, uploads, decision and synchronized playback', async ({
  page: a,
  browser,
}, info) => {
  const target = process.env.COUNTERSHOT_VERIFY_ORIGIN;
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
    await expect(a.getByRole('heading', { name: 'What videos work?' })).toBeVisible();
    await expect(a.locator('#questions').getByText(/AAC/)).toBeVisible();
    await a.getByRole('link', { name: 'Create account' }).last().click();
    await expect(a.getByLabel('Your name')).toBeVisible();
    await snap(a, info, 'signup');
    await signup(a, 'Maya', pass(), 'maya' + suffix);
    await snap(a, info, 'welcome');
    await a.reload();
    await button(a, 'Go to dashboard').click();
    await expect(a.getByRole('heading', { name: 'Hello, Maya' })).toBeVisible();
    await snap(a, info, 'dashboard');
    await visit(a, 'Partner');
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
    await button(a, 'Find another view').click();
    await expect(a.locator('#view-inbox .cs-wish-list')).toContainText('Waiting for a reply', {
      timeout: target ? 60000 : 15000,
    });
    await snap(a, info, 'sent');
    await visit(b, 'Inbox');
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
    await expect(a.locator('.featured-video span')).toHaveText('room-01');
    await expect
      .poll(() => a.locator('.featured-video video').evaluate((v: HTMLVideoElement) => v.readyState))
      .toBeGreaterThan(1);
    await snap(a, info, 'library-home');
    await visit(a, 'Inbox');
    await expect(button(a, 'Show both sides')).toBeVisible();
    // The same invite and recordings work in reverse while the first clip is still shared.
    await visit(b, 'Library');
    await b.getByRole('button', { name: /Find a moment/ }).click();
    await expect(b.getByLabel('Question for Maya (optional)')).toBeVisible();
    await button(b, 'Adjust timing').click();
    await b.getByLabel('Chosen moment (s)').fill('12');
    await button(b, 'Use automatic timing').click();
    await b.getByLabel('Question for Maya (optional)').fill('What was on the screen?');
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

test('account settings, recovery, session invalidation and restart', async ({ page: p }, info) => {
  test.setTimeout(65000);
  const service = await boot();
  try {
    await p.goto(service.origin + '/signup');
    await signup(p, 'Robin');
    await button(p, 'Go to dashboard').click();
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
    await expect(p.getByRole('heading', { name: 'Hello, Fran' })).toBeVisible();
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
      await button(p, 'Invite a partner').click();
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
    await button(a, 'Ask 2 friends').click();
    if (retry) {
      await expect(a.getByText(/Only those friends are selected for retry/)).toBeVisible();
      await expect(a.locator('.ask-options input:checked')).toHaveCount(1);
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
    await button(a, 'Create invite link').click();
    await b.goto(await a.getByLabel('Invitation link').inputValue());
    await signup(b, 'Sam');
    await button(b, 'Review connection').click();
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
