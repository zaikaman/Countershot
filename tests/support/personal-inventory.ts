import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { readInventory, type Inventory } from '../../server/personal-agent/dedicated.js';

// Keep the event cutoff testable after the authorized production window closes.
export const personalClock=()=>Date.UTC(2027,0,3) + Date.now()%86400000;

export function inventory(count=2) {
  const resources=['a','b','c'].slice(0,count).map(c=>({
    operation:randomUUID(),id:'sprite-'+c,origin:'https://cs-personal-'+c.repeat(16)+'-test.sprites.app',
    proxy:'fm2_'+c.repeat(40),key:c.repeat(64),
  }));
  return {...readInventory(JSON.stringify({enabled:true,expires:Date.UTC(2027,0,16),release:'d'.repeat(64),
    maximum:count,capCents:20,otherCents:100,cleanupCents:75,allowanceCents:count*20,resources}))!,
    expires:Date.UTC(2027,0,16)};
}
export async function localWorker(root:string,origin:string,config:Inventory,index:number) {
  const {operation,key}=config.resources[index]!;
  const dir=path.join(root,operation);
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'identity.json'),JSON.stringify({operation,key,expires:config.expires,release:config.release}));
  const journal=path.join(dir,'journal.json');
  if (!fs.existsSync(journal)) fs.writeFileSync(journal,'null');
  const child=fork(path.resolve('dist/tests/support/personal-service.js'),[origin],{cwd:dir,env:{},execArgv:[]});
  const [port]=await once(child,'message');
  assert.ok(Number.isInteger(port));
  return {
    url:'http://127.0.0.1:'+port,
    journal:()=>JSON.parse(fs.readFileSync(journal,'utf8')),
    async tick() {
      child.send('tick');
      return (await once(child,'message'))[0];
    },
    async stop() { child.kill(); await once(child,'exit'); },
  };
}
