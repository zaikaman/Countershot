import { randomUUID, timingSafeEqual } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { DatabaseSync } from 'node:sqlite';
import express from 'express';
import type { EventWish } from '../../shared/events.js';
import type { SoloMatch } from '../../shared/solo.js';
import type { ModelSetup } from '../agent/model.js';
import { planSelection } from '../agent/selection.js';
import { atomic } from '../store/database.js';
import { recordingIsIntact, type RecordingVersionRecord as Video } from '../store/pairs.js';
import { comparison, comparePage, queryFeatures, type IndexedVideo } from '../personal-match.js';
import { strictJsonBody } from '../http/middleware.js';
import { hash, type PilotBinding } from './bindings.js';
import {
  limits,
  parseRequest,
  sameClaim,
  validatePage,
  type Role,
  type Claim,
  type Endpoint,
} from './protocol.js';

type Job = {
  wish: string;
  data: string;
  version: string;
  revision: number;
  expiry: number;
  corpus: string;
  plan: string | null;
  stage: 'request' | 'compare' | 'retry' | 'waiting';
  next: number;
  attempts: number;
  step: number;
};
type Work = {
  id: string;
  wish: string;
  scope: string;
  request: string;
  claim: string;
  effect: string | null;
  result: string | null;
  receipt: string | null;
};
type Plan = Awaited<ReturnType<typeof planSelection>>;
type Authority = {
  live: () => boolean;
  complete: (owner: string) => boolean;
  videos: (owner: string) => Video[];
  index: (v: Video, guard: () => void) => Promise<IndexedVideo>;
  publish: (
    id: string,
    strategy: Plan['strategy'],
    corpus: string,
    match: SoloMatch | null,
    recovered: boolean,
  ) => void;
};
class Denial extends Error {
  status: number;
  constructor(status: number) {
    super();
    this.status = status;
  }
}
function requireCurrent(ok: unknown, status = 409): asserts ok {
  if (!ok) throw new Denial(status);
}

export function dispatch(
  db: DatabaseSync,
  binding: PilotBinding,
  model: ModelSetup,
  domain: Authority,
  clock: () => number,
) {
  const { p, identity, active } = binding;
  const a = identity('requester'),
    b = identity('contributor');
  const jobs = () =>
    db
      .prepare(
        `SELECT d.*, w.revision,w.data,w.expiry,w.version FROM owner_delegation d
    JOIN event_wishes w ON w.id=d.wish JOIN event_members m ON m.id=w.member
    WHERE d.scope=? AND w.event=? AND m.username=? AND w.expiry>? AND w.origin='wish'
    ORDER BY d.next,d.rowid`,
      )
      .all(binding.scope, p.event, a.owner, clock()) as unknown as Job[];
  function snapshot(j: Job) {
    requireCurrent(domain.live() && active('requester') && active('contributor') && p.expires > clock(), 403);
    requireCurrent(domain.complete(a.owner) && domain.complete(b.owner), 503);
    const d = JSON.parse(j.data) as EventWish;
    const source = domain.videos(a.owner).find((v) => v.versionId === j.version);
    requireCurrent(
      source?.isCurrent &&
        !source.supersededAt &&
        a.recordings.includes(source.sha256) &&
        d.planner === model.provider,
    );
    // One private proposal per trial. Preserve this fence across withdrawal,
    // deletion and re-upload without revealing Jo's decision to the requester.
    const proposed = db.prepare('SELECT 1 FROM owner_proposal WHERE wish=?').get(j.wish);
    const pool = proposed ? [] : domain
      .videos(b.owner)
      .filter((v) => b.recordings.includes(v.sha256) && v.sha256 !== source.sha256);
    requireCurrent(
      pool.every((v) => v.isCurrent && !v.supersededAt),
      503,
    );
    const corpus = proposed ? j.corpus : hash(JSON.stringify([source, pool]));
    const changed = corpus !== j.corpus;
    const stage = changed || j.stage === 'waiting' ? 'request' : j.stage;
    const role: Role = stage === 'request' ? 'requester' : 'contributor';
    const scope = hash(
      JSON.stringify([
        binding.scope,
        j.wish,
        j.revision,
        j.step,
        j.expiry,
        stage,
        corpus,
        d.startMs,
        d.instantMs,
        d.endMs,
        a.sequence,
        b.sequence,
        model.provider,
        model.model,
      ]),
    );
    return { j, d, source, pool, corpus, stage, role, scope, changed };
  }
  function claim(role: Role, request: string) {
    return atomic(db, () => {
      const previous = db
        .prepare('SELECT * FROM owner_work WHERE role=? AND request=?')
        .get(role, request) as Work | undefined;
      if (previous?.receipt) return { receipt: previous.receipt, effect: previous.effect };
      for (const j of jobs()) {
        if (previous && previous.wish !== j.wish) continue;
        const s = snapshot(j);
        if (s.role !== role || (!s.changed && j.next > clock())) continue;
        const old = db
          .prepare('SELECT * FROM owner_work WHERE wish=? AND role=? AND scope=?')
          .get(j.wish, role, s.scope) as Work | undefined;
        if (old) {
          const c = JSON.parse(old.claim) as Claim;
          if (old.receipt) continue;
          if (c.expires > clock()) {
            if (old.request === request) return c;
            continue;
          }
        }
        requireCurrent(!previous || previous.id === old?.id);
        const c: Claim = {
          role,
          work: old?.id ?? randomUUID(),
          scope: s.scope,
          generation: identity(role).generation,
          lease: randomUUID(),
          revision: j.revision,
          expires: Math.min(j.expiry, p.expires, clock() + limits.leaseMs),
        };
        db.prepare('DELETE FROM owner_work WHERE wish=? AND receipt IS NULL').run(j.wish);
        db.prepare('INSERT INTO owner_work(id,wish,role,scope,request,claim) VALUES(?,?,?,?,?,?)').run(
          c.work,
          j.wish,
          role,
          c.scope,
          request,
          JSON.stringify(c),
        );
        db.prepare('UPDATE owner_delegation SET attempts=attempts+1 WHERE wish=?').run(j.wish);
        return c;
      }
      requireCurrent(!previous);
    });
  }
  function lookup(c: Claim) {
    const row = db.prepare('SELECT * FROM owner_work WHERE id=? AND role=?').get(c.work, c.role) as
      Work | undefined;
    requireCurrent(row && sameClaim(c, JSON.parse(row.claim)));
    return row;
  }
  function current(c: Claim) {
    const row = lookup(c);
    requireCurrent(!row.receipt && c.expires > clock());
    const j = jobs().find((v) => v.wish === row.wish);
    requireCurrent(j);
    const s = snapshot(j);
    requireCurrent(s.scope === c.scope && s.role === c.role);
    return s;
  }
  async function pages(c: Claim) {
    const { source, pool, j, stage, d } = current(c);
    const guard = () => {
      current(c);
    };
    const from = await domain.index(source, guard);
    const candidates = [];
    for (const video of pool) candidates.push(await domain.index(video, guard));
    const window = stage === 'retry' ? d : (JSON.parse(j.plan!) as Plan).window;
    const points = await queryFeatures(source, window);
    guard();
    const check = comparison(from, candidates, window, points, (v) => hash(c.work + v));
    requireCurrent(check.pages.length > 0 && check.pages.length <= limits.pages, 503);
    return check;
  }
  async function advance(c: Claim) {
    const { source, j, d } = current(c);
    requireCurrent(await recordingIsIntact(source));
    const guard = () => !!current(c);
    guard();
    const { startMs, endMs, instantMs } = d;
    const plan: Plan = j.plan
      ? JSON.parse(j.plan)
      : await planSelection(
          db,
          model,
          j.wish,
          d.question,
          { startMs, endMs, instantMs },
          source.privatePath,
          guard,
        );
    guard();
    if (!j.plan)
      db.prepare('UPDATE owner_delegation SET plan=? WHERE wish=?').run(JSON.stringify(plan), j.wish);
    return {
      strategy: plan.strategy,
      lengthMs: endMs - startMs,
      instantRelMs: instantMs - startMs,
      focusInstantMs: instantMs - plan.window.startMs,
    };
  }
  async function complete(c: ReturnType<typeof parseRequest<'complete'>>) {
    const row = lookup(c);
    const result = hash(JSON.stringify(c));
    if (row.receipt) {
      requireCurrent(row.effect === c.effect && row.result === result);
      return { receipt: row.receipt, effect: c.effect };
    }
    const { j, d, source, pool, stage, corpus } = current(c);
    requireCurrent(j.plan && !db.prepare('SELECT 1 FROM owner_work WHERE effect=?').get(c.effect));
    const plan = JSON.parse(j.plan) as Plan;
    let next = 'waiting';
    let match: SoloMatch | null = null;
    if (c.role === 'requester') {
      requireCurrent(c.selection === plan.strategy && d.startMs + c.startRelMs === plan.window.startMs &&
        d.startMs + c.endRelMs === plan.window.endMs);
      if (pool.length && (j.stage !== 'waiting' || j.corpus !== corpus)) next = 'compare';
    } else {
      // Verify even negative pages. An omitted rival can turn ambiguity into a false match.
      const check = await pages(c);
      requireCurrent(c.batches.length === check.pages.length);
      for (const page of check.pages) {
        current(c);
        requireCurrent(isDeepStrictEqual(c.batches[page.batchIndex], await comparePage(page)));
      }
      const decision = check.finish(c.batches, clock);
      requireCurrent(decision.status !== 'incomplete');
      if (stage !== 'retry' && plan.strategy !== 'whole' && ['weak', 'miss'].includes(decision.status))
        next = 'retry';
      match = decision.match;
    }
    for (const v of [source, ...(c.role === 'contributor' ? pool : [])])
      requireCurrent(await recordingIsIntact(v));
    return atomic(db, () => {
      current(c);
      const receipt = randomUUID();
      if (next === 'waiting') domain.publish(j.wish, plan.strategy, corpus, match, j.attempts > 1);
      if (match) db.prepare('INSERT INTO owner_proposal(wish) VALUES(?)').run(j.wish);
      db.prepare('UPDATE owner_delegation SET stage=?,corpus=?,next=?,attempts=0,step=step+1 WHERE wish=?').run(
        next,
        corpus,
        next === 'waiting' ? clock() + 900000 : clock(),
        j.wish,
      );
      db.prepare('UPDATE owner_work SET result=?,effect=?,receipt=? WHERE id=?').run(
        result,
        c.effect,
        receipt,
        c.work,
      );
      return { receipt, effect: c.effect };
    });
  }

  const pending = new Set<Promise<unknown>>();
  const busy = new Set<Role>();
  function router(host: string, limit: (key: string, n: number) => void) {
    const api = express.Router({ strict: true, caseSensitive: true });
    for (const endpoint of ['claim', 'advance', 'page', 'complete'] as Endpoint[]) {
      api.post(
        '/' + endpoint,
        (req, res, next) => {
          const auth = req.get('authorization') ?? '';
          const verifier = Buffer.from(hash(auth.slice(7)));
          const i = p.installations.find((v) => timingSafeEqual(Buffer.from(v.verifier), verifier));
          if (
            !i ||
            req.headers.host !== host ||
            req.originalUrl !== '/internal/owner-agent/' + endpoint ||
            !/^Bearer [a-zA-Z0-9_-]{43}$/.test(auth) ||
            Object.keys(req.headers).some(
              (k) => ['cookie', 'origin', 'referer'].includes(k) || k.startsWith('sec-fetch-'),
            ) ||
            !active(i.role) ||
            !domain.live() ||
            clock() >= p.expires
          )
            return res.sendStatus(403);
          limit('owner-agent:' + i.role, 96);
          res.locals.install = i;
          next();
        },
        strictJsonBody({ maxBytes: limits[endpoint] }),
        async (req, res) => {
          const i = res.locals.install;
          let body;
          try {
            body = parseRequest(endpoint, req.body);
          } catch {
            return res.sendStatus(400);
          }
          if (
            body.generation !== i.generation ||
            ('role' in body && body.role !== i.role) ||
            !active(i.role) ||
            !domain.live() ||
            clock() >= p.expires
          )
            return res.sendStatus(403);
          if (busy.has(i.role)) return res.sendStatus(429);
          busy.add(i.role);
          const run = async () => {
            if ('request' in body) return claim(i.role, body.request);
            if ('action' in body) return advance(body);
            if ('index' in body) {
              const page = (await pages(body)).pages[body.index];
              requireCurrent(page);
              validatePage(page);
              requireCurrent(Buffer.byteLength(JSON.stringify(page)) <= limits.pageBytes, 503);
              current(body);
              return page;
            }
            return complete(body);
          };
          const task = run();
          pending.add(task);
          try {
            const value = await task;
            if (!value) res.status(204).end();
            else res.json(value);
          } catch (e) {
            const status = e instanceof Denial ? e.status : 503;
            if (status === 503 && 'work' in body) {
              // Leave the lease and any uncertain provider reservation intact for reconciliation.
              db.prepare(
                `UPDATE event_wishes SET data=json_set(data,'$.status','interrupted')
              WHERE revision=? AND id=(SELECT wish FROM owner_work WHERE id=? AND receipt IS NULL
                AND json_extract(claim,'$.lease')=?)`,
              ).run(body.revision, body.work, body.lease);
            }
            res.sendStatus(status);
          } finally {
            busy.delete(i.role);
            pending.delete(task);
          }
        },
      );
    }
    api.use((_req, res) => {
      res.sendStatus(403);
    });
    return api;
  }
  return { router, stop: () => Promise.allSettled([...pending]) };
}
