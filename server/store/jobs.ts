import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

/**
 * Sole retry schedule and lease policy owner for all durable work.
 * Retry 1 after 1 minute, retry 2 after 5 minutes, pause after 2 retries.
 */
export const RETRY_BACKOFF_MS: readonly [number, number] = Object.freeze([60_000, 300_000]);
export const MAX_RETRIES = 2;

export type JobStatus = 'queued' | 'leased' | 'completed' | 'paused' | 'failed_permanent' | 'cancelled';

export interface JobRecord {
  id: string;
  opKey: string;
  kind: string;
  scopeAlias: string | null;
  priority: number;
  status: JobStatus;
  attempt: number;
  maxRetries: number;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  nextRunAt: string;
  lastSafeError: string | null;
  resumeStateJson: string | null;
  terminalAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RawJobRow {
  id: string;
  op_key: string;
  kind: string;
  scope_alias: string | null;
  priority: number;
  status: JobStatus;
  attempt: number;
  max_retries: number;
  lease_owner: string | null;
  lease_expires_at: string | null;
  next_run_at: string;
  last_safe_error: string | null;
  resume_state_json: string | null;
  terminal_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapJob(row: RawJobRow): JobRecord {
  return {
    id: row.id,
    opKey: row.op_key,
    kind: row.kind,
    scopeAlias: row.scope_alias,
    priority: row.priority,
    status: row.status,
    attempt: row.attempt,
    maxRetries: row.max_retries,
    leaseOwner: row.lease_owner,
    leaseExpiresAt: row.lease_expires_at,
    nextRunAt: row.next_run_at,
    lastSafeError: row.last_safe_error,
    resumeStateJson: row.resume_state_json,
    terminalAt: row.terminal_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function enqueueJob(
  db: DatabaseSync,
  clock: () => number,
  input: {
    opKey: string;
    kind: string;
    scopeAlias?: string | undefined;
    priority?: number | undefined;
    nextRunAtMs?: number | undefined;
    resumeState?: Record<string, unknown> | undefined;
  },
): JobRecord {
  const existing = db.prepare('SELECT * FROM jobs WHERE op_key = ?').get(input.opKey) as unknown as
    | RawJobRow
    | undefined;
  if (existing) {
    return mapJob(existing);
  }
  const nowIso = new Date(clock()).toISOString();
  const nextRunIso = new Date(input.nextRunAtMs ?? clock()).toISOString();
  const id = `job-${crypto.randomUUID()}`;
  const isControlPriority = input.kind === 'close' || input.kind === 'revoke' || input.kind === 'cleanup';
  const priority = input.priority ?? (isControlPriority ? 100 : 0);

  db.prepare(
    `INSERT INTO jobs (id, op_key, kind, scope_alias, priority, status, attempt, max_retries, next_run_at, resume_state_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'queued', 0, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.opKey,
    input.kind,
    input.scopeAlias ?? null,
    priority,
    MAX_RETRIES,
    nextRunIso,
    input.resumeState ? JSON.stringify(input.resumeState) : null,
    nowIso,
    nowIso,
  );

  const created = db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) as unknown as RawJobRow;
  return mapJob(created);
}

export function claimNextJob(
  db: DatabaseSync,
  clock: () => number,
  workerId: string,
  leaseDurationMs = 60_000,
  onlyId?: string,
): JobRecord | null {
  const nowMs = clock();
  const nowIso = new Date(nowMs).toISOString();
  const leaseIso = new Date(nowMs + Math.max(1_000, leaseDurationMs)).toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const candidate = db
      .prepare(
        `SELECT * FROM jobs
         WHERE status = 'queued' AND next_run_at <= ? AND (? IS NULL OR id=?)
         ORDER BY priority DESC, next_run_at ASC, created_at ASC
         LIMIT 1`,
      )
      .get(nowIso, onlyId ?? null, onlyId ?? null) as unknown as RawJobRow | undefined;

    if (!candidate) {
      db.exec('COMMIT');
      return null;
    }

    const updated = db
      .prepare(
        `UPDATE jobs
         SET status = 'leased', lease_owner = ?, lease_expires_at = ?, updated_at = ?
         WHERE id = ? AND status = 'queued'`,
      )
      .run(workerId, leaseIso, nowIso, candidate.id);

    if (Number(updated.changes) === 0) {
      db.exec('COMMIT');
      return null;
    }

    const row = db.prepare('SELECT * FROM jobs WHERE id = ?').get(candidate.id) as unknown as RawJobRow;
    db.exec('COMMIT');
    return mapJob(row);
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }
}

export function renewLease(
  db: DatabaseSync,
  clock: () => number,
  jobId: string,
  workerId: string,
  leaseDurationMs = 60_000,
): boolean {
  const nowMs = clock();
  const leaseIso = new Date(nowMs + Math.max(1_000, leaseDurationMs)).toISOString();
  const res = db
    .prepare(
      `UPDATE jobs
       SET lease_expires_at = ?, updated_at = ?
       WHERE id = ? AND status = 'leased' AND lease_owner = ?`,
    )
    .run(leaseIso, new Date(nowMs).toISOString(), jobId, workerId);
  return Number(res.changes) === 1;
}

export function completeJob(db: DatabaseSync, clock: () => number, jobId: string): JobRecord {
  const nowIso = new Date(clock()).toISOString();
  db.prepare(
    `UPDATE jobs
     SET status = CASE WHEN status IN ('cancelled', 'failed_permanent') THEN status ELSE 'completed' END,
         lease_owner = NULL,
         lease_expires_at = NULL,
         terminal_at = COALESCE(terminal_at, ?),
         updated_at = ?
     WHERE id = ?`,
  ).run(nowIso, nowIso, jobId);
  const row = db.prepare('SELECT * FROM jobs WHERE id = ?').get(jobId) as unknown as RawJobRow;
  return mapJob(row);
}

export function failJob(
  db: DatabaseSync,
  clock: () => number,
  jobId: string,
  failure: {
    kind: 'transient' | 'permanent';
    safeError: string;
    providerDelayMs?: number | undefined;
    resumeState?: Record<string, unknown> | undefined;
  },
): JobRecord {
  const nowMs = clock();
  const nowIso = new Date(nowMs).toISOString();
  const current = db.prepare('SELECT * FROM jobs WHERE id = ?').get(jobId) as unknown as RawJobRow | undefined;
  if (!current) {
    throw new Error(`Job not found: ${jobId}`);
  }
  if (current.status === 'cancelled' || current.status === 'completed' || current.status === 'failed_permanent') {
    return mapJob(current);
  }

  const nextResume =
    failure.resumeState !== undefined ? JSON.stringify(failure.resumeState) : current.resume_state_json;

  if (failure.kind === 'permanent') {
    db.prepare(
      `UPDATE jobs
       SET status = 'failed_permanent',
           lease_owner = NULL,
           lease_expires_at = NULL,
           last_safe_error = ?,
           resume_state_json = ?,
           terminal_at = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(failure.safeError.slice(0, 240), nextResume, nowIso, nowIso, jobId);
    return mapJob(db.prepare('SELECT * FROM jobs WHERE id = ?').get(jobId) as unknown as RawJobRow);
  }

  const nextAttempt = current.attempt + 1;
  if (nextAttempt > current.max_retries) {
    db.prepare(
      `UPDATE jobs
       SET status = 'paused',
           attempt = ?,
           lease_owner = NULL,
           lease_expires_at = NULL,
           last_safe_error = ?,
           resume_state_json = ?,
           updated_at = ?
       WHERE id = ?`,
    ).run(nextAttempt, failure.safeError.slice(0, 240), nextResume, nowIso, jobId);
    return mapJob(db.prepare('SELECT * FROM jobs WHERE id = ?').get(jobId) as unknown as RawJobRow);
  }

  const baseDelay = RETRY_BACKOFF_MS[Math.min(current.attempt, RETRY_BACKOFF_MS.length - 1)] ?? 300_000;
  const effectiveDelay = Math.max(baseDelay, failure.providerDelayMs ?? 0);
  const nextRunIso = new Date(nowMs + effectiveDelay).toISOString();

  db.prepare(
    `UPDATE jobs
     SET status = 'queued',
         attempt = ?,
         lease_owner = NULL,
         lease_expires_at = NULL,
         next_run_at = ?,
         last_safe_error = ?,
         resume_state_json = ?,
         updated_at = ?
     WHERE id = ?`,
  ).run(nextAttempt, nextRunIso, failure.safeError.slice(0, 240), nextResume, nowIso, jobId);

  return mapJob(db.prepare('SELECT * FROM jobs WHERE id = ?').get(jobId) as unknown as RawJobRow);
}

export function recoverExpiredLeases(db: DatabaseSync, clock: () => number): number {
  const nowIso = new Date(clock()).toISOString();
  const res = db
    .prepare(
      `UPDATE jobs
       SET status = 'queued',
           lease_owner = NULL,
           lease_expires_at = NULL,
           next_run_at = ?,
           updated_at = ?
       WHERE status = 'leased' AND lease_expires_at <= ?`,
    )
    .run(nowIso, nowIso, nowIso);
  return Number(res.changes);
}

export function cancelScopeJobs(db: DatabaseSync, clock: () => number, scopeAlias: string): number {
  const nowIso = new Date(clock()).toISOString();
  const res = db
    .prepare(
      `UPDATE jobs
       SET status = 'cancelled',
           lease_owner = NULL,
           lease_expires_at = NULL,
           terminal_at = ?,
           updated_at = ?
       WHERE scope_alias = ?
         AND kind NOT IN ('cleanup', 'close', 'revoke')
         AND status IN ('queued', 'leased', 'paused')`,
    )
    .run(nowIso, nowIso, scopeAlias);
  return Number(res.changes);
}

export function resumeJob(db: DatabaseSync, clock: () => number, id: string) {
  const now = new Date(clock()).toISOString();
  return (
    db
      .prepare(
        "UPDATE jobs SET status='queued',attempt=0,last_safe_error=NULL,next_run_at=?,updated_at=? WHERE id=? AND status='paused'",
      )
      .run(now, now, id).changes === 1
  );
}
export function yieldJob(db: DatabaseSync, clock: () => number, id: string, worker: string) {
  const now = new Date(clock()).toISOString();
  db.prepare(
    "UPDATE jobs SET status='queued',lease_owner=NULL,lease_expires_at=NULL,next_run_at=?,updated_at=? WHERE id=? AND lease_owner=?",
  ).run(now, now, id, worker);
}
export function pauseJob(db: DatabaseSync, clock: () => number, id: string, reason: string) {
  db.prepare(
    "UPDATE jobs SET status='paused',lease_owner=NULL,lease_expires_at=NULL,last_safe_error=?,updated_at=? WHERE id=? AND status='leased'",
  ).run(reason, new Date(clock()).toISOString(), id);
}
