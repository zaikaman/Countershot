import { commitWithOutboxEvent } from './events.js';
import { atomic } from './database.js';
import { purgeWindows, retireWindows } from './windows.js';
import type { Observation } from './scans.js';
import path from 'node:path';
import { purgeFeaturesForScope } from './features.js';
import crypto from 'node:crypto';
import { eraseMedia } from './cloud.js';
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

    if (Date.parse(item.dueAt) <= nowMs) {
      db.prepare('INSERT OR IGNORE INTO cleanup_breaches VALUES(?,?,?)').run(item.id, item.dueAt, nowIso);
    }
    try {
      let confirmed = false;
      if (item.targetRef.startsWith('windows:')) {
        confirmed = await purgeWindows(db, item.targetRef.slice(8));
      } else if (item.targetRef.startsWith('query:') && executors?.deleteQueryOnC) {
        await executors.deleteQueryOnC(item.targetRef.slice('query:'.length));
        confirmed = true;
      } else if (item.targetRef.startsWith('features:')) {
        const [, pair, wish] = item.scopeKey.split(':');
        if (!pair) throw new Error('Invalid feature scope.');
        purgeFeaturesForScope(db, pair, wish);
        confirmed =
          !db
            .prepare(
              'SELECT 1 FROM local_queries WHERE wish_id IN (SELECT wish_id FROM wishes WHERE pair_alias = ? AND (? IS NULL OR wish_id = ?))',
            )
            .get(pair, wish ?? null, wish ?? null) &&
          !db
            .prepare('SELECT 1 FROM matcher_queries WHERE pair_alias = ? AND (? IS NULL OR wish_alias = ?)')
            .get(pair, wish ?? null, wish ?? null) &&
          Boolean(
            wish ||
            !db
              .prepare(
                'SELECT 1 FROM local_feature_index WHERE collection_alias IN (SELECT collection_alias FROM collections WHERE pair_alias = ?)',
              )
              .get(pair),
          );
      } else if (executors?.deleteTarget) {
        await executors.deleteTarget(item);
      } else if (item.targetRef.startsWith('file:')) {
        const filePath = item.targetRef.slice('file:'.length);
        if (renderJobs.has(filePath)) throw Error('Waiting for renderer to stop');
        if (fs.existsSync(filePath)) {
          eraseMedia(db, filePath);
        }
      }

      const absent = executors?.verifyAbsent
        ? await executors.verifyAbsent(item)
        : item.targetRef.startsWith('file:')
          ? !fs.existsSync(item.targetRef.slice('file:'.length))
          : confirmed;

      if (absent) {
        db.prepare(
          "UPDATE cleanup_obligations SET attempt = ?, status = 'verified', last_error = NULL, verified_at = ?, target_ref=CASE WHEN target_ref LIKE 'file:%' THEN 'removed' ELSE target_ref END WHERE id = ?",
        ).run(item.attempt, nowIso, item.id);
        verified += 1;
        continue;
      }
      throw new Error('Target still present after deletion attempt.');
    } catch {
      const msg = 'Removal not yet verified.';
      const pastDeadline = Date.parse(item.dueAt) <= nowMs;
      const nextStatus = pastDeadline ? 'overdue' : 'pending';
      db.prepare(
        "UPDATE cleanup_obligations SET attempt = ?, status = ?, last_error = ? WHERE id = ? AND status != 'verified'",
      ).run(item.attempt, nextStatus, msg, item.id);
      if (pastDeadline) overdue += 1;
      else pending += 1;
    }
  }

  return { verified, pending, overdue };
}

export const renderJobs = new Map<string, AbortController>();

export function discardPreview(
  db: DatabaseSync,
  clock: () => number,
  id: string,
  cause: string,
  revision?: number,
  triggerAtMs = clock(),
) {
  const rows = db
    .prepare(
      `SELECT c.file_path,c.revision,r.wish_alias,i.pair_alias FROM review_revisions c
    JOIN reviews r ON r.review_id=c.review_id JOIN wish_instructions i ON r.wish_alias=i.wish_alias
    WHERE c.review_id=? AND (? IS NULL OR c.revision=?) AND c.file_path IS NOT NULL`,
    )
    .all(id, revision ?? null, revision ?? null);
  for (const row of rows) {
    const file = String(row.file_path);
    renderJobs.get(file)?.abort();
    db.prepare('DELETE FROM preview_reads WHERE review_id=? AND revision=?').run(id, row.revision!);
    enqueueCleanupObligation(db, clock, {
      cause,
      triggerAtMs,
      scopeKey: `wish:${row.pair_alias}:${row.wish_alias}`,
      targetService: 'b',
      targetRef: 'file:' + file,
    });
    db.prepare(
      `UPDATE review_revisions SET state=?,file_path=NULL,preview_session=NULL,previewed_at=NULL,digest=NULL
      WHERE review_id=? AND revision=?`,
    ).run(cause === 'failed' ? 'failed' : 'superseded', id, row.revision!);
  }
}

export function retireViews(
  db: DatabaseSync,
  clock: () => number,
  wish: string,
  cause: string,
  triggerAtMs = clock(),
) {
  for (const row of db.prepare('SELECT id FROM saves WHERE wish=? AND closed_at IS NULL').all(wish))
    closeSave(db, clock, String(row.id), 'cancelled', triggerAtMs);
  for (const row of db.prepare('SELECT review_id FROM reviews WHERE wish_alias=?').all(wish)) {
    discardPreview(db, clock, String(row.review_id), cause, undefined, triggerAtMs);
    db.prepare('DELETE FROM review_revisions WHERE review_id=?').run(row.review_id!);
    db.prepare('DELETE FROM idempotency_keys WHERE route IN (?,?)').run(
      'POST /reviews/' + row.review_id + '/preview',
      'POST /reviews/' + row.review_id + '/acknowledge',
    );
  }
  db.prepare(
    `DELETE FROM play_start_orders WHERE alias IN (SELECT alias FROM releases WHERE wish_id=? UNION SELECT alias FROM grants WHERE wish_alias=?)`,
  ).run(wish, wish);
  db.prepare(
    `DELETE FROM play_sessions WHERE alias IN (SELECT alias FROM releases WHERE wish_id=? UNION SELECT alias FROM grants WHERE wish_alias=?)`,
  ).run(wish, wish);
  db.prepare('DELETE FROM releases WHERE wish_id=?').run(wish);
  db.prepare(
    `UPDATE grants SET revision=revision+1,revoked_at=?,file_path=NULL,digest=NULL,terms=NULL,byte_count=NULL
    WHERE wish_alias=? AND revoked_at IS NULL`,
  ).run(new Date(clock()).toISOString(), wish);
  // Preserve the pair's sequence even when a cancellation beats an unsent
  // ready event. A new event ID prevents a late ready receipt acknowledging it.
  db.prepare(
    `UPDATE outbox_events SET event_id=lower(hex(randomblob(16))), operation_id=lower(hex(randomblob(16))), kind='wish.closed',
      expiry=NULL, payload_json=? WHERE wish_alias=? AND state='pending' AND kind IN ('wish.ready','wish.unavailable','wish.checked')`,
  ).run(JSON.stringify({ cause: 'closed', triggerAtMs }), wish);
  db.prepare(
    "UPDATE outbox_events SET state='superseded',payload_json='{}' WHERE wish_alias=? AND kind IN ('wish.ready','wish.unavailable','wish.checked')",
  ).run(wish);
  db.prepare('DELETE FROM candidates WHERE wish_alias=?').run(wish);
  db.prepare('DELETE FROM enrollment WHERE wish=?').run(wish);
  db.prepare("UPDATE wish_instructions SET confirmed_question='' WHERE wish_alias=?").run(wish);
}

// Only the dedicated random-name render directory belongs to this executor.
export function recoverRenders(db: DatabaseSync, clock: () => number) {
  const dir = path.join(path.dirname(db.location()!), 'renders');
  for (const row of db.prepare("SELECT review_id FROM review_revisions WHERE state='rendering'").all()) {
    discardPreview(db, clock, String(row.review_id), 'failed');
  }
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    if (!/^[a-f0-9-]{36}\.mp4$/.test(name)) continue;
    const file = path.join(dir, name);
    if (
      db.prepare("SELECT 1 FROM review_revisions WHERE file_path=? AND state='ready'").get(file) ||
      db.prepare('SELECT 1 FROM cleanup_obligations WHERE target_ref=?').get('file:' + file)
    )
      continue;
    enqueueCleanupObligation(db, clock, {
      scopeKey: 'orphan',
      cause: 'interrupted',
      targetService: 'b',
      targetRef: 'file:' + file,
    });
  }
}

export function discardTransfer(file: string) {
  fs.rmSync(file, { force: true });
}

// Keep the lease check and removal together. A replacement worker must never
// inherit a deferred deletion for the same temporary path.
export function recoverTransfers(db: DatabaseSync) {
  const dir = path.join(path.dirname(db.location()!), 'imports');
  if (!fs.existsSync(dir)) return;
  atomic(db, () => {
    if (db.prepare("SELECT 1 FROM jobs WHERE kind='scan' AND status='leased'").get()) return;
    for (const name of fs.readdirSync(dir)) {
      if (/^[a-f0-9-]{36}\.mp4\.part$/.test(name)) discardTransfer(path.join(dir, name));
    }
  });
}
export function retireImport(
  db: DatabaseSync,
  clock: () => number,
  o: Observation,
  cause: 'removed' | 'superseded',
) {
  const changed = db
    .prepare(
      "UPDATE observations SET outcome=?,local_version=NULL WHERE id=? AND outcome NOT IN ('removed','superseded')",
    )
    .run(cause, o.id);
  if (!changed.changes) return;
  const dir = path.join(path.dirname(db.location()!), 'imports');
  for (const suffix of ['.mp4', '.mp4.part']) {
    enqueueCleanupObligation(db, clock, {
      cause,
      scopeKey: 'pair:' + o.pair,
      targetService: 'b',
      targetRef: 'file:' + path.join(dir, o.id + suffix),
    });
  }
  if (!o.local_version) return;
  retireWindows(db, clock, o.pair, o.local_version);
  db.prepare('UPDATE recording_versions SET is_current=0,superseded_at=? WHERE version_id=?').run(
    new Date(clock()).toISOString(),
    o.local_version,
  );
  db.prepare('DELETE FROM local_feature_index WHERE version_id=?').run(o.local_version);
  for (const r of db
    .prepare(
      `SELECT i.*,r.review_id,r.state review_state FROM reviews r JOIN wish_instructions i USING(wish_alias)
  WHERE r.version_id=? AND r.state IN ('approved','pending') AND i.state='review'`,
    )
    .all(o.local_version)) {
    const wish = String(r.wish_alias);
    const end = r.review_state === 'approved' || !r.saved;
    commitWithOutboxEvent(
      db,
      clock,
      () => {
        if (end) {
          retireViews(db, clock, wish, cause);
          enqueueCleanupObligation(db, clock, {
            cause,
            scopeKey: 'wish:' + o.pair + ':' + wish,
            targetService: 'c',
            targetRef: 'query:' + r.query_alias,
          });
        } else {
          discardPreview(db, clock, String(r.review_id), cause);
          db.prepare("UPDATE reviews SET state='invalidated' WHERE review_id=?").run(r.review_id!);
        }
        db.prepare('UPDATE wish_instructions SET state=? WHERE wish_alias=?').run(
          end ? 'closed' : 'miss',
          wish,
        );
      },
      {
        sender: 'b',
        audience: 'a',
        eventId: crypto.randomUUID(),
        operationId: crypto.randomUUID(),
        pairAlias: o.pair,
        wishAlias: wish,
        pairRevision: Number(r.pair_revision),
        wishRevision: Number(r.wish_revision),
        resourceRevision: Number(r.wish_revision),
        expiry: String(r.deadline_at),
        kind: end ? 'wish.closed' : 'wish.unavailable',
        payload: end ? { triggerAtMs: clock() } : { state: 'miss' },
      },
    );
  }
}
export function retireCollection(db: DatabaseSync, clock: () => number, pair: string, trigger?: number) {
  retireWindows(db, clock, pair, undefined, trigger);
  for (const o of db.prepare('SELECT * FROM observations WHERE pair=?').all(pair) as unknown as Observation[])
    retireImport(db, clock, o, 'removed');
  db.prepare('UPDATE scans SET finished=?,marker=NULL WHERE pair=? AND finished IS NULL').run(
    new Date(clock()).toISOString(),
    pair,
  );
  db.prepare('DELETE FROM scan_markers WHERE scan IN (SELECT id FROM scans WHERE pair=?)').run(pair);
  db.prepare('DELETE FROM observations WHERE pair=?').run(pair);
  db.prepare('DELETE FROM box_bindings WHERE pair=?').run(pair);
}

export const saveTransfers = new Map<string, AbortController>();
export function savePath(db: DatabaseSync, id: string, input = false) {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('Invalid temporary file');
  return path.join(path.dirname(db.location()!), 'keepsakes', id + (input ? '-cut' : '') + '.mp4');
}
export function discardSaveFile(
  db: DatabaseSync,
  clock: () => number,
  id: string,
  input = false,
  at = clock(),
) {
  const file = savePath(db, id, input);
  renderJobs.get(file)?.abort();
  enqueueCleanupObligation(db, clock, {
    scopeKey: 'save:' + id,
    cause: 'save finished',
    targetService: 'local',
    targetRef: 'file:' + file,
    triggerAtMs: at,
  });
}
// Called inside the same transaction as parent revocation or a save decision.
// A dispatched write can only move to checking or verified, never back to review.
export function closeSave(
  db: DatabaseSync,
  clock: () => number,
  id: string,
  state: 'declined' | 'cancelled' | 'expired' | 'checking' | 'verified',
  at = clock(),
) {
  const row = db
    .prepare(
      `UPDATE saves SET closed_at=?,state=CASE WHEN dispatch_at IS NOT NULL AND ?!='verified' THEN 'checking' ELSE ? END,
 preview_session=NULL,actor=NULL,retries=0,retry_at=NULL WHERE id=? AND closed_at IS NULL RETURNING terms`,
    )
    .get(at, state, state, id);
  if (!row) return;
  saveTransfers.get(savePath(db, id))?.abort();
  db.prepare('DELETE FROM play_sessions WHERE alias=?').run(id);
  if (JSON.parse(String(row.terms)).format === 'combined') {
    discardSaveFile(db, clock, id, false, at);
    discardSaveFile(db, clock, id, true, at);
  }
}
export function expireSaves(db: DatabaseSync, clock: () => number) {
  const rows = db.prepare('SELECT id,expiry FROM saves WHERE closed_at IS NULL AND expiry<=?').all(clock());
  for (const r of rows) atomic(db, () => closeSave(db, clock, String(r.id), 'expired', Number(r.expiry)));
  db.prepare("DELETE FROM saves WHERE closed_at<? AND state!='checking'").run(clock() - 7 * 86400000);
  return rows.length > 0;
}
