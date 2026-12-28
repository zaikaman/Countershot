import { mountEnrollment } from '../agent/enroll.js';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Express, NextFunction, Request, RequestHandler, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { AnalysisWorkerError, getDefaultAnalysisWorkerPool } from '../media/analysis-worker.js';
import { loadThresholds } from '../media/compare.js';
import { EXTRACTOR_VERSION } from '../media/features.js';
import { project } from '../media/projection.js';
import { deleteQueryOnC, getQueryOnC, storeQueryOnC, type StoredLandmark } from '../store/features.js';
import { ApiError, assertExactKeys } from './errors.js';
import { isNonEmptyString } from '../../shared/contracts.js';

export const MAX_LANDMARKS = 4_096;

export function validAlias(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

export function validRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function validateScope(body: Record<string, unknown>) {
  const { pairAlias, wishAlias, pairRevision, wishRevision, attempt, lengthMs, instantMs, saved } = body;
  if (
    !validAlias(pairAlias) ||
    !validAlias(wishAlias) ||
    !validRevision(pairRevision) ||
    !validRevision(wishRevision) ||
    !validRevision(attempt) ||
    attempt > 3 ||
    !validRevision(lengthMs) ||
    typeof instantMs !== 'number' ||
    !Number.isSafeInteger(instantMs) ||
    instantMs < 0 ||
    instantMs >= lengthMs ||
    saved !== false
  ) {
    throw new ApiError('bad_request', 'Invalid one-time search scope.', 'Refresh the selection and try again.');
  }
  return { pairAlias, wishAlias, pairRevision, wishRevision, attempt, lengthMs, instantMs, saved };
}

function validateLandmarks(raw: unknown, maxTimeExclusive?: number): StoredLandmark[] {
  if (!Array.isArray(raw)) {
    throw new ApiError('bad_request', 'landmarks must be an array.', 'Send valid extracted landmarks.');
  }
  if (raw.length > MAX_LANDMARKS) {
    throw new ApiError('payload_too_large', `Too many landmarks (max ${MAX_LANDMARKS}).`, 'Reduce batch size.');
  }
  const out: StoredLandmark[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new ApiError('bad_request', 'Invalid landmark entry.', 'Send {hash, tMs} objects.');
    }
    const obj = item as Record<string, unknown>;
    assertExactKeys(obj, ['hash', 'tMs']);
    const hash = obj.hash;
    const tMs = obj.tMs;
    if (
      typeof hash !== 'number' ||
      !Number.isSafeInteger(hash) ||
      hash < 0 ||
      typeof tMs !== 'number' ||
      !Number.isSafeInteger(tMs) ||
      tMs < 0
    ) {
      throw new ApiError('bad_request', 'Landmark hash and tMs must be non-negative integers.', 'Re-extract features.');
    }
    if (maxTimeExclusive !== undefined && tMs >= maxTimeExclusive) {
      throw new ApiError(
        'bad_request',
        'Landmark lies outside the authorized selection interval.',
        'Clip query landmarks to [0, lengthMs).',
      );
    }
    out.push({ hash, tMs });
  }
  return out;
}

export function mountMatcherQueryRoutes(
  app: Express,
  auth: RequestHandler,
  db: DatabaseSync,
  clock: () => number,
): void {
  mountEnrollment(app, auth, db, clock, 'c');
  const purgeExpired = () => {
    for (const row of db
      .prepare('SELECT query_alias FROM matcher_queries WHERE expires_at <= ?')
      .all(new Date(clock()).toISOString())) {
      deleteQueryOnC(db, String(row.query_alias), clock());
    }
  };
  purgeExpired();
  app.put('/queries/:alias', auth, (req: Request, res: Response) => {
    const sender = res.locals.peerSender as string;
    if (sender !== 'a') {
      throw new ApiError('forbidden', 'Only requester A may write queries.', 'Use the permitted peer direction.');
    }
    const alias = String(req.params.alias ?? '').trim();
    if (!isNonEmptyString(alias, 128)) {
      throw new ApiError('bad_request', 'Invalid query alias.', 'Provide a valid opaque alias.');
    }

    purgeExpired();
    // Reject startMs, durationA, transcripts, filenames, raw media via strict allowlist.
    const body = assertExactKeys(req.body, [
      'pairAlias',
      'pairRevision',
      'wishAlias',
      'wishRevision',
      'saved',
      'attempt',
      'lengthMs',
      'instantMs',
      'extractorVersion',
      'expiry',
      'landmarks',
    ]);

    const { instantMs, ...scope } = validateScope(body);
    if (!validAlias(alias) || typeof body.expiry !== 'string') {
      throw new ApiError('bad_request', 'Invalid query alias or expiry.', 'Send the current query.');
    }
    if (body.extractorVersion !== EXTRACTOR_VERSION) {
      throw new ApiError('conflict', 'Unsupported extractor version.', 'Re-extract features with the active version.');
    }
    const expiry = String(body.expiry ?? '');
    if (!Number.isFinite(Date.parse(expiry)) || Date.parse(expiry) <= clock()) {
      throw new ApiError('gone', 'Query expiry has already passed.', 'Submit a fresh unexpired search.');
    }

    if (Date.parse(expiry) > clock() + 7 * 86_400_000) {
      throw new ApiError('bad_request', 'Query lifetime exceeds seven days.', 'Check the deadline.');
    }
    if (db.prepare('SELECT 1 FROM terminal_scopes WHERE scope_key = ?').get(`query:${alias}`)) {
      throw new ApiError('gone', 'Query is closed.', 'Start a fresh search.');
    }
    const input = {
      ...scope,
      queryAlias: alias,
      instantRelMs: instantMs,
      extractorVersion: EXTRACTOR_VERSION,
      landmarks: validateLandmarks(body.landmarks, scope.lengthMs),
      expiresAt: expiry,
    };
    const previous = getQueryOnC(db, alias);
    if (previous && !isDeepStrictEqual(previous, input)) {
      throw new ApiError('conflict', 'Query differs from the original request.', 'Use a fresh query alias.');
    }
    if (!previous) storeQueryOnC(db, clock(), input);

    // Return acknowledgment ONLY (never echo landmarks back).
    res.status(200).json({ acknowledged: true, queryAlias: alias, attempt: Number(body.attempt) });
  });

  app.delete('/queries/:alias', auth, (req: Request, res: Response) => {
    const alias = String(req.params.alias ?? '').trim();
    if (!isNonEmptyString(alias, 128)) {
      throw new ApiError('bad_request', 'Invalid query alias.', 'Provide a valid alias.');
    }
    deleteQueryOnC(db, alias, clock());
    res.status(204).end();
  });
}

export function mountMatcherCompareRoutes(
  app: Express,
  auth: RequestHandler,
  db: DatabaseSync,
  clock: () => number,
): void {
  app.post('/queries/:alias/features', auth, (req, res) => {
    if (res.locals.peerSender !== 'b')
      throw new ApiError('forbidden', 'Only the contributor can search.', 'Check the caller.');
    const body = assertExactKeys(req.body, [
      'pairAlias',
      'pairRevision',
      'wishAlias',
      'wishRevision',
      'attempt',
      'extractorVersion',
      'deadlineAt',
    ]);
    const q = getQueryOnC(db, String(req.params.alias));
    if (!q || Date.parse(q.expiresAt) <= clock())
      throw new ApiError('gone', 'Search expired.', 'Submit a new selection.');
    const stage = db.prepare('SELECT stage FROM enrollment WHERE wish=?').get(q.wishAlias)?.stage;
    if (
      q.expiresAt !== body.deadlineAt ||
      q.extractorVersion !== EXTRACTOR_VERSION ||
      q.extractorVersion !== body.extractorVersion ||
      q.attempt !== body.attempt ||
      q.pairAlias !== body.pairAlias ||
      q.pairRevision !== body.pairRevision ||
      q.wishAlias !== body.wishAlias ||
      q.wishRevision !== body.wishRevision ||
      (stage && (stage !== 'active' || !q.saved)) ||
      db
        .prepare('SELECT 1 FROM terminal_scopes WHERE scope_key IN (?,?,?)')
        .get('pair:' + q.pairAlias, 'wish:' + q.pairAlias + ':' + q.wishAlias, 'query:' + q.queryAlias)
    )
      throw new ApiError('conflict', 'Inactive search scope.', 'Refresh the request.');
    if (db.prepare('SELECT 1 FROM matcher_queries WHERE wish_alias=? AND attempt>?').get(q.wishAlias, q.attempt))
      throw new ApiError('conflict', 'Superseded search window.', 'Refresh the request.');
    const result = project(q.landmarks, 0, q.lengthMs);
    if (!result) throw new ApiError('unprocessable_entity', 'Insufficient sound.', 'Choose another interval.');
    res.set('Cache-Control', 'no-store').json(result);
  });
  app.post('/compare', auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sender = res.locals.peerSender as string;
      if (sender !== 'b') {
        throw new ApiError(
          'forbidden',
          'Only contributor B may submit comparisons.',
          'Use the permitted peer direction.',
        );
      }

      const body = assertExactKeys(req.body, [
        'queryAlias',
        'pairAlias',
        'pairRevision',
        'wishAlias',
        'wishRevision',
        'attempt',
        'extractorVersion',
        'comparisonRevision',
        'batchIndex',
        'batchTotal',
        'candidates',
      ]);

      const queryAlias = String(body.queryAlias ?? '').trim();
      const query = getQueryOnC(db, queryAlias);
      if (!query) {
        throw new ApiError('not_found', 'Active query was not found on matcher.', 'Re-send the current query from A.');
      }
      if (Date.parse(query.expiresAt) <= clock()) {
        deleteQueryOnC(db, queryAlias, clock());
        throw new ApiError('gone', 'Query expired.', 'Submit a new search.');
      }
      if (
        query.pairAlias !== body.pairAlias ||
        query.pairRevision !== body.pairRevision ||
        query.wishRevision !== body.wishRevision ||
        query.attempt !== body.attempt ||
        query.wishAlias !== body.wishAlias ||
        query.extractorVersion !== body.extractorVersion
      ) {
        throw new ApiError(
          'conflict',
          'Comparison request does not match active query scope.',
          'Refresh scope and retry.',
        );
      }

      const enrollment = db.prepare('SELECT stage FROM enrollment WHERE wish=?').get(query.wishAlias);
      if (enrollment && (enrollment.stage !== 'active' || !query.saved))
        throw new ApiError('conflict', 'Inactive query.', 'Confirm follow-up.');
      const { batchIndex, batchTotal } = body;
      if (typeof batchIndex !== 'number' || typeof batchTotal !== 'number') {
        throw new ApiError('bad_request', 'Invalid batch coordinates.', 'Send integer batch coordinates.');
      }
      if (
        !Number.isSafeInteger(batchIndex) ||
        !Number.isSafeInteger(batchTotal) ||
        batchTotal <= 0 ||
        batchIndex < 0 ||
        batchIndex >= batchTotal
      ) {
        throw new ApiError('bad_request', 'Invalid batch coordinates.', 'Supply 0 <= batchIndex < batchTotal.');
      }

      if (!Array.isArray(body.candidates) || !body.candidates.length || body.candidates.length > 10) {
        throw new ApiError('bad_request', 'candidates must be an array.', 'Send valid candidate batches.');
      }
      const candidates: Array<{ candidateAlias: string; landmarks: StoredLandmark[] }> = [];
      let count = 0;
      for (const entry of body.candidates) {
        const obj = assertExactKeys(entry, ['candidateAlias', 'landmarks']);
        if (!validAlias(obj.candidateAlias) || candidates.some((c) => c.candidateAlias === obj.candidateAlias)) {
          throw new ApiError('bad_request', 'Invalid candidateAlias.', 'Use opaque candidate aliases.');
        }
        const landmarks = validateLandmarks(obj.landmarks);
        count += landmarks.length;
        if (count > MAX_LANDMARKS) {
          throw new ApiError('payload_too_large', 'Too many landmarks in this batch.', 'Split the comparison.');
        }
        candidates.push({
          candidateAlias: obj.candidateAlias,
          landmarks,
        });
      }

      // Bind a page to its first payload without retaining B's feature data.
      const digest = createHash('sha256').update(JSON.stringify(candidates)).digest('hex');
      if (body.comparisonRevision !== undefined) {
        const generation = body.comparisonRevision;
        if (!validRevision(generation)) {
          throw new ApiError('bad_request', 'Invalid comparison revision.', 'Check the request.');
        }
        const changed = db
          .prepare(
            `SELECT 1 FROM rerank_pages WHERE query_alias = ? AND generation = ?
           AND (batch_total != ? OR (batch_index = ? AND digest != ?))`,
          )
          .get(queryAlias, generation, batchTotal, batchIndex, digest);
        if (changed) {
          throw new ApiError('conflict', 'A comparison page changed.', 'Restart the comparison.');
        }
        db.prepare('INSERT OR IGNORE INTO rerank_pages VALUES (?, ?, ?, ?, ?)').run(
          queryAlias,
          generation,
          batchIndex,
          batchTotal,
          digest,
        );
      } else {
        const previous = db
          .prepare('SELECT batch_total FROM matcher_pages WHERE query_alias = ? LIMIT 1')
          .get(queryAlias);
        if (previous && previous.batch_total !== batchTotal) {
          throw new ApiError('conflict', 'Batch count changed.', 'Restart the comparison.');
        }
        db.prepare('INSERT OR IGNORE INTO matcher_pages VALUES (?, ?, ?, ?)').run(
          queryAlias,
          batchIndex,
          batchTotal,
          digest,
        );
        const page = db
          .prepare('SELECT digest FROM matcher_pages WHERE query_alias = ? AND batch_index = ?')
          .get(queryAlias, batchIndex);
        if (page?.digest !== digest) {
          throw new ApiError('conflict', 'A comparison page changed.', 'Restart the comparison.');
        }
      }

      // Batches remain strictly transient inside the bounded worker pool and are discarded on exit.
      const thresholds = loadThresholds();
      const result = await getDefaultAnalysisWorkerPool().runCompare({
        kind: 'compare',
        queryLandmarks: query.landmarks,
        instantRelMs: query.instantRelMs,
        lengthMs: query.lengthMs,
        batchIndex,
        batchTotal,
        candidates,
        thresholds,
      });

      if (getQueryOnC(db, queryAlias)?.wishRevision !== query.wishRevision || Date.parse(query.expiresAt) <= clock()) {
        throw new ApiError('gone', 'Query closed during comparison.', 'Check the current request.');
      }
      res.status(200).json(result);
    } catch (err) {
      if (err instanceof AnalysisWorkerError && err.code === 'queue_full') {
        next(new ApiError('rate_limited', err.message, 'Retry shortly once current comparison finishes.'));
        return;
      }
      if (err instanceof AnalysisWorkerError) {
        next(new ApiError('service_unavailable', err.message, 'Retry comparison shortly.'));
        return;
      }
      next(err);
    }
  });

  app.delete('/queries/:alias', auth, (req: Request, res: Response) => {
    const alias = String(req.params.alias ?? '').trim();
    if (!isNonEmptyString(alias, 128)) {
      throw new ApiError('bad_request', 'Invalid query alias.', 'Provide a valid alias.');
    }
    deleteQueryOnC(db, alias, clock());
    res.status(204).end();
  });
}
