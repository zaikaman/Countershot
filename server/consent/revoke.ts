import type { DatabaseSync } from 'node:sqlite';
import { closeScope } from '../agent/close.js';
import { grant } from '../store/grants.js';
import { changed } from '../store/reviews.js';

export function revoke(db: DatabaseSync, clock: () => number, alias: string, revision: number) {
  const g = grant(db, alias);
  if (!g || g.revision !== revision) return changed();
  const { pairAlias, pairRevision, wishAlias } = g.terms;
  closeScope(db, clock, { sender: 'b', audience: 'a', pairAlias, pairRevision, wishAlias, cause: 'revoked' });
}
