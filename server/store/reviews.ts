import type { DatabaseSync } from 'node:sqlite';
import type { ReviewTerms } from '../../shared/contracts.js';
import { ApiError } from '../http/errors.js';
import { getReviewOnB } from './wishes.js';

export interface CutRevision {
  terms: ReviewTerms;
  state: 'rendering' | 'ready' | 'failed' | 'superseded';
  file_path: string | null;
  digest: string | null;
  byte_count: number | null;
  previewed_at: string | null;
  preview_session: string | null;
}

export function changed(): never {
  throw new ApiError('conflict', 'This preview changed or is no longer available.', 'Refresh the review queue.');
}

export function currentReview(db: DatabaseSync, id: string, revision: number) {
  const review = getReviewOnB(db, id);
  if (!review || review.state !== 'pending' || review.revision !== revision) return changed();
  return review;
}

export function cutRevision(db: DatabaseSync, id: string, rev: number): CutRevision | null {
  const row = db.prepare('SELECT * FROM review_revisions WHERE review_id=? AND revision=?').get(id, rev);
  return row ? ({ ...row, terms: JSON.parse(String(row.terms)) } as CutRevision) : null;
}

export function acknowledge(db: DatabaseSync, id: string, rev: number, digest: string, session: string, now: string) {
  currentReview(db, id, rev);
  if (
    !db
      .prepare(
        `SELECT 1 FROM preview_reads p JOIN review_revisions r USING(review_id,revision)
    WHERE p.review_id=? AND p.revision=? AND p.session_hash=? AND p.digest=? AND p.received=r.byte_count`,
      )
      .get(id, rev, session, digest)
  )
    return changed();
  const result = db
    .prepare(
      `UPDATE review_revisions SET previewed_at=?,preview_session=?
    WHERE review_id=? AND revision=? AND digest=? AND state='ready' AND decision IS NULL`,
    )
    .run(now, session, id, rev, digest);
  if (!result.changes) changed();
}

export function decide(db: DatabaseSync, id: string, rev: number, decision: string, now: string) {
  const state = decision === 'approve' ? 'approved' : decision === 'decline' ? 'declined' : 'dismissed';
  const result = db
    .prepare("UPDATE reviews SET state=?,updated_at=? WHERE review_id=? AND revision=? AND state='pending'")
    .run(state, now, id, rev);
  if (!result.changes) changed();
  db.prepare('UPDATE review_revisions SET decision=?,decided_at=? WHERE review_id=? AND revision=?').run(
    decision,
    now,
    id,
    rev,
  );
}

export function recordPreviewRead(
  db: DatabaseSync,
  id: string,
  revision: number,
  session: string,
  digest: string,
  start: number,
  end: number,
) {
  if (!db.isOpen) return;
  // Record contiguous ranges only. A HEAD or a read of the last packet alone is not a preview.
  db.prepare(
    `INSERT INTO preview_reads SELECT review_id,revision,?,digest,? FROM review_revisions
    WHERE review_id=? AND revision=? AND state='ready' AND digest=? AND ?<=COALESCE(
      (SELECT received FROM preview_reads WHERE review_id=? AND revision=? AND session_hash=?),0)
    ON CONFLICT(review_id,revision,session_hash) DO UPDATE SET received=MAX(received,excluded.received)`,
  ).run(session, end, id, revision, digest, start, id, revision, session);
}
