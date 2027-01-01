import fs from 'node:fs';
import path from 'node:path';
import { writableStore, keepMedia, eraseMedia, stageMedia } from './store/cloud.js';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import express, { type Request } from 'express';
import type { LocalCluster } from './local-cluster.js';
import { atomic } from './store/database.js';
import {
  allowsBothWays,
  getCurrentPair,
  getRecordingVersion,
  listOwnerRecordings,
  type RecordingVersionRecord,
} from './store/pairs.js';
import { digest, unauth } from './workspace-accounts.js';
import { syncLibrary, syncReciprocal } from './reciprocal.js';
import { retireRecording, sendOriginal, serializeRecording, uploadLabel } from './http/recordings.js';
import { mountCaptionRoutes } from './http/captions.js';
import { ApiError, assertExactKeys } from './http/errors.js';
import { requireIfMatch, strictJsonBody } from './http/middleware.js';
import { streamImportMp4, type StreamImportResult } from './media/import.js';
import { MediaError } from './media/limits.js';

type Role = 'a' | 'b';
type Entry = RecordingVersionRecord & { friends: string[]; revision: number };
const missing = () => new ApiError('not_found', 'Video not found.', 'Refresh your library.');
const limit = 128 * 1024 * 1024;
const full = () =>
  new ApiError('payload_too_large', 'Your library holds up to 128 MiB.', 'Delete an unused recording first.');
const serialize = (video: Entry) => ({
  ...serializeRecording(video),
  ...(video.visualOnly ? { visualOnly: true } : {}),
  friends: video.friends,
  revision: video.revision,
});

export function personalLibrary(root: string, db: DatabaseSync, reconcile: (id: string) => Promise<void>,
  paused = (_user: string) => new Set<string>()) {
  const media = (user: string) => path.join(root, 'library', digest(user));
  // One atomic import. After this point the old role stores are projections
  // only. Never import a projection as an upload on a subsequent restart.
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='personal_videos'").get())
    atomic(db, () => {
      db.exec(`CREATE TABLE personal_videos(
        version_id TEXT PRIMARY KEY, recording_id TEXT UNIQUE NOT NULL, username TEXT NOT NULL REFERENCES accounts(username),
        metadata TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, upload_key TEXT, fingerprint TEXT, UNIQUE(username,upload_key));
        CREATE INDEX personal_owner ON personal_videos(username);
        CREATE TABLE video_access(
          version_id TEXT NOT NULL REFERENCES personal_videos(version_id) ON DELETE CASCADE,
          workspace TEXT NOT NULL, PRIMARY KEY(version_id,workspace));
        CREATE TABLE caption_tracks(
          version_id TEXT PRIMARY KEY REFERENCES personal_videos(version_id) ON DELETE CASCADE,
          cue_revision INTEGER NOT NULL, cues_json TEXT NOT NULL, updated_at TEXT NOT NULL);`);
      for (const m of db.prepare('SELECT * FROM members').all()) {
        const role = m.role as Role;
        const dir = path.join(root, String(m.workspace), role);
        const filename = path.join(dir, 'store.sqlite');
        if (!fs.existsSync(filename)) continue;
        const store = new DatabaseSync(filename, { readOnly: true });
        try {
          const pair = getCurrentPair(store, Date.now());
          const previousCollection = role === 'a' ? pair?.aCollectionAlias : pair?.bCollectionAlias;
          const searchable =
            pair?.featureProcessingConsent && (role === 'b' || allowsBothWays(store, pair.pairAlias));
          for (const rec of listOwnerRecordings(store, role)) {
            if (
              !rec.recordingId.startsWith('rec-') ||
              path.dirname(path.resolve(rec.privatePath)) !== path.resolve(dir, 'media')
            )
              continue;
            db.prepare(
              'INSERT INTO personal_videos(version_id,recording_id,username,metadata) VALUES(?,?,?,?)',
            ).run(rec.versionId, rec.recordingId, m.username!, JSON.stringify(rec));
            if (
              searchable &&
              previousCollection === rec.collectionAlias &&
              db.prepare('SELECT 1 FROM members WHERE workspace=? AND role<>?').get(m.workspace!, role)
            )
              db.prepare('INSERT INTO video_access VALUES(?,?)').run(rec.versionId, m.workspace!);
            const track = store.prepare('SELECT * FROM caption_tracks WHERE version_id=?').get(rec.versionId);
            if (track)
              db.prepare('INSERT INTO caption_tracks VALUES(?,?,?,?)').run(
                rec.versionId,
                track.cue_revision!,
                track.cues_json!,
                track.updated_at!,
              );
          }
        } finally {
          store.close();
        }
      }
    });

  function videos(user: string, id?: string): Entry[] {
    return db
      .prepare(
        `SELECT metadata,revision,
      (SELECT json_group_array(workspace) FROM video_access WHERE version_id=v.version_id) AS friends
      FROM personal_videos v WHERE username=? AND (? IS NULL OR recording_id=?) ORDER BY rowid DESC`,
      )
      .all(user, id ?? null, id ?? null)
      .map((row) => ({
        ...(JSON.parse(String(row.metadata)) as RecordingVersionRecord),
        friends: JSON.parse(String(row.friends)) as string[],
        revision: Number(row.revision),
      }));
  }
  function records(space: string, role: Role, reverse: boolean) {
    const owner = reverse ? (role === 'a' ? 'b' : 'a') : role;
    const m = db.prepare('SELECT username FROM members WHERE workspace=? AND role=?').get(space, owner);
    // A may use any personal video as the source of their own question.
    // Only opted-in recordings may enter B's searchable collection.
    return m ? videos(String(m.username)).filter((v) => !v.visualOnly && (role === 'a' || v.friends.includes(space))) : [];
  }
  function sync(space: string, cluster: LocalCluster, reverse?: LocalCluster) {
    if (reverse) return syncReciprocal(cluster, reverse, (role) => records(space, role, true));
    for (const role of ['a', 'b'] as const) {
      const target = cluster.stores[role].db;
      const pair = getCurrentPair(target, Date.now());
      if (pair?.status !== 'active') continue;
      const collection = role === 'a' ? pair.aCollectionAlias : pair.bCollectionAlias;
      if (collection)
        atomic(target, () => syncLibrary(records(space, role, false), target, role, collection));
    }
    return true;
  }
  function validate(user: string, choices: unknown): string[] {
    if (
      !Array.isArray(choices) ||
      choices.length > Number(db.prepare('SELECT count(*) n FROM members WHERE username=?').get(user)!.n) ||
      !choices.every(
        (id) =>
          typeof id === 'string' &&
          db
            .prepare(
              `SELECT 1 FROM members mine JOIN members other USING(workspace)
          WHERE mine.username=? AND mine.workspace=? AND other.role<>mine.role`,
            )
            .get(user, id),
      )
    )
      throw new ApiError('bad_request', 'Choose friends from your account.', 'Refresh the friend list.');
    return [...new Set<string>(choices)].sort();
  }
  function setAccess(version: string, spaces: string[]) {
    db.prepare('DELETE FROM video_access WHERE version_id=?').run(version);
    for (const id of spaces) db.prepare('INSERT INTO video_access VALUES(?,?)').run(version, id);
  }
  function directory(user: string, rec: RecordingVersionRecord) {
    const dir = path.dirname(path.resolve(rec.privatePath));
    if (!/^rec-[a-f0-9-]+\.mp4$/.test(path.basename(rec.privatePath))) throw missing();
    if (dir === media(user)) return dir;
    const legacy = db.prepare('SELECT workspace,role FROM members WHERE username=?').all(user);
    if (!legacy.some((m) => dir === path.resolve(root, String(m.workspace), String(m.role), 'media')))
      throw missing();
    return dir;
  }
  // Retire even idle stores synchronously so a rapid re-grant cannot revive an
  // old approval. This does not open any peer listeners or duplicate media.
  function retire(user: string, rec: Entry, removeFrom: string[], deleting = false) {
    const affected = new Set<string>();
    for (const m of db.prepare('SELECT workspace,role FROM members WHERE username=?').all(user)) {
      const id = String(m.workspace);
      if (!deleting && !removeFrom.includes(id)) continue;
      for (const role of (deleting ? ['a', 'b'] : ['b']) as Role[]) {
        const key = m.role === role ? id : path.join(id, 'reverse');
        const file = path.join(root, key, role, 'store.sqlite');
        if (!fs.existsSync(file)) continue;
        const store = writableStore(file);
        try {
          atomic(store, () => {
            const current = getRecordingVersion(store, rec.versionId);
            if (!current) return;
            retireRecording(store, role, current, Date.now);
            store.prepare('DELETE FROM recording_versions WHERE version_id=?').run(rec.versionId);
            affected.add(key);
          });
        } finally {
          store.close();
        }
      }
    }
    return affected;
  }
  function owner(req: Request) {
    const session = req.countershotSession;
    if (!session) throw unauth();
    const identity = db
      .prepare('SELECT username FROM access_tokens WHERE token=? AND expiry>?')
      .get(session.tokenHash, Date.now());
    if (
      !identity ||
      identity.username !== session.username ||
      Date.parse(session.idleExpiresAt) <= Date.now()
    )
      throw unauth();
    return session.username;
  }
  function lookup(req: Request, id: string) {
    const user = owner(req);
    const rec = videos(user, id)[0];
    return rec && !paused(user).has(rec.versionId) ? rec : null;
  }
  function checkSize(user: string, size: number) {
    if (videos(user).reduce((sum, v) => sum + v.byteSize, size) > limit) throw full();
  }
  function insert(
    user: string,
    uploaded: StreamImportResult,
    perspectiveLabel: string,
    key: string | null,
    fingerprint: string | null,
    friends: string[],
  ) {
    checkSize(user, uploaded.byteSize);
    keepMedia(db, uploaded.finalPath);
    const p = uploaded.probe;
    const rec: RecordingVersionRecord & { captureMs?: number } = {
      ...(p.captureMs !== undefined ? { captureMs: p.captureMs } : {}),
      ...(!p.hasAudio ? { visualOnly: true as const } : {}),
      recordingId: 'rec-' + randomUUID(),
      versionId: 'ver-' + randomUUID(),
      perspectiveLabel,
      ownerRole: 'a',
      collectionAlias: 'personal',
      sha256: uploaded.sha256,
      byteSize: uploaded.byteSize,
      privatePath: uploaded.finalPath,
      createdAt: new Date().toISOString(),
      isCurrent: true,
      supersededAt: null,
      durationMs: p.durationMs,
      width: p.width,
      height: p.height,
      displayWidth: p.displayWidth,
      displayHeight: p.displayHeight,
      rotationDeg: p.rotationDeg,
      videoStartMs: p.videoStartMs,
      audioStartMs: p.audioStartMs,
    };
    db.prepare(
      'INSERT INTO personal_videos(version_id,recording_id,username,metadata,upload_key,fingerprint) VALUES(?,?,?,?,?,?)',
    ).run(rec.versionId, rec.recordingId, user, JSON.stringify(rec), key, fingerprint);
    if (p.hasAudio) setAccess(rec.versionId, friends);
    return rec;
  }
  const router = express.Router();
  // Only the signed-in owner sees the import source. Keep Box IDs and folder
  // metadata out of personal recording metadata and partner projections.
  function boxVersions(user: string) {
    const imported = new Set<string>();
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='box_imports'").get())
      for (const row of db.prepare('SELECT local FROM box_imports WHERE username=? AND local IS NOT NULL').all(user))
        imported.add(String(row.local));
    return imported;
  }
  router.get('/recordings', (req, res) => {
    const user = owner(req);
    const imported = boxVersions(user);
    const blocked = paused(user);
    res.json({ items: videos(user).filter(v => !blocked.has(v.versionId)).map(v => ({
      ...serialize(v), ...(imported.has(v.versionId) ? { fromBox: true } : {}),
    })) });
  });
  router.get('/recordings/:id/media', (req, res) => {
    const rec = lookup(req, req.params.id);
    sendOriginal(req, res, rec, rec ? directory(owner(req), rec) : media(owner(req)));
  });
  router.post('/recordings', async (req, res) => {
    const user = owner(req);
    const key = req.get('idempotency-key');
    if (!key || key.length > 128 || req.get('x-recording-id'))
      throw new ApiError('bad_request', 'Invalid upload.', 'Choose a video and try again.');
    const friends = validate(user, req.get('x-request-friends')?.split(',').filter(Boolean) ?? []);
    const perspectiveLabel = (uploadLabel(req, 'x-perspective-label') || 'My camera').slice(0, 80);
    let uploaded;
    try {
      uploaded = await streamImportMp4(req, { mediaDir: media(user), allowSilentLibraryVideo: true });
    } catch (err) {
      if (err instanceof MediaError)
        throw new ApiError(
          err.code === 'oversized_media' ? 'payload_too_large' : 'unprocessable_entity',
          err.message,
          err.action,
        );
      throw err;
    }
    let saved = false;
    try {
      await stageMedia(uploaded.finalPath);
      owner(req);
      const fingerprint = digest(JSON.stringify([uploaded.sha256, perspectiveLabel, friends]));
      const prior = db
        .prepare('SELECT recording_id,fingerprint FROM personal_videos WHERE username=? AND upload_key=?')
        .get(user, key);
      if (prior) {
        if (prior.fingerprint !== fingerprint)
          throw new ApiError('conflict', 'Upload changed.', 'Try again.');
        return res.status(201).json(serialize(videos(user, String(prior.recording_id))[0]!));
      }
      if (videos(user).some((video) => video.sha256 === uploaded.sha256))
        throw new ApiError(
          'conflict',
          'This video is already in your library.',
          'Choose who can request clips on the existing video.',
        );
      const rec = atomic(db, () => insert(user, uploaded, perspectiveLabel, key, fingerprint, friends));
      saved = true;
      res.setHeader('ETag', '"' + rec.versionId + '"');
      return res.status(201).json(serialize({ ...rec, friends: rec.visualOnly ? [] : friends, revision: 1 }));
    } finally {
      if (!saved) eraseMedia(db, uploaded.finalPath);
    }
  });
  router.use(strictJsonBody({ maxBytes: 131072 }));
  router.put('/recordings/:id/access', async (req, res) => {
    const user = owner(req),
      rec = lookup(req, req.params.id);
    if (!rec) throw missing();
    requireIfMatch(req, rec.versionId + ':' + rec.revision);
    const friends = validate(user, assertExactKeys(req.body, ['friends']).friends);
    if (rec.visualOnly && friends.length)
      throw new ApiError('bad_request', 'This video has no sound track.', 'Keep it in your private library.');
    const affected = atomic(db, () => {
      const keys = retire(
        user,
        rec,
        rec.friends.filter((id) => !friends.includes(id)),
      );
      setAccess(rec.versionId, friends);
      db.prepare('UPDATE personal_videos SET revision=revision+1 WHERE version_id=?').run(rec.versionId);
      return keys;
    });
    for (const key of affected) await reconcile(key);
    res.json({
      ...serialize({ ...rec, revision: rec.revision + 1, friends }),
      ...(boxVersions(user).has(rec.versionId) ? { fromBox: true } : {}),
    });
  });
  router.delete('/recordings/:id', async (req, res) => {
    const user = owner(req),
      rec = lookup(req, req.params.id);
    if (!rec) throw missing();
    requireIfMatch(req, rec.versionId);
    directory(user, rec);
    const affected = atomic(db, () => {
      const keys = retire(user, rec, [], true);
      db.prepare('DELETE FROM personal_videos WHERE version_id=?').run(rec.versionId);
      eraseMedia(db, rec.privatePath);
      return keys;
    });
    for (const key of affected) await reconcile(key);
    res.status(204).end();
  });
  // The workspace gateway authenticates the whole router before parsing any body.
  mountCaptionRoutes(router, {
    db,
    role: 'a',
    personalRecording: lookup,
    clock: Date.now,
    requireSession: (_req, _res, next) => next(),
    requireCsrf: (_req, _res, next) => next(),
  });
  function addBox(user: string, uploaded: StreamImportResult, label: string) {
    const existing = videos(user).find((v) => v.sha256 === uploaded.sha256);
    if (existing) return { id: existing.versionId, duplicate: true };
    return { id: insert(user, uploaded, label, null, null, []).versionId, duplicate: false };
  }
  async function removeBox(user: string, version: string, retireDuplicates: () => void) {
    const rec = videos(user).find((v) => v.versionId === version);
    if (!rec) return;
    directory(user, rec);
    const affected = atomic(db, () => {
      const keys = retire(user, rec, [], true);
      retireDuplicates();
      db.prepare('DELETE FROM personal_videos WHERE username=? AND version_id=?').run(user, rec.versionId);
      eraseMedia(db, rec.privatePath);
      return keys;
    });
    for (const key of affected) await reconcile(key);
  }
  return { router, sync, checkSize, media, addBox, removeBox, boxVersions };
}
