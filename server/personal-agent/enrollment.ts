import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { ApiError } from '../http/errors.js';
import { boundedJson, type RequestFn } from '../integrations/discovery.js';
import { comparePage } from '../personal-match.js';
import { atomic } from '../store/database.js';
import { hash } from './bindings.js';
import { check, exact, integer, limits, sha, validatePage, type Page } from './protocol.js';

interface Slot { origin: string; proxy: string; key: string }
export interface Pool { expires: number; slots: Slot[] }
type Row = { slot: string|null; state: 'active'|'paused'|'removed'; generation: string; verified: number; checked: number; failed: number };
const equal = (a: string, b: string) => timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)));
const sign = (key: string, value: string) => createHmac('sha256', key).update(value).digest('hex');
export function readPool(value?: string): Pool | undefined {
  if (value === undefined) return;
  try {
    const pool: Pool = JSON.parse(value);
    exact(pool, 'expires slots');
    check(integer(pool.expires,1,Date.UTC(2027,0,17)) &&
      Array.isArray(pool.slots) && pool.slots.length === 2);
    for (const slot of pool.slots) {
      exact(slot,'origin proxy key');
      check(typeof slot.origin === 'string' && /^https:\/\/cs-judge-[a-f0-9]{16}-[a-z0-9]+\.sprites\.app$/.test(slot.origin)
        && typeof slot.proxy === 'string' && /^fm2_[a-zA-Z0-9_+./=-]{30,4096}$/.test(slot.proxy)
        && sha(slot.key));
    }
    for (const field of ['origin','proxy','key'] as const)
      check(pool.slots[0]![field] !== pool.slots[1]![field]);
    return pool;
  } catch { throw Error('Invalid personal discovery configuration'); }
}

// One persistent enrollment per account. Two preinstalled stateless services
// take exclusive leases. No account state ever moves between owners.
export function enrollment(db: DatabaseSync, pool: Pool, request: RequestFn = fetch, clock = Date.now) {
  db.exec(`CREATE TABLE IF NOT EXISTS discovery_sprites(
    slot TEXT UNIQUE, username TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE,
    state TEXT NOT NULL, generation TEXT NOT NULL, consent TEXT NOT NULL, granted INTEGER NOT NULL,
    verified INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0);
    CREATE TRIGGER IF NOT EXISTS suspend_discovery_sprite AFTER DELETE ON solo_jobs BEGIN
      UPDATE discovery_sprites SET state='paused',slot=NULL WHERE username=OLD.username AND state='active';
    END;`);
  const row = (user: string) => db.prepare('SELECT * FROM discovery_sprites WHERE username=?').get(user) as unknown as Row|undefined;
  // The managed coordinator is the single writer. Hold a slot across all
  // asynchronous steps, even after a pause, removal or credential change.
  const busy = new Set<Slot>();
  const waiting = new Set<string>();
  const free = () => pool.slots.find(s=>!busy.has(s) && !db.prepare('SELECT 1 FROM discovery_sprites WHERE slot=?').get(hash(s.origin)));
  function acquire(user: string) {
    const r = row(user);
    const own = pool.slots.find(s=>hash(s.origin)===r?.slot);
    if (own && busy.has(own)) return;
    const slot = own ?? free() ?? pool.slots.filter(s=>!busy.has(s)).sort((a,b)=>{
      const last = (s: Slot) => Number(db.prepare('SELECT checked FROM discovery_sprites WHERE slot=?').get(hash(s.origin))?.checked ?? 0);
      return last(a)-last(b);
    })[0];
    if (!slot) return;
    if (!own) atomic(db,()=>{
      db.prepare('UPDATE discovery_sprites SET slot=NULL WHERE slot=?').run(hash(slot.origin));
      db.prepare('UPDATE discovery_sprites SET slot=? WHERE username=?').run(hash(slot.origin),user);
    });
    busy.add(slot);
    return slot;
  }
  const open = () => clock()<pool.expires;
  function status(user: string) {
    const r = row(user);
    return {expires: pool.expires, state: !open() ? 'expired' : !r ? 'available'
      : r.state==='active' && waiting.has(user) ? 'waiting' : r.state,
      verified: r?.verified ?? 0, checked: r?.checked ?? 0, failed: !!r?.failed};
  }
  function change(user: string, action: unknown, consent: unknown) {
    atomic(db,()=>{
      const r = row(user);
      if (action==='activate') {
        if (!open())
          throw new ApiError('gone','This Sprite is unavailable.','Refresh Account.');
        if (consent!==true)
          throw new ApiError('forbidden','Activation needs permission.','Check the permission box.');
        if (r?.state==='active' && !r.failed) return;
        const slot = free();
        db.prepare(`INSERT INTO discovery_sprites(slot,username,state,generation,consent,granted)
          VALUES(?,?,'active',?,'private-sound-v1',?) ON CONFLICT(username) DO UPDATE SET
          state='active',slot=coalesce(discovery_sprites.slot,excluded.slot),generation=excluded.generation,granted=excluded.granted,failed=0`)
          .run(slot ? hash(slot.origin) : null,user,randomUUID(),clock());
        db.prepare(`INSERT INTO solo_jobs(username,generation) VALUES(?,?) ON CONFLICT(username) DO UPDATE SET
          generation=excluded.generation,failures=0,due=0,cursor=0,corpus='',matches='[]',done=0`).run(user,randomUUID());
      } else if (r && r.state!=='removed' && (action==='pause'||action==='remove')) {
        db.prepare('UPDATE discovery_sprites SET slot=NULL,state=?,generation=? WHERE username=?')
          .run(action==='pause'?'paused':'removed',randomUUID(),user);
        db.prepare('UPDATE solo_jobs SET generation=?,failures=0,due=0 WHERE username=?').run(randomUUID(),user);
      } else throw new ApiError('conflict','Sprite settings changed.','Refresh Account.');
    });
  }
  // A scheduled agent can only prompt a check of its own already-authorized queue.
  function wake(auth: string) {
    const slot = pool.slots.find(s=>equal('Bearer '+sign(s.key,'wake'),auth));
    if (!slot || !open()) throw new ApiError('forbidden','Access denied.','Check service authorization.');
    return db.prepare("SELECT username FROM discovery_sprites WHERE slot=? AND state='active'")
      .get(hash(slot.origin))?.username as string|undefined;
  }
  function delegate(user: string) {
    const r = row(user);
    if (!r || r.state!=='active' || !open()) return;
    return async (page: Page, guard: ()=>void) => {
      const current = () => {
        guard();
        const now = row(user);
        check(now?.state==='active' && now.generation===r.generation && open());
      };
      current();
      let slot: Slot|undefined;
      try {
        // Only a real comparison claims capacity. A third account waits
        // without taking over a worker handling another person's request.
        waiting.add(user);
        while (!(slot=acquire(user))) {
          await new Promise(resolve=>setTimeout(resolve,100));
          current();
        }
        waiting.delete(user);
        // Each comparison is independent. Only the coordinator knows the
        // collection order, aliases, full batch size and playback identifiers.
        const nonce = randomUUID();
        const wire = {...page, batchIndex:0,batchTotal:1,
          candidates:page.candidates.map(c=>({...c,candidateAlias:hash(nonce+c.candidateAlias)}))};
        validatePage(wire);
        const body = JSON.stringify(wire);
        check(Buffer.byteLength(body)<=limits.pageBytes);
        const response = await request(slot.origin+'/compare',{method:'POST',body,redirect:'error',
          signal:AbortSignal.timeout(20000), headers:{authorization:'Bearer '+slot.proxy,
            'content-type':'application/json','x-cs-auth':sign(slot.key,body)}});
        if (!response.ok) {await response.body?.cancel(); throw Error('Sprite unavailable');}
        const result = await boundedJson(response,4096);
        current();
        const expected = await comparePage(wire);
        current();
        check(isDeepStrictEqual(result,JSON.parse(JSON.stringify(expected))));
        db.prepare('UPDATE discovery_sprites SET verified=verified+1,checked=?,failed=0 WHERE generation=?')
          .run(clock(),r.generation);
        const answer = result as typeof expected;
        answer.results[0]!.candidateAlias=page.candidates[0]!.candidateAlias;
        return {...answer,batchIndex:page.batchIndex,batchTotal:page.batchTotal};
      } catch {
        current();
        db.prepare('UPDATE discovery_sprites SET failed=1 WHERE generation=?').run(r.generation);
        throw Error('Private comparison unavailable');
      } finally {
        waiting.delete(user);
        if (slot) busy.delete(slot);
      }
    };
  }
  return {status,change,wake,delegate};
}
export type Enrollment = ReturnType<typeof enrollment>;
