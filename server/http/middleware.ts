import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { MediaError } from '../media/limits.js';
import { ApiError } from './errors.js';

export function noStoreHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
}

export function strictJsonBody(options?: { maxBytes?: number }): RequestHandler {
  const maxBytes = options?.maxBytes ?? 65_536;
  return (req: Request, _res: Response, next: NextFunction) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'DELETE' || method === 'OPTIONS') {
      next();
      return;
    }
    const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
    const contentLengthHeader = req.headers['content-length'];
    const declaredLen = contentLengthHeader !== undefined ? Number(contentLengthHeader) : 0;

    if (contentType.split(';')[0]?.trim() !== 'application/json') {
      next(new ApiError('bad_request', 'Content-Type must be application/json.', 'Send a JSON request body.'));
      return;
    }
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
      next(new ApiError('payload_too_large', `Request exceeds ${maxBytes} bytes.`, 'Reduce request size and retry.'));
      return;
    }

    const chunks: Buffer[] = [];
    let total = 0;
    let exceeded = false;

    req.on('data', (chunk: Buffer) => {
      if (exceeded) return;
      total += chunk.length;
      if (total > maxBytes) {
        exceeded = true;
        req.resume();
        next(new ApiError('payload_too_large', `Request exceeds ${maxBytes} bytes.`, 'Reduce request size and retry.'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (exceeded) return;
      if (total === 0) {
        req.body = {};
        next();
        return;
      }
      try {
        req.body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
        next();
      } catch {
        next(new ApiError('bad_request', 'Request body is not valid JSON.', 'Fix JSON formatting and retry.'));
      }
    });

    req.on('error', () => {
      if (!exceeded) {
        next(new ApiError('bad_request', 'Request stream failed.', 'Retry the request.'));
      }
    });
  };
}

export function requireIfMatch(req: Request, currentRevision: string): void {
  const header = req.headers['if-match'];
  if (typeof header !== 'string' || !header.trim()) {
    throw new ApiError('conflict', 'Missing If-Match revision header.', 'Refresh the current record and retry.');
  }
  const normalized = header.trim().replace(/^W\//, '').replace(/^"|"$/g, '');
  if (normalized !== currentRevision) {
    throw new ApiError('conflict', 'This item changed since you loaded it.', 'Reload the latest state and retry.');
  }
}

export function requireIdempotency(options: {
  db: DatabaseSync;
  actorOf: (req: Request) => string;
  replay?: (body: Record<string, unknown>, res: Response) => void | Promise<void>;
  receipt?: (payload: unknown) => unknown;
  routeOf?: (req: Request) => string;
}): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const actor = options.actorOf(req);
    if (!actor) {
      // Defer to route authentication check without touching the idempotency table.
      next();
      return;
    }

    const idemKey = req.headers['idempotency-key'];
    if (typeof idemKey !== 'string' || !idemKey.trim() || idemKey.length > 128) {
      next(new ApiError('bad_request', 'Idempotency-Key header is required.', 'Supply a stable retry key and retry.'));
      return;
    }

    const route = options.routeOf?.(req) ?? `${req.method.toUpperCase()} ${req.path}`;
    const bodyHash = crypto.createHash('sha256').update(JSON.stringify(req.body ?? null)).digest('hex');

    const existing = options.db
      .prepare(
        'SELECT body_hash, status_code, response_json, completed_at FROM idempotency_keys WHERE actor = ? AND route = ? AND idem_key = ?',
      )
      .get(actor, route, idemKey) as
      | { body_hash: string; status_code: number | null; response_json: string | null; completed_at: string | null }
      | undefined;

    if (existing) {
      if (existing.body_hash !== bodyHash) {
        next(
          new ApiError(
            'conflict',
            'Idempotency-Key was already used with a different request body.',
            'Generate a new retry key for a new action.',
          ),
        );
        return;
      }
      if (existing.completed_at !== null && existing.status_code !== null) {
        res.status(existing.status_code);
        if (options.replay && existing.response_json !== null) {
          void Promise.resolve(options.replay(JSON.parse(existing.response_json) as Record<string, unknown>, res)).catch(next);
          return;
        }
        if (existing.response_json !== null) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(existing.response_json);
        } else {
          res.end();
        }
        return;
      }
      next(new ApiError('conflict', 'An identical request is already in progress.', 'Wait briefly before checking status.'));
      return;
    }

    const nowIso = new Date().toISOString();
    options.db
      .prepare(
        'INSERT INTO idempotency_keys (actor, route, idem_key, body_hash, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(actor, route, idemKey, bodyHash, nowIso);

    const origJson = res.json.bind(res);
    let recorded = false;

    res.json = (payload: unknown): Response => {
      if (!recorded && res.statusCode < 400) {
        recorded = true;
        const serialized = JSON.stringify(options.receipt ? options.receipt(payload) : payload);
        options.db
          .prepare(
            'UPDATE idempotency_keys SET status_code = ?, response_json = ?, completed_at = ? WHERE actor = ? AND route = ? AND idem_key = ?',
          )
          .run(res.statusCode, serialized, new Date().toISOString(), actor, route, idemKey);
      } else if (!recorded && res.statusCode >= 400) {
        recorded = true;
        options.db
          .prepare('DELETE FROM idempotency_keys WHERE actor = ? AND route = ? AND idem_key = ?')
          .run(actor, route, idemKey);
      }
      return origJson(payload);
    };

    // A lost response must not free a still-running write for a second execution.
    res.on('finish', () => {
      if (!recorded) {
        options.db
          .prepare('DELETE FROM idempotency_keys WHERE actor = ? AND route = ? AND idem_key = ? AND completed_at IS NULL')
          .run(actor, route, idemKey);
      }
    });

    next();
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  if (_req.method === 'HEAD') {
    res.removeHeader('ETag');
    res.removeHeader('Content-Range');
    res.removeHeader('Accept-Ranges');
    res.status(err instanceof ApiError ? err.status : 500).set('Content-Length', '0').end();
    return;
  }
  if (err instanceof ApiError) {
    res.status(err.status).json(err.toBody());
    return;
  }
  if (err instanceof MediaError) {
    const status =
      err.code === 'oversized_media' || err.code === 'output_limit_exceeded'
        ? 413
        : err.code === 'quiet_interval' || err.code === 'unsupported_media' || err.code === 'missing_audio' || err.code === 'missing_video'
          ? 422
          : 400;
    res.status(status).json({
      code: status === 413 ? 'payload_too_large' : status === 422 ? 'unprocessable_entity' : 'bad_request',
      message: err.message,
      action: err.action,
    });
    return;
  }
  res.status(500).json({
    code: 'service_unavailable',
    message: 'The service could not complete this request.',
    action: 'Retry shortly or inspect server diagnostics.',
  });
}
