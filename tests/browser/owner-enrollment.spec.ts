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
    await page.screenshot({path:info.outputPath('account.png')});
    await expect(form.getByRole('textbox')).toHaveCount(0);
    await click('Activate my Sprite');
    await expect(form.getByRole('checkbox')).toBeFocused();
    await form.getByRole('checkbox').check();
    await click('Activate my Sprite');
    await expect(form.getByRole('status')).toContainText('Active');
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
    await page.reload();
    await click('Pause Sprite');
    await expect(form.getByRole('status')).toContainText('Paused');
    await expect(form.getByRole('checkbox')).not.toBeChecked();
    await form.getByRole('checkbox').check();
    await click('Resume my Sprite');
    await click('Remove Sprite');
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
