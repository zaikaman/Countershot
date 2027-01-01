import crypto from 'node:crypto';
import { stageMedia, keepMedia, eraseMedia } from '../store/cloud.js';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { closeScope, reconcileScope, type ScopePeer } from '../agent/close.js';
import { liveSession } from '../consent/authorize.js';
import { atomic } from '../store/database.js';
import { streamImportMp4 } from '../media/import.js';
import { MediaError } from '../media/limits.js';
import {
  getCurrentRecordingById,
  listOwnerRecordings,
  registerRecordingVersion,
  type RecordingVersionRecord,
} from '../store/pairs.js';
import { isNonEmptyString } from '../../shared/contracts.js';
import { ApiError } from './errors.js';
import { requireIfMatch } from './middleware.js';
import { retireWindows } from '../store/windows.js';

export interface RecordingsRouteOptions {
  role: 'a' | 'b';
  db: DatabaseSync;
  mediaDir: string;
  peer?: ScopePeer | undefined;
  clock: () => number;
  requireSession: RequestHandler;
  requireCsrf: RequestHandler;
}

export function uploadLabel(req: Request, header: string): string {
  const raw = String(req.headers[header] ?? '');
  if (req.headers['x-label-encoding'] !== 'percent-utf8') return raw.trim();
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    throw new ApiError(
      'bad_request',
      'Invalid label encoding.',
      'Check the recording and collection labels.',
    );
  }
}

export function serializeRecording(rec: RecordingVersionRecord) {
  return {
    recordingId: rec.recordingId,
    versionId: rec.versionId,
    collectionAlias: rec.collectionAlias,
    perspectiveLabel: rec.perspectiveLabel,
    byteSize: rec.byteSize,
    sha256: rec.sha256,
    durationMs: rec.durationMs,
    displayWidth: rec.displayWidth,
    displayHeight: rec.displayHeight,
    rotationDeg: rec.rotationDeg,
    createdAt: rec.createdAt,
  };
}

function pipeOriginal(stream: fs.ReadStream, res: Response) {
  stream.on('error', () => res.destroy());
  res.once('close', () => stream.destroy());
  stream.pipe(res);
}

function sendDeniedHead(
  res: Response,
  status: number,
  body: { code: string; message: string; action: string },
): void {
  res.setHeader('Content-Length', '0');
  res.removeHeader('Accept-Ranges');
  res.removeHeader('Content-Range');
  if (res.req.method === 'HEAD') {
    res.status(status).end();
    return;
  }
  res.status(status).json(body);
}

export function parseSingleByteRange(
  header: string,
  totalSize: number,
): { start: number; end: number } | 'invalid' {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return 'invalid';
  const startRaw = m[1] ?? '';
  const endRaw = m[2] ?? '';
  if (!startRaw && !endRaw) return 'invalid';
  if (!startRaw) {
    const suffix = Number(endRaw);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return 'invalid';
    const start = Math.max(0, totalSize - suffix);
    return { start, end: totalSize - 1 };
  }
  const start = Number(startRaw);
  const end = endRaw ? Number(endRaw) : totalSize - 1;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    start >= totalSize ||
    end < start
  ) {
    return 'invalid';
  }
  return { start, end: Math.min(end, totalSize - 1) };
}

/**
 * Mounts POST /api/recordings directly on the Express app BEFORE strictJsonBody so raw video/mp4
 * streams straight to disk without buffering in memory.
 */
export function mountRecordingUploadRoute(
  app: import('express').Express,
  options: RecordingsRouteOptions,
): void {
  app.post(
    '/api/recordings',
    options.requireSession,
    options.requireCsrf,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const sess = req.countershotSession!;
        const idemKey = req.headers['idempotency-key'];
        if (typeof idemKey !== 'string' || !idemKey.trim() || idemKey.length > 128) {
          throw new ApiError(
            'bad_request',
            'Idempotency-Key header is required.',
            'Supply a retry key and try again.',
          );
        }

        const collectionAlias = uploadLabel(req, 'x-collection-alias');
        if (!isNonEmptyString(collectionAlias, 64)) {
          throw new ApiError(
            'bad_request',
            'x-collection-alias header is required.',
            'Choose the target collection before adding a recording.',
          );
        }

        if (
          options.db
            .prepare('SELECT 1 FROM box_bindings JOIN pairs ON pair=pair_alias WHERE b_collection_alias=?')
            .get(collectionAlias)
        ) {
          throw new ApiError(
            'forbidden',
            'This collection is managed in Box.',
            'Add recordings to the selected folder.',
          );
        }
        const perspectiveLabelRaw = uploadLabel(req, 'x-perspective-label');
        const perspectiveLabel = (
          perspectiveLabelRaw || (options.role === 'a' ? "Alex's camera" : 'Contributor camera')
        ).slice(0, 80);

        const replaceRecordingIdRaw = req.headers['x-recording-id'];
        const replaceRecordingId =
          typeof replaceRecordingIdRaw === 'string' && replaceRecordingIdRaw.trim()
            ? replaceRecordingIdRaw.trim()
            : null;

        const routeKey = 'POST /api/recordings';
        // Leave space for SQLite, private previews and concurrent uploads on the shared volume.
        const disk = fs.statfsSync(path.dirname(options.mediaDir));
        if (disk.bavail * disk.bsize < 512 * 1024 * 1024)
          throw new ApiError(
            'service_unavailable',
            'Storage is almost full.',
            'Remove unused recordings or contact the server operator.',
          );
        let imported;
        try {
          imported = await streamImportMp4(req, { mediaDir: options.mediaDir });
        } catch (err) {
          if (err instanceof MediaError) {
            if (err.code === 'oversized_media') {
              throw new ApiError('payload_too_large', err.message, err.action);
            }
            throw new ApiError('unprocessable_entity', err.message, err.action);
          }
          throw err;
        }

        const { db, role, clock } = options;
        const fingerprint = crypto
          .createHash('sha256')
          .update(
            JSON.stringify([
              imported.sha256,
              collectionAlias,
              perspectiveLabel,
              replaceRecordingId,
              req.headers['if-match'] ?? null,
            ]),
          )
          .digest('hex');
        let result;
        try {
          await stageMedia(imported.finalPath);
          result = atomic(db, () => {
            // The session may have ended while uploading or probing the file.
            if (!liveSession(db, sess.tokenHash, clock())) {
              throw new ApiError(
                'unauthorized',
                'Your session ended during the upload.',
                'Sign in again and retry.',
              );
            }
            const prior = db
              .prepare(
                'SELECT body_hash, response_json, resource_ref FROM idempotency_keys WHERE actor = ? AND route = ? AND idem_key = ?',
              )
              .get(sess.ownerId, routeKey, idemKey);
            if (prior) {
              if (
                prior.body_hash !== fingerprint ||
                !db
                  .prepare(
                    'SELECT 1 FROM recording_versions WHERE version_id = ? AND owner_role = ? AND is_current = 1',
                  )
                  .get(String(prior.resource_ref), role)
              ) {
                throw new ApiError(
                  'conflict',
                  'The upload or recording has changed.',
                  'Refresh your library before retrying.',
                );
              }
              return {
                replay: true,
                serialized: String(prior.response_json),
                versionId: String(prior.resource_ref),
              };
            }

            if (replaceRecordingId) {
              const current = getCurrentRecordingById(db, role, replaceRecordingId);
              if (!current) throw new ApiError('not_found', 'Recording not found.', 'Refresh your library.');
              requireIfMatch(req, current.versionId);
              if (current.collectionAlias !== collectionAlias) {
                throw new ApiError(
                  'conflict',
                  'Collection changed.',
                  'Replace this recording in its original collection.',
                );
              }
              retireRecording(db, role, current, clock);
            }
            const recordingId = replaceRecordingId ?? `rec-${crypto.randomUUID()}`;
            if (role === 'b')
              db.prepare(
                "UPDATE search_generations SET state='preparing',verified_at=NULL,corpus=-1 WHERE collection=? AND retired_at IS NULL",
              ).run(collectionAlias);
            keepMedia(db, imported.finalPath);
            const rec = registerRecordingVersion(options.db, options.clock(), {
              recordingId,
              collectionAlias,
              ownerRole: options.role,
              perspectiveLabel,
              byteSize: imported.byteSize,
              sha256: imported.sha256,
              durationMs: imported.probe.durationMs,
              width: imported.probe.width,
              height: imported.probe.height,
              displayWidth: imported.probe.displayWidth,
              displayHeight: imported.probe.displayHeight,
              rotationDeg: imported.probe.rotationDeg,
              videoStartMs: imported.probe.videoStartMs,
              audioStartMs: imported.probe.audioStartMs,
              privatePath: imported.finalPath,
            });

            const payload = serializeRecording(rec);
            const serialized = JSON.stringify(payload);
            const nowIso = new Date(options.clock()).toISOString();
            options.db
              .prepare(
                `INSERT INTO idempotency_keys (actor, route, idem_key, body_hash, status_code, response_json, resource_ref, created_at, completed_at)
                 VALUES (?, ?, ?, ?, 201, ?, ?, ?, ?)`,
              )
              .run(sess.ownerId, routeKey, idemKey, fingerprint, serialized, rec.versionId, nowIso);
            return { replay: false, serialized, versionId: rec.versionId };
          });
        } catch (error) {
          eraseMedia(db, imported.finalPath);
          throw error;
        }
        if (result.replay) eraseMedia(db, imported.finalPath);
        if (replaceRecordingId) await reconcileScope(db, clock, options.peer);
        res.setHeader('ETag', `"${result.versionId}"`);
        res.status(201).setHeader('Content-Type', 'application/json; charset=utf-8').end(result.serialized);
      } catch (err) {
        next(err);
      }
    },
  );
}

export function mountRecordingReadRoutes(api: Router, options: RecordingsRouteOptions): void {
  api.get('/recordings', options.requireSession, (_req: Request, res: Response) => {
    const items = listOwnerRecordings(options.db, options.role)
      .filter((r) => !r.recordingId.startsWith('import-'))
      .map(serializeRecording);
    res.status(200).json({ items });
  });

  const handleMedia = (req: Request, res: Response) => {
    const id = String(req.params.id ?? '').trim();
    const rec = getCurrentRecordingById(options.db, options.role, id);
    sendOriginal(req, res, rec, options.mediaDir);
  };

  api.head('/recordings/:id/media', options.requireSession, handleMedia);
  api.get('/recordings/:id/media', options.requireSession, handleMedia);
}

export function retireRecording(
  db: DatabaseSync,
  role: 'a' | 'b',
  current: RecordingVersionRecord,
  clock: () => number,
) {
  const collectionAlias = current.collectionAlias;
  const affected =
    role === 'a'
      ? db
          .prepare(
            "SELECT wish_id AS id, pair_alias, pair_revision FROM wishes WHERE source_version_id = ? AND state != 'closed'",
          )
          .all(current.versionId)
      : db
          .prepare(
            `SELECT i.wish_alias AS id, i.pair_alias, i.pair_revision FROM wish_instructions i
        JOIN reviews r ON i.wish_alias = r.wish_alias WHERE r.version_id = ? AND r.state IN ('pending','approved')`,
          )
          .all(current.versionId);
  for (const row of affected) {
    closeScope(db, clock, {
      sender: role,
      audience: role === 'a' ? 'b' : 'a',
      pairAlias: String(row.pair_alias),
      pairRevision: Number(row.pair_revision),
      wishAlias: String(row.id),
      cause: 'superseded',
    });
  }
  if (role === 'b') {
    const g = db
      .prepare('SELECT pair FROM search_generations WHERE collection=? AND retired_at IS NULL')
      .get(collectionAlias);
    if (g) retireWindows(db, clock, String(g.pair), current.versionId);
  }
  db.prepare('DELETE FROM local_feature_index WHERE version_id = ?').run(current.versionId);
}

export function sendOriginal(
  req: Request,
  res: Response,
  rec: RecordingVersionRecord | null,
  mediaDir: string,
) {
  if (
    !rec ||
    (req.query.version !== undefined && req.query.version !== rec.versionId) ||
    !rec.privatePath ||
    !fs.existsSync(rec.privatePath)
  ) {
    sendDeniedHead(res, 404, {
      code: 'not_found',
      message: 'Recording not found.',
      action: 'Check your recordings library.',
    });
    return;
  }

  const resolvedBase = path.resolve(mediaDir);
  const resolvedFile = path.resolve(rec.privatePath);
  if (!resolvedFile.startsWith(resolvedBase + path.sep) && resolvedFile !== resolvedBase) {
    sendDeniedHead(res, 404, {
      code: 'not_found',
      message: 'Recording not found.',
      action: 'Check your recordings library.',
    });
    return;
  }

  const stat = fs.statSync(resolvedFile);
  const totalSize = stat.size;
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('ETag', `"${rec.versionId}"`);

  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const parsed = parseSingleByteRange(rangeHeader, totalSize);
    if (parsed === 'invalid') {
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.status(416).end();
      return;
    }
    const chunkLen = parsed.end - parsed.start + 1;
    res.setHeader('Content-Range', `bytes ${parsed.start}-${parsed.end}/${totalSize}`);
    res.setHeader('Content-Length', String(chunkLen));
    res.status(206);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    pipeOriginal(fs.createReadStream(resolvedFile, { start: parsed.start, end: parsed.end }), res);
    return;
  }

  res.setHeader('Content-Length', String(totalSize));
  res.status(200);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  pipeOriginal(fs.createReadStream(resolvedFile), res);
}
