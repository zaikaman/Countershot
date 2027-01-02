import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { ApiError } from '../http/errors.js';
import { boundedJson, type RequestFn } from '../integrations/discovery.js';
import { comparePage } from '../personal-match.js';
import { atomic } from '../store/database.js';
import { hash } from './bindings.js';
import { equal, quarter, shutdown, sign, type Assignment } from './dedicated-protocol.js';
import { check, exact, integer, limits, sha, uuid, validatePage, type Page } from './protocol.js';

interface Resource {
  id: string;
  operation: string;
  origin: string;
  proxy: string;
  key: string;
}
export interface Inventory {
  billing?: 'per-sprite';
  trialOwners?: string[];
  enabled: boolean;
  expires: number;
  release: string;
  maximum: number;
  allowanceCents: number;
  capCents: number;
  otherCents: number;
  cleanupCents: number;
  resources: Resource[];
}

export function readInventory(value?: string): Inventory|undefined {
  if (value === undefined) return;
  try {
    const i: Inventory = JSON.parse(value);
    const metered = i.billing === 'per-sprite';
    const restricted = Array.isArray(i.trialOwners);
    exact(i,'enabled expires release maximum allowanceCents capCents otherCents cleanupCents resources' +
      (metered ? ' billing' : '') + (restricted ? ' trialOwners' : ''));
    if (restricted) check(i.trialOwners!.length===2 && new Set(i.trialOwners).size===2 &&
      i.trialOwners!.every(sha) && i.maximum===2);
    check(typeof i.enabled === 'boolean' && integer(i.expires,1,shutdown) && sha(i.release) &&
      integer(i.maximum,1,100) && integer(i.allowanceCents,1,metered ? 10000 : 3000) && integer(i.capCents,1,150) &&
      integer(i.otherCents,0) && integer(i.cleanupCents,75) &&
      (metered ? i.capCents===100 && i.allowanceCents===i.maximum*100 :
        i.otherCents+i.cleanupCents+i.allowanceCents <= 3000 && i.maximum*i.capCents <= i.allowanceCents) &&
      Array.isArray(i.resources) && i.resources.length <= i.maximum);
    for (const r of i.resources) {
      exact(r,'id operation origin proxy key');
      check(typeof r.id === 'string' && /^[a-zA-Z0-9_-]{6,128}$/.test(r.id) && uuid(r.operation) &&
        typeof r.origin === 'string' && /^https:\/\/cs-personal-[a-f0-9]{16}-[a-z0-9]+\.sprites\.app$/.test(r.origin) &&
        typeof r.proxy === 'string' && /^fm2_[a-zA-Z0-9_+./=-]{30,4096}$/.test(r.proxy) && sha(r.key));
    }
    for (const f of ['id','origin','operation','key','proxy'] as const)
      check(new Set(i.resources.map(r=>r[f])).size === i.resources.length);
    return i;
  } catch { throw Error('Invalid dedicated Sprite inventory'); }
}

type Row = Assignment & {
  username: string|null;
  resource: string;
  endpoint: string;
  verifier: string;
  state: 'provisioning'|'active'|'failed'|'paused'|'retiring'|'removed';
  verified: number;
  checked: number;
  failed: number;
  sequence: number;
  wake: number;
  standard: number;
  cap: number;
};
const denied = () => new ApiError('forbidden','Access denied.','Check service authorization.');
const unavailable = () => new ApiError('service_unavailable','No personal Sprite is available.','Check Account later.');
const binding = ({agent,generation,operation,release,expires}:Row): Assignment =>
  ({agent,generation,operation,release,expires});

export function dedicated(db: DatabaseSync, config: Inventory|undefined, queue: ()=>void,
  request: RequestFn = fetch, clock = Date.now) {
  // Keep consumed identities even after account deletion. A lost acknowledgement
  // or a changed inventory can never turn a used disk into a free resource.
  atomic(db,()=>{
    db.exec(`CREATE TABLE IF NOT EXISTS personal_sprites(
      resource TEXT PRIMARY KEY, operation TEXT UNIQUE NOT NULL, endpoint TEXT UNIQUE NOT NULL,
      username TEXT REFERENCES accounts(username) ON DELETE SET NULL, agent TEXT UNIQUE NOT NULL,
      generation INTEGER NOT NULL DEFAULT 1, release TEXT NOT NULL, verifier TEXT UNIQUE NOT NULL,
      consent TEXT NOT NULL, granted INTEGER NOT NULL, expires INTEGER NOT NULL, cap INTEGER NOT NULL,
      state TEXT NOT NULL, pending INTEGER NOT NULL DEFAULT 1, retry INTEGER NOT NULL DEFAULT 0,
      verified INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0,
      standard INTEGER NOT NULL DEFAULT 0, sequence INTEGER NOT NULL DEFAULT 0, receipt TEXT, wake INTEGER NOT NULL DEFAULT -1);
      CREATE TABLE IF NOT EXISTS personal_keys(verifier TEXT PRIMARY KEY,resource TEXT NOT NULL);
      CREATE UNIQUE INDEX IF NOT EXISTS personal_owner ON personal_sprites(username) WHERE state!='removed';
      CREATE TRIGGER IF NOT EXISTS retire_personal BEFORE DELETE ON accounts BEGIN
        UPDATE personal_sprites SET state='retiring',generation=generation+1,pending=1,retry=0
          WHERE username=OLD.username AND state NOT IN ('retiring','removed');
      END;
      CREATE TRIGGER IF NOT EXISTS pause_personal AFTER DELETE ON solo_jobs BEGIN
        UPDATE personal_sprites SET state='paused',generation=generation+1,pending=1,retry=0
          WHERE username=OLD.username AND state IN ('provisioning','active','failed');
      END;`);
    if (config && db.prepare("SELECT 1 FROM sqlite_schema WHERE name='discovery_sprites'").get())
      db.exec("UPDATE discovery_sprites SET state='paused',slot=NULL WHERE state='active'");
  });
  const row = (user:string)=>db.prepare('SELECT * FROM personal_sprites WHERE username=? ORDER BY rowid DESC LIMIT 1')
    .get(user) as unknown as Row|undefined;
  const open = () => !!config?.enabled && clock()<config.expires;
  const resource = (r:Row)=> config?.resources.find(s=>hash(s.id)===r.resource && r.operation===s.operation &&
    hash(s.origin)===r.endpoint && config.capCents===r.cap && config.release===r.release && config.expires===r.expires);
  const authorized = (r:Row)=>open() && r.state==='active' && r.expires>clock() &&
    hash(resource(r)?.key ?? '')===r.verifier;
  function free(user:string) {
    if (!config || !open() || (config.trialOwners && !config.trialOwners.includes(hash(user)))) return;
    // Only an acknowledged retirement can release a metered seat. Keep the
    // permanent identity and key tombstones below even after physical deletion.
    const used = db.prepare('SELECT count(*) n,coalesce(sum(cap),0) cents FROM personal_sprites' +
      (config.billing==='per-sprite' ? " WHERE state!='removed' OR pending!=0" : '')).get()!;
    if (Number(used.n)>=config.maximum || Number(used.cents)+config.capCents>config.allowanceCents) return;
    return config.resources.find(s=>!db.prepare(
      'SELECT 1 FROM personal_sprites WHERE resource=? OR operation=? OR endpoint=?')
      .get(hash(s.id),s.operation,hash(s.origin)) && !db.prepare('SELECT 1 FROM personal_keys WHERE verifier=?').get(hash(s.key)));
  }
  const claims = new Map<string,()=>void>();
  const checking = new Set<string>();
  function status(user:string) {
    const r=row(user);
    const state = !open() || (r && clock()>=r.expires) ? 'expired' :
      !r ? free(user) ? 'available' : 'waiting' :
      r.state==='active' && !authorized(r) ? 'failed' : r.state;
    return {dedicated:true, state, expires:r?.expires ?? config?.expires ?? shutdown,
      verified:r?.verified ?? 0, checked:r?.checked ?? 0, checking:checking.has(user),
      failed:!!r?.failed, held:!!r && !r.standard, canActivate: r?.state!=='removed'};
  }
  function change(user:string,action:unknown,consent:unknown) {
    atomic(db,()=>{
      const r=row(user);
      if (action==='standard' && consent===true && r && (r.state==='removed' || !open() || clock()>=r.expires)) {
        db.prepare("UPDATE personal_sprites SET standard=1,state='removed',generation=generation+1,pending=0 WHERE agent=?")
          .run(r.agent);
        db.prepare('UPDATE solo_jobs SET generation=?,failures=0,due=0 WHERE username=?').run(randomUUID(),user);
        return;
      }
      if (action==='activate') {
        if (consent!==true) throw new ApiError('forbidden','Activation needs permission.','Check the permission box.');
        if (!config || !open()) throw unavailable();
        if (r?.state==='provisioning' || (r && authorized(r) && !r.failed)) return;
        if (r?.state==='removed') throw unavailable();
        if (!r) {
          const s=free(user);
          if (!s) throw unavailable();
          if (Number(db.prepare('SELECT count(*) n FROM personal_sprites WHERE granted>?').get(clock()-60000)!.n)>=6)
            throw new ApiError('rate_limited','Setup is busy.','Try again in a minute.');
          db.prepare('INSERT INTO personal_keys VALUES(?,?)').run(hash(s.key),hash(s.id));
          db.prepare(`INSERT INTO personal_sprites(resource,operation,endpoint,username,agent,release,verifier,
            consent,granted,expires,cap,state) VALUES(?,?,?,?,?,?,?,'dedicated-sound-v1',?,?,?,'provisioning')`)
            .run(hash(s.id),s.operation,hash(s.origin),user,randomUUID(),config.release,hash(s.key),
              clock(),config.expires,config.capCents);
        } else {
          const s=resource(r);
          if (!s || r.state==='retiring') throw unavailable();
          if (r.verifier!==hash(s.key)) {
            if (db.prepare('SELECT 1 FROM personal_keys WHERE verifier=?').get(hash(s.key))) throw unavailable();
            db.prepare('INSERT INTO personal_keys VALUES(?,?)').run(hash(s.key),r.resource);
          }
          db.prepare(`UPDATE personal_sprites SET generation=generation+1,state='provisioning',pending=1,
            failed=0,retry=0,verifier=?,granted=? WHERE agent=?`).run(hash(s.key),clock(),r.agent);
        }
        db.prepare(`INSERT INTO solo_jobs(username,generation) VALUES(?,?) ON CONFLICT(username) DO UPDATE SET
          generation=excluded.generation,failures=0,due=0`).run(user,randomUUID());
      } else if (r && (action==='pause' || action==='remove')) {
        if (r.state==='removed' || r.state==='retiring' || (r.state==='paused' && action==='pause')) return;
        db.prepare('UPDATE personal_sprites SET state=?,generation=generation+1,pending=1,retry=0 WHERE agent=?')
          .run(action==='pause'?'paused':'retiring',r.agent);
        db.prepare('UPDATE solo_jobs SET generation=? WHERE username=?').run(randomUUID(),user);
      } else throw new ApiError('conflict','Sprite settings changed.','Refresh Account.');
    });
    if (action==='standard') queue();
    else void reconcile();
  }
  async function send(s:Resource,route:string,msg:unknown, guard:()=>void) {
    const proof=sign(s.key,route,msg);
    const claim=sign(s.key,'claim',proof);
    let claimed=false;
    if (route==='/compare') claims.set(claim,()=>{ guard(); claimed=true; });
    try {
      const body=JSON.stringify(msg);
      check(Buffer.byteLength(body)<=limits.pageBytes);
      const response=await request(s.origin+route,{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{authorization:'Bearer '+s.proxy,'content-type':'application/json','x-cs-auth':proof}});
      if (!response.ok) { await response.body?.cancel(); throw Error(); }
      const reply=await boundedJson(response,4096) as {result:unknown;receipt:string};
      guard();
      exact(reply,'result receipt');
      check((claimed || route==='/control') && equal(reply.receipt,sign(s.key,'receipt',[proof,reply.result])));
      return reply;
    } finally { claims.delete(claim); }
  }
  let stopping=false;
  let running: Promise<void>|undefined;
  async function drain() {
    // Serialize setup, including restart recovery. No database lock spans I/O.
    while (!stopping && open()) {
      const r=db.prepare('SELECT * FROM personal_sprites WHERE pending=1 AND retry<=? AND expires>? ORDER BY rowid LIMIT 1')
        .get(clock(),clock()) as unknown as Row|undefined;
      if (!r) return;
      const state=r.state==='provisioning'?'ready':r.state==='retiring'?'removed':'paused';
      try {
        const s=resource(r);
        check(s && r.verifier===hash(s.key));
        const until=Math.min(r.expires,clock()+25000);
        const reply=await send(s,'/control',{binding:binding(r),state,until},()=>check(open() && clock()<until));
        check(reply.result===state);
        const changed=db.prepare('UPDATE personal_sprites SET state=?,pending=0 WHERE agent=? AND generation=?')
          .run(state==='ready'?'active':state,r.agent,r.generation).changes;
        if (changed && state==='ready' && !stopping) queue();
      } catch {
        db.prepare(`UPDATE personal_sprites SET state=CASE WHEN state='provisioning' THEN 'failed' ELSE state END,
          pending=CASE WHEN state='provisioning' THEN 0 ELSE 1 END,retry=? WHERE agent=? AND generation=?`)
          .run(clock()+900000,r.agent,r.generation);
      }
    }
  }
  function reconcile() {
    running ??= Promise.resolve().then(drain).finally(()=>{running=undefined;});
    return running;
  }
  function claim(auth:string) {
    const proof=auth.startsWith('Bearer ')?auth.slice(7):'';
    const guard=claims.get(proof);
    claims.delete(proof);
    if (!guard) throw denied();
    try { guard(); } catch { throw denied(); }
  }
  function wake(auth:string) {
    if (!open() || !auth.startsWith('Bearer ')) throw denied();
    const at=quarter(clock());
    for (const r of db.prepare("SELECT * FROM personal_sprites WHERE state='active'").all() as unknown as Row[]) {
      if (!r.username || !authorized(r)) continue;
      if (!equal(auth.slice(7),sign(resource(r)!.key,'tick',[binding(r),at]))) continue;
      if (r.wake===at) return;
      db.prepare('UPDATE personal_sprites SET wake=? WHERE agent=?').run(at,r.agent);
      return r.username;
    }
    throw denied();
  }
  function mode(user:string) {
    const r=row(user);
    return !r || r.standard ? 'standard' : authorized(r) ? 'dedicated' : 'blocked';
  }
  function delegate(user:string) {
    const r=row(user);
    if (!r || r.standard) return;
    return async (page:Page,guard:()=>void)=>{
      const until=Math.min(clock()+25000,r.expires);
      const current=()=>{
        guard();
        const now=row(user);
        check(!stopping && now && authorized(now) && now.agent===r.agent &&
          now.generation===r.generation && clock()<until);
      };
      current();
      check(!checking.has(user));
      checking.add(user);
      try {
        const sequence=Number(db.prepare('UPDATE personal_sprites SET sequence=sequence+1 WHERE agent=? RETURNING sequence')
          .get(r.agent)!.sequence);
        const wire={...page,batchIndex:0,batchTotal:1,candidates:page.candidates.map(c=>({...c,
          candidateAlias:hash(randomUUID()+c.candidateAlias)}))};
        validatePage(wire);
        const {result,receipt}=await send(resource(r)!,'/compare',{binding:binding(r),sequence,until,page:wire},current);
        const expected=await comparePage(wire);
        current();
        check(isDeepStrictEqual(result,JSON.parse(JSON.stringify(expected))));
        db.prepare('UPDATE personal_sprites SET verified=verified+1,checked=?,receipt=?,failed=0 WHERE agent=?')
          .run(clock(),receipt,r.agent);
        const answer=result as typeof expected;
        answer.results[0]!.candidateAlias=page.candidates[0]!.candidateAlias;
        return {...answer,batchIndex:page.batchIndex,batchTotal:page.batchTotal};
      } catch {
        guard();
        db.prepare('UPDATE personal_sprites SET failed=1 WHERE agent=? AND generation=?').run(r.agent,r.generation);
        throw Error('Private comparison unavailable');
      } finally { checking.delete(user); }
    };
  }
  return {change,status,wake,claim,mode,delegate,reconcile,async stop(){stopping=true; await running;}};
}
