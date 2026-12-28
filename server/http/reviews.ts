import type { DatabaseSync } from 'node:sqlite';
import type { RequestHandler, Router } from 'express';
import type { SearchPeerClient } from '../agent/search.js';
import { getPrivateReview, listPrivateReviews, type PrivateReviewSummary } from '../consent/reviews.js';
import { getPairByAlias, getRecordingVersion, recordingIsIntact } from '../store/pairs.js';
import { getWishInstructionOnB } from '../store/wishes.js';
import { ApiError } from './errors.js';

export interface ReviewRouteOptions {
  db: DatabaseSync;
  requireSession: RequestHandler;
  clock: () => number;
  peer?: SearchPeerClient | undefined;
}

export function mountReviewRoutesOnB(api: Router, options: ReviewRouteOptions): void {
  const { db, clock, peer } = options;
  async function isLive(item: PrivateReviewSummary) {
    const instruction = getWishInstructionOnB(db, item.wishAlias);
    if (!instruction || !peer || instruction.state !== 'review' || item.state !== 'pending') return false;
    const active = await peer.checkActiveOnA(item.wishAlias).catch(() => {
      throw new ApiError('service_unavailable', 'Could not verify this request.', 'Refresh the queue shortly.');
    });
    const pair = getPairByAlias(db, instruction.pairAlias);
    const version = getRecordingVersion(db, item.versionId);
    return active.active && active.pairAlias === pair?.pairAlias && pair.status === 'active' &&
      pair.scopeRevision === instruction.pairRevision && active.pairRevision === pair.scopeRevision &&
      active.wishRevision === instruction.wishRevision && active.aVersionRef === instruction.aVersionRef &&
      active.queryAlias === instruction.queryAlias && active.attempt === instruction.attempt &&
      active.deadlineAt === item.deadlineAt && Date.parse(pair.expiresAt) > clock() && Date.parse(item.deadlineAt) > clock() &&
      version?.ownerRole === 'b' && version.isCurrent && version.collectionAlias === pair.bCollectionAlias &&
      getPrivateReview(db, item.reviewId)?.state === 'pending';
  }

  api.get('/reviews', options.requireSession, async (_req, res) => {
    const items = listPrivateReviews(db);
    const allowed = await Promise.all(items.map(isLive));
    res.status(200).json({ items: items.filter((item, i) => allowed[i] &&
      getPrivateReview(db, item.reviewId)?.state === 'pending' && Date.parse(item.deadlineAt) > clock()) });
  });

  api.get('/reviews/:id', options.requireSession, async (req, res) => {
    const item = getPrivateReview(db, String(req.params.id));
    const version = item && getRecordingVersion(db, item.versionId);
    if (!item || !version || !await recordingIsIntact(version) || !await isLive(item)) {
      throw new ApiError('not_found', 'Review proposal not found.', 'Refresh your review queue.');
    }
    res.setHeader('ETag', `"${item.revision}"`);
    res.status(200).json(item);
  });
}
