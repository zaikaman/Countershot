import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createWorkspaces } from '../../server/workspaces.js';
import { enrollment, readPool } from '../../server/personal-agent/enrollment.js';
import { judgePool } from '../support/judge-pool.js';
import { testPlanner } from '../support/workspace-planner.js';
import { compareLandmarksBatch, loadThresholds } from '../../server/media/compare.js';

test('registration, guest denial, idempotent activation and open enrollment beyond two accounts', async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cs-judge-'));
  const server=createServer();
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address=server.address();
  assert.ok(address && typeof address!=='string');
  const origin='http://127.0.0.1:'+address.port;
  const pool=judgePool();
  const service=createWorkspaces(root,origin,undefined,undefined,undefined,testPlanner,
    undefined,undefined,undefined,{},undefined,pool);
  server.on('request',service.app);
  const db=new DatabaseSync(path.join(root,'accounts.sqlite'));
  t.after(async()=>{
    server.close();
    db.close();
    await service.stop();
    fs.rmSync(root,{force:true,recursive:true,maxRetries:3});
  });
  async function register(username:string) {
    const headers={Origin:origin,'Content-Type':'application/json'};
    const res=await fetch(origin+'/api/register',{method:'POST',headers,
      body:JSON.stringify({username,name:username,password:'only used during registration tests'})});
    assert.equal(res.status,200);
    const auth={...headers,Cookie:res.headers.get('set-cookie')!.split(';')[0]!,
      'X-CSRF-Token':((await res.json()) as {csrfToken:string}).csrfToken};
    return async(current='activate',enabled=true)=>{
      const r=await fetch(origin+'/api/account',{method:'POST',headers:auth,
        body:JSON.stringify({action:'sprite',current,enabled})});
      assert.doesNotMatch(await r.text(),/sprites\.app|fm2_/);
      return r.status;
    };
  }
  const a=await register('judge-one'), b=await register('judge-two'), c=await register('judge-three');
  const guest=await register('judge-guest');
  db.exec("INSERT INTO guests VALUES('judge-guest','test@example.invalid',0)");
  assert.equal(await guest(),403);
  assert.equal(await a('activate',false),403);
  assert.deepEqual(await Promise.all([a(),a()]),[200,200]);
  const original=db.prepare("SELECT slot FROM discovery_sprites WHERE username='judge-one'").get()!.slot;
  assert.deepEqual((await Promise.all([b(),c()])).sort(),[200,200]);
  assert.equal(await a('pause'),200);
  assert.equal(await a('activate'),200);
  assert.equal(db.prepare("SELECT slot FROM discovery_sprites WHERE username='judge-one'").get()!.slot,original);
  assert.equal(await a('remove'),200);
  assert.equal(await a(),200);
  assert.equal(db.prepare('SELECT COUNT(DISTINCT slot) n FROM discovery_sprites').get()!.n,2);
  assert.equal((await fetch(origin+'/internal/discovery/tick',{method:'POST'})).status,403);
});

test('comparison receipts survive restart, reject mismatches, holds and stale work after deletion or pause',async()=>{
  const pool=judgePool();
  assert.throws(()=>readPool(JSON.stringify({...pool,slots:[pool.slots[0],pool.slots[0]]})));
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE accounts(username TEXT PRIMARY KEY);
    INSERT INTO accounts VALUES('owner'),('other'),('third');
    CREATE TABLE solo_jobs(username TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE,
      generation TEXT, failures INTEGER,due INTEGER,cursor INTEGER,corpus TEXT,matches TEXT,done INTEGER)`);
  let mode='ok', now=1;
  const run=()=>enrollment(db,pool,async(url,init)=>{
    assert.equal(url,pool.slots[0]!.origin+'/compare');
    assert.doesNotMatch(String(init.body),/real-name/);
    if(mode==='hold') return new Response('',{status:402});
    const result=compareLandmarksBatch({...JSON.parse(String(init.body)),thresholds:loadThresholds()});
    if(mode==='mismatch') result.results[0]!.supportCount++;
    return Response.json(result);
  },()=>now);
  const service=run();
  service.change('owner','activate',true);
  const token=(index:number)=>'Bearer '+createHmac('sha256',pool.slots[index]!.key).update('wake').digest('hex');
  assert.equal(service.wake(token(0)),'owner');
  assert.equal(service.wake(token(1)),undefined);
  const page={batchTotal:37,batchIndex:34,lengthMs:5000,instantRelMs:2500,queryLandmarks:[{hash:1,tMs:5}],
    candidates:[{candidateAlias:'real-name',landmarks:[{hash:1,tMs:500}]}]};
  const compare=()=>run().delegate('owner')!(page,()=>{});
  assert.equal((await compare()).results[0]!.candidateAlias,'real-name');
  assert.equal(run().status('owner').verified,1);
  for(mode of ['hold','mismatch']) {
    await assert.rejects(compare());
    assert.equal(run().status('owner').failed,true);
    assert.equal(run().status('owner').verified,1);
  }
  mode='ok';
  const inflight=compare();
  service.change('owner','pause',undefined);
  await assert.rejects(inflight);
  assert.equal(service.wake(token(0)),undefined);
  service.change('owner','activate',true);
  const pending=compare();
  db.exec("DELETE FROM accounts WHERE username='owner'");
  await assert.rejects(pending);
  service.change('other','activate',true);
  assert.equal(service.wake(token(0)),'other');
  service.change('third','activate',true);
  assert.equal(service.wake(token(1)),'third');
  db.exec('DELETE FROM solo_jobs');
  assert.equal(service.status('other').state,'paused');
  now=pool.expires;
  assert.throws(()=>service.wake(token(1)));
  assert.equal(service.status('other').state,'expired');
  db.close();
});

test('a third comparison waits for a free worker and never receives another account’s result', async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE accounts(username TEXT PRIMARY KEY);
    INSERT INTO accounts VALUES('one'),('two'),('three');
    CREATE TABLE solo_jobs(username TEXT PRIMARY KEY, generation TEXT, failures INTEGER,due INTEGER,
      cursor INTEGER,corpus TEXT,matches TEXT,done INTEGER)`);
  const pool=judgePool();
  const pending=new Set<string>();
  const started:string[]=[];
  let proceed!: ()=>void;
  const release=new Promise<void>(resolve=>{proceed=resolve;});
  const service=enrollment(db,pool,async(url,init)=>{
    const slot=pool.slots.find(s=>url===s.origin+'/compare')!;
    assert.equal((init.headers as Record<string,string>).authorization,'Bearer '+slot.proxy);
    assert.ok(!pending.has(url));
    pending.add(url);
    started.push(url);
    await release;
    pending.delete(url);
    return Response.json(compareLandmarksBatch({...JSON.parse(String(init.body)),thresholds:loadThresholds()}));
  });
  const work=['one','two','three'].map(user=>{
    service.change(user,'activate',true);
    return service.delegate(user)!({batchTotal:1,batchIndex:0,lengthMs:5000,instantRelMs:2500,
      queryLandmarks:[{hash:1,tMs:5}],candidates:[{candidateAlias:user,landmarks:[{hash:1,tMs:500}]}]},()=>{});
  });
  assert.equal(service.status('three').state,'waiting');
  assert.equal(new Set(started).size,2);
  proceed();
  const answers=await Promise.all(work);
  assert.deepEqual(answers.map(a=>a.results[0]!.candidateAlias),['one','two','three']);
  assert.equal(service.status('three').verified,1);
  assert.equal(started.length,3);
  db.close();
});
