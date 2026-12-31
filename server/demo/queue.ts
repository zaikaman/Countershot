import { randomUUID } from 'node:crypto';
import type { LocalCluster } from '../local-cluster.js';
import { atomic } from '../store/database.js';
import {
  claimNextJob,
  completeJob,
  enqueueJob,
  failJob,
  recoverExpiredLeases,
  resumeJob,
} from '../store/jobs.js';
import { currentScan, interval, queueScan } from '../store/scans.js';
import { getCurrentPair } from '../store/pairs.js';
import { BoxFailure } from '../integrations/box.js';
import type { DemoInputs } from './inputs.js';

type Clock = () => number;
type Live = () => void;
const iso = (time: number) => new Date(time).toISOString();

export function arrivalQueue(cluster: LocalCluster, inputs: DemoInputs, live: Live, clock: Clock = Date.now) {
  const db = cluster.stores.b.db;
  db.exec(`CREATE TABLE IF NOT EXISTS demo_checks(
    id TEXT PRIMARY KEY REFERENCES jobs(id), intent TEXT NOT NULL UNIQUE, revision INTEGER NOT NULL,
    started TEXT, arrived TEXT, checked TEXT, outcome TEXT)`);
  if (!db.prepare("SELECT 1 FROM pragma_table_info('demo_checks') WHERE name='scan'").get())
    db.exec('ALTER TABLE demo_checks ADD COLUMN scan TEXT REFERENCES scans(id)');
  function current() {
    live();
    const pair = getCurrentPair(db, clock());
    if (!pair?.featureProcessingConsent || pair.status !== 'active' || Date.parse(pair.expiresAt) <= clock())
      throw new BoxFailure('restricted');
    return pair;
  }
  function add(choice: string) {
    return atomic(db, () => {
      const pair = current();
      const intent = inputs.reserve(choice, clock());
      const job = enqueueJob(db, clock, {
        kind: 'arrival',
        scopeAlias: pair.pairAlias,
        opKey: 'arrival:' + intent,
      });
      db.prepare('INSERT OR IGNORE INTO demo_checks(id,intent,revision) VALUES(?,?,?)').run(
        job.id,
        intent,
        pair.scopeRevision,
      );
      if (job.status === 'paused') resumeJob(db, clock, job.id);
      return job.id;
    });
  }
  const statuses = () => {
    const pair = current();
    return db
      .prepare(
        `SELECT a.choice,j.status,j.created_at queued,j.attempt,
      EXISTS(SELECT 1 FROM scan_results r JOIN search_effects e USING(wish,corpus)
        WHERE r.scan=c.scan AND e.outcome='incomplete') uncertain,
      CASE WHEN j.status='queued' THEN j.next_run_at END retry,
      c.started,c.arrived,c.checked,c.outcome FROM demo_checks c JOIN jobs j ON c.id=j.id
      JOIN arrivals a ON a.id=c.intent WHERE j.scope_alias=? AND c.revision=? ORDER BY j.created_at`,
      )
      .all(pair.pairAlias, pair.scopeRevision);
  };
  async function run() {
    const pair = current();
    recoverExpiredLeases(db, clock);
    const row = db
      .prepare(
        `SELECT j.id,c.intent,c.scan FROM demo_checks c JOIN jobs j ON j.id=c.id
      WHERE j.status='queued' AND j.next_run_at<=? AND j.scope_alias=? AND c.revision=?
      AND NOT EXISTS(SELECT 1 FROM jobs WHERE kind='arrival' AND status='leased')
      ORDER BY j.created_at LIMIT 1`,
      )
      .get(iso(clock()), pair.pairAlias, pair.scopeRevision);
    if (!row) return false;
    const worker = randomUUID(),
      id = String(row.id);
    const lease = claimNextJob(db, clock, worker, 600000, id);
    if (!lease) return false;
    function held() {
      return db
        .prepare("SELECT 1 FROM jobs WHERE id=? AND status='leased' AND lease_owner=? AND lease_expires_at>?")
        .get(id, worker, iso(clock()));
    }
    function check() {
      const p = current();
      if (!held() || p.pairAlias !== pair.pairAlias || p.scopeRevision !== pair.scopeRevision)
        throw new BoxFailure('restricted');
    }
    try {
      check();
      db.prepare('UPDATE demo_checks SET started=COALESCE(started,?) WHERE id=?').run(iso(clock()), id);
      await inputs.deliver(String(row.intent), check);
      check();
      db.prepare('UPDATE demo_checks SET arrived=COALESCE(arrived,?) WHERE id=?').run(iso(clock()), id);
      await inputs.authorized(check);
      check();
      // Persist the scan identity before dispatch. A crash after review publication
      // must recover that receipt even though the wish is no longer waiting.
      let scan = row.scan ? String(row.scan) : undefined;
      if (!scan && openWish()) {
        const prior = currentScan(db, pair.pairAlias);
        if (prior && prior.trigger !== 'arrival') {
          if (!(await cluster.checkArrival(check))) throw new BoxFailure('transient');
          check();
        }
        if (openWish()) {
          scan = queueScan(db, clock, pair, 'arrival');
          db.prepare('UPDATE demo_checks SET scan=? WHERE id=?').run(scan, id);
        }
      }
      if (scan && !(await cluster.checkArrival(check, scan))) throw new BoxFailure('transient');
      await cluster.maintain(false);
      check();
      const created =
        scan &&
        db
          .prepare(
            `SELECT 1 FROM scan_results r JOIN reviews v ON v.wish_alias=r.wish
        WHERE r.scan=? AND v.state='pending' AND v.deadline_at>?`,
          )
          .get(scan, iso(clock()));
      const waiting = openWish();
      atomic(db, () => {
        check();
        db.prepare('UPDATE demo_checks SET checked=?,outcome=? WHERE id=?').run(
          iso(clock()),
          created ? 'review' : waiting ? 'waiting' : 'no_open_wish',
          id,
        );
        completeJob(db, clock, id);
      });
    } catch (err) {
      if (held())
        failJob(db, clock, id, {
          kind: 'transient',
          safeError: 'Arrival check interrupted',
          providerDelayMs: err instanceof BoxFailure ? err.delay : undefined,
        });
    }
    return true;
  }
  function openWish() {
    return db
      .prepare(
        `SELECT 1 FROM wish_instructions WHERE saved=1
      AND state NOT IN ('closed','review') AND deadline_at>?`,
      )
      .get(iso(clock()));
  }
  async function scheduled() {
    const pair = current();
    if (
      !openWish() ||
      db.prepare("SELECT 1 FROM jobs WHERE kind='arrival' AND status IN ('queued','leased','paused')").get()
    )
      return 'idle';
    const check = () => {
      const p = current();
      if (p.pairAlias !== pair.pairAlias || p.scopeRevision !== pair.scopeRevision)
        throw new BoxFailure('restricted');
    };
    const prior = currentScan(db, pair.pairAlias);
    const slot = iso(Math.floor(clock() / interval) * interval);
    const finished = db.prepare(`SELECT 1 FROM scans WHERE pair=? AND trigger='scheduled'
      AND due=? AND finished IS NOT NULL`);
    if (!prior && finished.get(pair.pairAlias, slot)) return 'idle';
    await inputs.authorized(check);
    check();
    await cluster.maintain(true, check);
    check();
    // A resumed manual scan keeps its original trigger. A repeated wake in
    // the same slot cannot count an already finished scan as another check.
    if (prior) return prior.trigger === 'scheduled' ? 'complete' : 'idle';
    return finished.get(pair.pairAlias, slot) ? 'complete' : 'idle';
  }
  return { add, statuses, run, scheduled };
}
