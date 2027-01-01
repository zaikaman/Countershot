import { install } from '../integration/owner-fixture.js';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { createServer } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWorkspaces } from '../../server/workspaces.js';
import { testPlanner } from '../support/workspace-planner.js';
import { skipFirstTour, clearedUpload, type ClearedAlias } from '../support/discovery.js';

const button = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' });
const password = 'event discovery test passphrase';

async function boot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-ev-browser-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error('No address');
  const origin = 'http://127.0.0.1:' + addr.port;
  let service = createWorkspaces(root, origin, undefined, undefined, undefined, testPlanner);
  server.on('request', service.app);
  return {
    origin,
    async enroll(event: string, revision: number) {
      server.off('request', service.app);
      await service.stop();
      const agents = await install(root,origin,event,revision);
      service = createWorkspaces(root,origin,undefined,undefined,undefined,testPlanner,
        undefined,undefined,undefined,{},agents.pilot);
      server.on('request',service.app);
      return agents;
    },
    async stop() {
      server.closeAllConnections();
      server.close();
      await service.stop();
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    },
  };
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

async function visit(p: Page, name: string) {
  await expect(p.locator('#workspace-navigation')).toBeAttached();
  if (await button(p, 'Menu').isVisible()) await button(p, 'Menu').click();
  await p
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('link', { name: new RegExp('^' + name) })
    .click();
  await expect(p.locator('nav[aria-label="Workspace"] a[aria-current="page"]')).toHaveText(new RegExp('^' + name));
}

async function signup(p: Page, origin: string, name: string, username: string) {
  await p.goto(origin + '/signup');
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

async function trimAndPlayPreview(p: Page, margin = 0.5) {
  const startInput = p.getByLabel('Start (seconds)');
  const endInput = p.getByLabel('End (seconds)');
  const min = Number(await startInput.getAttribute('min'));
  const maxStart = Number(await startInput.getAttribute('max'));
  const minEnd = Number(await endInput.getAttribute('min'));
  const maxEnd = Number(await endInput.getAttribute('max'));
  const startVal = Math.max(min, Number((maxStart - margin).toFixed(3)));
  const endVal = Math.min(maxEnd, Number(Math.max(minEnd + margin, startVal + 1.2).toFixed(3)));
  await startInput.fill(String(startVal));
  await endInput.fill(String(endVal));
  await button(p, 'Prepare preview').click();
  const preview = p.locator('video[aria-label="Exact clip preview"]');
  await expect(preview).toBeVisible({ timeout: 30000 });
  const src = (await preview.getAttribute('src'))!;
  // Play the full trimmed preview muted so HTMLVideoElement.played unlocks audience approval.
  await preview.evaluate(async (node) => {
    const v = node as HTMLVideoElement;
    v.muted = true;
    v.currentTime = 0;
    await v.play();
  });
  await expect(p.getByRole('group', { name: 'Who can watch?' }).or(p.locator('fieldset:has(legend:text("Who can watch?"))'))).toBeVisible({
    timeout: 20000,
  });
  return src;
}

test('proactive event discovery enforces owner-only previews, declines, late-joiner denial and <2s revocation', async ({
  browser,
}, info) => {
  test.setTimeout(120000);
  const service = await boot();
  const isPhone = info.project.use.isMobile === true;
  const ctxOpts = isPhone
    ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
    : { viewport: { width: 1280, height: 800 } };
  const [alexCtx, joCtx, kaiCtx, tamCtx] = await Promise.all([
    browser.newContext(ctxOpts),
    browser.newContext(ctxOpts),
    browser.newContext(ctxOpts),
    browser.newContext(ctxOpts),
  ]);
  const alex = await alexCtx.newPage();
  const jo = await joCtx.newPage();
  const kai = await kaiCtx.newPage();
  const tam = await tamCtx.newPage();
  try {
    await signup(alex, service.origin, 'Alex', 'evd-alex');
    await signup(jo, service.origin, 'Jo', 'evd-jo');
    await signup(kai, service.origin, 'Kai', 'evd-kai');
    await signup(tam, service.origin, 'Tam', 'evd-tam');

    // Upload before joining so joining triggers immediate zero-wish discovery.
    await uploadClip(alex, 'room-01');
    await uploadClip(jo, 'seat-01');

    await visit(alex, 'Events');
    await alex.getByRole('link', { name: 'Create event', exact: true }).last().click();
    await alex.getByLabel('Event name').fill('Surprise dinner');
    const createConsent = alex.getByRole('checkbox', { name: /Allow automatic sound comparisons/ });
    await expect(createConsent).not.toBeChecked();
    await createConsent.check();
    await button(alex, 'Create event').click();
    await button(alex, 'Create invitation link').click();
    const inviteLink = await alex.getByLabel('Invitation link', { exact: true }).inputValue();

    // Jo joins explicitly with consent. Zero wishes created.
    await jo.goto(inviteLink);
    const joinConsent = jo.getByRole('checkbox', { name: /Allow automatic sound comparisons/ });
    await expect(joinConsent).not.toBeChecked();
    await joinConsent.check();
    await button(jo, 'Join event').click();

    await visit(alex, 'Events');
    await alex.getByRole('link', { name: /Surprise dinner/ }).click();
    await expect(alex.getByRole('link', { name: /Automatic discovery/ }).first()).toBeVisible({
      timeout: 30000,
    });
    await expect(alex.getByRole('heading', { name: 'Your searches' })).toHaveCount(0);
    await expect(jo.getByRole('link', { name: /Automatic discovery/ }).first()).toBeVisible({
      timeout: 30000,
    });
    await expect(jo.getByRole('heading', { name: 'Your searches' })).toHaveCount(0);
    await snap(alex, info, 'event-auto-review-list');

    // Third member Kai joins later and uploads a matching clip -> attaches to same discovery, then declines.
    await kai.goto(inviteLink);
    await kai.getByRole('checkbox', { name: /Allow automatic sound comparisons/ }).check();
    await button(kai, 'Join event').click();
    await uploadClip(kai, 'seat-01');
    await visit(kai, 'Events');
    await kai.getByRole('link', { name: /Surprise dinner/ }).click();
    await expect(kai.getByRole('link', { name: /Automatic discovery/ }).first()).toBeVisible({
      timeout: 30000,
    });
    await kai.getByRole('link', { name: /Automatic discovery/ }).first().click();
    await expect(kai.getByText('Only you can see this', { exact: true })).toBeVisible();
    await expect(kai.getByRole('heading', { name: 'Automatic discovery', exact: true })).toBeVisible();
    await button(kai, 'Decline').click();
    await button(kai, 'Yes, decline').click();
    await expect(kai.getByRole('link', { name: /Automatic discovery/ })).toHaveCount(0);
    await kai.reload();
    await expect(kai.getByRole('link', { name: /Automatic discovery/ })).toHaveCount(0);

    // Alex trims, previews, confirms non-owner gets 404 on preview URL, and approves specifically for Jo.
    await alex.getByRole('link', { name: /Automatic discovery/ }).first().click();
    await expect(alex.getByText('Only you can see this', { exact: true })).toBeVisible();
    await expect(alex.getByRole('heading', { name: 'Automatic discovery', exact: true })).toBeVisible();
    const alexPreviewSrc = await trimAndPlayPreview(alex);
    await snap(alex, info, 'event-review-editor');
    expect((await jo.request.get(service.origin + alexPreviewSrc)).status()).toBe(404);
    expect((await tam.request.get(service.origin + alexPreviewSrc)).status()).toBe(404);
    await alex.getByRole('checkbox', { name: /Jo.*@evd-jo/ }).check();
    await button(alex, 'Review sharing').click();
    await expect(alex.getByText(/New members won’t get access\./)).toBeVisible();
    await button(alex, 'Approve and share').click();
    await expect(alex.getByText(/Shared with @evd-jo/)).toBeVisible();

    // Jo approves for Alex as well so Alex has a surviving angle when Jo withdraws.
    await jo.getByRole('link', { name: /Automatic discovery/ }).first().click();
    await trimAndPlayPreview(jo);
    await jo.getByRole('checkbox', { name: /Alex.*@evd-alex/ }).check();
    await button(jo, 'Review sharing').click();
    await button(jo, 'Approve and share').click();
    await expect(jo.getByText(/Shared with @evd-alex/)).toBeVisible();

    // Tam joins late and must see zero shared moments.
    await tam.goto(inviteLink);
    await tam.getByRole('checkbox', { name: /Allow automatic sound comparisons/ }).check();
    await button(tam, 'Join event').click();
    await expect(tam.getByRole('heading', { name: 'Shared moments' })).toHaveCount(0);
    await expect(tam.getByRole('button', { name: /Watch clip|Show both sides/ })).toHaveCount(0);

    // Alex opens the approved multi-angle discovery (both angles) while Jo withdraws access.
    await visit(alex, 'Events');
    await alex.getByRole('link', { name: /Surprise dinner/ }).click();
    await expect(alex.getByRole('heading', { name: 'Shared moments' })).toBeVisible({ timeout: 15000 });
    await button(alex, 'Show both sides').click();
    const playerDialog = alex.getByRole('dialog');
    await expect(playerDialog).toBeVisible({ timeout: 10000 });
    await expect(playerDialog.locator('video')).toHaveCount(2);
    await expect(playerDialog.locator('video').first()).toHaveAttribute('src', /\/api\/events\/.*\/media\?revision=/);

    // Jo withdraws access while Alex is actively playing; verify playback stops within 2 seconds.
    const startedRevoke = Date.now();
    await button(jo, 'Withdraw access').click();
    await button(jo, 'Yes, withdraw').click();
    await expect(playerDialog).toBeHidden({ timeout: 2000 });
    const elapsedMs = Date.now() - startedRevoke;
    expect(elapsedMs).toBeLessThan(2000);
    await expect(alex.getByText(/Playback stopped/)).toBeVisible();

    // Jo can still play Alex's surviving approved clip.
    await visit(jo, 'Events');
    await jo.getByRole('link', { name: /Surprise dinner/ }).click();
    await expect(jo.getByRole('heading', { name: 'Shared moments' })).toBeVisible();
    await button(jo, 'Watch clip').click();
    await expect(jo.getByRole('dialog')).toBeVisible();
    await snap(jo, info, 'event-surviving-playback');
    await jo.keyboard.press('Escape');
  } finally {
    await Promise.all([alexCtx.close(), joCtx.close(), kaiCtx.close(), tamCtx.close()]);
    await service.stop();
  }
});

test('private workers finish a wish with both pages closed, then Jo controls synchronized playback',async ({browser},info)=>{
  test.setTimeout(90000);
  const service=await boot();
  const contexts=await Promise.all([browser.newContext(),browser.newContext()]);
  const [a,b]=contexts;
  try {
    const first=await a.newPage(), second=await b.newPage();
    await signup(first,service.origin,'Alex','ev-alex');
    await signup(second,service.origin,'Jo','ev-jo');
    await visit(first,'Events');
    await first.getByRole('link',{name:'Create event',exact:true}).last().click();
    await first.getByLabel('Event name').fill('Private workshop');
    await first.getByLabel(/Allow automatic sound comparisons/).check();
    await button(first,'Create event').click();
    await button(first,'Create invitation link').click();
    await second.goto(await first.getByLabel('Invitation link',{exact:true}).inputValue());
    await second.getByLabel(/Allow automatic sound comparisons/).check();
    await button(second,'Join event').click();
    await expect(second.getByRole('heading',{name:'Private workshop'})).toBeVisible();
    const home=async()=> (await (await b.request.get(service.origin+'/api/events')).json()).events[0];
    const event=await home();
    await Promise.all([first.close(),second.close()]);
    const agents=await service.enroll(event.id,event.revision);
    const url=service.origin+'/app#events/'+event.id;
    const requester=await a.newPage(),contributor=await b.newPage();
    await Promise.all([requester.goto(url),contributor.goto(url)]);
    await uploadClip(requester,'room-01');
    await uploadClip(contributor,'seat-01');
    await visit(requester,'Events');
    await requester.getByRole('link',{name:/Private workshop/}).click();
    await requester.getByRole('link',{name:'Find another angle'}).click();
    const slider=requester.getByRole('slider',{name:/Marked instant/});
    await slider.press('Home');
    for(let n=0;n<5;n++) await slider.press('PageUp');
    const sliderValue=await slider.inputValue();
    await requester.getByLabel('Private note').fill('Who drew this?');
    await requester.getByLabel(/Allow a third-party AI service/).check();
    await button(requester,'Search this event').click();
    await expect(requester.getByText('Who drew this?')).toBeVisible();
    await Promise.all([requester.close(),contributor.close()]);
    expect(contexts.flatMap(c=>c.pages())).toHaveLength(0);
    // Compressed local exec schedule. No hosted automation or provider calls.
    for (const run of [agents.alex,agents.jo]) await new Promise<void>((resolve,reject)=>{
      setTimeout(()=>run().then(()=>resolve(),reject),100);
    });
    expect(contexts.flatMap(c=>c.pages())).toHaveLength(0);
    expect((await home()).reviews).toHaveLength(1);
    const alex=await a.newPage(),jo=await b.newPage();
    await Promise.all([alex.goto(url),jo.goto(url)]);
    await expect(alex.getByRole('heading',{name:'Your searches'})).toBeVisible();
    await expect(alex.getByRole('heading',{name:'For your review'})).toHaveCount(0);
    await expect(button(alex,'Show both sides')).toHaveCount(0);
    await jo.getByRole('link',{name:/Alex’s moment/}).click();
    await expect(jo.getByText('Who drew this?')).toHaveCount(0);
    const preview=await trimAndPlayPreview(jo,2.5);
    expect((await alex.request.get(service.origin+preview)).status()).toBe(404);
    await jo.getByRole('checkbox',{name:/Alex.*@ev-alex/}).check();
    await button(jo,'Review sharing').click();
    await button(jo,'Approve and share').click();
    await expect(button(jo,'Withdraw access')).toBeVisible();
    await expect(button(alex,'Show both sides')).toBeVisible({timeout:15000});
    await button(alex,'Show both sides').click();
    const dialog=alex.getByRole('dialog');
    await expect(dialog.locator('video')).toHaveCount(2);
    await dialog.getByRole('button',{name:'Play',exact:true}).click();
    await expect.poll(()=>dialog.locator('video').evaluateAll(nodes=>nodes.every(n=>
      !(n as HTMLVideoElement).paused && (n as HTMLVideoElement).currentTime>0))).toBe(true);
    const times=await dialog.locator('video').evaluateAll(nodes=>nodes.map(n=>(n as HTMLVideoElement).currentTime));
    const approved=(await home()).reviews[0];
    const origin=Number(sliderValue)-approved.instantMs+approved.startMs;
    expect(Math.abs(Math.abs(times[0]!-times[1]!)*1000-origin)).toBeLessThan(150);
    await snap(alex,info,'owner-agent-playback');
    await button(jo,'Withdraw access').click();
    const start=Date.now();
    await button(jo,'Yes, withdraw').click();
    await expect(dialog).toBeHidden({timeout:2000});
    expect(Date.now()-start).toBeLessThan(2000);
    await expect(alex.getByText(/Playback stopped/)).toBeVisible();
  } finally {
    await Promise.all(contexts.map(c=>c.close()));
    await service.stop();
  }
});
