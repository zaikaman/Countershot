import { expect, test, type Page } from '@playwright/test';
import { follow, setupFollow } from '../support/follow.js';
import { fakeIndex } from '../support/pinecone.js';
import { trace } from '../../scripts/inspect.js';
import { clickToResult } from '../../scripts/benchmark.js';
import path from 'node:path';
import { outputBox } from '../support/output.js';
import { modelSetup } from '../../server/agent/model.js';
import { runWorker } from '../../server/worker.js';
import { loadRoleConfig } from '../../server/config.js';
import { createServer, request } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import { demoApplication } from '../../server/demo/service.js';
import { testFolder } from '../support/demo-box.js';
import { testPlanner } from '../support/workspace-planner.js';
import { skipFirstTour, signIn, switchRole } from '../support/discovery.js';
import { fork, execFile } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import { visitorWorker } from '../../server/demo/worker.js';
import { openOwners } from '../../server/demo/owner.js';
import { clearedMedia } from '../../server/demo/inputs.js';

test('T125 save, sign out, recover in a new zone, check and cancel', async ({ browser }, info) => {
  const cleanup: (() => Promise<void>)[] = [];
  try {
    test.setTimeout(60000);
    const { cluster, box, advance } = await follow({ after: (fn) => cleanup.push(fn) });
    const login = async (timezoneId: string, role: 'a' | 'b' = 'a') => {
      const page = await browser.newPage({
        timezoneId,
        viewport: info.project.use.viewport!,
        hasTouch: !!info.project.use.hasTouch,
        isMobile: !!info.project.use.isMobile,
      });
      cleanup.push(() => page.close());
      await page.goto(role === 'a' ? cluster.aUrl : cluster.bUrl);
      await page.getByLabel(/username/i).fill(cluster.users[role].username);
      await page.getByLabel(/password/i).fill(cluster.users[role].password);
      await page.getByRole('button', { name: /sign in/i }).click();
      return page;
    };
    const first = await login('America/New_York');
    await expect(first.getByText('Finish here')).toBeVisible();
    const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    await first.getByLabel(/look until/i).fill(date + 'T16:45');
    await first.locator('.cs-wish-list').screenshot({ path: info.outputPath('miss.png') });
    await first.getByRole('button', { name: /keep looking/i }).press('Enter');
    await expect(first.getByText(/next check/i)).toBeVisible();
    await first.getByRole('button', { name: /sign out/i }).click();
    const again = await login('America/Los_Angeles');
    await expect(again.locator('.cs-wish-list')).toContainText(/1:45 PM|13:45/i);
    const check = again.getByRole('button', { name: 'Check now' });
    await check.click();
    await again.getByRole('button', { name: 'View history' }).press('Space');
    await expect(again.getByText('Manual check').first()).toBeVisible();
    await again.screenshot({ path: info.outputPath('saved.png'), animations: 'disabled', scale: 'css' });
    await again.getByRole('dialog', { name: 'Search history' }).getByRole('button', { name: 'Close' }).press('Enter');
    await expect(again.getByRole('button', { name: 'View history' })).toBeFocused();
    await expect(again.getByText('Manual check').first()).toBeHidden();
    box.failure = 503;
    await check.click();
    await expect(again.locator('.cs-wish-list')).toContainText('Check incomplete');
    const jo = await login('UTC', 'b');
    const retry = jo.getByRole('button', { name: 'Check collection now' });
    advance(61000);
    await retry.click();
    await expect(retry).toBeEnabled();
    advance(301000);
    await retry.click();
    await expect(again.locator('.cs-wish-list')).toContainText('Checks paused');
    await expect(jo.getByText(/reconnect/i).first()).toBeVisible();
    const collection = jo.getByRole('region', { name: 'Collection checks' });
    await expect(collection.getByRole('heading', { name: 'countershot-input', exact: true })).toBeVisible();
    await expect(collection.getByText('Box folder', { exact: true })).toBeVisible();
    await expect(collection).not.toContainText('\u00b7');
    await collection
      .screenshot({ path: info.outputPath('pause.png') });
    box.failure = 0;
    box.identity = '99999';
    await jo.getByRole('button', { name: /resume check/i }).click();
    await expect(jo.getByText(/Collection access changed/)).toBeVisible();
    box.identity = box.account;
    await jo.getByRole('button', { name: /resume check/i }).click();
    await expect(jo.getByRole('region', { name: 'Collection checks' }).getByRole('status')).toContainText('Check complete');
    box.version = '1';
    await check.click();
    await expect(again.locator('.cs-wish-list')).toContainText('Waiting for a reply');
    await expect(again.locator('main')).not.toContainText(/countershot-input|90210/);
    await jo.getByRole('button', { name: /refresh reviews/i }).click();
    await expect(jo.getByText(/private proposal/i)).toHaveCount(1);
    for (const page of [jo, again])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await again.getByRole('button', { name: 'Cancel wish' }).click();
    await expect(again.locator('.cs-wish-list')).toContainText('Closed');
  } finally {
    for (const fn of cleanup.reverse()) await fn();
  }
});

test('T125 opt in, finish a miss, save another, late scheduled match, release and withdraw', async ({
  browser,
}, info) => {
  test.setTimeout(100000);
  const output = outputBox();
  const cleanup: (() => Promise<void>)[] = [];
  const model = modelSetup({
    aiMode: 'direct',
    aiBaseUrl: 'https://planner.invalid/v1',
    aiApiKey: 'fake',
    aiModel: 'fixture',
  });
  const { state, index } = fakeIndex();
  const {
    cluster: c,
    box,
    root,
    clock,
    advance,
  } = await setupFollow({ after: (fn) => cleanup.push(fn) }, output, model, index);
  const config = loadRoleConfig({
    COUNTERSHOT_ROLE: 'b',
    COUNTERSHOT_CONNECTOR_MODE: 'fixture',
    COUNTERSHOT_DATA_ROOT: root,
    COUNTERSHOT_PEER_A_STATUS_URL: c.peerUrls.aStatus,
    COUNTERSHOT_SVC_B_TO_A_SECRET: c.peerSecrets.bToA,
    COUNTERSHOT_PEER_C_COMPARE_URL: c.peerUrls.cCompare,
    COUNTERSHOT_SVC_B_TO_C_SECRET: c.peerSecrets.bToC,
  });
  const { viewport, isMobile, hasTouch } = info.project.use;
  const login = async (role: 'a' | 'b') => {
    const page = await browser.newPage({ viewport: viewport!, isMobile: !!isMobile, hasTouch: !!hasTouch });
    cleanup.push(() => page.close());
    await page.goto(role === 'a' ? c.aUrl : c.bUrl);
    await page.getByLabel(/username/i).fill(c.users[role].username);
    await page.getByLabel(/password/i).fill(c.users[role].password);
    await page.getByRole('button', { name: /sign in/i }).click();
    return page;
  };
  const real = global.fetch;
  let paid = 0;
  global.fetch = async (url, init) => {
    if (String(url).startsWith('https://planner.invalid/')) {
      paid++;
      expect(String(init?.body)).not.toContain('Private question');
      if (paid===1) throw Error('Unknown completion');
      return Response.json({choices:[{finish_reason:'stop',message:{content:'{"action":"whole"}'}}]});
    }
    return real(url, init);
  };
  try {
    let a = await login('a'),
      b = await login('b');
    for (const [page, role] of [
      [a, 'a'],
      [b, 'b'],
    ] as const) {
      await page.getByLabel(/invitation/i).fill(c.invitations[role]);
      if (role === 'b') {
        await expect(page.getByRole('radio', { name: 'My local recordings' })).toBeChecked();
        await page.getByLabel(/allow sound pattern comparison/i).check();
        await page.getByRole('radio', { name: /Box folder countershot-input/ }).check();
        await page.getByRole('radiogroup', { name: 'Collection' }).screenshot({
          path: info.outputPath('collection.jpg'), scale: 'css', animations: 'disabled',
        });
        await expect(page.getByText(/changes between checks/i)).toBeVisible();
        await expect(page.getByText(/Account-wide read and write access, even though/)).toBeVisible();
        expect(box.pages).toBe(0);
      }
      await expect(page.getByText(/Pinecone/).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const consent = page.getByLabel(/allow sound pattern comparison/i);
      await expect(consent).not.toBeChecked();
      await page.getByRole('button', { name: /agree and connect/i }).click();
      await expect(page.getByText(/Confirm sound pattern comparison permission/)).toBeVisible();
      expect(state.calls).toHaveLength(0);
      await consent.press('Space');
      await page.getByRole('button', { name: /agree and connect/i }).click();
      await expect(
        page.locator('main p').getByText(role === 'a' ? /waiting for your partner/i : /connected/i),
      ).toBeVisible();
    }
    await a.locator('input[type=file]').setInputFiles(path.join(root, 'marker.mp4'));
    await a.getByRole('button', { name: 'Add recording' }).click();
    await a.locator('#cs-req-start').fill('3');
    await a.locator('#cs-req-end').fill('11');
    await a.locator('#cs-req-instant').fill('7');
    const choice = a.getByLabel(/Allow a third-party AI service/);
    await expect(a.getByText(/planner\.invalid/)).toHaveCount(0);
    await expect(choice).not.toBeChecked();
    const find = a.getByRole('button', { name: 'Find another view' });
    await expect(find).toBeDisabled();
    expect(paid).toBe(0);
    await choice.check();
    await find.click();
    await expect(a.locator('.cs-wish-list')).toContainText(/couldn’t confirm the planning charge/);
    await expect(a.getByRole('button',{name:'Keep looking for 7 days'})).toHaveCount(0);
    await expect(choice).not.toBeChecked();
    expect(paid).toBe(1);
    await choice.check();
    const marker = 'Private question about this moment';
    await a.locator('#cs-req-question').fill(marker);
    const { paint, planningMs, wish } = await clickToResult(a, marker);
    expect(paint.observed).toBe('miss');
    expect(wish.state).toBe('miss');
    expect(paint.elapsedMs).toBeGreaterThan(0);
    expect(paint.renderMs).toBeGreaterThanOrEqual(0);
    expect(planningMs).toBeGreaterThanOrEqual(0);
    await a.getByRole('button', { name: 'Finish here' }).click();
    await expect(a.locator('.cs-wish-list')).toContainText('Closed');
    expect(paid).toBe(2);
    await choice.check();
    await a.getByLabel(/Question for Jo/).fill('Private question');
    await find.click();
    await a.getByRole('button', { name: 'Keep looking for 7 days' }).click();
    await expect(a.getByText(/Next check/)).toBeVisible();
    expect(paid).toBe(3);
    await a.close();
    await b.close();
    box.version = '4';
    expect((await runWorker(config, 'scan', clock, box, index)).complete).toBe(true);
    a = await login('a');
    b = await login('b');
    await a.getByRole('button', { name: /saved wishes/i }).click();
    await a.getByText('View history').click();
    await expect(a.getByText(/Scheduled check/)).toBeVisible();
    await a.keyboard.press('Escape');
    const btn = (name: string) => b.getByRole('button', { name, exact: true });
    await expect(b.getByRole('region', { name: 'Collection checks' })).toContainText('Searchable');
    await b
      .getByRole('region', { name: 'Collection checks' })
      .screenshot({ path: info.outputPath('prepared.png') });
    await btn('Inspect privately').click();
    await b.getByLabel('Cut start (s)').fill('4');
    await b.getByLabel('Cut end (s)').fill('10');
    await btn('Preview cut').click();
    await btn('Play preview with sound').click();
    await b.getByLabel(/I reviewed the picture/).check();
    await b.getByLabel(/I can see/).check();
    await btn('Share 6 seconds with Alex').click();
    // The same scheduled match and release must survive both independent save decisions.
    await btn('Keep a copy').press('Enter');
    await btn('Both sides').click();
    await btn('Ask Alex to share both sides').click();
    await a.getByRole('button', { name: 'Review film for Jo' }).click();
    await a.getByRole('button', { name: 'Play film with sound' }).click();
    await a.getByRole('button', { name: 'Send to Jo for saving' }).click();
    await a.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await btn('Play film with sound').click();
    await btn('Save to my Box').click();
    await expect(b.getByRole('dialog')).toContainText('Saved to your Box');
    const saved = c.stores.b.db.prepare("SELECT wish FROM saves WHERE state='verified'").get();
    expect((await trace(c.stores.b.db, String(saved?.wish), output)).combined).toBe(true);
    await b.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    expect(output.writes).toBe(1);
    await a.getByRole('button', { name: 'Show both sides' }).click();
    await a.getByRole('button', { name: 'Play', exact: true }).click();
    const video = a.getByLabel('Shared view from Jo');
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(3.2);
    await btn('Revoke access').click();
    await expect(video).toHaveCount(0);
    state.mode = 'restricted';
    box.version = '5';
    await btn('Check collection now').press('Enter');
    await expect(b.getByText(/check Pinecone access, then resume/)).toBeVisible();
    state.mode = 'connected';
    await btn('Resume check').press('Enter');
    await expect(b.getByRole('region', { name: 'Collection checks' })).toContainText('Searchable');
    state.fail = 'delete';
    await btn('Disconnect').click();
    await expect(b.getByText(/Sound pattern removal pending/)).toBeVisible();
    advance(901000);
    await expect(b.getByText(/Sound pattern removal is overdue/)).toBeVisible();
    await b
      .getByRole('region', { name: 'Partner pairing' })
      .screenshot({ path: info.outputPath('overdue.png') });
    state.fail = '';
    await btn('Refresh').press('Enter');
    await expect(b.getByText(/Sound pattern removal is overdue/)).toHaveCount(0);
    expect(state.docs.size).toBe(0);
    await expect(a.getByLabel(/invitation/i)).toBeVisible();
    expect(paid).toBe(3);
    expect(box.downloads).toBe(2);
    expect(output.files.size).toBe(1);
  } finally {
    global.fetch = real;
    for (const fn of cleanup.reverse()) await fn();
  }
});

async function visit(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await expect(page.locator('#workspace-navigation')).toBeAttached();
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('link', { name: new RegExp('^' + name) })
    .click();
}

test('US2 visitor arrivals finish with all tabs closed and keep one original private review', async ({
  browser,
}, info) => {
  test.setTimeout(90000);
  const rightFirst = !!info.project.use.isMobile;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-away-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error();
  const origin = 'http://127.0.0.1:' + address.port;
  const { box, flags } = testFolder();
  const request = box.request;
  let unblock!: () => void;
  let hold: Promise<void> | undefined;
  box.request = async (url, init) => {
    if (url.endsWith('/upload/files/content')) await hold;
    return request(url, init);
  };
  const gateways = { boxes: [box], index: fakeIndex().index };
  const end = Date.now() + 3600000;
  const start = () => demoApplication(root, origin, gateways, end, Date.now, undefined, testPlanner);
  let demo = await start();
  server.on('request', demo.app);
  const context = await browser.newContext({
    viewport: info.project.use.viewport!,
    hasTouch: rightFirst,
    isMobile: rightFirst,
  });
  const open = async (fresh = false) => {
    const page = await context.newPage();
    await page.goto(origin);
    if (fresh) await page.getByRole('button', { name: 'Try Countershot' }).first().click();
    await expect(page.getByText(/^Local test (Alex|Jo)$/)).toBeVisible({ timeout: 18000 });
    return page;
  };
  try {
    let page = await open(true);
    await visit(page, 'Wishes');
    const question = 'How did he react when he turned around?';
    await expect(page.getByText(question, { exact: true })).toBeVisible();
    const dir = demo.slots.directory(demo.slots.active()[0]!.generation);
    const read = (role: string, sql: string) => {
      const db = new DatabaseSync(path.join(dir, role, 'store.sqlite'), { readOnly: true });
      try {
        return db.prepare(sql).all();
      } finally {
        db.close();
      }
    };
    const wish = () => read('a', 'SELECT wish_id,selected_ms,state FROM wishes')[0]!;
    const id = wish().wish_id;
    expect(wish()).toMatchObject({ selected_ms: 5200, state: 'waiting' });
    await page.getByRole('button', { name: 'Add recordings as Jo' }).click();
    await expect(page.getByText('Local test Jo')).toBeVisible();
    const right = 'Garden camera',
      wrong = 'Before the countdown';
    for (const [i, label] of (rightFirst ? [right, wrong] : [wrong, right]).entries()) {
      if (i) {
        page = await open();
        if (!rightFirst) {
          await expect(page.getByText(/No clear match yet. Try Garden camera/)).toBeVisible();
          await expect(page.getByRole('link', { name: 'Open inbox' })).toHaveCount(0);
        }
        await visit(page, 'Events');
        await page.getByRole('link', { name: /The first look/ }).click();
      }
      flags.lost = true;
      hold = new Promise<void>((resolve) => {
        unblock = resolve;
      });
      const added = page.waitForResponse('**/api/demo/add');
      await page
        .locator('.demo-arrivals article')
        .filter({ hasText: label })
        .getByRole('button', { name: 'Add to Box' })
        .click();
      expect((await added).status()).toBe(202);
      await expect(page.getByText(/The check can continue with this tab closed/)).toBeVisible();
      if (!rightFirst || i === 0) await expect(page.locator('.demo-result')).toContainText(/Recording queued|Checking Alex’s wish/);
      await expect(page.locator('.demo-result time')).toHaveAttribute('datetime',
        (await page.locator('.demo-expiry:visible time').getAttribute('datetime'))!);
      await page.close();
      expect(context.pages()).toHaveLength(0);
      const closed = Date.now();
      unblock();
      await expect
        .poll(() => read('b', 'SELECT checked FROM demo_checks WHERE checked IS NOT NULL').length, {
          timeout: 20000,
        })
        .toBe(i + 1);
      const reviews = read('b', 'SELECT wish_alias FROM reviews');
      const matches = i || rightFirst ? 1 : 0;
      expect(reviews).toHaveLength(matches);
      expect(wish()).toMatchObject({ wish_id: id, state: matches ? 'review' : 'incomplete' });
      const checks = read('b', 'SELECT checked,outcome FROM demo_checks ORDER BY rowid');
      expect(Date.parse(String(checks[i]!.checked))).toBeGreaterThanOrEqual(closed);
      expect(flags.uploads).toBe(i + 1);
      if (matches) expect(reviews[0]!.wish_alias).toEqual(id);
      console.log('US2 queued', { closed, checks, matches, beforeReturn: Date.now() });
      server.off('request', demo.app);
      await demo.stop();
      demo = await start();
      server.on('request', demo.app);
    }
    page = await open();
    const progress = page.getByRole('button', { name: 'How the search is going' });
    await progress.click();
    const timestamps = page.getByRole('button', { name: 'Show timestamps' });
    await expect(page.getByRole('dialog').getByText(/Check finished/)).toHaveCount(0);
    await expect(page.getByRole('dialog')).toContainText('Sent for private review');
    await timestamps.press('Enter');
    await expect(page.getByRole('dialog').getByText(/Check finished/)).toHaveCount(2);
    await page.getByRole('button', { name: 'Hide timestamps' }).click();
    await expect(page.locator('.cs-history').getByText(/Checked the timing/)).toHaveText(
      rightFirst ? 'Checked the timing of 1 recording.' : 'Checked the timing of 2 recordings.',
    );
    await page.screenshot({ path: info.outputPath('compared.jpg'), scale: 'css', animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(progress).toBeFocused();
    await expect(page.getByText(/The sound lined up. Only Jo/)).toBeVisible();
    await page.getByRole('link', { name: 'Open inbox' }).click();
    await expect(page.getByText('Private proposal for Alex')).toHaveCount(1);
    await page.getByRole('button', { name: 'Inspect privately' }).click();
    const cutStart = page.getByLabel('Cut start (s)');
    await cutStart.fill('4');
    await page.getByRole('button', { name: 'Label and access' }).click();
    await expect(cutStart).toBeHidden();
    await expect(page.getByLabel('Access ends (local time)')).toBeVisible();
    await page.getByLabel('Shared label').fill('Garden');
    await page.getByRole('button', { name: 'Trim clip' }).click();
    await expect(cutStart).toHaveValue('4');
    await page.screenshot({ path: info.outputPath('trim.png'), scale: 'css' });
    if (rightFirst) {
      const stale = await open();
      await visit(stale, 'Inbox');
      await stale.getByRole('button', { name: 'Inspect privately' }).click();
      // Queue the second tab's decision before polling can remove the declined review.
      const pending = Promise.withResolvers<import('@playwright/test').Route>();
      await stale.route('**/decision', route => pending.resolve(route), { times: 1 });
      await stale.getByRole('button', { name: 'Decline request' }).click();
      const decision = await pending.promise;
      await page.getByRole('button', { name: 'Decline request' }).click();
      await expect(page.locator('p.cs-status').filter({ hasText: 'Request declined.' })).toBeVisible();
      await decision.continue();
      expect([403, 404, 409, 410]).toContain((await decision.request().response())?.status());
      await stale.close();
    } else {
      await page.getByLabel('Cut end (s)').fill('10');
      await page.getByRole('button', { name: 'Preview cut' }).click();
      // The confirmation only mounts once the exact cut has finished rendering.
      const preview = page.getByRole('button', { name: 'Play preview with sound' });
      await preview.waitFor();
      await page.getByRole('button', { name: 'Label and access' }).click();
      await expect(page.getByLabel('Shared label')).toHaveValue('Garden');
      await page.getByRole('button', { name: 'Trim clip' }).click();
      await expect(page.getByLabel(/I reviewed the picture/)).toBeDisabled();
      await preview.click();
      await page.getByLabel(/I reviewed the picture/).check();
      await page.getByLabel(/I can see/).check();
      await page.getByRole('button', { name: 'Share 6 seconds with Alex' }).click();
      await expect(page.getByRole('button', { name: 'Revoke access' })).toBeVisible();
      await page.getByRole('button', { name: 'Watch as Alex' }).click();
      await expect(page.getByText(/sound lined up when a recording arrived.*6 seconds/)).toBeVisible();
      await page.getByRole('button', { name: 'Show both sides' }).click();
      const player = page.getByRole('dialog', { name: 'Both sides' });
      await expect(player.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
      await expect.poll(() => player.locator('video').evaluateAll(videos =>
        videos.map(v => !(v as HTMLVideoElement).paused))).toEqual([true, true]);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Show both sides' })).toBeFocused();
      await switchRole(page, 'Jo');
      const returning = await open();
      const watch = returning.getByRole('button', { name: 'Watch as Alex' });
      await expect(watch).toBeVisible();
      const held = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      await returning.route('**/api/demo/status', async route => {
        const response = await route.fetch();
        held.resolve();
        await release.promise;
        await route.fulfill({ response });
      }, { times: 1 });
      await returning.evaluate(() => window.dispatchEvent(new Event('online')));
      await held.promise;
      try {
        await page.getByRole('button', { name: 'Revoke access' }).click();
        await expect(page.getByRole('button', { name: 'Watch as Alex' })).toHaveCount(0);
        await expect(watch).toHaveCount(0);
      } finally {
        release.resolve();
      }
      await expect(returning.getByText(/No open wish/)).toBeVisible();
      await expect(returning.getByRole('link', { name: 'Open inbox' })).toHaveCount(0);
      await expect(watch).toHaveCount(0);
      await returning.close();
    }
    await switchRole(page, 'Alex');
    await page.close();
    page = await open();
    await visit(page, 'Wishes');
    await expect(page.getByText(question, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'View history' }).press('Enter');
    await expect(page.locator('.cs-history')).toBeVisible();
    await expect(page.locator('.cs-history')).toContainText('New recording check');
    await expect(page.locator('.cs-history')).not.toContainText('Checked the timing');
    if (!rightFirst) await expect(page.locator('.cs-history')).toContainText('No clear match');
    await expect(page.locator('.cs-history time').first()).toHaveAttribute('datetime', /T/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.cs-wish-list')).toContainText('Marked at 5.2 s');
    await expect(page.getByRole('button', { name: 'Show both sides' })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('return.png'), fullPage: true, scale: 'css' });
  } finally {
    unblock?.();
    await context.close();
    server.closeAllConnections();
    server.close();
    await demo.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('US2 an independent account wake cold starts after the event pages close', async ({ browser }, info) => {
  const natural = process.env.COUNTERSHOT_REAL_IDLE === '1';
  const interruptRun = !natural && !!info.project.use.isMobile;
  const wait = natural ? 901000 : 1200;
  test.setTimeout(wait + 95000);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-cold-'));
  const folder = path.join(root, 'folder');
  fs.mkdirSync(folder);
  const env = {
    ...process.env,
    COUNTERSHOT_WAKE_TOKEN: randomBytes(32).toString('hex'),
    COUNTERSHOT_WAKE_STOP: String(Date.now() + 1800000),
  };
  let child: ReturnType<typeof fork> | undefined;
  let port: Promise<number> | undefined;
  let advance = 0;
  const start = async () => {
    child = fork('dist/tests/support/idle-account.js', [root, origin, String(advance)], {
      windowsHide: true,
      env,
      execArgv: [],
    });
    child.once('exit', (code) => {
      if (code === 73) {
        advance += 125000;
        child = port = undefined;
      }
    });
    const [number] = await once(child, 'message');
    return Number(number);
  };
  const stop = async () => {
    if (!child) return;
    const ended = once(child, 'exit');
    child.disconnect();
    await ended;
    child = port = undefined;
  };
  const cold: string[] = [];
  const proxy = createServer(async (req, res) => {
    if (!port) cold.push(req.url!);
    port ??= start();
    const upstream = request(
      { host: '127.0.0.1', port: await port, method: req.method!, path: req.url!, headers: req.headers },
      (r) => {
        res.writeHead(r.statusCode!, r.headers);
        r.pipe(res);
      },
    );
    upstream.on('error', () => res.writeHead(502).end());
    req.pipe(upstream);
  });
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  const addr = proxy.address();
  if (!addr || typeof addr === 'string') throw Error();
  const origin = 'http://127.0.0.1:' + addr.port;
  const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
  const link = (p: Page, name: string) => p.getByRole('link', { name, exact: true }).last();
  const signup = async (p: Page, name: string) => {
    await p.getByLabel('Your name').fill(name);
    await p.getByLabel('Username').fill(name.toLowerCase());
    await p.getByLabel('Password', { exact: true }).fill('local disposable password');
    await btn(p, 'Create account').click();
    await expect(p.getByRole('heading', { name: 'Welcome, ' + name + '.' })).toBeVisible({ timeout: 15000 });
  };
  const contexts = await Promise.all(
    [0, 1].map(() => browser.newContext({ viewport: info.project.use.viewport! })),
  );
  const read = (sql: string) => {
    const db = new DatabaseSync(path.join(root, 'vol', 'accounts.sqlite'), { readOnly: true });
    try {
      return db.prepare(sql).all();
    } finally {
      db.close();
    }
  };
  try {
    const a = await contexts[0]!.newPage(),
      b = await contexts[1]!.newPage();
    await a.goto(origin);
    await link(a, 'Create account').click();
    await signup(a, 'Alice');
    await btn(a, 'Add my videos').click();
    await skipFirstTour(a);
    await a.locator('input[type=file]').setInputFiles('fixtures/cleared/room-01.mp4');
    await btn(a, 'Add recording').click();
    await expect(a.locator('.cs-recording-item')).toHaveCount(1, { timeout: 15000 });
    if (interruptRun) {
      await btn(a, 'Turn on private discovery').click();
      await btn(a, 'Find another angle').click();
      await a.getByLabel('Name your wish (optional)').fill('My other view of the drawing');
      await a.getByRole('checkbox', { name: /Allow a third-party AI service/ }).check();
      await btn(a, 'Search my library').click();
      await btn(a, 'Keep looking').click();
      await expect(btn(a, 'Cancel wish')).toBeVisible();
    }
    await visit(a, 'Events');
    await link(a, 'Create event').click();
    await a.getByLabel('Event name').fill('Drawing workshop');
    await a.getByLabel(/Allow automatic sound comparisons/).check();
    await btn(a, 'Create event').click();
    await btn(a, 'Create invitation link').click();
    await b.goto(await a.getByLabel('Invitation link', { exact: true }).inputValue());
    await signup(b, 'Jon');
    await btn(b, 'Review event invitation').click();
    await b.getByLabel(/Allow automatic sound comparisons/).check();
    await btn(b, 'Join event').click();
    await link(b, 'Add videos').click();
    await b.route('https://account.box.com/**', async (r) => {
      const url = new URL(r.request().url());
      const callback = new URL(url.searchParams.get('redirect_uri')!);
      expect(callback.origin).toBe(origin);
      callback.searchParams.set('state', url.searchParams.get('state')!);
      callback.searchParams.set('code', 'fixture');
      await r.fulfill({ status: 303, headers: { location: callback.href } });
    });
    await btn(b, 'Connect Box').click();
    await btn(b, 'Continue to Box').click();
    await b.getByLabel('All videos I own').check();
    await btn(b, 'Add to library').click();
    await expect(b.locator('.box-stats').filter({ hasText: /0 videos.*Checked/ })).toBeVisible({ timeout: 12000 });
    await link(a, 'Open event').click();
    await link(a, 'Find another angle').click();
    const mark = a.getByRole('slider', { name: /Marked instant/ });
    await mark.press('Home');
    for (let i = 0; i < 5; i++) await mark.press('PageUp');
    const instant = Number(await mark.inputValue());
    await a.getByLabel('Private note').fill('Who caught the drawing?');
    await a.getByLabel(/Allow a third-party AI service/).check();
    await btn(a, 'Search this event').click();
    await btn(a, 'Keep looking').click();
    await expect(a.getByText(/Watching for new recordings/)).toBeVisible();
    const wish = read("SELECT id FROM event_wishes WHERE origin='wish'")[0]!.id;
    await a.screenshot({ path: info.outputPath('waiting.png'), fullPage: true, scale: 'css' });
    await Promise.all([a.close(), b.close()]);
    await stop();
    for (const c of contexts) await c.close();
    const closed = Date.now();
    expect(contexts.flatMap((c) => c.pages())).toHaveLength(0);
    if (!natural) {
      advance = 901000;
      fs.writeFileSync(path.join(root, interruptRun ? 'interrupt' : 'outage'), '');
    }
    const wake = promisify(execFile)(
      process.execPath,
      ['tests/support/idle-wake.mjs', origin, String(wait)],
      { env, windowsHide: true },
    );
    expect(child).toBeUndefined();
    if (natural) await new Promise((resolve) => setTimeout(resolve, 60000));
    fs.copyFileSync('fixtures/cleared/seat-01.mp4', path.join(folder, 'arrival.mp4'));
    const arrival = Date.now();
    console.log('US2 idle', { closed, arrival, wait });
    let receipt = JSON.parse((await wake).stdout);
    if (interruptRun) {
      expect(receipt.recovered).toBe(1);
      expect(receipt.attempts).toBe(2);
    } else if (!natural) {
      expect(receipt.deferred).toBe(2);
      expect(read('SELECT wish FROM event_clips')).toHaveLength(0);
      expect(JSON.parse(String(read("SELECT data FROM event_wishes WHERE origin='wish'")[0]!.data)).status).toBe('interrupted');
      await stop();
      advance += 901000;
      receipt = JSON.parse(
        (
          await promisify(execFile)(process.execPath, ['tests/support/idle-wake.mjs', origin, '0'], {
            env,
            windowsHide: true,
          })
        ).stdout,
      );
    }
    const clips = read("SELECT c.wish FROM event_clips c JOIN event_wishes w ON w.id=c.wish WHERE c.state='pending' AND w.origin='wish'");
    const result = JSON.parse(String(read("SELECT data FROM event_wishes WHERE origin='wish'")[0]!.data));
    console.log('US2 cold receipt', {
      receipt,
      reviews: clips.length,
      sameWish: clips[0]?.wish === wish,
      beforeReturn: Date.now(),
      instant,
      trigger: result.history.at(-1).trigger,
    });
    expect(cold).toEqual(
      natural ? ['/', '/internal/reconcile'] : ['/', '/internal/reconcile', '/internal/reconcile'],
    );
    expect(receipt.completed).toBeGreaterThanOrEqual(2);
    expect(receipt.deferred).toBe(0);
    expect(receipt.started).toBeGreaterThanOrEqual(arrival + (interruptRun ? 901000 : advance));
    expect(receipt.finished).toBeLessThanOrEqual(Date.now() + advance);
    expect(clips).toEqual([{ wish }]);
    expect(result.instantMs).toBe(instant);
    expect(result.history.at(-1).trigger).toBe('scheduled');
    expect(contexts.flatMap((c) => c.pages())).toHaveLength(0);
    contexts.splice(
      0,
      2,
      ...(await Promise.all([0, 1].map(() => browser.newContext({ viewport: info.project.use.viewport! })))),
    );
    const returning = await contexts[0]!.newPage();
    await returning.goto(origin);
    await signIn(returning, 'alice', 'local disposable password');
    if (interruptRun) {
      await visit(returning, 'Wishes');
      await btn(returning, 'Search history').click();
      const history = returning.getByRole('dialog', { name: 'Search history' });
      await expect(history).toContainText('Scheduled check');
      await expect(history).toContainText('No new recordings to compare.');
      await expect(btn(returning, 'Show both sides')).toHaveCount(0);
      await returning.screenshot({
        path: info.outputPath('private-history.png'),
        scale: 'css',
        animations: 'disabled',
      });
      await returning.keyboard.press('Escape');
      await btn(returning, 'Cancel wish').click();
      await expect(btn(returning, 'Cancel wish')).toHaveCount(0);
    }
    await visit(returning, 'Events');
    await returning.getByRole('link', { name: /Drawing workshop/ }).click();
    await btn(returning, 'Search history and settings').click();
    const schedule = returning.getByRole('dialog', { name: 'Search history and settings' });
    await expect(schedule.getByText(/Scheduled check/).first()).toBeVisible();
    await expect(schedule.getByText('Who caught the drawing?')).toBeVisible();
    await returning.screenshot({ path: info.outputPath('scheduled.png'), scale: 'css', animations: 'disabled' });
    await schedule.getByRole('button', { name: 'Remove search' }).click();
    await expect(schedule.getByRole('button', { name: 'Yes, remove search' })).toBeVisible();
    await returning.keyboard.press('Escape');
    await expect(btn(returning, 'Search history and settings')).toBeFocused();
    const owner = await contexts[1]!.newPage();
    await owner.goto(origin);
    await signIn(owner, 'jon', 'local disposable password');
    await visit(owner, 'Events');
    await owner.getByRole('link', { name: /Ready for review/ }).click();
    await expect(owner.getByRole('link', { name: /Alice’s moment/ })).toHaveCount(1);
    await expect(owner.getByRole('link', { name: /Automatic discovery/ })).toHaveCount(1);
    await expect(owner.getByText(/Who caught the drawing/)).toHaveCount(0);
  } finally {
    for (const c of contexts) await c.close();
    proxy.closeAllConnections();
    proxy.close();
    await stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 });
  }
});

test('US2 cancellation or visit expiry during delivery stops a late private review', async ({
  page,
}, info) => {
  test.setTimeout(50000);
  const expire = !!info.project.use.isMobile;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-retire-'));
  const server = createServer();
  let openResponses = 0;
  server.on('request', (_req, res) => {
    openResponses++;
    res.once('close', () => { openResponses--; });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error();
  const origin = 'http://127.0.0.1:' + addr.port;
  const { box, flags, data } = testFolder();
  flags.deletion = true;
  const { index, state } = fakeIndex();
  let offset = 0;
  let proceed!: () => void;
  const held = new Promise<void>((resolve) => {
    proceed = resolve;
  });
  const send = box.request;
  box.request = async (url, init) => {
    const response = await send(url, init);
    if (url.endsWith('/upload/files/content')) await held;
    return response;
  };
  const demo = await demoApplication(
    root,
    origin,
    { boxes: [box], index },
    Date.now() + 3600000,
    () => Date.now() + offset,
    undefined,
    testPlanner,
  );
  server.on('request', demo.app);
  try {
    await page.goto(origin);
    await page.getByRole('button', { name: 'Try Countershot' }).first().click();
    await expect(page.getByText('Local test Alex')).toBeVisible({ timeout: 18000 });
    await visit(page, 'Wishes');
    await expect(page.getByRole('button', { name: 'Cancel wish' })).toBeVisible();
    const dir = demo.slots.directory(demo.slots.active()[0]!.generation);
    await switchRole(page, 'Jo');
    await page
      .locator('.demo-arrivals article')
      .filter({ hasText: 'Garden camera' })
      .getByRole('button', { name: 'Add to Box' })
      .click();
    await expect.poll(() => data.size).toBe(1);
    if (!expire) {
      await switchRole(page, 'Alex');
      await page.getByRole('button', { name: 'Cancel wish' }).click();
      await expect(page.getByRole('button', { name: 'Cancel wish' })).toHaveCount(0);
      await expect(page.locator('.cs-wish-list')).toContainText(/Closed|isn't available/);
    }
    await page.close();
    if (expire) offset += 61 * 60000;
    proceed();
    await demo.tick();
    const db = new DatabaseSync(path.join(dir, 'b', 'store.sqlite'), { readOnly: true });
    try {
      expect(db.prepare('SELECT count(*) n FROM reviews').get()?.n).toBe(0);
      expect(db.prepare('SELECT count(*) n FROM search_effects').get()?.n).toBe(0);
    } finally {
      db.close();
    }
    offset = 61 * 60000;
    let retried = false;
    await expect
      .poll(
        async () => {
          await demo.tick();
          // Chrome can close the tab before the last response finishes. The
          // first sweep then reserves this slot for a retry after 15 seconds.
          if (!retried && demo.slots.counts()[0]?.status === 'quarantine') {
            expect(demo.slots.active()).toHaveLength(0);
            expect(demo.slots.unused()).toHaveLength(0);
            // Do not fast-forward the retry while media is still streaming.
            if (openResponses === 0) {
              offset += 16000;
              retried = true;
            }
          }
          return demo.slots.unused().length;
        },
        { timeout: 12000 },
      )
      .toBe(1);
    expect(data.size).toBe(0);
    expect(state.docs.size).toBe(0);
    console.log('US2 late delivery', { expire, reviews: 0, files: data.size, vectors: state.docs.size });
  } finally {
    proceed();
    server.closeAllConnections();
    server.close();
    await demo.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 });
  }
});

test('US2 visitor scheduled verification is separate from the Add to Box queue', async ({
  browser,
}, info) => {
  test.setTimeout(60000);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-staged-'));
  const root = path.join(home, '.countershot-demo', 'visitors');
  fs.mkdirSync(root, { recursive: true });
  let worker: ReturnType<typeof createServer> | undefined;
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error();
  const origin = 'http://127.0.0.1:' + addr.port;
  const { box, flags, data } = testFolder();
  const { index, state } = fakeIndex();
  const context = await browser.newContext({ viewport: info.project.use.viewport! });
  flags.deletion = true;
  let offset = 0;
  const clock = () => Date.now() + offset;
  const end = clock() + 3600000;
  const start = () =>
    demoApplication(root, origin, { boxes: [box], index }, end, clock, undefined, testPlanner);
  let demo = await start();
  server.on('request', demo.app);
  try {
    const first = await context.newPage();
    await first.goto(origin);
    await first.getByRole('button', { name: 'Try Countershot' }).first().click();
    await expect(first.getByText('Local test Alex')).toBeVisible({ timeout: 18000 });
    await visit(first, 'Wishes');
    const drawing = first.getByRole('region', { name: 'The first look' });
    await expect(drawing.getByText(/even with this tab closed/)).toBeVisible();
    await expect(drawing.getByRole('button', { name: 'Add recordings as Jo' })).toBeVisible();
    await expect(drawing.getByRole('button', { name: 'Show both sides' })).toHaveCount(0);
    const dir = demo.slots.directory(demo.slots.active()[0]!.generation);
    await first.close();
    server.off('request', demo.app);
    await demo.stop();
    const closed = clock();
    // The private staging tool writes the verified bytes. No browser route,
    // review, scan, or queue job is created by this external fixture step.
    const stage = await openOwners(dir, box, index, await clearedMedia(), () => {}, clock, testPlanner);
    const id = stage.cluster.stores.a.db.prepare('SELECT wish_id FROM wishes').get()!.wish_id;
    try {
      await stage.stageForSchedule('seat-01');
      expect(stage.cluster.stores.b.db.prepare('SELECT 1 FROM reviews').get()).toBeUndefined();
    } finally {
      await stage.cluster.stop();
    }
    offset = 901000;
    demo = await start();
    server.on('request', demo.app);
    worker = await visitorWorker(root, end, demo.reconcile);
    const wake = async () =>
      JSON.parse(
        (
          await promisify(execFile)(process.execPath, ['infra/demo-schedule.mjs', '--visitors'], {
            env: { ...process.env, USERPROFILE: home, HOME: home },
            windowsHide: true,
          })
        ).stdout,
      );
    const receipt = await wake();
    expect(receipt).toMatchObject({ scheduled: 1, queued: 0, deferred: 0 });
    expect((await wake()).scheduled).toBe(0);
    expect(context.pages()).toHaveLength(0);
    const db = new DatabaseSync(path.join(dir, 'b', 'store.sqlite'), { readOnly: true });
    try {
      expect(db.prepare('SELECT 1 FROM demo_checks').get()).toBeUndefined();
      expect(db.prepare('SELECT wish_alias FROM reviews').all()).toEqual([{ wish_alias: id }]);
      expect(db.prepare('SELECT version FROM arrivals').get()?.version).toBe('21');
      const scan = db.prepare("SELECT started,finished FROM scans WHERE trigger='scheduled'").get()!;
      expect(Date.parse(String(scan.started))).toBeGreaterThan(closed);
      expect(Date.parse(String(scan.finished))).toBeLessThanOrEqual(clock());
      console.log('US2 scheduled visitor', {
        closed,
        receipt,
        scan,
        oneOriginalReview: true,
        beforeReturn: clock(),
      });
    } finally {
      db.close();
    }
    const page = await context.newPage();
    await page.goto(origin);
    await visit(page, 'Wishes');
    await page.getByRole('button', { name: 'View history' }).press('Enter');
    await expect(page.locator('.cs-history')).toBeVisible();
    await expect(page.locator('.cs-history')).toContainText('Scheduled check');
    await page.keyboard.press('Escape');
    await expect(page.locator('.cs-wish-list')).toContainText('Marked at 5.2 s');
    await page.screenshot({ path: info.outputPath('scheduled-visitor.png'), scale: 'css', fullPage: true });
    await expect(page.getByRole('button', { name: 'Show both sides' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Review as Jo' }).click();
    await expect(page.getByText('Private proposal for Alex')).toHaveCount(1);
    await page.close();
    offset = 61 * 60000;
    await demo.tick();
    expect(data.size).toBe(0);
    expect(state.docs.size).toBe(0);
  } finally {
    worker?.close();
    await context.close();
    server.closeAllConnections();
    server.close();
    await demo.stop();
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 4 });
  }
});
