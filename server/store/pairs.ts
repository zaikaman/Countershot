import fs from 'node:fs';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

import { SEARCH_DISCLOSURE } from '../../shared/contracts.js';
export const DISCLOSURE_VERSION = SEARCH_DISCLOSURE;
export const DEFAULT_PAIR_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export interface PairRecord {
  pairAlias: string;
  scopeRevision: number;
  status: 'pending' | 'active' | 'withdrawn' | 'expired';
  purpose: string;
  disclosureVersion: string;
  aCollectionAlias: string | null;
  bCollectionAlias: string | null;
  aConsentedAt: string | null;
  bConsentedAt: string | null;
  aAcceptedRev: number | null;
  bAcceptedRev: number | null;
  featureProcessingConsent: boolean;
  expiresAt: string;
  withdrawnAt: string | null;
  updatedAt: string;
}

export interface RecordingVersionRecord {
  /** Owner library only. Legacy versions always have a sound track. */
  visualOnly?: true;
  versionId: string;
  recordingId: string;
  collectionAlias: string;
  ownerRole: 'a' | 'b';
  perspectiveLabel: string;
  byteSize: number;
  sha256: string;
  durationMs: number;
  width: number;
  height: number;
  displayWidth: number;
  displayHeight: number;
  rotationDeg: number;
  videoStartMs: number;
  audioStartMs: number;
  privatePath: string;
  isCurrent: boolean;
  supersededAt: string | null;
  createdAt: string;
}

interface RawPairRow {
  pair_alias: string;
  scope_revision: number;
  status: PairRecord['status'];
  purpose: string;
  disclosure_version: string;
  a_collection_alias: string | null;
  b_collection_alias: string | null;
  a_consented_at: string | null;
  b_consented_at: string | null;
  a_accepted_rev: number | null;
  b_accepted_rev: number | null;
  feature_processing_consent: number;
  expires_at: string;
  withdrawn_at: string | null;
  updated_at: string;
}

interface RawRecordingRow {
  version_id: string;
  recording_id: string;
  collection_alias: string;
  owner_role: 'a' | 'b';
  perspective_label: string;
  byte_size: number;
  sha256: string;
  duration_ms: number;
  width: number;
  height: number;
  display_width: number;
  display_height: number;
  rotation_deg: number;
  video_start_ms: number;
  audio_start_ms: number;
  private_path: string;
  is_current: number;
  superseded_at: string | null;
  created_at: string;
}

export async function recordingIsIntact(rec: RecordingVersionRecord): Promise<boolean> {
  try {
    const stat = await fs.promises.lstat(rec.privatePath);
    if (!stat.isFile() || stat.size !== rec.byteSize) return false;
    const digest = crypto.createHash('sha256');
    for await (const chunk of fs.createReadStream(rec.privatePath)) digest.update(chunk);
    return digest.digest('hex') === rec.sha256;
  } catch {
    return false;
  }
}

function hashInvite(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function mapPair(r: RawPairRow): PairRecord {
  return {
    pairAlias: r.pair_alias,
    scopeRevision: r.scope_revision,
    status: r.status,
    purpose: r.purpose,
    disclosureVersion: r.disclosure_version,
    aCollectionAlias: r.a_collection_alias,
    bCollectionAlias: r.b_collection_alias,
    aConsentedAt: r.a_consented_at,
    bConsentedAt: r.b_consented_at,
    aAcceptedRev: r.a_accepted_rev,
    bAcceptedRev: r.b_accepted_rev,
    featureProcessingConsent:
      r.feature_processing_consent === 1 && r.disclosure_version === DISCLOSURE_VERSION,
    expiresAt: r.expires_at,
    withdrawnAt: r.withdrawn_at,
    updatedAt: r.updated_at,
  };
}

function mapRecording(r: RawRecordingRow): RecordingVersionRecord {
  return {
    versionId: r.version_id,
    recordingId: r.recording_id,
    collectionAlias: r.collection_alias,
    ownerRole: r.owner_role,
    perspectiveLabel: r.perspective_label,
    byteSize: r.byte_size,
    sha256: r.sha256,
    durationMs: r.duration_ms,
    width: r.width,
    height: r.height,
    displayWidth: r.display_width,
    displayHeight: r.display_height,
    rotationDeg: r.rotation_deg,
    videoStartMs: r.video_start_ms,
    audioStartMs: r.audio_start_ms,
    privatePath: r.private_path,
    isCurrent: r.is_current === 1,
    supersededAt: r.superseded_at,
    createdAt: r.created_at,
  };
}

export function seedInvitation(
  db: DatabaseSync,
  input: { rawInvitation: string; intendedRole: 'a' | 'b'; pairAlias: string; expiresAtIso: string },
): void {
  db.prepare(
    `INSERT OR IGNORE INTO invitations (invitation_hash, intended_role, pair_alias, expires_at)
     VALUES (?, ?, ?, ?)`,
  ).run(hashInvite(input.rawInvitation), input.intendedRole, input.pairAlias, input.expiresAtIso);
}

export function verifyAndConsumeInvitation(
  db: DatabaseSync,
  nowMs: number,
  rawInvitation: string,
  role: 'a' | 'b',
):
  | { ok: true; pairAlias: string; expiresAt: string }
  | { ok: false; code: 'forbidden' | 'conflict' | 'gone'; message: string } {
  const h = hashInvite(rawInvitation);
  const row = db
    .prepare(
      'SELECT intended_role, pair_alias, expires_at, consumed_at FROM invitations WHERE invitation_hash = ?',
    )
    .get(h) as unknown as
    | { intended_role: 'a' | 'b'; pair_alias: string; expires_at: string; consumed_at: string | null }
    | undefined;
  if (!row) {
    return { ok: false, code: 'forbidden', message: 'Invitation code is invalid.' };
  }
  if (row.intended_role !== role) {
    return { ok: false, code: 'forbidden', message: 'This invitation belongs to the other owner account.' };
  }
  if (row.consumed_at !== null) {
    return { ok: false, code: 'conflict', message: 'This single-use invitation has already been used.' };
  }
  if (
    db.prepare('SELECT 1 FROM terminal_scopes WHERE scope_key = ?').get(`pair:${row.pair_alias}`) ||
    db
      .prepare(
        "SELECT 1 FROM pairs WHERE status IN ('active', 'pending') AND expires_at > ? AND (pair_alias != ? OR status = 'active')",
      )
      .get(new Date(nowMs).toISOString(), row.pair_alias)
  ) {
    return { ok: false, code: 'conflict', message: 'Disconnect any current pair and use a new invitation.' };
  }
  if (Date.parse(row.expires_at) <= nowMs) {
    return { ok: false, code: 'gone', message: 'This invitation has expired.' };
  }
  db.prepare('UPDATE invitations SET consumed_at = ? WHERE invitation_hash = ? AND consumed_at IS NULL').run(
    new Date(nowMs).toISOString(),
    h,
  );
  return { ok: true, pairAlias: row.pair_alias, expiresAt: row.expires_at };
}

export function getPairByAlias(db: DatabaseSync, pairAlias: string): PairRecord | null {
  const row = db.prepare('SELECT * FROM pairs WHERE pair_alias = ?').get(pairAlias) as unknown as
    RawPairRow | undefined;
  return row ? mapPair(row) : null;
}

export function getCurrentPair(db: DatabaseSync, nowMs: number): PairRecord | null {
  const row = db.prepare('SELECT * FROM pairs ORDER BY updated_at DESC LIMIT 1').get() as unknown as
    RawPairRow | undefined;
  if (!row) return null;
  if ((row.status === 'active' || row.status === 'pending') && Date.parse(row.expires_at) <= nowMs) {
    // Only expireScopes may persist expiry. It also retires provider data and grants.
    return mapPair({ ...row, status: 'expired' });
  }
  return mapPair(row);
}

export function recordLocalPairConsent(
  db: DatabaseSync,
  nowMs: number,
  input: {
    role: 'a' | 'b';
    pairAlias: string;
    collectionAlias: string;
    disclosureVersion: string;
    expiresAtIso: string;
  },
): PairRecord {
  const nowIso = new Date(nowMs).toISOString();
  const existing = getPairByAlias(db, input.pairAlias);
  if (existing && (existing.status !== 'pending' || existing.disclosureVersion !== DISCLOSURE_VERSION)) {
    throw new Error('Withdrawn pair cannot be reused; create a new pair.');
  }

  db.prepare(
    `INSERT INTO collections (collection_alias, owner_role, pair_alias, disclosure_version, status, opted_in_at)
     VALUES (?, ?, ?, ?, 'active', ?)
     ON CONFLICT(collection_alias) DO UPDATE SET
       pair_alias = excluded.pair_alias,
       disclosure_version = excluded.disclosure_version,
       status = 'active',
       opted_in_at = excluded.opted_in_at`,
  ).run(input.collectionAlias, input.role, input.pairAlias, input.disclosureVersion, nowIso);

  if (!existing) {
    const rev = 1;
    db.prepare(
      `INSERT INTO pairs (
        pair_alias, scope_revision, status, disclosure_version,
        a_collection_alias, b_collection_alias, a_consented_at, b_consented_at,
        a_accepted_rev, b_accepted_rev, feature_processing_consent, expires_at, updated_at
      ) VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    ).run(
      input.pairAlias,
      rev,
      input.disclosureVersion,
      input.role === 'a' ? input.collectionAlias : null,
      input.role === 'b' ? input.collectionAlias : null,
      input.role === 'a' ? nowIso : null,
      input.role === 'b' ? nowIso : null,
      input.role === 'a' ? rev : null,
      input.role === 'b' ? rev : null,
      input.expiresAtIso,
      nowIso,
    );
  } else {
    const rev = existing.scopeRevision;
    const nextA = input.role === 'a' ? input.collectionAlias : existing.aCollectionAlias;
    const nextB = input.role === 'b' ? input.collectionAlias : existing.bCollectionAlias;
    const aAt = input.role === 'a' ? nowIso : existing.aConsentedAt;
    const bAt = input.role === 'b' ? nowIso : existing.bConsentedAt;
    const aRev = input.role === 'a' ? rev : existing.aAcceptedRev;
    const bRev = input.role === 'b' ? rev : existing.bAcceptedRev;
    const bothAgreed = Boolean(aAt && bAt && aRev !== null && bRev !== null && aRev === bRev);
    db.prepare(
      `UPDATE pairs
       SET a_collection_alias = ?, b_collection_alias = ?,
           a_consented_at = ?, b_consented_at = ?,
           a_accepted_rev = ?, b_accepted_rev = ?,
           feature_processing_consent = 1,
           status = ?,
           updated_at = ?
       WHERE pair_alias = ?`,
    ).run(nextA, nextB, aAt, bAt, aRev, bRev, bothAgreed ? 'active' : 'pending', nowIso, input.pairAlias);
  }

  return getPairByAlias(db, input.pairAlias)!;
}

export function recordPeerPairConsent(
  db: DatabaseSync,
  nowMs: number,
  input: {
    peerRole: 'a' | 'b';
    pairAlias: string;
    scopeRevision: number;
    disclosureVersion: string;
    expiresAtIso: string;
  },
): PairRecord {
  const nowIso = new Date(nowMs).toISOString();
  const existing = getPairByAlias(db, input.pairAlias);
  if (existing?.status === 'withdrawn' || existing?.status === 'expired') {
    return existing;
  }

  if (!existing) {
    db.prepare(
      `INSERT INTO pairs (
        pair_alias, scope_revision, status, disclosure_version,
        a_consented_at, b_consented_at, a_accepted_rev, b_accepted_rev,
        feature_processing_consent, expires_at, updated_at
      ) VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, 1, ?, ?)`,
    ).run(
      input.pairAlias,
      input.scopeRevision,
      input.disclosureVersion,
      input.peerRole === 'a' ? nowIso : null,
      input.peerRole === 'b' ? nowIso : null,
      input.peerRole === 'a' ? input.scopeRevision : null,
      input.peerRole === 'b' ? input.scopeRevision : null,
      input.expiresAtIso,
      nowIso,
    );
  } else if (existing.scopeRevision === input.scopeRevision) {
    const aAt = input.peerRole === 'a' ? nowIso : existing.aConsentedAt;
    const bAt = input.peerRole === 'b' ? nowIso : existing.bConsentedAt;
    const aRev = input.peerRole === 'a' ? input.scopeRevision : existing.aAcceptedRev;
    const bRev = input.peerRole === 'b' ? input.scopeRevision : existing.bAcceptedRev;
    const bothAgreed = Boolean(aAt && bAt && aRev !== null && bRev !== null && aRev === bRev);
    db.prepare(
      `UPDATE pairs
       SET a_consented_at = ?, b_consented_at = ?,
           a_accepted_rev = ?, b_accepted_rev = ?,
           status = ?, updated_at = ?
       WHERE pair_alias = ?`,
    ).run(aAt, bAt, aRev, bRev, bothAgreed ? 'active' : 'pending', nowIso, input.pairAlias);
  }

  return getPairByAlias(db, input.pairAlias)!;
}

export function withdrawPairLocally(db: DatabaseSync, nowMs: number, pairAlias: string): PairRecord | null {
  const nowIso = new Date(nowMs).toISOString();
  const existing = getPairByAlias(db, pairAlias);
  if (!existing || existing.status === 'withdrawn' || existing.status === 'expired') return existing;
  db.prepare(
    `UPDATE pairs
     SET status = 'withdrawn', withdrawn_at = COALESCE(withdrawn_at, ?),
         scope_revision = scope_revision + 1, updated_at = ?
     WHERE pair_alias = ?`,
  ).run(nowIso, nowIso, pairAlias);
  db.prepare("UPDATE collections SET status = 'withdrawn' WHERE pair_alias = ?").run(pairAlias);
  db.prepare(
    `INSERT INTO terminal_scopes (scope_key, terminal_kind, resource_revision, closed_at)
     VALUES (?, 'withdrawn', ?, ?)
     ON CONFLICT(scope_key) DO UPDATE SET
       resource_revision = MAX(terminal_scopes.resource_revision, excluded.resource_revision)`,
  ).run(`pair:${pairAlias}`, existing.scopeRevision + 1, nowIso);
  return getPairByAlias(db, pairAlias);
}

export function allowsBothWays(db: DatabaseSync, alias: string) {
  return !!db.prepare("SELECT 1 FROM meta WHERE key='twoWayPair' AND value=?").get(alias);
}

export function allowBothWays(db: DatabaseSync, alias: string) {
  db.prepare("INSERT OR REPLACE INTO meta(key,value) VALUES('twoWayPair',?)").run(alias);
}

export function registerRecordingVersion(
  db: DatabaseSync,
  nowMs: number,
  input: {
    recordingId: string;
    collectionAlias: string;
    ownerRole: 'a' | 'b';
    perspectiveLabel: string;
    byteSize: number;
    sha256: string;
    durationMs: number;
    width: number;
    height: number;
    displayWidth: number;
    displayHeight: number;
    rotationDeg: number;
    videoStartMs: number;
    audioStartMs: number;
    privatePath: string;
    versionId?: string;
  },
): RecordingVersionRecord {
  const nowIso = new Date(nowMs).toISOString();
  const versionId = input.versionId ?? `ver-${crypto.randomUUID()}`;

  db.prepare(
    'UPDATE recording_versions SET is_current = 0, superseded_at = ? WHERE recording_id = ? AND is_current = 1',
  ).run(nowIso, input.recordingId);

  db.prepare(
    `INSERT INTO recording_versions (
      version_id, recording_id, collection_alias, owner_role, perspective_label,
      original_name_redacted, byte_size, sha256, duration_ms,
      width, height, display_width, display_height, rotation_deg,
      video_start_ms, audio_start_ms, private_path, is_current, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
  ).run(
    versionId,
    input.recordingId,
    input.collectionAlias,
    input.ownerRole,
    input.perspectiveLabel.slice(0, 80),
    input.recordingId,
    input.byteSize,
    input.sha256,
    input.durationMs,
    input.width,
    input.height,
    input.displayWidth,
    input.displayHeight,
    input.rotationDeg,
    input.videoStartMs,
    input.audioStartMs,
    input.privatePath,
    nowIso,
  );

  return getRecordingVersion(db, versionId)!;
}

export function listOwnerRecordings(db: DatabaseSync, ownerRole: 'a' | 'b'): RecordingVersionRecord[] {
  const rows = db
    .prepare(
      "SELECT * FROM recording_versions WHERE owner_role = ? AND is_current = 1 AND (recording_id NOT LIKE 'import-%' OR version_id IN (SELECT local_version FROM observations WHERE outcome='indexed')) ORDER BY created_at DESC,version_id",
    )
    .all(ownerRole) as unknown as RawRecordingRow[];
  return rows.map(mapRecording);
}

export function getRecordingVersion(db: DatabaseSync, versionId: string): RecordingVersionRecord | null {
  const row = db
    .prepare('SELECT * FROM recording_versions WHERE version_id = ?')
    .get(versionId) as unknown as RawRecordingRow | undefined;
  return row ? mapRecording(row) : null;
}

export function getCurrentRecordingById(
  db: DatabaseSync,
  ownerRole: 'a' | 'b',
  recordingId: string,
): RecordingVersionRecord | null {
  const row = db
    .prepare('SELECT * FROM recording_versions WHERE owner_role = ? AND recording_id = ? AND is_current = 1')
    .get(ownerRole, recordingId) as unknown as RawRecordingRow | undefined;
  return row ? mapRecording(row) : null;
}
