import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWorkspaces } from '../../server/workspaces.js';
import type { GuestMailer } from '../../server/guest-access.js';
import { testPlanner } from '../support/workspace-planner.js';
import type { SoloResult, SoloState } from '../../shared/solo.js';
import { skipFirstTour, clearedUpload, type ClearedAlias } from '../support/discovery.js';

const button = (p: Page, name: string | RegExp) =>
  p.getByRole('button', { name, exact: typeof name === 'string' });
const password = 'event discovery test passphrase';

async function snap(p: Page, info: TestInfo, name: string) {
  await p.evaluate(() => document.fonts.ready);
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await p.screenshot({
    path: info.outputPath(name + '.jpg'),
    scale: 'css',
    fullPage: !(await p.getByRole('dialog').first().isVisible()),
    animations: 'disabled',
  });
}

async function expectRecordingFrames(page: Page) {
  const frames = page.getByRole('radiogroup', { name: 'Recording' }).locator('video');
  await expect(frames).toHaveCount(2);
  await expect.poll(() => frames.evaluateAll(videos => videos.filter(v => {
    const frame = v as HTMLVideoElement;
    return frame.readyState >= 2 && frame.currentTime > 0 && !frame.seeking;
  }).length)).toBe(2);
}

async function visit(p: Page, name: string) {
  await expect(p.locator('#workspace-navigation')).toBeAttached();
  if (await button(p, 'Menu').isVisible()) await button(p, 'Menu').click();
  await p
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('link', { name: new RegExp('^' + name) })
    .click();
  await expect(p.locator('nav[aria-label="Workspace"] a[aria-current="page"]')).toHaveText(
    new RegExp('^' + name),
  );
}

async function signup(p: Page, origin: string, name: string, username: string) {
  await p.goto(origin);
  await p.getByRole('link', { name: 'Create account', exact: true }).first().click();
  await p.getByLabel('Your name').fill(name);
  await p.getByLabel('Username').fill(username);
  await p.getByLabel('Password', { exact: true }).fill(password);
  await button(p, 'Create account').click();
  await expect(p.getByRole('heading', { name: 'Welcome, ' + name + '.' })).toBeVisible();
  await button(p, 'Go to dashboard').click();
  await skipFirstTour(p);
}

async function uploadClip(p: Page, alias: ClearedAlias) {
  await visit(p, 'Library');
  const file = await clearedUpload(alias);
  await p.locator('input[type=file]').setInputFiles(file);
  await button(p, 'Add recording').click();
  await expect(p.getByRole('heading', { name: alias })).toBeVisible({ timeout: 20000 });
}

async function boot(enabled = true, mail?: GuestMailer, repeated = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-partners-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error('missing address');
  const origin = 'http://127.0.0.1:' + addr.port;
  const calls = { auth: 0, speech: 0, audit: [] as string[] };
  const auditOutage = Promise.withResolvers<void>();
  const plans: string[] = [];
  const service = createWorkspaces(
    root,
    origin,
    undefined,
    mail,
    undefined,
    {
      ...testPlanner,
      async relay(signals, signal) {
        plans.push(JSON.stringify(signals));
        return testPlanner.relay!(signals, signal);
      },
    },
    undefined,
    undefined,
    undefined,
    enabled
      ? {
          auth: {
            key: 'unit',
            client: 'client_test',
            callback: origin + '/auth/workos/callback',
            send: async () => {
              calls.auth++;
              return Response.json({
                authentication_method: 'MagicAuth',
                access_token: 'test',
                user: { id: 'user_jo', email: 'jo@example.test', email_verified: true },
              });
            },
          },
          speech: {
            key: 'unit',
            seconds: 90,
            send: async (url) => {
              expect(new URL(String(url)).searchParams.get('language')).toBe('es');
              if (++calls.speech === 1 && !repeated) return new Response(null, { status: 429 });
              const words = repeated ? [
                { word: 'Eco', start: 0, end: 0.4 },
                { word: 'Eco', start: 10.9, end: 11.2 },
                { word: 'extraordinariamente'.repeat(3), start: 11.2, end: 11.8 },
              ] : [
                { word: 'Hola', start: 1, end: 1.32 },
                { word: 'mundo', start: 1.32, end: 1.95 },
              ];
              return Response.json({
                results: {
                  channels: [
                    {
                      alternatives: [
                        {
                          transcript: words.map(w => w.word).join(' '),
                          words,
                        },
                      ],
                    },
                  ],
                },
              });
            },
          },
          audit: {
            key: 'unit',
            organization: 'org_test',
            send: async (_, init) => {
              calls.audit.push(new Headers(init?.headers).get('idempotency-key')!);
              if (calls.audit.length === 1) await auditOutage.promise;
              return new Response(null, { status: calls.audit.length === 1 ? 503 : 204 });
            },
          },
        }
      : {},
  );
  server.on('request', service.app);
  return {
    origin,
    calls,
    plans,
    root,
    recoverAudit: auditOutage.resolve,
    async stop() {
      auditOutage.resolve();
      server.closeAllConnections();
      server.close();
      await service.stop();
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}

test('signup fits short screens and keeps the draft after a rejected password', async ({ page }, info) => {
  const service = await boot();
  try {
    await page.goto(service.origin + '/signup');
    const name = page.getByLabel('Your name');
    const username = page.getByLabel('Username');
    const secret = page.getByLabel('Password', { exact: true });
    const create = button(page, 'Create account');
    await expect(name).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const sizes: [number, number][] = info.project.use.isMobile
      ? [[390, 844], [320, 640]]
      : [[1536, 730], [1366, 640]];
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await expect(page.getByText(/Virginia server.*operator/)).toBeInViewport({ ratio: 1 });
      await expect(create).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('link', { name: 'Sign in' })).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
      await snap(page, info, 'signup-' + width);
    }
    await name.fill('Maya');
    await username.fill('maya.river');
    await secret.fill('short');
    await expect(username).toHaveAccessibleDescription('3–32 characters');
    await expect(secret).toHaveAccessibleDescription('At least 15 characters');
    await create.click();
    await expect(page.getByRole('alert')).toContainText('15 to 256 characters');
    await expect(name).toHaveValue('Maya');
    await expect(username).toHaveValue('maya.river');
    await secret.fill(password);
    await secret.press('Enter');
    await expect(page.getByRole('heading', { name: 'Welcome, Maya.' })).toBeVisible();
    expect(service.calls.auth).toBe(0);
  } finally {
    await service.stop();
  }
});

test('WorkOS, guest email and password entry preserve the event invitation', async ({ page }, info) => {
  const service = await boot(true, async () => { throw Error('Unexpected email'); });
  try {
    const suffix = '#event=' + 'a'.repeat(32);
    await page.goto(service.origin + '/login' + suffix);
    const username = page.getByLabel('Username');
    const secret = page.getByLabel('Password', { exact: true });
    const signIn = button(page, 'Sign in');
    const workos = button(page, 'Sign in with WorkOS');
    const guest = page.getByRole('link', { name: 'Guest email' });
    await expect(signIn).toBeInViewport();
    await expect(workos).toBeInViewport();
    await expect(guest).toBeInViewport();
    await snap(page, info, 'sign-in');
    await username.fill('unregistered');
    await username.press('Tab');
    await expect(secret).toBeFocused();
    await secret.fill('invalid test password');
    await button(page, 'Show password').click();
    await expect(secret).toHaveAttribute('type', 'text');
    await button(page, 'Hide password').press('Enter');
    await expect(secret).toHaveAttribute('type', 'password');
    await signIn.click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(username).toHaveValue('unregistered');
    await expect(workos).toBeEnabled();
    await expect(page.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', '/recover' + suffix);
    await guest.click();
    await expect(page).toHaveURL(service.origin + '/guest' + suffix);
    await expect(page.getByLabel('Email address')).toBeVisible();
    await page.getByRole('link', { name: 'Use a password' }).click();
    await expect(page).toHaveURL(service.origin + '/login' + suffix);
    expect(service.calls.auth).toBe(0);
  } finally {
    await service.stop();
  }
});

async function mockWorkOS(page: Page, origin: string) {
  await page.route('https://api.workos.com/**', async (route) => {
    const url = new URL(route.request().url());
    expect(url.pathname).toBe('/user_management/authorize');
    expect(url.href).not.toContain('event=');
    const href = origin + '/auth/workos/callback?code=test&state=' + url.searchParams.get('state');
    await route.fulfill({
      contentType: 'text/html',
      body: '<a href="' + href + '">Confirm test email code</a>',
    });
  });
}

test('WorkOS opens after idle expiry and returns to the linked library in the same browser', async ({ page }, info) => {
  const service = await boot();
  try {
    await mockWorkOS(page, service.origin);
    await signup(page, service.origin, 'Jo', 'idle-jo');
    await visit(page, 'Account');
    await button(page, 'Connect WorkOS').click();
    const confirm = page.getByRole('link', { name: 'Confirm test email code' });
    await confirm.click();
    await expect(page.getByText(/WorkOS connected/)).toBeVisible();
    const directory = new DatabaseSync(path.join(service.root, 'accounts.sqlite'), { readOnly: true });
    const workspace = directory.prepare("SELECT workspace FROM accounts WHERE username='idle-jo'").get()!.workspace;
    directory.close();
    const home = new DatabaseSync(path.join(service.root, String(workspace), 'a', 'store.sqlite'));
    try {
      home.prepare('UPDATE sessions SET idle_expires_at=?').run(new Date(Date.now() - 1000).toISOString());
    } finally {
      home.close();
    }
    await page.goto(service.origin + '/login');
    const workos = button(page, 'Continue with WorkOS');
    await expect(workos).toBeInViewport();
    await snap(page, info, 'idle-login');
    await workos.click();
    await confirm.click();
    await visit(page, 'Account');
    await expect(page.getByText('Signed in as @idle-jo')).toBeVisible();
    expect(service.calls.auth).toBe(2);
  } finally {
    await service.stop();
  }
});

test('first WorkOS sign-in links an existing owner inline and preserves password access', async ({ page }, info) => {
  const service = await boot(true, async () => { throw Error('Unexpected guest mail'); });
  try {
    await mockWorkOS(page, service.origin);
    await signup(page, service.origin, 'Jo', 'first-jo');
    const signOut = button(page, 'Sign out').first();
    await signOut.click();
    await expect(button(page, 'Sign in')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Guest email' })).toBeVisible();
    await snap(page, info, 'workos-login');
    const workos = button(page, 'Continue with WorkOS');
    await expect(workos).toBeInViewport();
    await expect(page.getByText('Choose “Email sign-in code” in WorkOS.')).toBeVisible();
    const confirm = page.getByRole('link', { name: 'Confirm test email code' });
    await workos.press('Enter');
    await confirm.click();
    await page.getByRole('link', { name: 'Link existing account' }).click();
    await expect(page.getByText(/WorkOS verified/)).toContainText('jo@example.test');
    await snap(page, info, 'workos-link');
    await page.getByLabel('Username').fill('first-jo');
    await page.getByLabel('Password', { exact: true }).fill('wrong');
    await button(page, 'Link and sign in').click();
    await expect(page.getByRole('alert')).toContainText('Invalid username or password');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await button(page, 'Link and sign in').press('Enter');
    await visit(page, 'Account');
    await expect(page.getByText('Signed in as @first-jo')).toBeVisible();
    expect(service.calls.auth).toBe(1);
    await expect(page.getByText(/WorkOS connected/)).toBeVisible();
    await expect(button(page, 'Generate recovery code')).toBeVisible();
    await signOut.click();
    await page.getByLabel('Username').fill('first-jo');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await button(page, 'Sign in').click();
    await visit(page, 'Account');
    await expect(page.getByText('Signed in as @first-jo')).toBeVisible();
    await signOut.click();
    await workos.click();
    await confirm.click();
    await expect(page).toHaveURL(service.origin + '/app');
    await visit(page, 'Account');
    await expect(page.getByText('Signed in as @first-jo')).toBeVisible();
    expect(service.calls.auth).toBe(2);
  } finally {
    await service.stop();
  }
});

test('unlinked guest stays on guest sign-in without creating an owner', async ({ page }) => {
  const service = await boot(true, async () => { throw Error('Unexpected guest mail'); });
  try {
    await mockWorkOS(page, service.origin);
    await page.goto(service.origin + '/guest');
    await button(page, 'Sign in with WorkOS').click();
    await page.getByRole('link', { name: 'Confirm test email code' }).click();
    await expect(page.getByRole('alert')).toContainText('Request a guest link');
    await expect(button(page, 'Email me a link')).toBeVisible();
    await expect(button(page, 'Create account')).toHaveCount(0);
  } finally {
    await service.stop();
  }
});

test('WorkOS signup creates a passwordless library and returns to it', async ({ page }, info) => {
  const service = await boot();
  try {
    await mockWorkOS(page, service.origin);
    await page.goto(service.origin + '/signup');
    const workos = button(page, 'Continue with WorkOS');
    await expect(workos).toBeInViewport();
    await expect(page.getByText('Choose “Continue with email code”.')).toBeVisible();
    await snap(page, info, 'workos-signup');
    await workos.click();
    await expect(page).toHaveURL(/screen_hint=sign-up/);
    const confirm = page.getByRole('link', { name: 'Confirm test email code' });
    await confirm.click();
    await expect(page.getByText(/WorkOS verified/)).toContainText('jo@example.test');
    await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0);
    await snap(page, info, 'workos-create');
    await page.getByLabel('Your name').fill('Jo');
    await page.getByLabel('Username').fill('new-jo');
    await button(page, 'Create account').click();
    await button(page, 'Go to dashboard').click();
    await skipFirstTour(page);
    await visit(page, 'Account');
    await expect(page.getByText('Signed in as @new-jo')).toBeVisible();
    await expect(button(page, 'Generate recovery code')).toHaveCount(0);
    await expect(page.getByText(/uses WorkOS only/)).toBeVisible();
    await snap(page, info, 'workos-account');
    await button(page, 'Sign out').first().click();
    await workos.click();
    await confirm.click();
    await visit(page, 'Account');
    await expect(page.getByText('Signed in as @new-jo')).toBeVisible();
    expect(service.calls.auth).toBe(2);
  } finally {
    await service.stop();
  }
});

test('V8 account without providers keeps password entry and manual search', async ({ page }, info) => {
  const service = await boot(false);
  try {
    await signup(page, service.origin, 'Jo', 'basic-jo');
    await uploadClip(page, 'seat-01');
    await uploadClip(page, 'room-01');
    await visit(page, 'Discoveries');
    const speech = button(page, 'Search spoken words by language');
    await speech.press('Enter');
    const recording = page.getByRole('radiogroup', { name: 'Recording' });
    const cameras = recording.getByRole('radio');
    await expect(cameras).toHaveCount(2);
    await expect(cameras.first()).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(cameras.first()).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(cameras.last()).toBeChecked();
    await expect(cameras.last()).toBeFocused();
    await expectRecordingFrames(page);
    await snap(page, info, 'recordings');
    await expect(page.getByText(/Deepgram is unavailable/)).toBeVisible();
    await expect(page.locator('.solo-edit')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(speech).toBeFocused();
    await expect(page.locator('.speech-tools .cs-choice-frame video')).toHaveCount(0);
    await expect(page.locator('.solo-edit')).toBeVisible();
    await speech.click();
    await expect(cameras.last()).toBeChecked();
    await button(page, 'Back to camera matching').click();
    await visit(page, 'Events');
    await page.getByRole('link', { name: 'Create event' }).last().click();
    await page.getByLabel('Event name').fill('Two cameras');
    await page.getByLabel(/Allow automatic sound comparisons/).check();
    await button(page, 'Create event').click();
    await page.getByRole('link', { name: 'Open event' }).click();
    await page.getByRole('link', { name: 'Find another angle' }).click();
    const mark = page.getByRole('slider', { name: /Marked instant/ });
    await mark.press('PageUp');
    await expect(mark).not.toHaveValue('0');
    const player = page.getByLabel('Your event recording');
    const original = await player.getAttribute('src');
    await cameras.last().check();
    await expect(mark).toHaveValue('0');
    await expect(player).not.toHaveAttribute('src', original!);
    await snap(page, info, 'event-picker');
    await button(page, 'Sign out').first().click();
    await expect(button(page, 'Sign in')).toBeVisible();
    await expect(button(page, /WorkOS/)).toHaveCount(0);
    await page.getByLabel('Username').fill('basic-jo');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await button(page, 'Sign in').click();
    await visit(page, 'Library');
    await expect(page.locator('main')).toContainText('seat-01');
    expect(service.calls).toEqual({ auth: 0, speech: 0, audit: [] });
  } finally {
    await service.stop();
  }
});

test('V8 changing recording and language alone sends no audio', async ({ page }, info) => {
  const service = await boot();
  try {
    await signup(page, service.origin, 'Jo', 'picker-jo');
    await uploadClip(page, 'seat-01');
    await uploadClip(page, 'room-01');
    await visit(page, 'Discoveries');
    await button(page, 'Search spoken words by language').click();
    await page.getByRole('radio', { name: /seat-01/ }).check();
    await page.getByRole('radio', { name: 'English' }).check();
    await expect(page.getByRole('radio', { name: 'English' })).toBeChecked();
    await expectRecordingFrames(page);
    await snap(page, info, 'spoken-words');
    if (info.project.use.isMobile) {
      await page.setViewportSize({ width: 320, height: 700 });
      await expectRecordingFrames(page);
      await snap(page, info, 'spoken-small');
    }
    await page.getByRole('radio', { name: /room-01/ }).check();
    await expect(page.getByRole('radio', { name: 'Spanish' })).toBeChecked();
    expect(service.calls.speech).toBe(0);
  } finally {
    await service.stop();
  }
});

test('V8 a selected speech occurrence opens its recording and needs a separate camera search', async ({ page }, info) => {
  test.setTimeout(90000);
  const service = await boot(true, undefined, true);
  const searches: unknown[] = [];
  page.on('request', request => {
    if (request.url().endsWith('/api/solo/search')) searches.push(request.postDataJSON());
  });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signup(page, service.origin, 'Jo', 'phrase-jo');
    await uploadClip(page, 'room-01');
    await uploadClip(page, 'room-03');
    await uploadClip(page, 'seat-01');
    await visit(page, 'Discoveries');
    await button(page, 'seat-01').click();
    await expect(page.getByLabel('Your recording, seat-01')).toBeVisible();
    await button(page, 'Turn on private discovery').click();
    const find = button(page, 'Find another angle');
    await find.click({ timeout: 35000 });
    const consent = page.getByRole('checkbox', { name: /Allow a third-party AI service/ });
    await consent.check();
    await button(page, 'Close search').click();
    const speech = button(page, 'Search spoken words by language');
    await speech.click();
    await page.getByRole('radio', { name: /room-01/ }).check();
    await button(page, 'Send audio to Deepgram').click();
    const phrase = page.getByLabel('Spoken phrase');
    await phrase.fill('eco');
    await phrase.press('Enter');
    const use = button(page, 'Use this instant');
    await expect(button(page, '0.00 s')).toHaveAttribute('aria-current', 'time');
    const second = button(page, '10.90 s');
    await second.press('Enter');
    const draft = page.getByLabel('Private draft preview');
    await expect(draft).toBeFocused();
    await expect(page.locator('.speech-line')).toContainText('extraordinariamente');
    await snap(page, info, 'second-hit');
    if (info.project.use.isMobile) {
      await page.setViewportSize({ width: 320, height: 700 });
      await snap(page, info, 'second-hit-small');
      await page.setViewportSize({ width: 390, height: 844 });
    }
    await draft.press('Space');
    await expect.poll(() => draft.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(12);
    await expect(page.locator('.speech-line')).toBeEmpty();
    await expect(second).toHaveAttribute('aria-current', 'time');
    await use.press('Enter');
    const mark = page.getByRole('slider', { name: 'Mark an instant' });
    await expect(mark).toBeFocused();
    await expect(mark).toHaveValue('10900');
    await expect(mark).toHaveAttribute('aria-valuetext', '10.9 s');
    await expect(draft).toHaveJSProperty('paused', true);
    const source = page.getByLabel('Your recording, room-01');
    await expect(source).toHaveJSProperty('currentTime', 10.9);
    await expect(source).toHaveJSProperty('paused', true);
    expect(await page.evaluate(() => JSON.stringify([
      location.href, history.state, localStorage, sessionStorage,
    ]))).not.toMatch(/"eco"|extraordinariamente/i);
    await snap(page, info, 'transferred-mark');
    await mark.press('ArrowRight');
    await expect(mark).toHaveValue('11000');
    await find.click();
    await expect(page.getByLabel('Name your wish (optional)')).toHaveValue('');
    await expect(consent).not.toBeChecked();
    const search = button(page, 'Search my library');
    await expect(search).toBeDisabled();
    await consent.check();
    expect(searches).toEqual([]);
    expect(service.plans).toEqual([]);
    expect(service.calls.speech).toBe(1);
    const response = page.waitForResponse(r => r.url().endsWith('/api/solo/search'));
    await search.click();
    const result = await (await response).json() as SoloResult;
    expect(searches).toEqual([{
      sourceId: result.match?.sourceId, instantMs: 11000, startMs: 7000, endMs: 15000,
      question: '', modelConsent: expect.any(String),
    }]);
    expect(service.plans).toHaveLength(1);
    expect(service.plans[0]).not.toMatch(/eco|extraordinariamente/i);
    // The seated participant lifts her head at ~10.9 / 12.9 s, independent of the stub words.
    expect(result.status).toBe('matched');
    expect(Math.abs(result.match!.offsetMs - 2000)).toBeLessThan(100);
    await page.locator('.solo-panel').getByRole('button', { name: 'Show both sides' }).click();
    const player = page.getByRole('dialog', { name: 'Both sides' });
    await expect(player.getByText('Playing', { exact: true })).toBeVisible();
    await expect(player.locator('figcaption')).toHaveText(['room-01', 'seat-01']);
    await expect(player.locator('video').first()).toHaveJSProperty('muted', false);
    await expect(player.locator('video').last()).toHaveJSProperty('muted', true);
    await expect.poll(() => player.locator('video').evaluateAll(([first, second]: HTMLVideoElement[]) =>
      first.paused || second.paused ? Infinity : Math.abs(second.currentTime - first.currentTime - 2),
    )).toBeLessThan(0.1);
    await snap(page, info, 'pair');
    await button(page, 'Back to my video').click();
    await button(page, 'Close search').click();
    await speech.click();
    await phrase.fill('absent');
    await phrase.press('Enter');
    await expect(page.getByText(/No matching phrase/)).toBeVisible();
    await expect(use).toHaveCount(0);
    await phrase.fill('eco');
    await phrase.press('Enter');
    await use.click();
    await expect(mark).toBeFocused();
    await expect(source).toHaveJSProperty('currentTime', 0);
    await expect(mark).toHaveValue('0');
    await find.click();
    await expect(page.locator('.solo-panel')).not.toContainText('Show both sides');
    await expect(consent).not.toBeChecked();
    expect(searches).toHaveLength(1);
    expect(service.plans).toHaveLength(1);
    expect(service.calls.speech).toBe(1);
  } finally {
    await service.stop();
  }
});

test('V8 speech transfer rejects stale scope and cancels late checks', async ({ page }) => {
  test.setTimeout(60000);
  const service = await boot(true, undefined, true);
  try {
    await signup(page, service.origin, 'Jo', 'scope-jo');
    await uploadClip(page, 'seat-01');
    await uploadClip(page, 'room-01');
    await visit(page, 'Discoveries');
    await button(page, 'seat-01').click();
    await button(page, 'Search spoken words by language').click();
    const room = page.getByRole('radio', { name: /room-01/ });
    await room.check();
    await button(page, 'Send audio to Deepgram').click();
    const phrase = page.getByLabel('Spoken phrase');
    const use = button(page, 'Use this instant');
    const search = async () => {
      await phrase.fill('eco');
      await phrase.press('Enter');
      await expect(use).toBeVisible();
    };
    const scope = '**/api/solo';
    await page.route('**/api/solo/memory/speech', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...await response.json(), hits: [-1, 0.5, 20000] } });
    }, { times: 1 });
    await phrase.fill('eco');
    await phrase.press('Enter');
    await expect(page.getByText(/invalid timing/)).toBeVisible();
    await expect(use).toHaveCount(0);
    for (const reason of ['revision', 'missing', 'paused']) {
      await search();
      await page.route(scope, async route => {
        if (route.request().headers()['x-countershot-poll']) return route.continue();
        const response = await route.fetch();
        const json = await response.json() as SoloState;
        const items = json.memory!.speech!.items;
        if (reason === 'revision') items[0]!.revision = 'replaced';
        if (reason === 'missing') items.length = 0;
        if (reason === 'paused') json.memory!.paused = true;
        await route.fulfill({ response, json });
      });
      await use.click();
      await expect(page.getByText(/Speech access changed/)).toBeVisible();
      await expect(use).toHaveCount(0);
      await page.unroute(scope);
    }
    await search();
    for (const change of ['hit', 'query', 'back', 'recording', 'withdraw']) {
      const release = Promise.withResolvers<void>();
      const started = Promise.withResolvers<void>();
      await page.route(scope, async route => {
        if (route.request().headers()['x-countershot-poll']) return route.continue();
        const response = await route.fetch();
        started.resolve();
        await release.promise;
        await route.fulfill({ response });
      });
      await use.click();
      await started.promise;
      const cancelled = page.waitForEvent('requestfailed', r => r.url().endsWith('/api/solo'));
      if (change === 'hit') await button(page, '10.90 s').click();
      if (change === 'query') await phrase.fill('different');
      if (change === 'back') await button(page, 'Back to camera matching').click();
      if (change === 'recording') await page.getByRole('radio', { name: /seat-01/ }).check();
      if (change === 'withdraw') await button(page, 'Withdraw and erase speech').click();
      await cancelled;
      release.resolve();
      await page.unrouteAll({ behavior: 'wait' });
      if (change === 'back') await button(page, 'Search spoken words by language').click();
      await expect(button(page, 'Back to camera matching')).toBeVisible();
      if (change === 'recording') await room.check();
      if (change === 'recording' || change === 'query') await search();
    }
    await expect(page.getByText(/Speech withdrawn/)).toBeVisible();
    await expect(use).toHaveCount(0);
    await button(page, 'Back to camera matching').click();
    await expect(page.getByLabel('Your recording, seat-01')).toBeVisible();
    expect(service.plans).toEqual([]);
    expect(service.calls.speech).toBe(1);
  } finally {
    await service.stop();
  }
});

test('V8 verified return, private Spanish draft, review, playback and withdrawal', async ({
  page: jo,
  browser,
}, info) => {
  test.setTimeout(105000);
  const service = await boot();
  const alex = await browser.newPage({
    viewport: jo.viewportSize(),
    isMobile: info.project.use.isMobile === true,
  });
  try {
    // The hosted authentication page and both server transports are local doubles.
    await mockWorkOS(jo, service.origin);
    await signup(jo, service.origin, 'Jo', 'draft-jo');
    await visit(jo, 'Account');
    await button(jo, 'Connect WorkOS').click();
    await jo.getByRole('link', { name: 'Confirm test email code' }).click();
    await expect(jo.getByText(/WorkOS connected/)).toBeVisible();
    await button(jo, 'Sign out').first().click();
    await expect(button(jo, 'Sign in')).toBeVisible();
    await signup(alex, service.origin, 'Alex', 'draft-alex');
    await uploadClip(alex, 'room-01');
    await visit(alex, 'Events');
    await alex.getByRole('link', { name: 'Create event', exact: true }).last().click();
    await alex.getByLabel('Event name').fill('Dinner');
    await alex.getByLabel(/Allow automatic sound comparisons/).check();
    await button(alex, 'Create event').click();
    await button(alex, 'Create invitation link').click();
    await jo.goto(await alex.getByLabel('Invitation link', { exact: true }).inputValue());
    await snap(jo, info, 'invite');
    await button(jo, 'Sign in with WorkOS').click();
    await jo.getByRole('link', { name: 'Confirm test email code' }).click();
    await expect(jo.getByText(/Joining as/)).toContainText('@draft-jo');
    const consent = jo.getByLabel(/Allow automatic sound comparisons/);
    await expect(consent).not.toBeChecked();
    await consent.check();
    await button(jo, 'Join event').click();
    await expect(button(jo, 'Join event')).toHaveCount(0);
    await uploadClip(jo, 'seat-01');
    await visit(jo, 'Library');
    // Optional synthetic Spanish clip for the hands-on walk. CI uses cleared bytes and a stub transcript.
    const synthetic = process.env.COUNTERSHOT_V8_SYNTHETIC === '1';
    if (synthetic) {
      await jo.locator('input[type=file]').setInputFiles('dist/v8.mp4');
      await button(jo, 'Add recording').click();
      await expect(jo.getByRole('heading', { name: 'v8', exact: true })).toBeVisible();
      await visit(jo, 'Library');
    }
    await button(jo, 'Add private captions').first().click();
    await jo.locator('dialog[open] [id^=cap-start]').fill('1');
    await jo.locator('dialog[open] [id^=cap-end]').fill('2');
    await jo.getByRole('dialog').getByLabel('Caption text').fill('My own line');
    await button(jo, 'Add caption').click();
    await expect(jo.getByText('Captions saved privately.')).toBeVisible();
    await jo.keyboard.press('Escape');
    await visit(jo, 'Discoveries');
    const speech = button(jo, 'Search spoken words by language');
    await speech.scrollIntoViewIfNeeded();
    await snap(jo, info, 'camera-search');
    await speech.click();
    await expect(jo.getByRole('heading', { name: 'Spoken words' })).toBeVisible();
    if (!synthetic) {
      await expect(jo.locator('.speech-tools .cs-source')).toContainText('seat-01');
      await expect(jo.getByRole('radiogroup', { name: 'Recording' })).toHaveCount(0);
    }
    if (synthetic) {
      await jo.getByRole('radio', { name: /v8/ }).check();
    }
    const languages = jo.getByRole('radiogroup', { name: 'Spoken language' });
    await expect(languages.getByRole('radio')).toHaveCount(4);
    await languages.getByRole('radio', { name: 'French' }).check();
    await languages.getByRole('radio', { name: 'Spanish' }).check();
    await snap(jo, info, 'languages');
    expect(service.calls.speech).toBe(0);
    await button(jo, 'Send audio to Deepgram').click();
    await expect(jo.getByText(/Deepgram is unavailable/)).toBeVisible();
    await snap(jo, info, 'retry');
    await button(jo, 'Send audio to Deepgram').click();
    await jo.getByLabel('Spoken phrase').fill('hola mundo');
    await button(jo, 'Search draft').click();
    const instant = button(jo, '1.00 s');
    await instant.click();
    await expect(instant).toHaveAttribute('aria-current', 'time');
    await instant.hover();
    await expect(instant).toHaveCSS('background-color', 'rgb(25, 63, 169)');
    const video = jo.getByLabel('Private draft preview');
    await expect(video).toHaveJSProperty('muted', true);
    await expect(jo.locator('.solo-edit')).toBeHidden();
    await expect(jo.locator('.speech-line')).toHaveText('Hola mundo');
    await snap(jo, info, 'draft');
    if (info.project.use.isMobile) {
      const viewport = jo.viewportSize()!;
      await jo.setViewportSize({ width: 320, height: 700 });
      await snap(jo, info, 'draft-small');
      await jo.setViewportSize(viewport);
    }
    await video.press('Space');
    await expect.poll(() => video.evaluate((v) => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(1.2);
    await button(jo, 'Back to camera matching').click();
    await expect(video).toHaveJSProperty('paused', true);
    await expect(jo.locator('.solo-edit')).toBeVisible();
    await expect(speech).toBeFocused();
    await speech.click();
    await expect(jo.getByLabel('Spoken phrase')).toHaveValue('hola mundo');
    await expect(video).toHaveJSProperty('paused', true);
    await button(jo, 'Withdraw and erase speech').click();
    await expect(jo.getByText(/Speech withdrawn/)).toBeVisible();
    await expect(video).toHaveCount(0);
    await visit(jo, 'Library');
    await button(jo, 'Private captions (1)').click();
    await expect(jo.getByText('My own line')).toBeVisible();
    await jo.keyboard.press('Escape');
    for (const p of [jo, alex]) {
      await visit(p, 'Events');
      await p.getByRole('link', { name: /Dinner/ }).click();
    }
    await jo
      .getByRole('link', { name: /Automatic discovery/ })
      .first()
      .click();
    await expect(button(alex, 'Watch clip')).toHaveCount(0);
    await button(jo, 'Prepare preview').click();
    const preview = jo.getByLabel('Exact clip preview');
    await preview.press('Space');
    await jo.getByRole('checkbox', { name: /Alex.*@draft-alex/ }).check({ timeout: 25000 });
    await button(jo, 'Review sharing').click();
    await button(jo, 'Approve and share').click();
    await expect(jo.getByText(/Shared with @draft-alex/)).toBeVisible();
    await button(alex, 'Watch clip').click();
    const player = alex.getByRole('dialog');
    await expect(player).toBeVisible();
    const shared = player.locator('video');
    await expect.poll(() => shared.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1);
    await shared.press('Space');
    await expect.poll(() => shared.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
    await expect(alex.getByText('Your sharing history')).toHaveCount(0);
    expect(service.calls.audit).toHaveLength(1);
    await button(jo, 'Withdraw access').click();
    const start = Date.now();
    await button(jo, 'Yes, withdraw').click();
    await expect(player).toBeHidden({ timeout: 2000 });
    expect(Date.now() - start).toBeLessThan(2000);
    await expect(button(alex, 'Watch clip')).toHaveCount(0);
    await jo.emulateMedia({ reducedMotion: 'reduce' });
    if (info.project.use.isMobile) await jo.setViewportSize({ width: 320, height: 700 });
    const history = button(jo, 'Your sharing history');
    await history.press('Enter');
    const decisions = jo.getByRole('dialog', { name: 'Your sharing history' });
    await expect(decisions.getByText('Waiting for WorkOS')).toHaveCount(2);
    await snap(jo, info, 'outage');
    expect(service.calls.audit).toHaveLength(1);
    service.recoverAudit();
    await expect(decisions.getByText('Delivered to WorkOS')).toHaveCount(2, { timeout: 10000 });
    await snap(jo, info, 'decisions');
    await jo.keyboard.press('Escape');
    await expect(history).toBeFocused();
    expect(service.calls.auth).toBe(2);
    expect(service.calls.speech).toBe(2);
    expect(service.calls.audit).toHaveLength(3);
    expect(new Set(service.calls.audit).size).toBe(2);
  } finally {
    await alex.close();
    await service.stop();
  }
});
