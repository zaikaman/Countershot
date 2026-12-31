import { nextWake, type Lease, type Outcome } from './reconciliation.js';
import { randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request } from 'express';
import type { EventAction, EventHome, EventReview, EventWish, PrivateEvent } from '../shared/events.js';
import { validateSelection } from '../shared/timing.js';
import { ApiError, assertExactKeys } from './http/errors.js';
import { parseAction, serveCut } from './http/grants.js';
import { pictureBounds, renderCut } from './media/cut.js';
import { verifyCut } from './media/verify-cut.js';
import { findAngle, indexVideo } from './personal-match.js';
import { atomic } from './store/database.js';
import { recordingIsIntact, type RecordingVersionRecord as Video } from './store/pairs.js';
import { digest } from './store/fixtures.js';
import { unauth } from './workspace-accounts.js';
import type {ModelSetup} from './agent/model.js';
import {planSelection} from './agent/selection.js';

type Member = { id: string; event: string; username: string };
type Gathering = { id: string; title: string; host: string; revision: number; until: number | null };
type Wish = {
  id: string;
  member: string;
  version: string;
  data: string;
  revision: number;
  expiry: number;
  due: number | null;
  corpus: string;
  attempts: number;
};
type Clip = {
  id: string;
  wish: string;
  member: string;
  version: string;
  revision: number;
  instant: number;
  lo: number;
  hi: number;
  start: number;
  end: number;
  file: string | null;
  hash: string | null;
  state: 'pending' | 'approved' | 'declined';
  approved: number | null;
};
const day = 86400000;
const conflict = () =>
  new ApiError('conflict', 'This event changed.', 'Refresh and check the people and clip again.');
const invalid = () =>
  new ApiError('bad_request', 'Check these details.', 'Review your selection and try again.');
const denied = () => new ApiError('not_found', 'This is no longer available.', 'Return to your events.');
function requireValid(value: unknown): asserts value {
  if (!value) throw invalid();
}
function current(value: unknown): asserts value {
  if (!value) throw conflict();
}
function text(value: unknown, max: number, empty = false) {
  requireValid(
    typeof value === 'string' &&
      (empty || value.trim().length > 0) &&
      value.length <= max &&
      !/\p{Cc}/u.test(value),
  );
  return value.trim();
}
function selection(video: Video, instant: number, start?: number, end?: number) {
  const a = start ?? Math.max(0, Math.min(instant - 4000, video.durationMs - 8000)),
    b = end ?? Math.min(video.durationMs, a + 8000);
  requireValid(
    Number.isSafeInteger(instant) &&
      Number.isSafeInteger(a) &&
      Number.isSafeInteger(b) &&
      b - a <= 10000 &&
      b - a >= 40,
  );
  try {
    return validateSelection(a, instant, b, video.durationMs);
  } catch {
    throw invalid();
  }
}

export function eventService(
  root: string,
  db: DatabaseSync,
  room: () => void,
  clock = Date.now,
  sampleExpiry?: number,
  model?:ModelSetup,
  complete: (user: string) => boolean = () => true,
  externalWake = false,
) {
  if(model && (!model.provider || !model.model || model.mode!=='relay'|| !model.relay))throw Error('Event agent unavailable');
  const dir = path.join(root, 'event-cuts');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(dir).isDirectory()) throw Error('Unsafe event storage');
  atomic(db, () =>
    db.exec(`
 CREATE TABLE IF NOT EXISTS event_schema(version INTEGER PRIMARY KEY CHECK(version=1));
 INSERT OR IGNORE INTO event_schema VALUES(1);
 CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,title TEXT NOT NULL,host TEXT NOT NULL REFERENCES accounts(username),revision INTEGER NOT NULL DEFAULT 1,invite TEXT UNIQUE,until INTEGER);
 CREATE TABLE IF NOT EXISTS event_members(id TEXT PRIMARY KEY,event TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,username TEXT NOT NULL REFERENCES accounts(username),consented INTEGER NOT NULL, UNIQUE(event,username));
 CREATE TABLE IF NOT EXISTS event_wishes(id TEXT PRIMARY KEY,member TEXT NOT NULL REFERENCES event_members(id) ON DELETE CASCADE,version TEXT NOT NULL REFERENCES personal_videos(version_id) ON DELETE CASCADE,
 data TEXT NOT NULL,revision INTEGER NOT NULL,expiry INTEGER NOT NULL,due INTEGER,corpus TEXT NOT NULL DEFAULT '',attempts INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS event_clips(id TEXT PRIMARY KEY,wish TEXT NOT NULL REFERENCES event_wishes(id) ON DELETE CASCADE,member TEXT NOT NULL REFERENCES event_members(id) ON DELETE CASCADE,
 version TEXT NOT NULL REFERENCES personal_videos(version_id) ON DELETE CASCADE,revision INTEGER NOT NULL DEFAULT 1,instant INTEGER NOT NULL,lo INTEGER NOT NULL,hi INTEGER NOT NULL,start INTEGER NOT NULL,end INTEGER NOT NULL,
 file TEXT UNIQUE,hash TEXT,state TEXT NOT NULL DEFAULT 'pending',approved INTEGER,UNIQUE(wish,member));
 CREATE TABLE IF NOT EXISTS event_audience(clip TEXT REFERENCES event_clips(id) ON DELETE CASCADE,member TEXT REFERENCES event_members(id) ON DELETE CASCADE,PRIMARY KEY(clip,member));
 CREATE TABLE IF NOT EXISTS event_erasure(file TEXT PRIMARY KEY);
 CREATE TRIGGER IF NOT EXISTS event_retire AFTER DELETE ON event_clips WHEN OLD.file IS NOT NULL BEGIN INSERT OR IGNORE INTO event_erasure VALUES(OLD.file); END;
 CREATE TRIGGER IF NOT EXISTS event_replace AFTER UPDATE OF file ON event_clips WHEN OLD.file IS NOT NULL AND OLD.file IS NOT NEW.file BEGIN INSERT OR IGNORE INTO event_erasure VALUES(OLD.file); END;
 CREATE INDEX IF NOT EXISTS event_due ON event_wishes(due);
 CREATE INDEX IF NOT EXISTS event_member_user ON event_members(username);
 `),
  );
  const many = <T>(sql: string, ...args: (number | string)[]) =>
    db.prepare(sql).all(...args) as unknown as T[];
  const one = <T>(sql: string, ...args: (number | string)[]) => many<T>(sql, ...args)[0];
  const member = (id: string) => one<Member>('SELECT * FROM event_members WHERE id=?', id);
  const members = (id: string) =>
    many<Member>('SELECT * FROM event_members WHERE event=? ORDER BY rowid', id);
  const group = (id: string) => one<Gathering>('SELECT * FROM events WHERE id=?', id);
  const wish = (id: string) => one<Wish>('SELECT * FROM event_wishes WHERE id=? AND expiry>?', id, clock());
  const clip = (id: string) => one<Clip>('SELECT * FROM event_clips WHERE id=?', id);
  const clips = (id: string) => many<Clip>('SELECT * FROM event_clips WHERE wish=?', id);
  const person = (username: string) => ({
    username,
    name: String(db.prepare('SELECT name FROM accounts WHERE username=?').get(username)!.name),
  });
  const videos = (username: string) =>
    many<{ metadata: string }>(
      'SELECT metadata FROM personal_videos WHERE username=? ORDER BY rowid',
      username,
    ).map((v) => JSON.parse(v.metadata) as Video).filter((v) => !v.visualOnly);
  const filePath = (id: string) => {
    if (!/^[a-f0-9-]{36}\.mp4$/.test(id)) throw denied();
    return path.join(dir, id);
  };
  const audience = (id: string) =>
    many<Member>('SELECT m.* FROM event_members m JOIN event_audience a ON m.id=a.member WHERE a.clip=?', id);
  const canSee = (c: Clip, m: Member) =>
    c.state === 'approved' && (c.member === m.id || audience(c.id).some((a) => a.id === m.id));
  const data = (w: Wish) => JSON.parse(w.data) as EventWish;
  const leases = new Map<string, number>();
  const plays = new Map<string, { until: number; sequence: number }>();
  const previews = new Map<string, [number, number][]>();
  const working = new Set<string>();
  let stopped = false;
  function cleanup() {
    db.prepare('DELETE FROM event_wishes WHERE expiry<=?').run(clock());
    for (const { file } of many<{ file: string }>('SELECT file FROM event_erasure')) {
      try {
        fs.rmSync(filePath(file), { force: true });
        db.prepare('DELETE FROM event_erasure WHERE file=?').run(file);
      } catch {
        console.error('Event removal will retry.');
      }
    }
    for (const [key, until] of leases) if (until <= clock()) leases.delete(key);
    for (const [key, play] of plays) if (play.until <= clock()) plays.delete(key);
    for (const key of previews.keys()) if (!clip(key.split('/')[0]!)) previews.delete(key);
  }
  for (const name of fs.readdirSync(dir)) {
    if (/^[a-f0-9-]{36}\.mp4$/.test(name) && !db.prepare('SELECT 1 FROM event_clips WHERE file=?').get(name))
      db.prepare('INSERT OR IGNORE INTO event_erasure VALUES(?)').run(name);
  }
  const visitChecks = new WeakMap<Request, () => void>();
  function self(req: Request) {
    if (sampleExpiry) {
      const check = visitChecks.get(req);
      if (!check) throw unauth();
      check();
    }
    const s = req.countershotSession;
    if (
      stopped ||
      !s ||
      !db
        .prepare('SELECT 1 FROM access_tokens WHERE username=? AND token=? AND expiry>?')
        .get(s.username, s.tokenHash, clock()) ||
      Date.parse(s.idleExpiresAt) <= clock()
    )
      throw unauth();
    return s.username;
  }
  function home(user: string): EventHome {
    const events: PrivateEvent[] = [];
    for (const me of many<Member>('SELECT * FROM event_members WHERE username=? ORDER BY rowid DESC', user)) {
      const event = group(me.event)!;
      const view: PrivateEvent = {
        id: event.id,
        name: event.title,
        host: person(event.host),
        members: members(event.id).map((m) => person(m.username)),
        revision: event.revision,
        inviteExpires: event.host === user && event.until && event.until > clock() ? event.until : null,
        wishes: [],
        reviews: [],
        moments: [],
      };
      for (const w of many<Wish>(
        'SELECT w.* FROM event_wishes w JOIN event_members m ON m.id=w.member WHERE m.event=? AND w.expiry>? ORDER BY w.rowid DESC',
        event.id,
        clock(),
      )) {
        const mine = w.member === me.id,
          details = data(w),
          all = clips(w.id);
        const available = all.filter((c) => canSee(c, me));
        if (sampleExpiry && !mine && (details.status === 'searching' || details.status === 'interrupted'))
          view.sampleCheck = details.status;
        if (mine) {
          const shared = available.some((c) => c.member !== me.id);
          view.wishes.push({
            ...details,
            revision: w.revision,
            expiry: w.expiry,
            nextCheck: w.due,
            status: shared ? 'shared' : details.status,
          });
        }
        const own = all.find((c) => c.member === me.id && c.state !== 'declined');
        if (own) {
          const video = videos(user).find((v) => v.versionId === own.version);
          if (video)
            view.reviews.push({
              id: own.id,
              momentId: w.id,
              revision: own.revision,
              requester: person(member(w.member)!.username),
              original: mine,
              recordingId: video.recordingId,
              instantMs: own.instant,
              minMs: own.lo,
              maxMs: own.hi,
              startMs: own.start,
              endMs: own.end,
              state: own.state as EventReview['state'],
              prepared: !!own.file,
              viewers: audience(own.id).map((m) => m.username),
              created: details.created,
              expiry: w.expiry,
            });
        }
        if (available.length)
          view.moments.push({
            id: w.id,
            expiry: w.expiry,
            ...(mine
              ? {
                  source: {
                    recordingId: details.recordingId,
                    instantMs: details.instantMs,
                    question: details.question,
                  },
                }
              : {}),
            angles: available.map((c) => ({
              id: c.id,
              revision: c.revision,
              owner: person(member(c.member)!.username),
              selectedMs: c.instant - c.start,
              durationMs: c.end - c.start,
              approvedAt: c.approved!,
            })),
          });
      }
      events.push(view);
    }
    return { me: user, events, ...(model?.provider?{planner:model.provider}:{}) };
  }
  function propose(w: Wish, m: Member, video: Video, instant: number, start: number, end: number) {
    requireValid(
      start >= 0 && start <= instant && instant < end && end <= video.durationMs && end - start <= 10000,
    );
    db.prepare(
      'INSERT OR IGNORE INTO event_clips(id,wish,member,version,instant,lo,hi,start,end) VALUES(?,?,?,?,?,?,?,?,?)',
    ).run(randomUUID(), w.id, m.id, video.versionId, instant, start, end, start, end);
  }
  function change(
    w: Wish,
    status: EventWish['status'],
    message: string,
    due: number | null,
    corpus = w.corpus,
    attempts = 0,
    expiry = w.expiry,
    trigger: EventWish['history'][number]['trigger'] = 'manual',
  ) {
    const d = data(w);
    if (d.status !== status || corpus !== w.corpus || trigger === 'scheduled' || attempts > 0)
      d.history = [...d.history, { at: clock(), message, trigger }].slice(-24);
    d.status = status;
    current(
      db
        .prepare(
          'UPDATE event_wishes SET data=?,revision=revision+1,due=?,corpus=?,attempts=?,expiry=? WHERE id=? AND revision=?',
        )
        .run(JSON.stringify(d), due, corpus, attempts, expiry, w.id, w.revision).changes === 1,
    );
  }
  const snapshot = (event: string) =>
    digest(
      JSON.stringify(
        members(event).map((m) => [m.id, complete(m.username), videos(m.username).map((v) => [v.versionId, v.sha256])]),
      ),
    );
  const nextAutomatic = () => (externalWake ? nextWake(clock()) : clock() + 30000);
  async function scan(w: Wish, lease?: Lease) {
    const trigger = lease ? 'scheduled' : w.attempts ? 'retry' : 'immediate';
    const finish = (outcome: Outcome, write: () => void) =>
      lease ? lease.commit(outcome, write) : atomic(db, write);
    const requester = member(w.member)!;
    const signature = snapshot(requester.event),
      d = data(w);
    const guard = () => {
      lease?.check();
      current(!stopped && wish(w.id)?.revision === w.revision && snapshot(requester.event) === signature);
    };
    // An unavailable library cannot supply a reliable winner or a completed miss.
    // Leave other owners independent and keep the unavailable owner's identity private.
    const peers = members(requester.event).filter((m) => m.id !== requester.id);
    const available = peers.filter((m) => complete(m.username));
    const incomplete = available.length !== peers.length;
    const interrupted = () => {
      const due = d.automatic ? nextAutomatic() : null;
      change(w, 'interrupted', 'Some recordings could not be checked.', due, signature, 0, w.expiry, trigger);
    };
    if (!complete(requester.username) || (incomplete && !available.length))
      return finish('deferred', interrupted);
    if (w.corpus === signature && w.attempts === 0 && d.automatic && !incomplete) {
      return finish('complete', () => {
        guard();
        if (lease)
          change(
            w,
            'waiting',
            'No new recordings to compare.',
            nextAutomatic(),
            signature,
            0,
            w.expiry,
            trigger,
          );
        else db.prepare('UPDATE event_wishes SET due=? WHERE id=?').run(nextAutomatic(), w.id);
      });
    }
    try {
      const source = videos(requester.username).find((v) => v.versionId === w.version);
      current(source);
      const from = await indexVideo(source, guard);
      let focus = { startMs: d.startMs, endMs: d.endMs, instantMs: d.instantMs };
      if (model || d.planner) {
        try {
          if (!model || !d.planner || d.planner !== model.provider) throw conflict();
          // Only the requester's source contributes to planning. Reuse the durable plan for later arrivals.
          const plan = await planSelection(db, model, w.id, d.question, focus, source.privatePath, () => {
            guard();
            return true;
          });
          guard();
          focus = plan.window;
          d.strategy = plan.strategy;
          w = { ...w, data: JSON.stringify(d) };
        } catch {
          guard();
          const retry = d.automatic && w.attempts < 2 ? nextAutomatic() : null;
          finish('deferred', () =>
            change(
              w,
              'interrupted',
              'The search agent was unavailable. No comparison ran.',
              retry,
              '',
              w.attempts + 1,
              w.expiry,
              trigger,
            ),
          );
          return;
        }
      }
      let unclear = false;
      const proposals: { m: Member; video: Video; instant: number; start: number; end: number }[] = [];
      for (const m of available) {
        if (clips(w.id).some((c) => c.member === m.id)) continue;
        const pool = [];
        for (const v of videos(m.username)) pool.push(await indexVideo(v, guard));
        let result = await findAngle(from, pool, focus, guard, clock);
        guard();
        if (
          (focus.startMs !== d.startMs || focus.endMs !== d.endMs) &&
          (result.status === 'weak' || result.status === 'miss')
        )
          result = await findAngle(from, pool, d, guard, clock);
        guard();
        if (result.status === 'incomplete') throw conflict();
        if (result.match) {
          const r = result.match;
          proposals.push({
            m,
            video: pool.find((x) => x.video.versionId === r.targetVersionId)!.video,
            instant: d.instantMs + r.offsetMs,
            start: r.startMs + r.offsetMs,
            end: r.endMs + r.offsetMs,
          });
        } else if (result.status !== 'miss' && result.status !== 'copy') unclear = true;
      }
      finish(incomplete ? 'deferred' : 'complete', () => {
        guard();
        for (const p of proposals) propose(w, p.m, p.video, p.instant, p.start, p.end);
        if (incomplete) return interrupted();
        // Candidate existence and a contributor's decision stay private.
        // Only a released angle changes the requester's view to "shared".
        const waiting = d.automatic;
        change(
          w,
          waiting ? 'waiting' : unclear ? 'uncertain' : 'miss',
          waiting
            ? unclear
              ? 'The sound was unclear. Still looking for another recording.'
              : 'Checked the latest event recordings.'
            : unclear
              ? 'Try a clearer sound.'
              : 'Checked the event. No shared angle yet.',
          waiting ? nextAutomatic() : null,
          signature,
          0,
          w.expiry,
          trigger,
        );
      });
    } catch {
      lease?.check();
      if (!stopped && wish(w.id)?.revision === w.revision) {
        // A newer upload or membership change supersedes this snapshot.
        // It is new work, not a failed attempt against a stable library.
        if (snapshot(requester.event) !== signature) {
          db.prepare('UPDATE event_wishes SET due=?,attempts=0 WHERE id=?').run(clock(), w.id);
          if (!lease) again = true;
          return;
        }
        const tries = w.attempts + 1;
        finish('deferred', () =>
          change(
            w,
            'interrupted',
            'The check was interrupted.',
            tries < 3 ? (externalWake ? nextAutomatic() : clock() + 15000 * 2 ** (tries - 1)) : null,
            '',
            tries,
            w.expiry,
            trigger,
          ),
        );
      }
    }
  }
  let pending: Promise<void> | undefined;
  let again = false;
  const scheduled = new Set<string>();
  async function reconcile(lease: Lease) {
    cleanup();
    const w = wish(lease.subject);
    if (!w) return lease.commit('retired');
    if (pending || scheduled.has(w.id) || w.due === null || w.due > clock()) return;
    scheduled.add(w.id);
    try {
      await scan(w, lease);
    } finally {
      scheduled.delete(w.id);
    }
  }
  async function drain() {
    cleanup();
    const jobs = many<Wish>(
      'SELECT * FROM event_wishes WHERE due IS NOT NULL AND due<=? ORDER BY due LIMIT 4',
      clock(),
    );
    for (const job of jobs) {
      if (stopped) break;
      if (!scheduled.has(job.id) && wish(job.id)?.revision === job.revision) await scan(job);
    }
    if (jobs.length === 4 && !scheduled.size) again = true;
  }
  function queue() {
    if (stopped) return;
    if (pending) {
      again = true;
      return pending;
    }
    pending = drain()
      .catch(() => console.error('Event check interrupted.'))
      .finally(() => {
        pending = undefined;
        if (again && !stopped) {
          again = false;
          setImmediate(queue);
        }
      });
    return pending;
  }
  function changed(immediate = true, username?:string) {
    db.prepare(`UPDATE event_wishes SET due=? WHERE due IS NOT NULL AND attempts=0
      AND (? IS NULL OR member IN (SELECT id FROM event_members WHERE event IN
        (SELECT event FROM event_members WHERE username=?)))`).run(clock(),username ?? null,username ?? null);
    if (immediate) setImmediate(queue);
  }
  const timer = setInterval(externalWake ? cleanup : queue, 15000);
  timer.unref();
  if (!externalWake) setImmediate(queue);
  function owned(c: Clip | undefined, user: string, revision: number) {
    if (!c || !wish(c.wish) || member(c.member)?.username !== user || c.state === 'declined') throw denied();
    current(c.revision === revision);
    return c;
  }
  function key(req: Request, c: Clip) {
    return [c.id, c.revision, req.countershotSession!.tokenHash].join('/');
  }
  const actions: Record<EventAction['action'], string[]> = {
    create: ['name', 'consent'],
    join: ['invite', 'consent'],
    invite: ['eventId', 'revision'],
    revokeInvite: ['eventId', 'revision'],
    leave: ['eventId', 'revision'],
    request: ['eventId', 'recordingId', 'instantMs', 'question', 'startMs', 'endMs','modelConsent'],
    keep: ['wishId', 'revision', 'expiry'],
    retry: ['wishId', 'revision'],
    cancel: ['wishId', 'revision'],
    offer: ['wishId', 'revision'],
    prepare: ['clipId', 'revision', 'startMs', 'endMs'],
    approve: ['clipId', 'revision', 'eventRevision', 'viewers', 'confirmed'],
    decline: ['clipId', 'revision'],
    revoke: ['clipId', 'revision'],
  };
  function mutate(req: Request | null, user: string, a: Exclude<EventAction, { action: 'prepare' }>) {
    let invite: string | undefined;
    if (a.action === 'create' || a.action === 'join') {
      requireValid(a.consent === true);
      const id =
        a.action === 'create'
          ? randomUUID()
          : one<{ id: string }>(
              'SELECT id FROM events WHERE invite=? AND until>?',
              digest(text(a.invite, 80)),
              clock(),
            )?.id;
      if (!id)
        throw new ApiError('gone', 'This invitation is no longer valid.', 'Ask the host for a new link.');
      if (members(id).some((m) => m.username === user)) return;
      if (
        members(id).length >= 24 ||
        many('SELECT id FROM event_members WHERE username=?', user).length >= 32
      )
        throw new ApiError('rate_limited', 'Event capacity reached.', 'Choose an existing event.');
      if (a.action === 'create')
        db.prepare('INSERT INTO events(id,title,host) VALUES(?,?,?)').run(id, text(a.name, 80), user);
      else db.prepare('UPDATE events SET revision=revision+1 WHERE id=?').run(id);
      db.prepare('INSERT INTO event_members VALUES(?,?,?,?)').run(randomUUID(), id, user, clock());
      changed();
    } else if ('eventId' in a) {
      const id = text(a.eventId, 64),
        g = group(id),
        me = members(id).find((m) => m.username === user);
      if (!me || !g) throw denied();
      if (a.action === 'request') {
        if(a.modelConsent!==model?.provider)throw new ApiError('forbidden','The event search needs permission.','Review the planning provider.');
        const v = videos(user).find((v) => v.recordingId === a.recordingId);
        requireValid(v);
        const slice = selection(v, a.instantMs, a.startMs, a.endMs);
        const question = text(a.question, 180, true);
        for (const w of many<Wish>(
          'SELECT * FROM event_wishes WHERE member=? AND version=? AND expiry>?',
          me.id,
          v.versionId,
          clock(),
        )) {
          const prev = data(w);
          if (
            prev.instantMs === slice.instantMs &&
            prev.startMs === slice.startMs &&
            prev.endMs === slice.endMs &&
            prev.question === question
          )
            return;
        }
        const now = clock();
        const d: EventWish = {
          ...slice,
          ...(model?.provider?{planner:model.provider}:{}),
          id: randomUUID(),
          revision: 1,
          recordingId: a.recordingId,
          question,
          automatic: false,
          status: 'searching',
          created: now,
          expiry: Math.min(now + 7 * day, sampleExpiry ?? Infinity),
          nextCheck: now,
          history: [{ at: now, trigger: 'manual', message: 'Looking for the same sound.' }],
        };
        db.prepare(
          'INSERT INTO event_wishes(id,member,version,data,revision,expiry,due) VALUES(?,?,?,?,1,?,?)',
        ).run(d.id, me.id, v.versionId, JSON.stringify(d), d.expiry, now);
        setImmediate(queue);
      } else {
        current(a.revision === g.revision);
        if (a.action === 'leave') {
          if (g.host === user) db.prepare('DELETE FROM events WHERE id=?').run(id);
          else {
            db.prepare('DELETE FROM event_members WHERE id=?').run(me.id);
            db.prepare('UPDATE events SET revision=revision+1 WHERE id=?').run(id);
          }
          changed();
        } else {
          if (g.host !== user) throw denied();
          if (a.action === 'invite') invite = randomBytes(24).toString('base64url');
          db.prepare('UPDATE events SET revision=revision+1,invite=?,until=? WHERE id=?').run(
            invite ? digest(invite) : null,
            invite ? clock() + day : null,
            id,
          );
        }
      }
    } else if ('wishId' in a) {
      const w = wish(text(a.wishId, 64));
      if (!w || member(w.member)?.username !== user) throw denied();
      current(a.revision === w.revision);
      const d = data(w);
      if (a.action === 'offer') {
        const v = videos(user).find((v) => v.versionId === w.version);
        current(v);
        db.prepare("DELETE FROM event_clips WHERE wish=? AND member=? AND state='declined'").run(
          w.id,
          w.member,
        );
        propose(w, member(w.member)!, v, d.instantMs, d.startMs, d.endMs);
      } else if (a.action === 'cancel') db.prepare('DELETE FROM event_wishes WHERE id=?').run(w.id);
      else {
        const expiry = a.expiry ?? w.expiry;
        requireValid(
          Number.isSafeInteger(expiry) &&
            expiry > clock() &&
            expiry <= Math.min(d.created + 7 * day, sampleExpiry ?? Infinity),
        );
        if (a.action === 'keep') {
          current(d.status !== 'interrupted' && d.status !== 'searching');
          d.automatic = true;
        }
        db.prepare('UPDATE event_wishes SET data=? WHERE id=?').run(JSON.stringify(d), w.id);
        change({ ...w, data: JSON.stringify(d) }, 'searching', 'Checking again.', clock(), '', 0, expiry);
        setImmediate(queue);
      }
    } else {
      const c = owned(clip(text(a.clipId, 64)), user, a.revision);
      if (a.action === 'approve') {
        const event = member(c.member)!.event;
        current(group(event)?.revision === a.eventRevision);
        requireValid(
          c.file &&
            c.hash &&
            a.confirmed === true &&
            Array.isArray(a.viewers) &&
            a.viewers.length > 0 &&
            new Set(a.viewers).size === a.viewers.length,
        );
        requireValid(req);
        const bounds = previews.get(key(req, c));
        current(
          bounds?.length === 1 && bounds[0]![0] === 0 && bounds[0]![1] === fs.statSync(filePath(c.file)).size,
        );
        current(digest(fs.readFileSync(filePath(c.file))) === c.hash);
        db.prepare('DELETE FROM event_audience WHERE clip=?').run(c.id);
        for (const u of a.viewers) {
          const viewer = members(event).find((m) => m.username === u && u !== user);
          requireValid(viewer);
          db.prepare('INSERT INTO event_audience VALUES(?,?)').run(c.id, viewer.id);
        }
        db.prepare("UPDATE event_clips SET state='approved',revision=revision+1,approved=? WHERE id=?").run(
          clock(),
          c.id,
        );
      } else {
        current(a.action === 'revoke' ? c.state === 'approved' : c.state === 'pending');
        db.prepare('DELETE FROM event_audience WHERE clip=?').run(c.id);
        db.prepare(
          "UPDATE event_clips SET state='declined',file=NULL,hash=NULL,approved=NULL,revision=revision+1 WHERE id=?",
        ).run(c.id);
      }
    }
    return invite;
  }
  async function prepare(req: Request, user: string, a: Extract<EventAction, { action: 'prepare' }>) {
    const c = owned(clip(text(a.clipId, 64)), user, a.revision);
    current(c.state === 'pending' && !working.has(c.id));
    const v = videos(user).find((v) => v.versionId === c.version);
    current(v);
    selection(v, c.instant, a.startMs, a.endMs);
    requireValid(a.startMs >= c.lo && a.endMs <= c.hi);
    const filename = randomUUID() + '.mp4',
      dest = filePath(filename),
      signal = AbortSignal.timeout(60000);
    working.add(c.id);
    let retained = false;
    try {
      room();
      current(await recordingIsIntact(v));
      const { startMs, endMs } = await pictureBounds(v.privatePath, a.startMs, a.endMs, signal);
      requireValid(startMs >= a.startMs && endMs <= a.endMs && startMs <= c.instant && endMs > c.instant);
      await renderCut(v.privatePath, dest, startMs, endMs, signal);
      const result = await verifyCut(
        dest,
        endMs - startMs,
        v.displayWidth,
        v.displayHeight,
        signal,
        v.privatePath,
        startMs,
      );
      current(await recordingIsIntact(v));
      self(req);
      owned(clip(c.id), user, c.revision);
      current(
        db
          .prepare(
            'UPDATE event_clips SET start=?,end=?,file=?,hash=?,revision=revision+1 WHERE id=? AND revision=?',
          )
          .run(startMs, endMs, filename, result.digest, c.id, c.revision).changes,
      );
      retained = true;
    } finally {
      working.delete(c.id);
      if (!retained) fs.rmSync(dest, { force: true });
    }
  }
  const router = express.Router();
  const inflight = new Set<Promise<void>>();
  router.get('/', (req, res) => res.json(home(self(req))));
  router.post('/invitation', (req, res) => {
    self(req);
    assertExactKeys(req.body, ['invite']);
    const event = one<Gathering>(
      'SELECT * FROM events WHERE invite=? AND until>?',
      digest(text(req.body.invite, 80)),
      clock(),
    );
    if (!event)
      throw new ApiError('gone', 'This invitation is no longer valid.', 'Ask the host for a new link.');
    res.json({ id: event.id, name: event.title, host: person(event.host) });
  });
  router.post('/', async (req, res) => {
    const user = self(req),
      a = req.body as EventAction;
    requireValid(a && typeof a.action === 'string' && Object.hasOwn(actions, a.action));
    assertExactKeys(a, ['action', ...actions[a.action]]);
    let invite: string | undefined;
    if (a.action === 'prepare') {
      const task = prepare(req, user, a);
      inflight.add(task);
      try {
        await task;
      } finally {
        inflight.delete(task);
      }
    } else invite = atomic(db, () => mutate(req, user, a));
    cleanup();
    res.json({ ...home(self(req)), invite });
  });
  function authorized(req: Request, preview: boolean) {
    const user = self(req);
    const c = clip(String(req.params.id));
    if (!c || !c.file || !c.hash || c.state === 'declined') throw denied();
    const w = wish(c.wish);
    if (!w) throw denied();
    const owner = member(c.member);
    if (!owner) throw denied();
    const m = members(owner.event).find((m) => m.username === user);
    if (!m || (preview ? owner.id !== m.id : !canSee(c, m))) throw denied();
    return { c, w, path: filePath(c.file), id: key(req, c) };
  }
  router.post('/:id/playback', async (req, res) => {
    const p = parseAction(req.body);
    const { c, w, id } = authorized(req, false);
    if (p.grantAlias !== c.id || p.grantRevision !== c.revision) throw denied();
    const playKey = id + '/' + p.playId;
    if (p.action === 'start') {
      if (p.sequence !== 1) throw denied();
      const v = videos(member(c.member)!.username).find((v) => v.versionId === c.version);
      const source = videos(member(w.member)!.username).find((v) => v.versionId === w.version);
      if (
        !v ||
        !source ||
        !(await recordingIsIntact(v)) ||
        !(await recordingIsIntact(source)) ||
        authorized(req, false).id !== id
      )
        throw denied();
    } else {
      const previous = plays.get(playKey);
      if (!previous || previous.until <= clock() || previous.sequence >= p.sequence) throw denied();
    }
    const now = clock(),
      until = Math.min(w.expiry, now + 2000);
    leases.set(id, until);
    plays.set(playKey, { until, sequence: p.sequence });
    res.json({
      playId: p.playId,
      sequence: p.sequence,
      grantRevision: c.revision,
      validForMs: until - now,
      expiresAt: new Date(until).toISOString(),
    });
  });
  router.get(['/:id/preview', '/:id/media'], async (req, res) => {
    const preview = req.path.endsWith('/preview');
    const { c, id, path: source } = authorized(req, preview);
    const check = () => {
      if (
        authorized(req, preview).id !== id ||
        req.query.revision !== String(c.revision) ||
        (!preview && (leases.get(id) ?? 0) <= clock())
      )
        throw denied();
    };
    check();
    const bytes = await fs.promises.readFile(source);
    if (digest(bytes) !== c.hash) throw denied();
    await serveCut(
      req,
      res,
      bytes,
      check,
      preview
        ? (start, end) => {
            const intervals: [number, number][] = [...(previews.get(id) ?? []), [start, end]];
            const ranges: [number, number][] = [];
            for (const [a, b] of intervals.sort(([x], [y]) => x - y)) {
              const last = ranges.at(-1);
              if (last && last[1] >= a) last[1] = Math.max(last[1], b);
              else ranges.push([a, b]);
            }
            if (ranges.length <= 64) previews.set(id, ranges);
          }
        : undefined,
    );
  });
  return {
    router,
    self,
    filmSource(user: string, id: string, other?: string) {
      if (sampleExpiry) throw denied();
      const c = clip(id);
      if (!c || c.state !== 'approved' || member(c.member)?.username !== user) throw denied();
      const w = wish(c.wish);
      const m = member(c.member);
      if (!w || !m) throw denied();
      const e = group(m.event);
      if (!e) throw denied();
      function cut(item: Clip) {
        const owner = member(item.member);
        if (!owner || owner.event !== m!.event || !item.file || !item.hash) throw denied();
        const original = videos(owner.username).find((v) => v.versionId === item.version);
        if (!original) throw denied();
        return { item, original, file: filePath(item.file), username: owner.username };
      }
      const own = cut(c);
      const context = { event: e.id, revision: e.revision, expiry: w.expiry, own };
      if (!other) return { ...context, partner: null };
      const b = clip(other);
      if (!b || b.wish !== c.wish || b.member !== w.member || b.member === c.member ||
          !canSee(b, m) || !canSee(c, member(b.member)!)) throw denied();
      return { ...context, partner: cut(b) };
    },
    bindVisit(req: Request, check: () => void) {
      visitChecks.set(req, check);
    },
    changed,
    queue,
    reconcile,
    // Only a freshly provisioned sample library calls this, within its own transaction.
    // Seed the requests, never a comparison result or an owner's decision.
    prepareExample(
      host: string,
      participant: string,
      body: { recordingId: string; instantMs: number; question: string },
    ) {
      requireValid(sampleExpiry && sampleExpiry > clock());
      const g = randomUUID();
      db.prepare('INSERT INTO events(id,title,host) VALUES(?,?,?)').run(g, 'The design workshop', host);
      for (const user of [host, participant])
        db.prepare('INSERT INTO event_members VALUES(?,?,?,?)').run(randomUUID(), g, user, clock());
      mutate(null, host, { action: 'request', eventId: g, ...body, ...(model?.provider?{modelConsent:model.provider}:{}) });
      return g;
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      await pending;
      await Promise.allSettled([...inflight]);
      cleanup();
    },
  };
}
