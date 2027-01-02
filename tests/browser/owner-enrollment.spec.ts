import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { createWorkspaces } from '../../server/workspaces.js';
import { testPlanner } from '../support/workspace-planner.js';
import { compareLandmarksBatch, loadThresholds } from '../../server/media/compare.js';
import { judgePool } from '../support/judge-pool.js';

test('a judge signs up and controls their private Sprite from Account',async({page},info)=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cs-enroll-'));
  const server=createServer();
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address=server.address();
  if (!address || typeof address==='string') throw Error('Missing origin');
  const origin='http://127.0.0.1:'+address.port;
  const service=createWorkspaces(root,origin,undefined,undefined,undefined,testPlanner,
    undefined,undefined,undefined,{},undefined,judgePool(), async (_url,init) =>
      Response.json(compareLandmarksBatch({...JSON.parse(String(init.body)),thresholds:loadThresholds()})));
  server.on('request',service.app);
  try {
    await page.goto(origin+'/signup');
    await page.getByLabel('Your name').fill('Judge');
    await page.getByLabel('Username').fill('judge');
    await page.getByLabel('Password',{exact:true}).fill('test password only');
    const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
    await click('Create account');
    await click('Set up my Sprite');
    const form=page.locator('#personal-sprite');
    await expect(form).toBeVisible();
    await expect(form.getByRole('checkbox')).not.toBeChecked();
    const snap = async (name: string) => {
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(form).not.toContainText('\u00b7');
      await page.screenshot({path:info.outputPath(name + '.png'), scale:'css'});
    };
    await snap('account');
    await expect(form.getByRole('textbox')).toHaveCount(0);
    await click('Activate my Sprite');
    await expect(form.getByRole('checkbox')).toBeFocused();
    await form.getByRole('checkbox').check();
    await click('Activate my Sprite');
    await expect(form.getByRole('status')).toContainText('Active');
    await expect(form.locator('.sprite-pair video')).toHaveCount(2);
    await expect.poll(() => form.locator('video').evaluateAll(videos =>
      videos.every(v => (v as HTMLVideoElement).readyState >= 2))).toBe(true);
    await snap('active');
    const credits = form.getByRole('button', {name:'Clip credits'});
    await credits.press('Enter');
    await expect(form.getByRole('dialog')).toContainText('AMI Meeting Corpus');
    await page.keyboard.press('Escape');
    await expect(credits).toBeFocused();
    let uploads=0;
    page.on('request',request=>{
      if (request.method()==='POST' && request.url()===origin+'/api/recordings') uploads++;
    });
    await page.route('**/assets/seat-01-*.mp4',route=>route.fulfill({body:'changed'}),{times:1});
    await click('Try two sample videos');
    await expect(form.getByRole('alert')).toContainText('Try again');
    expect(uploads).toBe(1);
    await click('Try two sample videos');
    const match=page.locator('#personal-matches .discovery-pair');
    await expect(match).toContainText('The drawing',{timeout:30000});
    await expect(match).toContainText('Across the table');
    await expect(match).toContainText('Show both sides');
    expect(uploads).toBe(2);
    await page.goto(origin+'/app#account');
    await click('Try two sample videos');
    await expect(match).toBeVisible();
    expect(uploads).toBe(2);
    await expect(page).toHaveURL(origin+'/app#discoveries');
    await page.goto(origin+'/app#account');
    await expect(form.getByRole('status')).toContainText('Active');
    await expect(form.locator('.sprite-stats')).toContainText('Verified comparisons');
    if (info.project.use.isMobile) await page.setViewportSize({width:320,height:740});
    await expect.poll(() => form.locator('.sprite-pair video').evaluateAll(videos =>
      videos.filter(v => (v as HTMLVideoElement).readyState >= 2).length)).toBe(2);
    const refresh = form.getByRole('button', {name:'Refresh status'});
    expect(await refresh.evaluate(el => el.getBoundingClientRect().top < el.previousElementSibling!.getBoundingClientRect().bottom)).toBe(true);
    await snap('compared');
    await page.reload();
    await click('Pause Sprite');
    await expect(form.getByRole('status')).toContainText('Paused');
    await expect(form.getByRole('checkbox')).not.toBeChecked();
    await form.getByRole('checkbox').check();
    await click('Resume my Sprite');
    await click('Remove Sprite');
    await expect(form.getByRole('checkbox')).toHaveCount(0);
    await snap('remove');
    await click('Cancel');
    await click('Remove Sprite');
    await click('Confirm removal');
    await expect(form.getByRole('status')).toContainText('removed');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  } finally {
    server.closeAllConnections();
    server.close();
    await service.stop();
    fs.rmSync(root,{force:true,recursive:true,maxRetries:3});
  }
});
