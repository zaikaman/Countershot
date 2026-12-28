import type { Request, RequestHandler, Router } from 'express';
import { reconcileScope, type ScopePeer } from '../agent/close.js';
import { authorize, deny, type Authority } from '../consent/authorize.js';
import { refuse } from '../consent/decisions.js';
import { approve } from '../consent/grants.js';
import { preparePreview, summary } from '../consent/reviews.js';
import { acknowledge, changed, recordPreviewRead } from '../store/reviews.js';
import { getReviewOnB, listPendingReviewsOnB } from '../store/wishes.js';
import { ApiError, assertExactKeys } from './errors.js';
import { requireIdempotency, requireIfMatch } from './middleware.js';
import { serveCut } from './grants.js';

export interface ReviewRouteOptions extends Authority {
  requireSession: RequestHandler;
  requireCsrf: RequestHandler;
  consentPeer?: ScopePeer | undefined;
}

export function mountReviewRoutesOnB(api: Router, ctx: ReviewRouteOptions) {
  const { db, clock, requireSession, requireCsrf } = ctx;
  const session = (req: Request) => req.countershotSession!.tokenHash;
  const write = [
    requireSession,
    requireCsrf,
    requireIdempotency({
      db,
      actorOf: session,
      receipt: (payload) => {
        const result = payload as Record<string, unknown>;
        return result.decision
          ? result
          : {
              reviewId: result.reviewId,
              revision: result.revision ?? result.reviewRevision,
              ack: !!result.previewedAt,
            };
      },
      replay: async (body, res) => {
        const reviewId = String(body.reviewId);
        if (body.decision) {
          if (
            body.decision === 'approve' &&
            !db.prepare('SELECT 1 FROM grants WHERE review_id=? AND revoked_at IS NULL').get(reviewId)
          )
            changed();
          res.set('ETag', '"' + body.reviewRevision + '"').json(body);
          return;
        }
        const r = getReviewOnB(db, reviewId);
        if (!r || r.state !== 'pending' || r.revision !== (body.revision ?? body.reviewRevision)) return changed();
        const actor = session(res.req);
        const check = await authorize(ctx, {
          kind: 'review',
          reviewId,
          revision: r.revision,
          session: actor,
          requireBytes: true,
        });
        check.recheck();
        const item = summary(db, reviewId, actor);
        if (body.ack && !item.previewedAt) return changed();
        res
          .set('ETag', '"' + r.revision + '"')
          .json(
            body.ack
              ? {
                  reviewId,
                  reviewRevision: r.revision,
                  previewDigest: item.previewDigest,
                  previewedAt: item.previewedAt,
                }
              : item,
          );
      },
    }),
  ];
  function pending(req: Request) {
    const r = getReviewOnB(db, String(req.params.id));
    if (!r || r.state !== 'pending') return deny();
    return r;
  }
  api.get('/reviews', requireSession, async (req, res) => {
    const items = await Promise.all(
      listPendingReviewsOnB(db).map(async (r) => {
        try {
          const check = await authorize(ctx, {
            kind: 'review',
            reviewId: r.reviewId,
            revision: r.revision,
            session: session(req),
            requireBytes: false,
          });
          return () => {
            check.recheck();
            return summary(db, r.reviewId, session(req));
          };
        } catch (e) {
          if (e instanceof ApiError && e.status !== 503) return null;
          throw e;
        }
      }),
    );
    res.json({ items: items.flatMap((read) => (read ? [read()] : [])) });
  });
  api.get('/reviews/:id', requireSession, async (req, res) => {
    const { reviewId, revision } = pending(req);
    await authorize(ctx, { kind: 'review', reviewId, revision, session: session(req), requireBytes: false });
    res.set('ETag', '"' + revision + '"').json(summary(db, reviewId, session(req)));
  });
  api.post('/reviews/:id/preview', ...write, async (req, res) => {
    const { reviewId, revision } = pending(req);
    requireIfMatch(req, String(revision));
    const body = assertExactKeys(req.body, ['startMs', 'endMs', 'label', 'expiry']);
    const item = await preparePreview(ctx, reviewId, revision, session(req), body);
    res.set('ETag', '"' + item.revision + '"').json(item);
  });
  api.get('/reviews/:id/media', requireSession, async (req, res) => {
    const { reviewId, revision } = pending(req);
    if (req.query.revision !== undefined && req.query.revision !== String(revision)) return changed();
    const check = await authorize(ctx, {
      kind: 'review',
      reviewId,
      revision,
      session: session(req),
      requireBytes: true,
    });
    await serveCut(req, res, check.bytes!, check.recheck, (start, end) =>
      recordPreviewRead(db, reviewId, revision, session(req), check.cut!.digest!, start, end),
    );
  });
  api.post('/reviews/:id/acknowledge', ...write, async (req, res) => {
    const { reviewId, revision } = pending(req);
    requireIfMatch(req, String(revision));
    const { reviewRevision, previewDigest } = assertExactKeys(req.body, ['reviewRevision', 'previewDigest']);
    if (reviewRevision !== revision || typeof previewDigest !== 'string') return changed();
    const check = await authorize(ctx, {
      kind: 'review',
      reviewId,
      revision,
      session: session(req),
      requireBytes: true,
    });
    check.recheck();
    const previewedAt = new Date(clock()).toISOString();
    acknowledge(db, reviewId, revision, previewDigest, session(req), previewedAt);
    res.set('ETag', '"' + revision + '"').json({ reviewId, reviewRevision, previewDigest, previewedAt });
  });
  api.post('/reviews/:id/decision', ...write, async (req, res) => {
    const { reviewId, revision } = pending(req);
    requireIfMatch(req, String(revision));
    const body = assertExactKeys(req.body, [
      'decision',
      'reviewRevision',
      'previewDigest',
      'previewConfirmed',
      'subjectConfirmed',
      'recipientLabel',
      'rights',
    ]);
    const { decision } = body;
    if (body.reviewRevision !== revision) return changed();
    if (decision === 'approve') {
      const alias = await approve(ctx, reviewId, revision, session(req), body);
      await reconcileScope(db, clock, ctx.consentPeer);
      if (
        !db
          .prepare('SELECT 1 FROM grants WHERE alias=? AND revoked_at IS NULL AND expiry>?')
          .get(alias, new Date(clock()).toISOString())
      )
        return changed();
    } else if (decision === 'wrong_moment' || decision === 'subject_absent' || decision === 'decline') {
      assertExactKeys(body, ['reviewRevision', 'decision']);
      await refuse(ctx, ctx.consentPeer, reviewId, revision, session(req), decision);
    } else throw new ApiError('bad_request', 'Unknown decision.', 'Choose one of the available actions.');
    res.set('ETag', '"' + revision + '"').json({ reviewId, reviewRevision: revision, decision });
  });
}
