import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { allowsBothWays, getCurrentPair } from './store/pairs.js';
import { listPendingReviewsOnB, listWishesOnA, getWishInstructionOnB, getWishOnA } from './store/wishes.js';
import { grant } from './store/grants.js';
import { serializeWishForA } from './http/wishes.js';
import type { accountDirectory } from './workspace-accounts.js';

type Membership = ReturnType<ReturnType<typeof accountDirectory>['spaces']>[number];

// Read only the signed-in person's side of each exchange. Avoid starting the
// media workers and loopback servers for every friend on every inbox refresh.
export function snapshot(folder: string, read: (a: DatabaseSync, b: DatabaseSync) => void) {
  const a = new DatabaseSync(path.join(folder, 'a', 'store.sqlite'), { readOnly: true });
  try {
    const b = new DatabaseSync(path.join(folder, 'b', 'store.sqlite'), { readOnly: true });
    try {
      read(a, b);
    } finally {
      b.close();
    }
  } finally {
    a.close();
  }
}

export function readInbox(root: string, directory: DatabaseSync, members: Membership[]) {
  const now = Date.now();
  const connections: { id: string; pairAlias: string; canAsk: boolean }[] = [];
  const wishes: (ReturnType<typeof serializeWishForA> & {
      friend: { id: string; name: string; handle: string | null };
    })[] = [],
    reviews: unknown[] = [],
    shares: unknown[] = [],
    unavailable: string[] = [];
  for (const member of members) {
    if (!member.partner) continue;
    const { id, role } = member;
    const folder = path.join(root, id);
    const friend = { id, name: member.partner, handle: member.handle };
    const read = (a: DatabaseSync, b: DatabaseSync, mine: 'a' | 'b', alias: string) => {
      if (mine === 'a') {
        for (const w of listWishesOnA(a)) {
          if (w.pairAlias === alias) wishes.push({ ...serializeWishForA(a, w, now), friend });
        }
        return;
      }
      // This is a queue preview. The editor and all media reads still go
      // through the full two-party authorization check at their own routes.
      for (const r of listPendingReviewsOnB(b)) {
        const instruction = getWishInstructionOnB(b, r.wishAlias);
        const wish = getWishOnA(a, r.wishAlias);
        if (
          instruction?.pairAlias !== alias ||
          instruction.state !== 'review' ||
          wish?.pairAlias !== alias ||
          wish.state !== 'review' ||
          instruction.wishRevision !== wish.scopeRevision ||
          instruction.queryAlias !== wish.queryAlias ||
          Date.parse(r.deadlineAt) <= now ||
          !directory
            .prepare('SELECT 1 FROM video_access WHERE workspace=? AND version_id=?')
            .get(id, r.versionId)
        )
          continue;
        reviews.push({
          friend,
          reviewId: r.reviewId,
          question: r.question,
          updatedAt: r.updatedAt,
          versionId: r.versionId,
          instantOnBMs: r.instantOnBMs,
          perspectiveLabel: r.perspectiveLabel,
        });
      }
      for (const row of b
        .prepare('SELECT alias,approved_at FROM grants WHERE revoked_at IS NULL AND expiry>?')
        .all(new Date(now).toISOString())) {
        const g = grant(b, String(row.alias));
        if (g?.terms.pairAlias !== alias) continue;
        shares.push({
          friend,
          grantAlias: row.alias,
          revision: g.revision,
          label: g.terms.label,
          updatedAt: row.approved_at,
          expiry: g.expiry,
          durationMs: g.terms.durationMs,
        });
      }
    };
    try {
      snapshot(folder, (a, b) => {
        const first = getCurrentPair(a, now),
          second = getCurrentPair(b, now);
        if (
          first?.status !== 'active' ||
          second?.status !== 'active' ||
          !first.featureProcessingConsent ||
          !second.featureProcessingConsent ||
          first.pairAlias !== second.pairAlias
        )
          return;
        const alias = first.pairAlias;
        const mutual = allowsBothWays(a, alias) && allowsBothWays(b, alias);
        connections.push({ id, pairAlias: alias, canAsk: role === 'a' || mutual });
        read(a, b, role, alias);
        if (mutual && fs.existsSync(path.join(folder, 'reverse', 'b', 'store.sqlite'))) {
          snapshot(path.join(folder, 'reverse'), (ra, rb) => read(ra, rb, role === 'a' ? 'b' : 'a', alias));
        }
      });
    } catch {
      unavailable.push(id);
    }
  }
  return { connections, wishes, reviews, shares, unavailable };
}
