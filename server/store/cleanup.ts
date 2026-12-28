import { purgeFeaturesForScope } from './features.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';

export const CLEANUP_DEADLINE_MS = 15 * 60 * 1000;

export interface CleanupObligationRecord {
  id: string;
  cause: string;
  scopeKey: string;
  targetService: string;
  targetRef: string;
  triggerAt: string;
  dueAt: string;
  attempt: number;
  status: 'pending' | 'overdue' | 'verified';
  lastError: string | null;
  verifiedAt: string | null;
}

/**
 * Sole deletion executor across private roles and visitor sessions.
 */
export function enqueueCleanupObligation(
  db: DatabaseSync,
  clock: () => number,
  input: {
    cause: string;
    scopeKey: string;
    targetService: string;
    targetRef: string;
    triggerAtMs?: number;
  },
): CleanupObligationRecord {
  const triggerMs = input.triggerAtMs ?? clock();
  const triggerAt = new Date(triggerMs).toISOString();
  const dueAt = new Date(triggerMs + CLEANUP_DEADLINE_MS).toISOString();
  const nowIso = new Date(clock()).toISOString();
  const id = `cln-${crypto.randomUUID()}`;

  db.prepare(
    `INSERT INTO cleanup_obligations (
      id, cause, scope_key, target_service, target_ref, trigger_at, due_at, attempt, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'pending', ?)`,
  ).run(id, input.cause, input.scopeKey, input.targetService, input.targetRef, triggerAt, dueAt, nowIso);

  return {
    id,
    cause: input.cause,
    scopeKey: input.scopeKey,
    targetService: input.targetService,
    targetRef: input.targetRef,
    triggerAt,
    dueAt,
    attempt: 0,
    status: 'pending',
    lastError: null,
    verifiedAt: null,
  };
}

export async function runCleanupSweep(
  db: DatabaseSync,
  clock: () => number,
  executors?: {
    deleteTarget?: (item: CleanupObligationRecord) => Promise<void>;
    deleteQueryOnC?: ((alias: string) => Promise<void>) | undefined;
    verifyAbsent?: (item: CleanupObligationRecord) => Promise<boolean>;
  },
): Promise<{ verified: number; pending: number; overdue: number }> {
  const nowMs = clock();
  const nowIso = new Date(nowMs).toISOString();

  const rows = db
    .prepare(
      `SELECT id, cause, scope_key, target_service, target_ref, trigger_at, due_at, attempt, status, last_error, verified_at
       FROM cleanup_obligations
       WHERE status IN ('pending', 'overdue')
       ORDER BY due_at ASC`,
    )
    .all() as unknown as Array<{
    id: string;
    cause: string;
    scope_key: string;
    target_service: string;
    target_ref: string;
    trigger_at: string;
    due_at: string;
    attempt: number;
    status: CleanupObligationRecord['status'];
    last_error: string | null;
    verified_at: string | null;
  }>;

  let verified = 0;
  let pending = 0;
  let overdue = 0;

  for (const r of rows) {
    const item: CleanupObligationRecord = {
      id: r.id,
      cause: r.cause,
      scopeKey: r.scope_key,
      targetService: r.target_service,
      targetRef: r.target_ref,
      triggerAt: r.trigger_at,
      dueAt: r.due_at,
      attempt: r.attempt + 1,
      status: r.status,
      lastError: r.last_error,
      verifiedAt: r.verified_at,
    };

    try {
      let confirmed = false;
      if (item.targetRef.startsWith('query:') && executors?.deleteQueryOnC) {
        await executors.deleteQueryOnC(item.targetRef.slice('query:'.length));
        confirmed = true;
      } else if (item.targetRef.startsWith('features:')) {
        const [, pair, wish] = item.scopeKey.split(':');
        if (!pair) throw new Error('Invalid feature scope.');
        purgeFeaturesForScope(db, pair, wish);
        confirmed = !db.prepare(
          'SELECT 1 FROM local_queries WHERE wish_id IN (SELECT wish_id FROM wishes WHERE pair_alias = ? AND (? IS NULL OR wish_id = ?))',
        ).get(pair, wish ?? null, wish ?? null) && !db.prepare(
          'SELECT 1 FROM matcher_queries WHERE pair_alias = ? AND (? IS NULL OR wish_alias = ?)',
        ).get(pair, wish ?? null, wish ?? null) && Boolean(wish || !db.prepare(
          'SELECT 1 FROM local_feature_index WHERE collection_alias IN (SELECT collection_alias FROM collections WHERE pair_alias = ?)',
        ).get(pair));
      } else if (executors?.deleteTarget) {
        await executors.deleteTarget(item);
      } else if (item.targetRef.startsWith('file:')) {
        const filePath = item.targetRef.slice('file:'.length);
        if (fs.existsSync(filePath)) {
          fs.rmSync(filePath, { force: true });
        }
      }

      const absent = executors?.verifyAbsent
        ? await executors.verifyAbsent(item)
        : item.targetRef.startsWith('file:')
          ? !fs.existsSync(item.targetRef.slice('file:'.length))
          : confirmed;

      if (absent) {
        db.prepare(
          "UPDATE cleanup_obligations SET attempt = ?, status = 'verified', last_error = NULL, verified_at = ? WHERE id = ?",
        ).run(item.attempt, nowIso, item.id);
        verified += 1;
        continue;
      }
      throw new Error('Target still present after deletion attempt.');
    } catch (err) {
      const msg = (err instanceof Error ? err.message : String(err)).slice(0, 200);
      const pastDeadline = Date.parse(item.dueAt) <= nowMs;
      const nextStatus = pastDeadline ? 'overdue' : 'pending';
      db.prepare("UPDATE cleanup_obligations SET attempt = ?, status = ?, last_error = ? WHERE id = ? AND status != 'verified'").run(
        item.attempt,
        nextStatus,
        msg,
        item.id,
      );
      if (pastDeadline) overdue += 1;
      else pending += 1;
    }
  }

  return { verified, pending, overdue };
}
