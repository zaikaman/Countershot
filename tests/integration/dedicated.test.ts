import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { dedicated, readInventory } from '../../server/personal-agent/dedicated.js';
import { hash } from '../../server/personal-agent/bindings.js';
import { quarter, sign } from '../../server/personal-agent/dedicated-protocol.js';
import { compareLandmarksBatch, loadThresholds } from '../../server/media/compare.js';
import { snapshot, restore } from '../../server/store/projection.js';
import { createWorkspaces } from '../../server/workspaces.js';
import { inventory, localWorker, personalClock } from '../support/personal-inventory.js';
import { testPlanner } from '../support/workspace-planner.js';

test('inventory refuses duplicate identities, unapproved budgets, unbounded grants and expired work',()=>{
  assert.equal(readInventory(),undefined);
  const config=inventory();
  for (const bad of [{maximum:1},{capCents:151},{cleanupCents:74},{allowanceCents:39},
    {otherCents:2900},{expires:Date.UTC(2027,0,17)},{enabled:1},{release:'unknown'}])
    assert.throws(()=>readInventory(JSON.stringify({...config,...bad})));
  for (const field of ['id','operation','key','origin','proxy'] as const) {
    const [a,b]=config.resources;
    assert.throws(()=>readInventory(JSON.stringify({...config,resources:[a,{...b,[field]:a![field]}]})));
  }
});

test('metered enrollment requires explicit billing and a clean disk even after retirement',async t=>{
  const expanded={...inventory(),billing:'per-sprite',maximum:100,allowanceCents:10000,capCents:100};
  const parse=(extra:object)=>readInventory(JSON.stringify({...expanded,...extra}))!;
  assert.equal(parse({}).maximum,100);
  for(const bad of [{billing:undefined},{billing:'other'},{maximum:101},{capCents:101},{allowanceCents:9999},
    {trialOwners:['any']},{maximum:2,allowanceCents:200,trialOwners:[hash('a'),hash('a')]}])
    assert.throws(()=>parse(bad));
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`CREATE TABLE accounts(username TEXT PRIMARY KEY);
    INSERT INTO accounts VALUES('owner'),('other'),('third');
    CREATE TABLE solo_jobs(username TEXT PRIMARY KEY,generation TEXT,failures INTEGER,due INTEGER);`);
  const config=parse({maximum:2,allowanceCents:200,trialOwners:[hash('owner'),hash('other')]});
  const service=dedicated(db,config,()=>{},async()=>{throw Error('unavailable');},personalClock);
  assert.equal(service.status('third').state,'waiting');
  assert.throws(()=>service.change('third','activate',true));
  assert.equal(service.status('owner').state,'available');
  service.change('owner','activate',true);
  service.change('other','activate',true);
  await service.stop();
  db.exec("UPDATE personal_sprites SET state='removed',pending=0");
  const reopened=dedicated(db,parse({}),()=>{},undefined,personalClock);
  assert.equal(reopened.status('third').state,'waiting');
  assert.throws(()=>reopened.change('third','activate',true));
  assert.equal(db.prepare('SELECT count(*) n FROM personal_sprites').get()!.n,2);
});

test('managed upgrade, crash recovery, rotation, expiry, solo opt-out and deletion retain the consumed disk',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cs-upgrade-'));
  const config=inventory(1);
  let now=personalClock();
  let db=new DatabaseSync(':memory:');
  t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
  db.exec(`CREATE TABLE accounts(username TEXT PRIMARY KEY);
    INSERT INTO accounts VALUES('owner'),('other');
    CREATE TABLE solo_jobs(username TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE,
      generation TEXT,failures INTEGER,due INTEGER,matches TEXT);
    INSERT INTO solo_jobs VALUES('owner','old',0,0,'[1]');
    CREATE TABLE discovery_sprites(username TEXT,slot TEXT,state TEXT,verified INTEGER);
    INSERT INTO discovery_sprites VALUES('owner','legacy','active',9);`);
  const s=config.resources[0]!;
  let attempts=0;
  function open(enabled=true) {
    return dedicated(db,{...config,enabled},()=>{},async(_url,init)=>{
      attempts++;
      const msg=JSON.parse(String(init.body));
      const proof=sign(s.key,'/control',msg);
      return Response.json({result:msg.state,receipt:sign(s.key,'receipt',[proof,msg.state])});
    },()=>now);
  }
  let service=open();
  assert.equal(service.status('owner').state,'available');
  assert.equal(db.prepare('SELECT verified FROM discovery_sprites WHERE slot IS NULL').get()!.verified,9);
  assert.throws(()=>service.change('owner','activate',false));
  service.change('owner','activate',true);
  const before=snapshot(db,'account');
  await service.stop();
  db.close();
  const file=path.join(root,'upgrade.sqlite');
  restore(file,before.schema!,before.tables);
  db=new DatabaseSync(file);
  service=open();
  assert.equal(service.status('owner').state,'provisioning');
  await service.reconcile();
  assert.equal(attempts,1);
  assert.equal(db.prepare('SELECT matches FROM solo_jobs').get()!.matches,'[1]');
  assert.equal(service.status('owner').state,'active');
  assert.equal(open(false).mode('owner'),'blocked');
  assert.equal(dedicated(db,undefined,()=>{}).mode('owner'),'blocked');
  const agent=db.prepare('SELECT agent FROM personal_sprites').get()!.agent;
  s.key='f'.repeat(64);
  assert.equal(service.mode('owner'),'blocked');
  service.change('owner','activate',true);
  await service.reconcile();
  assert.equal(db.prepare('SELECT agent FROM personal_sprites').get()!.agent,agent);
  db.exec('DELETE FROM solo_jobs');
  assert.equal(service.status('owner').state,'paused');
  db.exec("DELETE FROM accounts WHERE username='owner'");
  await service.reconcile();
  assert.equal(db.prepare('SELECT state FROM personal_sprites WHERE username IS NULL').get()!.state,'removed');
  assert.throws(()=>service.change('other','activate',true));
  now=config.expires;
  assert.equal(service.status('other').state,'expired');
  assert.throws(()=>service.wake('Bearer invalid'));
});

test('in-flight revocation, forged results, repeated claims and expired dispatches cannot advance evidence',async t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`CREATE TABLE accounts(username TEXT PRIMARY KEY);
    INSERT INTO accounts VALUES('owner');
    CREATE TABLE solo_jobs(username TEXT PRIMARY KEY,generation TEXT,failures INTEGER,due INTEGER);`);
  const config=inventory(1);
  let now=personalClock();
  const s=config.resources[0]!;
  let mode='forged';
  const service=dedicated(db,config,()=>{},async(url,init)=>{
    const msg=JSON.parse(String(init.body));
    const route=new URL(url).pathname;
    const proof=sign(s.key,route,msg);
    let result=msg.state;
    if(route==='/compare'){
      const claim='Bearer '+sign(s.key,'claim',proof);
      service.claim(claim);
      assert.throws(()=>service.claim(claim));
      result=compareLandmarksBatch({...msg.page,thresholds:loadThresholds()});
      if(mode==='forged') result.results[0].supportCount++;
      if(mode==='pause') service.change('owner','pause',undefined);
      if(mode==='expired') now=msg.until;
      if(mode==='delete') db.exec('DELETE FROM accounts');
    }
    return Response.json({result,receipt:sign(s.key,'receipt',[proof,result])});
  },()=>now);
  const page={batchTotal:1,batchIndex:0,lengthMs:5000,instantRelMs:2500,queryLandmarks:[{hash:1,tMs:5}],
    candidates:[{candidateAlias:'camera',landmarks:[{hash:1,tMs:500}]}]};
  for (mode of ['forged','pause','expired','delete']) {
    service.change('owner','activate',true);
    await service.reconcile();
    assert.equal(service.status('owner').state,'active');
    await assert.rejects(service.delegate('owner')!(page,()=>{}));
    assert.equal(db.prepare('SELECT verified FROM personal_sprites').get()!.verified,0);
  }
  await service.reconcile();
  assert.equal(db.prepare('SELECT state FROM personal_sprites').get()!.state,'removed');
});

test('two independent services, registered-only reservations, signed claims and browser-free restart of a real scan',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cs-two-'));
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  const address=server.address();
  assert.ok(address && typeof address!=='string');
  const origin='http://127.0.0.1:'+address.port;
  const config=inventory();
  const workers=await Promise.all(config.resources.map((_,i)=>localWorker(root,origin,config,i)));
  let fail=true;
  let captured:RequestInit|undefined;
  const open=()=>createWorkspaces(root,origin,undefined,undefined,undefined,testPlanner,
    undefined,undefined,'a'.repeat(44),{},undefined,config,async(url,init)=>{
      const index=config.resources.findIndex(s=>url.startsWith(s.origin+'/'));
      const worker=workers[index]!;
      assert.equal((init.headers as Record<string,string>).authorization,'Bearer '+config.resources[index]!.proxy);
      assert.doesNotMatch(String(init.body),/first-owner|second-owner|seat-01|room-01/);
      if(url.endsWith('/compare')) {
        captured=init;
        if(fail && worker.journal().count===3) return new Response(null,{status:402});
      }
      return fetch(worker.url+new URL(url).pathname,init);
    },personalClock);
  let service=open();
  server.on('request',service.app);
  const db=new DatabaseSync(path.join(root,'accounts.sqlite'));
  t.after(async()=>{
    server.closeAllConnections();
    server.close();
    await service.stop();
    await Promise.all(workers.map(w=>w.stop()));
    db.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:3});
  });
  async function register(username:string) {
    const response=await fetch(origin+'/api/register',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
      body:JSON.stringify({username,name:username,password:randomUUID()})});
    assert.equal(response.status,200);
    const auth={Origin:origin,Cookie:response.headers.get('set-cookie')!.split(';')[0]!,
      'X-CSRF-Token':((await response.json()) as {csrfToken:string}).csrfToken};
    async function change(current='activate') {
      const response=await fetch(origin+'/api/account',{method:'POST',headers:{...auth,'Content-Type':'application/json'},
        body:JSON.stringify({action:'sprite',current,enabled:true})});
      assert.doesNotMatch(await response.text(),/sprites\.app|fm2_|operation|verifier/);
      return response.status;
    }
    async function upload(name:string) {
      const response=await fetch(origin+'/api/recordings',{method:'POST',
        headers:{...auth,'Idempotency-Key':randomUUID(),'Content-Type':'video/mp4','X-Perspective-Label':name},
        body:fs.readFileSync('fixtures/cleared/'+name+'.mp4')});
      assert.equal(response.status,201);
    }
    return {change,upload};
  }
  async function until(check:()=>boolean) {
    for(let n=0;n<400;n++) { if(check()) return; await delay(50); }
    assert.fail('Personal queue did not settle');
  }
  const a=await register('first-owner'),b=await register('second-owner'),c=await register('third-owner');
  const guest=await register('guest-owner');
  db.exec("INSERT INTO guests VALUES('guest-owner','test@example.invalid',0)");
  assert.equal(await guest.change(),403);
  assert.equal(workers[0]!.journal(),null);
  assert.deepEqual(await Promise.all([a.change(),a.change()]),[200,200]);
  assert.deepEqual((await Promise.all([b.change(),c.change()])).sort(),[200,503]);
  await until(()=>db.prepare("SELECT count(*) n FROM personal_sprites WHERE state='active'").get()!.n===2);
  const first=workers[0]!,second=workers[1]!;
  const before=first.journal().binding;
  assert.notEqual(before.agent,second.journal().binding.agent);
  await a.upload('room-01');
  await a.upload('seat-01');
  const job=()=>db.prepare("SELECT * FROM solo_jobs WHERE username='first-owner'").get()!;
  await until(()=>job().failures===1);
  assert.equal(job().cursor,3);
  assert.equal(job().done,0);
  assert.equal(second.journal().count,0);
  assert.ok(captured);
  assert.equal((await fetch(second.url+'/compare',captured)).status,403);
  assert.equal((await fetch(first.url+'/compare',captured)).status,403);
  const s=config.resources[0]!;
  for (const patch of [{until:1},{binding:{...before,agent:randomUUID()}},{binding:{...before,generation:9}}]) {
    const msg={...JSON.parse(String(captured.body)),...patch};
    const res=await fetch(first.url+'/compare',{method:'POST',headers:{'content-type':'application/json',
      'x-cs-auth':sign(s.key,'/compare',msg)},body:JSON.stringify(msg)});
    assert.equal(res.status,403);
  }
  server.off('request',service.app);
  await service.stop();
  await first.stop();
  workers[0]=await localWorker(root,origin,config,0);
  assert.deepEqual(workers[0].journal().binding,before);
  db.exec("UPDATE solo_jobs SET due=0 WHERE username='first-owner'");
  fail=false;
  service=open();
  server.on('request',service.app);
  assert.equal(await second.tick(),'ok');
  assert.equal(job().cursor,3);
  assert.equal(await workers[0].tick(),'ok');
  assert.equal(job().done,1);
  assert.equal(JSON.parse(String(job().matches)).length,1);
  assert.equal(workers[0].journal().count,8);
  assert.equal(await workers[0].tick(),'ok');
  assert.equal(workers[0].journal().count,8);
  assert.equal(db.prepare("SELECT verified FROM personal_sprites WHERE username='first-owner'").get()!.verified,8);
  const originalKey=s.key;
  const stale=async()=> (await fetch(origin+'/internal/discovery/tick',{method:'POST',headers:{
    authorization:'Bearer '+sign(originalKey,'tick',[before,quarter(personalClock())])}})).status;
  // Reopen the same writer with dispatch disabled. A journal wake cannot
  // silently route to standard comparison or lose the existing match.
  server.off('request',service.app);
  await service.stop();
  config.enabled=false;
  service=open();
  server.on('request',service.app);
  assert.equal(await workers[0].tick(),'denied');
  assert.equal(await a.change(),503);
  assert.equal(JSON.parse(String(job().matches)).length,1);
  server.off('request',service.app);
  await service.stop();
  config.enabled=true;
  service=open();
  server.on('request',service.app);
  assert.equal(await a.change(),200);
  assert.deepEqual(workers[0].journal().binding,before);
  assert.equal(await a.change('pause'),200);
  assert.equal(await stale(),403);
  await until(()=>workers[0]!.journal().state==='paused');
  server.off('request',service.app);
  await service.stop();
  await workers[0].stop();
  s.key='f'.repeat(64);
  workers[0]=await localWorker(root,origin,config,0);
  service=open();
  server.on('request',service.app);
  assert.equal(await a.change(),200);
  await until(()=>workers[0]!.journal().binding.generation>before.generation && workers[0]!.journal().state==='ready');
  assert.equal(await stale(),403);
  const current=workers[0].journal().binding;
  assert.equal(current.agent,before.agent);
  const rotated=await fetch(origin+'/internal/discovery/tick',{method:'POST',headers:{
    authorization:'Bearer '+sign(originalKey,'tick',[current,quarter(personalClock())])}});
  assert.equal(rotated.status,403);
  assert.equal(await workers[0].tick(),'ok');
  assert.equal(await a.change('remove'),200);
  await until(()=>workers[0]!.journal().state==='removed');
  assert.equal(await stale(),403);
  assert.equal(await a.change(),503);
  assert.equal(second.journal().state,'ready');
});
