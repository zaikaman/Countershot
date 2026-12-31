import type { Express, Request, Response, RequestHandler, Router } from 'express';
import type { PlaybackAction, ReleaseScope } from '../../shared/contracts.js';
import { reconcileScope } from '../agent/close.js';
import { authorize, deny, type Authority } from '../consent/authorize.js';
import { revoke } from '../consent/revoke.js';
import { atomic } from '../store/database.js';
import { acceptPlay, acceptStart, currentPlay, grant } from '../store/grants.js';
import { validAlias, validRevision } from './comparison.js';
import { ApiError, assertExactKeys } from './errors.js';
import { requireIfMatch } from './middleware.js';
import { parseSingleByteRange } from './recordings.js';
import type { ReviewRouteOptions } from './reviews.js';

export function parseAction(value: unknown): PlaybackAction {
  const p = assertExactKeys(value, ['grantAlias', 'grantRevision', 'playId', 'sequence', 'action']);
  if (
    !validAlias(p.grantAlias) ||
    !validRevision(p.grantRevision) ||
    !validAlias(p.playId) ||
    !validRevision(p.sequence) ||
    typeof p.action !== 'string' ||
    !['start', 'renew', 'replay', 'resume', 'seek', 'reentry'].includes(p.action)
  )
    throw new ApiError('bad_request', 'Invalid playback action.', 'Start again.');
  return p as unknown as PlaybackAction;
}

export async function writeChunk(res: Response, chunk: Uint8Array, check: () => void) {
  check();
  if (res.destroyed) throw Error('Disconnected');
  if (!res.write(chunk))
    await new Promise<void>((resolve, reject) => {
      const finish = () => {
        res.off('close', finish);
        res.off('drain', finish);
        if (res.destroyed) reject(Error('Disconnected'));
        else resolve();
      };
      res.once('drain', finish);
      res.once('close', finish);
    });
}

export async function serveCut(
  req: Request,
  res: Response,
  bytes: Buffer,
  check: () => void,
  delivered?: (start: number, end: number) => void,
) {
  check();
  const range = req.headers.range ? parseSingleByteRange(req.headers.range, bytes.length) : null;
  if (range === 'invalid') {
    res
      .status(416)
      .set('Content-Range', 'bytes */' + bytes.length)
      .end();
    return;
  }
  if (range) res.status(206).set('Content-Range', `bytes ${range.start}-${range.end}/${bytes.length}`);
  const data = range ? bytes.subarray(range.start, range.end + 1) : bytes;
  res.set({ 'Content-Type': 'video/mp4', 'Content-Length': String(data.length), 'Accept-Ranges': 'bytes' });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const timer = setInterval(() => {
    try {
      check();
    } catch {
      res.destroy();
    }
  }, 100);
  try {
    for (let i = 0; i < data.length; i += 65536) await writeChunk(res, data.subarray(i, i + 65536), check);
    check();
    if (delivered) res.once('finish', () => delivered(range?.start ?? 0, (range?.start ?? 0) + data.length));
    res.end();
  } finally {
    clearInterval(timer);
  }
}

export function mountGrants(api: Router, ctx: ReviewRouteOptions) {
  const { db, clock } = ctx;
  // An unreachable recipient must never hold up the owner's revoke controls.
  // Pair status polling and startup already retry outstanding deliveries.
  api.get('/grants', ctx.requireSession, (_req, res) => {
    const items = db
      .prepare('SELECT alias,revision,expiry,revoked_at,wish_alias FROM grants ORDER BY approved_at DESC')
      .all()
      .map((row) => {
        const g = grant(db, String(row.alias));
        const status = g ? 'active' : Date.parse(String(row.expiry)) <= clock() ? 'expired' : 'revoked';
        const removal = db
          .prepare(
            `SELECT c.status,b.obligation_id FROM cleanup_obligations c LEFT JOIN cleanup_breaches b ON b.obligation_id=c.id
        WHERE c.scope_key LIKE ? ORDER BY b.obligation_id IS NOT NULL DESC,c.status!='verified' DESC LIMIT 1`,
          )
          .get('wish:%:' + row.wish_alias);
        return {
          grantAlias: row.alias,
          revision: row.revision,
          expiry: row.expiry,
          status,
          recipientLabel: g?.terms.recipientLabel,
          label: g?.terms.label,
          durationMs:g?.terms.durationMs,
          cleanup: removal?.obligation_id ? 'overdue' : g ? 'retained' : (removal?.status ?? 'pending'),
        };
      });
    res.json({ items });
  });
  api.delete('/grants/:id', ctx.requireSession, ctx.requireCsrf, async (req, res) => {
    const alias = String(req.params.id);
    const g = grant(db, alias);
    if (!g) return deny();
    requireIfMatch(req, String(g.revision));
    revoke(db, clock, alias, g.revision);
    await reconcileScope(db, clock, ctx.consentPeer);
    res.status(204).end();
  });
}

function scopeOf(raw: unknown): ReleaseScope {
  const s = assertExactKeys(raw, [
    'wishAlias',
    'wishRevision',
    'pairAlias',
    'pairRevision',
    'aVersionRef',
    'sessionRef',
    'recipientLabel',
    'purpose',
    'rights',
  ]);
  if (
    !validAlias(s.sessionRef) ||
    !validAlias(s.wishAlias) ||
    !validAlias(s.pairAlias) ||
    !validRevision(s.wishRevision) ||
    !validRevision(s.pairRevision) ||
    !validAlias(s.aVersionRef)
  )
    return deny();
  return s as unknown as ReleaseScope;
}

export function mountReleases(app: Express, auth: RequestHandler, ctx: Authority) {
  const { db, clock } = ctx;
  app.post('/releases/:alias/authorize', auth, async (req, res) => {
    if (res.locals.peerSender !== 'a') return deny();
    const body = assertExactKeys(req.body, ['scope', 'action', 'generation']);
    const scope = scopeOf(body.scope),
      p = parseAction(body.action);
    if (p.grantAlias !== req.params.alias) return deny();
    const generation = body.generation;
    if (p.action === 'start' ? !validRevision(generation) : generation !== undefined) return deny();
    const requestedAt = clock();
    const check = await authorize(ctx, {
      kind: 'release',
      grantAlias: p.grantAlias,
      grantRevision: p.grantRevision,
      scope,
    });
    atomic(db, () => {
      check.recheck();
      if (validRevision(generation)) acceptStart(db, p.grantAlias, scope.sessionRef, generation);
      acceptPlay(db, scope.sessionRef, p, clock(), check.expires);
    });
    res.json({
      playId: p.playId,
      sequence: p.sequence,
      grantRevision: p.grantRevision,
      // A anchors the duration to the instant it sent the request. The same
      // provider check must not consume the lease at each relay.
      validForMs: Math.min(2000, check.expires - requestedAt),
      expiresAt: new Date(check.expires).toISOString(),
    });
  });
  app.get('/releases/:alias', auth, async (req, res) => {
    if (res.locals.peerSender !== 'a') return deny();
    let value: unknown;
    try {
      value = JSON.parse(String(req.headers['x-release-scope']));
    } catch {
      return deny();
    }
    const body = assertExactKeys(value, ['scope', 'grantRevision', 'playId', 'sequence']);
    const scope = scopeOf(body.scope),
      alias = String(req.params.alias);
    if (!validRevision(body.grantRevision) || !validRevision(body.sequence) || !validAlias(body.playId)) return deny();
    const sequence = body.sequence;
    const active = currentPlay(db, alias, scope.sessionRef, clock());
    if (
      !active ||
      active.play_id !== body.playId ||
      active.sequence !== sequence ||
      active.revision !== body.grantRevision
    )
      return deny();
    const check = await authorize(ctx, {
      kind: 'release',
      grantAlias: alias,
      grantRevision: body.grantRevision,
      scope,
    });
    const current = () => {
      check.recheck();
      const play = currentPlay(db, alias, scope.sessionRef, clock());
      if (!play || play.play_id !== body.playId || play.sequence < sequence || play.revision !== body.grantRevision)
        return deny();
    };
    await serveCut(req, res, check.bytes!, current, () => {
      if (!db.isOpen) return;
      db.prepare('UPDATE grants SET delivered_at=? WHERE alias=? AND delivered_at IS NULL AND revoked_at IS NULL').run(
        new Date(clock()).toISOString(),
        alias,
      );
    });
  });
}
