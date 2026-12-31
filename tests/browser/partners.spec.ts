import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { createServer } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWorkspaces } from '../../server/workspaces.js';
import { testPlanner } from '../support/workspace-planner.js';
import { clearedUpload, type ClearedAlias } from '../support/discovery.js';

const button = (p: Page, name: string | RegExp) =>
  p.getByRole('button', { name, exact: typeof name === 'string' });
const password = 'event discovery test passphrase';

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
}

async function uploadClip(p: Page, alias: ClearedAlias) {
  await visit(p, 'Library');
  const file = await clearedUpload(alias);
  await p.locator('input[type=file]').setInputFiles(file);
  await button(p, 'Add recording').click();
  await expect(p.getByRole('heading', { name: alias })).toBeVisible({ timeout: 20000 });
}

async function boot(enabled = true) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-partners-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error('missing address');
  const origin = 'http://127.0.0.1:' + addr.port;
  const calls = { auth: 0, speech: 0, audit: [] as string[] };
  const service = createWorkspaces(
    root,
    origin,
    undefined,
    undefined,
    undefined,
    testPlanner,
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
              if (++calls.speech === 1) return new Response(null, { status: 429 });
              return Response.json({
                results: {
                  channels: [
                    {
                      alternatives: [
                        {
                          transcript: 'Hola mundo',
                          words: [
                            { word: 'Hola', start: 1, end: 1.32 },
                            { word: 'mundo', start: 1.32, end: 1.95 },
                          ],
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
    async stop() {
      server.closeAllConnections();
      server.close();
      await service.stop();
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}

test('V8 account without providers keeps password entry and manual search', async ({ page }) => {
  const service = await boot(false);
  try {
    await signup(page, service.origin, 'Jo', 'basic-jo');
    await uploadClip(page, 'seat-01');
    await visit(page, 'Discoveries');
    await page.getByText('Search spoken words by language').click();
    await expect(page.getByText(/Deepgram is unavailable/)).toBeVisible();
    await button(page, 'Sign out').first().click();
    await expect(button(page, 'Sign in')).toBeVisible();
    await expect(button(page, 'Sign in with WorkOS')).toHaveCount(0);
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
    await jo.route('https://api.workos.com/**', async (route) => {
      const url = new URL(route.request().url());
      expect(url.pathname).toBe('/user_management/authorize');
      expect(url.href).not.toContain('event=');
      const href = service.origin + '/auth/workos/callback?code=test&state=' + url.searchParams.get('state');
      await route.fulfill({
        contentType: 'text/html',
        body: '<a href="' + href + '">Confirm test email code</a>',
      });
    });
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
    await jo.getByText('Search spoken words by language').click();
    if (synthetic) {
      const option = jo.locator('.speech-tools option').filter({ hasText: /v8/ });
      await jo
        .locator('.speech-tools select')
        .first()
        .selectOption((await option.getAttribute('value')) ?? '');
    }
    await jo.getByLabel('Spoken language').selectOption('es');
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
    await video.press('Space');
    await expect.poll(() => video.evaluate((v) => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(1.2);
    await button(jo, 'Back to camera matching').click();
    await expect(video).toHaveJSProperty('paused', true);
    await expect(jo.locator('.solo-edit')).toBeVisible();
    await jo.getByText('Search spoken words by language').click();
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
    await expect(alex.getByText('Your sharing history')).toHaveCount(0);
    await button(jo, 'Withdraw access').click();
    const start = Date.now();
    await button(jo, 'Yes, withdraw').click();
    await expect(player).toBeHidden({ timeout: 2000 });
    expect(Date.now() - start).toBeLessThan(2000);
    await jo.getByText('Your sharing history').click();
    await expect(jo.getByText('Delivered to WorkOS')).toHaveCount(2, { timeout: 10000 });
    await snap(jo, info, 'decisions');
    expect(service.calls.auth).toBe(2);
    expect(service.calls.speech).toBe(2);
    expect(service.calls.audit).toHaveLength(3);
    expect(new Set(service.calls.audit).size).toBe(2);
  } finally {
    await alex.close();
    await service.stop();
  }
});
