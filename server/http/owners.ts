import { operationStatus } from './operations.js';
import { mountCollection } from './collection.js';
import type { ModelSetup } from '../agent/model.js';
import { mountSaves } from './saves.js';
import { mountGrants } from './grants.js';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { expireScopes, reconcileScope } from '../agent/close.js';
import type { SearchPeerClient } from '../agent/search.js';
import type { WishPeerClient } from '../agent/wishes.js';
import { mountCaptionRoutes } from './captions.js';
import { mountConsentRoutes, type ConsentPeerNotifier } from './consent.js';
import { ApiError } from './errors.js';
import { errorHandler, noStoreHeaders, strictJsonBody } from './middleware.js';
import { mountRecordingReadRoutes, mountRecordingUploadRoute } from './recordings.js';
import { mountReviewRoutesOnB } from './reviews.js';
import { createSessionHandlers } from './session.js';
import { mountWishRoutesOnA } from './wishes.js';
import type { HealthResponse } from '../../shared/contracts.js';

export interface OwnerAppOptions {
  role: 'a' | 'b';
  db: DatabaseSync;
  friendDb?: DatabaseSync | undefined;
  allowedOrigin: string;
  buildId: string;
  cookieName?: string;
  tokenPrefix?: string;
  mediaDir?: string | undefined;
  webDistDir?: string | undefined;
  clock?: (() => number) | undefined;
  consentPeer?: ConsentPeerNotifier | undefined;
  searchPeer?: SearchPeerClient | undefined;
  model?: ModelSetup | undefined;
  wishPeer?: WishPeerClient | undefined;
  inputFolderAlias?: string | undefined;
  outputFolderAlias?: string | undefined;
}

export function createOwnerApp(options: OwnerAppOptions): Express {
  const clock = options.clock ?? (() => Date.now());
  const mediaDir =
    options.mediaDir ?? path.join(path.dirname(options.db.location() ?? process.cwd()), 'media');

  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');
  app.use(noStoreHeaders);

  app.get('/health', (_req: Request, res: Response) => {
    const body: HealthResponse = { status: 'ok', role: options.role, buildId: options.buildId };
    res.status(200).json(body);
  });

  app.get('/ready', (_req: Request, res: Response) => {
    const body: HealthResponse = { status: 'ok', role: options.role, buildId: options.buildId };
    res.status(200).json(body);
  });

  const session = createSessionHandlers({
    db: options.db,
    role: options.role,
    allowedOrigin: options.allowedOrigin,
    ...(options.cookieName ? { cookieName: options.cookieName } : {}),
    clock,
  });

  // Mount streaming raw MP4 upload BEFORE strictJsonBody so bytes never buffer in memory.
  if (options.mediaDir && !options.tokenPrefix) {
    mountRecordingUploadRoute(app, {
      role: options.role,
      db: options.db,
      mediaDir: options.mediaDir,
      peer: options.consentPeer,
      clock,
      requireSession: session.requireSession,
      requireCsrf: session.requireCsrf,
    });
  }

  const api = express.Router();
  api.use(async (_req, _res, next) => {
    if (expireScopes(options.db, clock)) await reconcileScope(options.db, clock, options.consentPeer);
    next();
  });
  api.use(strictJsonBody({ maxBytes: 131_072 }));

  if (!options.tokenPrefix) api.post('/session', session.loginHandler);
  api.get('/session', session.requireSession, session.getSessionHandler);
  api.delete('/session', session.requireSession, session.requireCsrf, session.logoutHandler);

  mountSaves(api, {
    role: options.role,
    db: options.db,
    clock,
    peer: options.searchPeer,
    consentPeer: options.consentPeer,
    outputAlias: options.outputFolderAlias,
    requireSession: session.requireSession,
    requireCsrf: session.requireCsrf,
  });
  mountConsentRoutes(api, {
    friendDb: options.friendDb,
    role: options.role,
    db: options.db,
    clock,
    requireSession: session.requireSession,
    requireCsrf: session.requireCsrf,
    peer: options.consentPeer,
    model: options.model,
    box: options.searchPeer?.box,
    inputFolderAlias: options.inputFolderAlias,
    outputFolderAlias: options.outputFolderAlias,
  });

  if (!options.tokenPrefix)
    mountRecordingReadRoutes(api, {
      role: options.role,
      db: options.db,
      mediaDir: options.mediaDir ?? mediaDir,
      clock,
      requireSession: session.requireSession,
      requireCsrf: session.requireCsrf,
    });

  if (!options.tokenPrefix)
    mountCaptionRoutes(api, {
      role: options.role,
      db: options.db,
      clock,
      requireSession: session.requireSession,
      requireCsrf: session.requireCsrf,
    });

  if (options.role === 'a' && options.wishPeer) {
    mountWishRoutesOnA(api, {
      db: options.db,
      clock,
      requireSession: session.requireSession,
      requireCsrf: session.requireCsrf,
      peer: options.wishPeer,
      model: options.model,
      consentPeer: options.consentPeer,
    });
  }

  if (options.role === 'b') {
    const reviewOptions = {
      clock,
      peer: options.searchPeer,
      consentPeer: options.consentPeer,
      requireCsrf: session.requireCsrf,
      db: options.db,
      requireSession: session.requireSession,
    };
    if (options.searchPeer) mountCollection(api, { ...reviewOptions, peer: options.searchPeer });
    mountReviewRoutesOnB(api, reviewOptions);
    mountGrants(api, reviewOptions);
  }

  api.get('/operations/:id', session.requireSession, operationStatus(options.db));

  // Unimplemented later routes fail closed with 404 JSON — never fall back to static HTML.
  api.use((_req: Request, _res: Response, next: NextFunction) => {
    next(
      new ApiError('not_found', 'API endpoint not available.', 'Check your current role and feature status.'),
    );
  });

  app.use('/api', api);

  // Deny dotfiles, media paths and private paths explicitly before static serving.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const cleanPath = req.path;
    if (
      cleanPath.startsWith('/sample/api') ||
      cleanPath.startsWith('/media') ||
      cleanPath.startsWith('/private') ||
      cleanPath.split('/').some((seg) => seg.startsWith('.') && seg.length > 0)
    ) {
      next(new ApiError('not_found', 'Resource not found.', 'Use the application interface.'));
      return;
    }
    next();
  });

  if (options.webDistDir && fs.existsSync(options.webDistDir)) {
    const resolvedWeb = path.resolve(options.webDistDir);
    app.use(
      express.static(resolvedWeb, {
        dotfiles: 'deny',
        index: 'index.html',
        fallthrough: true,
        setHeaders: (res) => {
          res.setHeader('Cache-Control', 'private, no-store');
        },
      }),
    );

    // SPA navigation fallback strictly for non-API, non-asset GETs.
    app.get(/^\/(?!api\/|media\/|private\/|assets\/)[^.]*$/, (_req: Request, res: Response) => {
      const indexFile = path.join(resolvedWeb, 'index.html');
      if (!fs.existsSync(indexFile)) {
        res.status(404).end();
        return;
      }
      res.sendFile(indexFile);
    });
  }

  app.use((_req: Request, _res: Response, next: NextFunction) => {
    next(new ApiError('not_found', 'Resource not found.', 'Return to the home view.'));
  });

  app.use(errorHandler);
  return app;
}
