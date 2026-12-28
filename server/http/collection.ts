import type { RequestHandler, Router, Response } from 'express';
import { getCurrentPair } from '../store/pairs.js';
import { generation } from '../store/windows.js';
import { currentScan, nextCheck, iso } from '../store/scans.js';
import { resumeJob } from '../store/jobs.js';
import { binding, verifyBox, BoxFailure } from '../integrations/box.js';
import { runScan, type ScanContext } from '../agent/scan.js';
import { ApiError, assertExactKeys } from './errors.js';
import { requireIdempotency, requireIfMatch } from './middleware.js';

export function mountCollection(
  api: Router,
  ctx: ScanContext & { requireSession: RequestHandler; requireCsrf: RequestHandler },
) {
  const { db, clock, peer } = ctx;
  const conflict = () =>
    new ApiError('conflict', 'Collection access changed.', 'Reconnect the same account or disconnect and agree again.');
  const current = () => {
    const pair = getCurrentPair(db, clock());
    if (pair?.status !== 'active' || !pair.featureProcessingConsent) throw conflict();
    return pair;
  };
  const searchStatus = () => {
    const p = getCurrentPair(db, clock());
    const g = p?.status === 'active' ? generation(db, p.pairAlias) : undefined;
    const due = db
      .prepare(
        "SELECT MIN(due_at) due FROM cleanup_obligations WHERE target_ref LIKE 'windows:%' AND status!='verified'",
      )
      .get()?.due;
    const counts = db
      .prepare(
        "SELECT count(*) total,count(*) FILTER (WHERE state='visible') visible,count(*) FILTER (WHERE state='insufficient') skipped FROM search_windows WHERE generation=? AND state NOT IN ('retired','deleted')",
      )
      .get(g?.id ?? null)!;
    const scan = p ? currentScan(db, p.pairAlias) : null;
    return {
      state: p?.status !== 'active' ? 'retired' : scan ? 'incomplete' : (g?.state ?? 'preparing'),
      scopeRevision: p?.scopeRevision ?? null,
      prepared: counts.visible,
      expected: counts.total,
      insufficient: counts.skipped,
      verifiedAt: g ? db.prepare('SELECT verified_at FROM search_generations WHERE id=?').get(g.id)?.verified_at : null,
      removal: due ? (String(due) <= iso(clock()) ? 'overdue' : 'pending') : null,
    };
  };
  api.get('/collection/search', ctx.requireSession, (_req, res) => res.json(searchStatus()));
  const status = (res: Response) => {
    const pair = current();
    const alias = pair.pairAlias;
    const scan = currentScan(db, alias);
    const last = db
      .prepare('SELECT finished FROM scans WHERE pair=? AND corpus IS NOT NULL ORDER BY finished DESC LIMIT 1')
      .get(alias);
    const hasBox = !!db.prepare('SELECT 1 FROM box_bindings WHERE pair=?').get(alias);
    const paused = scan?.status === 'paused';
    const removals = db.prepare("SELECT MIN(due_at) due FROM cleanup_obligations WHERE status!='verified'").get()?.due;
    const following = !!db
      .prepare("SELECT 1 FROM wish_instructions WHERE pair_alias=? AND saved=1 AND state NOT IN ('closed','review')")
      .get(alias);
    res.set('ETag', '"' + pair.scopeRevision + '"').json({
      collectionRevision: pair.scopeRevision,
      search: searchStatus(),
      collectionAlias: pair.bCollectionAlias,
      source: hasBox ? 'box' : 'local',
      scope: hasBox ? 'account_read_write' : 'local_only',
      lastComplete: last?.finished ?? null,
      pausedCheckId: paused ? scan.id : null,
      state: paused ? 'paused' : scan ? 'incomplete' : last ? 'complete' : 'idle',
      reason: scan?.last_safe_error ?? null,
      nextRun: paused ? null : (scan?.next_run_at ?? (following ? nextCheck(clock(), pair.expiresAt) : null)),
      failures: db
        .prepare("SELECT count(*) n FROM observations WHERE pair=? AND outcome IN ('unsupported','failed')")
        .get(alias)?.n,
      removal: removals ? (String(removals) <= iso(clock()) ? 'overdue' : 'pending') : null,
    });
  };
  api.get('/collection/status', ctx.requireSession, (_req, res) => status(res));
  for (const action of ['check', 'resume']) {
    api.post(
      '/collection/' + action,
      ctx.requireSession,
      ctx.requireCsrf,
      requireIdempotency({
        db,
        actorOf: (req) => req.countershotSession!.ownerId,
        replay: (_body, res) => status(res),
      }),
      async (req, res) => {
        const resume = action === 'resume';
        const body = assertExactKeys(req.body, resume ? ['collectionRevision', 'pausedCheckId'] : []);
        const pair = current();
        requireIfMatch(req, String(pair.scopeRevision));
        const scan = currentScan(db, pair.pairAlias);
        if (resume) {
          if (
            !scan ||
            scan.status !== 'paused' ||
            body.collectionRevision !== pair.scopeRevision ||
            body.pausedCheckId !== scan.id
          )
            throw conflict();
          try {
            const source = binding(db, pair.pairAlias, peer.box);
            if (source) await verifyBox(source);
          } catch (err) {
            if (err instanceof BoxFailure && err.reason === 'account') throw conflict();
            throw new ApiError(
              'service_unavailable',
              'Access could not be verified.',
              'Ask the operator to reconnect the original account.',
            );
          }
          if (current().pairAlias !== pair.pairAlias || !resumeJob(db, clock, scan.id)) throw conflict();
        } else if (scan?.status === 'paused') throw conflict();
        await runScan(ctx, 'manual', { prepare: true });
        status(res);
      },
    );
  }
}
