import type { Express, RequestHandler, Router, Request } from 'express';
import { randomUUID } from 'node:crypto';
import { stageMedia, keepMedia } from '../store/cloud.js';
import fs from 'node:fs';
import path from 'node:path';
import type { ScopePeer } from '../agent/close.js';
import { deny, liveSession, type Authority } from '../consent/authorize.js';
import { activeSource, exactDecision, localSource, offer, releaseForSave } from '../consent/saves.js';
import { checkDestination, destination, uploadOnce, verifyOutput } from '../integrations/box-upload.js';
import { RENDER_MAX_BYTES } from '../media/limits.js';
import { exactBytes, filmBytes, inspectFilm, renderFilm, requireDuration } from '../media/keepsake.js';
import { atomic } from '../store/database.js';
import { acceptPlay, currentPlay, grant } from '../store/grants.js';
import {
  closeSave,
  discardSaveFile,
  renderJobs,
  runCleanupSweep,
  savePath,
  saveTransfers,
} from '../store/cleanup.js';
import {
  claimDispatch,
  getSave,
  hash,
  insertOffer,
  requireStage,
  saveView,
  type Offer,
  type Save,
} from '../store/saves.js';
import { validAlias } from './comparison.js';
import { assertExactKeys, ApiError } from './errors.js';
import { parseAction, serveCut } from './grants.js';
import { requireIdempotency, requireIfMatch } from './middleware.js';

interface Context extends Authority {
  role: 'a' | 'b';
  consentPeer?: ScopePeer | undefined;
  outputAlias?: string | undefined;
}
const session = (req: Request) => req.countershotSession!.tokenHash;
const iso = (ctx: Context) => new Date(ctx.clock()).toISOString();
const route = (s: Save, op: string) => '/saves/' + s.id + '/' + op;
function stale(): never {
  throw new ApiError(
    'conflict',
    'This copy is no longer available.',
    'Check the folder and sharing permissions.',
  );
}
function boxOf(ctx: Context) {
  const box = ctx.peer?.box;
  if (!box || (box.outputAlias !== ctx.outputAlias && ctx.outputAlias !== undefined)) return stale();
  return box;
}
async function send(ctx: Context, url: string, init: RequestInit) {
  const r = await ctx.consentPeer?.saveRequest?.(url, init);
  if (!r?.ok) {
    await r?.body?.cancel();
    return deny('service_unavailable');
  }
  return r;
}
const post = (value: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(value),
});
function receipt(ctx: Context, event: string, kind: string, s: Save, data: unknown) {
  const sender = ctx.role === 'a' ? 'b' : 'a';
  const previous = ctx.db
    .prepare('SELECT content_digest FROM event_receipts WHERE sender=? AND event_id=?')
    .get(sender, event);
  const digest = hash(JSON.stringify(data));
  if (previous) {
    if (previous.content_digest !== digest) stale();
    return;
  }
  ctx.db
    .prepare(
      `INSERT INTO event_receipts(sender,event_id,audience,stream_key,sequence,resource_revision,kind,applied_status,content_digest,applied_at)
 VALUES(?,?,?,?,1,1,?,'applied',?,?)`,
    )
    .run(sender, event, ctx.role, 'save:' + s.id, kind, digest, iso(ctx));
}
// Save events have their own sequence. Never advance the wish's progress stream.
async function notify(ctx: Context, id: string) {
  const { db } = ctx,
    s = getSave(db, id),
    t = s.terms;
  if (t.format !== 'combined' || s.notified === s.state) return;
  const fromB = ctx.role === 'b';
  if (!fromB && !['cancelled', 'declined', 'expired'].includes(s.state)) return;
  const eventId = hash(id + ':' + ctx.role + ':' + s.state);
  const body = {
    eventId,
    operationId: id,
    kind: 'save.status',
    saveRevision: 1,
    state: s.state,
    binding: hash(JSON.stringify(t)),
    ...(s.state === 'offered' ? { terms: t } : {}),
  };
  const r = await send(ctx, fromB ? '/events' : route(s, 'close'), post(body));
  const ack = (await r.json()) as { eventId: string };
  if (ack.eventId !== eventId) stale();
  db.prepare('UPDATE saves SET notified=?,retries=0,retry_at=NULL WHERE id=? AND state=?').run(
    s.state,
    id,
    s.state,
  );
}
async function finish(ctx: Context, id: string, state: 'declined' | 'cancelled' | 'expired' | 'checking') {
  atomic(ctx.db, () => closeSave(ctx.db, ctx.clock, id, state));
  await runCleanupSweep(ctx.db, ctx.clock);
  await notify(ctx, id).catch(() => {});
}
async function readStream(
  reader: AsyncIterable<Uint8Array>,
  count: number,
  digest: string,
  check: () => void,
) {
  if (!Number.isSafeInteger(count) || count <= 0 || count >= RENDER_MAX_BYTES) stale();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of reader) {
    check();
    size += chunk.length;
    if (size > count) stale();
    chunks.push(chunk);
  }
  check();
  return exactBytes(Buffer.concat(chunks), digest, count);
}
function renderTerms(t: Offer) {
  const { saveRevision, grantAlias, grantRevision, pairRevision, wishRevision, renderGrantId } = t;
  return { saveRevision, grantAlias, grantRevision, pairRevision, wishRevision, renderGrantId };
}
async function checkB(ctx: Context, s: Save, read = false) {
  const init = post(renderTerms(s.terms));
  init.headers = {
    ...init.headers,
    'x-save-binding': hash(JSON.stringify(s.terms)),
    ...(!read ? { 'x-check-only': '1' } : {}),
  };
  return send(ctx, route(s, 'render'), init);
}
function filmTerms(s: Save) {
  return {
    saveRevision: 1,
    binding: hash(JSON.stringify(s.terms)),
    digest: s.digest,
    bytes: s.bytes,
    decision: s.transfer_id,
    approvedAt: s.transfer_at,
  };
}
async function checkA(ctx: Context, s: Save, expected = filmTerms(s)) {
  const r = await send(ctx, route(s, 'active'), { method: 'GET' });
  if (JSON.stringify(await r.json()) !== JSON.stringify(expected)) stale();
}
function job(ctx: Context, id: string) {
  const file = savePath(ctx.db, id);
  if (renderJobs.has(file)) stale();
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const controller = new AbortController();
  renderJobs.set(file, controller);
  return { file, signal: controller.signal };
}
async function prepareFilm(ctx: Context, s: Save) {
  const { db, clock } = ctx,
    t = s.terms;
  const { source, view } = await activeSource(ctx, t);
  const check = () => requireStage(db, clock(), s.id, 'offered');
  const r = await checkB(ctx, s, true);
  if (
    !r.body ||
    Number(r.headers.get('content-length')) !== t.releaseBytes ||
    r.headers.get('content-type') !== 'video/mp4'
  )
    stale();
  const bytes = await readStream(r.body, t.releaseBytes, t.releaseDigest, check);
  const { file, signal } = job(ctx, s.id),
    input = savePath(db, s.id, true);
  try {
    check();
    fs.writeFileSync(input, bytes, { flag: 'wx', mode: 0o600 });
    const result = await renderFilm(source.privatePath, input, file, view.startA, t.durationMs, signal);
    await stageMedia(file);
    await activeSource(ctx, t);
    await checkB(ctx, s);
    atomic(db, () => {
      check();
      keepMedia(db, file);
      db.prepare("UPDATE saves SET digest=?,bytes=?,state='alex_review' WHERE id=?").run(
        result.digest,
        result.byteCount,
        s.id,
      );
    });
  } finally {
    renderJobs.delete(file);
    discardSaveFile(db, clock, s.id, true);
    await runCleanupSweep(db, clock);
  }
}
function validateOffer(raw: unknown, id: string) {
  const t = assertExactKeys(raw, [
    'saveId',
    'saveRevision',
    'format',
    'grantAlias',
    'grantRevision',
    'pairAlias',
    'pairRevision',
    'wishAlias',
    'wishRevision',
    'aVersionRef',
    'releaseDigest',
    'releaseBytes',
    'startRelMs',
    'durationMs',
    'label',
    'expiry',
    'purpose',
    'recipient',
    'soundtrack',
    'layout',
    'destinationBinding',
    'renderGrantId',
  ]) as unknown as Offer;
  if (
    t.saveId !== id ||
    t.saveRevision !== 1 ||
    !validAlias(t.renderGrantId) ||
    !Number.isSafeInteger(t.releaseBytes) ||
    t.releaseBytes < 1 ||
    t.releaseBytes >= RENDER_MAX_BYTES ||
    !/^[a-f0-9]{64}$/.test(t.releaseDigest) ||
    !/^[a-f0-9]{64}$/.test(t.destinationBinding)
  )
    stale();
  requireDuration(t.durationMs);
  return t;
}
function incoming(ctx: Context, raw: unknown, alias?: string) {
  const { db, clock } = ctx;
  const body = assertExactKeys(raw, [
    'eventId',
    'operationId',
    'kind',
    'saveRevision',
    'state',
    'binding',
    'terms',
  ]);
  const { eventId, operationId: id, state } = body;
  if (
    typeof id !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(id) ||
    body.kind !== 'save.status' ||
    body.saveRevision !== 1 ||
    typeof state !== 'string' ||
    eventId !== hash(id + ':' + (ctx.role === 'a' ? 'b' : 'a') + ':' + state) ||
    (alias && alias !== id)
  )
    stale();
  const fresh = atomic(db, () => {
    const exists = db.prepare('SELECT 1 FROM saves WHERE id=?').get(id);
    if (!exists && ctx.role === 'a' && state === 'offered') {
      const terms = validateOffer(body.terms, id);
      localSource(db, clock(), terms);
      insertOffer(db, terms, null);
    }
    const s = getSave(db, id);
    if (body.binding !== hash(JSON.stringify(s.terms)) || s.terms.format !== 'combined') stale();
    receipt(ctx, String(eventId), 'save.status', s, body);
    if (state === 'declined' || state === 'cancelled' || state === 'expired') closeSave(db, clock, id, state);
    else if (ctx.role !== 'a') stale();
    else if (state === 'verified' || state === 'checking') {
      if (state === 'verified' && s.state === 'checking')
        db.prepare("UPDATE saves SET state='verified' WHERE id=?").run(id);
      else closeSave(db, clock, id, state);
    } else if (state === 'jo_review' && s.state === 'sending') {
      db.prepare("UPDATE saves SET state='jo_review' WHERE id=?").run(id);
      discardSaveFile(db, clock, id);
    } else if (!['jo_review', 'offered'].includes(state)) stale();
    return !exists;
  });
  return { fresh, id, eventId };
}
export function mountSaveStatus(app: Express, auth: RequestHandler, ctx: Context) {
  app.post('/events', auth, async (req, res, next) => {
    if (req.body?.kind !== 'save.status') return next();
    if (res.locals.peerSender !== 'b') return deny();
    const { fresh, id, eventId } = incoming(ctx, req.body);
    if (fresh) {
      try {
        await prepareFilm(ctx, getSave(ctx.db, id));
      } catch {
        await finish(ctx, id, 'cancelled');
        return stale();
      }
    }
    await runCleanupSweep(ctx.db, ctx.clock);
    res.json({ eventId, status: 'applied', appliedRevision: 1 });
  });
  app.get('/saves/:alias/active', auth, async (req, res) => {
    if (res.locals.peerSender !== 'b') return deny();
    const s = getSave(ctx.db, String(req.params.alias));
    await activeSource(ctx, s.terms);
    const active = requireStage(ctx.db, ctx.clock(), s.id, 'sending', 'jo_review');
    if (
      !active.actor ||
      !liveSession(ctx.db, active.actor, ctx.clock()) ||
      active.decision !== 'allow_transfer'
    )
      return deny();
    res.json(filmTerms(active));
  });
}
async function currentB(ctx: Context, s: Save) {
  // Both validations must finish within the same short playback lease.
  // Recheck the release after the slower of the two independent reads.
  const [, release] = await Promise.all([
    checkDestination(boxOf(ctx), s),
    releaseForSave(ctx, s.terms),
  ]);
  release.recheck();
  return release;
}
export function mountSaveExchange(app: Express, auth: RequestHandler, ctx: Context) {
  const { db, clock } = ctx;
  app.post('/saves/:alias/close', auth, async (req, res) => {
    if (res.locals.peerSender !== 'a') return deny();
    const { eventId } = incoming(ctx, req.body, String(req.params.alias));
    await runCleanupSweep(db, clock);
    res.json({ eventId, status: 'applied', appliedRevision: 1 });
  });
  app.post('/saves/:alias/render', auth, async (req, res) => {
    if (res.locals.peerSender !== 'a') return deny();
    const s = requireStage(db, clock(), String(req.params.alias), 'offered');
    if (
      s.terms.format !== 'combined' ||
      req.headers['x-save-binding'] !== hash(JSON.stringify(s.terms)) ||
      JSON.stringify(req.body) !== JSON.stringify(renderTerms(s.terms))
    )
      return deny();
    const check = await currentB(ctx, s);
    const guard = () => {
      check.recheck();
      requireStage(db, clock(), s.id, 'offered');
    };
    guard();
    if (req.headers['x-check-only'] === '1') return res.status(204).end();
    if (req.headers.range) return deny();
    await serveCut(req, res, check.bytes!, guard);
  });
  app.post('/saves/:alias/film', auth, async (req, res) => {
    if (res.locals.peerSender !== 'a' || req.headers['content-type'] !== 'video/mp4') return deny();
    const s = requireStage(db, clock(), String(req.params.alias), 'offered');
    let meta;
    try {
      meta = JSON.parse(String(req.headers['x-film']));
    } catch {
      return deny();
    }
    const { decision, digest, bytes, approvedAt } = assertExactKeys(meta, [
      'saveRevision',
      'binding',
      'digest',
      'bytes',
      'decision',
      'approvedAt',
    ]);
    if (
      s.terms.format !== 'combined' ||
      !validAlias(decision) ||
      typeof digest !== 'string' ||
      !/^[a-f0-9]{64}$/.test(digest) ||
      typeof approvedAt !== 'string' ||
      typeof bytes !== 'number' ||
      Number(req.headers['content-length']) !== bytes ||
      bytes >= RENDER_MAX_BYTES
    )
      return deny();
    const expected = { ...filmTerms(s), decision, digest, bytes, approvedAt };
    if (JSON.stringify(meta) !== JSON.stringify(expected)) return deny();
    const pre = await currentB(ctx, s);
    await checkA(ctx, s, expected);
    const check = () => {
      requireStage(db, clock(), s.id, 'offered');
      pre.recheck();
    };
    check();
    const film = await readStream(req, bytes, digest, check);
    const { file, signal } = job(ctx, s.id);
    try {
      fs.writeFileSync(file, film, { flag: 'wx', mode: 0o600 });
      const inspected = await inspectFilm(file, s.terms.durationMs, signal);
      if (inspected.digest !== digest || inspected.byteCount !== bytes) stale();
      await stageMedia(file);
      const fresh = await currentB(ctx, s);
      await checkA(ctx, s, expected);
      atomic(db, () => {
        fresh.recheck();
        requireStage(db, clock(), s.id, 'offered');
        keepMedia(db, file);
        db.prepare(
          "UPDATE saves SET digest=?,bytes=?,transfer_id=?,transfer_at=?,state='jo_review',retries=0,retry_at=NULL WHERE id=?",
        ).run(digest, bytes, decision, approvedAt, s.id);
        receipt(ctx, decision, 'save.film', s, expected);
      });
    } catch {
      atomic(db, () => closeSave(db, clock, s.id, 'cancelled'));
      return stale();
    } finally {
      renderJobs.delete(file);
      await runCleanupSweep(db, clock);
    }
    res.json({ eventId: decision, status: 'applied', appliedRevision: 1 });
  });
}

async function sent(ctx: Context, s: Save) {
  const r = await send(ctx, '/receipts/' + s.transfer_id, { method: 'GET' });
  const ack = (await r.json()) as { eventId: string; appliedRevision: number; status: string };
  if (ack.eventId !== s.transfer_id || !['unknown', 'applied'].includes(ack.status)) stale();
  return ack.status === 'applied' && ack.appliedRevision === 1;
}
async function transfer(ctx: Context, s: Save) {
  const { db, clock } = ctx;
  if (!(await sent(ctx, s))) {
    const bytes = await filmBytes(savePath(db, s.id), s.digest, s.bytes);
    await activeSource(ctx, s.terms);
    await checkB(ctx, s);
    const current = requireStage(db, clock(), s.id, 'sending');
    if (!current.actor || !liveSession(db, current.actor, clock()) || current.decision !== 'allow_transfer')
      stale();
    const controller = new AbortController();
    saveTransfers.set(savePath(db, s.id), controller);
    try {
      const reply = await send(ctx, route(s, 'film'), {
        method: 'POST',
        headers: { 'content-type': 'video/mp4', 'x-film': JSON.stringify(filmTerms(s)) },
        body: new Uint8Array(bytes),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(Math.max(1, s.expiry - clock()))]),
      });
      if (((await reply.json()) as { eventId: string }).eventId !== s.transfer_id) stale();
    } catch {
      if (!(await sent(ctx, s))) stale();
    } finally {
      saveTransfers.delete(savePath(db, s.id));
    }
  }
  atomic(db, () => {
    if (
      db
        .prepare("UPDATE saves SET state='jo_review',retries=0,retry_at=NULL WHERE id=? AND state='sending'")
        .run(s.id).changes
    )
      discardSaveFile(db, clock, s.id);
  });
  await runCleanupSweep(db, clock);
}
async function reconcile(ctx: Context, s: Save) {
  const { db, clock } = ctx;
  if (
    s.dispatch_at === null ||
    s.decision !== 'authorize_upload' ||
    !['checking', 'dispatching'].includes(s.state)
  )
    return;
  const hit = await verifyOutput(boxOf(ctx), s);
  atomic(db, () => {
    closeSave(db, clock, s.id, 'verified');
    db.prepare(
      "UPDATE saves SET state='verified',receipt=?,retries=0,retry_at=NULL WHERE id=? AND receipt IS NULL",
    ).run(JSON.stringify({ ...hit, verifiedAt: iso(ctx) }), s.id);
  });
  await runCleanupSweep(db, clock);
  await notify(ctx, s.id).catch(() => {});
}
async function dispatch(ctx: Context, s: Save, bytes: Buffer) {
  const { db, clock } = ctx;
  const controller = new AbortController();
  saveTransfers.set(savePath(db, s.id), controller);
  try {
    await uploadOnce(
      boxOf(ctx),
      s,
      bytes,
      AbortSignal.any([controller.signal, AbortSignal.timeout(Math.max(1, s.expiry - clock()))]),
    );
    await reconcile(ctx, getSave(db, s.id));
  } catch {
    await finish(ctx, s.id, 'checking');
  } finally {
    saveTransfers.delete(savePath(db, s.id));
  }
}
// Each durable row doubles as its outgoing work record. Only peer deliveries
// may be repeated. A crash after claiming Box dispatch always leads to reads.
export async function recoverSaves(ctx: Context, startup = false) {
  const { db, clock } = ctx;
  for (const row of db
    .prepare(
      `SELECT id FROM saves WHERE (retry_at IS NULL OR retry_at<=?) AND retries<4 AND
 (state IN ('sending','checking','dispatching') OR (state='offered' AND notified IS NULL) OR
 (closed_at IS NOT NULL AND notified IS NOT state AND json_extract(terms,'$.format')='combined'
 AND (destination IS NOT NULL OR state IN ('cancelled','expired','declined')))) ORDER BY expiry DESC LIMIT 24`,
    )
    .all(clock())) {
    const s = getSave(db, String(row.id));
    if (s.state === 'dispatching' && (startup || clock() - s.dispatch_at! > 65000))
      await finish(ctx, s.id, 'checking');
    if (s.state === 'dispatching') {
      if (getSave(db, s.id).state === 'checking') await reconcile(ctx, getSave(db, s.id)).catch(() => {});
      continue;
    }
    if (s.state === 'offered' && ctx.role === 'a') {
      if (startup) await finish(ctx, s.id, 'cancelled');
      continue;
    }
    if (ctx.role === 'a' && s.state === 'checking') continue;
    if (
      !db
        .prepare(
          'UPDATE saves SET retries=retries+1,retry_at=? WHERE id=? AND state=? AND (retry_at IS NULL OR retry_at<=?)',
        )
        .run(clock() + 65000, s.id, s.state, clock()).changes
    )
      continue;
    try {
      if (s.state === 'sending') await transfer(ctx, s);
      else if (s.state === 'checking' && ctx.role === 'b') await reconcile(ctx, s);
      else await notify(ctx, s.id);
    } catch {
      if (s.retries >= 3 && s.closed_at === null) await finish(ctx, s.id, 'cancelled');
    }
  }
}
async function live(ctx: Context, s: Save, withBytes = false) {
  const { db, clock } = ctx;
  const stage = ctx.role === 'a' ? 'alex_review' : 'jo_review';
  const start = clock(),
    mono = performance.now();
  requireStage(db, start, s.id, stage);
  try {
    const film =
      withBytes && s.terms.format === 'combined'
        ? await filmBytes(savePath(db, s.id), s.digest, s.bytes)
        : null;
    const check = ctx.role === 'b' ? await currentB(ctx, s) : null;
    if (ctx.role === 'a') {
      await activeSource(ctx, s.terms);
      await checkB(ctx, s);
    } else if (s.terms.format === 'combined') await checkA(ctx, s);
    const guard = () => {
      if (performance.now() - mono >= 2000 || clock() >= start + 2000) stale();
      requireStage(db, clock(), s.id, stage);
      if (check) check.recheck();
      else localSource(db, clock(), s.terms);
    };
    guard();
    return { guard, bytes: film ?? check?.bytes, expires: Math.min(s.expiry, start + 2000) };
  } catch {
    // A racing second confirmation cannot close an already claimed dispatch.
    if (getSave(db, s.id).state === stage) await finish(ctx, s.id, 'cancelled');
    return stale();
  }
}
// Captions stay local to the owner of the soundtrack, outside the MP4.
function captions(ctx: Context, s: Save) {
  const { db, clock, role } = ctx;
  const local = role === 'a' ? localSource(db, clock(), s.terms) : null;
  if (role === 'b' && s.terms.format === 'combined') return [];
  const version = local?.source.versionId ?? s.destination?.source?.version;
  const start = local?.view.startA ?? s.destination?.source?.startMs;
  if (!version || start === undefined) return [];
  const row = db.prepare('SELECT cues_json FROM caption_tracks WHERE version_id=?').get(version);
  const cues = JSON.parse(String(row?.cues_json ?? '[]')) as {
    startMs: number;
    endMs: number;
    text: string;
  }[];
  return cues
    .filter((c) => c.startMs >= start && c.endMs <= start + s.terms.durationMs)
    .map((c) => ({ ...c, startMs: c.startMs - start, endMs: c.endMs - start }));
}
function identify(ctx: Context, req: Request) {
  const s = getSave(ctx.db, String(req.params.id));
  if ((ctx.role === 'a') !== (s.destination === null)) return deny();
  return s;
}
export function mountSaves(
  api: Router,
  ctx: Context & { requireSession: RequestHandler; requireCsrf: RequestHandler },
) {
  const { db, clock, role, requireSession, requireCsrf } = ctx;
  const write = [
    requireSession,
    requireCsrf,
    requireIdempotency({
      db,
      actorOf: session,
      receipt: (payload) => ({ saveId: (payload as { saveId: string }).saveId }),
      replay: (body, res) => {
        res.json(saveView(getSave(db, String(body.saveId)), session(res.req)));
      },
    }),
  ];
  const stage = role === 'a' ? 'alex_review' : 'jo_review';
  const view = (req: Request, id: string) => saveView(getSave(db, id), session(req));
  if (role === 'b')
    api.post('/grants/:id/saves', ...write, async (req, res) => {
      const { releaseRevision, format, outputAlias, renderPermission } = assertExactKeys(req.body, [
        'releaseRevision',
        'format',
        'outputAlias',
        'renderPermission',
      ]);
      const g = grant(db, String(req.params.id));
      if (
        !g ||
        g.revision !== releaseRevision ||
        !ctx.outputAlias ||
        ctx.outputAlias !== outputAlias ||
        !(
          (format === 'excerpt' && renderPermission === undefined) ||
          (format === 'combined' && renderPermission === true)
        )
      )
        return stale();
      requireIfMatch(req, String(g.revision));
      const d = await destination(boxOf(ctx), ctx.outputAlias).catch(stale);
      const t = offer(g, format, d, clock());
      if (format === 'combined') requireDuration(t.durationMs);
      const check = await releaseForSave(ctx, t);
      atomic(db, () => {
        check.recheck();
        if (!liveSession(db, session(req), clock())) stale();
        insertOffer(db, t, d);
      });
      await notify(ctx, t.saveId).catch(() => {});
      res.status(201).set('ETag', '"1"').json(view(req, t.saveId));
    });
  api.get('/saves', requireSession, async (req, res) => {
    let output;
    if (role === 'b' && req.query.destination === '1' && ctx.outputAlias) {
      const box = boxOf(ctx);
      const d = await destination(box, ctx.outputAlias).catch(stale);
      output = { outputAlias: d.alias, folder: d.name, simulated: !!box.simulated };
    }
    const items = db
      .prepare('SELECT id FROM saves ORDER BY rowid DESC')
      .all()
      .map((r) => view(req, String(r.id)));
    res.json({ items, ...output });
  });
  api.get('/saves/:id', requireSession, async (req, res) => {
    const s = identify(ctx, req);
    if (role === 'b' && s.state === 'checking') await reconcile(ctx, s).catch(() => {});
    res.set('ETag', '"1"').json(view(req, s.id));
  });
  api.delete('/saves/:id', ...write, async (req, res) => {
    const s = identify(ctx, req);
    requireIfMatch(req, '1');
    if (s.closed_at === null) await finish(ctx, s.id, 'cancelled');
    res.json(view(req, s.id));
  });
  api.post('/saves/:id/authorize', requireSession, requireCsrf, async (req, res) => {
    const s = identify(ctx, req);
    requireIfMatch(req, '1');
    const { saveRevision, ...rest } = assertExactKeys(req.body, [
      'grantAlias',
      'grantRevision',
      'saveRevision',
      'playId',
      'sequence',
      'action',
    ]);
    const p = parseAction(rest);
    if (
      saveRevision !== 1 ||
      s.terms.grantAlias !== p.grantAlias ||
      s.terms.grantRevision !== p.grantRevision
    )
      stale();
    const { guard, expires } = await live(ctx, s);
    atomic(db, () => {
      guard();
      if (!liveSession(db, session(req), clock())) deny();
      acceptPlay(db, session(req), { ...p, grantAlias: s.id }, clock(), expires);
    });
    res.json({
      ...(p.action === 'start' ? { cues: captions(ctx, s) } : {}),
      playId: p.playId,
      sequence: p.sequence,
      grantRevision: p.grantRevision,
      saveRevision,
      validForMs: expires - clock(),
      expiresAt: new Date(expires).toISOString(),
    });
  });
  api.get('/saves/:id/preview', requireSession, async (req, res) => {
    const s = identify(ctx, req),
      token = session(req);
    const play = currentPlay(db, s.id, token, clock());
    if (!play) return deny();
    const { bytes, guard } = await live(ctx, s, true);
    if (!bytes) return deny();
    await serveCut(
      req,
      res,
      bytes,
      () => {
        guard();
        if (
          !liveSession(db, token, clock()) ||
          currentPlay(db, s.id, token, clock())?.play_id !== play.play_id
        )
          deny();
      },
      (start, end) => {
        if (db.isOpen && start === 0 && end === s.bytes)
          db.prepare(
            'UPDATE saves SET acknowledged=CASE WHEN preview_session=? THEN acknowledged END,preview_session=? WHERE id=? AND state=?',
          ).run(token, token, s.id, stage);
      },
    );
  });
  api.post('/saves/:id/acknowledge', ...write, async (req, res) => {
    const s = identify(ctx, req);
    requireIfMatch(req, '1');
    const { digest, saveRevision } = assertExactKeys(req.body, ['digest', 'saveRevision']);
    if (saveRevision !== 1 || s.digest !== digest || s.preview_session !== session(req)) return stale();
    const check = await live(ctx, s);
    atomic(db, () => {
      check.guard();
      if (
        !liveSession(db, session(req), clock()) ||
        !db
          .prepare('UPDATE saves SET acknowledged=coalesce(acknowledged,?) WHERE id=? AND preview_session=?')
          .run(iso(ctx), s.id, session(req)).changes
      )
        stale();
    });
    res.json(view(req, s.id));
  });
  api.post('/saves/:id/decision', ...write, async (req, res) => {
    const s = identify(ctx, req);
    requireIfMatch(req, '1');
    const { digest, saveRevision, decision } = assertExactKeys(req.body, [
      'digest',
      'saveRevision',
      'decision',
    ]);
    if (saveRevision !== 1) stale();
    const validate = (current: Save) =>
      exactDecision(db, current, role, clock(), session(req), decision, digest);
    validate(s);
    if (decision === 'decline') {
      atomic(db, () => {
        validate(getSave(db, s.id));
        db.prepare("UPDATE saves SET decision='decline',decided_at=? WHERE id=?").run(iso(ctx), s.id);
        closeSave(db, clock, s.id, 'declined');
      });
      await runCleanupSweep(db, clock);
      await notify(ctx, s.id).catch(() => {});
    } else {
      const check = await live(ctx, s, true);
      atomic(db, () => {
        check.guard();
        validate(getSave(db, s.id));
        if (role === 'a') {
          db.prepare(
            "UPDATE saves SET state='sending',transfer_id=?,transfer_at=?,actor=?,decision='allow_transfer',decided_at=?,retry_at=?,retries=0 WHERE id=?",
          ).run(randomUUID(), iso(ctx), session(req), iso(ctx), clock() + 65000, s.id);
        } else claimDispatch(db, s, clock(), session(req));
      });
      if (role === 'a') await transfer(ctx, getSave(db, s.id)).catch(() => {});
      else await dispatch(ctx, getSave(db, s.id), check.bytes!);
    }
    res.json(view(req, s.id));
  });
}
