import { randomUUID } from 'node:crypto';
import { stageMedia, keepMedia } from '../store/cloud.js';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ReviewSummary, ReviewTerms } from '../../shared/contracts.js';
import { ApiError } from '../http/errors.js';
import { bounds, pictureBounds, renderCut } from '../media/cut.js';
import { verifyCut } from '../media/verify-cut.js';
import { atomic } from '../store/database.js';
import { cutRevision, currentReview, changed } from '../store/reviews.js';
import { getRecordingVersion } from '../store/pairs.js';
import { getReviewOnB } from '../store/wishes.js';
import { discardPreview, renderJobs, runCleanupSweep } from '../store/cleanup.js';
import { authorize, type Authority } from './authorize.js';

export function summary(
  db: DatabaseSync,
  id: string,
  session: string,
): ReviewSummary & { wishAlias: string; recordingId: string; versionId: string } {
  const r = getReviewOnB(db, id);
  if (!r || r.state !== 'pending') return changed();
  const c = cutRevision(db, id, r.revision);
  const t = c?.terms;
  return {
    reviewId: id,
    wishAlias: r.wishAlias,
    versionId: r.versionId,
    recordingId: getRecordingVersion(db, r.versionId)!.recordingId,
    recipientLabel: r.recipientLabel,
    question: r.question,
    perspectiveLabel: r.perspectiveLabel,
    proposedStartMs: r.proposedStartMs,
    proposedEndMs: r.proposedEndMs,
    instantOnBMs: r.instantOnBMs,
    revision: r.revision,
    deadlineAt: r.deadlineAt,
    startMs: t?.startMs ?? r.proposedStartMs,
    endMs: t?.endMs ?? r.proposedEndMs,
    label: t?.label ?? r.perspectiveLabel,
    expiry: t?.expiry ?? r.deadlineAt,
    durationMs: t?.durationMs ?? r.proposedEndMs - r.proposedStartMs,
    rights: 'playback',
    audioIncluded: true,
    previewState: c && c.state !== 'superseded' ? c.state : 'none',
    previewDigest: c?.digest ?? null,
    previewedAt: c?.preview_session === session ? c.previewed_at : null,
  };
}

export async function preparePreview(
  ctx: Authority,
  id: string,
  rev: number,
  session: string,
  body: Record<string, unknown>,
) {
  const { db, clock } = ctx;
  const input = { kind: 'review' as const, reviewId: id, revision: rev, session, requireBytes: false };
  const { review: r, instruction: w, source, cut: prior } = await authorize(ctx, input);
  const { startMs, endMs, label, expiry } = body;
  if (
    typeof startMs !== 'number' ||
    typeof endMs !== 'number' ||
    typeof label !== 'string' ||
    !label.trim() ||
    label.length > 80 ||
    typeof expiry !== 'string' ||
    !Number.isFinite(Date.parse(expiry)) ||
    new Date(expiry).toISOString() !== expiry ||
    Date.parse(expiry) > Date.parse(r.deadlineAt) ||
    Date.parse(expiry) <= clock()
  ) {
    throw new ApiError(
      'unprocessable_entity',
      'Check the label, times and expiration.',
      'Choose a deadline within this request.',
    );
  }
  bounds(r, w, source, startMs, endMs);
  const job = new AbortController();
  const dir = path.join(path.dirname(db.location()!), 'renders');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, randomUUID() + '.mp4');
  const revision = rev + 1;
  const now = new Date(clock()).toISOString();
  const terms: ReviewTerms = {
    pairAlias: w.pairAlias,
    pairRevision: w.pairRevision,
    wishAlias: r.wishAlias,
    wishRevision: w.wishRevision,
    aVersionRef: w.aVersionRef,
    versionId: r.versionId,
    sourceDigest: source.sha256,
    recipientLabel: 'Alex',
    purpose: 'moment_match',
    rights: 'playback',
    audioIncluded: true,
    startMs,
    endMs,
    shiftMs: r.shiftMs,
    startRelMs: startMs - r.shiftMs,
    durationMs: endMs - startMs,
    label: label.trim(),
    expiry,
  };
  atomic(db, () => {
    currentReview(db, id, rev);
    discardPreview(db, clock, id, 'replaced');
    db.prepare('UPDATE reviews SET revision=?,updated_at=? WHERE review_id=?').run(revision, now, id);
    db.prepare(
      `INSERT INTO review_revisions(review_id,revision,terms,file_path,state,created_at)
      VALUES(?,?,?,?,'rendering',?)`,
    ).run(id, revision, JSON.stringify(terms), file, now);
  });
  renderJobs.set(file, job);
  try {
    await runCleanupSweep(db, clock);
    // Already verified output boundaries need not fall on native source frames.
    // Re-render and verify every revision, but never round a label-only edit twice.
    const sameInterval = prior?.state === 'ready' && prior.terms.startMs === startMs && prior.terms.endMs === endMs;
    const actual = sameInterval
      ? { startMs, endMs }
      : await pictureBounds(source.privatePath, startMs, endMs, job.signal);
    const verified = bounds(r, w, source, actual.startMs, actual.endMs);
    await renderCut(source.privatePath, file, actual.startMs, actual.endMs, job.signal);
    const result = await verifyCut(
      file,
      verified.durationMs,
      source.displayWidth,
      source.displayHeight,
      job.signal,
      source.privatePath,
      actual.startMs,
    );
    await stageMedia(file);
    const check = await authorize(ctx, { ...input, revision });
    atomic(db, () => {
      check.recheck();
      currentReview(db, id, revision);
      keepMedia(db, file);
      const finalTerms = { ...terms, ...actual, startRelMs: verified.startRelMs, durationMs: verified.durationMs };
      if (
        !db
          .prepare(
            `UPDATE review_revisions SET state='ready',terms=?,digest=?,byte_count=?
        WHERE review_id=? AND revision=? AND state='rendering' AND file_path=?`,
          )
          .run(JSON.stringify(finalTerms), result.digest, result.byteCount, id, revision, file).changes
      )
        changed();
    });
  } catch (error) {
    atomic(db, () => {
      discardPreview(db, clock, id, 'failed', revision);
    });
    if (error instanceof ApiError) throw error;
    throw new ApiError('unprocessable_entity', 'Could not verify the cut.', 'Refresh and try another interval.');
  } finally {
    renderJobs.delete(file);
    await runCleanupSweep(db, clock);
  }
  currentReview(db, id, revision);
  return summary(db, id, session);
}
