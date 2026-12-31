import { atomic } from '../store/database.js';
import { nextCheck, queueScan } from '../store/scans.js';
import { runScan } from '../agent/scan.js';
import type { ScopePeer } from '../agent/close.js';
import { acceptCommand, mountEnrollment, recordCommand } from '../agent/enroll.js';
import { approvedView, sessionReference } from '../store/grants.js';
import { liveSession } from '../consent/authorize.js';
import { restoreApproval } from '../../shared/placement.js';
import { updateWishProgressOnA } from '../store/wishes.js';
import { recordingIsIntact } from '../store/pairs.js';
import { mountSaveExchange, mountSaveStatus } from './saves.js';
import { mountReleases } from './grants.js';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import { executeSearchOnB, type SearchPeerClient } from '../agent/search.js';
import {
  applyInboundEvent,
  getReceiptForCaller,
  type PeerEventEnvelope,
  type PeerService,
} from '../store/events.js';
import { invalidateScope } from '../agent/close.js';
import { runCleanupSweep } from '../store/cleanup.js';
import { validAlias, validRevision, validateScope } from './comparison.js';
import {
  DISCLOSURE_VERSION,
  recordPeerPairConsent,
  getPairByAlias,
  getRecordingVersion,
} from '../store/pairs.js';
import { getWishOnA, getWishInstructionOnB as getWishOnBForCheck } from '../store/wishes.js';
import { ApiError, assertExactKeys } from './errors.js';
import { errorHandler, noStoreHeaders, strictJsonBody } from './middleware.js';
import type { HealthResponse, ReceiptResponse } from '../../shared/contracts.js';

export type PeerListenerName = 'exchange' | 'status' | 'query' | 'compare';

export interface PeerListenerOptions {
  role: PeerService;
  listener: PeerListenerName;
  db: DatabaseSync;
  buildId: string;
  /** Expected inbound secrets mapped by permitted sender role. */
  acceptedSecrets: Partial<Record<PeerService, string>>;
  /** Secrets belonging to other directions so wrong-direction tokens return 403 explicitly. */
  knownOtherSecrets?: string[];
  mountHandlers?: (app: Express, authMiddleware: express.RequestHandler) => void;
}

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createPeerListenerApp(options: PeerListenerOptions): Express {
  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');
  app.use(noStoreHeaders);
  const jsonBody = strictJsonBody({ maxBytes: 524_288 });
  app.use((req, res, next) =>
    options.listener === 'exchange' &&
    req.method === 'POST' &&
    /^\/saves\/[a-f0-9-]{36}\/film$/.test(req.path)
      ? next()
      : jsonBody(req, res, next),
  );

  app.get('/health', (_req: Request, res: Response) => {
    const body: HealthResponse = {
      status: 'ok',
      role: options.role,
      listener: options.listener,
      buildId: options.buildId,
    };
    res.status(200).json(body);
  });

  app.get('/ready', (_req: Request, res: Response) => {
    const body: HealthResponse = {
      status: 'ok',
      role: options.role,
      listener: options.listener,
      buildId: options.buildId,
    };
    res.status(200).json(body);
  });

  const authenticatePeer = (req: Request, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      next(
        new ApiError(
          'unauthorized',
          'Service credential is required.',
          'Configure the directional peer credential.',
        ),
      );
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      next(
        new ApiError(
          'unauthorized',
          'Empty service credential.',
          'Configure the directional peer credential.',
        ),
      );
      return;
    }

    let matchedSender: PeerService | null = null;
    for (const [sender, secret] of Object.entries(options.acceptedSecrets) as Array<
      [PeerService, string | undefined]
    >) {
      if (secret && timingSafeMatch(token, secret)) {
        matchedSender = sender;
        break;
      }
    }

    if (!matchedSender) {
      const wrongDirection = (options.knownOtherSecrets ?? []).some((s) => s && timingSafeMatch(token, s));
      if (wrongDirection) {
        next(
          new ApiError(
            'forbidden',
            'Service credential is not permitted for this listener.',
            'Use the matching directional grant.',
          ),
        );
        return;
      }
      next(
        new ApiError('unauthorized', 'Invalid service credential.', 'Verify service credentials and retry.'),
      );
      return;
    }

    res.locals.peerSender = matchedSender;
    next();
  };

  app.get('/receipts/:eventId', authenticatePeer, (req: Request, res: Response) => {
    const sender = res.locals.peerSender as PeerService;
    const eventId = String(req.params.eventId ?? '').trim();
    if (!eventId || eventId.length > 128) {
      throw new ApiError('bad_request', 'Invalid event ID.', 'Provide a valid event identifier.');
    }
    const found = getReceiptForCaller(options.db, sender, options.role, eventId);
    const body: ReceiptResponse = found
      ? {
          eventId: found.eventId,
          appliedRevision: found.appliedRevision,
          status:
            found.status === 'ignored_stale' || found.status === 'ignored_terminal'
              ? found.status
              : 'applied',
          appliedAt: found.appliedAt,
        }
      : { eventId, appliedRevision: null, status: 'unknown', appliedAt: null };
    res.status(200).json(body);
  });

  if (options.mountHandlers) {
    options.mountHandlers(app, authenticatePeer);
  }

  // Explicitly deny all unmounted or owner routes on internal listeners.
  app.use((_req: Request, _res: Response, next: NextFunction) => {
    next(
      new ApiError(
        'not_found',
        'Endpoint not available on this listener.',
        'Check the documented peer contract.',
      ),
    );
  });

  app.use(errorHandler);
  return app;
}

function mountEvents(app: Express, auth: RequestHandler, options: StatusRouteOptions, sender: 'a' | 'b') {
  app.post(sender === 'a' ? ['/pair', '/events'] : '/events', auth, async (req, res) => {
    const body = assertExactKeys(req.body, [
      'eventId',
      'operationId',
      'sender',
      'audience',
      'pairAlias',
      'pairRevision',
      'wishAlias',
      'wishRevision',
      'resourceRevision',
      'sequence',
      'kind',
      'expiry',
      'payload',
    ]);
    const audience = sender === 'a' ? 'b' : 'a';
    const { db, clock } = options;
    if (res.locals.peerSender !== sender || body.sender !== sender || body.audience !== audience) {
      throw new ApiError('forbidden', 'Incorrect event direction.', 'Check the directional credential.');
    }
    const progress =
      sender === 'b' &&
      (body.kind === 'wish.ready' || body.kind === 'wish.unavailable' || body.kind === 'wish.checked');
    if (
      !validAlias(body.eventId) ||
      !validAlias(body.operationId) ||
      !validAlias(body.pairAlias) ||
      !validRevision(body.sequence) ||
      !validRevision(body.resourceRevision) ||
      !validRevision(body.pairRevision) ||
      (body.kind !== 'pair.accepted' &&
        body.kind !== 'pair.closed' &&
        body.kind !== 'wish.closed' &&
        !progress) ||
      (req.path === '/pair' && body.kind !== 'pair.accepted') ||
      (body.kind === 'wish.closed' || progress ? !validAlias(body.wishAlias) : body.wishAlias !== undefined)
    ) {
      throw new ApiError('bad_request', 'Invalid event scope.', 'Check the event envelope.');
    }
    const event = body as unknown as PeerEventEnvelope;
    const result = applyInboundEvent(db, clock, event, (env) => {
      const pair = getPairByAlias(db, env.pairAlias);
      if (progress) {
        const w = getWishOnA(db, env.wishAlias!);
        const v = w && getRecordingVersion(db, w.sourceVersionId);
        if (
          !w ||
          (env.kind === 'wish.checked'
            ? !w.keepLooking || !['waiting', 'incomplete'].includes(w.state)
            : w.state !== 'review') ||
          w.pairAlias !== env.pairAlias ||
          w.pairRevision !== env.pairRevision ||
          w.scopeRevision !== env.wishRevision ||
          pair?.status !== 'active' ||
          pair.scopeRevision !== w.pairRevision ||
          !v?.isCurrent ||
          v.collectionAlias !== pair.aCollectionAlias ||
          typeof env.expiry !== 'string' ||
          !(Date.parse(env.expiry) > clock()) ||
          Date.parse(env.expiry) > Math.min(Date.parse(pair.expiresAt), Date.parse(w.deadlineAt))
        )
          throw new ApiError('conflict', 'Request changed.', 'Check the current scope.');
        if (env.kind === 'wish.checked') {
          const { trigger, at, outcome, retry } = assertExactKeys(env.payload, [
            'trigger',
            'at',
            'outcome',
            'retry',
          ]);
          if (
            (trigger !== 'manual' && trigger !== 'scheduled' && trigger !== 'arrival') ||
            typeof at !== 'string' ||
            !Number.isFinite(Date.parse(at)) ||
            (retry !== null && (typeof retry !== 'string' || !Number.isFinite(Date.parse(retry)))) ||
            (outcome !== 'review' &&
              outcome !== 'waiting' &&
              outcome !== 'incomplete' &&
              outcome !== 'paused')
          )
            throw new ApiError('bad_request', 'Invalid check result.', 'Review the request.');
          // A completed scan with competing alignments has no retry cursor.
          const uncertain = outcome === 'incomplete' && retry === null;
          db.prepare('INSERT INTO check_history VALUES(?,?,?,?,?)').run(
            env.eventId,
            w.wishId,
            trigger,
            uncertain ? 'uncertain' : outcome,
            at,
          );
          db.prepare('UPDATE wishes SET next_check_at=? WHERE wish_id=?').run(
            outcome === 'waiting' || uncertain
              ? nextCheck(clock(), w.deadlineAt)
              : retry && Date.parse(retry) < Date.parse(w.deadlineAt)
                ? retry
                : null,
            w.wishId,
          );
          updateWishProgressOnA(db, clock(), w.wishId, {
            state: outcome === 'paused' ? 'incomplete' : outcome,
            statusMessage:
              outcome === 'review'
                ? 'Waiting for a reply'
                : outcome === 'waiting'
                  ? 'Looking for another view'
                  : outcome === 'paused'
                    ? 'Checks paused'
                    : uncertain ? 'No clear match yet' : 'Check incomplete',
            safeAction:
              outcome === 'paused'
                ? 'Jo needs to restore access and resume checking.'
                : outcome === 'incomplete'
                  ? uncertain ? 'Several timings fit. We’ll check the next recording.' : 'The next check will retry.'
                  : null,
          });
        } else if (env.kind === 'wish.unavailable') {
          const { state } = assertExactKeys(env.payload, ['state']);
          if (state !== 'miss' && state !== 'incomplete')
            throw new ApiError('bad_request', 'Unknown outcome.', 'Check the request.');
          if (w.keepLooking)
            db.prepare('UPDATE wishes SET next_check_at=? WHERE wish_id=?').run(
              nextCheck(clock(), w.deadlineAt),
              w.wishId,
            );
          updateWishProgressOnA(db, clock(), w.wishId, {
            state: w.keepLooking && state === 'miss' ? 'waiting' : state,
            statusMessage: w.keepLooking ? 'Looking for another view' : "This view isn't available",
          });
        } else {
          const p = assertExactKeys(env.payload, [
            'grantAlias',
            'grantRevision',
            'startRelMs',
            'durationMs',
            'shiftMs',
            'label',
            'confirmedAt',
            'adjustmentMs',
            'expiry',
          ]);
          if (
            !validAlias(p.grantAlias) ||
            !validRevision(p.grantRevision) ||
            p.grantRevision !== env.resourceRevision ||
            typeof p.label !== 'string' ||
            !p.label.trim() ||
            p.label.length > 80 ||
            p.expiry !== env.expiry ||
            typeof p.confirmedAt !== 'string' ||
            !Number.isFinite(Date.parse(p.confirmedAt)) ||
            typeof p.adjustmentMs !== 'number' ||
            !Number.isSafeInteger(p.adjustmentMs) ||
            p.adjustmentMs < 0 ||
            typeof p.startRelMs !== 'number' ||
            typeof p.shiftMs !== 'number' ||
            !validRevision(p.durationMs)
          )
            throw new ApiError('bad_request', 'Invalid placement.', 'Check the release.');
          let restored;
          try {
            restored = restoreApproval(
              {
                requestStartA: w.startMs,
                requestEndA: w.endMs,
                selectedA: w.selectedMs,
                durationA: v.durationMs,
              },
              { startRelMs: p.startRelMs, durationMs: p.durationMs, shiftMs: p.shiftMs },
            );
            if (restored.startA + p.adjustmentMs > w.selectedMs)
              throw new RangeError('Selected instant lost.');
          } catch {
            throw new ApiError('unprocessable_entity', 'Invalid interval.', 'Check the release.');
          }
          const view = {
            grantAlias: p.grantAlias,
            grantRevision: p.grantRevision,
            label: p.label,
            sourceLabel: v.perspectiveLabel,
            confirmedAt: p.confirmedAt,
            adjustmentMs: p.adjustmentMs,
            expiry: p.expiry,
            ...restored,
            sourceVersionId: w.sourceVersionId,
            scopeRevision: w.scopeRevision,
            pairRevision: w.pairRevision,
            durationMs: p.durationMs,
          };
          db.prepare('INSERT INTO releases VALUES(?,?,?,?)').run(
            w.wishId,
            p.grantAlias,
            JSON.stringify(view),
            env.expiry,
          );
          updateWishProgressOnA(db, clock(), w.wishId, { state: 'ready', statusMessage: 'Jo shared a view' });
        }
      } else if (env.kind === 'pair.accepted') {
        const payload = assertExactKeys(env.payload, ['expiresAt', 'disclosureVersion']);
        const invitation = db
          .prepare('SELECT expires_at FROM invitations WHERE pair_alias = ? AND intended_role = ?')
          .get(env.pairAlias, audience);
        if (
          !invitation ||
          env.pairRevision !== (pair?.scopeRevision ?? 1) ||
          env.resourceRevision !== env.pairRevision ||
          payload.disclosureVersion !== DISCLOSURE_VERSION ||
          typeof env.expiry !== 'string' ||
          payload.expiresAt !== env.expiry ||
          env.expiry !== invitation.expires_at ||
          Date.parse(env.expiry) <= clock()
        ) {
          throw new ApiError('conflict', 'Pair scope changed or expired.', 'Review the current invitation.');
        }
        recordPeerPairConsent(db, clock(), {
          peerRole: sender,
          pairAlias: env.pairAlias,
          scopeRevision: env.pairRevision,
          disclosureVersion: DISCLOSURE_VERSION,
          expiresAtIso: env.expiry,
        });
      } else {
        invalidateScope(db, clock, {
          pairAlias: env.pairAlias,
          wishAlias: env.wishAlias,
          cause: env.kind,
          triggerAtMs:
            typeof env.payload?.triggerAtMs === 'number'
              ? Math.min(clock(), env.payload.triggerAtMs)
              : clock(),
        });
      }
      options.onPairChanged?.();
    });
    if (result.status === 'conflict')
      throw new ApiError('conflict', result.reason, 'Reconcile event receipt.');
    if (!progress && event.kind !== 'pair.accepted') {
      await runCleanupSweep(db, clock, { deleteQueryOnC: options.deleteQueryOnC });
    }
    res.status(200).json(result);
  });
}

export interface ExchangeRouteOptions {
  db: DatabaseSync;
  clock: () => number;
  searchPeer: SearchPeerClient;
  consentPeer?: ScopePeer | undefined;
  deleteQueryOnC?: ((alias: string) => Promise<void>) | undefined;
  onPairChanged?: () => void;
}

export function mountExchangeRoutes(app: Express, auth: RequestHandler, options: ExchangeRouteOptions): void {
  mountSaveExchange(app, auth, { ...options, role: 'b', peer: options.searchPeer });
  mountEnrollment(app, auth, options.db, options.clock, 'b');
  mountEvents(app, auth, options, 'a');
  mountReleases(app, auth, { ...options, peer: options.searchPeer });

  const ctx = { ...options, peer: options.searchPeer };
  app.post('/check', auth, async (req, res) => {
    const { db, clock } = options;
    const ack = atomic(db, () => acceptCommand(db, clock, 'b', req.body, true));
    if ('pair' in ack) {
      const pair = getPairByAlias(db, ack.pair)!;
      const w = getWishOnBForCheck(db, ack.id);
      if (!w?.saved || w.state === 'closed' || w.state === 'review')
        throw new ApiError('conflict', 'Check unavailable.', 'Refresh the request.');
      const id = queueScan(db, clock, pair, 'manual', {
        wish: ack.id,
        revision: ack.rev,
        operation: ack.operation,
      });
      await runScan(ctx, 'manual', { id });
      recordCommand(db, clock, 'b', ack.eventId, ack.operation, ack.rev, ack.digest);
    }
    res.json({ eventId: ack.eventId, appliedRevision: ack.appliedRevision, status: ack.status });
  });
  app.post('/requests', auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sender = res.locals.peerSender as PeerService;
      if (sender !== 'a') {
        throw new ApiError(
          'forbidden',
          'Only requester A may submit requests.',
          'Use the permitted peer direction.',
        );
      }
      const body = assertExactKeys(req.body, [
        'pairAlias',
        'pairRevision',
        'wishAlias',
        'wishRevision',
        'aVersionRef',
        'purpose',
        'attempt',
        'recipientLabel',
        'confirmedQuestion',
        'lengthMs',
        'instantMs',
        'saved',
        'deadlineAt',
        'queryAlias',
      ]);
      if (body.purpose !== 'moment_match') {
        throw new ApiError('bad_request', 'Unsupported request purpose.', 'Use moment_match.');
      }
      const scope = validateScope(body);
      const { aVersionRef, recipientLabel, confirmedQuestion, deadlineAt, queryAlias } = body;
      if (
        !validAlias(aVersionRef) ||
        !validAlias(queryAlias) ||
        recipientLabel !== 'Alex' ||
        typeof confirmedQuestion !== 'string' ||
        confirmedQuestion.length > 240 ||
        typeof deadlineAt !== 'string' ||
        !Number.isFinite(Date.parse(deadlineAt))
      ) {
        throw new ApiError('bad_request', 'Invalid search instruction.', 'Check the scoped search request.');
      }
      if (Date.parse(deadlineAt) <= options.clock())
        throw new ApiError('gone', 'Search expired.', 'Request a new search.');
      if (options.db.prepare('SELECT 1 FROM box_bindings WHERE pair=?').get(scope.pairAlias)) {
        const active = await options.searchPeer.checkActiveOnA(scope.wishAlias);
        if (
          !active.active ||
          active.pairAlias !== scope.pairAlias ||
          active.wishRevision !== scope.wishRevision ||
          active.queryAlias !== queryAlias ||
          !(await runScan(ctx, 'manual', { prepare: true }))
        ) {
          res.json({ state: 'incomplete' });
          return;
        }
      }
      const outcome = await executeSearchOnB(options.db, options.clock, options.searchPeer, {
        ...scope,
        aVersionRef,
        recipientLabel,
        confirmedQuestion,
        deadlineAt,
        queryAlias,
      });
      if (outcome.state === 'miss') {
        options.db
          .prepare(
            "UPDATE wish_instructions SET state='miss' WHERE wish_alias=? AND wish_revision=? AND state='searching' AND query_alias=?",
          )
          .run(scope.wishAlias, scope.wishRevision, queryAlias);
      }
      // Return only safe coarse status — never leak candidate details, shiftMs, or B metadata.
      res.status(200).json(outcome);
    } catch (err) {
      next(err);
    }
  });

  app.post('/close', auth, async (req: Request, res: Response) => {
    const sender = res.locals.peerSender as PeerService;
    if (sender !== 'a') {
      throw new ApiError(
        'forbidden',
        'Only requester A may close via exchange.',
        'Use the permitted peer direction.',
      );
    }
    const body = assertExactKeys(req.body, ['pairAlias', 'pairRevision', 'wishAlias', 'cause']);
    if (
      !validAlias(body.pairAlias) ||
      !validRevision(body.pairRevision) ||
      (body.wishAlias !== undefined && !validAlias(body.wishAlias))
    ) {
      throw new ApiError('bad_request', 'Invalid closure scope.', 'Check the request.');
    }
    invalidateScope(options.db, options.clock, {
      pairAlias: body.pairAlias,
      wishAlias: body.wishAlias,
      cause: 'closed',
    });
    await runCleanupSweep(options.db, options.clock, { deleteQueryOnC: options.deleteQueryOnC });
    res.status(200).json({ closed: true });
  });
}

export interface StatusRouteOptions {
  consentPeer?: ScopePeer | undefined;
  db: DatabaseSync;
  clock: () => number;
  deleteQueryOnC?: ((alias: string) => Promise<void>) | undefined;
  onPairChanged?: () => void;
}

export function mountStatusRoutes(app: Express, auth: RequestHandler, options: StatusRouteOptions): void {
  mountSaveStatus(app, auth, { ...options, role: 'a' });
  mountEvents(app, auth, options, 'b');

  app.get('/active/:alias', auth, async (req: Request, res: Response) => {
    const sender = res.locals.peerSender as PeerService;
    if (sender !== 'b') {
      throw new ApiError(
        'forbidden',
        'Only contributor B may verify active wish status.',
        'Use the permitted peer direction.',
      );
    }
    const alias = String(req.params.alias ?? '').trim();
    const wish = getWishOnA(options.db, alias);
    if (!wish) {
      res.status(200).json({ active: false, pairRevision: 0, wishRevision: 0, deadlineAt: null });
      return;
    }
    const original = getRecordingVersion(options.db, wish.sourceVersionId);
    const intact = original?.isCurrent && (await recordingIsIntact(original));
    const pair = getPairByAlias(options.db, wish.pairAlias);
    const pairRow = options.db
      .prepare('SELECT status, scope_revision, expires_at FROM pairs WHERE pair_alias = ?')
      .get(wish.pairAlias) as { status: string; scope_revision: number; expires_at: string } | undefined;
    const nowMs = options.clock();
    const pairActive = Boolean(
      pairRow && pairRow.status === 'active' && Date.parse(pairRow.expires_at) > nowMs,
    );
    const version = getRecordingVersion(options.db, wish.sourceVersionId);
    let permitted = true;
    if (req.headers['x-playback-check'] !== undefined) {
      let binding;
      try {
        binding = assertExactKeys(JSON.parse(String(req.headers['x-playback-check'])), [
          'grantAlias',
          'grantRevision',
          'sessionRef',
        ]);
      } catch {
        throw new ApiError('bad_request', 'Invalid playback request.', 'Start playback again.');
      }
      const view = approvedView(options.db, alias, nowMs);
      permitted =
        !!view &&
        wish.state === 'ready' &&
        Date.parse(view.expiry) > nowMs &&
        view.grantAlias === binding.grantAlias &&
        view.grantRevision === binding.grantRevision &&
        options.db
          .prepare('SELECT token_hash FROM sessions WHERE revoked_at IS NULL')
          .all()
          .some(
            (s) =>
              sessionReference(String(s.token_hash), view.grantAlias) === binding.sessionRef &&
              liveSession(options.db, String(s.token_hash), nowMs),
          );
    }
    const wishActive =
      permitted &&
      intact &&
      version?.isCurrent &&
      version.ownerRole === 'a' &&
      pair?.featureProcessingConsent &&
      pair.purpose === 'moment_match' &&
      pair.aAcceptedRev === wish.pairRevision &&
      pair.bAcceptedRev === wish.pairRevision &&
      version.collectionAlias === pair.aCollectionAlias &&
      getWishOnA(options.db, alias)?.progressRevision === wish.progressRevision &&
      pairRow?.scope_revision === wish.pairRevision &&
      ((wish.keepLooking && ['waiting', 'incomplete'].includes(wish.state)) ||
        wish.state === 'searching' ||
        wish.state === 'review' ||
        wish.state === 'ready') &&
      Date.parse(wish.deadlineAt) > nowMs;
    const release = approvedView(options.db, alias, nowMs);
    res.status(200).json({
      ...(release && wishActive && pairActive
        ? { release: { grantAlias: release.grantAlias, grantRevision: release.grantRevision } }
        : {}),
      active: Boolean(pairActive && wishActive),
      pairAlias: wish.pairAlias,
      aVersionRef: wish.sourceVersionId,
      lengthMs: wish.endMs - wish.startMs,
      instantMs: wish.selectedMs - wish.startMs,
      queryAlias: wish.queryAlias,
      attempt: wish.attemptsUsed,
      pairRevision: pairRow?.scope_revision ?? 0,
      wishRevision: wish.scopeRevision,
      deadlineAt: wish.deadlineAt,
    });
  });
}
