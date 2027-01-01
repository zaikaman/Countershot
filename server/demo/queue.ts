import { randomUUID } from 'node:crypto';
import type { ContributorCheck } from '../../shared/demo-checks.js';
import { finishedEffects } from '../agent/scan.js';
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
import { getCurrentPair, type PairRecord } from '../store/pairs.js';
import { getWishOnA } from '../store/wishes.js';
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
      if (job.status === 'paused') {
        const scan = db.prepare(`SELECT s.id FROM demo_checks c JOIN scans s ON s.id=c.scan
          WHERE c.id=? AND c.revision=? AND s.pair=? AND s.revision=c.revision AND s.finished IS NULL`)
          .get(job.id, pair.scopeRevision, pair.pairAlias);
        if (scan) resumeJob(db, clock, String(scan.id));
        resumeJob(db, clock, job.id);
      }
      return job.id;
    });
  }
  function comparisonCount(pair: PairRecord, scan: string, effect: ReturnType<typeof finishedEffects>[number]) {
    if (typeof effect.wish !== 'string' || typeof effect.corpus !== 'number') return;
    const wish = getWishOnA(cluster.stores.a.db, effect.wish);
    if (!wish || wish.state === 'closed' || wish.pairAlias !== pair.pairAlias ||
        wish.pairRevision !== pair.scopeRevision || wish.scopeRevision !== effect.revision ||
        wish.attemptsUsed !== effect.attempt || Date.parse(wish.deadlineAt) <= clock()) return;

    // A scan can reuse an earlier effect without running retrieval. Never credit
    // it with that work, or pick a winner among multiple terminal receipts.
    const row = db.prepare(`
      SELECT a.outcome, a.evidence,
        count(*) FILTER (WHERE a.outcome NOT IN ('ranked','empty')) OVER () terminals
      FROM retrieval_attempts a
      JOIN search_generations g ON g.id=a.generation
      JOIN wish_instructions i ON i.wish_alias=a.wish
      WHERE a.wish=? AND a.revision=? AND a.attempt=? AND a.corpus=?
        AND g.pair=? AND g.revision=? AND g.collection=? AND g.corpus=a.corpus
        AND g.retired_at IS NULL AND g.state='searchable'
        AND i.saved=1 AND i.state!='closed' AND i.deadline_at=?
      ORDER BY a.id DESC LIMIT 1`).get(wish.wishId, wish.scopeRevision, wish.attemptsUsed, effect.corpus,
        pair.pairAlias, pair.scopeRevision, pair.bCollectionAlias, wish.deadlineAt);
    if (row?.terminals !== 1) return;
    const matches = (effect.outcome === 'review' && row.outcome === 'matched') ||
      (effect.outcome === 'incomplete' && row.outcome === 'ambiguous') ||
      (effect.outcome === 'waiting' && (row.outcome === 'miss' || row.outcome === 'weak'));
    if (!matches) return;
    try {
      const evidence = JSON.parse(String(row.evidence));
      const count: unknown = evidence?.summary?.comparedVersions;
      if (evidence?.scan === scan && evidence.pairRevision === pair.scopeRevision &&
          evidence.deadline === wish.deadlineAt && evidence.complete === true && evidence.summary?.version === 1 &&
          typeof count === 'number' && Number.isSafeInteger(count) && count > 0 && count === evidence.compared) return count;
    } catch {
      // Unreadable historical evidence must not break the rest of the visit.
    }
  }
  const statuses = (includeComparisons = false): ContributorCheck[] => {
    const pair = current();
    type Row = Omit<ContributorCheck, 'uncertain' | 'reason'> & { scan: string | null };
    const rows = db.prepare(
      `SELECT a.choice,j.status,j.created_at queued,j.attempt,c.scan,
        CASE WHEN j.status='queued' THEN j.next_run_at END retry,
        c.started,c.arrived,c.checked,c.outcome FROM demo_checks c JOIN jobs j ON c.id=j.id
        JOIN arrivals a ON a.id=c.intent WHERE j.scope_alias=? AND c.revision=?
        ORDER BY j.created_at,j.rowid`,
    ).all(pair.pairAlias, pair.scopeRevision) as unknown as Row[];
    return rows.map(({ scan, ...job }) => {
      if (job.status === 'paused' || job.status === 'failed_permanent' ||
          (job.status === 'queued' && job.attempt > 0))
        return { ...job, uncertain: 0, reason: 'interrupted' };
      if (scan && job.status === 'completed' && job.checked &&
          (job.outcome === 'waiting' || (includeComparisons && job.outcome === 'review'))) {
        const effects = finishedEffects(db, scan, pair.pairAlias, pair.scopeRevision);
        const effect = effects.length === 1 ? effects[0] : undefined;
        if (effect?.outcome && (effect.outcome === 'review' ? 'review' : 'waiting') === job.outcome) {
          const count = includeComparisons && comparisonCount(pair, scan, effect);
          const receipt = count ? { ...job, comparedRecordings: count } : job;
          if (effect.outcome === 'incomplete') return { ...receipt, uncertain: 1, reason: 'ambiguous' };
          if (effect.outcome === 'waiting') return { ...receipt, uncertain: 0, reason: 'no_match' };
          return { ...receipt, uncertain: 0 };
        }
      }
      return { ...job, uncertain: 0 };
    });
  };
  async function run() {
    const pair = current();
    recoverExpiredLeases(db, clock);
    const row = db
      .prepare(
        `SELECT j.id,c.intent,c.scan FROM demo_checks c JOIN jobs j ON j.id=c.id
      WHERE j.status='queued' AND j.next_run_at<=? AND j.scope_alias=? AND c.revision=?
      AND NOT EXISTS(SELECT 1 FROM jobs WHERE kind='arrival' AND status='leased')
      ORDER BY j.created_at,j.rowid LIMIT 1`,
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
        if (prior && (prior.trigger !== 'arrival' ||
            db.prepare('SELECT 1 FROM demo_checks WHERE scan=?').get(prior.id))) {
          if (!(await cluster.checkArrival(check))) throw new BoxFailure('transient');
          check();
        }
        if (openWish()) {
          scan = queueScan(db, clock, pair, 'arrival');
          db.prepare('UPDATE demo_checks SET scan=? WHERE id=?').run(scan, id);
        }
      }
      // A cancellation or an already published review can finish recovery
      // without starting another search. Require the durable completion.
      if (scan && !(await cluster.checkArrival(check, scan)) &&
          !db.prepare(`SELECT 1 FROM scans s JOIN jobs j USING(id) WHERE id=? AND pair=? AND revision=?
            AND finished IS NOT NULL AND status='completed'`).get(scan, pair.pairAlias, pair.scopeRevision))
        throw new BoxFailure('transient');
      await cluster.maintain(false);
      check();
      // Preserve what the scan published, even if Jo has already acted.
      const created = scan && finishedEffects(db, scan, pair.pairAlias, pair.scopeRevision)
        .some(effect => effect.outcome === 'review');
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
    const pair = current();
    return db
      .prepare(
        `SELECT 1 FROM wish_instructions WHERE saved=1 AND pair_alias=? AND pair_revision=?
      AND state NOT IN ('closed','review') AND deadline_at>?`,
      )
      .get(pair.pairAlias, pair.scopeRevision, iso(clock()));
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
