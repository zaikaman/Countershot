import { operationStatus } from './operations.js';
import fs from 'node:fs';
import { Router, type Express, type RequestHandler, type Response } from 'express';
import { recordingIsIntact, getRecordingVersion } from '../store/pairs.js';
import { digest } from '../store/fixtures.js';
import { busy, type Visitor, type Visitors } from '../store/sample.js';
import { getWishOnA, listPendingReviewsOnB, listWishesOnA, type WishRecord } from '../store/wishes.js';
import { acceptPlay, approvedView, currentPlay } from '../store/grants.js';
import { atomic } from '../store/database.js';
import { startWishSearchOnA } from '../agent/wishes.js';
import { closeScope, reconcileScope } from '../agent/close.js';
import { localSearch } from '../agent/sample.js';
import { deny, authorize } from '../consent/authorize.js';
import { mountGrants, parseAction, serveCut } from './grants.js';
import { mountReviewRoutesOnB } from './reviews.js';
import { ApiError, assertExactKeys } from './errors.js';
import { requireIdempotency, requireIfMatch, strictJsonBody } from './middleware.js';
import { mediaScope } from '../media/process.js';
import type { MediaLimits } from '../media/limits.js';

const lost = (): never => {
  throw new ApiError('unauthorized', 'This sample has ended.', 'Start new sample');
};
const forbidden = (): never => {
  throw new ApiError('forbidden', 'This action is unavailable.', 'Check the simulated role.');
};
const tag = (w: WishRecord) => w.scopeRevision + ':' + w.progressRevision;

export function mountSample(app: Express, store: Visitors, limits: MediaLimits, secure: boolean) {
  const api = Router({ caseSensitive: true, strict: true }),
    routes = new WeakMap<Visitor, Router>();
  app.use('/sample/api', api);
  api.use(strictJsonBody({ maxBytes: 4096 }));
  const cookie = 'cs_sample';
  const issue = (res: Response, prior?: Visitor) => {
    const { token, visitor } = store.create();
    if (prior) visitor.writes.push(...prior.writes);
    res.cookie(cookie, token, { path: '/sample/', httpOnly: true, sameSite: 'strict', secure });
    res.json(visitor.info());
  };
  api.use(async (req, res, next) => {
    const token = req.headers.cookie
      ?.split(/;\s*/)
      .find((c) => c.startsWith(cookie + '='))
      ?.slice(cookie.length + 1);
    const v = token && store.sessions.get(digest(token));
    const start = req.method === 'POST' && req.path === '/session';
    if (v && v.expires <= store.clock()) {
      await store.remove(v, 'idle');
      return lost();
    }
    if (start) {
      const body = assertExactKeys(req.body, ['fresh']);
      if (v) {
        res.json(v.info());
        return;
      }
      if (token && body.fresh !== true) return lost();
      issue(res);
      return;
    }
    if (!v) return lost();
    const write = !['GET', 'HEAD'].includes(req.method);
    if (write && req.headers['x-csrf-token'] !== v.csrfToken) return forbidden();
    const playback = /^\/wishes\/[^/]+\/playback$/.test(req.path);
    const renew = playback && req.body?.action === 'renew';
    v.touch(write, req.headers['x-countershot-poll'] === '1' || renew);
    if (req.method === 'POST' && req.path === '/reset') {
      assertExactKeys(req.body, []);
      await store.remove(v, 'reset');
      issue(res, v);
      return;
    }
    if (req.method === 'POST' && req.path === '/role') {
      const { role } = assertExactKeys(req.body, ['role']);
      if (role !== 'alex' && role !== 'jo') return forbidden();
      if (v.mutations) throw new ApiError('conflict', 'Wait for the current action.', 'Retry shortly.');
      v.switchRole(role);
      res.json(v.info());
      return;
    }
    if (v.open.size >= 6) busy(store.clock());
    const heavy = write && (req.path === '/wishes' || /\/(preview|decision)$/.test(req.path));
    const session = v.session;
    let resolve!: () => void;
    const promise = new Promise<void>((r) => {
      resolve = r;
    });
    if (write && !playback) v.mutations++;
    v.open.add(promise);
    let release: (() => void) | undefined,
      unreserve: (() => void) | undefined,
      finished = false;
    function done() {
      if (finished) return;
      finished = true;
      if (v) {
        v.open.delete(promise);
        if (write && !playback) v.mutations--;
        unreserve?.();
        release?.();
      }
      resolve();
    }
    try {
      if (heavy) release = await store.acquire(v);
      if (res.destroyed) {
        done();
        return;
      }
      if (v.stop.signal.aborted || session !== v.session || v.expires <= store.clock()) return lost();
      if (write && !playback)
        unreserve = store.reserve(v, req.path.endsWith('/preview') ? limits.renderMaxBytes : 1048576);
      res.once('finish', done);
      res.once('close', () => {
        if (!heavy || res.writableFinished) done();
      });
      // A disconnected browser does not stop asynchronous rendering. Keep the
      // database and slot until its handler has finished or reported an error.
      if (heavy) {
        const end = res.end;
        res.end = function (this: Response, ...args: Parameters<typeof end>) {
          const result = end.apply(this, args);
          if (res.destroyed) done();
          return result;
        } as typeof end;
      }
      const apiForVisitor = routes.get(v) ?? visitorRoutes(v);
      routes.set(v, apiForVisitor);
      mediaScope.run({ signal: v.stop.signal, limits }, () =>
        apiForVisitor(req, res, (err?: unknown) => {
          if (res.destroyed) done();
          next(err ?? new ApiError('not_found', 'Unknown sample action.', 'Return to sample.'));
        }),
      );
    } catch (e) {
      done();
      throw e;
    }
  });
  api.use((_req, res) => res.status(404).end());
  app.use(
    '/sample/api',
    (_err: unknown, _req: import('express').Request, res: Response, next: import('express').NextFunction) => {
      if (_err instanceof ApiError && _err.retryAt)
        res.set(
          'Retry-After',
          String(Math.max(1, Math.ceil((Date.parse(_err.retryAt) - store.clock()) / 1000))),
        );
      next(_err);
    },
  );
}

function visitorRoutes(v: Visitor) {
  const api = Router({ caseSensitive: true, strict: true }),
    {
      db,
      store: { clock, fixtures },
    } = v;
  const peer = localSearch(v);
  const live = (session: string) => {
    if (v.session !== session || v.expires <= clock() || v.stop.signal.aborted) return lost();
  };
  const alex: RequestHandler = (_req, _res, next) => {
    if (v.role !== 'alex') return forbidden();
    next();
  };
  const jo: RequestHandler = (_req, _res, next) => {
    if (v.role !== 'jo') return forbidden();
    next();
  };
  api.use((req, _res, next) => {
    const role = v.role === 'alex' ? 'a' : 'b';
    const until = new Date(v.expires).toISOString();
    req.countershotSession = {
      role,
      tokenHash: v.session,
      ownerId: role,
      displayLabel: v.role,
      username: v.role,
      origin: 'sample',
      csrfToken: v.csrfToken,
      idleExpiresAt: until,
      absoluteExpiresAt: until,
    };
    next();
  });
  const ctx = { db, clock, peer, consentPeer: peer, requireSession: jo, requireCsrf: jo };
  mountReviewRoutesOnB(api, ctx);
  mountGrants(api, ctx);
  api.get('/fixtures', (_req, res) => {
    const items =
      v.role === 'alex'
        ? v.sources
            .filter((s) => s.record.ownerRole === 'a')
            .map(({ record: r, selectedMs, cues }) => ({
              recordingId: r.recordingId,
              versionId: r.versionId,
              label: r.perspectiveLabel,
              durationMs: r.durationMs,
              selectedMs,
              cues,
            }))
        : [];
    res.json({
      items,
      pairAlias: v.pairAlias,
      generation: v.generation,
      role: v.role,
      staging: fixtures.staging,
      attribution: fixtures.attribution,
      wishId: v.role === 'alex' ? listWishesOnA(db)[0]?.wishId : undefined,
    });
  });
  for (const kind of ['media', 'captions'])
    api.get('/recordings/:id/' + kind, async (req, res) => {
      const source = v.sources.find((s) => s.record.recordingId === req.params.id);
      if (!source) return deny();
      const { record: r, cues } = source,
        session = v.session;
      const check = () => {
        live(session);
        if (req.query.version !== undefined && req.query.version !== r.versionId) return deny();
        if (
          r.ownerRole === 'a'
            ? v.role !== 'alex'
            : v.role !== 'jo' ||
              !listPendingReviewsOnB(db).some(
                (i) => i.versionId === r.versionId && Date.parse(i.deadlineAt) > clock(),
              )
        )
          return deny();
      };
      check();
      if (kind === 'captions') {
        res.json({ cues, versionId: r.versionId });
        return;
      }
      const bytes = await fs.promises.readFile(r.privatePath);
      if (digest(bytes) !== r.sha256) return deny();
      await serveCut(req, res, bytes, check);
    });
  function send(id: string, res: Response) {
    const w = getWishOnA(db, id);
    if (!w) return deny();
    const release = approvedView(db, id, clock());
    res.set('ETag', '"' + tag(w) + '"').json({
      wishId: id,
      sourceVersionId: w.sourceVersionId,
      selectedMs: w.selectedMs,
      state: w.state === 'ready' && !release ? 'closed' : w.state,
      ...(release ? { release } : {}),
    });
  }
  api.get('/wishes/:id', alex, (req, res) => send(String(req.params.id), res));
  api.post(
    '/wishes',
    alex,
    requireIdempotency({
      db,
      actorOf: () => v.session,
      receipt: (p) => ({ wishId: (p as WishRecord).wishId }),
      replay: (body, res) => send(String(body.wishId), res),
    }),
    async (req, res) => {
      const { pairAlias, versionId, startMs, selectedMs, endMs, confirmedQuestion } = assertExactKeys(
        req.body,
        ['pairAlias', 'versionId', 'startMs', 'selectedMs', 'endMs', 'confirmedQuestion'],
      );
      if (
        pairAlias !== v.pairAlias ||
        typeof versionId !== 'string' ||
        !v.sources.some((s) => s.record.ownerRole === 'a' && s.record.versionId === versionId)
      )
        return deny();
      if (
        typeof confirmedQuestion !== 'string' ||
        confirmedQuestion.length > 240 ||
        typeof startMs !== 'number' ||
        typeof selectedMs !== 'number' ||
        typeof endMs !== 'number' ||
        ![startMs, selectedMs, endMs].every(Number.isSafeInteger) ||
        startMs < 0 ||
        selectedMs < startMs ||
        selectedMs >= endMs ||
        endMs > v.sources.find((s) => s.record.versionId === versionId)!.record.durationMs
      )
        throw new ApiError('bad_request', 'Invalid selection.', 'Choose a moment.');
      const w = await startWishSearchOnA(db, clock, peer, {
        pairAlias,
        versionId,
        startMs,
        selectedMs,
        endMs,
        confirmedQuestion,
      });
      if (v.stop.signal.aborted) return lost();
      send(w.wishId, res.status(201));
    },
  );
  api.delete('/wishes/:id', alex, async (req, res) => {
    const w = getWishOnA(db, String(req.params.id));
    if (!w) return deny();
    requireIfMatch(req, tag(w));
    closeScope(db, clock, {
      sender: 'a',
      audience: 'b',
      pairAlias: v.pairAlias,
      pairRevision: w.pairRevision,
      wishAlias: w.wishId,
      cause: 'cancelled',
    });
    await reconcileScope(db, clock, peer);
    res.status(204).end();
  });
  async function access(id: string) {
    const w = getWishOnA(db, id),
      view = approvedView(db, id, clock()),
      session = v.session;
    if (!w || !view) return deny();
    const original = getRecordingVersion(db, w.sourceVersionId);
    if (!original || !(await recordingIsIntact(original))) return deny();
    const { grantAlias, grantRevision } = view;
    const auth = await authorize(ctx, {
      kind: 'release',
      grantAlias,
      grantRevision,
      scope: {
        wishAlias: id,
        wishRevision: w.scopeRevision,
        pairAlias: w.pairAlias,
        pairRevision: w.pairRevision,
        aVersionRef: w.sourceVersionId,
        sessionRef: session,
        recipientLabel: 'Alex',
        purpose: 'moment_match',
        rights: 'playback',
      },
    });
    const check = () => {
      live(session);
      auth.recheck();
      if (approvedView(db, id, clock())?.grantAlias !== grantAlias) return deny();
    };
    return { check, auth, w, grantAlias, grantRevision, session };
  }
  const latest = new Map<string, symbol>();
  api.post('/wishes/:id/playback', alex, async (req, res) => {
    const action = parseAction(req.body),
      id = String(req.params.id),
      ticket = Symbol();
    if (!approvedView(db, id, clock())) return deny();
    latest.set(id, ticket);
    const { auth, w, grantAlias, grantRevision, session, check } = await access(String(req.params.id));
    requireIfMatch(req, tag(w));
    if (
      latest.get(id) !== ticket ||
      res.destroyed ||
      action.grantAlias !== grantAlias ||
      action.grantRevision !== grantRevision
    )
      return deny();
    atomic(db, () => {
      check();
      acceptPlay(db, session, action, clock(), auth.expires);
    });
    res.json({
      playId: action.playId,
      sequence: action.sequence,
      grantRevision,
      expiresAt: new Date(auth.expires).toISOString(),
      validForMs: auth.expires - clock(),
    });
  });
  api.get('/wishes/:id/media', alex, async (req, res) => {
    const { auth, grantAlias, grantRevision, session, check } = await access(String(req.params.id));
    const play = () => currentPlay(db, grantAlias, session, clock()),
      initial = play();
    if (!initial || initial.revision !== grantRevision) return deny();
    await serveCut(
      req,
      res,
      auth.bytes!,
      () => {
        check();
        if (play()?.play_id !== initial.play_id) return deny();
      },
      () => {
        if (db.isOpen)
          db.prepare(
            'UPDATE grants SET delivered_at=? WHERE alias=? AND delivered_at IS NULL AND revoked_at IS NULL',
          ).run(new Date(clock()).toISOString(), grantAlias);
      },
    );
  });
  api.get('/operations/:id', operationStatus(db));
  return api;
}
