import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { getCurrentPair, getPairByAlias, listOwnerRecordings } from '../store/pairs.js';
import { getWishInstructionOnB, type WishInstructionRecord } from '../store/wishes.js';
import { claimNextJob, completeJob, failJob, pauseJob, recoverExpiredLeases, yieldJob } from '../store/jobs.js';
import { atomic } from '../store/database.js';
import { commitWithOutboxEvent } from '../store/events.js';
import { corpusRevision, currentScan, iso, queueScan, type Scan } from '../store/scans.js';
import { binding, inventory, listPage, verifyCached, verifyBox, BoxFailure } from '../integrations/box.js';
import { indexObserved, prepareCollection } from './index.js';
import { executeSearchOnB, type SearchPeerClient } from './search.js';
import { expireScopes, reconcileScope, type ScopePeer } from './close.js';
import { recovery } from './recovery.js';

export interface ScanContext {
  db: DatabaseSync;
  clock: () => number;
  peer: SearchPeerClient;
  consentPeer?: ScopePeer | undefined;
}
type Outcome = 'waiting' | 'review' | 'paused' | 'incomplete';

// scan_results predates attempt keys. Even a current instruction cannot
// disambiguate two effects for the same wish and corpus.
export function finishedEffects(db: DatabaseSync, scan: string, pair: string, revision: number) {
  return db.prepare(`
    SELECT r.wish, r.corpus, i.wish_revision revision, i.attempt,
      CASE WHEN count(e.outcome)=1 AND max(e.revision)=i.wish_revision AND max(e.attempt)=i.attempt
        THEN max(e.outcome) END outcome
    FROM scans s JOIN jobs j ON j.id=s.id
    JOIN scan_results r ON r.scan=s.id AND r.corpus=s.corpus
    LEFT JOIN wish_instructions i ON i.wish_alias=r.wish AND i.pair_alias=s.pair AND i.pair_revision=s.revision
    LEFT JOIN search_effects e ON e.wish=r.wish AND e.corpus=r.corpus
    WHERE s.id=? AND s.pair=? AND s.revision=? AND s.finished IS NOT NULL AND j.status='completed'
    GROUP BY r.wish, r.corpus`).all(scan, pair, revision);
}

function saved(db: DatabaseSync, pair: string) {
  return db
    .prepare(
      "SELECT wish_alias FROM wish_instructions WHERE saved=1 AND pair_alias=? AND state NOT IN ('review','closed') ORDER BY wish_alias",
    )
    .all(pair)
    .map((row) => getWishInstructionOnB(db, String(row.wish_alias))!);
}
function notify(
  { db, clock }: ScanContext,
  scan: Scan,
  w: WishInstructionRecord,
  outcome: Outcome,
  retry: string | null = null,
) {
  const at = iso(clock());
  commitWithOutboxEvent(
    db,
    clock,
    () => {
      if (outcome !== 'review')
        db.prepare(
          "UPDATE wish_instructions SET state=?,updated_at=? WHERE wish_alias=? AND state NOT IN ('review','closed')",
        ).run(outcome === 'waiting' ? 'miss' : 'incomplete', at, w.wishAlias);
    },
    {
      eventId: randomUUID(),
      operationId: scan.id,
      sender: 'b',
      audience: 'a',
      pairAlias: w.pairAlias,
      pairRevision: w.pairRevision,
      wishAlias: w.wishAlias,
      wishRevision: w.wishRevision,
      resourceRevision: w.wishRevision,
      kind: 'wish.checked',
      expiry: w.deadlineAt,
      payload: { trigger: scan.trigger, at, outcome, retry },
    },
  );
}
export async function runScan(
  ctx: ScanContext,
  trigger: Scan['trigger'],
  options: { id?: string; prepare?: boolean; check?: () => void } = {},
) {
  const { db, clock, peer } = ctx;
  recoverExpiredLeases(db, clock);
  expireScopes(db, clock);
  await reconcileScope(db, clock, ctx.consentPeer);
  const pair = getCurrentPair(db, clock());
  if (!pair || pair.status !== 'active') return !options.prepare;
  const scope = pair.pairAlias;
  const existing = currentScan(db, scope);
  if (!existing && !options.prepare && !saved(db, scope).length) return true;
  const id = options.id ?? existing?.id ?? queueScan(db, clock, pair, trigger);
  if (!db.prepare('SELECT 1 FROM scans WHERE id=? AND pair=? AND revision=?').get(id, scope, pair.scopeRevision))
    return false;
  const worker = randomUUID();
  const job = claimNextJob(db, clock, worker, 600000, id);
  if (!job) return !!db.prepare("SELECT 1 FROM jobs WHERE id=? AND status='completed'").get(id);
  const guard = () => {
    options.check?.();
    const p = getPairByAlias(db, scope);
    if (
      !p ||
      p.status !== 'active' ||
      p.scopeRevision !== pair.scopeRevision ||
      !p.featureProcessingConsent ||
      Date.parse(p.expiresAt) <= clock() ||
      !db
        .prepare("SELECT 1 FROM jobs WHERE id=? AND lease_owner=? AND status='leased' AND lease_expires_at>?")
        .get(id, worker, iso(clock()))
    )
      throw Error('Inactive');
  };
  const begin = performance.now();
  let budget = Math.min(peer.scanLimit ?? 100, 100);
  const checkpoint = () => {
    atomic(db, () => {
      guard();
      yieldJob(db, clock, id, worker);
      for (const w of saved(db, scope)) notify(ctx, scan, w, 'incomplete', iso(clock()));
    });
    return false;
  };
  const exhausted = () => budget <= 0 || performance.now() - begin > 510000;
  let scan = currentScan(db, scope)!;
  db.prepare('UPDATE scans SET started=COALESCE(started,?) WHERE id=?').run(iso(clock()), id);
  const active = async (w: WishInstructionRecord) => {
    const a = await peer.checkActiveOnA(w.wishAlias);
    guard();
    const current = getWishInstructionOnB(db, w.wishAlias);
    return (
      a.active &&
      a.wishRevision === w.wishRevision &&
      a.pairRevision === w.pairRevision &&
      a.pairAlias === scope &&
      a.queryAlias === w.queryAlias &&
      a.attempt === w.attempt &&
      a.deadlineAt === w.deadlineAt &&
      Date.parse(w.deadlineAt) > clock() &&
      current?.saved &&
      current.state !== 'closed' &&
      current.state !== 'review' &&
      current.wishRevision === w.wishRevision &&
      current.attempt === w.attempt &&
      current.pairRevision === pair.scopeRevision
    );
  };
  try {
    guard();
    const wishes = saved(db, scope);
    let allowed = !!options.prepare;
    for (const w of wishes) if (await active(w)) allowed = true;
    if (!allowed) {
      // A cancellation may have overtaken the previous lease.
      atomic(db, () => {
        guard();
        db.prepare('UPDATE scans SET finished=? WHERE id=?').run(iso(clock()), id);
        completeJob(db, clock, id);
      });
      return false;
    }
    const source = binding(db, scope, peer.box);
    if (source) {
      // A partial listing never establishes absence. Only a completed generation retires old versions.
      while (!scan.listed) {
        if (exhausted()) {
          return checkpoint();
        }
        budget -= Math.max(1, await listPage(db, clock, source, scan, Math.min(100, budget), guard));
        scan = currentScan(db, scope)!;
      }
      for (const o of inventory(db, scope)) {
        if (['indexed', 'unsupported'].includes(o.outcome)) continue;
        if (exhausted()) return checkpoint();
        guard();
        await indexObserved(db, clock, source, o, pair.bCollectionAlias!, guard);
        budget--;
      }
      await verifyBox(source);
      for (const o of inventory(db, scope)) {
        if (o.outcome === 'unsupported') continue;
        if (o.outcome !== 'indexed' || !o.local_version) throw Error('Incomplete');
        await verifyCached(db, clock, source, o.local_version);
      }
    }
    const snapshot = () =>
      source
        ? inventory(db, scope)
            .filter((o) => o.outcome === 'indexed')
            .map((o) => o.local_version!)
        : listOwnerRecordings(db, 'b')
            .filter((r) => r.collectionAlias === pair.bCollectionAlias)
            .map((r) => r.versionId);
    const versions = snapshot();
    const corpus = atomic(db, () => {
      guard();
      return corpusRevision(db, scope, versions);
    });
    const verifySnapshot = () => {
      guard();
      if (
        snapshot().join() !== versions.join() ||
        db
          .prepare("SELECT 1 FROM observations WHERE pair=? AND outcome IN ('pending','failed','downloaded')")
          .get(scope)
      )
        throw new BoxFailure('changed');
    };
    // Retired IDs must disappear before the provider inventory can be accepted.
    if (
      db
        .prepare(
          "SELECT 1 FROM search_windows w JOIN search_generations g ON w.generation=g.id WHERE g.pair=? AND w.state='retired'",
        )
        .get(scope)
    )
      await reconcileScope(db, clock, ctx.consentPeer);
    await prepareCollection(db, clock, scope, versions, verifySnapshot);
    for (const w of saved(db, scope)) {
      if (!(await active(w))) continue;
      if (db.prepare('SELECT 1 FROM scan_results WHERE scan=? AND wish=? AND corpus=?').get(id, w.wishAlias, corpus))
        continue;
      const args = [w.wishAlias, w.wishRevision, w.attempt, corpus] as const;
      const previous = db
        .prepare('SELECT outcome FROM search_effects WHERE wish=? AND revision=? AND attempt=? AND corpus=?')
        .get(...args);
      const valid = () => {
        verifySnapshot();
        const current = getWishInstructionOnB(db, w.wishAlias);
        if (
          !current?.saved ||
          current.wishRevision !== w.wishRevision ||
          current.attempt !== w.attempt ||
          current.pairRevision !== pair.scopeRevision ||
          current.state === 'closed' ||
          Date.parse(w.deadlineAt) <= clock()
        )
          throw Error('Inactive');
      };
      const record = (outcome: 'waiting' | 'review' | 'incomplete') => {
        valid();
        // A restart after publication can leave no eligible wishes to scan.
        // Keep the corpus with that publication, but require completion to explain it.
        db.prepare('UPDATE scans SET corpus=? WHERE id=?').run(corpus, id);
        db.prepare('INSERT OR IGNORE INTO search_effects VALUES(?,?,?,?,?)').run(...args, outcome);
        db.prepare('INSERT OR IGNORE INTO scan_results VALUES(?,?,?)').run(id, w.wishAlias, corpus);
        notify(ctx, scan, w, outcome);
      };
      let tied = previous?.outcome === 'incomplete';
      if (!previous) {
        const result = await executeSearchOnB(db, clock, peer, {
          ...w,
          instantMs: w.instantRelMs,
          corpus,
          scan: id,
          guard: valid,
          onReview: () => record('review'),
        });
        if (result.state === 'review') continue;
        // A tie leaves the wish unresolved, but the inventory itself finished.
        // Close this scan so the next arrival can supply new evidence.
        tied = result.state === 'tied';
        if (!tied && result.state !== 'miss' && result.state !== 'weak') throw Error('Check incomplete');
      }
      if (await active(w)) atomic(db, () => record(tied ? 'incomplete' : 'waiting'));
    }
    atomic(db, () => {
      verifySnapshot();
      db.prepare('UPDATE scans SET finished=?,listed=1,corpus=?,marker=NULL WHERE id=?').run(iso(clock()), corpus, id);
      db.prepare('DELETE FROM scan_markers WHERE scan=?').run(id);
      completeJob(db, clock, id);
    });
    return true;
  } catch (error) {
    // A retired generation or an expired outer lease cannot publish a late failure either.
    try { options.check?.(); } catch { return false; }
    const issue = recovery(error);
    if (process.env.COUNTERSHOT_DEPLOYED === '1') {
      // Only a category and source location. Provider messages can contain private URLs.
      const location = error instanceof Error
        ? error.stack?.match(/(?:scan|search|retrieve|windows|pinecone|box|peer-client)\.js:\d+:\d+/)?.[0]
        : undefined;
      console.error(JSON.stringify({ event: 'scan-incomplete', reason: issue.reason, location }));
    }
    atomic(db, () => {
      if (!db.prepare("SELECT 1 FROM jobs WHERE id=? AND status='leased' AND lease_owner=?").get(id, worker)) return;
      if (issue.kind === 'pause') pauseJob(db, clock, id, issue.reason);
      else
        failJob(db, clock, id, {
          kind: 'transient',
          safeError: issue.reason,
          providerDelayMs: issue.kind === 'retry' ? issue.delay : undefined,
        });
      if (scan.listed || issue.reason === 'invalid') {
        db.prepare("UPDATE observations SET seen='' WHERE seen=?").run(id);
        db.prepare('UPDATE scans SET listed=0,marker=NULL WHERE id=?').run(id);
        db.prepare('DELETE FROM scan_markers WHERE scan=?').run(id);
      }
      const state = currentScan(db, scope);
      if (state)
        for (const w of saved(db, scope))
          notify(
            ctx,
            scan,
            w,
            state.status === 'paused' ? 'paused' : 'incomplete',
            state.status === 'paused' ? null : state.next_run_at,
          );
    });
    return false;
  } finally {
    expireScopes(db, clock);
    await reconcileScope(db, clock, ctx.consentPeer);
  }
}
