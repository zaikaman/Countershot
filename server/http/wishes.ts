import { recoverFollowUp, stageWish, queueManual } from '../agent/enroll.js';
import type { ModelSetup } from '../agent/model.js';
import { plannerConsentId, plannerVersion, strategies, type Strategy } from '../agent/planner.js';
import { atomic } from '../store/database.js';
import { acceptPlay, approvedView, currentPlay, nextStart, sessionReference } from '../store/grants.js';
import { getPairByAlias, getRecordingVersion, recordingIsIntact } from '../store/pairs.js';
import { deny, liveSession } from '../consent/authorize.js';
import { parseAction, writeChunk } from './grants.js';
import { RENDER_MAX_BYTES } from '../media/limits.js';
import type { PlayPermission, ReleaseScope } from '../../shared/contracts.js';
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
  model?: ModelSetup | undefined;
  consentPeer?: ScopePeer | undefined;
}

/**
 * Strict safe allowlist for requester A. Never includes candidateId, candidates,
 * candidateCount, thumbnail, rejectionReason, shiftMs, or durationB.
 */
export function serializeWishForA(db: DatabaseSync, w: WishRecord, now: number) {
  const release = w.state === 'ready' ? approvedView(db, w.wishId, now) : null;
  const stage = db.prepare('SELECT stage FROM enrollment WHERE wish=?').get(w.wishId)?.stage;
  const history = db
    .prepare('SELECT trigger,outcome,at FROM check_history WHERE wish=? ORDER BY rowid DESC LIMIT 30')
    .all(w.wishId);
  const paused = w.keepLooking && w.state === 'incomplete' && history[0]?.outcome === 'paused';
  const unavailable = w.state === 'ready' && !release;
  const strategy = db.prepare("SELECT action FROM model_decisions WHERE wish=? AND decision=? AND outcome='completed'").get(w.wishId,plannerVersion)?.action;
  return {
    ...(strategies.includes(strategy as Strategy) ? {strategy} : {}),
    wishId: w.wishId,
    pairAlias: w.pairAlias,
    sourceVersionId: w.sourceVersionId,
    startMs: w.startMs,
    selectedMs: w.selectedMs,
    endMs: w.endMs,
    confirmedQuestion: w.confirmedQuestion,
    keepLooking: w.keepLooking,
    state:
      unavailable || w.state === 'closed' ? 'closed' : stage === 'pending' ? 'enrolling' : paused ? 'paused' : w.state,
    nextCheckAt: w.keepLooking && ['waiting', 'incomplete'].includes(w.state) && !paused ? w.nextCheckAt : null,
    canSave: w.state === 'miss' && stage !== 'rolling_back',
    billingUnknown: !!db.prepare("SELECT 1 FROM model_decisions WHERE wish=? AND outcome='unknown'").get(w.wishId),
    history,
    ...(release ? { release } : {}),
    statusMessage: unavailable ? "This view isn't available." : w.statusMessage,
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
  mountPlayback(api, options);
  const { db, clock } = options;
  function send(id: string, res: Response) {
    const wish = getWishOnA(db, id);
    if (!wish) throw new ApiError('not_found', 'Request not found.', 'Refresh your requests.');
    res
      .set('ETag', '"' + wish.scopeRevision + ':' + wish.progressRevision + '"')
      .json(serializeWishForA(db, wish, clock()));
  }
  for (const action of ['save', 'check']) {
    api.post(
      '/wishes/:id/' + action,
      options.requireSession,
      options.requireCsrf,
      requireIdempotency({
        db,
        actorOf: (req) => req.countershotSession!.ownerId,
        replay: (body, res) => send(String(body.wishId), res),
      }),
      async (req, res) => {
        const body = assertExactKeys(req.body, action === 'save' ? ['deadlineAt'] : []);
        const wish = getWishOnA(db, String(req.params.id));
        if (!wish) throw new ApiError('not_found', 'Request not found.', 'Refresh your requests.');
        requireIfMatch(req, wish.scopeRevision + ':' + wish.progressRevision);
        if (action === 'save') stageWish(db, clock, wish, body.deadlineAt);
        else queueManual(db, clock, wish);
        await recoverFollowUp(db, clock, options.peer, wish.wishId);
        send(wish.wishId, res);
      },
    );
  }
  api.get('/wishes', options.requireSession, (_req: Request, res: Response) => {
    const items = listWishesOnA(options.db).map((w) => serializeWishForA(options.db, w, options.clock()));
    res.status(200).json({ items });
  });

  api.get('/wishes/:id', options.requireSession, (req: Request, res: Response) => {
    const wishId = String(req.params.id ?? '').trim();
    const wish = getWishOnA(options.db, wishId);
    if (!wish) {
      throw new ApiError('not_found', 'Request not found.', 'Return to your requests list.');
    }
    res.setHeader('ETag', `"${wish.scopeRevision}:${wish.progressRevision}"`);
    res.status(200).json(serializeWishForA(options.db, wish, options.clock()));
  });

  api.post(
    '/wishes',
    options.requireSession,
    options.requireCsrf,
    requireIdempotency({
      db: options.db,
      actorOf: (req) => req.countershotSession?.ownerId ?? '',
      replay: (body, res) => {
        const wish = getWishOnA(options.db, String(body.wishId));
        if (!wish) throw new ApiError('not_found', 'Request not found.', 'Refresh your requests.');
        res.setHeader('ETag', `"${wish.scopeRevision}:${wish.progressRevision}"`);
        res.json(serializeWishForA(options.db, wish, options.clock()));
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
          'modelConsent',
        ]);
        if (!isNonEmptyString(body.pairAlias, 128) || !isNonEmptyString(body.versionId, 128)) {
          throw new ApiError(
            'bad_request',
            'Pairing and source version are required.',
            'Select a paired collection and recording.',
          );
        }
        const { startMs, selectedMs, endMs } = body;
        if (
          typeof startMs !== 'number' ||
          typeof selectedMs !== 'number' ||
          typeof endMs !== 'number' ||
          ![startMs, selectedMs, endMs].every(Number.isSafeInteger)
        ) {
          throw new ApiError(
            'unprocessable_entity',
            'Use whole milliseconds for all times.',
            'Adjust the selected interval.',
          );
        }
        const question = body.confirmedQuestion === undefined ? '' : body.confirmedQuestion;
        if (typeof question !== 'string' || question.length > 240) {
          throw new ApiError('bad_request', 'Invalid question.', 'Enter up to 240 characters.');
        }

        if (
          body.modelConsent !== undefined &&
          (!options.model?.provider || body.modelConsent !== plannerConsentId(options.model.provider))
        )
          throw new ApiError('conflict', 'Planning provider changed.', 'Reload and review the new provider.');
        const model=options.model;
        if(model && model.mode!=='policy' && (!model.provider || !model.model || !(model.relay || model.endpoint)))
          throw new ApiError('service_unavailable','The search agent is unavailable.','Try again later.');
        if(model && model.mode!=='policy' && body.modelConsent!==plannerConsentId(model.provider))
          throw new ApiError('forbidden','The search agent needs permission.','Review the planning provider before searching.');
        let wish: WishRecord;
        try {
          wish = await startWishSearchOnA(options.db, options.clock, options.peer, {
            pairAlias: body.pairAlias.trim(),
            versionId: body.versionId.trim(),
            startMs,
            selectedMs,
            endMs,
            confirmedQuestion: question,
            model: model?.mode === 'policy' ? undefined : model,
            onPlan: ms => res.setHeader('Server-Timing', 'planning;dur=' + ms.toFixed(3)),
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.startsWith('permission_lost:')) {
            throw new ApiError(
              'forbidden',
              msg.slice('permission_lost:'.length),
              'Connect and agree with your partner before searching.',
            );
          }
          if (msg.startsWith('invalid_version:')) {
            throw new ApiError(
              'conflict',
              msg.slice('invalid_version:'.length),
              'Reload your library and select the current recording.',
            );
          }
          throw new ApiError(
            'unprocessable_entity',
            msg,
            'Adjust the selected moment so the playhead stays inside the clip.',
          );
        }

        res.setHeader('ETag', `"${wish.scopeRevision}:${wish.progressRevision}"`);
        res.status(201).json(serializeWishForA(options.db, wish, options.clock()));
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

        if (req.headers['if-match'] !== undefined)
          requireIfMatch(req, `${wish.scopeRevision}:${wish.progressRevision}`);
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

function mountPlayback(api: Router, { db, clock, requireSession, requireCsrf, peer }: WishRouteOptions) {
  async function access(req: Request) {
    const wish = String(req.params.id),
      session = req.countershotSession!.tokenHash;
    const w = getWishOnA(db, wish),
      view = approvedView(db, wish, clock());
    if (!w || !view || w.state !== 'ready' || !peer.release) return deny();
    const v = getRecordingVersion(db, w.sourceVersionId);
    const scope: ReleaseScope = {
      wishAlias: wish,
      wishRevision: w.scopeRevision,
      pairAlias: w.pairAlias,
      pairRevision: w.pairRevision,
      aVersionRef: w.sourceVersionId,
      recipientLabel: 'Alex',
      purpose: 'moment_match',
      rights: 'playback',
      sessionRef: sessionReference(session, view.grantAlias),
    };
    const check = () => {
      const pair = getPairByAlias(db, w.pairAlias),
        current = getWishOnA(db, wish),
        now = clock();
      if (
        !liveSession(db, session, now) ||
        !v ||
        !getRecordingVersion(db, v.versionId)?.isCurrent ||
        v.ownerRole !== 'a' ||
        pair?.status !== 'active' ||
        pair.purpose !== 'moment_match' ||
        !pair.featureProcessingConsent ||
        pair.scopeRevision !== w.pairRevision ||
        pair.aCollectionAlias !== v.collectionAlias ||
        current?.state !== 'ready' ||
        current.progressRevision !== w.progressRevision ||
        current.sourceVersionId !== v.versionId ||
        current.scopeRevision !== w.scopeRevision ||
        JSON.stringify(approvedView(db, wish, clock())) !== JSON.stringify(view) ||
        !(Math.min(Date.parse(pair.expiresAt), Date.parse(current.deadlineAt), Date.parse(view.expiry)) > now)
      )
        return deny();
    };
    check();
    if (!v || !(await recordingIsIntact(v))) return deny();
    check();
    return { scope, view, check, w, release: peer.release };
  }
  const inFlight = new Map<string, symbol>();
  api.post('/wishes/:id/playback', requireSession, requireCsrf, async (req, res) => {
    const p = parseAction(req.body),
      start = clock(),
      mono = performance.now();
    const key = req.countershotSession!.tokenHash + ':' + req.params.id;
    const ticket = Symbol();
    inFlight.set(key, ticket);
    try {
      const { view, w, release, scope, check } = await access(req);
      requireIfMatch(req, w.scopeRevision + ':' + w.progressRevision);
      if (inFlight.get(key) !== ticket || p.grantAlias !== view.grantAlias || p.grantRevision !== view.grantRevision)
        return deny('conflict');
      const generation = p.action === 'start' ? nextStart(db, view.grantAlias, scope.sessionRef) : undefined;
      const reply = await release(
        view.grantAlias,
        'POST',
        { scope, action: p, generation },
        AbortSignal.timeout(2000),
      ).catch(() => deny('service_unavailable'));
      if (!reply.ok) return deny(reply.status === 503 ? 'service_unavailable' : 'conflict');
      const data = (await reply.json()) as PlayPermission;
      const until = Math.min(start + data.validForMs, Date.parse(data.expiresAt), Date.parse(view.expiry));
      atomic(db, () => {
        check();
        if (
          inFlight.get(key) !== ticket ||
          data.playId !== p.playId ||
          data.sequence !== p.sequence ||
          data.grantRevision !== p.grantRevision ||
          !Number.isSafeInteger(until) ||
          !Number.isSafeInteger(data.validForMs) ||
          data.validForMs > 2000 ||
          performance.now() - mono >= data.validForMs ||
          res.destroyed
        )
          return deny('conflict');
        acceptPlay(db, scope.sessionRef, p, clock(), until);
      });
      // The player measures from request start on its own monotonic clock.
      res.json({ ...data, validForMs: until - start, expiresAt: new Date(until).toISOString() });
    } finally {
      if (inFlight.get(key) === ticket) inFlight.delete(key);
    }
  });

  api.get('/wishes/:id/media', requireSession, async (req, res) => {
    const { scope, view, release, check } = await access(req);
    const play = () => currentPlay(db, view.grantAlias, scope.sessionRef, clock());
    const initial = play();
    if (!initial || initial.revision !== view.grantRevision) return deny();
    const current = () => {
      check();
      if (play()?.play_id !== initial.play_id) return deny();
    };
    const stop = new AbortController();
    res.once('close', () => stop.abort());
    const timer = setInterval(() => {
      try {
        current();
      } catch {
        stop.abort();
        if (res.headersSent) res.destroy();
      }
    }, 100);
    try {
      const reply = await release(
        view.grantAlias,
        req.method === 'HEAD' ? 'HEAD' : 'GET',
        { scope, grantRevision: view.grantRevision, playId: initial.play_id, sequence: initial.sequence },
        AbortSignal.any([stop.signal, AbortSignal.timeout(2000)]),
        req.headers.range,
      ).catch(() => deny('service_unavailable'));
      current();
      if (reply.status === 416) {
        res.status(416).end();
        return;
      }
      const size = Number(reply.headers.get('content-length'));
      if (
        reply.status !== (req.headers.range ? 206 : 200) ||
        reply.headers.get('content-type') !== 'video/mp4' ||
        !Number.isSafeInteger(size) ||
        size <= 0 ||
        size > RENDER_MAX_BYTES
      )
        return deny();
      res
        .status(reply.status)
        .set({ 'Content-Type': 'video/mp4', 'Content-Length': String(size), 'Accept-Ranges': 'bytes' });
      if (reply.status === 206) res.set('Content-Range', reply.headers.get('content-range')!);
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      if (!reply.body) return deny();
      const reader = reply.body.getReader();
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.length;
        if (received > size) throw Error('Transfer exceeded declared length');
        await writeChunk(res, value, current);
      }
      if (received !== size) throw Error('Transfer truncated');
      res.end();
    } catch (error) {
      if (res.headersSent) res.destroy();
      else {
        for (const name of ['Content-Type', 'Content-Length', 'Accept-Ranges', 'Content-Range']) res.removeHeader(name);
        throw error;
      }
    } finally {
      clearInterval(timer);
      stop.abort();
    }
  });
}
