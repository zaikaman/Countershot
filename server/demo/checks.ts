import type { DemoCheck, DemoProgress } from '../../shared/demo-checks.js';
import { approvedView } from '../store/grants.js';
import { getCurrentPair } from '../store/pairs.js';
import { listWishesOnA } from '../store/wishes.js';
import type { openOwners } from './owner.js';
import type { Visit } from './slots.js';

type Owners = Awaited<ReturnType<typeof openOwners>>;

// A receipt describes the past. Only a current proposal or a matching,
// unexpired approval on both sides may suggest opening the inbox or player.
function currentAction({ cluster }: Owners, now: number): DemoProgress['current'] {
  const a = cluster.stores.a.db;
  const b = cluster.stores.b.db;
  const pair = getCurrentPair(b, now);
  if (!pair?.featureProcessingConsent || pair.status !== 'active') return 'closed';
  let current: DemoProgress['current'] = 'closed';
  for (const wish of listWishesOnA(a)) {
    if (wish.pairAlias !== pair.pairAlias || wish.pairRevision !== pair.scopeRevision ||
        wish.state === 'closed' || Date.parse(wish.deadlineAt) <= now) continue;
    if (wish.state === 'ready') {
      const view = approvedView(a, wish.wishId, now);
      if (view && b.prepare(`SELECT 1 FROM grants WHERE wish_alias=? AND alias=? AND revision=?
          AND revoked_at IS NULL AND expiry=?`).get(wish.wishId, view.grantAlias, view.grantRevision, view.expiry))
        return 'shared';
    } else if (b.prepare(`SELECT 1 FROM reviews r JOIN wish_instructions i USING(wish_alias)
        WHERE r.wish_alias=? AND r.state='pending' AND r.deadline_at>? AND i.state='review'
          AND i.wish_revision=? AND i.pair_revision=? AND i.pair_alias=?`)
        .get(wish.wishId, new Date(now).toISOString(), wish.scopeRevision, wish.pairRevision, wish.pairAlias)) {
      current = 'review';
    } else if (current === 'closed' && wish.keepLooking && wish.state !== 'review') {
      current = 'waiting';
    }
  }
  return current;
}

// Explicit allowlist. Jo's recording identity, arrival and comparison details
// stay private even as the contributor activity gains new fields.
export function requesterCheck({ status, queued, attempt, started, retry, checked, outcome, uncertain, reason }: DemoCheck): DemoCheck {
  return { status, queued, attempt, started, retry, checked, outcome, uncertain, ...(reason && { reason }) };
}

export function visibleChecks(owner: Owners, visit: Visit, now: number, searches?: number): DemoProgress {
  const common = { current: currentAction(owner, now), revision: visit.revision, searches };
  const checks = owner.queue.statuses(visit.role === 'b' && common.current !== 'closed');
  if (visit.role === 'b') return { ...common, role: 'b', checks };
  return {
    ...common,
    role: 'a',
    checks: checks.map(requesterCheck),
  };
}
