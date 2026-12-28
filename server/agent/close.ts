import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  expireSaves,
  retireCollection,
  enqueueCleanupObligation,
  runCleanupSweep,
  retireViews,
} from '../store/cleanup.js';
import {
  acknowledgeOutboxEvent,
  commitWithOutboxEvent,
  listPendingOutboxEvents,
  type PeerEventEnvelope,
} from '../store/events.js';
import { atomic } from '../store/database.js';
import { cancelScopeJobs } from '../store/jobs.js';
import { DISCLOSURE_VERSION, withdrawPairLocally } from '../store/pairs.js';
import { closeWishOnB, updateWishProgressOnA } from '../store/wishes.js';

export interface ScopePeer {
  saveRequest?: (route: string, init: RequestInit) => Promise<Response>;
  postEvent(envelope: PeerEventEnvelope): Promise<void>;
  deleteQueryOnC(alias: string): Promise<void>;
}

interface Closure {
  pairAlias: string;
  wishAlias?: string | undefined;
  cause: string;
  triggerAtMs?: number | undefined;
}

export function invalidateScope(db: DatabaseSync, clock: () => number, input: Closure): void {
  const { pairAlias, wishAlias, cause } = input;
  const now = clock();
  const scopeKey = wishAlias ? `wish:${pairAlias}:${wishAlias}` : `pair:${pairAlias}`;
  const role = db.prepare("SELECT value FROM meta WHERE key = 'role'").get()!.value as string;
  const args = [pairAlias, wishAlias ?? null, wishAlias ?? null];
  const wishes = db
    .prepare(
      `SELECT wish_id AS id FROM wishes WHERE pair_alias = ? AND (? IS NULL OR wish_id = ?)
    UNION SELECT wish_alias FROM wish_instructions WHERE pair_alias = ? AND (? IS NULL OR wish_alias = ?)`,
    )
    .all(...args, ...args);
  for (const { id } of wishes) {
    cancelScopeJobs(db, clock, String(id));
    retireViews(db, clock, String(id), cause, input.triggerAtMs);
    updateWishProgressOnA(db, now, String(id), {
      state: 'closed',
      statusMessage: cause === 'wish.closed' ? "This view isn't available" : 'Closed',
      closed: true,
    });
    closeWishOnB(db, now, String(id));
  }
  if (!wishAlias) {
    cancelScopeJobs(db, clock, pairAlias);
    if (role === 'b') retireCollection(db, clock, pairAlias, input.triggerAtMs);
    withdrawPairLocally(db, now, pairAlias);
    if (cause === 'expired') {
      db.prepare("UPDATE pairs SET status = 'expired', withdrawn_at = NULL WHERE pair_alias = ?").run(
        pairAlias,
      );
    }
  }
  db.prepare('INSERT OR IGNORE INTO terminal_scopes VALUES (?, ?, 1, ?)').run(
    scopeKey,
    cause,
    new Date(now).toISOString(),
  );

  // Persist each remote dependency before local deletion removes the aliases.
  const queries = db
    .prepare(
      `SELECT query_alias FROM local_queries WHERE wish_id IN
    (SELECT wish_id FROM wishes WHERE pair_alias = ? AND (? IS NULL OR wish_id = ?))
    UNION SELECT query_alias FROM wish_instructions WHERE pair_alias = ? AND (? IS NULL OR wish_alias = ?)`,
    )
    .all(...args, ...args);
  for (const { query_alias } of queries) {
    enqueueCleanupObligation(db, clock, {
      cause,
      scopeKey,
      triggerAtMs: input.triggerAtMs ?? now,
      targetService: 'c',
      targetRef: `query:${query_alias}`,
    });
  }
  enqueueCleanupObligation(db, clock, {
    cause,
    scopeKey,
    triggerAtMs: input.triggerAtMs ?? now,
    targetService: role,
    targetRef: `features:${scopeKey}`,
  });
}

export function closeScope(
  db: DatabaseSync,
  clock: () => number,
  input: Closure & { sender: 'a' | 'b'; audience: 'a' | 'b'; pairRevision: number },
): void {
  commitWithOutboxEvent(db, clock, () => invalidateScope(db, clock, input), {
    eventId: `evt-close-${crypto.randomUUID()}`,
    operationId: `op-close-${crypto.randomUUID()}`,
    sender: input.sender,
    audience: input.audience,
    pairAlias: input.pairAlias,
    pairRevision: input.pairRevision,
    ...(input.wishAlias ? { wishAlias: input.wishAlias } : {}),
    resourceRevision: input.pairRevision + 1,
    kind: input.wishAlias ? 'wish.closed' : 'pair.closed',
    payload: { cause: 'closed', triggerAtMs: input.triggerAtMs ?? clock() },
  });
}

export function expireScopes(db: DatabaseSync, clock: () => number): boolean {
  const savesEnded = expireSaves(db, clock);
  const now = new Date(clock()).toISOString();
  const expired = db
    .prepare(
      "SELECT pair_alias,MIN(expires_at,?) expires_at FROM pairs WHERE status IN ('active','pending') AND (expires_at <= ? OR disclosure_version != ?)",
    )
    .all(now, now, DISCLOSURE_VERSION);
  const overdue = db
    .prepare(
      `SELECT pair_alias, wish_id AS alias,deadline_at FROM wishes WHERE state != 'closed' AND deadline_at <= ?
    UNION SELECT pair_alias, wish_alias,deadline_at FROM wish_instructions WHERE state != 'closed' AND deadline_at <= ?`,
    )
    .all(now, now);
  const stale = db.prepare('SELECT wish_id,expiry FROM releases WHERE expiry<=?').all(now);
  for (const row of stale) {
    const w = db.prepare('SELECT pair_alias,pair_revision FROM wishes WHERE wish_id=?').get(row.wish_id!)!;
    closeScope(db, clock, {
      sender: 'a',
      audience: 'b',
      pairAlias: String(w.pair_alias),
      pairRevision: Number(w.pair_revision),
      wishAlias: String(row.wish_id),
      cause: 'expired',
      triggerAtMs: Date.parse(String(row.expiry)),
    });
  }
  const ended = db
    .prepare(
      `SELECT i.pair_alias,i.pair_revision,i.wish_alias,c.terms FROM wish_instructions i
    JOIN reviews r ON r.wish_alias=i.wish_alias JOIN review_revisions c ON c.review_id=r.review_id AND c.revision=r.revision
    WHERE i.state='review' AND r.state IN ('pending','approved') AND json_extract(c.terms,'$.expiry')<=?`,
    )
    .all(now);
  for (const row of ended)
    closeScope(db, clock, {
      sender: 'b',
      audience: 'a',
      pairAlias: String(row.pair_alias),
      pairRevision: Number(row.pair_revision),
      wishAlias: String(row.wish_alias),
      cause: 'expired',
      triggerAtMs: Date.parse(JSON.parse(String(row.terms)).expiry),
    });
  if (!expired.length && !overdue.length) return savesEnded || !!ended.length || !!stale.length;
  atomic(db, () => {
    for (const pair of expired) {
      invalidateScope(db, clock, {
        pairAlias: String(pair.pair_alias),
        cause: 'expired',
        triggerAtMs: Date.parse(String(pair.expires_at)),
      });
    }
    for (const row of overdue) {
      if (expired.some((pair) => pair.pair_alias === row.pair_alias)) continue;
      invalidateScope(db, clock, {
        pairAlias: String(row.pair_alias),
        wishAlias: String(row.alias),
        cause: 'expired',
        triggerAtMs: Date.parse(String(row.deadline_at)),
      });
    }
  });
  return true;
}

export async function reconcileScope(db: DatabaseSync, clock: () => number, peer?: ScopePeer): Promise<void> {
  await runCleanupSweep(db, clock, { deleteQueryOnC: peer?.deleteQueryOnC });
  if (!peer) return;
  for (const event of listPendingOutboxEvents(db)) {
    if (
      event.wishAlias &&
      (event.kind === 'wish.ready' || event.kind === 'wish.unavailable' || event.kind === 'wish.checked') &&
      (Date.parse(event.expiry!) <= clock() ||
        db
          .prepare('SELECT 1 FROM terminal_scopes WHERE scope_key IN (?,?)')
          .get('pair:' + event.pairAlias, 'wish:' + event.pairAlias + ':' + event.wishAlias))
    )
      continue;
    if (
      event.kind === 'pair.accepted' &&
      (Date.parse(event.expiry!) <= clock() ||
        db.prepare('SELECT 1 FROM terminal_scopes WHERE scope_key = ?').get(`pair:${event.pairAlias}`))
    ) {
      db.prepare("UPDATE outbox_events SET state = 'superseded' WHERE event_id = ?").run(event.eventId);
      continue;
    }
    try {
      await peer.postEvent(event);
      acknowledgeOutboxEvent(db, event.eventId, new Date(clock()).toISOString());
    } catch {
      // Keep the original sequence and event ID for the next reconciliation.
    }
  }
}
