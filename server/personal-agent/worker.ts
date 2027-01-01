import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import http from 'node:http';
import path from 'node:path';
import { compareLandmarksBatch, loadThresholds, type BatchComparisonResult } from '../media/compare.js';
import { check, exact, integer, limits, uuid, validateChoice, validateClaim, validatePage,
  type Choice, type Claim, type Endpoint, type Page, type Role } from './protocol.js';

type Identity = { token:string; role:Role; generation:number; origin:string; expires:number };
type Journal = { request:string; effect:string; generation:number; next:number; expires:number;
  work?:string; phase?:Role; selection?:Choice['strategy']; delivering?:boolean };
type Receipt = { receipt:string; effect:string };
export type Pull = (route:Endpoint, body:unknown)=>Promise<unknown>;
class Invalidated extends Error {}

function transport(i:Identity):Pull {
  const secure = i.origin==='https://countershot.fly.dev';
  check(secure || /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(i.origin));
  // No ambient cookie jar, redirects, provider endpoint or callback URL.
  return (route,body) => new Promise((resolve,reject)=>{
    const data = JSON.stringify(body);
    check(Buffer.byteLength(data)<=limits[route]);
    const request = (secure?https:http).request(i.origin+'/internal/owner-agent/'+route,{
      method:'POST',signal:AbortSignal.timeout(35000),
      headers:{authorization:'Bearer '+i.token,'content-type':'application/json','content-length':Buffer.byteLength(data)},
    },res=>{
      res.on('error',reject);
      if (res.statusCode!==200) {
        res.resume();
        if (res.statusCode===204 && route==='claim') return resolve(undefined);
        return reject([403,409].includes(res.statusCode!)?new Invalidated():Error('Unavailable'));
      }
      let size=0;
      const chunks:Buffer[]=[];
      res.on('data',(chunk:Buffer)=>{
        size+=chunk.length;
        if (size>(route==='page'?limits.pageBytes:1024)) res.destroy(Error('Oversize reply'));
        else chunks.push(chunk);
      });
      res.on('end',()=>{
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(Error('Invalid reply')); }
      });
    });
    request.on('error',reject);
    request.end(data);
  });
}

export async function wake(dir:string,i:Identity,pull:Pull=transport(i)) {
  exact(i,'token role generation origin expires');
  check(integer(i.generation) && integer(i.expires) && /^[a-zA-Z0-9_-]{43}$/.test(i.token) &&
    (i.role==='requester'||i.role==='contributor'));
  const file=path.join(dir,'pending.json');
  const clear=()=>{
    for (const f of [file,file+'.new']) fs.rmSync(f,{force:true});
  };
  const save=(entry:Journal)=>{
    fs.writeFileSync(file+'.new',JSON.stringify(entry),{mode:0o600,flush:true});
    fs.renameSync(file+'.new',file);
  };
  const start=Date.now();
  if (i.expires<=start) { clear(); return; }
  const thresholds=loadThresholds();
  // One wake can finish a focused attempt and the coordinator-authorized whole retry.
  for (let turn=0;turn<2;turn++) {
    let entry:Journal|undefined;
    if (fs.existsSync(file)) {
      try { entry=JSON.parse(fs.readFileSync(file,'utf8')); } catch { clear(); }
    }
    if (!entry || entry.generation!==i.generation || entry.expires<=Date.now() ||
      !uuid(entry.request) || !uuid(entry.effect)) {
      clear();
      entry={generation:i.generation,request:randomUUID(),effect:randomUUID(),expires:i.expires,next:start};
    }
    const {request,effect,generation}=entry;
    const accept=(r:Receipt)=>{
      exact(r,'receipt effect');
      check(uuid(r.receipt) && r.effect===effect);
      clear();
    };
    try {
      save(entry);
      const task=await pull('claim',{version:1,request,generation}) as Claim|Receipt|undefined;
      if (!task) { clear(); return; }
      if ('receipt' in task) { accept(task); continue; }
      validateClaim(task);
      check(task.role===i.role && task.generation===generation && task.expires<=i.expires);
      const live=()=>{ if (Date.now()>=task.expires || Date.now()-start>100000) throw new Invalidated(); };
      live();
      entry={request,effect,generation,work:task.work,phase:i.role,expires:task.expires,next:start+900000};
      save(entry);
      let result;
      if (task.role==='requester') {
        const choice=await pull('advance',{...task,action:'plan'}) as Choice;
        validateChoice(choice);
        // Focus must contain the instant and have enough time for a calibrated vote.
        if (choice.strategy!=='whole') check(choice.lengthMs>=thresholds.minSpreadMs);
        entry.selection=choice.strategy;
        result={selection:choice.strategy};
      } else {
        const batches:BatchComparisonResult[]=[];
        let total=1;
        for (let index=0;index<total;index++) {
          live();
          const page=await pull('page',{...task,index}) as Page;
          validatePage(page);
          check(page.batchIndex===index && (!index || page.batchTotal===total));
          total=page.batchTotal;
          live();
          batches.push(compareLandmarksBatch({...page,thresholds}));
        }
        result={batches};
      }
      live();
      entry.delivering=true;
      save(entry);
      accept(await pull('complete',{...task,effect,...result}) as Receipt);
    } catch (e) {
      if (e instanceof Invalidated || Date.now()>=entry.expires) clear();
      throw Error('Check deferred');
    }
  }
}
