import { skipFirstTour, freshVisitor, switchRole } from '../support/discovery.js';
import { expect, test, type Page } from '@playwright/test';
import { createServer } from 'node:http';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createWorkspaces } from '../../server/workspaces.js';
import { startDevDemo } from '../../scripts/dev-demo.js';
import { demoApplication } from '../../server/demo/service.js';
import { fakeIndex } from '../support/pinecone.js';
import { testFolder } from '../support/demo-box.js';
import { testPlanner } from '../support/workspace-planner.js';

async function navigate(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  if (await menu.isVisible()) await menu.click();
  const link = page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: new RegExp('^' + name) });
  await link.click();
  await expect(page.locator('#workspace-navigation a[aria-current=page]')).toContainText(name);
}

test('plain visitor URLs, previews, queries, hashes and reloads never allocate a slot', async ({ page }, info) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-no-alloc-'));
  const demo = await startDevDemo(root, 'http://127.0.0.1:4100', 1);
  const starts: string[] = [];
  const forbidden: string[] = [];
  const requestBodies: unknown[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.pathname === '/api/demo/start') {
      starts.push(r.method() + ' ' + page.url());
      requestBodies.push(r.postDataJSON());
    }
    if (url.pathname === '/demo-status' || /\/api\/(solo|wishes|events|demo\/add)/.test(url.pathname))
      forbidden.push(url.pathname);
  });
  try {
    for (const suffix of ['/', '/?ref=preview&start=1', '/#sample', '/#wishes', '/#reveal', '/#events/%ZZ', '/#invalid-route']) {
      await page.goto(demo.origin + suffix);
      const cta = page.getByRole('button', { name: 'Try Countershot' }).first();
      await expect(cta).toBeEnabled();
      await expect(page.locator('body')).toContainText(/no sign-up|no account/i);
      await expect(page.locator('body')).not.toContainText('Opening the shared sample');
      expect(starts).toEqual([]);
      expect(forbidden).toEqual([]);
    }
    await page.goto(demo.origin + '/');
    await expect(page.getByRole('button', { name: 'Try Countershot' }).first()).toBeEnabled();
    await page.evaluate(() => document.fonts.ready);
    await page.locator('.cover-art img').evaluateAll((imgs) =>
      Promise.all(imgs.map((img) => (img as HTMLImageElement).decode())),
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath('sprite-landing.jpg'), scale: 'css', animations: 'disabled' });
    await expect(page.locator('.cover-copy')).toContainText('Your video agent finds other angles by sound and keeps looking while you’re away.');
    const width = () => page.locator('.reaction-shot').evaluate(el => el.getBoundingClientRect().width);
    const original = await width();
    await page.evaluate(() => window.scrollTo(0, innerHeight * .67));
    await expect.poll(width).toBeGreaterThan(original * 1.2);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(width).toBeCloseTo(original);
    await page.getByRole('button', { name: 'Scroll to explore' }).press('Enter');
    await expect(page.locator('.both-sides')).toBeFocused();
    await expect(page.locator('.angle-note')).toHaveCSS('opacity', '0');
    await expect(page.locator('.both-sides h2')).toHaveCSS('opacity', '1');
    const capture = (name: string) => page.screenshot({ path: info.outputPath(name + '.jpg'), scale: 'css' });
    await capture('sprite-split');
    await page.locator('.chapters section').last().scrollIntoViewIfNeeded();
    await page.locator('.film-pair img').evaluateAll(imgs =>
      Promise.all(imgs.map(img => (img as HTMLImageElement).decode())));
    await capture('sprite-countdown');
    const watch = page.locator('.chapters').getByRole('link', { name: 'Watch example' });
    await watch.press('Enter');
    const preview = page.getByRole('dialog', { name: 'Watch example' });
    await expect(preview.locator('video')).toHaveCount(2);
    await preview.getByRole('button', { name: 'Play example' }).click();
    await expect.poll(() => preview.locator('video').evaluateAll(videos =>
      videos.every(v => (v as HTMLVideoElement).readyState >= 2 && !(v as HTMLVideoElement).paused))).toBe(true);
    await preview.getByRole('button', { name: 'Pause example' }).click();
    await capture('sprite-example');
    await page.keyboard.press('Escape');
    await expect(watch).toBeFocused();
    await page.locator('.late-shot').scrollIntoViewIfNeeded();
    await page.locator('.late-prints img').evaluateAll(imgs =>
      Promise.all(imgs.map(img => (img as HTMLImageElement).decode())));
    await capture('sprite-scope');
    await page.locator('.last-shot').scrollIntoViewIfNeeded();
    await capture('sprite-footer');
    await page.getByRole('button', { name: 'Back to the start' }).press('Enter');
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Scroll to explore' }).click();
    await expect(page.locator('.still-pair')).toBeInViewport();
    await expect(page.locator('.cover-art')).toHaveCSS('position', 'relative');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (info.project.use.isMobile) {
      await page.setViewportSize({ width: 320, height: 700 });
      await page.evaluate(() => window.scrollTo(0, 0));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath('sprite-landing-320.jpg'), scale: 'css', animations: 'disabled' });
      await page.setViewportSize(info.project.use.viewport!);
    }
    await page.reload();
    await expect(page.getByRole('button', { name: 'Try Countershot' }).first()).toBeEnabled();
    expect(starts).toEqual([]);
    expect(forbidden).toEqual([]);
    expect(await page.context().cookies(demo.origin)).toEqual([]);

    // Explicit click on empty hash keeps the opening fast-start optimization.
    const t0 = Date.now();
    await page.getByRole('button', { name: 'Try Countershot' }).first().click();
    await expect(page.getByRole('heading', { name: 'The big reveal' })).toBeVisible({ timeout: 12000 });
    const controlsMs = Date.now() - t0;
    const video = page.getByLabel('Your recording, The parents');
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
    const frameMs = Date.now() - t0;
    console.log(info.project.name, 'Try->controls ms', controlsMs, 'Try->frame ms', frameMs);
    expect(starts).toHaveLength(1);
    expect(requestBodies[0]).toEqual({ opening: true });
    expect(forbidden).toEqual([]);

    // Returning visitor reloads directly into their visit with zero extra allocation.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'The big reveal' })).toBeVisible({ timeout: 12000 });
    await expect(page.getByRole('button', { name: 'Try Countershot' })).toHaveCount(0);
    expect(starts).toHaveLength(2);
    expect(requestBodies[1]).toEqual({ resume: true });
  } finally {
    await demo.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('unavailable visitor Sprite shows honest outage status and allows recovery check without allocating', async ({ page }) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-outage-'));
  const demo = await startDevDemo(root, 'http://127.0.0.1:4100', 1);
  let starts = 0;
  page.on('request', (r) => { if (r.url().endsWith('/api/demo/start')) starts++; });
  try {
    await page.route('**/health', (route) => route.fulfill({ status: 503, json: { demo: true } }));
    await page.goto(demo.origin);
    await expect(page.getByRole('button', { name: 'Try Countershot' }).first()).toBeDisabled();
    await expect(page.locator('#demo-sample-status')).toContainText('temporarily unavailable');
    await page.unroute('**/health');
    await page.route('**/ready', route => route.fulfill({
      status: 503, json: { ready: false, availability: 'limited' },
    }), { times: 1 });
    await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.locator('#demo-sample-status')).toContainText('New visits are paused');
    await expect(page.getByRole('button', { name: 'Try Countershot' }).first()).toBeDisabled();
    await page.getByRole('button', { name: 'Check again' }).click();
    await expect(page.getByRole('button', { name: 'Try Countershot' }).first()).toBeEnabled();
    await expect(page.getByRole('link', { name: 'Sign in' }).first()).toHaveAttribute('href', 'http://127.0.0.1:4100/login');
    await expect(page.getByRole('link', { name: 'Get my own Sprite' }).first()).toHaveAttribute('href', 'http://127.0.0.1:4100/signup');
    expect(starts).toBe(0);
  } finally {
    await demo.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('slow sample admission has a deadline and waits for an explicit retry', async ({ page }) => {
  const app = express();
  let starts = 0;
  app.get('/health', (_req, res) => res.json({ demo: true }));
  app.get('/ready', (_req, res) => res.status(503).json({ ready: false, availability: 'available' }));
  app.get('/api/demo/resume', (_req, res) => res.json({ active: false }));
  app.post('/api/demo/start', (_req, res) => {
    if (++starts === 1) return;
    res.status(500).json({ code: 'internal', message: 'Internal failure', action: 'Inspect server diagnostics.' });
  });
  app.use(express.static(path.resolve('dist/web-demo')));
  const server = createServer(app);
  try {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('No address');
    await page.clock.install();
    await page.goto('http://127.0.0.1:' + address.port);
    const startBtn = page.getByRole('button', { name: 'Try Countershot' }).first();
    await expect(startBtn).toBeEnabled();
    expect(starts).toBe(0);
    await startBtn.click();
    await expect.poll(() => starts).toBe(1);
    await page.clock.fastForward(8100);
    const status = page.getByRole('status');
    await expect(status).toContainText('taking longer');
    await page.clock.fastForward(40000);
    await expect(status).toContainText('didn’t hear back');
    await page.clock.fastForward(60000);
    expect(starts).toBe(1);
    await page.getByRole('button', { name: 'Try again' }).press('Enter');
    await expect(status).toContainText('Try again in a few minutes');
    await expect(status).not.toContainText('diagnostics');
    expect(starts).toBe(2);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('refused sample preparation closes the countdown without another admission', async ({ page }) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-opening-'));
  const demo = await startDevDemo(root, 'http://127.0.0.1:4100', 1);
  const release = Promise.withResolvers<void>();
  let admissions = 0;
  page.on('request', r => { if (r.url().endsWith('/api/demo/start')) admissions++; });
  try {
    await page.route('**/api/demo/session', async route => {
      await release.promise;
      await route.fulfill({ status: 401, json: { code: 'unauthorized', message: 'Expired', action: 'Retry' } });
    });
    await page.goto(demo.origin);
    await page.getByRole('button', { name: 'Try Countershot' }).first().click();
    await expect(page.getByLabel('Your recording, The parents')).toBeVisible();
    release.resolve();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page.locator('video')).toHaveCount(0);
    expect(admissions).toBe(1);
  } finally {
    release.resolve();
    await demo.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('reset waits for a verified empty space and resumes after status interruptions', async ({ page }, info) => {
  test.setTimeout(55000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-reset-'));
  const server = createServer();
  const { index } = fakeIndex();
  const verify = index.checkInventory.bind(index);
  const cleanup = Promise.withResolvers<void>();
  let hold = false;
  index.checkInventory = async (...args) => {
    if (hold) await cleanup.promise;
    return verify(...args);
  };
  let demo: Awaited<ReturnType<typeof demoApplication>> | undefined;
  try {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('No address');
    const origin = 'http://127.0.0.1:' + address.port;
    demo = await demoApplication(
      path.join(root, 'demo'), origin,
      { boxes: [testFolder().box], index },
      Date.now() + 3600000, Date.now, undefined, testPlanner,
    );
    server.on('request', demo.app);
    const admissions: number[] = [];
    page.on('response', (reply) => {
      if (reply.url().endsWith('/api/demo/start')) admissions.push(reply.status());
    });
    await page.goto(origin);
    const script = await page.locator('script[src]').first().evaluate((el: HTMLScriptElement) => el.src);
    const asset = (encoding: string) => fetch(script, { headers: { 'accept-encoding': encoding } });
    const [compressed, plain] = await Promise.all([asset('br'), asset('identity')]);
    expect(compressed.headers.get('content-encoding')).toBe('br');
    expect(compressed.headers.get('vary')).toContain('Accept-Encoding');
    expect(plain.headers.get('content-encoding')).toBeNull();
    expect(Number(compressed.headers.get('content-length'))).toBeLessThan(Number(plain.headers.get('content-length')));
    expect(await compressed.text()).toBe(await plain.text());
    await page.getByRole('button', { name: 'Try Countershot' }).first().click();
    const title = page.getByRole('heading', { name: 'The big reveal' });
    await expect(title).toBeVisible({ timeout: 12000 });
    await expect(page.locator('.cs-tour')).toHaveCount(0);
    const previous = demo.slots.active()[0]!.generation;
    const reset = page.getByRole('button', { name: 'Reset sample' });
    await reset.first().click();
    hold = true;
    await reset.last().click();
    const waiting = page.getByText(/We’ll check again automatically/);
    await expect(waiting).toBeVisible();
    expect(demo.slots.active()).toHaveLength(0);
    await page.screenshot({ path: info.outputPath('reset-wait.png'), scale: 'css' });
    await page.route('**/api/demo/status', (route) => route.fulfill({ status: 502 }), { times: 2 });
    cleanup.resolve();
    await expect(title).toBeVisible({ timeout: 22000 });
    await expect(page.locator('.sample-brief')).toBeVisible();
    await expect(page.locator('.cs-tour')).toHaveCount(0);
    expect(admissions).toEqual([200, 503, 200]);
    expect(demo.slots.active()[0]!.generation).not.toBe(previous);
    await expect(page.getByRole('button', { name: 'Reload' })).toHaveCount(0);
    const delayed = page.getByText(/Updates are delayed/);
    await expect(delayed).toBeVisible({ timeout: 12000 });
    await page.screenshot({ path: info.outputPath('reset-return.png'), scale: 'css' });
    await expect(delayed).toHaveCount(0, { timeout: 8000 });

    // Ending must not allocate another visit or run its two prepared plans.
    await reset.first().click();
    const end = page.getByRole('button', { name: 'End visit', exact: true });
    await expect(end).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath('end-visit.png'), scale: 'css' });
    await end.press('Enter');
    const landing = page.getByRole('button', { name: 'Try Countershot' }).first();
    await expect(landing).toBeVisible();
    await expect.poll(() => demo!.slots.active().length).toBe(0);
    await page.reload();
    await expect(landing).toBeVisible();
    expect(await page.context().cookies(origin)).toEqual([]);
    expect(admissions).toEqual([200, 503, 200]);
  } finally {
    cleanup.resolve();
    server.closeAllConnections();
    server.close();
    await demo?.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('Try Countershot opens a separate populated visit and resumes without passing owner state', async ({
  page, browser,
}, info) => {
  test.setTimeout(80000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-entry-'));
  const front = createServer();
  await new Promise<void>((resolve) => front.listen(0, '127.0.0.1', resolve));
  const addr = front.address();
  if (!addr || typeof addr === 'string') throw Error('No address');
  const ownerOrigin = 'http://127.0.0.1:' + addr.port;
  let app: ReturnType<typeof createWorkspaces> | undefined;
  let demo: Awaited<ReturnType<typeof startDevDemo>> | undefined;
  try {
    demo = await startDevDemo(root, ownerOrigin, 1);
    const sampleOrigin = demo.origin;
    let partnerCalls=0;
    const forbidden = async () => { partnerCalls++; throw Error('Unexpected partner call'); };
    page.context().on('request',r=>{
      if (/countershot-account-adapter|api\.(deepgram|workos)\.com|\/api\/(authkit|solo\/memory\/speech)/.test(r.url())) partnerCalls++;
    });
    app = createWorkspaces(
      path.join(root, 'owner'),
      ownerOrigin,
      undefined,
      undefined,
      undefined,
      testPlanner,
      sampleOrigin,undefined,undefined,{
        speech:{key:'unit',seconds:30,send:forbidden},
        auth:{client:'client_test',key:'unit',callback:ownerOrigin+'/auth/workos/callback',send:forbidden},
        audit:{key:'unit',organization:'org_test',send:forbidden},
      },
    );
    front.on('request', app.app);
    await page.route('**/demo-status', (route) => route.abort());
    await page.goto(ownerOrigin);
    await expect(page.locator('.cover-copy')).toContainText('Your video agent finds other angles by sound and keeps looking while you’re away.');
    await expect(page.locator('.late-shot')).toContainText('check new recordings while you’re away');
    await expect(page.locator('.cover video')).toHaveCount(0);
    await expect(page.locator('.cover').getByRole('status')).toContainText('sample is unavailable');
    await expect(page.getByRole('link', { name: 'Try Countershot' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Try Countershot' })).toBeDisabled();
    await page.unroute('**/demo-status');
    await page.route('**/demo-status', route => route.fulfill({ json: { availability: 'unavailable' } }), { times: 1 });
    await page.getByRole('button', { name: 'Check again' }).click();
    const signup = page.locator('.cover').getByRole('link', { name: 'Get my own Sprite' });
    await expect(signup).toHaveAttribute('href', '/signup');
    const entry = page.getByRole('link', { name: 'Try Countershot' });
    await expect(entry).toBeInViewport();
    await expect(entry).toHaveAttribute('href', sampleOrigin + '/#sample');
    await expect(entry).toHaveAttribute('rel', 'noreferrer');
    await expect(page.locator('.sample-note')).toContainText('No sign-up or uploads needed');
    await entry.press('Enter');
    const openSample = page.getByRole('button', { name: 'Try Countershot' });
    await expect(openSample).toBeFocused({ timeout: 12000 });
    await expect(openSample).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'The big reveal' })).toBeVisible({ timeout: 12000 });
    expect(new URL(page.url()).origin).toBe(sampleOrigin);
    expect(await page.evaluate(() => document.referrer)).toBe('');
    const guide = page.getByRole('button', { name: 'Show me how' });
    const tour = page.locator('.cs-tour');
    await expect(tour).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Play the countdown' })).toBeInViewport();
    await guide.press('Enter');
    await expect(tour).toContainText('Watch the parents');
    await expect(tour).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.cs-matte.driver-active-element')).toBeVisible();
    await page.screenshot({ path: info.outputPath('first-tour.png'), scale: 'css' });
    // On wide screens Driver places this card to the left of the marker.
    const viewport = page.viewportSize();
    if (viewport && !info.project.use.isMobile) await page.setViewportSize({ width: 1536, height: 864 });
    await tour.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(tour).toContainText('Use the red mark');
    expect(await tour.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    await tour.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(tour.getByRole('button', { name: 'Skip tour' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(guide).toBeFocused();
    if (viewport && !info.project.use.isMobile) await page.setViewportSize(viewport);
    await page.reload();
    await expect(page.locator('.sample-brief')).toBeVisible();
    await expect(tour).toHaveCount(0);
    await expect(page.getByText('Local test Alex')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Explore Alex’s home' })).toBeVisible();
    await expect(page.locator('#workspace-navigation [role=group]')).toHaveCount(2);
    await expect(page.locator('#workspace-navigation a > span')).toHaveText(['Home', 'Library', 'Discoveries', 'Wishes', 'Events', 'Inbox']);
    await expect(page.locator('#workspace-navigation a[href="#account"]')).toHaveCount(0);
    const continuation = page.getByRole('link', { name: 'Meet Alex’s agent' });
    await expect(continuation).toHaveCount(0);
    await expect(page.locator('video')).toHaveCount(1);
    await expect(page.getByLabel('Your recording, The parents')).toBeVisible();
    const pin = page.getByRole('slider', { name: 'Mark an instant' });
    await expect(pin).toHaveValue('6300');
    await expect(page.getByRole('heading', { name: 'Who jumped at the pop?' })).toBeVisible();
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await expect(page.getByLabel('Your recording, The parents')).toHaveJSProperty('paused', true);
    await expect(page.getByRole('button', { name: 'Play the countdown' })).toBeInViewport();
    await guide.click();
    await tour.getByRole('button', { name: 'Next', exact: true }).click();
    await tour.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(tour).toContainText('Search Alex’s videos');
    await tour.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(guide).toBeFocused();
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await page.getByRole('button', { name: 'Play the countdown' }).press('Enter');
    const board = page.getByLabel('Your recording, The parents');
    await expect.poll(() => board.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(2.2);
    await expect(board).toHaveJSProperty('muted', false);
    await expect(pin).toHaveValue('6300');
    await pin.press('ArrowRight');
    await page.getByRole('button', { name: 'Return to pop' }).click();
    await expect(pin).toHaveValue('6300');
    await pin.press('ArrowRight');
    const question = page.getByLabel('Your question');
    await expect(question).toHaveValue('Who jumped at the pop?');
    await question.fill('Who jumped up when the balloon popped?');
    const find = page.getByRole('button', { name: 'Search my library' });
    // A cold visit builds six sound indexes before the consent gate renders.
    await expect(find).toBeVisible({ timeout: 30000 });
    await expect(find).toBeDisabled();
    await page.getByRole('checkbox', { name: /Allow a third-party AI service/ }).check();
    const query = page.waitForRequest('**/api/solo/search');
    await find.click();
    expect((await query).postDataJSON()).toMatchObject({
      question: 'Who jumped up when the balloon popped?', instantMs: 6400,
    });
    const show = page.getByRole('button', { name: 'Show both sides' });
    await expect(show).toBeVisible();
    await expect(page.locator('video')).toHaveCount(1);
    const proof = page.getByRole('button', { name: 'How the search worked' });
    await proof.press('Enter');
    await expect(page.getByRole('dialog', { name: 'How the search worked' })).toContainText('sound landmarks');
    await page.keyboard.press('Escape');
    await expect(proof).toBeFocused();
    await show.press('Enter');
    const reveal = page.getByRole('dialog', { name: 'Both sides' });
    await expect(reveal.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await expect(continuation).toHaveCount(0);
    await expect.poll(() => reveal.locator('video').evaluateAll((videos) =>
      videos.map((v) => (v as HTMLVideoElement).paused))).toEqual([false, false]);
    await expect(reveal.locator('.cs-shared-caption')).toContainText(/Five|Four|Three/, { timeout: 5000 });
    await expect(reveal.locator('figcaption').filter({ hasText: 'The family' })).toBeVisible();
    await reveal.getByRole('button', { name: 'The family', exact: true }).click();
    await reveal.getByRole('button', { name: 'Both', exact: true }).click();
    await reveal.getByRole('button', { name: 'Mute', exact: true }).click();
    await reveal.getByRole('button', { name: 'Replay', exact: true }).click();
    await expect.poll(() => reveal.locator('video').evaluateAll(vs => vs.every(v => (v as HTMLVideoElement).muted))).toBe(true);
    await expect(reveal.getByText(/Balloon pops/)).toBeVisible({ timeout: 8000 });
    await expect(reveal.getByRole('link', { name: 'Meet Alex’s agent' })).toBeInViewport({ ratio: 1 });
    await expect(reveal.getByRole('heading', { name: 'What else did the cameras catch?' })).toBeVisible();
    if (info.project.use.isMobile) {
      const phone = page.viewportSize()!;
      await page.setViewportSize({ width: 360, height: 780 });
      await expect(continuation).toBeInViewport({ ratio: 1 });
      await expect(reveal.getByRole('button', { name: 'Replay' })).toBeInViewport({ ratio: 1 });
      await page.setViewportSize(phone);
    }
    await page.keyboard.press('Escape');
    await expect(show).toBeFocused();
    await expect(pin).toHaveValue('6400');
    await expect(continuation).toBeInViewport({ ratio: 1 });
    await show.press('Enter');
    await reveal.getByRole('button', { name: 'Jump to chosen moment' }).press('Enter');
    await expect(continuation).toBeVisible();
    await continuation.press('Enter');
    const agent = page.locator('.home-agent');
    await expect(agent).toContainText('Alex’s Countershot agent');
    await expect(agent).toContainText('Shared sample');
    await expect(agent).toContainText(/\d+ sound comparisons/);
    await expect(agent).not.toContainText(/verified|Manage agent/);
    await expect(agent.getByRole('link', { name: 'Get my own Sprite' })).toHaveAttribute('href', ownerOrigin + '/signup');
    const agentTour = page.getByRole('button', { name: 'Take a tour' });
    await agentTour.press('Enter');
    await expect(tour).toContainText('sample agent');
    await tour.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(tour).toContainText('Only Jo');
    await page.keyboard.press('Escape');
    await expect(agentTour).toBeFocused();
    await agentTour.click();
    await skipFirstTour(page);
    await page.getByRole('link', { name: /Open the wedding wish/ }).press('Enter');
    await expect(page.getByText(/Prepared sample wish/)).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Add recordings as Jo' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel wish' })).toHaveCount(1);
    await navigate(page, 'Home');
    await expect(page.getByRole('heading', { name: 'Hello, Alex' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Recent recordings' })).toBeVisible();
    await expect(page.locator('.home-strip button')).toHaveCount(6);
    await expect.poll(() => page.locator('.home-pair video').evaluateAll(videos =>
      videos.length === 2 && videos.every(video => (video as HTMLVideoElement).readyState >= 2))).toBe(true);
    await page.screenshot({ path: info.outputPath('home.png'), scale: 'css' });
    for (const width of info.project.use.isMobile ? [320, 390] : [768, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 390 ? 700 : 900 });
      await expect(agent.getByRole('link')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.home-wedding a')).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    if (viewport) await page.setViewportSize(viewport);
    await page.getByRole('link', { name: 'Open the big reveal' }).click();
    await expect(page.getByRole('heading', { name: 'The big reveal' })).toBeVisible();
    await page.getByRole('button', { name: 'Skip to search' }).press('Enter');
    await expect(question).toBeFocused();
    await expect(page.getByRole('checkbox', { name: /Allow a third-party AI service/ })).not.toBeChecked();
    await expect(find).toBeDisabled();
    await page.getByRole('button', { name: 'Dismiss agent suggestion' }).press('Enter');
    await expect(page.getByRole('heading', { name: 'The big reveal' })).toBeFocused();
    await expect(continuation).toHaveCount(0);
    await expect(page.getByText(/Footage & credits|Baby Vazquez|Raging Yoni-Hawk|Xuanami|Used with permission|AI-generated|Unsplash/i)).toHaveCount(0);
    await navigate(page, 'Library');
    await expect(page.getByRole('heading', { name: 'Alex’s library' })).toBeVisible();
    await expect(page.locator('.cs-recording-select')).toHaveCount(6);
    await expect(page.getByRole('button', { name: /Delete video|Manage access|Add recording/ })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('library.png'), scale: 'css' });
    const filter = page.getByRole('searchbox', { name: 'Search recordings' });
    await filter.fill('missing title');
    await expect(page.getByText('No recordings match that title.')).toBeVisible();
    await filter.fill('after the pop');
    await expect(page.locator('.cs-recording-select')).toHaveCount(1);
    await page.getByRole('button', { name: /After the pop/ }).click();
    await expect(page.getByLabel('Your recording, After the pop')).toBeVisible();
    const search = page.getByRole('button', { name: 'Find another angle', exact: true });
    await search.click();
    await page.getByRole('checkbox', { name: /Allow a third-party AI service/ }).check();
    await find.click();
    await expect(page.getByText(/too little distinct|No other angle yet|More than one timing/).first()).toBeVisible();
    await expect(page.locator('.solo-panel').getByRole('button', { name: 'Show both sides' })).toHaveCount(0);
    await navigate(page, 'Events');
    await page.getByRole('link', { name: /The first look/ }).click();
    await expect(page.getByRole('button', { name: 'Find the other angle' })).toBeDisabled();
    const initialSize = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: 700 });
    const enlarged = await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
    const wordmark = page.locator('.side-logo .cs-wordmark');
    await expect(wordmark).toBeVisible();
    expect(await wordmark.evaluate((element) => {
      const text = document.createRange();
      text.selectNodeContents(element.lastChild!);
      return text.getClientRects().length;
    })).toBe(1);
    await page.getByRole('button', { name: 'Adjust timing' }).press('Enter');
    const times = page.locator('#request-times input');
    await expect(times).toHaveCount(3);
    const boxes = await times.evaluateAll((inputs) =>
      inputs.map((input) => input.getBoundingClientRect().toJSON()),
    );
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i].top).toBeGreaterThanOrEqual(boxes[i - 1].bottom);
      expect(boxes[i].right).toBeLessThanOrEqual(320);
    }
    await page.getByRole('button', { name: 'Use automatic timing' }).click();
    await enlarged.evaluate((node) => node.remove());
    await page.setViewportSize(initialSize);
    const deadline = page.locator('.demo-expiry:visible time');
    await expect(deadline).toHaveCount(1);
    const expiry = await deadline.getAttribute('datetime');
    expect(expiry).toBeTruthy();
    await navigate(page, 'Discoveries');
    await expect(page.getByText(/Automatic discovery from a prepared/)).toBeVisible({ timeout: 12000 });
    await expect(page.getByRole('button', { name: 'Show both sides' })).toBeVisible({ timeout: 12000 });
    await expect(page.locator('.discovery-pair video')).toHaveCount(2);
    await expect(page.locator('canvas.cs-marker-range')).toBeVisible();
    await expect.poll(() => page.locator('canvas.cs-marker-range').evaluate((canvas: HTMLCanvasElement) =>
      canvas.getContext('2d')!.getImageData(canvas.width - 2, 1, 1, 1).data[3])).toBe(255);
    await expect.poll(() => page.locator('.discovery-pair video').evaluateAll(videos =>
      videos.every(video => (video as HTMLVideoElement).readyState >= 2))).toBe(true);
    await page.screenshot({ path: info.outputPath('discoveries.png'), fullPage: true, scale: 'css' });
    await page.setViewportSize({ width: 667, height: 375 });
    await page.getByRole('button', { name: 'Show both sides' }).click();
    const player = page.getByRole('dialog', { name: 'Both sides' });
    await expect(player.locator('video')).toHaveCount(2);
    await expect(player.getByRole('button', { name: 'Replay', exact: true })).toBeInViewport({ ratio: 1 });
    await expect(player.getByRole('button', { name: 'Jump to chosen moment' })).toBeInViewport({ ratio: 1 });
    await player.getByRole('button', { name: 'Back to my video' }).click();
    await page.setViewportSize(initialSize);
    await page.getByRole('button', { name: 'Counting together', exact: true }).click();
    const original = page.getByLabel('Your recording, Counting together');
    await expect.poll(() => original.evaluate((v: HTMLVideoElement) => v.currentTime)).toBe(10);
    const marker = page.getByRole('slider', { name: 'Mark an instant' });
    await marker.press('ArrowRight');
    await expect(marker).toHaveValue('10100');
    await search.press('Enter');
    await page.getByLabel('Name your wish (optional)').fill('Private draft');
    const consent = page.getByRole('checkbox', { name: /Allow a third-party AI service/ });
    await consent.check();
    await page.reload();
    await expect(marker).toHaveValue('10100');
    await expect.poll(() => original.evaluate((v: HTMLVideoElement) => v.currentTime)).toBe(10.1);
    await search.press('Enter');
    await expect(page.getByLabel('Name your wish (optional)')).toHaveValue('');
    await expect(consent).not.toBeChecked();
    const playhead = page.locator('.cs-marker-bar:visible .cs-marker-diamond');
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ forcedColors: 'active', colorScheme });
      await marker.focus();
      await expect(playhead).toBeVisible();
      const colors = await playhead.evaluate((element) => {
        const line = getComputedStyle(element);
        const head = getComputedStyle(element, '::before');
        return [line.backgroundColor, head.backgroundColor, line.outlineColor];
      });
      expect(colors[0]).toEqual(colors[1]);
      expect(colors[0]).not.toEqual(colors[2]);
    }
    await page.emulateMedia({ forcedColors: 'none', colorScheme: 'light' });
    const fresh = await page.context().newPage();
    await page.close();
    await fresh.goto(ownerOrigin);
    await fresh.getByRole('link', { name: 'Try Countershot' }).click();
    await expect(fresh.locator('.demo-expiry:visible time')).toHaveAttribute('datetime', expiry!);
    await navigate(fresh, 'Wishes');
    await expect(fresh.getByText(/How did he react when he turned around/).first()).toBeVisible();
    await navigate(fresh, 'Home');
    await navigate(fresh, 'Events');
    await fresh.getByRole('link', { name: /The first look/ }).click();
    const ids: string[] = [];
    await fresh.route('**/wishes', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const reply = await route.fetch();
      expect(reply.ok()).toBeTruthy();
      ids.push((await reply.json()).wishId);
      if (ids.length === 1) return route.abort('failed');
      return route.fulfill({ response: reply });
    });
    const permission = fresh.getByRole('checkbox', { name: /Allow a third-party AI service/ });
    const submit = fresh.getByRole('button', { name: 'Find the other angle' });
    await permission.check();
    await submit.click();
    await expect(fresh.getByText(/We couldn’t confirm your search/)).toBeVisible();
    await expect(permission).not.toBeChecked();
    await expect(submit).toBeDisabled();
    await permission.check();
    await submit.click();
    await expect(fresh.getByRole('button', { name: 'Keep looking' })).toBeVisible();
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBeTruthy();
    expect(ids[0]).toEqual(ids[1]);
    await expect(fresh.locator('.cs-sr-only[role="status"]')).toHaveText('No other angle yet');
    const switchRole = fresh.getByRole('button', { name: 'Switch to Jo' });
    let allowSave!: () => void;
    const saving = new Promise<void>(resolve => { allowSave = resolve; });
    await fresh.route('**/api/wishes/*/save', async route => {
      await saving;
      await route.continue();
    }, { times: 1 });
    const sent = fresh.waitForRequest('**/api/wishes/*/save');
    await fresh.getByRole('button', { name: 'Keep looking' }).click();
    await sent;
    try {
      await expect(switchRole).toBeDisabled({ timeout: 1500 });
    } finally {
      allowSave();
    }
    await expect(switchRole).toBeEnabled();
    // Both requests are already saved. A filter would leave the list unchanged.
    const wishes = fresh.getByRole('region', { name: 'The first look' });
    await expect(wishes.getByRole('button', { name: 'Cancel wish' })).toHaveCount(2);
    await expect(wishes.getByText('Did he kiss her hand?')).toBeVisible();
    await expect(wishes.getByText('How did he react when he turned around?')).toBeVisible();
    await expect(wishes.getByRole('button', { name: /Saved wishes/ })).toHaveCount(0);
    const reopens: string[] = [];
    fresh.on('request', r => {
      if (r.isNavigationRequest() || r.url().endsWith('/api/demo/start')) reopens.push(r.resourceType());
    });
    await switchRole.click();
    const addButtons = fresh.getByRole('button', { name: 'Add to Box' });
    await expect(addButtons).toHaveCount(2);
    expect(reopens).toEqual([]);
    await expect(fresh.getByText(/You’re Jo now/)).toContainText('Before the countdown');
    await expect(fresh.getByRole('article', { name: 'Before the countdown' }).getByRole('button')).toHaveClass(/\bcs-button--primary\b/);
    await expect(fresh.getByRole('article', { name: 'Garden camera' }).getByRole('button')).toHaveClass(/\bcs-button--secondary\b/);
    await expect(addButtons.nth(0)).toHaveClass(/\bcs-button--primary\b/);
    await expect(addButtons.nth(1)).toHaveClass(/\bcs-button--secondary\b/);
    await expect(addButtons.nth(1)).toBeEnabled();
    await fresh.screenshot({ path: info.outputPath('returned-visit.jpg'), scale: 'css', fullPage: true });
    let releaseInbox!: () => void;
    const held = new Promise<void>((resolve) => { releaseInbox = resolve; });
    await fresh.route('**/api/reviews', async (route) => {
      await held;
      await route.continue();
    }, { times: 1 });
    const menu = fresh.getByRole('button', { name: 'Menu', exact: true });
    if (await menu.isVisible()) await menu.click();
    await fresh.getByRole('link', { name: /^Inbox/ }).click();
    try {
      await expect(fresh.getByText('Checking for clips to review…')).toBeVisible();
      await expect(fresh.getByText('No new clips from Box to review.')).toHaveCount(0);
    } finally {
      releaseInbox();
    }
    await expect(fresh.getByText('No new clips from Box to review.')).toBeVisible();
    await expect(fresh.getByText('Local test Jo')).toBeVisible();
    await expect(fresh.getByText(/Review your clip/).first()).toBeVisible({ timeout: 12000 });
    const stranger = await freshVisitor(browser, ownerOrigin);
    try {
      await expect(stranger.page.getByText(/All sample spaces are in use/)).toBeVisible();
      await expect(stranger.page.getByRole('button', { name: 'Check again' })).toBeVisible();
      await expect(stranger.page.getByRole('banner').getByRole('link', { name: 'Sign in' })).toBeVisible();
      await stranger.page.locator('.cover').getByRole('link', { name: 'Watch example' }).click();
      await expect(stranger.page.getByRole('dialog')).toContainText('Watch the parents and the family in the same eight seconds');
      await stranger.page.keyboard.press('Escape');
      await stranger.page.goto(sampleOrigin);
      await expect(stranger.page.getByRole('button', { name: 'Try Countershot' }).first()).toBeDisabled();
      await expect(stranger.page.locator('#demo-sample-status')).toContainText(/All sample spaces are in use/);
      await expect(stranger.page.getByRole('button', { name: 'Check again' })).toBeVisible();
      await expect(stranger.page.getByRole('link', { name: 'Watch example' }).first()).toHaveAttribute('href', '#example');
      await expect(stranger.page.getByRole('link', { name: 'Sign in' }).first()).toHaveAttribute('href', ownerOrigin + '/login');
      await stranger.page.getByRole('link', { name: 'Sign in' }).first().click();
      await expect(stranger.page).toHaveURL(ownerOrigin + '/login');
      await stranger.page.goBack();
      await stranger.page.getByRole('link', { name: 'Get my own Sprite' }).first().click();
      await expect(stranger.page).toHaveURL(ownerOrigin + '/signup');
      await expect(stranger.page.getByLabel('Your name')).toBeVisible();
    } finally {
      await stranger.close();
    }
    await fresh.getByRole('link', { name: 'Back to Countershot' }).click();
    await expect(fresh).toHaveURL(ownerOrigin + '/');
    await fresh.locator('.cover').getByRole('link', { name: 'Get my own Sprite' }).click();
    await fresh.getByLabel('Your name').fill('Kai');
    await fresh.getByLabel('Username').fill('kai-today');
    await fresh.getByLabel('Password', { exact: true }).fill('private test account only');
    await fresh.getByRole('button', { name: 'Create account' }).click();
    await fresh.getByText('Add my videos', { exact: true }).click();
    await skipFirstTour(fresh);
    await expect(fresh.locator('#view-recordings')).toBeFocused();
    await expect(fresh.getByText('Choose videos', { exact: true })).toBeVisible();
    await expect(fresh.locator('.cs-recording-item')).toHaveCount(0);
    expect(
      await fresh
        .context()
        .cookies(ownerOrigin)
        .then((c) => c.some((x) => x.name.includes('countershot_demo'))),
    ).toBe(false);
    expect(
      await fresh
        .context()
        .cookies(sampleOrigin)
        .then((c) => c.some((x) => x.name.includes('cs_workspace'))),
    ).toBe(false);
    await fresh.close();
    expect(partnerCalls).toBe(0);
  } finally {
    front.closeAllConnections();
    front.close();
    await demo?.stop();
    await app?.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('the optional harder recording needs its own consent and keeps the original reveal', async ({ page }, info) => {
  test.setTimeout(60000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-challenge-'));
  const demo = await startDevDemo(root, 'http://127.0.0.1:4100', 1);
  const ready = Promise.withResolvers<void>();
  await page.route('**/api/demo/session', async route => {
    await ready.promise;
    await route.continue();
  });
  const requests: string[] = [];
  page.on('request', r => requests.push(new URL(r.url()).pathname));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const link = (name: string) => page.getByRole('link', { name, exact: true });
  const consent = page.getByRole('checkbox', { name: /Allow a third-party/ });
  const search = button('Search my library');
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(demo.origin);
    await page.getByRole('button', { name: 'Try Countershot' }).first().click();
    await expect(button('Play the countdown')).toBeVisible();
    await expect(page.getByLabel('Your recording, The parents')).toBeVisible();
    expect(requests.filter(p => p === '/api/demo/start')).toHaveLength(1);
    expect(requests.filter(p => p === '/api/demo/session')).toHaveLength(1);
    expect(requests).not.toContain('/api/solo');
    expect(requests).not.toContain('/api/events');
    const original = page.getByLabel('Your recording, The parents');
    await expect.poll(() => original.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
    await button('Skip to search').click();
    const mark = page.getByRole('slider', { name: 'Mark an instant' });
    await mark.press('ArrowRight');
    await page.getByLabel('Your question').fill('Who jumped first?');
    await expect(consent).not.toBeChecked();
    await expect(search).toHaveCount(0);
    await expect(page.getByText(/Preparing sound/)).toBeVisible();
    ready.resolve();
    await expect(search).toBeVisible({ timeout: 20000 });
    await expect(search).toBeDisabled();
    await expect(mark).toHaveValue('6400');
    await expect(page.getByLabel('Your question')).toHaveValue('Who jumped first?');
    await consent.check();
    await search.click();
    await expect(page.locator('.sample-found')).toContainText(/\d+ sound landmarks/);
    const starts: string[] = [];
    await page.route('**/api/solo/playback', async route => {
      const body = route.request().postDataJSON();
      if (body.action === 'start' && starts.push(body.playId) === 1) {
        await new Promise(resolve => setTimeout(resolve, 2500));
        return route.abort();
      }
      await route.continue();
    });
    await button('Show both sides').click();
    await button('Jump to chosen moment').click({ timeout: 12000 });
    expect(new Set(starts).size).toBe(2);
    const harder = link('Try a harder recording');
    await expect(harder).toBeVisible({ timeout: 10000 });
    await page.route('**/api/recordings/*/media*', route => route.abort());
    await harder.press('Enter');
    await expect(page.getByLabel('Your recording, After the pop')).toBeVisible();
    await expect(button('Retry video')).toBeVisible();
    await page.unroute('**/api/recordings/*/media*');
    await button('Retry video').click();
    await expect(button('Retry video')).toHaveCount(0);
    await expect(consent).not.toBeChecked();
    await expect(page.getByRole('slider', { name: 'Mark an instant' })).toHaveValue('4300');
    await expect(search).toBeDisabled();
    await expect(page.locator('.discovery-side video')).toHaveCount(0);
    expect(requests.filter(p => p === '/api/solo/search')).toHaveLength(1);
    await page.route('**/api/solo/search', route => route.abort(), { times: 1 });
    await consent.check();
    await search.click();
    await expect(page.locator('.solo-panel [role=alert]')).toBeVisible();
    await expect(page.locator('.solo-panel [role=alert]')).toContainText('Connection interrupted');
    await expect(button('Show both sides')).toHaveCount(0);
    await expect(consent).not.toBeChecked();
    await page.route('**/api/solo/search', route => route.fulfill({
      status: 503, json: { code: 'service_unavailable', message: 'The search agent is unavailable.',
        action: 'No comparison ran. Try again later.' },
    }), { times: 1 });
    await consent.check();
    await search.click();
    await expect(page.locator('.solo-panel [role=alert]')).toContainText('No comparison ran');
    await expect(button('Show both sides')).toHaveCount(0);
    await expect(consent).not.toBeChecked();
    await consent.check();
    const response = page.waitForResponse('**/api/solo/search');
    await search.dblclick();
    const checked = await response;
    expect(checked.request().postDataJSON()).toMatchObject({ instantMs: 4300, startMs: 0, endMs: 8000 });
    expect(await checked.json()).toMatchObject({ status: 'ambiguous', match: null });
    await expect(page.getByText(/Countershot couldn’t verify which one was right/)).toBeVisible();
    await page.setViewportSize({ width: 320, height: 460 });
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    const scale = await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await scale.evaluate(node => node.remove());
    await page.emulateMedia({ forcedColors: 'none' });
    await page.setViewportSize(info.project.use.viewport!);
    await expect(button('Show both sides')).toHaveCount(0);
    await expect(link('Open the wedding wish')).toBeVisible();
    await page.screenshot({ path: info.outputPath('challenge.png'), fullPage: true, scale: 'css' });
    await link('Back to the reveal').click();
    await expect(page.getByLabel('Your question')).toHaveValue('Who jumped first?');
    await expect(button('Show both sides')).toBeVisible();
    expect(requests.filter(p => p === '/api/solo/search')).toHaveLength(4);
    await link('Meet Alex’s agent').click();
    await page.getByRole('link', { name: /Open the wedding wish/ }).click();
    await expect(page.getByText(/You play both roles/)).toBeVisible();
    await expect(button('Add recordings as Jo')).toBeVisible();
  } finally {
    ready.resolve();
    await demo.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('a stale read cannot cancel the response switching Jo back to Alex', async ({ page }) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-stale-read-'));
  const demo = await startDevDemo(root, 'http://127.0.0.1:4100', 1);
  const held = Promise.withResolvers<void>();
  const switched = Promise.withResolvers<void>();
  const delivered = Promise.withResolvers<void>();
  try {
    await page.goto(demo.origin + '/#wishes');
    await page.getByRole('button', { name: 'Try Countershot' }).first().click();
    await page.getByRole('button', { name: 'Add recordings as Jo' }).click();
    const alex = page.getByRole('button', { name: 'Switch to Alex' });
    await expect(alex).toBeVisible();
    await page.route('**/api/demo/role', route => route.fulfill({
      status: 403, json: { code: 'forbidden', message: 'Switch refused.', action: 'Check this visit.' },
    }), { times: 1 });
    await alex.click();
    await expect(page.getByText(/Switch refused/)).toBeVisible();
    await expect(alex).toBeEnabled();
    // Deliver the previous role's denial before the successful rotation reply.
    await page.route('**/api/demo/status', async route => {
      held.resolve();
      await switched.promise;
      try {
        await route.fulfill({ status: 401, json: {} });
      } finally {
        delivered.resolve();
      }
    }, { times: 1 });
    await page.route('**/api/demo/role', async route => {
      const response = await route.fetch();
      switched.resolve();
      await delivered.promise;
      await route.fulfill({ response });
    }, { times: 1 });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await held.promise;
    await alex.click();
    await expect(page.getByText('Local test Alex')).toBeVisible();
    await expect(page.getByText(/Prepared sample wish/)).toBeVisible();
    await expect(page.locator('.demo-arrivals')).toHaveCount(0);
    await page.route('**/api/demo/status', route => route.fulfill({ status: 401, json: {} }), { times: 1 });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByRole('button', { name: 'Open sample' })).toBeVisible();
    await expect(page.getByText(/Prepared sample wish/)).toHaveCount(0);
  } finally {
    switched.resolve();
    delivered.resolve();
    await demo.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('a late visitor poll cannot restore a previous role or an expired visit', async ({ page }, info) => {
  test.setTimeout(45000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-rotation-'));
  const demo = await startDevDemo(root, 'http://127.0.0.1:4100', 1);
  const release = Promise.withResolvers<void>();
  const held = Promise.withResolvers<void>();
  let adds = 0, partners = 0;
  page.context().on('request', r => {
    if (r.url().endsWith('/api/demo/add')) adds++;
    if (/deepgram|workos|authkit|account-adapter|memory\/speech/.test(r.url())) partners++;
  });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(demo.origin + '/#wishes');
    await page.getByRole('button', { name: 'Try Countershot' }).first().click();
    const jo = page.getByRole('button', { name: 'Add recordings as Jo' });
    await jo.waitFor();
    await expect(page.locator('.cs-tour')).toHaveCount(0);
    if (info.project.use.isMobile) await page.setViewportSize({ width: 320, height: 780 });
    await expect(page.getByText(/Marked at 5.2 s/)).toBeVisible();
    await page.screenshot({ path: info.outputPath('selected.jpg'), fullPage: true, scale: 'css' });
    await jo.press('Enter');
    await page.getByRole('article', { name: 'Before the countdown' }).getByRole('button').press('Enter');
    await expect(page.getByText(/Several timings fit. No clear match yet. Try Garden camera/))
      .toBeVisible({ timeout: 15000 });
    await page.reload();
    await expect(page.getByText(/Latest check/)).toBeVisible();
    await expect(page.locator('.demo-result')).toContainText('Before the countdown');
    await expect(page.locator('.demo-result')).toContainText('Compared 1 recording');
    await expect(page.getByText(/Local test with simulated storage/)).toBeVisible();
    const history = page.getByRole('button', { name: 'How the search is going' });
    await history.press('Enter');
    const explanation = page.getByText('Checked the timing of 1 recording.');
    await expect(explanation).toBeVisible();
    const activity = page.getByRole('dialog', { name: 'Search activity' });
    await expect(activity).toContainText('No clear match');
    await activity.getByRole('button', { name: 'Show timestamps' }).press('Enter');
    await expect(activity.getByText('Test file verified')).toBeVisible();
    await activity.getByRole('button', { name: 'Hide timestamps' }).press('Enter');
    await page.screenshot({ path: info.outputPath('comparison.jpg'), scale: 'css' });
    expect(await page.getByRole('dialog').evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(history).toBeFocused();
    await page.screenshot({ path: info.outputPath('ambiguous.jpg'), fullPage: true, scale: 'css' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.route('**/api/demo/status', async route => {
      const response = await route.fetch();
      held.resolve();
      await release.promise;
      await route.fulfill({ response });
    }, { times: 1 });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await held.promise;
    const sibling = await page.context().newPage();
    await sibling.goto(demo.origin);
    await sibling.getByRole('button', { name: 'Switch to Alex' }).click();
    await expect(page.getByRole('button', { name: 'Open sample' })).toBeVisible();
    release.resolve();
    await expect(sibling.getByText('Local test Alex')).toBeVisible();
    await expect(page.locator('.demo-arrivals')).toHaveCount(0);
    await expect(explanation).toHaveCount(0);
    await sibling.close();
    await page.clock.install();
    await page.reload();
    await expect(page.getByText('Local test Alex')).toBeVisible();
    await page.clock.fastForward(3601000);
    await expect(page.getByText('Your sample session has ended.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open the wedding wish' })).toHaveCount(0);
    expect(adds).toBe(1);
    expect(partners).toBe(0);
  } finally {
    release.resolve();
    await demo.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('two visitor profiles isolate wrong and correct arrivals, role evidence, approval and withdrawal', async ({ browser }, info) => {
  test.setTimeout(90000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-wedding-e2e-'));
  const demo = await startDevDemo(root, 'http://127.0.0.1:4100', 2);
  const one = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const two = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const p1 = await one.newPage();
  const p2 = await two.newPage();
  try {
    // Both profiles open the landing page without consuming either slot.
    await p1.goto(demo.origin);
    await p2.goto(demo.origin);
    await expect(p1.getByRole('button', { name: 'Try Countershot' }).first()).toBeEnabled();
    await expect(p2.getByRole('button', { name: 'Try Countershot' }).first()).toBeEnabled();
    await expect(p1.locator('#inside')).toContainText('No personal agents are created');
    await expect(p1.locator('#inside')).toContainText('Shared public sample');

    // Start both independent visits explicitly.
    await p1.getByRole('button', { name: 'Try Countershot' }).first().click();
    await p2.getByRole('button', { name: 'Try Countershot' }).first().click();
    await expect(p1.getByRole('heading', { name: 'The big reveal' })).toBeVisible({ timeout: 15000 });
    await expect(p2.getByRole('heading', { name: 'The big reveal' })).toBeVisible({ timeout: 15000 });
    const c1 = (await one.cookies(demo.origin)).find((c) => c.name.includes('countershot_demo'))?.value;
    const c2 = (await two.cookies(demo.origin)).find((c) => c.name.includes('countershot_demo'))?.value;
    expect(c1).toBeTruthy();
    expect(c2).toBeTruthy();
    expect(c1).not.toBe(c2);

    // Profile 1 goes to the wedding wish and switches to Jo.
    await p1.goto(demo.origin + '/#wishes');
    await p1.getByRole('button', { name: 'Add recordings as Jo' }).click();
    await expect(p1.getByRole('heading', { name: 'Jo’s recordings' })).toBeVisible();

    // Wrong arrival first: stays waiting, no review created.
    await p1.getByRole('article', { name: 'Before the countdown' }).getByRole('button', { name: 'Add to Box' }).click();
    await expect(p1.getByText(/Several timings fit. No clear match yet. Try Garden camera/)).toBeVisible({ timeout: 20000 });
    await expect(p1.locator('.demo-result')).toContainText('Waiting for another camera');
    await expect(p1.locator('.demo-result')).toContainText('Compared 1 recording');

    // Correct arrival next: sent for private review.
    await p1.getByRole('article', { name: 'Garden camera' }).getByRole('button', { name: 'Add to Box' }).click();
    await expect(p1.getByText(/Only Jo can review the clip/)).toBeVisible({ timeout: 25000 });
    await expect(p1.locator('.demo-result')).toContainText('Private review ready');
    await expect(p1.locator('.demo-arrivals')).toContainText('Timing unclear');
    await expect(p1.locator('.demo-result')).toContainText('Compared 2 recordings');

    // Verify Alex never receives Jo's comparison count or choice label.
    await switchRole(p1, 'Alex');
    await expect(p1.getByText('Local test Alex')).toBeVisible();
    await expect(p1.getByText(/Matching sound found. Only Jo can review/)).toBeVisible();
    await expect(p1.locator('body')).not.toContainText(/Compared \d+ recording/);
    const alexStatus = await p1.evaluate(async () => {
      const r = await fetch('/api/demo/status', { credentials: 'same-origin' });
      return r.json();
    });
    expect(JSON.stringify(alexStatus)).not.toMatch(/comparedRecordings|choice|arrived|generation/);

    // Jo opens inbox, inspects privately, trims, previews with sound, confirms and shares.
    await p1.getByRole('button', { name: 'Review as Jo' }).click();
    await expect(p1.getByRole('button', { name: 'Inspect privately' })).toBeVisible({ timeout: 15000 });
    await p1.getByRole('button', { name: 'Inspect privately' }).click();
    await expect(p1.getByLabel('Cut start (s)')).toBeVisible({ timeout: 15000 });
    await p1.getByLabel('Cut start (s)').fill('4');
    await p1.getByLabel('Cut end (s)').fill('10');
    await p1.getByRole('button', { name: 'Preview cut' }).click();
    await expect(p1.getByRole('button', { name: 'Play preview with sound' })).toBeVisible({ timeout: 20000 });
    await p1.getByRole('button', { name: 'Play preview with sound' }).click();
    await p1.getByLabel(/I reviewed/).check({ timeout: 20000 });
    await p1.getByLabel(/I can see/).check();
    await p1.getByRole('button', { name: /Share .* with Alex/ }).click();
    await expect(p1.locator('p.cs-status', { hasText: 'Shared with Alex.' })).toBeVisible({ timeout: 15000 });

    // Alex watches both views in sync with one audible track.
    await switchRole(p1, 'Alex');
    await expect(p1.getByRole('button', { name: 'Show both sides' })).toBeVisible({ timeout: 15000 });
    await p1.getByRole('button', { name: 'Show both sides' }).click();
    const dialog = p1.getByRole('dialog', { name: 'Both sides' });
    await expect(dialog.locator('video')).toHaveCount(2);
    await expect.poll(() =>
      dialog.locator('video').evaluateAll((vs) => vs.map((v) => (v as HTMLVideoElement).muted)),
    ).toEqual([false, true]);
    const conversion = dialog.getByRole('link', { name: 'Get my own Sprite' });
    await expect(conversion).toBeVisible({ timeout: 12000 });
    await expect(conversion).toHaveAttribute('href', 'http://127.0.0.1:4100/signup');
    await expect(dialog.locator('.wedding-finale')).toContainText('Limited trials');
    await p1.setViewportSize(info.project.use.isMobile ? { width: 320, height: 700 } : { width: 1024, height: 768 });
    await expect(conversion).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('button', { name: 'Manage access as Jo' })).toBeInViewport({ ratio: 1 });
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await dialog.getByRole('button', { name: 'Manage access as Jo' }).press('Enter');
    await expect(p1.getByRole('button', { name: 'Revoke access' })).toBeVisible();

    // Profile 2 remains untouched and still has no approved wedding share.
    await p2.goto(demo.origin + '/#wishes');
    await expect(p2.getByRole('button', { name: 'Add recordings as Jo' })).toBeVisible();
    await expect(p2.getByRole('button', { name: 'Show both sides' })).toHaveCount(0);

    // Jo revokes access; Alex keeps history and loses playback.

    await expect(p1.getByRole('button', { name: 'Revoke access' })).toBeVisible({ timeout: 15000 });
    await p1.getByRole('button', { name: 'Revoke access' }).click();
    await expect(p1.getByRole('button', { name: 'Revoke access' })).toHaveCount(0, { timeout: 15000 });
    await expect(p1.getByText('Alex can no longer play the clip.')).toBeVisible();
    await expect(p1.getByRole('link', { name: 'Get my own Sprite' })).toHaveAttribute('rel', 'noreferrer');
    await switchRole(p1, 'Alex');
    await expect(p1.getByRole('button', { name: 'Show both sides' })).toHaveCount(0);
    await expect(p1.getByRole('button', { name: 'How the search is going' })).toBeVisible();
  } finally {
    await one.close();
    await two.close();
    await demo.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});
