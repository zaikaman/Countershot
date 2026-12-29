import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export type WishState =
  | 'draft'
  | 'searching'
  | 'review'
  | 'miss'
  | 'needs_input'
  | 'incomplete'
  | 'waiting'
  | 'ready'
  | 'closed';

export interface WishRecord {
  wishId: string;
  pairAlias: string;
  pairRevision: number;
  sourceVersionId: string;
  startMs: number;
  selectedMs: number;
  endMs: number;
  confirmedQuestion: string;
  recipientLabel: string;
  keepLooking: boolean;
  state: WishState;
  statusMessage: string;
  safeAction: string | null;
  scopeRevision: number;
  progressRevision: number;
  attemptsUsed: number;
  maxAttempts: number;
  deadlineAt: string;
  nextCheckAt: string | null;
  queryAlias: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WishInstructionRecord {
  wishAlias: string;
  pairAlias: string;
  pairRevision: number;
  wishRevision: number;
  aVersionRef: string;
  lengthMs: number;
  instantRelMs: number;
  confirmedQuestion: string;
  recipientLabel: string;
  saved: boolean;
  queryAlias: string;
  attempt: number;
  state: 'searching' | 'review' | 'miss' | 'needs_input' | 'incomplete' | 'closed';
  deadlineAt: string;
  updatedAt: string;
}

export interface ReviewRecord {
  reviewId: string;
  wishAlias: string;
  candidateId: string;
  versionId: string;
  recipientLabel: string;
  question: string;
  perspectiveLabel: string;
  proposedStartMs: number;
  proposedEndMs: number;
  instantOnBMs: number;
  shiftMs: number;
  revision: number;
  state: 'pending' | 'approved' | 'dismissed' | 'declined' | 'expired' | 'invalidated';
  deadlineAt: string;
  createdAt: string;
  updatedAt: string;
}

interface RawWishRow {
  wish_id: string;
  pair_alias: string;
  pair_revision: number;
  source_version_id: string;
  start_ms: number;
  selected_ms: number;
  end_ms: number;
  confirmed_question: string;
  recipient_label: string;
  keep_looking: number;
  state: WishState;
  status_message: string;
  safe_action: string | null;
  scope_revision: number;
  progress_revision: number;
  attempts_used: number;
  max_attempts: number;
  deadline_at: string;
  next_check_at: string | null;
  query_alias: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface RawInstructionRow {
  wish_alias: string;
  pair_alias: string;
  pair_revision: number;
  wish_revision: number;
  a_version_ref: string;
  length_ms: number;
  instant_rel_ms: number;
  confirmed_question: string;
  recipient_label: string;
  saved: number;
  query_alias: string;
  attempt: number;
  state: WishInstructionRecord['state'];
  deadline_at: string;
  updated_at: string;
}

interface RawReviewRow {
  review_id: string;
  wish_alias: string;
  candidate_id: string;
  version_id: string;
  recipient_label: string;
  question: string;
  perspective_label: string;
  proposed_start_ms: number;
  proposed_end_ms: number;
  instant_on_b_ms: number;
  shift_ms: number;
  revision: number;
  state: ReviewRecord['state'];
  deadline_at: string;
  created_at: string;
  updated_at: string;
}

function mapWish(r: RawWishRow): WishRecord {
  return {
    wishId: r.wish_id,
    pairAlias: r.pair_alias,
    pairRevision: r.pair_revision,
    sourceVersionId: r.source_version_id,
    startMs: r.start_ms,
    selectedMs: r.selected_ms,
    endMs: r.end_ms,
    confirmedQuestion: r.confirmed_question,
    recipientLabel: r.recipient_label,
    keepLooking: r.keep_looking === 1,
    state: r.state,
    statusMessage: r.status_message,
    safeAction: r.safe_action,
    scopeRevision: r.scope_revision,
    progressRevision: r.progress_revision,
    attemptsUsed: r.attempts_used,
    maxAttempts: r.max_attempts,
    deadlineAt: r.deadline_at,
    nextCheckAt: r.next_check_at,
    queryAlias: r.query_alias,
    closedAt: r.closed_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapInstruction(r: RawInstructionRow): WishInstructionRecord {
  return {
    wishAlias: r.wish_alias,
    pairAlias: r.pair_alias,
    pairRevision: r.pair_revision,
    wishRevision: r.wish_revision,
    aVersionRef: r.a_version_ref,
    lengthMs: r.length_ms,
    instantRelMs: r.instant_rel_ms,
    confirmedQuestion: r.confirmed_question,
    recipientLabel: r.recipient_label,
    saved: r.saved === 1,
    queryAlias: r.query_alias,
    attempt: r.attempt,
    state: r.state,
    deadlineAt: r.deadline_at,
    updatedAt: r.updated_at,
  };
}

function mapReview(r: RawReviewRow): ReviewRecord {
  return {
    reviewId: r.review_id,
    wishAlias: r.wish_alias,
    candidateId: r.candidate_id,
    versionId: r.version_id,
    recipientLabel: r.recipient_label,
    question: r.question,
    perspectiveLabel: r.perspective_label,
    proposedStartMs: r.proposed_start_ms,
    proposedEndMs: r.proposed_end_ms,
    instantOnBMs: r.instant_on_b_ms,
    shiftMs: r.shift_ms,
    revision: r.revision,
    state: r.state,
    deadlineAt: r.deadline_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function createWishOnA(
  db: DatabaseSync,
  nowMs: number,
  input: {
    pairAlias: string;
    pairRevision: number;
    sourceVersionId: string;
    startMs: number;
    selectedMs: number;
    endMs: number;
    confirmedQuestion: string;
    recipientLabel: string;
    deadlineAt: string;
    queryAlias: string;
  },
): WishRecord {
  const wishId = `wish-${crypto.randomUUID()}`;
  const nowIso = new Date(nowMs).toISOString();
  db.prepare(
    `INSERT INTO wishes (
      wish_id, pair_alias, pair_revision, source_version_id,
      start_ms, selected_ms, end_ms, confirmed_question, recipient_label,
      keep_looking, state, status_message, safe_action,
      scope_revision, progress_revision, attempts_used, max_attempts,
      deadline_at, query_alias, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'searching', 'Searching authorized sound patterns', NULL, 1, 1, 1, 3, ?, ?, ?, ?)`,
  ).run(
    wishId,
    input.pairAlias,
    input.pairRevision,
    input.sourceVersionId,
    input.startMs,
    input.selectedMs,
    input.endMs,
    input.confirmedQuestion,
    input.recipientLabel,
    input.deadlineAt,
    input.queryAlias,
    nowIso,
    nowIso,
  );
  return getWishOnA(db, wishId)!;
}

export function getWishOnA(db: DatabaseSync, wishId: string): WishRecord | null {
  const row = db.prepare('SELECT * FROM wishes WHERE wish_id = ?').get(wishId) as unknown as RawWishRow | undefined;
  return row ? mapWish(row) : null;
}

export function listWishesOnA(db: DatabaseSync): WishRecord[] {
  const rows = db.prepare('SELECT * FROM wishes ORDER BY created_at DESC, rowid DESC').all() as unknown as RawWishRow[];
  return rows.map(mapWish);
}

export function updateWishProgressOnA(
  db: DatabaseSync,
  nowMs: number,
  wishId: string,
  update: {
    state: WishState;
    statusMessage: string;
    safeAction?: string | null;
    attemptsUsed?: number;
    queryAlias?: string;
    closed?: boolean;
  },
): WishRecord | null {
  const current = getWishOnA(db, wishId);
  if (!current || current.state === 'closed') {
    return current;
  }
  const nowIso = new Date(nowMs).toISOString();
  db.prepare(
    `UPDATE wishes
     SET state = ?,
         status_message = ?,
         safe_action = ?,
         progress_revision = progress_revision + 1,
         attempts_used = COALESCE(?, attempts_used),
         query_alias = COALESCE(?, query_alias),
         closed_at = CASE WHEN ? = 1 THEN ? ELSE closed_at END,
         updated_at = ?
     WHERE wish_id = ?`,
  ).run(
    update.state,
    update.statusMessage,
    update.safeAction ?? null,
    update.attemptsUsed ?? null,
    update.queryAlias ?? null,
    update.closed ? 1 : 0,
    nowIso,
    nowIso,
    wishId,
  );
  return getWishOnA(db, wishId);
}

export function upsertWishInstructionOnB(
  db: DatabaseSync,
  nowMs: number,
  input: {
    wishAlias: string;
    pairAlias: string;
    pairRevision: number;
    wishRevision: number;
    aVersionRef: string;
    lengthMs: number;
    instantRelMs: number;
    confirmedQuestion: string;
    recipientLabel: string;
    saved: boolean;
    queryAlias: string;
    attempt: number;
    deadlineAt: string;
  },
): WishInstructionRecord {
  const nowIso = new Date(nowMs).toISOString();
  db.prepare(
    `INSERT INTO wish_instructions (
      wish_alias, pair_alias, pair_revision, wish_revision, a_version_ref,
      length_ms, instant_rel_ms, confirmed_question, recipient_label,
      saved, query_alias, attempt, state, deadline_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'searching', ?, ?)
    ON CONFLICT(wish_alias) DO UPDATE SET
      wish_revision = excluded.wish_revision,
      query_alias = excluded.query_alias,
      attempt = excluded.attempt,
      saved = excluded.saved,
      deadline_at = excluded.deadline_at,
      state = CASE WHEN wish_instructions.state = 'closed' THEN 'closed' ELSE 'searching' END,
      updated_at = excluded.updated_at`,
  ).run(
    input.wishAlias,
    input.pairAlias,
    input.pairRevision,
    input.wishRevision,
    input.aVersionRef,
    input.lengthMs,
    input.instantRelMs,
    input.confirmedQuestion,
    input.recipientLabel,
    input.saved ? 1 : 0,
    input.queryAlias,
    input.attempt,
    input.deadlineAt,
    nowIso,
  );
  return getWishInstructionOnB(db, input.wishAlias)!;
}

export function getWishInstructionOnB(db: DatabaseSync, wishAlias: string): WishInstructionRecord | null {
  const row = db
    .prepare('SELECT * FROM wish_instructions WHERE wish_alias = ?')
    .get(wishAlias) as unknown as RawInstructionRow | undefined;
  return row ? mapInstruction(row) : null;
}

export function getDismissedVersionsOnB(db: DatabaseSync, wishAlias: string): Set<string> {
  const rows = db
    .prepare("SELECT version_id FROM candidates WHERE wish_alias = ? AND status = 'dismissed'")
    .all(wishAlias) as unknown as Array<{ version_id: string }>;
  return new Set(rows.map((r) => r.version_id));
}

export function createCandidateAndPendingReviewOnB(
  db: DatabaseSync,
  nowMs: number,
  input: {
    wishAlias: string;
    versionId: string;
    attempt: number;
    shiftMs: number;
    proposedStartMs: number;
    proposedEndMs: number;
    instantOnBMs: number;
    supportCount: number;
    weightedScore: number;
    competingScore: number;
    recipientLabel: string;
    question: string;
    perspectiveLabel: string;
    deadlineAt: string;
  },
): ReviewRecord {
  const nowIso = new Date(nowMs).toISOString();
  const existingPending = db
    .prepare("SELECT * FROM reviews WHERE wish_alias = ? AND state = 'pending'")
    .get(input.wishAlias) as unknown as RawReviewRow | undefined;
  if (existingPending) {
    return mapReview(existingPending);
  }

  const candidateId = `cand-${crypto.randomUUID()}`;
  const reviewId = `rev-${crypto.randomUUID()}`;

  db.prepare(
    `INSERT INTO candidates (
      candidate_id, wish_alias, version_id, attempt, shift_ms,
      proposed_start_ms, proposed_end_ms, support_count,
      weighted_score, competing_score, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review', ?)
    ON CONFLICT(wish_alias, version_id) DO UPDATE SET
      attempt = excluded.attempt,
      shift_ms = excluded.shift_ms,
      proposed_start_ms = excluded.proposed_start_ms,
      proposed_end_ms = excluded.proposed_end_ms,
      support_count = excluded.support_count,
      weighted_score = excluded.weighted_score,
      competing_score = excluded.competing_score,
      status = CASE WHEN candidates.status = 'dismissed' THEN 'dismissed' ELSE 'pending_review' END`,
  ).run(
    candidateId,
    input.wishAlias,
    input.versionId,
    input.attempt,
    input.shiftMs,
    input.proposedStartMs,
    input.proposedEndMs,
    input.supportCount,
    input.weightedScore,
    input.competingScore,
    nowIso,
  );

  const actualCand = db
    .prepare('SELECT candidate_id FROM candidates WHERE wish_alias = ? AND version_id = ?')
    .get(input.wishAlias, input.versionId) as unknown as { candidate_id: string };

  db.prepare(
    `INSERT INTO reviews (
      review_id, wish_alias, candidate_id, version_id,
      recipient_label, question, perspective_label,
      proposed_start_ms, proposed_end_ms, instant_on_b_ms, shift_ms,
      revision, state, deadline_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?, ?, ?)`,
  ).run(
    reviewId,
    input.wishAlias,
    actualCand.candidate_id,
    input.versionId,
    input.recipientLabel,
    input.question,
    input.perspectiveLabel,
    input.proposedStartMs,
    input.proposedEndMs,
    input.instantOnBMs,
    input.shiftMs,
    input.deadlineAt,
    nowIso,
    nowIso,
  );

  db.prepare("UPDATE wish_instructions SET state = 'review', updated_at = ? WHERE wish_alias = ?").run(
    nowIso,
    input.wishAlias,
  );

  return getReviewOnB(db, reviewId)!;
}

export function getReviewOnB(db: DatabaseSync, reviewId: string): ReviewRecord | null {
  const row = db
    .prepare('SELECT * FROM reviews WHERE review_id = ?')
    .get(reviewId) as unknown as RawReviewRow | undefined;
  return row ? mapReview(row) : null;
}

export function listPendingReviewsOnB(db: DatabaseSync): ReviewRecord[] {
  const rows = db
    .prepare("SELECT * FROM reviews WHERE state = 'pending' ORDER BY created_at DESC")
    .all() as unknown as RawReviewRow[];
  return rows.map(mapReview);
}

export function closeWishOnB(db: DatabaseSync, nowMs: number, wishAlias: string): void {
  const nowIso = new Date(nowMs).toISOString();
  db.prepare("UPDATE wish_instructions SET state = 'closed', updated_at = ? WHERE wish_alias = ?").run(
    nowIso,
    wishAlias,
  );
  db.prepare("UPDATE reviews SET state = 'expired', updated_at = ? WHERE wish_alias = ? AND state = 'pending'").run(
    nowIso,
    wishAlias,
  );
}
