import type { DatabaseSync } from 'node:sqlite';
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { closeScope, reconcileScope, type ScopePeer } from '../agent/close.js';
import { startWishSearchOnA, type WishPeerClient } from '../agent/wishes.js';
import { getWishOnA, listWishesOnA, type WishRecord } from '../store/wishes.js';
import { isNonEmptyString } from '../../shared/contracts.js';
import { ApiError, assertExactKeys } from './errors.js';
import { requireIdempotency, requireIfMatch } from './middleware.js';

export interface WishRouteOptions {
  db: DatabaseSync;
  clock: () => number;
  requireSession: RequestHandler;
  requireCsrf: RequestHandler;
  peer: WishPeerClient;
  consentPeer?: ScopePeer | undefined;
}

/**
 * Strict safe allowlist for requester A. Never includes candidateId, candidates,
 * candidateCount, thumbnail, rejectionReason, shiftMs, or durationB.
 */
function serializeWishForA(w: WishRecord) {
  return {
    wishId: w.wishId,
    pairAlias: w.pairAlias,
    sourceVersionId: w.sourceVersionId,
    startMs: w.startMs,
    selectedMs: w.selectedMs,
    endMs: w.endMs,
    confirmedQuestion: w.confirmedQuestion,
    keepLooking: w.keepLooking,
    state: w.state,
    statusMessage: w.statusMessage,
    safeAction: w.safeAction,
    scopeRevision: w.scopeRevision,
    progressRevision: w.progressRevision,
    attemptsUsed: w.attemptsUsed,
    deadlineAt: w.deadlineAt,
    closedAt: w.closedAt,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
  };
}

export function mountWishRoutesOnA(api: Router, options: WishRouteOptions): void {
  api.get('/wishes', options.requireSession, (_req: Request, res: Response) => {
    const items = listWishesOnA(options.db).map(serializeWishForA);
    res.status(200).json({ items });
  });

  api.get('/wishes/:id', options.requireSession, (req: Request, res: Response) => {
    const wishId = String(req.params.id ?? '').trim();
    const wish = getWishOnA(options.db, wishId);
    if (!wish) {
      throw new ApiError('not_found', 'Request not found.', 'Return to your requests list.');
    }
    res.setHeader('ETag', `"${wish.scopeRevision}:${wish.progressRevision}"`);
    res.status(200).json(serializeWishForA(wish));
  });

  api.post(
    '/wishes',
    options.requireSession,
    options.requireCsrf,
    requireIdempotency({
      db: options.db, actorOf: req => req.countershotSession?.ownerId ?? '',
      replay: (body, res) => {
        const wish = getWishOnA(options.db, String(body.wishId));
        if (!wish) throw new ApiError('not_found', 'Request not found.', 'Refresh your requests.');
        res.setHeader('ETag', `"${wish.scopeRevision}:${wish.progressRevision}"`);
        res.json(serializeWishForA(wish));
      },
    }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = assertExactKeys(req.body, [
          'pairAlias',
          'versionId',
          'startMs',
          'selectedMs',
          'endMs',
          'confirmedQuestion',
        ]);
        if (!isNonEmptyString(body.pairAlias, 128) || !isNonEmptyString(body.versionId, 128)) {
          throw new ApiError('bad_request', 'Pairing and source version are required.', 'Select a paired collection and recording.');
        }
        const { startMs, selectedMs, endMs } = body;
        if (typeof startMs !== 'number' || typeof selectedMs !== 'number' || typeof endMs !== 'number' ||
            ![startMs, selectedMs, endMs].every(Number.isSafeInteger)) {
          throw new ApiError('unprocessable_entity', 'Use whole milliseconds for all times.', 'Adjust the selected interval.');
        }
        const question = body.confirmedQuestion === undefined ? '' : body.confirmedQuestion;
        if (typeof question !== 'string' || question.length > 240) {
          throw new ApiError('bad_request', 'Invalid question.', 'Enter up to 240 characters.');
        }

        let wish: WishRecord;
        try {
          wish = await startWishSearchOnA(options.db, options.clock, options.peer, {
            pairAlias: body.pairAlias.trim(),
            versionId: body.versionId.trim(),
            startMs,
            selectedMs,
            endMs,
            confirmedQuestion: question,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.startsWith('permission_lost:')) {
            throw new ApiError('forbidden', msg.slice('permission_lost:'.length), 'Connect and agree with your partner before searching.');
          }
          if (msg.startsWith('invalid_version:')) {
            throw new ApiError('conflict', msg.slice('invalid_version:'.length), 'Reload your library and select the current recording.');
          }
          throw new ApiError('unprocessable_entity', msg, 'Adjust the selected moment so the playhead stays inside the clip.');
        }

        res.setHeader('ETag', `"${wish.scopeRevision}:${wish.progressRevision}"`);
        res.status(201).json(serializeWishForA(wish));
      } catch (err) {
        next(err);
      }
    },
  );

  api.delete(
    '/wishes/:id',
    options.requireSession,
    options.requireCsrf,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const wishId = String(req.params.id ?? '').trim();
        const wish = getWishOnA(options.db, wishId);
        if (!wish) {
          throw new ApiError('not_found', 'Request not found.', 'Refresh your requests list.');
        }

        if (req.headers['if-match'] !== undefined) requireIfMatch(req, `${wish.scopeRevision}:${wish.progressRevision}`);
        if (wish.state === 'closed') {
          res.status(204).end();
          return;
        }
        closeScope(options.db, options.clock, {
          sender: 'a',
          audience: 'b',
          pairAlias: wish.pairAlias,
          pairRevision: wish.pairRevision,
          wishAlias: wish.wishId,
          cause: 'cancelled',
        });

        await reconcileScope(options.db, options.clock, options.consentPeer);
        res.status(204).end();
      } catch (err) {
        next(err);
      }
    },
  );
}
