import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startTestCluster, type TestCluster } from '../support/cluster.js';
import { cachedSyntheticMp4 } from '../support/release.js';

let tmpBase: string;
let cluster: TestCluster;
let clipAPath: string;
let clipBPath: string;

function makePattern(shiftSec: number): string {
  const notes: Array<[number, number]> = [
    [0.5, 420], [1.1, 780], [1.9, 1140], [2.7, 560], [3.5, 1420],
    [4.4, 880], [5.3, 620], [6.2, 1290], [7.1, 490], [8.0, 1020],
  ];
  return notes
    .map(([t, f]) => `between(t\\,${(t + shiftSec).toFixed(2)}\\,${(t + shiftSec + 0.35).toFixed(2)})*0.5*sin(2*PI*${f}*t)`)
    .join('+');
}

test.beforeAll(async () => {
  tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-req-e2e-'));
  clipAPath = path.join(tmpBase, 'alex.mp4');
  clipBPath = path.join(tmpBase, 'jo.mp4');
  cachedSyntheticMp4({ kind: 'req-e2e-clip-a' }, clipAPath, (out) => {
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=duration=12:size=160x120:rate=15', '-f', 'lavfi', '-i', `aevalsrc=${makePattern(1.0)}:s=16000:d=12`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', '-c:a', 'aac', '-ar', '48000', '-ac', '1', out]);
  });
  cachedSyntheticMp4({ kind: 'req-e2e-clip-b' }, clipBPath, (out) => {
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=duration=14:size=160x120:rate=15', '-f', 'lavfi', '-i', `aevalsrc=${makePattern(3.0)}:s=16000:d=14`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', '-c:a', 'aac', '-ar', '48000', '-ac', '1', out]);
  });
  cluster = await startTestCluster({ dataRoot: tmpBase });
});

test.afterAll(async () => {
  if (cluster) await cluster.stop();
  if (tmpBase) fs.rmSync(tmpBase, { recursive: true, force: true });
});

test('two-profile opt-in, upload, moment search, waiting status and private Jo review (T057)', async ({ browser }, info) => {
  const { viewport, isMobile, hasTouch } = info.project.use;
  const options = { viewport: viewport!, isMobile: !!isMobile, hasTouch: !!hasTouch };
  const ctxA = await browser.newContext(options);
  const ctxB = await browser.newContext(options);
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  try {
    // Sign in both profiles.
    await pageA.goto(cluster.aUrl);
    await pageA.getByLabel(/username/i).fill(cluster.users.a.username);
    await pageA.getByLabel(/password/i).fill(cluster.users.a.password);
    await pageA.getByRole('button', { name: /sign in/i }).click();
    await expect(pageA.getByRole('button', { name: /sign out/i })).toBeVisible();

    await pageB.goto(cluster.bUrl);
    await pageB.getByLabel(/username/i).fill(cluster.users.b.username);
    await pageB.getByLabel(/password/i).fill(cluster.users.b.password);
    await pageB.getByRole('button', { name: /sign in/i }).click();
    await expect(pageB.getByRole('button', { name: /sign out/i })).toBeVisible();

    // Both owners opt in and pair with their distinct invitations.
    await pageA.getByLabel(/invitation/i).fill(cluster.invitations.a);
    await pageA.getByLabel(/allow sound pattern comparison/i).check();
    await pageA.getByRole('button', { name: /agree and connect/i }).click();
    await expect(pageA.locator('main p').getByText(/waiting for your partner/i)).toBeVisible();

    await pageB.reload();
    await expect(pageB.getByLabel(/invitation/i)).toBeVisible();
    await pageB.getByLabel(/invitation/i).fill(cluster.invitations.b);
    await pageB.getByLabel(/allow sound pattern comparison/i).check();
    await pageB.getByRole('button', { name: /agree and connect/i }).click();
    await expect(pageB.locator('main p').getByText(/connected/i)).toBeVisible();
    await expect(pageA.locator('main p').getByText(/connected/i)).toBeVisible();

    // Upload cleared fixtures through each owner's library form.
    await pageA.locator('input[type="file"]').setInputFiles(clipAPath);
    await pageA.getByRole('button', { name: /add recording/i }).click();
    await expect(pageA.getByRole('button', { name: /find another view/i })).toBeEnabled();

    await pageB.getByLabel('Perspective label').fill('舞台 100%');
    await pageB.locator('input[type="file"]').setInputFiles(clipBPath);
    await pageB.getByRole('button', { name: /add recording/i }).click();
    await expect(pageB.locator('.cs-recording-list').getByRole('button', { name: /舞台 100%/ })).toBeVisible();

    // Editing the chosen moment also seeks the actual player.
    const moment = pageA.getByLabel(/chosen moment/i);
    await moment.fill('5.125');
    await moment.blur();
    await expect.poll(() => pageA.locator('video').evaluate(v => v.currentTime)).toBeCloseTo(5.125, 2);
    const captions = pageA.getByRole('button', { name: /private captions/i });
    await captions.press('Space');
    const dialog = pageA.getByRole('dialog', { name: 'Private captions' });
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
    await dialog.getByLabel('Caption text').fill('[laughs]');
    await pageA.keyboard.press('Escape');
    await expect(captions).toBeFocused();
    await captions.click();
    await expect(dialog.getByLabel('Caption text')).toHaveValue('[laughs]');
    const captionForm = pageA.locator('.cs-cue-form');
    const captionStart = captionForm.getByLabel('Start (s)');
    const addCaption = pageA.getByRole('button', { name: 'Add caption' });
    await expect(addCaption).toBeEnabled();
    // Simulate a second editor on this owner's signed-in profile.
    const editor = await ctxA.newPage();
    await editor.goto(cluster.aUrl);
    await editor.getByRole('button', { name: /private captions/i }).click();
    await editor.getByLabel('Caption text').fill('[door opens]');
    await editor.getByRole('button', { name: 'Add caption' }).click();
    await expect(editor.getByText('Captions saved privately.')).toBeVisible();
    await editor.close();
    await captionStart.fill('');
    await addCaption.click();
    await expect(captionStart).toBeFocused();
    await captionStart.fill('5.125');
    await captionForm.getByLabel('End (s)').fill('7.125');
    await addCaption.click();
    await expect(addCaption).toBeDisabled();
    await pageA.getByRole('button', { name: 'Reload captions' }).click();
    await expect(pageA.locator('.cs-cue-list')).toContainText('[door opens]');
    await expect(pageA.getByLabel('Caption text')).toHaveValue('[laughs]');
    await addCaption.click();
    await expect(pageA.locator('.cs-cue-list')).toContainText('5.125–7.125 s');
    await expect(pageA.locator('.cs-cue-list')).toContainText('[door opens]');
    await expect(captionStart).toHaveValue('7.125');
    await pageA.keyboard.press('Escape');
    await expect(captions).toBeFocused();
    await expect(captions).toHaveText('Private captions (2)');
    await expect(pageA.locator('.cs-caption-overlay')).toHaveText('[laughs]');
    // Alex chooses moment and searches.
    await pageA.getByRole('button', { name: /find another view/i }).click();
    await expect(pageA.locator('.cs-wish-list').getByText(/waiting for a reply/i)).toBeVisible();

    // Opposite profile A cannot access B's private preview.
    const aDenied = await pageA.request.get(`${cluster.aUrl}/api/reviews`);
    expect(aDenied.status()).toBe(404);

    // Jo sees the pending review privately in her queue.
    await pageB.getByRole('button', { name: /refresh reviews/i }).click();
    await expect(pageB.locator('.cs-wish-list').getByText(/private proposal/i)).toBeVisible();
    await pageB.getByRole('button', {name: 'Inspect privately'}).press('Enter');
    await expect.poll(() => pageB.locator('video').evaluate(v => v.currentTime)).toBeCloseTo(7.125, 1);
    for (const page of [pageA, pageB]) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await pageA.getByRole('button', {name: 'Disconnect', exact: true}).click();
    await expect(pageB.locator('video')).toHaveCount(0);
    await expect(pageB.getByLabel(/invitation/i)).toBeVisible();
    await expect(pageA.locator('.cs-wish-list')).toContainText('Closed');
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
});
