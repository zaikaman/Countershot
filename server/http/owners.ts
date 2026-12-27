import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { ApiError } from './errors.js';
import { errorHandler, noStoreHeaders, strictJsonBody } from './middleware.js';
import { createSessionHandlers } from './session.js';
import type { HealthResponse, OperationStatus } from '../../shared/contracts.js';

export interface OwnerAppOptions {
  role: 'a' | 'b';
  db: DatabaseSync;
  allowedOrigin: string;
  buildId: string;
  webDistDir?: string | undefined;
  clock?: (() => number) | undefined;
}

export function createOwnerApp(options: OwnerAppOptions): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(noStoreHeaders);

  app.get('/health', (_req: Request, res: Response) => {
    const body: HealthResponse = { status: 'ok', role: options.role, buildId: options.buildId };
    res.status(200).json(body);
  });

  app.get('/ready', (_req: Request, res: Response) => {
    const body: HealthResponse = { status: 'ok', role: options.role, buildId: options.buildId };
    res.status(200).json(body);
  });

  const api = express.Router();
  api.use(strictJsonBody({ maxBytes: 131_072 }));

  const session = createSessionHandlers({
    db: options.db,
    role: options.role,
    allowedOrigin: options.allowedOrigin,
    ...(options.clock ? { clock: options.clock } : {}),
  });

  api.post('/session', session.loginHandler);
  api.get('/session', session.requireSession, session.getSessionHandler);
  api.delete('/session', session.requireSession, session.requireCsrf, session.logoutHandler);

  api.get('/operations/:id', session.requireSession, (req: Request, res: Response) => {
    const sess = req.countershotSession!;
    const opId = String(req.params.id ?? '').trim();
    const row = options.db
      .prepare(
        `SELECT operation_id, owner_id, session_hash, resource_id, revision, state, retry_after_ms, result_json, error_json
         FROM operations
         WHERE operation_id = ?`,
      )
      .get(opId) as
      | {
          operation_id: string;
          owner_id: string | null;
          session_hash: string | null;
          resource_id: string;
          revision: number;
          state: OperationStatus['state'];
          retry_after_ms: number;
          result_json: string | null;
          error_json: string | null;
        }
      | undefined;

    if (!row || row.owner_id !== sess.ownerId || (row.session_hash !== null && row.session_hash !== sess.tokenHash)) {
      throw new ApiError('not_found', 'Operation not found.', 'Check your active tasks list.');
    }

    const parsedError = row.error_json ? (JSON.parse(row.error_json) as NonNullable<OperationStatus['error']>) : undefined;
    const body: OperationStatus = {
      operationId: row.operation_id,
      resourceId: row.resource_id,
      revision: row.revision,
      state: row.state,
      retryAfterMs: row.retry_after_ms,
      ...(row.result_json ? { result: JSON.parse(row.result_json) as Record<string, unknown> } : {}),
      ...(parsedError ? { error: parsedError } : {}),
    };
    res.setHeader('ETag', `"${row.revision}"`);
    res.status(200).json(body);
  });

  // Unimplemented later routes fail closed with 404 JSON — never fall back to static HTML.
  api.use((_req: Request, _res: Response, next: NextFunction) => {
    next(new ApiError('not_found', 'API endpoint not available.', 'Check your current role and feature status.'));
  });

  app.use('/api', api);

  // Deny dotfiles, media paths and private paths explicitly before static serving.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const cleanPath = req.path;
    if (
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
