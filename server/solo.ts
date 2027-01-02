import { nextWake, type Lease } from './reconciliation.js';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import express, { type Request } from 'express';
import type { SoloMatch, SoloResult, SoloState, SoloWish } from '../shared/solo.js';
import { validateSelection } from '../shared/timing.js';
import { ApiError, assertExactKeys } from './http/errors.js';
import { loadThresholds } from './media/compare.js';
import { EXTRACTOR_VERSION } from './media/features.js';
import { ownerScanReader } from './media/audio.js';
import { ownerViews } from './owner-edits.js';
import { coalesceDiscoveries, comparePage, findAngle, indexVideo, type IndexedVideo } from './personal-match.js';
import { atomic } from './store/database.js';
import type { StoredLandmark } from './store/features.js';
import { recordingIsIntact, type RecordingVersionRecord } from './store/pairs.js';
import { digest, unauth } from './workspace-accounts.js';
import { memorySearch, type PreparedLookup } from './memory.js';
import type { ModelSetup } from './agent/model.js';
import { plannerConsentId, type Strategy } from './agent/planner.js';
import { planSelection } from './agent/selection.js';

const week = 7 * 86400000;
const interval = 30000;
const version = [EXTRACTOR_VERSION, loadThresholds().version, 'personal-1'].join('/');
const changed = () =>
  new ApiError('conflict', 'Your library changed.', 'Check your recordings and try again.');
const invalid = () =>
  new ApiError('bad_request', 'Check the selected moment.', 'Choose up to ten seconds of your own video.');
const busy = () =>
  new ApiError('service_unavailable', 'Your library is still being checked.', 'Try again shortly.');
const stamp = (t: number) => new Date(t).toISOString();

interface Job {
  username: string;
  generation: string;
  corpus: string;
  cursor: number;
  matches: string;
  done: number;
  failures: number;
  due: number;
}

export function soloService(
  db: DatabaseSync,
  clock = Date.now,
  prepared?: PreparedLookup,
  complete = (_user: string) => true,
  model?: ModelSetup,
  pausedVersions = (_user: string) => new Set<string>(),
  preparedScan?: { sourceDigest: string; window: { startMs: number; instantMs: number; endMs: number } },
  externalWake = false,
  speech?: ReturnType<typeof import('./integrations/deepgram.js').speechDrafts>,
  delegation?: import('./personal-agent/enrollment.js').Enrollment['delegate'],
  mode: (user:string)=>'standard'|'dedicated'|'blocked' = ()=>'standard',
) {
  if (model) {
    if (!model.provider || !model.relay || model.mode !== 'relay' || !model.model)
      throw Error('Private search agent unavailable');
    db.exec(`CREATE TABLE IF NOT EXISTS model_decisions(
      id TEXT PRIMARY KEY,wish TEXT NOT NULL,revision INTEGER NOT NULL,decision TEXT NOT NULL,
      outcome TEXT NOT NULL,action TEXT,created_at TEXT NOT NULL,evidence_digest TEXT,
      UNIQUE(wish,revision,decision))`);
  }
  // Additive migration. Legacy libraries remain inactive until their owner agrees.
  atomic(db, () =>
    db.exec(`
    CREATE TABLE IF NOT EXISTS solo_jobs(
      username TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE,
      generation TEXT NOT NULL, corpus TEXT NOT NULL DEFAULT '', cursor INTEGER NOT NULL DEFAULT 0,
      matches TEXT NOT NULL DEFAULT '[]', done INTEGER NOT NULL DEFAULT 0,
      failures INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS solo_index(
      version_id TEXT PRIMARY KEY REFERENCES personal_videos(version_id) ON DELETE CASCADE,
      username TEXT NOT NULL REFERENCES solo_jobs(username) ON DELETE CASCADE,
      format TEXT NOT NULL, sound TEXT NOT NULL, pictures BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS solo_wishes(
      id TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES solo_jobs(username) ON DELETE CASCADE,
      source TEXT NOT NULL REFERENCES personal_videos(version_id) ON DELETE CASCADE,
      target TEXT REFERENCES personal_videos(version_id) ON DELETE CASCADE,
      fingerprint TEXT NOT NULL, corpus TEXT NOT NULL, value TEXT NOT NULL, UNIQUE(username,fingerprint));
    CREATE TRIGGER IF NOT EXISTS solo_remove AFTER DELETE ON personal_videos BEGIN
      UPDATE solo_jobs SET matches='[]',done=0,corpus='',cursor=0,due=0 WHERE username=OLD.username;
    END;
    CREATE TRIGGER IF NOT EXISTS solo_add AFTER INSERT ON personal_videos BEGIN
      UPDATE solo_jobs SET matches='[]',done=0,corpus='',cursor=0,due=0 WHERE username=NEW.username;
    END;
  `),
  );
  const memory = memorySearch(db, clock, undefined, prepared, complete, speech);
  if (model) {
    // A legacy wish never authorized a provider. Keep it visible without silently sending a new request.
    db.exec(`UPDATE solo_wishes SET value=json_set(value,'$.status','needs_plan')
      WHERE json_extract(value,'$.plan') IS NULL AND json_extract(value,'$.status') IN ('waiting','miss','needs_input')`);
  }
  const checks = new WeakMap<Request, () => void>();
  const job = (user: string) =>
    db.prepare('SELECT * FROM solo_jobs WHERE username=?').get(user) as unknown as Job | undefined;
  const videos = (user: string) =>
    db
      .prepare('SELECT metadata FROM personal_videos WHERE username=? ORDER BY rowid')
      .all(user)
      .map((r) => JSON.parse(String(r.metadata)) as RecordingVersionRecord)
      .filter((v) => !v.visualOnly);
  const signature = (items: RecordingVersionRecord[]) =>
      digest(JSON.stringify([version, 'scan-4', items.map((r: RecordingVersionRecord & { captureMs?: number }) =>
        r.captureMs === undefined ? [r.versionId, r.sha256] : [r.versionId, r.sha256, r.captureMs])]));
  const wishes = (user: string) =>
    db
      .prepare('SELECT value,corpus FROM solo_wishes WHERE username=? ORDER BY rowid DESC')
      .all(user)
      .map((r) => ({ wish: JSON.parse(String(r.value)) as SoloWish, corpus: String(r.corpus) }));
  const paused = new Set<string>();
  let stopping = false;
  function state(user: string): SoloState {
    const current = job(user);
    const items = videos(user);
    const checked = complete(user);
    const held = mode(user)==='blocked';
    const blocked = checked ? undefined : pausedVersions(user);
    const available = (m: SoloMatch) => !blocked?.has(m.sourceVersionId) && !blocked?.has(m.targetVersionId);
    const fresh = current?.corpus === signature(items);
    const indexed = Number(
      db.prepare('SELECT count(*) n FROM solo_index WHERE username=? AND format=?').get(user, version)!.n,
    );
    const open = wishes(user).map(({ wish }) => {
      if (Date.parse(wish.deadlineAt) <= clock()) {
        wish.status = 'expired';
        wish.match = null;
      } else if (wish.match && !available(wish.match)) wish.match = null;
      return wish;
    });
    return {
      enabled: !!current,
      ...(held && {agentHeld:true}),
      memory: memory.status(user),
      ...(model?.provider ? { planner: plannerConsentId(model.provider) } : {}),
      indexed,
      total: items.length,
      status: !current
        ? 'ready'
        : !checked
          ? 'collection'
          : held ? 'ready'
          : current.failures
            ? 'interrupted'
            : fresh && current.done
              ? 'ready'
              : 'indexing',
      nextCheckAt:
        current && !held && checked && current.failures < 3 && open.some((w) => w.status === 'waiting')
          ? stamp(externalWake ? Math.max(current.due,nextWake(clock())) : Math.max(current.due, nextTick))
          : null,
      discoveries: fresh && current.done ? (JSON.parse(current.matches) as SoloMatch[]).filter(available) : [],
      wishes: open,
    };
  }

  function snapshot(user: string, playback?: { source: string; target: string }, lease?:Lease) {
    const current = job(user);
    if (!current)
      throw new ApiError('forbidden', 'Private discovery is off.', 'Enable it in Discoveries first.');
    const items = videos(user),
      corpus = signature(items);
    function guard() {
      lease?.check();
      if (stopping || job(user)?.generation !== current?.generation || signature(videos(user)) !== corpus)
        throw changed();
      if (!complete(user)) {
        if (!playback) throw busy();
        const blocked = pausedVersions(user);
        if (blocked.has(playback.source) || blocked.has(playback.target))
          throw new ApiError('service_unavailable', 'Box playback is paused.', 'Check Box in Library.');
      }
    }
    async function load(prepare: boolean) {
      const entries: IndexedVideo[] = [];
      for (const video of items) {
        guard();
        const cached = db
          .prepare('SELECT sound,pictures FROM solo_index WHERE username=? AND version_id=? AND format=?')
          .get(user, video.versionId, version);
        if (cached) {
          if (!(await recordingIsIntact(video))) throw busy();
          entries.push({
            video,
            landmarks: JSON.parse(String(cached.sound)) as StoredLandmark[],
            pictures: cached.pictures as Uint8Array,
          });
        } else {
          if (!prepare) throw busy();
          const indexed = await indexVideo(video, guard);
          guard();
          db.prepare('INSERT OR REPLACE INTO solo_index VALUES(?,?,?,?,?)').run(
            video.versionId,
            user,
            version,
            JSON.stringify(indexed.landmarks),
            indexed.pictures,
          );
          entries.push(indexed);
        }
      }
      guard();
      return entries;
    }
    return { items, corpus, guard, load };
  }

  async function refresh(user: string, lease?: Lease) {
    const route = mode(user);
    if (!complete(user) || route==='blocked') return;
    const current = job(user);
    if (!current || current.failures >= 3 || current.due > clock()) return;
    const { corpus, guard: valid, load } = snapshot(user, undefined, lease);
    const guard = () => {
      valid();
      if (mode(user)!==route) throw changed();
    };
    const delegate = delegation?.(user);
    if (route==='dedicated' && !delegate) return;
    const fresh = current.corpus === corpus;
    const todo = wishes(user).filter(
      (w) => w.wish.status === 'waiting' && w.corpus !== corpus && Date.parse(w.wish.deadlineAt) > clock(),
    );
    if (fresh && current.done && !todo.length) {
      if (lease)
        lease.commit('complete', () => {
          guard();
          for (const { wish } of wishes(user)) {
            if (wish.status !== 'waiting' || Date.parse(wish.deadlineAt) <= clock()) continue;
            const at = stamp(clock());
            const updated = {
              ...wish,
              checkedAt: at,
              history: [
                ...(wish.history ?? []),
                { at, trigger: 'scheduled', message: 'No new recordings to compare.' },
              ].slice(-24),
            };
            db.prepare('UPDATE solo_wishes SET value=? WHERE id=? AND value=?').run(
              JSON.stringify(updated),
              wish.id,
              JSON.stringify(wish),
            );
          }
          db.prepare('UPDATE solo_jobs SET due=? WHERE username=?').run(nextWake(clock()), user);
        });
      return;
    }
    try {
      const entries = await load(true);
      const { views, candidates, hasEditAt } = ownerViews(entries);
      for (const { wish } of todo) {
        const source = entries.find((e) => e.video.versionId === wish.sourceVersionId);
        if (!source) throw changed();
        const plan = wish.plan;
        if (model && !plan) throw changed();
        const focused = plan && plan.strategy !== 'whole';
        const window = focused
          ? { startMs: plan.startMs, endMs: plan.endMs, instantMs: wish.instantMs }
          : wish;
        if (
          window.startMs < wish.startMs ||
          window.endMs > wish.endMs ||
          window.startMs > wish.instantMs ||
          window.endMs <= wish.instantMs
        )
          throw changed();
        const cancelled = changed();
        const active = () => {
          guard();
          if (
            Date.parse(wish.deadlineAt) <= clock() ||
            !db
              .prepare('SELECT 1 FROM solo_wishes WHERE username=? AND id=? AND value=?')
              .get(user, wish.id, JSON.stringify(wish))
          )
            throw cancelled;
        };
        let answer,
          expanded = false;
        try {
          active();
          const eligible = candidates(source);
          answer = await findAngle(source, eligible, window, active, clock, undefined, delegate);
          active();
          expanded = !!focused && (answer.status === 'miss' || answer.status === 'weak');
          if (expanded) answer = await findAngle(source, eligible, wish, active, clock, undefined, delegate);
          active();
          if (answer.status === 'miss' && hasEditAt(source, wish.instantMs))
            answer = { status: 'copy' as const, match: null };
        } catch (error) {
          if (error === cancelled) continue;
          throw error;
        }
        guard();
        if (answer.status === 'incomplete' || !complete(user)) throw busy();
        if (Date.parse(wish.deadlineAt) <= clock()) continue;
        const updated: SoloWish = {
          ...wish,
          ...(plan ? { plan: { ...plan, expanded } } : {}),
          checkedAt: stamp(clock()),
          history: [
            ...(wish.history ?? []),
            {
              at: stamp(clock()),
              trigger: lease ? ('scheduled' as const) : ('immediate' as const),
              message: answer.match
                ? 'The same sound lined up in another recording.'
                : answer.status === 'miss'
                  ? 'No new angle yet.'
                  : answer.status === 'copy'
                    ? 'We found another copy of the same recording.'
                    : 'The sound was unclear. Try a different instant.',
            },
          ].slice(-24),
          match: answer.match,
          status: answer.match ? 'found' : 'waiting',
        };
        // Cancellation deletes the row. A stale job must never insert a replacement.
        db.prepare(
          'UPDATE solo_wishes SET value=?,target=?,corpus=? WHERE username=? AND id=? AND value=?',
        ).run(
          JSON.stringify(updated),
          answer.match?.targetVersionId ?? null,
          corpus,
          user,
          wish.id,
          JSON.stringify(wish),
        );
      }
      if (fresh && current.done) {
        const finish = () =>
          db
            .prepare('UPDATE solo_jobs SET failures=0,due=? WHERE username=?')
            .run(lease ? nextWake(clock()) : 0, user);
        if (lease) lease.commit('complete', finish);
        else finish();
        return;
      }
      const matches = fresh ? (JSON.parse(current.matches) as SoloMatch[]) : [];
      let cursor = fresh ? current.cursor : 0,
        position = 0,
        budget = 6;
      let done = true;
      if (preparedScan) {
        // The sample supplies a starting question and interval only. Search every eligible
        // camera through the same private index and acceptance checks as a fresh selection.
        const source = entries.find((entry) => entry.video.sha256 === preparedScan.sourceDigest);
        if (source) {
          // Count only completed pages of this scan. Publish with the accepted match
          // so a retry, stale library or interrupted scan cannot inflate the total.
          let sampleComparisons = 0;
          const result = await findAngle(source, candidates(source), preparedScan.window, guard, clock, undefined,
            async (page, check) => {
              const batch = await (delegate ? delegate(page, check) : comparePage(page));
              sampleComparisons++;
              return batch;
            });
          guard();
          if (result.status === 'incomplete') throw busy();
          if (result.match) matches.push({ ...result.match, sampleComparisons });
        }
      } else if (views.length > 1) {
        scan: for (const source of views) {
          const duration = source.video.durationMs;
          const read = ownerScanReader(source.video.privatePath, duration, guard);
          const last = Math.max(0, duration - 8000);
          for (let start = 0; ; start = Math.min(start + 4000, last)) {
            if (position++ >= cursor) {
              if (budget-- === 0) {
                done = false;
                break scan;
              }
              const endMs = Math.min(duration, start + 8000);
              const result = await findAngle(
                source,
                views,
                { startMs: start, endMs, instantMs: Math.floor((start + endMs) / 2) },
                guard,
                clock,
                read,
                delegate,
              );
              guard();
              if (result.status === 'incomplete') throw busy();
              if (result.match) matches.push(result.match);
              cursor++;
              db.prepare('UPDATE solo_jobs SET corpus=?,cursor=?,matches=?,done=0 WHERE username=?').run(
                corpus,
                cursor,
                JSON.stringify(matches),
                user,
              );
            }
            if (start === last) break;
          }
        }
      }
      guard();
      // Persist individual windows across checkpoints. A later scan in the
      // reverse direction can bridge two earlier runs or supply a stronger anchor.
      const finish = () =>
        db
          .prepare('UPDATE solo_jobs SET corpus=?,matches=?,done=1,failures=0,due=? WHERE username=?')
          .run(corpus, JSON.stringify(coalesceDiscoveries(matches)), lease ? nextWake(clock()) : 0, user);
      if (done) {
        if (lease) lease.commit('complete', finish);
        else finish();
      } else {
        db.prepare('UPDATE solo_jobs SET failures=0,due=0 WHERE username=?').run(user);
        if (!lease) queue();
      }
    } catch {
      lease?.check();
      if (
        !stopping &&
        complete(user) &&
        job(user)?.generation === current.generation &&
        signature(videos(user)) === corpus
      ) {
        const interrupted = () => {
          const retry = externalWake ? nextWake(clock()) : clock() + interval * 2 ** current.failures;
          db.prepare('UPDATE solo_jobs SET failures=failures+1,due=? WHERE username=?').run(retry, user);
          for (const { wish } of todo) {
            if (Date.parse(wish.deadlineAt) <= clock()) continue;
            const entry = {
              at: stamp(clock()),
              trigger: lease ? 'scheduled' : 'immediate',
              message: 'The check was interrupted before it finished.',
            };
            const updated = { ...wish, history: [...(wish.history ?? []), entry].slice(-24) };
            db.prepare('UPDATE solo_wishes SET value=? WHERE id=? AND username=? AND value=?').run(
              JSON.stringify(updated),
              wish.id,
              user,
              JSON.stringify(wish),
            );
          }
        };
        if (lease) lease.commit('deferred', interrupted);
        else atomic(db, interrupted);
      }
    }
  }

  let nextTick = clock() + interval;
  let pending: Promise<void> | undefined,
    again = false;
  const scheduled = new Set<string>();
  async function reconcile(lease: Lease) {
    await checkOwner(lease.subject, lease);
  }
  async function scheduledOwner(user:string) {
    const until=clock()+85000;
    const check=()=>{
      if (clock()>=until || stopping || mode(user)!=='dedicated') throw changed();
    };
    await checkOwner(user, {
      kind:'solo',subject:user,recovered:false,check,
      commit(_outcome,publish) { check(); if (publish) atomic(db,publish); },
    });
  }
  async function checkOwner(user: string, lease?: Lease) {
    if (pending || stopping || scheduled.has(user)) return;
    scheduled.add(user);
    try {
      await refresh(user, lease);
    } finally {
      scheduled.delete(user);
    }
  }
  async function tick() {
    if (stopping) return;
    if (pending) {
      again = true;
      return pending;
    }
    pending = (async () => {
      db.prepare("DELETE FROM solo_wishes WHERE json_extract(value,'$.deadlineAt')<=?").run(
        stamp(clock() - 86400000),
      );
      for (const row of db.prepare('SELECT username FROM solo_jobs').all()) {
        if (stopping) return;
        if (!scheduled.has(String(row.username))) await refresh(String(row.username));
      }
    })().finally(() => {
      pending = undefined;
      if (again && !stopping) {
        again = false;
        setImmediate(queue);
      }
    });
    return pending;
  }
  function queue() {
    memory.queue();
    void tick().catch(() => console.error('Personal discovery interrupted. Will retry.'));
  }
  const timer = setInterval(() => {
    nextTick = clock() + interval;
    if (!externalWake) queue();
  }, interval);
  timer.unref();
  if (!externalWake) setImmediate(queue);

  const router = express.Router();
  function owner(req: Request) {
    checks.get(req)?.();
    const session = req.countershotSession;
    if (
      !session ||
      !db
        .prepare('SELECT 1 FROM access_tokens WHERE token=? AND username=? AND expiry>?')
        .get(session.tokenHash, session.username, clock())
    )
      throw unauth();
    return session.username;
  }
  router.get('/', (req, res) => res.json(state(owner(req))));
  if (speech)
    router.post('/memory/speech', async (req, res) => {
      const user = owner(req);
      const { action, versionId, revision, language, phrase } = assertExactKeys(req.body, [
        'action',
        'versionId',
        'revision',
        'language',
        'phrase',
      ]);
      if (action === 'find') return res.json(speech.read(user, versionId, revision, phrase));
      if (action === 'withdraw') speech.remove(user, versionId, revision);
      else if (action === 'deepgram')
        await speech.analyze(user, versionId, revision, language, () => owner(req));
      else throw new ApiError('bad_request', 'Unknown speech operation.', 'Reload your recordings.');
      owner(req);
      res.json(speech.status(user));
    });
  router.post('/memory/settings', (req, res) => {
    const user = owner(req);
    const { modes } = assertExactKeys(req.body, ['modes']);
    memory.configure(user, modes);
    res.json(state(user));
  });
  router.post('/memory/find', async (req, res) => {
    const user = owner(req);
    const { question } = assertExactKeys(req.body, ['question']);
    const hits = await memory.find(user, question, () => {
      owner(req);
    });
    owner(req);
    res.json({ hits });
  });
  router.post('/playback', async (req, res) => {
    const user = owner(req);
    const { source, grantAlias, grantRevision, playId, sequence, action } = assertExactKeys(req.body, [
      'source',
      'grantAlias',
      'grantRevision',
      'playId',
      'sequence',
      'action',
    ]);
    if (typeof source !== 'string' || typeof grantAlias !== 'string') throw invalid();
    const { items, guard } = snapshot(user, {source, target: grantAlias});
    if (
      !job(user) ||
      source === grantAlias ||
      grantRevision !== 1 ||
      !items.some((v) => v.versionId === source) ||
      !items.some((v) => v.versionId === grantAlias)
    )
      throw changed();
    if (
      typeof playId !== 'string' ||
      !playId ||
      playId.length > 64 ||
      !Number.isSafeInteger(sequence) ||
      Number(sequence) < 1 ||
      typeof action !== 'string' ||
      !['start', 'reentry', 'renew', 'replay', 'seek', 'resume'].includes(action)
    )
      throw invalid();
    if (action === 'start' || action === 'reentry') {
      guard();
      const originals = items.filter((v) => v.versionId === source || v.versionId === grantAlias);
      if (!(await Promise.all(originals.map((v) => recordingIsIntact(v)))).every(Boolean)) throw changed();
    }
    guard();
    owner(req);
    res.json({ grantRevision, playId, sequence, expiresAt: stamp(clock() + 2000), validForMs: 2000 });
  });
  router.post('/settings', (req, res) => {
    const user = owner(req);
    const { enabled } = assertExactKeys(req.body, ['enabled']);
    if (typeof enabled !== 'boolean') throw invalid();
    if (enabled) {
      db.prepare('INSERT OR IGNORE INTO solo_jobs(username,generation) VALUES(?,?)').run(user, randomUUID());
      db.prepare('UPDATE solo_jobs SET failures=0,due=0 WHERE username=?').run(user);
      queue();
    } else db.prepare('DELETE FROM solo_jobs WHERE username=?').run(user);
    res.json(state(user));
  });
  router.post('/search', async (req, res) => {
    const user = owner(req);
    const body = assertExactKeys(req.body, [
      'sourceId',
      'instantMs',
      'startMs',
      'endMs',
      'question',
      'modelConsent',
    ]);
    if (body.modelConsent !== plannerConsentId(model?.provider))
      throw new ApiError('forbidden', 'The agent needs your permission.', 'Check your search settings.');
    if (!complete(user))
      return res.json({ status: 'incomplete', match: null, wish: null } satisfies SoloResult);
    const { items, corpus, guard, load } = snapshot(user);
    const video = items.find((v) => v.recordingId === body.sourceId);
    if (
      !video ||
      typeof body.question !== 'string' ||
      body.question.length > 280 ||
      typeof body.instantMs !== 'number'
    )
      throw invalid();
    const instantMs = body.instantMs,
      question = body.question.trim();
    const startMs = body.startMs ?? Math.max(0, Math.min(instantMs - 4000, video.durationMs - 8000));
    const endMs = body.endMs ?? Math.min(video.durationMs, Number(startMs) + 8000);
    if (typeof startMs !== 'number' || typeof endMs !== 'number' || endMs - startMs > 10000) throw invalid();
    try {
      validateSelection(startMs, instantMs, endMs, video.durationMs);
    } catch {
      throw invalid();
    }
    if (paused.has(user) || paused.size >= 4) throw busy();
    paused.add(user);
    try {
      const entries = await load(false);
      const source = entries.find((e) => e.video.versionId === video.versionId)!;
      const full = { startMs, endMs, instantMs };
      let window = full;
      let strategy: Strategy | undefined;
      if (model) {
        const key = req.get('idempotency-key');
        if (!key || key.length > 128) throw invalid();
        const operation = digest(JSON.stringify([user, video.versionId, full, question, key]));
        const current = () => {
          guard();
          return owner(req) === user && complete(user);
        };
        try {
          ({ window, strategy } = await planSelection(
            db,
            model,
            operation,
            question,
            full,
            video.privatePath,
            current,
          ));
        } catch {
          guard();
          owner(req);
          throw new ApiError(
            'service_unavailable',
            'The search agent is unavailable.',
            'No comparison ran. Try again later.',
          );
        }
      }
      const authorized = () => {
        guard();
        owner(req);
      };
      const { candidates, hasEditAt } = ownerViews(entries);
      const eligible = candidates(source);
      let answer = await findAngle(source, eligible, window, authorized, clock);
      const expanded = window !== full && (answer.status === 'weak' || answer.status === 'miss');
      if (expanded) {
        authorized();
        answer = await findAngle(source, eligible, full, authorized, clock);
      }
      guard();
      owner(req);
      let wish: SoloWish | null = null;
      if (!complete(user))
        return res.json({ status: 'incomplete', match: null, wish: null } satisfies SoloResult);
      if (answer.status === 'miss' && hasEditAt(source, instantMs)) answer = {status: 'copy', match: null};
      if (answer.status === 'miss') {
        const fingerprint = digest(JSON.stringify([video.versionId, startMs, endMs, instantMs, question]));
        const existing = db
          .prepare('SELECT value FROM solo_wishes WHERE username=? AND fingerprint=?')
          .get(user, fingerprint);
        if (existing) wish = JSON.parse(String(existing.value)) as SoloWish;
        if (!wish || wish.status === 'needs_plan' || Date.parse(wish.deadlineAt) <= clock()) {
          if (wishes(user).length >= 50 && !wish)
            throw new ApiError('rate_limited', 'Your wish list is full.', 'Remove an old wish to make room.');
          wish = {
            ...(strategy
              ? { plan: { strategy, startMs: window.startMs, endMs: window.endMs, expanded } }
              : {}),
            id: randomUUID(),
            sourceId: video.recordingId,
            sourceVersionId: video.versionId,
            startMs,
            endMs,
            instantMs,
            question,
            createdAt: stamp(clock()),
            checkedAt: stamp(clock()),
            history: [{at:stamp(clock()),trigger:'manual',message:'No matching angle in your library.'}],
            deadlineAt: stamp(clock() + week),
            status: 'miss',
            match: null,
          };
          db.prepare('INSERT OR REPLACE INTO solo_wishes VALUES(?,?,?,NULL,?,?,?)').run(
            wish.id,
            user,
            video.versionId,
            fingerprint,
            corpus,
            JSON.stringify(wish),
          );
        }
      }
      res.json({ ...answer, wish, ...(strategy ? { strategy, expanded } : {}) } satisfies SoloResult);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      res.json({ status: 'incomplete', match: null, wish: null } satisfies SoloResult);
    } finally {
      paused.delete(user);
    }
  });
  router.post('/wishes/:id', (req, res) => {
    const user = owner(req);
    const { action, deadlineAt } = assertExactKeys(req.body, ['action', 'deadlineAt']);
    const wish = wishes(user).find((w) => w.wish.id === req.params.id)?.wish;
    if (!wish) throw changed();
    if (action === 'cancel')
      db.prepare('DELETE FROM solo_wishes WHERE username=? AND id=?').run(user, wish.id);
    else {
      if (Date.parse(wish.deadlineAt) <= clock() || wish.status === 'found') throw changed();
      if (
        action === 'keep' &&
        wish.status === 'miss' &&
        typeof deadlineAt === 'string' &&
        Date.parse(deadlineAt) > clock() &&
        Date.parse(deadlineAt) <= clock() + week
      )
        wish.deadlineAt = stamp(Date.parse(deadlineAt));
      else if (action !== 'check' || !['waiting', 'needs_input'].includes(wish.status)) throw invalid();
      wish.status = 'waiting';
      wish.history = [...(wish.history ?? []),{at:stamp(clock()),trigger:'manual' as const,
        message:action === 'keep' ? 'Saved for future recordings.' : 'You asked to check again.'}].slice(-24);
      db.prepare(
        "UPDATE solo_wishes SET value=?,corpus=CASE WHEN ?='check' THEN '' ELSE corpus END WHERE username=? AND id=?",
      ).run(JSON.stringify(wish), action, user, wish.id);
      db.prepare('UPDATE solo_jobs SET failures=0,due=0 WHERE username=?').run(user);
      queue();
    }
    res.json(state(user));
  });
  return {
    router,
    memory,
    bindVisit(req: Request, check: () => void) {
      checks.set(req, check);
    },
    queue,
    state,
    reconcile,
    checkOwner,
    scheduledOwner,
    tick,
    async stop() {
      stopping = true;
      clearInterval(timer);
      await memory.stop();
      await pending;
    },
  };
}
