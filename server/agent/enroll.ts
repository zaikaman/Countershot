import { randomUUID, createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Express, RequestHandler } from 'express';
import { ApiError, assertExactKeys } from '../http/errors.js';
import { atomic } from '../store/database.js';
import { getPairByAlias, getRecordingVersion } from '../store/pairs.js';
import { getWishOnA, getWishInstructionOnB, updateWishProgressOnA, type WishRecord } from '../store/wishes.js';
import { claimNextJob, completeJob, enqueueJob, failJob } from '../store/jobs.js';
import { iso, nextCheck } from '../store/scans.js';
import { followUpDeadline, type WishPeerClient } from './wishes.js';

type DB = DatabaseSync;
type Clock = () => number;
const conflict = () => new ApiError('conflict', 'This request changed.', 'Refresh your requests.');
export function stageWish(db: DB, clock: Clock, w: WishRecord, requested: unknown) {
  return atomic(db, () => {
    const deadline = followUpDeadline(db, clock(), w, requested);
    if (
      w.state !== 'miss' ||
      w.keepLooking ||
      !w.queryAlias ||
      getWishOnA(db, w.wishId)?.progressRevision !== w.progressRevision ||
      db.prepare("SELECT 1 FROM enrollment WHERE wish=? AND stage!='abandoned'").get(w.wishId)
    )
      throw conflict();
    if (!deadline)
      throw new ApiError('unprocessable_entity', 'Choose a future deadline.', 'Check your pairing and time zone.');
    const operation = randomUUID();
    db.prepare("INSERT OR REPLACE INTO enrollment VALUES(?,?,'pending',?,?,?)").run(
      w.wishId,
      w.scopeRevision + 1,
      w.deadlineAt,
      deadline,
      operation,
    );
    db.prepare('UPDATE wishes SET scope_revision=scope_revision+1 WHERE wish_id=?').run(w.wishId);
    updateWishProgressOnA(db, clock(), w.wishId, {
      state: 'incomplete',
      statusMessage: 'Confirming follow-up',
      safeAction: 'Both workspaces must confirm before checks can start.',
    });
    enqueueJob(db, clock, { opKey: operation, kind: 'enroll', scopeAlias: w.wishId });
  });
}

export function queueManual(db: DB, clock: Clock, w: WishRecord) {
  atomic(db, () => {
    if (
      !w.keepLooking ||
      !['waiting', 'incomplete'].includes(w.state) ||
      getWishOnA(db, w.wishId)?.progressRevision !== w.progressRevision ||
      db.prepare('SELECT outcome FROM check_history WHERE wish=? ORDER BY rowid DESC LIMIT 1').get(w.wishId)
        ?.outcome === 'paused' ||
      db
        .prepare("SELECT 1 FROM jobs WHERE scope_alias=? AND kind='manual' AND status IN ('queued','leased')")
        .get(w.wishId)
    )
      throw conflict();
    enqueueJob(db, clock, { opKey: randomUUID(), kind: 'manual', scopeAlias: w.wishId });
  });
}

function abandon(db: DB, clock: Clock, w: WishRecord) {
  db.prepare("UPDATE enrollment SET stage='rolling_back' WHERE wish=?").run(w.wishId);
  db.prepare("UPDATE jobs SET status='cancelled' WHERE scope_alias=? AND kind='enroll' AND status!='completed'").run(
    w.wishId,
  );
  enqueueJob(db, clock, { opKey: randomUUID(), scopeAlias: w.wishId, kind: 'rollback' });
  updateWishProgressOnA(db, clock(), w.wishId, {
    state: 'miss',
    statusMessage: 'Follow-up was not saved',
    safeAction: 'Waiting for both workspaces to clear the incomplete request.',
  });
}

export async function recoverFollowUp(db: DB, clock: Clock, peer: WishPeerClient, only?: string) {
  const rows = db.prepare("SELECT wish FROM enrollment WHERE stage='pending' AND deadline<=?").all(iso(clock()));
  for (const row of rows)
    atomic(db, () => {
      const w = getWishOnA(db, String(row.wish));
      if (w?.state === 'incomplete' && !w.keepLooking) abandon(db, clock, w);
    });
  db.prepare("UPDATE jobs SET status='queued',next_run_at=? WHERE kind='rollback' AND status='paused'").run(
    iso(clock()),
  );
  const jobs = db
    .prepare(
      "SELECT id FROM jobs WHERE kind IN ('enroll','rollback','manual') AND status='queued' AND (? IS NULL OR scope_alias=?) ORDER BY created_at LIMIT 100",
    )
    .all(only ?? null, only ?? null);
  for (const row of jobs) {
    const worker = randomUUID();
    const job = claimNextJob(db, clock, worker, 150000, String(row.id));
    if (!job) continue;
    const id = job.scopeAlias!;
    const w = getWishOnA(db, id);
    const e = db.prepare('SELECT * FROM enrollment WHERE wish=?').get(id);
    if (
      !w ||
      !e ||
      w.state === 'closed' ||
      (job.kind === 'manual' && (!w.keepLooking || w.state === 'review' || w.state === 'ready'))
    ) {
      completeJob(db, clock, job.id);
      continue;
    }
    const live = () =>
      getWishOnA(db, id)?.scopeRevision === w.scopeRevision &&
      getWishOnA(db, id)?.state !== 'closed' &&
      getPairByAlias(db, w.pairAlias)?.status === 'active' &&
      getRecordingVersion(db, w.sourceVersionId)?.isCurrent &&
      !!db.prepare("SELECT 1 FROM jobs WHERE id=? AND status='leased' AND lease_owner=?").get(job.id, worker);
    const deadline = String(e.deadline);
    try {
      if (!peer.followUp) throw Error();
      const phases =
        job.kind === 'manual' ? ['manual'] : job.kind === 'rollback' ? ['rollback'] : ['stage', 'activate'];
      for (const phase of phases)
        for (const target of phase === 'activate' ? (['b', 'c'] as const) : (['c', 'b'] as const)) {
          if (target === 'c' && phase === 'manual') continue;
          if (!live() || (phase !== 'rollback' && Date.parse(deadline) <= clock())) throw Error();
          const eventId = job.opKey + '-' + phase + '-' + target;
          await peer.followUp(
            target,
            phase === 'manual'
              ? '/check'
              : target === 'b'
                ? '/requests/enroll'
                : '/queries/' + w.queryAlias + '/enroll',
            {
              phase,
              eventId,
              operation: job.opKey,
              wishAlias: id,
              wishRevision: w.scopeRevision,
              pairAlias: w.pairAlias,
              pairRevision: w.pairRevision,
              queryAlias: w.queryAlias,
              attempt: w.attemptsUsed,
              deadline,
            },
          );
        }
      atomic(db, () => {
        if (!live() || (job.kind !== 'rollback' && Date.parse(deadline) <= clock())) throw Error();
        if (job.kind === 'enroll') {
          db.prepare("UPDATE enrollment SET stage='active' WHERE wish=?").run(id);
          db.prepare('UPDATE wishes SET keep_looking=1,deadline_at=?,next_check_at=? WHERE wish_id=?').run(
            deadline,
            nextCheck(clock(), deadline),
            id,
          );
          db.prepare('UPDATE local_queries SET expires_at=? WHERE query_alias=?').run(deadline, w.queryAlias);
          updateWishProgressOnA(db, clock(), id, { state: 'waiting', statusMessage: 'Looking for another view' });
        } else if (job.kind === 'rollback') {
          db.prepare("UPDATE enrollment SET stage='abandoned' WHERE wish=?").run(id);
          updateWishProgressOnA(db, clock(), id, {
            state: 'miss',
            statusMessage: 'Follow-up was not saved',
            safeAction: 'You can try again.',
          });
        }
        completeJob(db, clock, job.id);
      });
    } catch {
      let rollback = false;
      atomic(db, () => {
        if (!live()) return;
        const failed = failJob(db, clock, job.id, { kind: 'transient', safeError: 'Waiting for confirmation' });
        if (job.kind === 'enroll' && (failed.status === 'paused' || Date.parse(deadline) <= clock())) {
          abandon(db, clock, w);
          rollback = true;
        } else if (job.kind === 'manual' && getWishOnA(db, id)?.progressRevision === w.progressRevision) {
          updateWishProgressOnA(db, clock(), id, {
            state: 'incomplete',
            statusMessage: 'Check not confirmed',
            safeAction: 'Check the connection to the other workspace.',
          });
        }
      });
      if (rollback) await recoverFollowUp(db, clock, peer, id);
    }
  }
}

// Enrollment is an independent stream per operation. A receipt binds the exact revision and command.
export function acceptCommand(db: DB, clock: Clock, target: 'b' | 'c', raw: unknown, manual = false) {
  const keys = [
    'phase',
    'eventId',
    'operation',
    'wishAlias',
    'wishRevision',
    'pairAlias',
    'pairRevision',
    'queryAlias',
    'attempt',
    'deadline',
  ];
  const body = assertExactKeys(raw, keys);
  const {
    phase,
    eventId,
    operation,
    wishAlias: id,
    wishRevision: rev,
    pairAlias: pair,
    pairRevision,
    queryAlias,
    attempt,
    deadline,
  } = body;
  if (
    typeof id !== 'string' ||
    typeof operation !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(operation) ||
    typeof phase !== 'string' ||
    !(manual ? ['manual'] : ['stage', 'activate', 'rollback']).includes(phase) ||
    eventId !== operation + '-' + phase + '-' + target ||
    typeof rev !== 'number' ||
    !Number.isSafeInteger(rev) ||
    rev < 2 ||
    typeof pair !== 'string' ||
    typeof deadline !== 'string' ||
    !Number.isFinite(Date.parse(deadline)) ||
    iso(Date.parse(deadline)) !== deadline ||
    typeof queryAlias !== 'string'
  )
    throw conflict();
  const digest = createHash('sha256')
    .update(JSON.stringify(keys.map((k) => body[k])))
    .digest('hex');
  const ack = { eventId, appliedRevision: rev, status: 'applied' };
  const existing = db.prepare("SELECT content_digest FROM event_receipts WHERE sender='a' AND event_id=?").get(eventId);
  if (existing && existing.content_digest !== digest) throw conflict();
  const w =
    target === 'b'
      ? getWishInstructionOnB(db, id)
      : db
          .prepare(
            'SELECT pair_alias pairAlias,pair_revision pairRevision,query_alias queryAlias,attempt,wish_revision wishRevision,expires_at deadlineAt FROM matcher_queries WHERE query_alias=? AND wish_alias=?',
          )
          .get(queryAlias, id);
  if (
    !w ||
    w.pairAlias !== pair ||
    w.pairRevision !== pairRevision ||
    w.queryAlias !== queryAlias ||
    w.attempt !== attempt ||
    Number(w.wishRevision) > rev ||
    db.prepare('SELECT 1 FROM terminal_scopes WHERE scope_key IN (?,?)').get('pair:' + pair, 'wish:' + pair + ':' + id)
  )
    throw conflict();
  const p = getPairByAlias(db, pair);
  if (
    target === 'b' &&
    (p?.status !== 'active' || p.scopeRevision !== pairRevision || Date.parse(deadline) > Date.parse(p.expiresAt))
  )
    throw conflict();
  const e = db.prepare('SELECT * FROM enrollment WHERE wish=?').get(id);
  if (
    phase !== 'rollback' &&
    (Date.parse(deadline) <= clock() ||
      Date.parse(deadline) > clock() + 604800000 ||
      (e?.stage === 'abandoned' && e.revision === rev))
  )
    throw conflict();
  if (existing) return ack;
  if (manual) {
    if (e?.stage !== 'active' || e.revision !== rev || e.deadline !== deadline || w.wishRevision !== rev)
      throw conflict();
    return { ...ack, id, operation, rev, pair, digest };
  }
  if (
    target === 'b' &&
    db.prepare("SELECT 1 FROM wish_instructions WHERE wish_alias=? AND state IN ('review','closed')").get(id)
  )
    throw conflict();
  if (phase === 'stage') {
    if (target === 'b' && !db.prepare("SELECT 1 FROM wish_instructions WHERE wish_alias=? AND state='miss'").get(id))
      throw conflict();
    if (rev <= Number(w.wishRevision) || (e && e.stage !== 'abandoned') || Date.parse(String(w.deadlineAt)) <= clock())
      throw conflict();
    db.prepare("INSERT OR REPLACE INTO enrollment VALUES(?,?,'pending',?,?,?)").run(
      id,
      rev,
      String(w.deadlineAt),
      deadline,
      operation,
    );
  } else {
    if (
      phase === 'activate' &&
      (!e || e.revision !== rev || e.operation !== operation || e.stage !== 'pending' || e.deadline !== deadline)
    )
      throw conflict();
    if (e && Number(e.revision) > rev) throw conflict();
    const active = phase === 'activate';
    const original = String(e?.original_deadline ?? w.deadlineAt);
    db.prepare('INSERT OR REPLACE INTO enrollment VALUES(?,?,?,?,?,?)').run(
      id,
      rev,
      active ? 'active' : 'abandoned',
      original,
      deadline,
      operation,
    );
    if (target === 'b')
      db.prepare(
        "UPDATE wish_instructions SET wish_revision=?,saved=?,deadline_at=?,state='miss' WHERE wish_alias=?",
      ).run(rev, +active, active ? deadline : original, id);
    else
      db.prepare('UPDATE matcher_queries SET wish_revision=?,saved=?,expires_at=? WHERE query_alias=?').run(
        rev,
        +active,
        active ? deadline : original,
        queryAlias,
      );
  }
  recordCommand(db, clock, target, eventId, operation, rev, digest);
  return ack;
}
export function recordCommand(
  db: DB,
  clock: Clock,
  target: string,
  event: string,
  operation: string,
  rev: number,
  digest: string,
) {
  db.prepare(
    "INSERT INTO event_receipts(sender,event_id,audience,stream_key,sequence,resource_revision,kind,content_digest,applied_status,applied_at) VALUES('a',?,?,?,1,?,'follow',?,'applied',?)",
  ).run(event, target, 'follow:' + operation + ':' + event, rev, digest, iso(clock()));
}
export function mountEnrollment(app: Express, auth: RequestHandler, db: DB, clock: Clock, target: 'b' | 'c') {
  app.post(target === 'b' ? '/requests/enroll' : '/queries/:alias/enroll', auth, (req, res) => {
    if (res.locals.peerSender !== 'a' || (target === 'c' && req.params.alias !== req.body?.queryAlias))
      throw conflict();
    res.json(atomic(db, () => acceptCommand(db, clock, target, req.body)));
  });
}
