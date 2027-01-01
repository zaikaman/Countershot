import { expect, test, type Page } from '@playwright/test';
import { createServer } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { createWorkspaces } from '../../server/workspaces.js';
import { testPlanner } from '../support/workspace-planner.js';
import { exportBox } from '../support/export-box.js';
import { skipFirstTour, clearedUpload } from '../support/discovery.js';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startTestCluster } from '../support/cluster.js';
import { cachedSyntheticMp4, fixture, markers } from '../support/release.js';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const press = async (page: Page, name: string) => {
  const target = button(page, name);
  await expect(target).toBeEnabled({ timeout: 12000 });
  await target.press('Enter');
};

test('T109 two owners, an approved portrait cut, synchronized controls and buffered denial', async ({
  browser,
}, info) => {
  test.setTimeout(90000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'both-sides-'));
  const cluster = await startTestCluster({ dataRoot: root });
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
  const a = await ca.newPage(),
    b = await cb.newPage();
  const actions: string[] = [];
  let gets = 0;
  a.on('request', (r) => {
    if (r.url().endsWith('/playback')) actions.push(r.postDataJSON().action);
    if (r.url().includes('/wishes/') && r.url().endsWith('/media')) gets++;
  });
  try {
    const source = markers(root),
      portrait = path.join(root, 'portrait.mp4');
    cachedSyntheticMp4({ kind: 'owners-portrait-90' }, portrait, (out) => {
      execFileSync('ffmpeg', [
        '-v',
        'error',
        '-display_rotation:v:0',
        '90',
        '-i',
        source,
        '-map',
        '0:v',
        '-map',
        '0:a:0',
        '-c',
        'copy',
        out,
      ]);
    });
    for (const [page, role, file, label] of [
      [a, 'a', source, 'Front'],
      [b, 'b', portrait, 'Side'],
    ] as const) {
      await page.goto(role === 'a' ? cluster.aUrl : cluster.bUrl);
      await page.getByLabel('Username').fill(cluster.users[role].username);
      await page.getByLabel('Password').fill(cluster.users[role].password);
      await press(page, 'Sign in');
      await page.getByLabel(/invitation/i).fill(cluster.invitations[role]);
      const permission = page.getByLabel(/allow sound pattern comparison/i);
      await expect(permission).not.toBeChecked();
      await permission.press('Space');
      await expect(permission).toBeChecked();
      await page.getByRole('button', { name: /agree and connect/i }).press('Enter');
      await expect(
        page.locator('main p').getByText(role === 'a' ? /waiting for your partner/i : /connected/i),
      ).toBeVisible();
      await page.getByLabel('Perspective label').fill(label);
      await page.locator('input[type=file]').setInputFiles(file);
      await press(page, 'Add recording');
      await expect(page.locator('.cs-recording-list')).toContainText(label);
    }
    await a.getByRole('button', { name: 'Add private captions' }).press('Enter');
    await a.locator('[id^=cap-start]').fill('3.5');
    await a.locator('[id^=cap-end]').fill('7.5');
    await a.getByLabel('Caption text').fill('[Cue from the front]');
    await press(a, 'Add caption');
    await expect(a.getByText('Captions saved privately.')).toBeVisible();
    await a.getByRole('dialog', { name: 'Private captions' }).getByRole('button', { name: 'Close' }).click();
    await expect(a.getByRole('button', { name: 'Private captions (1)' })).toBeFocused();
    for (const [id, time] of [
      ['start', '3'],
      ['end', '11'],
      ['instant', '7'],
    ])
      await a.locator('#cs-req-' + id).fill(time!);
    await press(a, 'Find another view');
    await expect(a.locator('.cs-wish-list')).toContainText('Waiting for a reply');
    await press(b, 'Refresh reviews');
    await press(b, 'Inspect privately');
    await b.getByLabel('Cut start (s)').fill('4');
    await b.getByLabel('Cut end (s)').fill('10');
    await press(b, 'Preview cut');
    await press(b, 'Play preview with sound');
    await expect(b.getByLabel(/I reviewed the picture/)).toBeEnabled({ timeout: 15000 });
    await b.getByLabel(/I reviewed the picture/).press('Space');
    await expect(b.getByLabel(/I can see/)).toBeEnabled();
    await b.getByLabel(/I can see/).press('Space');
    await press(b, 'Share 6 seconds with Alex');
    await expect(button(b, 'Revoke access')).toBeVisible();
    await press(a, 'Refresh status');
    const open = button(a, 'Show both sides');
    await expect(open).toBeVisible();
    const stage = a.getByRole('dialog', { name: 'Both sides' });
    const seek = stage.getByRole('slider', { name: 'Shared time' });
    const videos = stage.locator('video');
    const sample = () =>
      videos.evaluateAll((nodes) =>
        nodes.map((node) => {
          const v = node as HTMLVideoElement;
          return {
            ms: Math.round(v.currentTime * 1000),
            muted: v.muted,
            paused: v.paused,
            fit: getComputedStyle(v).objectFit,
            portrait: v.videoHeight > v.videoWidth,
          };
        }),
      );
    const check = async (label: string) => {
      const [first, second] = await sample();
      console.log(info.project.name, label, first?.ms, second?.ms);
      expect(first!.ms).toBeGreaterThanOrEqual(4000);
      expect(first!.ms).toBeLessThan(10000);
      expect(second!.ms).toBeLessThan(6000);
      expect(Math.abs(first!.ms - 4000 - second!.ms)).toBeLessThanOrEqual(80);
      expect(second!.muted).toBe(true);
      expect(second!.portrait).toBe(true);
      expect([first!.fit, second!.fit]).toEqual(['contain', 'contain']);
    };
    await open.press('Enter');
    await expect(seek).toHaveValue('3000');
    await check('retained');
    await stage.screenshot({ path: info.outputPath('paired.png') });
    await expect(seek).toHaveAccessibleName('Shared time');
    await expect(seek).toHaveAttribute('aria-valuetext', '3.0 seconds of 6.0 seconds');
    await press(a, 'Mute');
    expect((await sample()).every((v) => v.muted)).toBe(true);
    await press(a, 'Jo');
    await expect(stage.getByText('[Cue from the front]')).toBeVisible();
    await press(a, 'Captions');
    await expect(stage.getByText('[Cue from the front]')).toHaveCount(0);
    await press(a, 'Captions');
    await press(a, 'How we found this');
    await expect(a.getByRole('dialog', { name: 'How we found this' })).toContainText('Jo approved playback for Alex');
    await expect(a.getByRole('dialog', { name: 'How we found this' })).toContainText('Chosen moment at 3 s');
    const evidence = a.getByRole('dialog', { name: 'How we found this' });
    await expect(evidence.getByText('4–10 s Mark at 7 s')).toHaveCount(2);
    await expect(evidence.locator('.cs-marker-diamond')).toHaveCount(2);
    if (hasTouch) await a.setViewportSize({ width: 320, height: 640 });
    expect(await evidence.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const close = evidence.getByRole('button', { name: 'Close' });
    await expect(close).toBeFocused();
    await expect(close).toBeInViewport({ ratio: 1 });
    await evidence.screenshot({ path: info.outputPath('evidence.png'), scale: 'css' });
    await a.keyboard.press('Escape');
    await expect(button(a, 'How we found this')).toBeFocused();
    await press(a, 'Both');
    for (const size of [
      { width: 320, height: 640 },
      { width: 844, height: 390 },
      { width: 640, height: 400 },
      viewport!,
    ]) {
      await a.setViewportSize(size);
      expect(await stage.evaluate((s) => s.scrollWidth <= s.clientWidth)).toBe(true);
      await expect(seek).toHaveValue('3000');
    }
    await a.emulateMedia({ forcedColors: 'active' });
    await expect(seek).toBeVisible();
    await a.emulateMedia({ forcedColors: 'none' });
    await press(a, 'Unmute');
    await stage.getByRole('slider', { name: 'Volume' }).press('ArrowLeft');
    await press(a, 'Play');
    await expect.poll(async () => (await sample())[0]?.ms).toBeGreaterThan(7600);
    await check('playing');
    expect((await sample())[0]?.muted).toBe(false);
    await expect(stage.getByText('[Cue from the front]')).toHaveCount(0);
    await press(a, 'Pause');
    await seek.press('Home');
    await expect(seek).toHaveValue('0');
    await expect(stage.getByText('[Cue from the front]')).toBeVisible();
    await expect.poll(async () => (await sample())[1]?.ms).toBe(0);
    await seek.press('ArrowRight');
    await expect(seek).toHaveValue('100');
    await expect.poll(async () => (await sample())[0]?.ms).toBe(4100);
    await check('seek');
    expect((await sample()).every((v) => v.paused)).toBe(true);
    await press(a, 'Play');
    await press(a, 'Alex');
    await expect.poll(async () => (await sample())[1]?.ms).toBeGreaterThan(550);
    await press(a, 'Both');
    await check('switch');
    await button(a, 'Pause').focus();
    await expect(stage.getByText('End of shared clip')).toBeVisible({ timeout: 9000 });
    await check('end');
    await expect(button(a, 'Replay')).toBeFocused();
    await expect.poll(async () => (await sample()).map((v) => v.ms)).toEqual([9999, 5999]);
    await press(a, 'Replay');
    await expect.poll(async () => (await sample())[1]?.paused).toBe(false);
    await press(a, 'Pause');
    await a.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    await expect(stage.locator('video[aria-label="Shared view from Jo"][src]')).toHaveCount(0);
    await a.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await expect.poll(() => actions).toContain('reentry');
    await expect(button(a, 'Play')).toBeEnabled();
    await press(a, 'Play');
    await expect.poll(async () => (await sample())[1]?.paused).toBe(false);
    const offline = Date.now();
    await ca.setOffline(true);
    await expect(stage.locator('video[aria-label="Shared view from Jo"][src]')).toHaveCount(0, { timeout: 2000 });
    console.log(info.project.name, 'offline stop ms', Date.now() - offline);
    await expect(button(a, 'Replay')).toHaveCount(0);
    if (await open.isVisible()) {
      await expect.poll(() => a.evaluate(() => navigator.onLine)).toBe(false);
      const starts = actions.length;
      await open.press('Enter');
      await expect(a.getByText(/We couldn’t confirm access/)).toBeVisible();
      await expect(stage).toHaveCount(0);
      expect(actions).toHaveLength(starts);
    }
    await ca.setOffline(false);
    await expect.poll(() => a.evaluate(() => navigator.onLine)).toBe(true);
    await press(a, 'Refresh status');
    await open.press('Enter');
    await expect(button(a, 'Play')).toBeEnabled();
    const lost = a.waitForRequest((r) => r.url().endsWith('/playback') && r.postDataJSON().action === 'renew');
    await a.route(
      '**/playback',
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 2600));
        await route.abort().catch(() => {});
      },
      { times: 1 },
    );
    await lost;
    const wait = Date.now();
    await expect(stage.locator('video[aria-label="Shared view from Jo"][src]')).toHaveCount(0, { timeout: 2000 });
    console.log(info.project.name, 'missing renewal stop ms', Date.now() - wait);
    await expect(a.getByText(/We couldn’t confirm access/)).toBeVisible();
    await a.screenshot({ path: info.outputPath('interrupted-view.png'), scale: 'css' });
    await open.press('Enter');
    await expect(button(a, 'Play')).toBeEnabled();
    await press(a, 'Play');
    await expect.poll(async () => (await sample())[1]?.ms).toBeGreaterThan(350);
    await expect
      .poll(() => videos.nth(1).evaluate((v: HTMLVideoElement) => v.buffered.length && v.buffered.end(0)))
      .toBeGreaterThan(5.95);
    await press(a, 'Pause');
    await expect(button(a, 'Play')).toBeVisible();
    const buffered = gets,
      prior = actions.length;
    await seek.press('Home');
    await expect(seek).toHaveValue('0');
    await expect.poll(async () => (await sample())[1]?.ms).toBe(0);
    await press(a, 'Replay');
    await expect.poll(async () => (await sample())[1]?.paused).toBe(false);
    await press(a, 'Pause');
    expect(gets).toBe(buffered);
    expect(actions.slice(prior)).toEqual(expect.arrayContaining(['seek', 'replay']));
    // Withhold status polling so only the action check can terminate the cut.
    await a.route('**/api/wishes', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      await route.abort().catch(() => {});
    });
    const revoke = Date.now();
    const revoked = b.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/grants/'));
    await press(b, 'Revoke access');
    expect((await revoked).status()).toBe(204);
    if (await button(a, 'Replay').isVisible()) await press(a, 'Replay');
    await expect(b.getByText('Access revoked. Cut removed.')).toBeVisible();
    await expect(stage.locator('video[aria-label="Shared view from Jo"][src]')).toHaveCount(0, { timeout: 2000 });
    console.log(info.project.name, 'revocation stop ms', Date.now() - revoke, actions.join(','));
    expect(Date.now() - revoke).toBeLessThan(2000);
    await expect(button(a, 'Replay')).toHaveCount(0);
    await expect(a.locator('.cs-film-stage video').first()).toBeVisible();
    expect(actions).toEqual(expect.arrayContaining(['start', 'resume', 'seek', 'replay', 'renew', 'reentry']));
  } finally {
    await ca.close();
    await cb.close();
    await cluster.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('T109 opening an older request restores its own recording and respects idle logout', async ({ page }) => {
  let dispose: (() => Promise<void>) | undefined;
  try {
    const f = await fixture({ after: (fn) => { dispose = fn; } });
    await f.approve(await f.prepare());
    const user = f.cluster.users.a;
    await page.goto(f.cluster.aUrl);
    await page.getByLabel('Username').fill(user.username);
    await page.getByLabel('Password').fill(user.password);
    await press(page, 'Sign in');
    const film = page.locator('.cs-film-stage');
    await expect(film.getByRole('heading')).toHaveText("Alex's camera");
    await page.getByLabel('Perspective label').fill('Second camera');
    await page.locator('input[type=file]').setInputFiles({
      name: 'second.mp4', mimeType: 'video/mp4', buffer: f.bytes,
    });
    await press(page, 'Add recording');
    await expect(film.getByRole('heading')).toHaveText('Second camera');
    await press(page, 'Show both sides');
    const stage = page.getByRole('dialog', { name: 'Both sides' });
    const seek = stage.getByRole('slider', { name: 'Shared time' });
    await expect(seek).toHaveValue('0');
    await press(page, 'Mute');
    await seek.press('ArrowRight');
    await expect(seek).toHaveValue('100');
    await press(page, 'Back to my video');
    await expect(film.getByRole('heading')).toHaveText("Alex's camera");
    await expect.poll(() => film.locator('video').evaluate((v: HTMLVideoElement) =>
      v.paused && v.muted && Math.round(v.currentTime * 1000))).toBe(4100);
    await press(page, 'Show both sides');
    await expect(seek).toHaveValue('100');
    await expect(button(page, 'Unmute')).toBeVisible();
    const renew = () => page.waitForResponse((r) =>
      r.url().endsWith('/playback') && r.request().postDataJSON().action === 'renew');
    const db = f.cluster.stores.a.db;
    db.prepare('UPDATE sessions SET idle_expires_at=?').run(new Date(f.clock() + 500).toISOString());
    expect((await renew()).status()).toBe(200);
    f.advance(500);
    await expect(page.getByLabel('Username')).toBeVisible({ timeout: 4500 });
    await expect(page.locator('video')).toHaveCount(0);
  } finally {
    await dispose?.();
  }
});

test('T109 delayed mobile decoder catches up without restarting the shared cut', async ({ page }) => {
  let dispose: (() => Promise<void>) | undefined;
  try {
    const f = await fixture({ after: (fn) => { dispose = fn; } });
    await f.approve(await f.prepare());
    const user = f.cluster.users.a;
    await page.goto(f.cluster.aUrl);
    await page.getByLabel('Username').fill(user.username);
    await page.getByLabel('Password').fill(user.password);
    await press(page, 'Sign in');
    await page.locator('#cs-req-instant').fill('7');
    await press(page, 'Show both sides');
    const dialog = page.getByRole('dialog', { name: 'Both sides' });
    const videos = dialog.locator('video');
    await expect(dialog.getByRole('slider', { name: 'Shared time' })).toBeVisible();
    // Reproduce a decoder which starts late on every play, including retries.
    await videos.nth(1).evaluate((video: HTMLVideoElement) => {
      const play = video.play.bind(video);
      video.play = async () => {
        video.dataset.starts = String(Number(video.dataset.starts ?? 0) + 1);
        await new Promise((resolve) => setTimeout(resolve, 180));
        return play();
      };
    });
    await button(page, 'Play').click();
    await expect.poll(() => videos.evaluateAll((nodes) => {
      const [a, b] = nodes as HTMLVideoElement[];
      return !!a && !!b && a.currentTime > 8 && !a.paused && !b.paused && b.muted &&
        a.playbackRate === 1 && b.playbackRate === 1 && Math.abs(a.currentTime - 4 - b.currentTime) <= 0.08;
    })).toBe(true);
    await expect(dialog.getByText('End of shared clip')).toBeVisible({ timeout: 8000 });
    await expect(videos.nth(1)).toHaveAttribute('data-starts', '1');
  } finally {
    await dispose?.();
  }
});

test('T109 stalled media expires separately from a late successful renewal', async ({ page }, info) => {
  test.setTimeout(48000);
  let dispose: (() => Promise<void>) | undefined;
  const unblock = Promise.withResolvers<void>();
  try {
    const f = await fixture({ after: (fn) => { dispose = fn; } });
    await f.approve(await f.prepare());
    const user = f.cluster.users.a;
    await page.goto(f.cluster.aUrl);
    await page.getByLabel('Username').fill(user.username);
    await page.getByLabel('Password').fill(user.password);
    await press(page, 'Sign in');
    const stops: Record<string, unknown>[] = [];
    await page.exposeFunction('observeStop', (record: Record<string, unknown>) => stops.push(record));
    await page.evaluate(() => {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntriesByName('countershot-playback-stop'))
          (window as Window & { observeStop: (detail: unknown) => void }).observeStop((entry as PerformanceMark).detail);
      }).observe({ type: 'mark' });
    });
    const stage = page.getByRole('dialog', { name: 'Both sides' });
    const open = button(page, 'Show both sides');
    const starts: string[] = [];
    page.on('request', (r) => {
      if (r.url().endsWith('/playback') && r.postDataJSON().action === 'start')
        starts.push(r.postDataJSON().playId);
    });
    await page.route('**/wishes/*/media', async (route) => {
      await unblock.promise;
      await route.abort().catch(() => {});
    });
    await open.click();
    await expect(stage.getByText('Lining up both views…')).toBeVisible();
    await expect(stage.getByRole('group', { name: 'Camera angle' })).toHaveCount(0);
    await expect(button(page, 'Back to my video')).toBeInViewport();
    await page.screenshot({ path: info.outputPath('waiting-video.png'), scale: 'css', animations: 'disabled' });
    await expect(page.getByText(/videos took too long/)).toBeVisible({ timeout: 14500 });
    await expect(stage).toHaveCount(0);
    await expect(open).toBeFocused();
    await expect.poll(() => stops[0]?.cause).toBe('buffering');
    await page.screenshot({ path: info.outputPath('waiting-retry.png'), scale: 'css' });
    unblock.resolve();
    await page.unrouteAll({ behavior: 'wait' });
    expect(starts).toHaveLength(1);
    await open.click();
    await press(page, 'Play');
    await expect(stage.getByText('Playing', { exact: true })).toBeVisible();
    await expect(stage.getByText('End of shared clip')).toBeVisible({ timeout: 8500 });
    await press(page, 'Replay');
    await expect(stage.getByText('Playing', { exact: true })).toBeVisible();
    // Hold the next real renewal after the browser has decoded its response.
    // Intercepting via route.fetch() can race cancellation, leaving the test
    // waiting for a response that Chrome has already discarded.
    const renewal = await page.evaluateHandle(() => {
      const release = Promise.withResolvers<void>();
      const gate = { status: 0, released: false, resume: () => release.resolve() };
      const send = window.fetch;
      window.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (!url.endsWith('/playback') || typeof init?.body !== 'string' ||
            JSON.parse(init.body).action !== 'renew') return send(input, init);
        window.fetch = send;
        const response = await send(input, init);
        const read = response.json.bind(response);
        response.json = async () => {
          const result = await read();
          gate.status = response.status;
          await release.promise;
          gate.released = true;
          return result;
        };
        return response;
      };
      return gate;
    });
    await expect.poll(() => renewal.evaluate(gate => gate.status), {
      timeout: 3000, intervals: [25, 50, 100], message: 'Decode the next real playback renewal',
    }).toBe(200);
    await expect(stage).toHaveCount(1);
    await expect(stage).toHaveCount(0, { timeout: 2000 });
    await expect.poll(() => stops[1]?.cause).toBe('deadline');
    await renewal.evaluate(gate => gate.resume());
    await expect.poll(() => renewal.evaluate(gate => gate.released)).toBe(true);
    await renewal.dispose();
    await expect(stage).toHaveCount(0);
    expect(stops).toHaveLength(2);
    for (const stop of stops)
      expect(Object.keys(stop).sort()).toEqual(['action', 'cause', 'phase', 'sinceRequestMs']);
    expect(await page.evaluate(() => performance.getEntriesByName('countershot-playback-stop'))).toEqual([]);
    await expect(page.getByText(/We couldn’t confirm access/)).toBeVisible();
    expect(starts).toHaveLength(2);
    await open.click();
    await press(page, 'Play');
    await expect(stage.getByText('Playing', { exact: true })).toBeVisible();
    expect(new Set(starts).size).toBe(3);
  } finally {
    unblock.resolve();
    try {
      await page.unrouteAll({ behavior: 'wait' });
      await page.close();
    } finally {
      await dispose?.();
    }
  }
});

test('T109 reopen an approved pair outside the cut, switch during playback and return to Alex', async ({
  page,
}, info) => {
  let dispose: (() => Promise<void>) | undefined;
  try {
    const f = await fixture({
      after: (fn) => {
        dispose = fn;
      },
    });
    await f.approve(await f.prepare());
    const user = f.cluster.users.a;
    const activate = async (name: string) => {
      const control = button(page, name);
      if (info.project.use.hasTouch) await control.tap();
      else await control.press('Enter');
    };
    await page.goto(f.cluster.aUrl);
    await page.getByLabel('Username').fill(user.username);
    await page.getByLabel('Password').fill(user.password);
    await activate('Sign in');
    await page.locator('#cs-req-instant').fill('10');
    await expect
      .poll(() => page.locator('.cs-film-stage video').evaluate((v: HTMLVideoElement) => v.currentTime))
      .toBe(10);
    await activate('Show both sides');
    const stage = page.getByRole('dialog', { name: 'Both sides' });
    const seek = stage.getByRole('slider', { name: 'Shared time' });
    await expect(seek).toHaveValue('0');
    await activate('Mute');
    await activate('Play');
    await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(150);
    await activate('Jo');
    await expect(button(page, 'Jo')).toHaveAttribute('aria-pressed', 'true');
    const before = Number(await seek.inputValue());
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(before + 200);
    await activate('Both');
    await activate('Pause');
    await expect(stage.getByText('Paused', { exact: true })).toBeVisible();
    await seek.press('End');
    await expect
      .poll(() =>
        stage
          .locator('video')
          .evaluateAll((nodes) => nodes.map((n) => Math.round((n as HTMLVideoElement).currentTime * 1000))),
      )
      .toEqual([9999, 5999]);
    await activate('Replay');
    await expect.poll(async () => Number(await seek.inputValue())).toBeLessThan(1500);
    await expect(stage.getByText('Playing', { exact: true })).toBeVisible();
    await activate('Back to my video');
    await expect(stage).toHaveCount(0);
    await expect(button(page, 'Show both sides')).toBeFocused();
    await expect
      .poll(() =>
        page
          .locator('.cs-film-stage video')
          .evaluate((v: HTMLVideoElement) => v.paused && v.muted && v.currentTime >= 4 && v.currentTime < 10),
      )
      .toBe(true);
    await activate('Show both sides');
    await expect(button(page, 'Play')).toBeVisible();
    await f.a('session', 'DELETE');
    // The fixture has its own session. Ending it must leave this browser's approval intact.
    await activate('Play');
    await expect(stage.getByText('Playing', { exact: true })).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    await expect(stage.locator('video[src]')).toHaveCount(1);
    await expect(button(page, 'How we found this')).toHaveCount(0);
    const { release } = await (await page.request.get(f.cluster.aUrl + '/api/' + f.wish)).json();
    expect((await f.b('grants/' + release.grantAlias, 'DELETE', undefined, 1)).status).toBe(204);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await expect(stage).toHaveCount(0, { timeout: 2000 });
    await expect(page.getByLabel('Shared view from Jo')).toHaveCount(0);
    await expect(button(page, 'Show both sides')).toHaveCount(0);
  } finally {
    // Stop the restored tab's polls and media connections before waiting for
    // the fixture's HTTP listeners to drain. Keep both playback deadlines.
    try {
      await page.close();
    } finally {
      await dispose?.();
    }
  }
});

test('US3 no invite, automatic Box discovery, private questions, narrowing and disconnection', async ({ page }, info) => {
  const real = process.env.COUNTERSHOT_VERIFY_MODELS === '1';
  test.setTimeout(real ? 240000 : 105000);
  const box = exportBox();
  const original = box.config.request;
  const folder = (id: string, name: string, parent = '0') => ({
    id, name, type: 'folder', parent: { id: parent }, owned_by: { id: '101' },
    item_status: 'active', is_externally_owned: false,
  });
  const files = new Map<string, Buffer>();
  const movie = async (id: string, parent: string, name: 'room-01' | 'seat-01' | 'room-02') => {
    const { buffer } = await clearedUpload(name);
    files.set(id, buffer);
    return { ...folder(id, name + '.mp4', parent), type: 'file', file_version: { id: id + '1' },
      size: buffer.length, sha1: createHash('sha1').update(buffer).digest('hex') };
  };
  const entries = [
    folder('11', 'Workshop'), folder('12', 'Table'), folder('13', 'Outtakes', '11'),
    await movie('21', '11', 'room-01'), await movie('22', '12', 'seat-01'), await movie('23', '13', 'room-02'),
    { ...folder('15', 'Shared with me'), owned_by: { id: '404' } },
  ];
  const downloads: string[] = [];
  let denied = true;
  let offline = false;
  box.config.request = async (input, init) => {
    const url = new URL(String(input));
    const match = url.pathname.match(/^\/2\.0\/(?:folders|files)\/(\d+)(?:\/(items|content))?$/);
    if (!match) return original(input, init);
    expect(init?.method).toBe('GET');
    if (offline) return new Response(null, { status: 401 });
    const id = match[1]!;
    if (match[2] === 'items')
      return Response.json({ entries: entries.filter(e => e.parent.id === id), next_marker: null });
    if (match[2] === 'content') {
      expect(url.searchParams.get('version')).toBe(id + '1');
      downloads.push(id);
      if (denied) return new Response(null, { status: 403 });
      return new Response(Buffer.from(files.get(id)!));
    }
    return Response.json(entries.find(e => e.id === id));
  };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-journey-'));
  const server = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('No server');
  const origin = 'http://127.0.0.1:' + address.port;
  let plans = 0;
  const workspace = createWorkspaces(root, origin, undefined, undefined, box.config, {
    ...testPlanner,
    async relay(input, signal) {
      plans++;
      expect(Object.keys(input).sort()).toEqual(['intent', 'variation']);
      return testPlanner.relay!(input, signal);
    },
  });
  server.on('request', workspace.app);
  const action = (name: string) => button(page, name).click();
  const visit = async (name: string) => {
    if (info.project.use.isMobile) await action('Menu');
    await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: new RegExp('^' + name) }).click();
  };
  const capture = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const modal = await page.getByRole('dialog').count();
    await page.screenshot({ path: info.outputPath(name + '.png'), fullPage: !modal, scale: 'css', animations: 'disabled' });
  };
  const count = (n: number) => expect(page.locator('.cs-recording-item')).toHaveCount(n, { timeout: 20000 });
  const reveal = page.getByRole('region', { name: 'Automatic matches' }).getByRole('button', { name: /Show both sides/ });
  try {
    await page.route('https://account.box.com/**', async route => {
      const url = new URL(route.request().url());
      const callback = new URL(url.searchParams.get('redirect_uri')!);
      expect(callback.href).toBe(origin + '/api/box/callback');
      expect(url.searchParams.get('scope')).toBe('root_readonly');
      callback.searchParams.set('state', url.searchParams.get('state')!);
      callback.searchParams.set('code', 'disposable');
      await route.fulfill({ status: 303, headers: { location: callback.href } });
    });
    await page.goto(origin);
    await page.getByRole('link', { name: 'Create account' }).last().click();
    await page.getByLabel('Your name').fill('Lee');
    await page.getByLabel('Username').fill('lee');
    await page.getByLabel('Password', { exact: true }).fill(randomUUID());
    await action('Create account');
    await action('Add my videos');
    await skipFirstTour(page);
    await expect(button(page, 'Connect Box')).toBeVisible();
    await count(0);
    await visit('Discoveries');
    await expect(button(page, 'Turn on private discovery')).toBeVisible();
    await capture('empty');
    await action('Turn on private discovery');
    await page.getByRole('link', { name: 'Open library', exact: true }).click();
    await action('Connect Box');
    await expect(page.getByRole('dialog')).toContainText('read files across your account');
    await action('Continue to Box');
    await page.getByLabel('Workshop', { exact: true }).check();
    await expect(page.getByText('Shared with me', { exact: true })).toHaveCount(0);
    await action('Open Workshop');
    await page.getByLabel('Outtakes', { exact: true }).uncheck();
    await action('Back to parent folder');
    await page.getByLabel('Table', { exact: true }).check();
    await expect(page.getByText(/2 folders selected.*1 exclusion/)).toBeVisible();
    await capture('selection');
    await action('Add to library');
    await expect(page.getByText(/Box blocked a download/)).toBeVisible({ timeout: 15000 });
    await count(0);
    expect(downloads.splice(0)).toEqual(['21']);
    await action('Manage');
    await expect(page.getByRole('dialog')).toContainText('refused a download');
    await capture('download-denied');
    denied = false;
    await action('Check now');
    await count(2);
    expect(downloads).toEqual(['21', '22']);
    await visit('Discoveries');
    await expect(reveal).toHaveCount(1, { timeout: 25000 });
    expect(plans).toBe(0);
    await expect(reveal).toContainText('room-01');
    await expect(reveal).toContainText('seat-01');
    await expect(reveal).toBeInViewport();
    await expect.poll(() => page.locator('.discovery-layout video').evaluateAll(videos =>
      videos.every(video => (video as HTMLVideoElement).readyState >= 2))).toBe(true);
    await capture('found');
    await reveal.press('Enter');
    const stage = page.getByRole('dialog', { name: 'Both sides' });
    await expect(stage.getByText('Playing', { exact: true })).toBeVisible();
    await expect.poll(() => stage.locator('video').evaluateAll(videos =>
      videos.filter(v => !(v as HTMLVideoElement).paused && !(v as HTMLVideoElement).muted).length)).toBe(1);
    await action('How we found this');
    await expect(page.getByRole('dialog', { name: 'How we found this' })).toContainText('matching sound cues');
    await capture('evidence');
    await page.keyboard.press('Escape');
    await expect(button(page, 'How we found this')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(reveal).toBeFocused();
    await action('Turn off private discovery');
    await action('Keep discovery on');
    await expect(reveal).toBeVisible();
    await visit('Wishes');
    await expect(page.getByRole('heading', { name: 'Still looking for a moment?' })).toBeVisible();
    await visit('Discoveries');
    const mark = page.getByRole('slider', { name: 'Mark an instant' });
    if (real) {
      await action('Find a moment with words');
      for (const mode of [/Whisper/, /YAMNet/, /CLIP/]) await page.getByLabel(mode).check();
      await capture('consent');
      await action('Save choices');
      const query = page.getByRole('searchbox', { name: 'What do you remember?' });
      await expect(query).toBeVisible({ timeout: 120000 });
      for (const [prompt, result, shot] of [
        ['When did they mention the dolphin?', /Possibly.*dolphin/i, 'speech'],
        ['When did everyone chuckle?', /Sounds like.*Laughter/i, 'sound'],
        ['People sitting around a meeting table', /Similar nearby frames/, 'picture'],
        ['When did someone draw on the whiteboard?', /No clear result/, 'absent-action'],
        ['A ringing doorbell', /No clear result/, 'absent'],
      ] as const) {
        await query.fill(prompt);
        await action('Find moments');
        await expect(page.getByText(result).first()).toBeVisible({ timeout: 30000 });
        await capture(shot);
        if (shot === 'speech') {
          await page.locator('.memory-hit').filter({ hasText: 'room-01' }).click();
          await expect(mark).toHaveValue('7750');
          await mark.press('ArrowRight');
          await expect(mark).toHaveValue('7850');
        }
      }
      await expect(page.locator('.memory-hit')).toHaveCount(0);
      await action('Search settings');
      await action('Turn off and erase search data');
      await expect(query).toHaveCount(0);
      await expect(reveal).toHaveCount(1);
      expect(plans).toBe(0);
    }
    await visit('Library');
    await action('Manage');
    await page.getByLabel('All videos I own').check();
    await capture('box-scope');
    await action('Save selection');
    await expect(page.locator('.box-stats').filter({ hasText: /2 videos.*Checked/ })).toBeVisible({ timeout: 15000 });
    expect(downloads).toEqual(['21', '22']);
    offline = true;
    await action('Manage');
    await expect(page.getByRole('dialog', { name: 'Reconnect Box' })).toBeVisible({ timeout: 15000 });
    await count(0);
    offline = false;
    await capture('reconnect');
    await action('Continue to Box');
    await expect(page.getByLabel('All videos I own')).toBeChecked();
    await page.getByLabel('Selected folders').check();
    await page.getByLabel('Workshop', { exact: true }).check();
    await action('Save selection');
    await count(1);
    await visit('Discoveries');
    await expect(reveal).toHaveCount(0);
    await expect(mark).toHaveValue('10000');
    for (let n = 0; n < 10; n++) await mark.press('ArrowRight');
    await expect(mark).toHaveValue('11000');
    await action('Find another angle');
    await page.getByLabel('Name your wish (optional)').fill('Did another camera catch this answer?');
    await expect(button(page, 'Search my library')).toBeDisabled();
    await page.getByLabel(/Allow a third-party AI service/).check();
    await action('Search my library');
    await action('Keep looking');
    await expect(button(page, 'Cancel wish')).toBeVisible();
    expect(plans).toBe(1);
    await expect(page).toHaveURL(/#wishes$/);
    await page.reload();
    await expect(button(page, 'Cancel wish')).toBeVisible();
    await expect(page.getByText('Did another camera catch this answer?', { exact: true })).toBeVisible();
    await capture('waiting');
    await visit('Library');
    await action('Manage');
    await action('Disconnect');
    await action('Disconnect Box');
    await count(0);
    await expect(button(page, 'Connect Box')).toBeVisible();
    await visit('Wishes');
    await expect(page.getByRole('heading', { name: 'Still looking for a moment?' })).toBeVisible();
  } finally {
    await page.close();
    server.closeAllConnections();
    server.close();
    await workspace.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});
