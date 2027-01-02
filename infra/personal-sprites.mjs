// Operator host only. One private, fixed inventory file per approved window.
// Never load this module or any of its Fly credentials on the account Machine.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { api, artifact, discoveryPlan } from './owner-sprites.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const valid = value => { if (!value) throw Error('Private operation refused'); };
const integer = (v,min,max=3000) => Number.isSafeInteger(v) && v>=min && v<=max;
const sha = v => typeof v==='string' && /^[a-f0-9]{64}$/.test(v);
const node = '/home/sprite/.local/bin/node';

export function personalPlan(input, asset, index, now=Date.now(), cleanup=false) {
  const {resources,maximum,allowanceCents,otherCents,cleanupCents,capCents,quota,checkedAt,expires,release}=input;
  const metered=input.billing==='per-sprite';
  valid(Array.isArray(resources) && integer(index,0,resources.length-1) &&
    sha(release) && release===asset.digest && Number.isSafeInteger(expires) &&
    expires>=Date.UTC(2027,0,3) && expires<=Date.UTC(2027,0,16) && expires%86400000===0);
  if (!cleanup) valid(integer(maximum,1,100) && resources.length<=maximum && integer(quota,resources.length,10000) &&
    integer(capCents,1,150) && integer(allowanceCents,maximum*capCents,metered ? 10000 : 3000) &&
    integer(otherCents,0,Number.MAX_SAFE_INTEGER) && integer(cleanupCents,75) &&
    (metered ? capCents===100 && allowanceCents===maximum*100 :
      input.billing===undefined && otherCents+cleanupCents+allowanceCents<=3000) && now<expires &&
    Number.isSafeInteger(checkedAt) && checkedAt<=now && now-checkedAt<=900000);
  for (const field of ['operation','verifier'])
    valid(new Set(resources.map(r=>r[field])).size===resources.length);
  for (const item of resources) valid(sha(item.verifier) &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(item.operation));
  const {operation}=resources[index];
  const suffix=hash(operation).slice(0,16);
  // Inherit the proven private HTTP service, idle policy and verified Node entry.
  const job=discoveryPlan('cs-judge-'+suffix,operation,0,release);
  job.create.name='cs-personal-'+suffix;
  job.limit.spend_limit.amount_cents=capCents;
  job.policy.rules[0].paths.push('/internal/discovery/claim');
  const offset=(2+index*7)%15;
  const minutes=[0,15,30,45].map(n=>n+offset).join(',');
  job.automation.when.expression=minutes+' * 1-'+new Date(expires-1).getUTCDate()+' 1 *';
  return job;
}

export async function applyPersonal(input, asset, index, action, state, save, call=api, key, now=Date.now()) {
  valid(['create','install','enable','inspect','disable','rotate','erase'].includes(action));
  const job=personalPlan(input,asset,index,now,['inspect','disable','erase'].includes(action));
  const {create,policy,service,automation,cwd,verify}=job;
  const {operation,verifier}=input.resources[index];
  const base='/sprites/'+create.name, schedule=base+'/automations/check', http=base+'/services/http';
  const pin=hash(JSON.stringify([job,input.expires,input.release]));
  const record=(stage,fields={})=>save({...state,pin,stage,...fields});
  valid(!state.pin || pin===state.pin);
  let remote=await call('GET',base);
  if (!remote && action==='create' && !state.pin) {
    record('creating');
    remote=await call('POST','/sprites',create);
  }
  function identity(r) {
    valid(r?.id && state.pin===pin && (!state.id || state.id===r.id) &&
      r.name===create.name && r.backend==='sprites_2' && isDeepStrictEqual(r.labels,create.labels));
  }
  identity(remote);
  if (action==='create') {
    valid(state.stage==='creating' || state.stage==='created');
    record('created',{id:remote.id});
    return;
  }
  valid(state.id===remote.id && state.stage!=='erased');
  const exec=async command=>valid(await call('POST',base+'/exec',{
    argv:['/bin/sh','-ec',command],timeout_ms:30000,stream:false,max_output_bytes:1024,
  })===true);
  const read=async()=> (await call('GET',schedule))?.data;
  if (action==='disable') {
    if (await read()) await call('PATCH',schedule,{enabled:false});
    valid((await read())?.enabled!==true);
    record('disabled',{drainUntil:now+120000});
    return;
  }
  valid(!remote.current_checkpoint_id && remote.url_settings?.auth==='sprite' &&
    remote.url_settings.private_access==='admins' &&
    Object.entries(create.config).every(([k,v])=>remote.config?.[k]===v) &&
    Object.keys(remote.services??{}).every(k=>k==='http'));
  const listener=remote.services?.http;
  if (listener) valid(listener.exposure==='authenticated' && listener.grants?.length===0 &&
    !listener.needs?.length && isDeepStrictEqual(listener.endpoint,service.endpoint));
  function installed() {
    return listener?.restart==='always' && listener.process?.cwd===cwd &&
      !listener.process.shell && !Object.keys(listener.process.env??{}).length &&
      isDeepStrictEqual(listener.process.argv,service.process.argv);
  }
  if (action==='erase') {
    valid(state.stage==='disabled' && now>=state.drainUntil && !(await read())?.enabled &&
      (!listener?.process || installed()));
    if (await read()) await call('DELETE',schedule);
    if (listener?.process) await call('DELETE',http);
    const stopped=await call('GET',base);
    identity(stopped);
    valid(!stopped.services?.http?.process && !await read());
    await exec('if [ -d '+cwd+' ]; then cd '+cwd+'; rm -f identity.json journal.json journal.json.tmp; '+
      'test ! -e identity.json && test ! -e journal.json && test ! -e journal.json.tmp; fi');
    record('erased');
    return;
  }
  // Setting a Fly limit requires org admin. This tool only verifies the
  // independently configured cap. Never raise or reset a reached limit.
  valid(remote.spend_limit?.amount_cents===input.capCents && remote.spend_limit.reached===false);
  const put=(name,bytes)=>call('PUT',base+'/fs/write?mode=0600&path='+cwd+'/'+name,Buffer.from(bytes));
  if (action==='install') {
    valid(['created','installing'].includes(state.stage) && (!listener?.process || installed()) &&
      !(await read())?.enabled && sha(key) && hash(key)===verifier);
    record('installing');
    await call('POST',base+'/policy/network',policy);
  }
  valid(isDeepStrictEqual(await call('GET',base+'/policy/network'),policy));
  if (action==='install' || action==='rotate') {
    valid(sha(key) && hash(key)===verifier);
    if (action==='install') {
      await exec('umask 077; mkdir -p '+cwd+'; chmod 700 '+cwd+'; cd '+cwd+
        '; test "$('+node+' --version)" = v24.11.1; test ! -e journal.json || test "$(cat journal.json)" = null');
      for (const [name,bytes] of Object.entries(asset.files)) await put(name,bytes);
      await put('sums',asset.sums);
      await exec(verify+' && '+node+' --check discovery.mjs && (test -e journal.json || (umask 077; echo null > journal.json))');
    } else valid(state.stage==='disabled' && now>=state.drainUntil && installed() && (await read())?.enabled===false);
    const body=JSON.stringify({operation,key,expires:input.expires,release:asset.digest});
    await put('identity.json',body);
    await exec(verify+' && echo "'+hash(body)+'  identity.json" | sha256sum -c --status');
    if (action==='install') {
      await call('PUT',http,service);
      await call('PUT',schedule,automation);
    } else await call('POST',http+'/restart');
    remote=await call('GET',base);
    identity(remote);
    valid(remote.services.http?.exposure==='authenticated' && remote.services.http.grants?.length===0 &&
      isDeepStrictEqual(remote.services.http.process?.argv,service.process.argv));
    record('ready',{verifier});
  } else valid(installed() && state.verifier===verifier);
  const observed=await read();
  valid(isDeepStrictEqual(automation.when,observed?.when) && isDeepStrictEqual(automation.action,observed?.action));
  if (action==='enable') {
    valid(['ready','enabled','disabled'].includes(state.stage));
    await exec(verify+' && test -s identity.json && test -s journal.json');
    await call('PATCH',schedule,{enabled:true});
    valid((await read())?.enabled===true);
    record('enabled');
  } else if (action==='inspect') {
    return {enabled:observed.enabled,finished:observed.last_finished_at??null,exit:observed.last_exit_code??null,
      error:!!observed.last_error, skipped:observed.last_skipped_at??null};
  } else valid(observed.enabled===false);
}

async function main([file,action,index,apply,...extra]) {
  const asset=await artifact('personal');
  if (!file) return console.log(JSON.stringify({dryRun:true,release:asset.digest,files:Object.keys(asset.files)}));
  const input=JSON.parse(fs.readFileSync(file,'utf8'));
  if (!apply) {
    const plans=input.resources.map((_,i)=>personalPlan(input,asset,i));
    return console.log(JSON.stringify({dryRun:true,count:plans.length,release:asset.digest,
      schedules:plans.map(p=>p.automation.when.expression),approval:hash(JSON.stringify(input))}));
  }
  valid(!extra.length && apply==='--apply' && /^\d+$/.test(index) &&
    process.env.PERSONAL_CONFIRMED_SCOPE===hash(JSON.stringify(input)) && process.env.OWNER_PROVISION_TOKEN &&
    (action!=='create' || process.env.OWNER_LABEL_CREATE_TOKEN));
  const location=file+'.state';
  const fd=fs.openSync(file+'.lock','wx',0o600);
  try {
    const book=fs.existsSync(location)?JSON.parse(fs.readFileSync(location,'utf8')):{};
    const op=input.resources[Number(index)].operation;
    const state=book[op]??={};
    const save=next=>{
      Object.assign(state,next);
      fs.writeFileSync(location+'.new',JSON.stringify(book),{mode:0o600,flush:true});
      fs.renameSync(location+'.new',location);
    };
    valid(Object.keys(book).every(id=>input.resources.some(s=>s.operation===id)));
    const result=await applyPersonal(input,asset,Number(index),action,state,save,api,process.env.PERSONAL_WORKER_KEY);
    console.log(JSON.stringify(result??{stage:state.stage}));
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(file+'.lock');
  }
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2)).catch(()=>{
    console.error('Personal operation unconfirmed. Preserve the private inventory and reconcile before retrying.');
    process.exitCode=1;
  });
