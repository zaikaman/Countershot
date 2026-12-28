import type { DatabaseSync } from 'node:sqlite';
import type { Request, RequestHandler, Response, Router } from 'express';
import { validateCaptionCues, type CaptionCue } from '../media/captions.js';
import { getCurrentRecordingById, type RecordingVersionRecord } from '../store/pairs.js';
import { ApiError, assertExactKeys } from './errors.js';
import { requireIfMatch } from './middleware.js';

export interface CaptionRouteOptions {
  role: 'a' | 'b';
  db: DatabaseSync;
  personalRecording?: (req: Request, id: string) => RecordingVersionRecord | null;
  clock: () => number;
  requireSession: RequestHandler;
  requireCsrf: RequestHandler;
}

export function mountCaptionRoutes(api: Router, options: CaptionRouteOptions): void {
  api.get('/recordings/:id/captions', options.requireSession, (req: Request, res: Response) => {
    const id = String(req.params.id ?? '').trim();
    const rec = options.personalRecording
      ? options.personalRecording(req, id)
      : getCurrentRecordingById(options.db, options.role, id);
    if (!rec) {
      throw new ApiError('not_found', 'Recording not found.', 'Refresh your library.');
    }
    const row = options.db
      .prepare('SELECT cue_revision, cues_json, updated_at FROM caption_tracks WHERE version_id = ?')
      .get(rec.versionId) as { cue_revision: number; cues_json: string; updated_at: string } | undefined;

    const cueRevision = row?.cue_revision ?? 0;
    const cues = row ? (JSON.parse(row.cues_json) as CaptionCue[]) : [];
    res.setHeader('ETag', `"${cueRevision}"`);
    res.status(200).json({
      recordingId: rec.recordingId,
      versionId: rec.versionId,
      cueRevision,
      cues,
      updatedAt: row?.updated_at ?? null,
    });
  });

  api.put(
    '/recordings/:id/captions',
    options.requireSession,
    options.requireCsrf,
    (req: Request, res: Response) => {
      const id = String(req.params.id ?? '').trim();
      const rec = options.personalRecording
        ? options.personalRecording(req, id)
        : getCurrentRecordingById(options.db, options.role, id);
      if (!rec) {
        throw new ApiError('not_found', 'Recording not found.', 'Refresh your library.');
      }

      const body = assertExactKeys(req.body, ['versionId', 'cues']);
      if (body.versionId !== rec.versionId) {
        throw new ApiError(
          'conflict',
          'Recording version changed since captions were opened.',
          'Reload the recording captions before saving.',
        );
      }

      const currentRow = options.db
        .prepare('SELECT cue_revision FROM caption_tracks WHERE version_id = ?')
        .get(rec.versionId) as { cue_revision: number } | undefined;
      const currentRev = currentRow?.cue_revision ?? 0;
      requireIfMatch(req, String(currentRev));

      const validated = validateCaptionCues(body.cues, rec.durationMs);
      if (!validated.ok) {
        throw new ApiError(
          validated.code,
          validated.message,
          'Adjust caption text and timestamps to stay within the recording duration.',
        );
      }

      const nextRev = currentRev + 1;
      const nowIso = new Date(options.clock()).toISOString();
      options.db
        .prepare(
          `INSERT INTO caption_tracks (version_id, cue_revision, cues_json, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(version_id) DO UPDATE SET
             cue_revision = excluded.cue_revision,
             cues_json = excluded.cues_json,
             updated_at = excluded.updated_at`,
        )
        .run(rec.versionId, nextRev, JSON.stringify(validated.cues), nowIso);

      res.setHeader('ETag', `"${nextRev}"`);
      res.status(200).json({
        recordingId: rec.recordingId,
        versionId: rec.versionId,
        cueRevision: nextRev,
        cues: validated.cues,
        updatedAt: nowIso,
      });
    },
  );
}
