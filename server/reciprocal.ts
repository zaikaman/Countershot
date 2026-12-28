import type { DatabaseSync } from 'node:sqlite';
import { invalidateScope } from './agent/close.js';
import { retireRecording } from './http/recordings.js';
import type { AuthenticatedSession } from './http/session.js';
import type { LocalCluster } from './local-cluster.js';
import { atomic } from './store/database.js';
import {
  allowsBothWays,
  getCurrentPair,
  listOwnerRecordings,
  type RecordingVersionRecord,
  recordLocalPairConsent,
  recordPeerPairConsent,
  registerRecordingVersion,
} from './store/pairs.js';
import { reserveGeneration } from './store/windows.js';

// A and B describe the jobs in one search. Only the original workspace owns
// the friendship, permission lifetime, sign-in sessions and uploaded files.
export function mutualScope(primary: LocalCluster) {
  const now = Date.now();
  const a = getCurrentPair(primary.stores.a.db, now);
  const b = getCurrentPair(primary.stores.b.db, now);
  if (
    a?.status !== 'active' ||
    b?.status !== 'active' ||
    a.pairAlias !== b.pairAlias ||
    !a.featureProcessingConsent ||
    !b.featureProcessingConsent ||
    !a.aCollectionAlias ||
    !b.bCollectionAlias ||
    !allowsBothWays(primary.stores.a.db, a.pairAlias) ||
    !allowsBothWays(primary.stores.b.db, a.pairAlias)
  )
    return null;
  return {
    pairAlias: a.pairAlias,
    disclosureVersion: a.disclosureVersion,
    expiresAtIso: a.expiresAt < b.expiresAt ? a.expiresAt : b.expiresAt,
    a: b.bCollectionAlias,
    b: a.aCollectionAlias,
  };
}

export function syncLibrary(
  source: RecordingVersionRecord[],
  target: DatabaseSync,
  role: 'a' | 'b',
  collection: string | undefined,
) {
  const recordings = collection ? source : [];
  const current = listOwnerRecordings(target, role);
  const desired = new Set(recordings.map((item) => item.versionId));
  const present = new Set(current.map((item) => item.versionId));
  const removed = current.filter(
    (item) => !desired.has(item.versionId) || item.collectionAlias !== collection,
  );
  const added = recordings.filter(
    (item) => !present.has(item.versionId) || removed.some((r) => r.versionId === item.versionId),
  );
  if (!removed.length && !added.length) return;
  for (const item of removed) {
    retireRecording(target, role, item, Date.now);
    target.prepare('DELETE FROM recording_versions WHERE version_id=?').run(item.versionId);
  }
  for (const item of added) {
    if (role === 'b')
      target.prepare("DELETE FROM search_windows WHERE version=? AND state='deleted'").run(item.versionId);
    registerRecordingVersion(target, Date.parse(item.createdAt), {
      ...item,
      collectionAlias: collection!,
      ownerRole: role,
    });
  }
  if (role === 'b' && collection)
    target
      .prepare(
        "UPDATE search_generations SET state='preparing',verified_at=NULL,corpus=-1 WHERE collection=? AND retired_at IS NULL",
      )
      .run(collection);
}

// Recheck after every asynchronous pool acquisition. A disconnect or a renewal
// must retire the previous grants before any new search can start.
export function syncReciprocal(
  primary: LocalCluster,
  reverse: LocalCluster,
  records: (role: 'a' | 'b') => RecordingVersionRecord[],
) {
  const scope = mutualScope(primary);
  for (const role of ['a', 'b'] as const) {
    const peerRole = role === 'a' ? 'b' : 'a';
    const db = reverse.stores[role].db;
    atomic(db, () => {
      const now = Date.now();
      const old = getCurrentPair(db, now);
      if (
        old &&
        old.pairAlias !== scope?.pairAlias &&
        !db.prepare('SELECT 1 FROM terminal_scopes WHERE scope_key=?').get('pair:' + old.pairAlias)
      )
        invalidateScope(db, Date.now, {
          pairAlias: old.pairAlias,
          cause: old.status === 'expired' ? 'expired' : 'withdrawn',
        });
      if (scope && old?.pairAlias !== scope.pairAlias) {
        const collectionAlias = scope[role];
        recordLocalPairConsent(db, now, { ...scope, role, collectionAlias });
        recordPeerPairConsent(db, now, { ...scope, peerRole, scopeRevision: 1 });
        if (role === 'b') reserveGeneration(db, scope.pairAlias, 1, collectionAlias);
      }
      syncLibrary(scope ? records(role) : [], db, role, scope?.[role]);
    });
  }
  return !!scope;
}

// Only the workspace router can reach this app, after verifying the original
// session. Bind its CSRF token and deadlines to the same person in this search.
export function bindSession(
  db: DatabaseSync,
  session: AuthenticatedSession,
  role: 'a' | 'b' = session.role === 'a' ? 'b' : 'a',
) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO sessions(token_hash, owner_id, origin, csrf_token, issued_at, last_seen_at,
      idle_expires_at, absolute_expires_at, credential_version)
      SELECT ?, id, ?, ?, ?, ?, ?, ?, credential_version FROM owners WHERE role=?
      ON CONFLICT(token_hash) DO UPDATE SET idle_expires_at=excluded.idle_expires_at
      WHERE sessions.idle_expires_at != excluded.idle_expires_at`,
  ).run(
    session.tokenHash,
    session.origin,
    session.csrfToken,
    now,
    now,
    session.idleExpiresAt,
    session.absoluteExpiresAt,
    role,
  );
}
