import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { enqueueJob } from './jobs.js';
import { atomic } from './database.js';
import type { PairRecord } from './pairs.js';

export const interval = 900_000;
export const iso = (ms: number) => new Date(ms).toISOString();
export const nextCheck = (now: number, deadline: string) => {
  const due = (Math.floor(now / interval) + 1) * interval;
  return due < Date.parse(deadline) ? iso(due) : null;
};
export interface Observation {
  id: string;
  pair: string;
  account: string;
  folder: string;
  item: string;
  version: string;
  size: number;
  seen: string;
  outcome: string;
  local_version: string | null;
}
export interface Scan {
  id: string;
  pair: string;
  revision: number;
  trigger: 'manual' | 'scheduled' | 'arrival';
  started: string;
  marker: string | null;
  listed: number;
  status: string;
  next_run_at: string;
  last_safe_error: string | null;
  requested_wish: string | null;
}
export function currentScan(db: DatabaseSync, pair: string) {
  return db
    .prepare(
      'SELECT s.*,j.status,j.next_run_at,j.last_safe_error FROM scans s JOIN jobs j USING(id) WHERE pair=? AND finished IS NULL',
    )
    .get(pair) as unknown as Scan | undefined;
}
export function queueScan(
  db: DatabaseSync,
  clock: () => number,
  pair: PairRecord,
  trigger: Scan['trigger'],
  request?: { wish: string; revision: number; operation: string },
) {
  return atomic(db, () => {
    if (request) {
      const seen = db.prepare('SELECT * FROM manual_checks WHERE operation=?').get(request.operation);
      if (seen) {
        if (seen.wish !== request.wish || seen.revision !== request.revision) throw Error('Conflict');
        return String(seen.scan);
      }
    }
    let id = currentScan(db, pair.pairAlias)?.id;
    if (!id) {
      const due = trigger === 'scheduled' ? Math.floor(clock() / interval) * interval : clock();
      const key = trigger === 'scheduled' ? pair.pairAlias + ':' + due : randomUUID();
      const job = enqueueJob(db, clock, { kind: 'scan', scopeAlias: pair.pairAlias, opKey: 'scan:' + key });
      id = job.id;
      db.prepare('INSERT OR IGNORE INTO scans(id,pair,revision,trigger,due,requested_wish) VALUES(?,?,?,?,?,?)').run(
        id,
        pair.pairAlias,
        pair.scopeRevision,
        trigger,
        iso(due),
        request?.wish ?? null,
      );
    }
    if (request)
      db.prepare('INSERT INTO manual_checks VALUES(?,?,?,?)').run(
        request.operation,
        request.wish,
        request.revision,
        id,
      );
    return id;
  });
}
export function corpusRevision(db: DatabaseSync, pair: string, versions: string[]) {
  const snapshot = JSON.stringify(versions.slice().sort());
  const prior = db.prepare('SELECT * FROM corpora WHERE pair=? ORDER BY revision DESC LIMIT 1').get(pair);
  if (prior?.snapshot === snapshot) return Number(prior.revision);
  return Number(db.prepare('INSERT INTO corpora(pair,snapshot) VALUES(?,?)').run(pair, snapshot).lastInsertRowid);
}
