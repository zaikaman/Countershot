import type { DatabaseSync } from 'node:sqlite';
import { getRecordingVersion } from '../store/pairs.js';
import { getReviewOnB, listPendingReviewsOnB, type ReviewRecord } from '../store/wishes.js';

export interface PrivateReviewSummary {
  reviewId: string;
  wishAlias: string;
  versionId: string;
  recordingId: string | null;
  recipientLabel: string;
  question: string;
  perspectiveLabel: string;
  proposedStartMs: number;
  proposedEndMs: number;
  instantOnBMs: number;
  revision: number;
  state: ReviewRecord['state'];
  deadlineAt: string;
  releaseAvailable: false;
  createdAt: string;
}

function toSummary(db: DatabaseSync, r: ReviewRecord): PrivateReviewSummary {
  const version = getRecordingVersion(db, r.versionId);
  return {
    reviewId: r.reviewId,
    wishAlias: r.wishAlias,
    versionId: r.versionId,
    recordingId: version?.recordingId ?? null,
    recipientLabel: r.recipientLabel,
    question: r.question,
    perspectiveLabel: r.perspectiveLabel,
    proposedStartMs: r.proposedStartMs,
    proposedEndMs: r.proposedEndMs,
    instantOnBMs: r.instantOnBMs,
    revision: r.revision,
    state: r.state,
    deadlineAt: r.deadlineAt,
    // Release controls remain locked until Phase 4 (US2 exact-cut verification).
    releaseAvailable: false,
    createdAt: r.createdAt,
  };
}

export function listPrivateReviews(db: DatabaseSync): PrivateReviewSummary[] {
  return listPendingReviewsOnB(db).map((r) => toSummary(db, r));
}

export function getPrivateReview(db: DatabaseSync, reviewId: string): PrivateReviewSummary | null {
  const rec = getReviewOnB(db, reviewId);
  return rec ? toSummary(db, rec) : null;
}
