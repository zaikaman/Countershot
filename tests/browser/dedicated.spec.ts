import { expect, test, type Page } from '@playwright/test';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { createWorkspaces } from '../../server/workspaces.js';
import { testPlanner } from '../support/workspace-planner.js';
import { inventory, localWorker, personalClock } from '../support/personal-inventory.js';

async function startWorkspace({
  config = inventory(1), visitor, clock = personalClock, intercept,
}: {
  config?: ReturnType<typeof inventory>;
  visitor?: string;
  clock?: () => number;
  intercept?: (route: string, response: Response) => Promise<void>;
} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-dedicated-'));
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Missing origin');
  const origin = 'http://127.0.0.1:' + address.port;
  const worker = await localWorker(root, origin, config, 0);
  const service = createWorkspaces(root, origin, undefined, undefined, undefined, testPlanner,
    visitor, undefined, undefined, {}, undefined, config, async (url, init) => {
      const route = new URL(url).pathname;
      const response = await fetch(worker.url + route, init);
      await intercept?.(route, response);
      return response;
    }, clock);
  server.on('request', service.app);
  return {
    origin, worker,
    async stop() {
      server.closeAllConnections();
      server.close();
      await service.stop();
      await worker.stop();
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}

async function register(page: Page, origin: string, name: string, invitation = '') {
  await page.goto(invitation || origin+'/signup');
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Username').fill(name);
  await page.getByLabel('Password',{exact:true}).fill('test password only');
  await page.getByRole('button',{ name: 'Create account' }).click();
  await expect(page.getByRole('heading', {name: 'Welcome, ' + name + '.'})).toBeVisible();
}

test('dedicated opt-in, lost response, sample comparison, pause, removal and exhausted inventory',async({page},info)=>{
  test.setTimeout(90000);
  const setup = Promise.withResolvers<void>();
  const comparing = Promise.withResolvers<void>();
  const finishComparison = Promise.withResolvers<void>();
  let first = true;
  const { origin, worker, stop } = await startWorkspace({
    async intercept(route, response) {
      if (route === '/compare') {
        comparing.resolve();
        await finishComparison.promise;
      }
      if (first) {
        first = false;
        await response.body?.cancel();
        await setup.promise;
        throw Error('Lost setup acknowledgement');
      }
    },
  });
  try {
    const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
    const form=page.locator('#personal-sprite');
    const status=form.getByRole('status');
    const snap=async(name:string)=>{
      await page.evaluate(()=>document.fonts.ready);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await expect(form).not.toContainText(/sprites\.app|fm2_|cs-personal/);
      await form.screenshot({path:info.outputPath(name+'.png'),scale:'css',animations:'disabled'});
    };
    const agent = page.getByRole('region', { name: 'Your Countershot agent' });
    const actions: unknown[] = [];
    page.on('request', request => {
      if (request.method() === 'POST' && request.url() === origin + '/api/account') {
        const body = request.postDataJSON();
        if (body.action === 'sprite') actions.push(body);
      }
    });
    await register(page, origin, 'first-owner');
    await expect(page.locator('.run-actions .cs-button--primary')).toHaveText('Set up my Sprite');
    await expect(page.getByRole('main')).toContainText('private Fly Sprite');
    await page.getByRole('button',{ name: 'Set up my Sprite' }).press('Enter');
    await expect(page).toHaveURL(origin+'/app#setup');
    await expect(page.locator('#view-setup')).toBeFocused();
    await expect(page.locator('#rename')).toHaveCount(0);
    await expect(form.getByRole('checkbox')).not.toBeChecked();
    await click('Activate my Sprite');
    await expect(form.getByRole('checkbox')).toBeFocused();
    expect(actions).toEqual([]);
    await snap('permission');
    expect(worker.journal()).toBeNull();
    await form.getByRole('checkbox').check();
    await click('Activate my Sprite');
    await expect(status).toContainText('Setting up your Sprite');
    expect(actions).toEqual([{action:'sprite', current:'activate', enabled:true}]);
    await expect(form.getByRole('button',{name:'Try two sample videos'})).toHaveCount(0);
    await page.reload();
    await expect(status).toContainText('Setting up your Sprite');
    await snap('setup');
    setup.resolve();
    await expect(status).toContainText('Setup interrupted',{timeout:10000});
    await snap('retry');
    const id=worker.journal().binding.agent;
    await expect(form.getByRole('checkbox')).not.toBeChecked();
    await form.getByRole('checkbox').check();
    await click('Retry setup');
    await expect(status).toContainText('Your Sprite is ready',{timeout:10000});
    expect(worker.journal().binding.agent).toBe(id);
    await expect(form.locator('.cs-button--primary')).toHaveText('Try two sample videos');
    await expect(form.getByRole('link',{name:'Add my own videos'})).toHaveAttribute('href','#recordings');
    await snap('ready');
    const returning = await page.context().newPage();
    await returning.goto(origin+'/app');
    const home = returning.locator('.home-agent');
    await expect(home).toContainText('Your private Fly Sprite is ready');
    await expect(home).toContainText('No verified comparisons yet');
    await expect(home.locator('time')).toHaveCount(0);
    await expect(returning.getByRole('button',{name:'Try two sample videos'})).toBeVisible();
    await click('Try two sample videos');
    await comparing.promise;
    await returning.reload();
    await expect(home).toContainText('Checking for matching moments');
    await expect(home).not.toContainText('Sprite is ready');
    await expect(home.locator('time')).toHaveCount(0);
    finishComparison.resolve();
    await returning.close();
    const pair=page.locator('#personal-matches .discovery-pair');
    await expect(pair).toContainText('The drawing',{timeout:30000});
    await expect(pair).toContainText('Across the table');
    await expect(pair).toContainText('Show both sides');
    expect(worker.journal().count).toBeGreaterThan(0);
    const profile = page.waitForResponse(r => r.url() === origin+'/api/account' && r.ok());
    await page.goto(origin+'/app#home');
    const { sprite } = await (await profile).json();
    expect(sprite.verified).toBeGreaterThan(0);
    expect(sprite.checked).toBeGreaterThan(0);
    await expect(agent).toContainText(sprite.verified + ' verified comparison');
    await expect(agent.locator('time')).toHaveAttribute('datetime', new Date(sprite.checked).toISOString());
    await expect(agent).not.toContainText(/sprites\.app|fm2_|cs-personal|checking for matching moments/i);
    await expect(page.locator('.home-pair')).toContainText('Show both sides');
    await expect(page.getByRole('link',{name:'View discoveries'})).toHaveAttribute('href','#discoveries');
    await agent.getByRole('link',{ name:'Manage agent' }).click();
    await expect(form).toContainText('Last checked');
    await snap('compared');
    await click('Pause Sprite');
    await expect(status).toContainText('Paused');
    await page.goto(origin+'/app#home');
    await expect(agent).toContainText('Paused');
    await expect(agent).not.toContainText('Sprite is ready');
    await agent.getByRole('link',{name:'Manage agent'}).click();
    await expect(form.getByRole('checkbox')).not.toBeChecked();
    await form.getByRole('checkbox').check();
    await click('Resume my Sprite');
    await expect(status).toContainText('Your Sprite is ready',{timeout:10000});
    expect(worker.journal().binding.agent).toBe(id);
    await click('Remove Sprite');
    await click('Confirm removal');
    await expect(status).toContainText('Access removed',{timeout:10000});
    await snap('removed');
    await click('Use standard discovery');
    await expect(form.getByText('Use standard discovery')).toHaveCount(0);
    await page.context().clearCookies();
    await register(page, origin, 'next-owner');
    await expect(page.getByRole('status')).toContainText('temporarily unavailable');
    await expect(page.getByRole('main')).not.toContainText('All personal Sprites are taken');
    await click('Continue without a Sprite');
    await expect(page.getByRole('link',{name:'Add my videos'})).toBeVisible();
    await expect(agent).toHaveCount(0);
    await page.goto(origin+'/app#account');
    await expect(status).toContainText('Temporarily unavailable');
    await expect(form).not.toContainText('All personal Sprites are taken');
    await expect(form.getByRole('checkbox')).toHaveCount(0);
    await snap('waiting');
    expect(worker.journal().state).toBe('removed');
  } finally {
    setup.resolve();
    finishComparison.resolve();
    await stop();
  }
});

test('a new owner can skip setup, use standard discovery and return to opt in', async ({ page }) => {
  const config = inventory(1);
  let expired = false;
  const { origin, worker, stop } = await startWorkspace({
    config, clock: () => expired ? config.expires : personalClock(),
  });
  try {
    await register(page, origin, 'skip-owner');
    await page.getByRole('button', { name: 'Continue without a Sprite' }).press('Enter');
    await expect(page.getByRole('link', { name: 'Connect with a friend' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Start or join a private event' })).toBeVisible();
    await expect(page.locator('.home-agent, .cs-tour')).toHaveCount(0);
    const menu = page.getByRole('button', { name: 'Menu' });
    if (await menu.isVisible()) await menu.press('Enter');
    const nav = page.getByRole('navigation', { name: 'Workspace' });
    await expect(nav.getByRole('group', { name: 'Your videos' }).getByRole('link'))
      .toHaveText(['Home', 'Library', 'Discoveries', 'Wishes']);
    await expect(nav.getByRole('group', { name: 'Sharing' }).getByRole('link', { name: 'Events' })).toBeVisible();
    await nav.getByRole('link', { name: 'Discoveries' }).press('Enter');
    await page.getByRole('button', { name: 'Turn on private discovery' }).click();
    await expect(page.getByText('Private discovery checks new videos automatically.')).toBeVisible();
    await page.goto(origin + '/app');
    await page.getByRole('link', { name: 'Set up my Sprite' }).click();
    const form = page.locator('#personal-sprite');
    await expect(form.getByRole('checkbox')).not.toBeChecked();
    expect(worker.journal()).toBeNull();
    await form.getByRole('checkbox').check();
    await form.getByRole('button', { name: 'Activate my Sprite' }).click();
    await expect(form.getByRole('status')).toContainText('Your Sprite is ready', { timeout: 10000 });
    await page.getByRole('link', { name: 'Go home' }).click();
    await expect(page.locator('.home-agent')).toContainText('No verified comparisons yet');
    await page.getByRole('link', { name: 'Add my own videos' }).click();
    await expect(page.getByRole('heading', { name: 'Your library' })).toBeVisible();
    await page.goto(origin + '/app#home');
    expired = true;
    await page.reload();
    await expect(page.locator('.home-agent')).toContainText('Access expired');
    await expect(page.getByRole('button', { name: 'Try two sample videos' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Manage agent' }).click();
    await form.getByRole('button', { name: 'Use standard discovery' }).click();
    await expect(form.getByRole('button', { name: 'Use standard discovery' })).toHaveCount(0);
  } finally {
    await stop();
  }
});

test('event and partner invitations take priority over eligible Sprite setup', async ({ page, browser }) => {
  const { origin, worker, stop } = await startWorkspace();
  const friend = await browser.newPage();
  try {
    await register(page, origin, 'alex-host');
    await page.getByRole('button', { name: 'Continue without a Sprite' }).click();
    await page.getByRole('link', { name: 'Start or join a private event' }).click();
    await page.getByRole('link', { name: 'Create event' }).click();
    await page.getByLabel('Event name').fill('The workshop');
    await page.getByRole('checkbox', { name: /Allow automatic sound comparisons/ }).check();
    await page.getByRole('button', { name: 'Create event' }).click();
    await page.getByRole('button', { name: 'Create invitation link' }).click();
    const event = await page.getByLabel('Invitation link', { exact: true }).inputValue();
    await register(friend, origin, 'jo-guest', event);
    await expect(friend.locator('.run-actions .cs-button--primary')).toHaveText('Review event invitation');
    await friend.getByRole('button', { name: 'Review event invitation' }).click();
    await expect(friend.getByText(/Hosted by alex-host/)).toBeVisible();
    await expect(friend.getByRole('checkbox', { name: /Allow automatic sound comparisons/ })).not.toBeChecked();
    await friend.context().clearCookies();
    await page.goto(origin + '/app#home');
    await page.getByRole('link', { name: 'Connect with a friend' }).click();
    await page.getByRole('button', { name: 'Create invite link' }).click();
    const partner = await page.getByLabel('Invitation link').inputValue();
    await register(friend, origin, 'marie-partner', partner);
    await expect(friend.locator('.run-actions .cs-button--primary')).toHaveText('Review connection');
    await friend.getByRole('button', { name: 'Review connection' }).click();
    await expect(friend.getByLabel(/Allow sound pattern/)).not.toBeChecked();
    expect(worker.journal()).toBeNull();
  } finally {
    await friend.close();
    await stop();
  }
});

test('restricted enrollment offers the independent public demo and makes no assignment', async ({ page }) => {
  const visitor = 'http://localhost:45678';
  const config = { ...inventory(2), trialOwners: ['a'.repeat(64), 'b'.repeat(64)] };
  const { origin, worker, stop } = await startWorkspace({ config, visitor });
  try {
    await page.route('**/demo-status', route => route.fulfill({ json: { availability: 'available' } }));
    await register(page, origin, 'restricted-owner');
    await expect(page.getByRole('status')).toContainText('temporarily unavailable');
    await expect(page.getByRole('main')).not.toContainText(/taken|capacity|full/i);
    await expect(page.getByRole('button', { name: 'Set up my Sprite' })).toHaveCount(0);
    const demo = page.getByRole('link', { name: 'Try the public demo' });
    await expect(demo).toHaveAttribute('href', visitor + '/#sample');
    await expect(demo).toHaveAttribute('rel', 'noreferrer');
    await page.getByRole('button', { name: 'Continue without a Sprite' }).click();
    await expect(page.getByRole('link', { name: 'Add my videos' })).toBeVisible();
    await page.goto(origin + '/app#account');
    await expect(demo).toBeVisible();
    await expect(page.locator('#personal-sprite input')).toHaveCount(0);
    expect(worker.journal()).toBeNull();
  } finally {
    await stop();
  }
});
