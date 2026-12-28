import type { Visitor } from '../store/sample.js';
import { getWishOnA, updateWishProgressOnA } from '../store/wishes.js';
import { getRecordingVersion } from '../store/pairs.js';
import { approvedView } from '../store/grants.js';
import { atomic } from '../store/database.js';
import type { StoredLandmark } from '../store/features.js';
import { getDefaultAnalysisWorkerPool, type WorkerCompareRequest } from '../media/analysis-worker.js';
import { loadThresholds } from '../media/compare.js';
import { project } from '../media/projection.js';
import { restoreApproval } from '../../shared/placement.js';
import { executeSearchOnB, type SearchPeerClient } from './search.js';
import type { ScopePeer } from './close.js';
import type { WishPeerClient } from './wishes.js';
import { deny } from '../consent/authorize.js';

// Resolve all three roles against this generation. No HTTP transport or service credentials.
export function localSearch(v: Visitor): SearchPeerClient & ScopePeer & WishPeerClient {
  const {
    db,
    store: { clock },
  } = v;
  const guard = () => {
    if (v.stop.signal.aborted || v.expires <= clock()) deny();
  };
  function query(alias: string) {
    guard();
    const q = db
      .prepare('SELECT * FROM local_queries WHERE query_alias=? AND expires_at>?')
      .get(alias, new Date(clock()).toISOString());
    if (!q) return deny();
    return {
      queryLandmarks: JSON.parse(String(q.landmarks_json)) as StoredLandmark[],
      instantRelMs: Number(q.instant_rel_ms),
      lengthMs: Number(q.length_ms),
    };
  }
  const local: SearchPeerClient & ScopePeer & WishPeerClient = {
    async putQueryOnC(alias) {
      query(alias);
    },
    async deleteQueryOnC(alias) {
      db.prepare('DELETE FROM local_queries WHERE query_alias=?').run(alias);
    },
    async checkActiveOnA(id, binding) {
      guard();
      const w = getWishOnA(db, id);
      if (!w) return deny();
      const release = approvedView(db, id, clock());
      if (
        binding &&
        (!release ||
          v.role !== 'alex' ||
          binding.sessionRef !== v.session ||
          release.grantAlias !== binding.grantAlias ||
          release.grantRevision !== binding.grantRevision)
      )
        return deny();
      return {
        active: ['searching', 'review', 'ready'].includes(w.state) && Date.parse(w.deadlineAt) > clock(),
        pairAlias: w.pairAlias,
        pairRevision: w.pairRevision,
        wishRevision: w.scopeRevision,
        aVersionRef: w.sourceVersionId,
        lengthMs: w.endMs - w.startMs,
        instantMs: w.selectedMs - w.startMs,
        queryAlias: w.queryAlias!,
        attempt: w.attemptsUsed,
        deadlineAt: w.deadlineAt,
      };
    },
    async featuresOnC(alias) {
      const q = query(alias);
      return project(q.queryLandmarks, 0, q.lengthMs);
    },
    async compareBatchOnC(p) {
      return getDefaultAnalysisWorkerPool().runCompare(
        {
          kind: 'compare',
          ...query(String(p.queryAlias)),
          thresholds: loadThresholds(),
          batchIndex: Number(p.batchIndex),
          batchTotal: Number(p.batchTotal),
          candidates: p.candidates as WorkerCompareRequest['candidates'],
        },
        v.stop.signal,
      );
    },
    sendRequestToB(p) {
      return executeSearchOnB(db, clock, local, { ...(p as Parameters<typeof executeSearchOnB>[3]), guard });
    },
    async postEvent(event) {
      guard();
      if (!event.wishAlias) return;
      const w = getWishOnA(db, event.wishAlias);
      if (w?.state !== 'review') return;
      const p = event.payload;
      if (event.kind === 'wish.unavailable') {
        updateWishProgressOnA(db, clock(), w.wishId, {
          state: p.state === 'miss' ? 'miss' : 'incomplete',
          statusMessage: 'View unavailable',
        });
      } else if (event.kind === 'wish.ready') {
        const source = getRecordingVersion(db, w.sourceVersionId)!;
        const placement = restoreApproval(
          {
            requestStartA: w.startMs,
            requestEndA: w.endMs,
            selectedA: w.selectedMs,
            durationA: source.durationMs,
          },
          { startRelMs: Number(p.startRelMs), durationMs: Number(p.durationMs), shiftMs: Number(p.shiftMs) },
        );
        const view = {
          ...p,
          ...placement,
          sourceVersionId: w.sourceVersionId,
          sourceLabel: source.perspectiveLabel,
          scopeRevision: w.scopeRevision,
          pairRevision: w.pairRevision,
        };
        atomic(db, () => {
          db.prepare('INSERT INTO releases VALUES(?,?,?,?)').run(
            w.wishId,
            String(p.grantAlias),
            JSON.stringify(view),
            event.expiry!,
          );
          updateWishProgressOnA(db, clock(), w.wishId, { state: 'ready', statusMessage: 'Jo shared a view' });
        });
      }
    },
  };
  return local;
}
