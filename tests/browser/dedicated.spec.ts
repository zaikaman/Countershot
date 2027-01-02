import { expect, test } from '@playwright/test';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { createWorkspaces } from '../../server/workspaces.js';
import { testPlanner } from '../support/workspace-planner.js';
import { inventory, localWorker, personalClock } from '../support/personal-inventory.js';

test('dedicated opt-in, lost response, sample comparison, pause, removal and exhausted inventory',async({page},info)=>{
  test.setTimeout(90000);
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cs-dedicated-'));
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  const address=server.address();
  if (!address || typeof address==='string') throw Error();
  const origin='http://127.0.0.1:'+address.port;
  const config=inventory(1);
  const worker=await localWorker(root,origin,config,0);
  let release!:()=>void;
  const hold=new Promise<void>(resolve=>{ release=resolve; });
  let first=true;
  const service=createWorkspaces(root,origin,undefined,undefined,undefined,testPlanner,
    undefined,undefined,undefined,{},undefined,config,async(url,init)=>{
      const response=await fetch(worker.url+new URL(url).pathname,init);
      if(first){
        first=false;
        await response.body?.cancel();
        await hold;
        throw Error('Lost setup acknowledgement');
      }
      return response;
    },personalClock);
  server.on('request',service.app);
  try {
    const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
    const form=page.locator('#personal-sprite');
    const status=form.getByRole('status');
    const snap=async(name:string)=>{
      await page.evaluate(()=>document.fonts.ready);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await expect(form).not.toContainText(/sprites\.app|fm2_|cs-personal/);
      await form.screenshot({path:info.outputPath(name+'.png'),scale:'css'});
    };
    const register=async(name:string)=>{
      await page.goto(origin+'/signup');
      await page.getByLabel('Your name').fill(name);
      await page.getByLabel('Username').fill(name);
      await page.getByLabel('Password',{exact:true}).fill('test password only');
      await click('Create account');
    };
    await register('first-owner');
    await click('Set up my Sprite');
    await expect(form.getByRole('checkbox')).not.toBeChecked();
    await snap('permission');
    expect(worker.journal()).toBeNull();
    await form.getByRole('checkbox').check();
    await click('Activate my Sprite');
    await expect(status).toContainText('Setting up your Sprite');
    await page.reload();
    await expect(status).toContainText('Setting up your Sprite');
    await snap('setup');
    release();
    await expect(status).toContainText('Setup interrupted',{timeout:10000});
    await snap('retry');
    const id=worker.journal().binding.agent;
    await form.getByRole('checkbox').check();
    await click('Retry setup');
    await expect(status).toContainText('Your Sprite is ready',{timeout:10000});
    expect(worker.journal().binding.agent).toBe(id);
    await snap('ready');
    await click('Try two sample videos');
    const pair=page.locator('#personal-matches .discovery-pair');
    await expect(pair).toContainText('The drawing',{timeout:30000});
    await expect(pair).toContainText('Across the table');
    await expect(pair).toContainText('Show both sides');
    expect(worker.journal().count).toBeGreaterThan(0);
    await page.goto(origin+'/app#account');
    await expect(form).toContainText('Last checked');
    await snap('compared');
    await click('Pause Sprite');
    await expect(status).toContainText('Paused');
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
    await register('next-owner');
    await click('Check Sprite availability');
    await expect(status).toContainText('Unavailable');
    await expect(form.getByRole('checkbox')).toHaveCount(0);
    await snap('waiting');
    expect(worker.journal().state).toBe('removed');
  } finally {
    release();
    server.closeAllConnections();
    server.close();
    await service.stop();
    await worker.stop();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:3});
  }
});
