import { atomic } from './store/database.js';
import { stageMedia, keepMedia, eraseMedia } from './store/cloud.js';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Request, Response } from 'express';
import type { MomentShare } from '../shared/group.js';
import { commonWindow } from '../shared/playback.js';
import { readInbox, snapshot } from './inbox.js';
import { approvedView, grant } from './store/grants.js';
import {
  allowsBothWays,
  getCurrentPair,
  recordingIsIntact,
  type RecordingVersionRecord,
} from './store/pairs.js';
import { getWishOnA } from './store/wishes.js';
import { validateLocalAuthorization, deny } from './consent/authorize.js';
import { ApiError, assertExactKeys } from './http/errors.js';
import { parseAction, serveCut } from './http/grants.js';
import { pictureBounds, renderCut } from './media/cut.js';
import { verifyCut } from './media/verify-cut.js';
import { RENDER_MAX_BYTES } from './media/limits.js';
import type { accountDirectory } from './workspace-accounts.js';

type Camera = {
  user: string;
  start: number;
  link?: {
    space: string;
    wish: string;
    alias: string;
    revision: number;
    origin: number;
    end: number;
    digest: string;
  };
};
type RecordData = {
  id: string;
  owner: string;
  version: string;
  instant: number;
  createdAt: string;
  expiry: string;
  durationMs: number;
  cameras: Camera[];
  people: MomentShare['people'];
  status: MomentShare['status'];
};
type FileInfo = { file: string; hash: string; width: number; height: number };
const stale = () =>
  new ApiError(
    'conflict',
    'The available angles changed.',
    'Refresh your inbox and review the moment again.',
  );
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex');

export function groupSharing(
  root: string,
  db: DatabaseSync,
  spaces: ReturnType<typeof accountDirectory>['spaces'],
  room: () => void,
) {
  const dir = path.join(root, 'shared-moments');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  atomic(db, () => db.exec(`CREATE TABLE IF NOT EXISTS moment_groups(
 id TEXT PRIMARY KEY,owner TEXT NOT NULL,version TEXT NOT NULL,instant INTEGER NOT NULL,data TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS group_owner ON moment_groups(owner,version,instant);
 CREATE TABLE IF NOT EXISTS moment_audience(
 username TEXT NOT NULL,group_id TEXT NOT NULL REFERENCES moment_groups(id) ON DELETE CASCADE,PRIMARY KEY(username,group_id));
 CREATE TABLE IF NOT EXISTS moment_previews(
 id TEXT NOT NULL REFERENCES moment_groups(id) ON DELETE CASCADE,camera INTEGER NOT NULL,file TEXT NOT NULL,digest TEXT NOT NULL,PRIMARY KEY(id,camera));`));
  const rendering = new Set<string>();
  const active = new Set<Promise<void>>();
  const leases = new Map<string, number>();
  const save = (g: RecordData) =>
    db.prepare('UPDATE moment_groups SET data=? WHERE id=?').run(JSON.stringify(g), g.id);
  const files = (id: string) =>
    db.prepare('SELECT camera,file,digest FROM moment_previews WHERE id=?').all(id);
  function remove(g: RecordData) {
    g.status = 'ended';
    save(g);
    for (const row of files(g.id)) {
      try {
        eraseMedia(db, path.join(dir, String(row.file)));
        db.prepare('DELETE FROM moment_previews WHERE id=? AND camera=?').run(g.id, row.camera!);
      } catch {
        /* maintenance retries after any open file closes */
      }
    }
  }
  function source(user: string, version: string) {
    const row = db
      .prepare('SELECT metadata FROM personal_videos WHERE username=? AND version_id=?')
      .get(user, version);
    if (!row) return deny();
    const rec = JSON.parse(String(row.metadata)) as RecordingVersionRecord;
    if (rec.visualOnly) return deny();
    return rec;
  }
  // Revalidate both local stores, including the original consent for reverse searches.
  // The private grant is a prerequisite. It never gives another user group access.
  function inspect(g: RecordData, camera: Camera): FileInfo {
    const link = camera.link;
    if (!link) {
      const rec = source(g.owner, g.version);
      return { file: rec.privatePath, hash: rec.sha256, width: rec.displayWidth, height: rec.displayHeight };
    }
    const seat = db
      .prepare('SELECT role FROM members WHERE workspace=? AND username=?')
      .get(link.space, g.owner);
    if (
      !seat ||
      !db
        .prepare('SELECT 1 FROM members WHERE workspace=? AND username=? AND role<>?')
        .get(link.space, camera.user, seat.role!)
    )
      return deny();
    const folder = path.join(root, link.space);
    const reverse = seat.role === 'b';
    let input: FileInfo | undefined;
    snapshot(folder, (a, b) => {
      const left = getCurrentPair(a, Date.now()),
        right = getCurrentPair(b, Date.now());
      if (
        left?.status !== 'active' ||
        right?.status !== 'active' ||
        !left.featureProcessingConsent ||
        !right.featureProcessingConsent ||
        left.pairAlias !== right.pairAlias ||
        (reverse && (!allowsBothWays(a, left.pairAlias) || !allowsBothWays(b, left.pairAlias)))
      )
        return deny();
      const check = (ask: DatabaseSync, reply: DatabaseSync) => {
        const w = getWishOnA(ask, link.wish),
          v = approvedView(ask, link.wish, Date.now()),
          cut = grant(reply, link.alias);
        if (
          !w ||
          !v ||
          !cut ||
          w.pairAlias !== left.pairAlias ||
          w.sourceVersionId !== g.version ||
          w.selectedMs !== g.instant ||
          v.grantAlias !== link.alias ||
          v.grantRevision !== link.revision ||
          v.excerptOriginA !== link.origin ||
          v.endA !== link.end ||
          cut.digest !== link.digest ||
          !db
            .prepare('SELECT 1 FROM video_access WHERE workspace=? AND version_id=?')
            .get(link.space, cut.terms.versionId)
        )
          return deny();
        const checked = validateLocalAuthorization(
          { db: reply, clock: Date.now },
          {
            kind: 'release',
            grantAlias: link.alias,
            grantRevision: link.revision,
            scope: {
              wishAlias: w.wishId,
              wishRevision: w.scopeRevision,
              pairAlias: w.pairAlias,
              pairRevision: w.pairRevision,
              aVersionRef: g.version,
              recipientLabel: 'Alex',
              purpose: 'moment_match',
              rights: 'playback',
              sessionRef: g.id,
            },
          },
        );
        const rec = source(camera.user, checked.source.versionId);
        if (
          rec.sha256 !== checked.source.sha256 ||
          checked.instruction.queryAlias !== w.queryAlias ||
          camera.start + link.origin < v.startA ||
          camera.start + g.durationMs > cut.terms.durationMs
        )
          return deny();
        input = { file: cut.file_path, hash: cut.digest, width: rec.displayWidth, height: rec.displayHeight };
      };
      if (reverse) snapshot(path.join(folder, 'reverse'), check);
      else check(a, b);
    });
    return input ?? deny();
  }
  function validate(g: RecordData) {
    if (g.status === 'ended') return;
    try {
      if (
        Date.parse(g.expiry) <= Date.now() ||
        (g.status === 'draft' && Date.parse(g.createdAt) + 3600000 < Date.now())
      )
        return remove(g);
      for (const c of g.cameras) inspect(g, c);
    } catch (e) {
      if (e instanceof ApiError) remove(g);
      else throw e;
    }
  }
  function load(id: string, user: string) {
    const row = db
      .prepare('SELECT data FROM moment_groups JOIN moment_audience ON group_id=id WHERE id=? AND username=?')
      .get(id, user);
    if (!row) return deny();
    const g = JSON.parse(String(row.data)) as RecordData;
    if (g.status === 'draft' && user !== g.owner) return deny();
    validate(g);
    return g;
  }
  function info(g: RecordData, user: string): MomentShare {
    return {
      id: g.id,
      me: user,
      owner: g.owner,
      people: g.people,
      cameras: g.cameras.map((c) => c.user),
      durationMs: g.durationMs,
      selectedMs: g.instant - g.cameras[0]!.start,
      createdAt: g.createdAt,
      expiry: g.expiry,
      status: g.status,
      ...(user === g.owner ? { mine: { version: g.version, instant: g.instant } } : {}),
    };
  }
  function list(user: string) {
    const out: MomentShare[] = [];
    for (const r of db
      .prepare(
        'SELECT data FROM moment_groups JOIN moment_audience ON group_id=id WHERE username=? ORDER BY moment_groups.rowid DESC',
      )
      .all(user)) {
      const g = JSON.parse(String(r.data)) as RecordData;
      if (g.status === 'draft' && g.owner !== user) continue;
      validate(g);
      if (g.status !== 'ended' || g.people[0]!.approved) out.push(info(g, user));
    }
    return out;
  }
  function sweep() {
    for (const [key, until] of leases) if (until <= Date.now()) leases.delete(key);
    for (const row of db.prepare('SELECT data FROM moment_groups').all()) {
      const g = JSON.parse(String(row.data)) as RecordData;
      try {
        validate(g);
        if (g.status === 'ended') {
          remove(g);
          if (!files(g.id).length && (!g.people[0]!.approved || Date.parse(g.expiry) <= Date.now()))
            db.prepare('DELETE FROM moment_groups WHERE id=?').run(g.id);
        }
      } catch {
        /* fail closed on reads and retry maintenance */
      }
    }
  }
  // Discard private renders left unfinished by a restart.
  const referenced = new Set(
    db
      .prepare('SELECT file FROM moment_previews')
      .all()
      .map((r) => String(r.file)),
  );
  for (const file of fs.readdirSync(dir))
    if (/^[a-f0-9-]{36}\.mp4$/.test(file) && !referenced.has(file))
      eraseMedia(db, path.join(dir, file));

  async function create(user: string, body: unknown, auth: () => void) {
    const { version, instant, grants } = assertExactKeys(body, ['version', 'instant', 'grants']);
    if (
      typeof version !== 'string' ||
      typeof instant !== 'number' ||
      !Number.isSafeInteger(instant) ||
      !Array.isArray(grants) ||
      !grants.length ||
      grants.some((x) => typeof x !== 'string')
    )
      throw stale();
    const rec = source(user, version);
    const inbox = readInbox(root, db, spaces(user));
    const replies = inbox.wishes.filter(
      (w) => w.sourceVersionId === version && w.selectedMs === instant && w.release,
    );
    if (
      replies.length !== grants.length ||
      inbox.unavailable.length ||
      replies.some((w) => !grants.includes(w.release!.grantAlias))
    )
      throw stale();
    const views = replies.map((r) => r.release!);
    const overlap = commonWindow(views);
    room();
    if (!(await recordingIsIntact(rec))) return deny();
    const { startMs, endMs } = await pictureBounds(
      rec.privatePath,
      overlap.startA,
      overlap.endA,
      AbortSignal.timeout(30000),
    );
    auth();
    const existing = list(user).find(
      (g) => g.mine?.version === version && g.mine.instant === instant && g.status !== 'ended',
    );
    if (existing) {
      const previous = load(existing.id, user);
      if (
        previous.status !== 'draft' ||
        (previous.cameras.length === grants.length + 1 &&
          previous.cameras.slice(1).every((c) => grants.includes(c.link!.alias)))
      )
        return previous;
      // An unsent preview is replaceable. A sent invitation always retains
      // its original audience and approvals, even as new replies arrive.
      remove(previous);
    }
    const g: RecordData = {
      id: randomUUID(),
      owner: user,
      version,
      instant,
      status: 'draft',
      createdAt: new Date().toISOString(),
      expiry: views.map((v) => v.expiry).sort()[0]!,
      durationMs: endMs - startMs,
      cameras: [{ user, start: startMs }],
      people: [],
    };
    for (const r of replies) {
      const v = r.release!;
      const space = r.friend.id;
      const member = spaces(user).find((s) => s.id === space);
      if (!member?.handle || member.handle !== r.friend.handle) throw stale();
      // Approved cuts are verified 25 fps media. Round inward so even the first
      // and last frame of a group clip stay inside its owner's approved window.
      const start = Math.ceil((startMs - v.excerptOriginA) / 40) * 40;
      g.durationMs = Math.min(g.durationMs, 40 * Math.floor((overlap.endA - v.excerptOriginA - start) / 40));
      let fingerprint = '';
      snapshot(path.join(root, space, member.role === 'a' ? '.' : 'reverse'), (_, b) => {
        fingerprint = grant(b, v.grantAlias)?.digest ?? '';
      });
      g.cameras.push({
        user: member.handle,
        start,
        link: {
          space,
          wish: r.wishId,
          alias: v.grantAlias,
          revision: v.grantRevision,
          origin: v.excerptOriginA,
          end: v.endA,
          digest: fingerprint,
        },
      });
    }
    if (g.durationMs < 40 || instant < startMs || instant >= startMs + g.durationMs)
      throw new ApiError(
        'conflict',
        'The shared cuts are too short.',
        'Ask for a longer clip around this moment.',
      );
    for (const c of g.cameras) {
      inspect(g, c);
      if (!g.people.some((p) => p.handle === c.user)) {
        const name = db.prepare('SELECT name FROM accounts WHERE username=?').get(c.user)?.name;
        if (!name) return deny();
        g.people.push({ handle: c.user, name: String(name), approved: false });
      }
    }
    db.prepare('INSERT INTO moment_groups VALUES(?,?,?,?,?)').run(
      g.id,
      user,
      version,
      instant,
      JSON.stringify(g),
    );
    db.prepare('INSERT INTO moment_audience VALUES(?,?)').run(user, g.id);
    return g;
  }

  async function prepare(g: RecordData, user: string, auth: () => void) {
    const key = g.id + ':' + user;
    if (rendering.has(key)) throw stale();
    rendering.add(key);
    try {
      for (const [i, c] of g.cameras.entries()) {
        if (c.user !== user || files(g.id).some((r) => Number(r.camera) === i)) continue;
        room();
        const input = inspect(g, c);
        const file = randomUUID() + '.mp4',
          dest = path.join(dir, file);
        const signal = AbortSignal.timeout(60000);
        try {
          if (hash(await fs.promises.readFile(input.file)) !== input.hash) return deny();
          await renderCut(input.file, dest, c.start, c.start + g.durationMs, signal);
          const result = await verifyCut(
            dest,
            g.durationMs,
            input.width,
            input.height,
            signal,
            input.file,
            c.start,
          );
          await stageMedia(dest);
          auth();
          if (load(g.id, user).status === 'ended') return deny();
          atomic(db, () => {
            keepMedia(db, dest);
            db.prepare('INSERT INTO moment_previews VALUES(?,?,?,?)').run(g.id, i, file, result.digest);
          });
        } catch (err) {
          eraseMedia(db, dest);
          if (err instanceof ApiError) throw err;
          console.error('Group preview failed', err instanceof Error ? err.name : 'error');
          throw new ApiError(
            'service_unavailable',
            'Couldn’t verify this clip.',
            'Try preparing your preview again.',
          );
        }
      }
    } finally {
      rendering.delete(key);
    }
  }

  async function handle(req: Request, res: Response, user: string, auth: () => void) {
    auth();
    const session = req.countershotSession!.tokenHash;
    if (req.method === 'POST' && req.path === '/api/moments') {
      const g = await create(user, req.body, auth);
      if (g.status === 'draft') await prepare(g, user, auth);
      res.json(info(load(g.id, user), user));
      return;
    }
    const m =
      /^\/api\/moments\/([a-f0-9-]{36})\/(prepare|approve|stop|[0-9]+\/(?:preview|playback|media))$/.exec(
        req.path,
      );
    if (!m) return deny();
    const g = load(m[1]!, user),
      action = m[2]!;
    if (g.status === 'ended') return deny();
    const me = g.people.find((p) => p.handle === user);
    if (!me) return deny();
    if (req.method === 'POST' && !action.includes('/')) {
      assertExactKeys(req.body, []);
      if (action === 'stop') {
        remove(g);
        res.json(info(g, user));
        return;
      }
      if (me.approved || g.status === 'ready') throw stale();
      if (action === 'prepare') {
        await prepare(g, user, auth);
        res.json(info(load(g.id, user), user));
        return;
      }
      if (g.cameras.some((c, i) => c.user === user && !files(g.id).some((f) => Number(f.camera) === i)))
        throw stale();
      db.exec('BEGIN IMMEDIATE');
      try {
        if (g.status === 'draft') {
          if (user !== g.owner) return deny();
          for (const p of g.people.slice(1))
            db.prepare('INSERT INTO moment_audience VALUES(?,?)').run(p.handle, g.id);
        }
        me.approved = true;
        g.status = g.people.every((p) => p.approved) ? 'ready' : 'pending';
        save(g);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      res.json(info(g, user));
      return;
    }
    const i = Number(action.split('/')[0]);
    const camera = g.cameras[i];
    if (!camera) return deny();
    const lease = g.id + ':' + session;
    if (req.method === 'POST' && action.endsWith('/playback')) {
      const p = parseAction(req.body);
      if (g.status !== 'ready' || p.grantAlias !== g.id || p.grantRevision !== 1) return deny();
      const until = Math.min(Date.now() + 2000, Date.parse(g.expiry));
      leases.set(lease, until);
      res.json({
        playId: p.playId,
        sequence: p.sequence,
        grantRevision: 1,
        expiresAt: new Date(until).toISOString(),
        validForMs: until - Date.now(),
      });
      return;
    }
    if ((req.method !== 'GET' && req.method !== 'HEAD') || action.endsWith('/playback')) return deny();
    const preview = action.endsWith('/preview');
    let validated = false;
    const check = () => {
      auth();
      // Each synchronous write checks the group decision. Full checks of
      // underlying exchanges run again after yielding to other requests.
      const now = Date.now();
      const current = validated ? null : load(g.id, user);
      if (current) {
        validated = true;
        setImmediate(() => {
          validated = false;
        });
      }
      const status =
        current?.status ??
        db.prepare("SELECT json_extract(data,'$.status') AS status FROM moment_groups WHERE id=?").get(g.id)
          ?.status;
      if (
        !status ||
        status === 'ended' ||
        now >= Date.parse(g.expiry) ||
        (preview ? camera.user !== user : status !== 'ready' || (leases.get(lease) ?? 0) <= Date.now())
      )
        return deny();
    };
    check();
    const row = files(g.id).find((f) => Number(f.camera) === i);
    if (!row) return deny();
    const file = path.join(dir, String(row.file));
    const stat = await fs.promises.lstat(file);
    if (!stat.isFile() || stat.size > RENDER_MAX_BYTES) return deny();
    const bytes = await fs.promises.readFile(file);
    if (hash(bytes) !== row.digest) return deny();
    validated = false;
    await serveCut(req, res, bytes, check);
  }
  return {
    list,
    sweep,
    run(req: Request, res: Response, user: string, auth: () => void) {
      const task = handle(req, res, user, auth);
      active.add(task);
      return task.finally(() => active.delete(task));
    },
    async stop() {
      await Promise.allSettled([...active]);
    },
  };
}
