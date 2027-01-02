import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import { artifact } from '../../infra/owner-sprites.mjs';
import { applyPersonal, personalPlan } from '../../infra/personal-sprites.mjs';

const asset=await artifact('personal');
const hash=value=>createHash('sha256').update(value).digest('hex');
const now=Date.UTC(2027,0,2);
const key='c'.repeat(64);
const inventory={
  maximum:3,quota:3,checkedAt:now,expires:Date.UTC(2027,0,5),release:asset.digest,
  capCents:20,allowanceCents:60,otherCents:100,cleanupCents:75,
  resources:['a','b','c'].map(c=>({operation:randomUUID(),verifier:hash(c.repeat(64))})),
};

test('clean private inventory, bounded authority, staggered automation and fixed egress',async()=>{
  assert.equal((await artifact('personal')).digest,asset.digest);
  assert.doesNotMatch(asset.files['discovery.mjs'].toString(),/process\.env|api\.sprites\.dev|node:sqlite|node:child_process/);
  const jobs=inventory.resources.map((_,i)=>personalPlan(inventory,asset,i,now));
  assert.equal(new Set(jobs.map(j=>j.automation.when.expression)).size,3);
  for(const job of jobs) {
    assert.match(job.create.name,/^cs-personal-[a-f0-9]{16}$/);
    assert.deepEqual(job.create.url_settings,{auth:'sprite',private_access:'admins'});
    assert.equal(job.automation.enabled,false);
    assert.deepEqual(job.policy.rules[0].paths,['/internal/discovery/tick','/internal/discovery/claim']);
    assert.equal(job.create.config.ephemeral_disk,false);
    assert.equal(job.create.start,false);
    assert.ok(!JSON.stringify(job).includes(key));
  }
  for(const bad of [{otherCents:2900},{capCents:151},{allowanceCents:59},{quota:2},{maximum:2},
    {checkedAt:now-901000},{cleanupCents:74},{expires:Date.UTC(2027,0,17)}])
    assert.throws(()=>personalPlan({...inventory,...bad},asset,2,now));
  const expanded={...inventory,billing:'per-sprite',maximum:100,allowanceCents:10000,capCents:100};
  assert.equal(personalPlan(expanded,asset,2,now).limit.spend_limit.amount_cents,100);
  for(const bad of [{billing:undefined},{billing:'other'},{maximum:101},{quota:2},{capCents:101},{allowanceCents:9999}])
    assert.throws(()=>personalPlan({...expanded,...bad},asset,2,now));
});

test('lost create, ambiguous 404, failed installation, enable, disable and confirmed erasure never recycle',async()=>{
  let sprite,policy,automation,creates=0,fail=true;
  const stub={exposure:'authenticated',grants:[],endpoint:{port:8080,protocol:'http'}};
  const state={};
  const call=async(method,url,body)=>{
    if(url==='/sprites') {
      creates++;
      sprite={...body,id:'resource',backend:'sprites_2',services:{http:stub}};
      throw Error('lost reply');
    }
    if(url.endsWith('/policy/network')) {
      if(method==='POST') policy=body;
      return policy;
    }
    if(url.endsWith('/automations/check')) {
      if(method==='PUT') automation=globalThis.structuredClone(body);
      if(method==='PATCH') Object.assign(automation,body);
      if(method==='DELETE') automation=null;
      return automation?{data:automation}:null;
    }
    if(url.endsWith('/services/http/restart')) return true;
    if(url.endsWith('/services/http')) {
      sprite.services.http=method==='PUT'?{...stub,...body}:stub;
      return true;
    }
    if(url.endsWith('/exec')) {
      assert.ok(policy);
      assert.ok(!JSON.stringify(body).includes(key));
      if(fail) throw Error('missing runtime');
      return true;
    }
    if(url.includes('/fs/write')) return true;
    assert.equal(method,'GET');
    return sprite;
  };
  const apply=(action,time=now)=>applyPersonal(inventory,asset,2,action,state,s=>Object.assign(state,s),call,key,time);
  await assert.rejects(apply('create'),/lost reply/);
  const saved=sprite;
  sprite=null;
  await assert.rejects(apply('create'));
  sprite={...saved,labels:[]};
  await assert.rejects(apply('create'));
  sprite=saved;
  await apply('create');
  await assert.rejects(apply('install'));
  sprite.spend_limit={amount_cents:20,reached:false};
  await assert.rejects(apply('install'),/missing runtime/);
  fail=false;
  await apply('install');
  assert.equal(creates,1);
  assert.equal(automation.enabled,false);
  await apply('enable');
  assert.equal((await apply('inspect')).enabled,true);
  await assert.rejects(apply('install'));
  await apply('disable');
  await assert.rejects(apply('erase'));
  const rotated=globalThis.structuredClone(inventory);
  const replacement='d'.repeat(64);
  rotated.resources[2].verifier=hash(replacement);
  const rotate=()=>applyPersonal(rotated,asset,2,'rotate',state,s=>Object.assign(state,s),call,replacement,now+120001);
  await rotate();
  assert.equal(state.verifier,hash(replacement));
  await assert.rejects(apply('enable'));
  await applyPersonal(rotated,asset,2,'enable',state,s=>Object.assign(state,s),call,undefined,now+120001);
  await apply('disable',now+120002);
  await apply('erase',now+240003);
  assert.equal(state.stage,'erased');
  await assert.rejects(apply('create'));
  await assert.rejects(apply('install'));
});
