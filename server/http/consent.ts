import { verifyBox, type BoxSource } from '../integrations/box.js';
import type { ModelSetup } from '../agent/model.js';
import { plannerConsentId } from '../agent/planner.js';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { closeScope, reconcileScope, type ScopePeer } from '../agent/close.js';
import { atomic } from '../store/database.js';
import { reserveGeneration } from '../store/windows.js';
import { commitWithOutboxEvent } from '../store/events.js';
import {
  allowBothWays,
  allowsBothWays,
  DEFAULT_PAIR_LIFETIME_MS,
  DISCLOSURE_VERSION,
  getCurrentPair,
  getPairByAlias,
  recordLocalPairConsent,
  verifyAndConsumeInvitation,
  type PairRecord,
} from '../store/pairs.js';
import { isNonEmptyString } from '../../shared/contracts.js';
import { ApiError, assertExactKeys } from './errors.js';
import { requireIdempotency, requireIfMatch } from './middleware.js';

export type ConsentPeerNotifier = ScopePeer;

export interface ConsentRouteOptions {
  role: 'a' | 'b';
  db: DatabaseSync;
  friendDb?: DatabaseSync | undefined;
  clock: () => number;
  requireSession: RequestHandler;
  requireCsrf: RequestHandler;
  box?: BoxSource | undefined;
  model?: ModelSetup | undefined;
  peer?: ConsentPeerNotifier | undefined;
  inputFolderAlias?: string | undefined;
  outputFolderAlias?: string | undefined;
}

function serializePair(
  pair: PairRecord | null,
  role: 'a' | 'b',
  db: DatabaseSync,
  now: number,
  friendDb?: DatabaseSync,
) {
  if (!pair) {
    return { status: 'unpaired' as const };
  }
  const due =
    role === 'b'
      ? db
          .prepare(
            "SELECT MIN(due_at) due FROM cleanup_obligations WHERE target_ref LIKE 'windows:%' AND status!='verified'",
          )
          .get()?.due
      : null;
  return {
    ...(friendDb
      ? {
          twoWay: allowsBothWays(db, pair.pairAlias)
            ? allowsBothWays(friendDb, pair.pairAlias)
              ? 'enabled'
              : 'waiting'
            : 'off',
        }
      : {}),
    pairAlias: pair.pairAlias,
    scopeRevision: pair.scopeRevision,
    status: pair.status,
    purpose: pair.purpose,
    disclosureVersion: pair.disclosureVersion,
    ...(role === 'b'
      ? {
          searchRemoval: due ? (Date.parse(String(due)) <= now ? 'overdue' : 'pending') : null,
          boxSelected: !!db.prepare('SELECT 1 FROM box_bindings WHERE pair=?').get(pair.pairAlias),
        }
      : {}),
    collectionAlias: role === 'a' ? pair.aCollectionAlias : pair.bCollectionAlias,
    selfConsentedAt: role === 'a' ? pair.aConsentedAt : pair.bConsentedAt,
    partnerConsentedAt: role === 'a' ? pair.bConsentedAt : pair.aConsentedAt,
    featureProcessingConsent: pair.featureProcessingConsent,
    expiresAt: pair.expiresAt,
    withdrawnAt: pair.withdrawnAt,
    updatedAt: pair.updatedAt,
  };
}

export function mountConsentRoutes(api: Router, options: ConsentRouteOptions): void {
  api.get('/consent', options.requireSession, (_req: Request, res: Response) => {
    const base = {
      role: options.role,
      disclosureVersion: DISCLOSURE_VERSION,
      purpose: 'moment_match',
      providerAccessNotice:
        options.role === 'b'
          ? 'Only your chosen collection is searched. Operators with server access may see private data.'
          : 'Jo receives your question and the length and timing of your selection. The matcher receives sound patterns without recordings or captions. Operators with server access may see private data.',
      featureProcessingNotice:
        'Pinecone receives random IDs and patterns that can reveal similar sounds. Recordings and questions stay out of Pinecone. Alex’s pattern is used only for each search. Jo’s patterns stay searchable for up to seven days.',
      withdrawalNotice:
        'Disconnecting stops access. We aim to remove patterns within 15 minutes. Pinecone’s backup retention is unknown. Jo approves any video sharing separately.',
      maxLifetimeDays: Math.round(DEFAULT_PAIR_LIFETIME_MS / 86_400_000),
    };
    if (options.role === 'b') {
      res.status(200).json({
        ...base,
        modelMode: options.model?.mode ?? 'policy',
        modelProvider: plannerConsentId(options.model?.provider),
        boxAvailable: !!options.box,
        inputFolderAlias: options.inputFolderAlias ?? 'countershot-input',
        outputFolderAlias: options.outputFolderAlias ?? 'countershot-output-private',
      });
      return;
    }
    res
      .status(200)
      .json({
        ...base,
        modelMode: options.model?.mode ?? 'policy',
        modelProvider: plannerConsentId(options.model?.provider),
      });
  });

  api.get('/pairs/current', options.requireSession, async (_req: Request, res: Response) => {
    await reconcileScope(options.db, options.clock, options.peer);
    const pair = getCurrentPair(options.db, options.clock());
    if (pair) {
      res.setHeader('ETag', `"${pair.scopeRevision}"`);
    }
    res.status(200).json(serializePair(pair, options.role, options.db, options.clock(), options.friendDb));
  });

  api.post(
    '/pairs',
    options.requireSession,
    options.requireCsrf,
    requireIdempotency({
      db: options.db,
      actorOf: (req) => req.countershotSession?.ownerId ?? '',
      replay: (body, res) => {
        const pair = getPairByAlias(options.db, String(body.pairAlias));
        if (!pair) throw new ApiError('not_found', 'Pairing not found.', 'Refresh pairing details.');
        res.setHeader('ETag', `"${pair.scopeRevision}"`);
        res.json(serializePair(pair, options.role, options.db, options.clock(), options.friendDb));
      },
    }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = assertExactKeys(req.body, [
          'invitation',
          'collectionAlias',
          'searchDisclosureVersion',
          'featureProcessingConsent',
          ...(options.friendDb ? ['twoWay'] : []),
        ]);
        if (!isNonEmptyString(body.invitation, 128) || !isNonEmptyString(body.collectionAlias, 64)) {
          throw new ApiError(
            'bad_request',
            'Invitation and collection name are required.',
            'Enter your invitation code and choose a collection.',
          );
        }
        if (body.searchDisclosureVersion !== DISCLOSURE_VERSION) {
          throw new ApiError(
            'conflict',
            'Consent disclosure version is out of date.',
            'Reload the page to review the current disclosure before agreeing.',
          );
        }
        if (body.featureProcessingConsent !== true) {
          throw new ApiError(
            'bad_request',
            'Sound pattern comparison consent is required to connect.',
            'Review and check the permission box before agreeing.',
          );
        }

        const invitation = body.invitation.trim();
        const collectionAlias = body.collectionAlias.trim();
        const source =
          options.role === 'b' && collectionAlias === (options.inputFolderAlias ?? 'countershot-input')
            ? options.box
            : undefined;
        if (
          options.role === 'b' &&
          (collectionAlias === options.outputFolderAlias ||
            collectionAlias === 'countershot-output-private' ||
            (!source && collectionAlias === (options.inputFolderAlias ?? 'countershot-input')))
        )
          throw new ApiError(
            'conflict',
            'Folder unavailable.',
            'Choose the configured input or your local library.',
          );
        if (source) {
          try {
            await verifyBox(source);
          } catch {
            throw new ApiError(
              'service_unavailable',
              'Box access could not be confirmed.',
              'Ask the operator to reconnect the selected account.',
            );
          }
        }
        const nowMs = options.clock();
        const pair = atomic(options.db, () => {
          const check = verifyAndConsumeInvitation(options.db, nowMs, invitation, options.role);
          if (!check.ok) {
            throw new ApiError(
              check.code,
              check.message,
              check.code === 'conflict'
                ? 'Request a fresh invitation if you need to pair again.'
                : 'Check that you entered the right invitation for your account.',
            );
          }

          const pair = recordLocalPairConsent(options.db, nowMs, {
            role: options.role,
            pairAlias: check.pairAlias,
            collectionAlias,
            disclosureVersion: DISCLOSURE_VERSION,
            expiresAtIso: check.expiresAt,
          });

          if (options.friendDb && body.twoWay === true) allowBothWays(options.db, pair.pairAlias);
          if (options.role === 'b') {
            try {
              reserveGeneration(options.db, pair.pairAlias, pair.scopeRevision, collectionAlias);
            } catch {
              throw new ApiError(
                'service_unavailable',
                'Sound search is unavailable.',
                'Ask the operator to check the search configuration.',
              );
            }
          }
          if (source)
            options.db
              .prepare('INSERT INTO box_bindings VALUES(?,?,?,?)')
              .run(pair.pairAlias, source.account, source.folder, source.base);
          commitWithOutboxEvent(options.db, options.clock, () => {}, {
            eventId: `evt-pair-${crypto.randomUUID()}`,
            operationId: `op-pair-${crypto.randomUUID()}`,
            sender: options.role,
            audience: options.role === 'a' ? 'b' : 'a',
            pairAlias: pair.pairAlias,
            pairRevision: pair.scopeRevision,
            resourceRevision: pair.scopeRevision,
            kind: 'pair.accepted',
            expiry: pair.expiresAt,
            payload: {
              disclosureVersion: DISCLOSURE_VERSION,
              expiresAt: pair.expiresAt,
            },
          });

          return pair;
        });
        await reconcileScope(options.db, options.clock, options.peer);

        res.setHeader('ETag', `"${pair.scopeRevision}"`);
        res
          .status(201)
          .json(serializePair(pair, options.role, options.db, options.clock(), options.friendDb));
      } catch (err) {
        next(err);
      }
    },
  );

  api.delete(
    '/pairs/:pair',
    options.requireSession,
    options.requireCsrf,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const pairAlias = String(req.params.pair ?? '').trim();
        const existing = getPairByAlias(options.db, pairAlias);
        if (!existing) {
          throw new ApiError('not_found', 'Pairing not found.', 'Refresh your pairing status.');
        }
        requireIfMatch(req, String(existing.scopeRevision));

        const partner: 'a' | 'b' = options.role === 'a' ? 'b' : 'a';
        closeScope(options.db, options.clock, {
          sender: options.role,
          audience: partner,
          pairAlias: existing.pairAlias,
          pairRevision: existing.scopeRevision,
          cause: 'withdrawn',
        });

        await reconcileScope(options.db, options.clock, options.peer);
        res.status(204).end();
      } catch (err) {
        next(err);
      }
    },
  );
}
