import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { getReceiptForCaller, type PeerService } from '../store/events.js';
import { ApiError } from './errors.js';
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
  app.use(noStoreHeaders);
  app.use(strictJsonBody({ maxBytes: 524_288 }));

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
      next(new ApiError('unauthorized', 'Service credential is required.', 'Configure the directional peer credential.'));
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      next(new ApiError('unauthorized', 'Empty service credential.', 'Configure the directional peer credential.'));
      return;
    }

    let matchedSender: PeerService | null = null;
    for (const [sender, secret] of Object.entries(options.acceptedSecrets) as Array<[PeerService, string | undefined]>) {
      if (secret && timingSafeMatch(token, secret)) {
        matchedSender = sender;
        break;
      }
    }

    if (!matchedSender) {
      const wrongDirection = (options.knownOtherSecrets ?? []).some((s) => s && timingSafeMatch(token, s));
      if (wrongDirection) {
        next(new ApiError('forbidden', 'Service credential is not permitted for this listener.', 'Use the matching directional grant.'));
        return;
      }
      next(new ApiError('unauthorized', 'Invalid service credential.', 'Verify service credentials and retry.'));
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
            found.status === 'ignored_stale' || found.status === 'ignored_terminal' ? found.status : 'applied',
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
    next(new ApiError('not_found', 'Endpoint not available on this listener.', 'Check the documented peer contract.'));
  });

  app.use(errorHandler);
  return app;
}
