import type { DatabaseSync } from 'node:sqlite';

export interface StoredLandmark {
  hash: number;
  tMs: number;
}

export interface MatcherQueryRecord {
  queryAlias: string;
  pairAlias: string;
  pairRevision: number;
  wishAlias: string;
  wishRevision: number;
  saved: boolean;
  attempt: number;
  lengthMs: number;
  instantRelMs: number;
  extractorVersion: string;
  landmarks: StoredLandmark[];
  expiresAt: string;
}

export function storeQueryOnA(
  db: DatabaseSync,
  nowMs: number,
  input: {
    queryAlias: string;
    wishId: string;
    attempt: number;
    extractorVersion: string;
    lengthMs: number;
    instantRelMs: number;
    landmarks: StoredLandmark[];
    expiresAt: string;
  },
): void {
  db.prepare(
    `INSERT OR REPLACE INTO local_queries (
      query_alias, wish_id, attempt, extractor_version, length_ms, instant_rel_ms, landmarks_json, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.queryAlias,
    input.wishId,
    input.attempt,
    input.extractorVersion,
    input.lengthMs,
    input.instantRelMs,
    JSON.stringify(input.landmarks),
    input.expiresAt,
    new Date(nowMs).toISOString(),
  );
}

export function upsertLocalIndexOnB(
  db: DatabaseSync,
  nowMs: number,
  input: {
    versionId: string;
    collectionAlias: string;
    extractorVersion: string;
    landmarks: StoredLandmark[];
    durationMs: number;
  },
): void {
  db.prepare(
    `INSERT OR REPLACE INTO local_feature_index (
      version_id, collection_alias, extractor_version, landmarks_json, duration_ms, created_at
    ) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    input.versionId,
    input.collectionAlias,
    input.extractorVersion,
    JSON.stringify(input.landmarks),
    input.durationMs,
    new Date(nowMs).toISOString(),
  );
}

export function getLocalIndexOnB(
  db: DatabaseSync,
  versionId: string,
  expectedExtractorVersion: string,
): { versionId: string; durationMs: number; landmarks: StoredLandmark[] } | null {
  const row = db
    .prepare(
      'SELECT version_id, extractor_version, duration_ms, landmarks_json FROM local_feature_index WHERE version_id = ?',
    )
    .get(versionId) as unknown as
    | { version_id: string; extractor_version: string; duration_ms: number; landmarks_json: string }
    | undefined;
  if (!row) return null;
  if (row.extractor_version !== expectedExtractorVersion) {
    throw new Error(
      `Extractor version mismatch for ${versionId}: stored ${row.extractor_version}, expected ${expectedExtractorVersion}.`,
    );
  }
  return {
    versionId: row.version_id,
    durationMs: row.duration_ms,
    landmarks: JSON.parse(row.landmarks_json) as StoredLandmark[],
  };
}

export function storeQueryOnC(db: DatabaseSync, nowMs: number, input: MatcherQueryRecord): void {
  db.prepare(
    `INSERT OR REPLACE INTO matcher_queries (
      query_alias, pair_alias, pair_revision, wish_alias, wish_revision,
      saved, attempt, length_ms, instant_rel_ms, extractor_version,
      landmarks_json, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.queryAlias,
    input.pairAlias,
    input.pairRevision,
    input.wishAlias,
    input.wishRevision,
    input.saved ? 1 : 0,
    input.attempt,
    input.lengthMs,
    input.instantRelMs,
    input.extractorVersion,
    JSON.stringify(input.landmarks),
    input.expiresAt,
    new Date(nowMs).toISOString(),
  );
}

export function getQueryOnC(db: DatabaseSync, queryAlias: string): MatcherQueryRecord | null {
  const row = db.prepare('SELECT * FROM matcher_queries WHERE query_alias = ?').get(queryAlias) as unknown as
    | {
        query_alias: string;
        pair_alias: string;
        pair_revision: number;
        wish_alias: string;
        wish_revision: number;
        saved: number;
        attempt: number;
        length_ms: number;
        instant_rel_ms: number;
        extractor_version: string;
        landmarks_json: string;
        expires_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    queryAlias: row.query_alias,
    pairAlias: row.pair_alias,
    pairRevision: row.pair_revision,
    wishAlias: row.wish_alias,
    wishRevision: row.wish_revision,
    saved: row.saved === 1,
    attempt: row.attempt,
    lengthMs: row.length_ms,
    instantRelMs: row.instant_rel_ms,
    extractorVersion: row.extractor_version,
    landmarks: JSON.parse(row.landmarks_json) as StoredLandmark[],
    expiresAt: row.expires_at,
  };
}

export function expireQueriesOnC(db: DatabaseSync, nowMs: number) {
  const expired = db
    .prepare('SELECT query_alias FROM matcher_queries WHERE expires_at<=?')
    .all(new Date(nowMs).toISOString());
  for (const row of expired) deleteQueryOnC(db, String(row.query_alias), nowMs);
}

export function deleteQueryOnC(db: DatabaseSync, queryAlias: string, nowMs: number): boolean {
  db.prepare("INSERT OR IGNORE INTO terminal_scopes VALUES (?, 'deleted', 1, ?)").run(
    `query:${queryAlias}`,
    new Date(nowMs).toISOString(),
  );
  db.prepare(
    'DELETE FROM enrollment WHERE wish IN (SELECT wish_alias FROM matcher_queries WHERE query_alias=? AND saved=1)',
  ).run(queryAlias);
  const res = db.prepare('DELETE FROM matcher_queries WHERE query_alias = ?').run(queryAlias);
  return Number(res.changes) > 0;
}

export function purgeFeaturesForScope(db: DatabaseSync, pairAlias: string, wishAlias?: string): number {
  let deleted = 0;
  if (wishAlias) {
    deleted += Number(
      db.prepare('DELETE FROM matcher_queries WHERE pair_alias = ? AND wish_alias = ?').run(pairAlias, wishAlias)
        .changes,
    );
    deleted += Number(db.prepare('DELETE FROM local_queries WHERE wish_id = ?').run(wishAlias).changes);
  } else {
    deleted += Number(
      db
        .prepare(
          'DELETE FROM local_feature_index WHERE collection_alias IN (SELECT collection_alias FROM collections WHERE pair_alias = ?)',
        )
        .run(pairAlias).changes,
    );
    deleted += Number(db.prepare('DELETE FROM matcher_queries WHERE pair_alias = ?').run(pairAlias).changes);
    deleted += Number(
      db
        .prepare('DELETE FROM local_queries WHERE wish_id IN (SELECT wish_id FROM wishes WHERE pair_alias = ?)')
        .run(pairAlias).changes,
    );
  }
  return deleted;
}
