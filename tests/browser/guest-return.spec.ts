import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { createServer } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWorkspaces } from '../../server/workspaces.js';
import { testPlanner } from '../support/workspace-planner.js';
import { guestInbox } from '../support/guest-inbox.js';
import { skipFirstTour, clearedUpload } from '../support/discovery.js';

const button = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' });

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
  await expect(p.locator('nav[aria-label="Workspace"] a[aria-current="page"]')).toHaveText(new RegExp('^' + name));
}

test('mobile guest enters via link/QR, rejects unsupported files in mixed batch, discovers match and returns via email to review and withdraw', async ({
  browser,
}, info) => {
  test.setTimeout(120000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-guest-return-'));
  const inbox = await guestInbox();
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error('No address');
  const origin = 'http://127.0.0.1:' + addr.port;
  const service = createWorkspaces(root, origin, undefined, inbox.mail, undefined, testPlanner);
  server.on('request', service.app);

  const isPhone = info.project.use.isMobile === true;
  const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const guestCtx = await browser.newContext(
    isPhone
      ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
      : { viewport: { width: 1280, height: 800 } },
  );
  const host = await hostCtx.newPage();
  let guest = await guestCtx.newPage();
  const email = 'guest@example.test';
  const latestLink = async (expectedCount: number) => {
    await expect.poll(() => inbox.messages.length).toBe(expectedCount);
    const link = inbox.messages
      .at(-1)!
      .split(/\s+/)
      .find((word) => word.startsWith(origin + '/guest#verify='));
    if (!link) throw Error('Missing sign-in link in controlled inbox');
    return link;
  };
  try {
    // Host creates account, uploads room-01, creates event and sees QR + invitation link.
    await host.goto(origin + '/signup');
    await host.getByLabel('Your name').fill('Olive');
    await host.getByLabel('Username').fill('olivehost');
    await host.getByLabel('Password', { exact: true }).fill('host event test passphrase');
    await button(host, 'Create account').click();
    await expect(host.getByRole('heading', { name: 'Welcome, Olive.' })).toBeVisible();
    await button(host, 'Add my videos').click();
    await skipFirstTour(host);
    await host.locator('input[type=file]').setInputFiles(await clearedUpload('room-01'));
    await button(host, 'Add recording').click();
    await expect(host.getByRole('heading', { name: 'room-01' })).toBeVisible({ timeout: 20000 });

    await visit(host, 'Events');
    await host.getByRole('link', { name: 'Create event', exact: true }).last().click();
    await host.getByLabel('Event name').fill('Family dinner');
    await host.getByRole('checkbox', { name: /Allow automatic sound comparisons/ }).check();
    await button(host, 'Create event').click();
    await button(host, 'Create invitation link').click();
    await expect(host.getByRole('img', { name: 'Scan to join the event' })).toBeVisible();
    const inviteUrl = await host.getByLabel('Invitation link', { exact: true }).inputValue();

    // Guest opens invite link on phone/desktop and requests verification email.
    await guest.goto(inviteUrl);
    await expect(guest.getByRole('heading', { name: 'Open your invitation' })).toBeVisible();
    await snap(guest, info, 'guest-invite-entry');
    await guest.getByLabel('Your name').fill('Pip');
    await guest.getByLabel('Email address').fill(email);
    await button(guest, 'Email me a link').click();
    await expect(guest.getByRole('heading', { name: 'Check your email' })).toBeVisible();

    const firstLink = await latestLink(1);
    await guest.goto(firstLink);
    await expect(guest.getByRole('heading', { name: 'Confirm your email' })).toBeVisible();
    await guest.getByLabel('Email address').fill(email);
    await button(guest, 'Sign in').click();

    // Authentication must remain separate from joining the event.
    await expect(guest.getByRole('heading', { name: 'Family dinner' })).toBeVisible({ timeout: 15000 });
    const consent = guest.getByRole('checkbox', { name: /Allow automatic sound comparisons/ });
    await expect(consent).not.toBeChecked();
    await consent.check();
    await button(guest, 'Join event').click();
    await expect(guest.getByRole('link', { name: 'Add videos' })).toBeVisible();

    // Reused link fails explicitly and offers recovery.
    const replayCtx = await browser.newContext(
      isPhone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : undefined,
    );
    const replayPage = await replayCtx.newPage();
    try {
      await replayPage.goto(firstLink);
      await replayPage.getByLabel('Email address').fill(email);
      await button(replayPage, 'Sign in').click();
      await expect(replayPage.getByRole('alert')).toContainText(/invalid or has expired/);
      await button(replayPage, 'Request a new link').click();
      await expect(replayPage.getByRole('heading', { name: 'Open your invitation' })).toBeVisible();
    } finally {
      await replayCtx.close();
    }

    // Selected-only multi-file intake with a valid MP4, an unsupported MOV, and an invalid MP4.
    await guest.getByRole('link', { name: 'Add videos' }).click();
    await expect(guest.getByText(/Only the videos you select enter your event library/)).toBeVisible();
    await expect(guest.getByText(/MOV\/HEVC are not supported yet/)).toBeVisible();
    const good = await clearedUpload('seat-01');
    const unsupportedMov = {
      name: 'portrait-clip.mov',
      mimeType: 'video/quicktime',
      buffer: Buffer.from('not-an-mp4-mov-header'),
    };
    const corruptMp4 = {
      name: 'broken.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('00000000corrupt-mp4-bytes'),
    };
    let uploadedRequests = 0;
    guest.on('request', (req) => {
      if (req.method() === 'POST' && req.url().endsWith('/api/recordings')) uploadedRequests++;
    });
    await guest.locator('input[type=file]').setInputFiles([good, unsupportedMov, corruptMp4]);
    await expect(guest.getByText(/Unsupported format\. Only H\.264 MP4 videos under 30 MiB/)).toBeVisible();
    await button(guest, 'Add 2 recordings').click();
    await expect(guest.getByText('1 of 3 added')).toBeVisible({ timeout: 20000 });
    const unreadable = guest.locator('.upload-queue li').nth(2).getByRole('alert');
    await expect(unreadable).toBeVisible({ timeout: 20000 });
    await expect(unreadable).toContainText('Couldn’t read this video');
    await expect(unreadable).not.toContainText(/ffprobe|ffmpeg/i);
    await expect(guest.locator('a.cs-button--primary', { hasText: 'View events' })).toBeVisible();
    await expect(guest.getByRole('link', { name: 'View events' })).toHaveCount(1);
    await snap(guest, info, 'guest-mixed-batch');
    expect(uploadedRequests).toBe(2); // unsupported MOV was rejected locally and never uploaded

    await visit(guest, 'Library');
    await expect(guest.locator('.cs-recording-item')).toHaveCount(1);

    // Close the guest browser context completely and return through a fresh email link.
    await guestCtx.close();
    const returnCtx = await browser.newContext(
      isPhone
        ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
        : { viewport: { width: 1280, height: 800 } },
    );
    guest = await returnCtx.newPage();
    try {
      await guest.goto(origin + '/guest');
      await guest.getByLabel('Email address').fill(email);
      await button(guest, 'Email me a link').click();
      const returnLink = await latestLink(2);
      await guest.goto(returnLink);
      await guest.getByLabel('Email address').fill(email);
      await button(guest, 'Sign in').click();

      // Proactive discovery matched host's room-01 with guest's seat-01 automatically.
      await guest.getByRole('link', { name: /Family dinner/ }).click();
      await expect(guest.getByRole('link', { name: /Automatic discovery/ }).first()).toBeVisible({
        timeout: 30000,
      });
      await visit(guest, 'Home');
      await expect(guest.locator('#view-home a[href="#inbox"], #view-home a[href="#partner"]')).toHaveCount(0);
      await guest.getByRole('link', { name: 'Review an event clip' }).click();
      await guest.getByRole('link', { name: /Family dinner/ }).click();
      await snap(guest, info, 'guest-return-review');
      await guest.getByRole('link', { name: /Automatic discovery/ }).first().click();

      const startInput = guest.getByLabel('Start (seconds)');
      const endInput = guest.getByLabel('End (seconds)');
      const min = Number(await startInput.getAttribute('min'));
      const maxStart = Number(await startInput.getAttribute('max'));
      const minEnd = Number(await endInput.getAttribute('min'));
      const maxEnd = Number(await endInput.getAttribute('max'));
      const s = Math.max(min, Number((maxStart - 0.5).toFixed(3)));
      const e = Math.min(maxEnd, Number(Math.max(minEnd + 0.5, s + 1.2).toFixed(3)));
      await startInput.fill(String(s));
      await endInput.fill(String(e));
      await button(guest, 'Prepare preview').click();
      const preview = guest.locator('video[aria-label="Exact clip preview"]');
      await expect(preview).toBeVisible({ timeout: 30000 });
      await preview.evaluate(async (node) => {
        const v = node as HTMLVideoElement;
        v.muted = true;
        v.currentTime = 0;
        await v.play();
      });
      await guest.getByRole('checkbox', { name: /Olive.*@olivehost/ }).check({ timeout: 20000 });
      await button(guest, 'Review sharing').click();
      await button(guest, 'Approve and share').click();
      await expect(guest.getByText(/Shared with @olivehost/)).toBeVisible();

      // Host watches, then guest withdraws access.
      await visit(host, 'Events');
      await host.getByRole('link', { name: /Family dinner/ }).click();
      await expect(host.getByRole('heading', { name: 'Shared moments' })).toBeVisible({ timeout: 15000 });
      await button(host, 'Watch clip').click();
      await expect(host.getByRole('dialog')).toBeVisible();
      await button(guest, 'Withdraw access').click();
      await button(guest, 'Yes, withdraw').click();
      await expect(host.getByRole('dialog')).toBeHidden({ timeout: 2000 });
      await expect(host.getByText(/Playback stopped/)).toBeVisible();
    } finally {
      await returnCtx.close();
    }
  } finally {
    await hostCtx.close();
    await server.close();
    await service.stop();
    await inbox.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});
