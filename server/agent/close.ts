import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { enqueueCleanupObligation, runCleanupSweep } from '../store/cleanup.js';
import { acknowledgeOutboxEvent, commitWithOutboxEvent, listPendingOutboxEvents, type PeerEventEnvelope } from '../store/events.js';
import { atomic } from '../store/database.js';
import { cancelScopeJobs } from '../store/jobs.js';
import { withdrawPairLocally } from '../store/pairs.js';
import { closeWishOnB, updateWishProgressOnA } from '../store/wishes.js';

export interface ScopePeer {
  postEvent(envelope: PeerEventEnvelope): Promise<void>;
  deleteQueryOnC(alias: string): Promise<void>;
}

interface Closure {
  pairAlias: string;
  wishAlias?: string | undefined;
  cause: string;
}

export function invalidateScope(db: DatabaseSync, clock: () => number, input: Closure): void {
  const { pairAlias, wishAlias, cause } = input;
  const now = clock();
  const scopeKey = wishAlias ? `wish:${pairAlias}:${wishAlias}` : `pair:${pairAlias}`;
  const role = db.prepare("SELECT value FROM meta WHERE key = 'role'").get()!.value as string;
  const args = [pairAlias, wishAlias ?? null, wishAlias ?? null];
  const wishes = db.prepare(`SELECT wish_id AS id FROM wishes WHERE pair_alias = ? AND (? IS NULL OR wish_id = ?)
    UNION SELECT wish_alias FROM wish_instructions WHERE pair_alias = ? AND (? IS NULL OR wish_alias = ?)`).all(...args, ...args);
  for (const { id } of wishes) {
    cancelScopeJobs(db, clock, String(id));
    updateWishProgressOnA(db, now, String(id), { state: 'closed', statusMessage: 'Closed', closed: true });
    closeWishOnB(db, now, String(id));
    db.prepare("UPDATE candidates SET status = 'expired' WHERE wish_alias = ? AND status IN ('ranked','pending_review')").run(id!);
  }
  if (!wishAlias) {
    cancelScopeJobs(db, clock, pairAlias);
    withdrawPairLocally(db, now, pairAlias);
    if (cause === 'expired') {
      db.prepare("UPDATE pairs SET status = 'expired', withdrawn_at = NULL WHERE pair_alias = ?").run(pairAlias);
    }
  }
  db.prepare('INSERT OR IGNORE INTO terminal_scopes VALUES (?, ?, 1, ?)').run(scopeKey, cause, new Date(now).toISOString());

  // Persist each remote dependency before local deletion removes the aliases.
  const queries = db.prepare(`SELECT query_alias FROM local_queries WHERE wish_id IN
    (SELECT wish_id FROM wishes WHERE pair_alias = ? AND (? IS NULL OR wish_id = ?))
    UNION SELECT query_alias FROM wish_instructions WHERE pair_alias = ? AND (? IS NULL OR wish_alias = ?)`).all(...args, ...args);
  for (const { query_alias } of queries) {
    enqueueCleanupObligation(db, clock, { cause, scopeKey, targetService: 'c', targetRef: `query:${query_alias}` });
  }
  enqueueCleanupObligation(db, clock, { cause, scopeKey, targetService: role, targetRef: `features:${scopeKey}` });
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
    payload: { cause: input.cause },
  });
}

export function expireScopes(db: DatabaseSync, clock: () => number): boolean {
  const now = new Date(clock()).toISOString();
  const expired = db.prepare("SELECT pair_alias FROM pairs WHERE status IN ('active','pending') AND expires_at <= ?").all(now);
  const overdue = db.prepare(`SELECT pair_alias, wish_id AS alias FROM wishes WHERE state != 'closed' AND deadline_at <= ?
    UNION SELECT pair_alias, wish_alias FROM wish_instructions WHERE state != 'closed' AND deadline_at <= ?`).all(now, now);
  if (!expired.length && !overdue.length) return false;
  atomic(db, () => {
    for (const pair of expired) {
      invalidateScope(db, clock, { pairAlias: String(pair.pair_alias), cause: 'expired' });
    }
    for (const row of overdue) {
      if (expired.some(pair => pair.pair_alias === row.pair_alias)) continue;
      invalidateScope(db, clock, { pairAlias: String(row.pair_alias), wishAlias: String(row.alias), cause: 'expired' });
    }
  });
  return true;
}

export async function reconcileScope(db: DatabaseSync, clock: () => number, peer?: ScopePeer): Promise<void> {
  await runCleanupSweep(db, clock, { deleteQueryOnC: peer?.deleteQueryOnC });
  if (!peer) return;
  for (const event of listPendingOutboxEvents(db)) {
    if (event.kind === 'pair.accepted' && (Date.parse(event.expiry!) <= clock() ||
        db.prepare('SELECT 1 FROM terminal_scopes WHERE scope_key = ?').get(`pair:${event.pairAlias}`))) {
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
