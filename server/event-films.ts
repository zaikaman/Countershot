import { stageMedia, keepMedia, eraseMedia } from './store/cloud.js';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import express, { type Request } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { EventCopy, FilmState } from '../shared/event-films.js';
import type { eventService } from './events.js';
import type { ownerExport, ExportTarget } from './integrations/owner-export.js';
import { ApiError, assertExactKeys } from './http/errors.js';
import { serveCut } from './http/grants.js';
import { digest } from './store/fixtures.js';
import { exactBytes, filmBytes, renderFilm, inspectFilm } from './media/keepsake.js';
import { atomic } from './store/database.js';
import { recordingIsIntact } from './store/pairs.js';

type Events = ReturnType<typeof eventService>;
type Source = ReturnType<Events['filmSource']>;
type Exporter = ReturnType<typeof ownerExport>;
interface Row extends Omit<EventCopy, 'warning'> {
  event: string;
  other: string | null;
  stamp: string;
  target: string;
  bytes: number;
  digest: string;
  warning: number;
}
const invalid = () =>
  new ApiError(
    'conflict',
    'This copy is no longer ready.',
    'Return to the event and check the clips and Box connection.',
  );
function check(ok: unknown): asserts ok {
  if (!ok) throw invalid();
}
function key(s: unknown): string {
  check(typeof s === 'string' && /^[a-f0-9-]{36}$/.test(s));
  return s;
}
const target = (r: Row) => JSON.parse(r.target) as ExportTarget;
const stamp = (s: Source) => digest(JSON.stringify(s));
const privateView = ({
  id,
  clip,
  recipient,
  partner,
  state,
  expiry,
  revision,
  duration,
  warning,
}: Row): EventCopy => ({
  id,
  clip,
  recipient,
  partner,
  state,
  expiry,
  revision,
  duration,
  warning: !!warning,
});
const final = (r: Row) => ['checking', 'verified', 'cancelled'].includes(r.state);
const reviewer = (r: Row) => (r.state === 'partner' ? r.partner : r.state === 'owner' ? r.recipient : null);

// Disabling the writer must not leave pending media on disk, or revive
// earlier approvals when the installation is later reconfigured.
export function retireDisabledFilms(root: string, db: DatabaseSync) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='event_films'").get()) return;
  db.prepare(
    "UPDATE event_films SET state='cancelled',nonce=NULL,session=NULL,revision=revision+1 WHERE state IN ('partner','owner','permission')",
  ).run();
  const dir = path.join(root, 'event-films');
  if (!fs.existsSync(dir)) return;
  check(fs.lstatSync(dir).isDirectory());
  for (const entry of fs.readdirSync(dir)) {
    if (/^[a-f0-9-]{36}\.mp4$/.test(entry)) eraseMedia(db, path.join(dir, entry));
  }
}

export function eventFilms(
  root: string,
  db: DatabaseSync,
  events: Events,
  provider: Exporter,
  room: () => void,
  clock = Date.now,
) {
  const dir = path.join(root, 'event-films');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  check(fs.lstatSync(dir).isDirectory());
  const file = (id: string) => path.join(dir, key(id) + '.mp4');
  atomic(db, () =>
    db.exec(
      'CREATE TABLE IF NOT EXISTS event_films(id TEXT PRIMARY KEY,event TEXT,clip TEXT,other TEXT,recipient TEXT,partner TEXT,stamp TEXT,target TEXT,state TEXT,revision INTEGER,expiry INTEGER,duration INTEGER,bytes INTEGER,digest TEXT,warning INTEGER DEFAULT 0,nonce TEXT,session TEXT,item TEXT,version TEXT);' +
        "CREATE UNIQUE INDEX IF NOT EXISTS event_one_copy ON event_films(clip,COALESCE(other,'')) WHERE state<>'cancelled';" +
        'CREATE TABLE IF NOT EXISTS event_film_log(id TEXT,revision INTEGER,actor TEXT,decision TEXT,at INTEGER,evidence TEXT,PRIMARY KEY(id,revision));',
    ),
  );
  const get = (id: string) => db.prepare('SELECT * FROM event_films WHERE id=?').get(id) as Row | undefined;
  const active = new Set<string>();
  let stopped = false;
  const sessions = new Map<string, [number, number][]>();
  const sessionKey = (req: Request, r: Row) =>
    r.id + '/' + r.revision + '/' + req.countershotSession!.tokenHash;
  const guest = (u: string) => !!db.prepare('SELECT 1 FROM guests WHERE username=?').get(u);
  function user(req: Request) {
    check(!stopped);
    return events.self(req);
  }
  function audit(r: Row, actor: string, decision: string, evidence?: unknown) {
    db.prepare('INSERT INTO event_film_log VALUES(?,?,?,?,?,?)').run(
      r.id,
      r.revision,
      actor,
      decision,
      clock(),
      JSON.stringify({
        digest: r.digest,
        stamp: r.stamp,
        expiry: r.expiry,
        target: digest(r.target),
        evidence,
      }),
    );
  }
  function change(
    r: Row,
    state: FilmState,
    actor: string,
    nonce?: string,
    session?: string,
    hit?: { item: string; version: string },
  ) {
    return atomic(db, () => {
      check(
        db
          .prepare(
            'UPDATE event_films SET state=?,revision=revision+1,nonce=?,session=? WHERE id=? AND revision=? AND state=?',
          )
          .run(state, nonce ?? null, session ?? null, r.id, r.revision, r.state).changes === 1,
      );
      if (hit)
        db.prepare('UPDATE event_films SET item=?,version=? WHERE id=?').run(hit.item, hit.version, r.id);
      const next = get(r.id)!;
      audit(next, actor, state);
      return next;
    });
  }
  function valid(r: Row) {
    check(!stopped && r.expiry > clock() && !final(r) && get(r.id)?.revision === r.revision);
    const s = events.filmSource(r.recipient, r.clip, r.other ?? undefined);
    check(stamp(s) === r.stamp);
    provider.assert(target(r));
    return s;
  }
  function erase(id: string) {
    try {
      eraseMedia(db, file(id));
    } catch {
      console.error('Private film cleanup will retry.');
    }
  }
  function cleanup() {
    const rows = db
      .prepare("SELECT * FROM event_films WHERE state IN ('partner','owner','permission')")
      .all() as unknown as Row[];
    for (const r of rows) {
      try {
        valid(r);
      } catch {
        change(r, 'cancelled', 'system');
      }
    }
    for (const f of fs.readdirSync(dir)) {
      if (!/^[a-f0-9-]{36}\.mp4$/.test(f)) continue;
      const id = f.slice(0, -4),
        r = get(id);
      if (!active.has(id) && (!r || final(r))) erase(id);
    }
    for (const k of sessions.keys()) {
      const [id, rev] = k.split('/');
      if (get(id!)?.revision !== Number(rev)) sessions.delete(k);
    }
  }
  cleanup();
  const timer = setInterval(cleanup, 30000);
  timer.unref();
  async function sources(s: Source) {
    for (const cut of [s.own, s.partner]) {
      if (!cut) continue;
      check(await recordingIsIntact(cut.original));
      check(digest(await fs.promises.readFile(cut.file)) === cut.item.hash);
    }
  }
  const router = express.Router();
  router.get('/history', (req, res) => {
    const u = user(req);
    check(!guest(u));
    const rows = db
      .prepare(
        `SELECT f.id,f.revision,f.state,f.partner,f.duration,f.warning,l.at
      FROM event_films f JOIN event_film_log l ON f.id=l.id AND f.revision=l.revision
      WHERE f.recipient=? AND (f.state IN ('verified','checking') OR f.warning=1)
      ORDER BY f.state='checking' DESC,l.at DESC LIMIT 50`,
      )
      .all(u);
    res.json({
      items: rows.map((r) => ({
        id: r.id,
        revision: r.revision,
        state: r.state,
        duration: r.duration,
        at: r.at,
        combined: !!r.partner,
        warning: !!r.warning,
      })),
    });
  });
  router.get('/', (req, res) => {
    const u = user(req),
      event = key(req.query.event);
    const rows = db
      .prepare(
        'SELECT * FROM event_films WHERE event=? AND (recipient=? OR partner=?) ORDER BY rowid DESC LIMIT 48',
      )
      .all(event, u, u) as unknown as Row[];
    const items = rows
      .filter((r) => {
        if (r.state === 'cancelled') return false;
        if (final(r)) return u === r.recipient;
        try {
          valid(r);
          return true;
        } catch {
          return false;
        }
      })
      .map(privateView);
    const connected =
      !guest(u) && !!db.prepare("SELECT 1 FROM owner_box WHERE username=? AND status='ready'").get(u);
    res.json({ connected, items });
  });
  router.post('/prepare', async (req, res) => {
    const u = user(req);
    const b = assertExactKeys(req.body, ['clip', 'revision', 'other', 'otherRevision', 'confirmed']);
    check(b.confirmed === true && !guest(u) && active.size < 2);
    const clip = key(b.clip),
      other = b.other === null ? null : key(b.other);
    check(
      !db
        .prepare("SELECT 1 FROM event_films WHERE clip=? AND other IS ? AND state<>'cancelled'")
        .get(clip, other),
    );
    check(
      Number(
        db
          .prepare(
            "SELECT COUNT(*) n FROM event_films WHERE recipient=? AND state IN ('partner','owner','permission')",
          )
          .get(u)!.n,
      ) < 4,
    );
    const s = events.filmSource(u, clip, other ?? undefined);
    check(s.own.item.revision === b.revision && (s.partner?.item.revision ?? null) === b.otherRevision);
    const id = randomUUID();
    const guard = () => {
      check(user(req) === u && stamp(events.filmSource(u, clip, other ?? undefined)) === stamp(s));
    };
    active.add(id);
    let keep = false;
    try {
      room();
      const t = await provider.destination(u);
      guard();
      await sources(s);
      guard();
      const own = s.own.item;
      let duration = own.end - own.start,
        left = 0,
        right = 0;
      if (s.partner) {
        const p = s.partner.item;
        const delta = p.instant - p.start - (own.instant - own.start);
        // Round both starts inward on the 25 fps cut clocks. Never pad
        // beyond either owner's reviewed span.
        left = Math.ceil(Math.max(0, delta) / 40) * 40;
        right = Math.ceil(Math.max(0, -delta) / 40) * 40;
        duration = Math.floor(Math.min(duration - right, p.end - p.start - left) / 40) * 40;
        check(
          duration > 0 &&
            left <= p.instant - p.start &&
            right <= own.instant - own.start &&
            left + duration > p.instant - p.start &&
            right + duration > own.instant - own.start,
        );
        const signal = AbortSignal.timeout(60000);
        await renderFilm(s.partner.file, s.own.file, file(id), left, duration, signal, right);
        await inspectFilm(file(id), duration, signal);
      } else {
        await fs.promises.copyFile(s.own.file, file(id), fs.constants.COPYFILE_EXCL);
      }
      const bytes = await fs.promises.readFile(file(id));
      const hash = digest(bytes);
      check(s.partner || hash === own.hash);
      await stageMedia(file(id));
      await sources(s);
      await provider.verify(t);
      guard();
      const expiry = Math.min(s.expiry, clock() + 3600000);
      const v = atomic(db, () => {
        keepMedia(db, file(id));
        check(
          db
            .prepare(
              'INSERT OR IGNORE INTO event_films(id,event,clip,other,recipient,partner,stamp,target,state,revision,expiry,duration,bytes,digest) VALUES(?,?,?,?,?,?,?,?,?,1,?,?,?,?)',
            )
            .run(
              id,
              s.event,
              clip,
              other,
              u,
              s.partner?.username ?? null,
              stamp(s),
              JSON.stringify(t),
              s.partner ? 'partner' : 'owner',
              expiry,
              duration,
              bytes.length,
              hash,
            ).changes === 1,
        );
        const row = get(id)!;
        audit(row, u, 'prepare', [
          { version: own.version, start: own.start + right, duration },
          ...(s.partner
            ? [{ version: s.partner.item.version, start: s.partner.item.start + left, duration }]
            : []),
        ]);
        return privateView(row);
      });
      keep = true;
      res.json(v);
    } finally {
      active.delete(id);
      if (!keep) erase(id);
    }
  });
  function review(req: Request, r: Row) {
    check(user(req) === reviewer(r));
    return valid(r);
  }
  router.get('/:id/preview', async (req, res) => {
    const r = get(key(req.params.id));
    check(r && String(r.revision) === req.query.revision);
    const s = review(req, r);
    await sources(s);
    const data = await filmBytes(file(r.id), r.digest, r.bytes);
    const session = sessionKey(req, r);
    await serveCut(
      req,
      res,
      data,
      () => {
        review(req, r);
      },
      (a, b) => {
        const ranges: [number, number][] = [];
        const all: [number, number][] = [...(sessions.get(session) ?? []), [a, b]];
        for (const [start, end] of all.sort(([x], [y]) => x - y)) {
          const prev = ranges.at(-1);
          if (prev && prev[1] >= start) prev[1] = Math.max(prev[1], end);
          else ranges.push([start, end]);
        }
        if (ranges.length <= 64) sessions.set(session, ranges);
      },
    );
  });
  router.get('/:id/check', (req, res) => {
    const r = get(key(req.params.id));
    check(r && String(r.revision) === req.query.revision);
    review(req, r);
    res.json({ valid: true });
  });
  async function reconcile(r: Row) {
    const original = target(r);
    const now = await provider.destination(r.recipient);
    check(original.account === now.account && original.folder === now.folder);
    const hit = await provider.confirm(now, r);
    change(r, 'verified', 'Box', undefined, undefined, hit);
  }
  router.post('/:id/decision', async (req, res) => {
    const b = assertExactKeys(req.body, ['action', 'revision', 'confirmed']);
    const r = get(key(req.params.id)),
      u = user(req);
    check(r && r.revision === b.revision && (u === r.recipient || u === r.partner));
    if (b.action === 'check') {
      check(r.state === 'checking' && u === r.recipient);
      await reconcile(r);
      check(user(req) === u);
      return res.json({ checked: true });
    }
    if (b.action === 'cancel') {
      check(!final(r));
      change(r, 'cancelled', u);
      erase(r.id);
      return res.json({ cancelled: true });
    }
    if (b.action === 'retry') {
      check(u === r.recipient && r.state === 'permission');
      valid(r);
      change(r, 'owner', u);
      return res.json({ review: true });
    }
    const s = review(req, r);
    const ranges = sessions.get(sessionKey(req, r));
    check(b.confirmed === true && ranges?.length === 1 && ranges[0]![0] === 0 && ranges[0]![1] === r.bytes);
    await sources(s);
    await filmBytes(file(r.id), r.digest, r.bytes);
    await provider.verify(target(r));
    review(req, r);
    if (r.state === 'partner') {
      check(b.action === 'approve');
      change(r, 'owner', u);
      return res.json({ approved: true });
    }
    check(b.action === 'save');
    const nonce = randomBytes(32).toString('base64url');
    change(r, 'permission', u, digest(nonce), req.countershotSession!.tokenHash);
    res.json({ url: provider.authorize(nonce) });
  });
  router.get('/callback', async (req, res) => {
    let href = '/app#events';
    try {
      const u = user(req),
        { code, state } = req.query;
      check(typeof state === 'string' && state.length === 43);
      const r = db
        .prepare(
          "UPDATE event_films SET nonce=NULL,session=NULL WHERE state='permission' AND recipient=? AND nonce=? AND session=? RETURNING *",
        )
        .get(u, digest(state), req.countershotSession!.tokenHash) as Row | undefined;
      check(r);
      href = '/app?film=return#events/' + r.event;
      let dispatched: Row | undefined;
      try {
        check(typeof code === 'string' && code.length > 0 && code.length <= 1024);
        const s = valid(r);
        await sources(s);
        const bytes = await filmBytes(file(r.id), r.digest, r.bytes);
        check(user(req) === u);
        valid(r);
        await provider.send(
          target(r),
          r,
          code,
          bytes,
          () => {
            check(user(req) === u);
            const fresh = valid(r);
            for (const cut of [fresh.own, fresh.partner]) {
              if (!cut) continue;
              check(
                digest(fs.readFileSync(cut.file)) === cut.item.hash &&
                  digest(fs.readFileSync(cut.original.privatePath)) === cut.original.sha256,
              );
            }
            exactBytes(fs.readFileSync(file(r.id)), r.digest, r.bytes);
            dispatched = change(r, 'checking', u);
          },
          () => {
            db.prepare('UPDATE event_films SET warning=1 WHERE id=?').run(r.id);
          },
        );
      } finally {
        if (dispatched) {
          erase(r.id);
          await reconcile(dispatched);
        } else if (get(r.id)?.revision === r.revision) change(r, 'owner', u);
      }
    } catch {
      /* The event shows pending, uncertain or verified delivery. Never expose provider errors. */
    }
    res.redirect(303, href);
  });
  return {
    router,
    stop() {
      stopped = true;
      clearInterval(timer);
    },
  };
}
