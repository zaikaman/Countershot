import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ApprovedView, PlaybackAction, ReviewTerms } from '../../shared/contracts.js';
import { adjustWindow } from '../../shared/placement.js';
import { validateSelection, validateIntegerMs } from '../../shared/timing.js';
import { getPairByAlias, getRecordingVersion } from './pairs.js';
import { getWishOnA } from './wishes.js';
import { changed, type CutRevision } from './reviews.js';

export interface Grant {
  alias: string;
  revision: number;
  terms: ReviewTerms;
  review_id: string;
  review_revision: number;
  file_path: string;
  digest: string;
  byte_count: number;
  expiry: string;
}

export function grant(db: DatabaseSync, alias: string): Grant | null {
  const row = db.prepare('SELECT * FROM grants WHERE alias=? AND revoked_at IS NULL').get(alias);
  return row ? ({ ...row, terms: JSON.parse(String(row.terms)) } as Grant) : null;
}

export function recordGrant(
  db: DatabaseSync,
  alias: string,
  id: string,
  revision: number,
  cut: CutRevision,
  now: string,
) {
  db.prepare(
    `INSERT INTO grants(alias,wish_alias,review_id,revision,review_revision,terms,file_path,digest,byte_count,approved_at,expiry)
    VALUES(?,?,?,1,?,?,?,?,?,?,?)`,
  ).run(
    alias,
    cut.terms.wishAlias,
    id,
    revision,
    JSON.stringify(cut.terms),
    cut.file_path,
    cut.digest,
    cut.byte_count,
    now,
    cut.terms.expiry,
  );
}

// Only A restores the relative wire placement, when accepting the ready event.
// Recheck the stored approval before disclosure, each action and every relay read.
export function approvedView(db: DatabaseSync, wish: string, now: number): ApprovedView | null {
  const row = db.prepare('SELECT alias, placement, expiry FROM releases WHERE wish_id=?').get(wish);
  const w = getWishOnA(db, wish);
  if (!row || w?.state !== 'ready') return null;
  const pair = getPairByAlias(db, w.pairAlias);
  const v = getRecordingVersion(db, w.sourceVersionId);
  if (
    !v?.isCurrent ||
    v.ownerRole !== 'a' ||
    pair?.status !== 'active' ||
    !pair.featureProcessingConsent ||
    pair.purpose !== 'moment_match' ||
    pair.scopeRevision !== w.pairRevision ||
    pair.aAcceptedRev !== w.pairRevision ||
    pair.bAcceptedRev !== w.pairRevision ||
    pair.aCollectionAlias !== v.collectionAlias
  )
    return null;
  try {
    const p = JSON.parse(String(row.placement));
    const { grantAlias, grantRevision, label, sourceLabel, confirmedAt, expiry, adjustmentMs, sourceLagMs } = p;
    // Phase 4 approvals stored the original start and duration only.
    const legacy = !(
      'endA' in p ||
      'excerptOriginA' in p ||
      'sourceVersionId' in p ||
      'scopeRevision' in p ||
      'pairRevision' in p
    );
    const origin = legacy ? p.startA : p.excerptOriginA;
    const end = legacy ? origin + p.durationMs : p.endA;
    if (
      (!legacy &&
        (p.sourceVersionId !== v.versionId ||
          p.scopeRevision !== w.scopeRevision ||
          p.pairRevision !== w.pairRevision)) ||
      grantAlias !== row.alias ||
      expiry !== row.expiry ||
      !Number.isSafeInteger(grantRevision) ||
      grantRevision < 1 ||
      sourceLabel !== v.perspectiveLabel ||
      typeof label !== 'string' ||
      !label.trim() ||
      label.length > 80 ||
      typeof confirmedAt !== 'string' ||
      !(
        Date.parse(confirmedAt) < Date.parse(expiry) &&
        Date.parse(expiry) > now &&
        Date.parse(expiry) <= Math.min(Date.parse(pair.expiresAt), Date.parse(w.deadlineAt))
      ) ||
      p.startA !== origin ||
      origin < w.startMs ||
      end > w.endMs ||
      end - origin !== p.durationMs
    )
      return null;
    validateSelection(w.startMs, w.selectedMs, w.endMs, v.durationMs);
    validateIntegerMs(sourceLagMs, 'lag', { allowNegative: true });
    validateIntegerMs(origin + sourceLagMs);
    validateIntegerMs(end + sourceLagMs);
    const bounds = { startA: origin, endA: end, excerptOriginA: origin };
    const { startA, endA, excerptOriginA } = adjustWindow(
      bounds,
      w.selectedMs,
      origin + validateIntegerMs(adjustmentMs),
      end,
    );
    return {
      grantAlias,
      grantRevision,
      label,
      sourceLabel,
      confirmedAt,
      expiry,
      adjustmentMs,
      sourceLagMs,
      startA,
      endA,
      excerptOriginA,
      durationMs: endA - startA,
    };
  } catch {
    return null;
  }
}

export function currentPlay(db: DatabaseSync, alias: string, session: string, now: number) {
  return db
    .prepare(
      `SELECT play_id,sequence,revision,valid_until FROM play_sessions
    WHERE alias=? AND session_ref=? AND retired=0 AND valid_until>?`,
    )
    .get(alias, session, now) as
    { play_id: string; sequence: number; revision: number; valid_until: number } | undefined;
}

// A assigns the order before contacting B. It survives retries and restarts.
export function nextStart(db: DatabaseSync, alias: string, session: string): number {
  const row = db
    .prepare(
      `INSERT INTO play_start_orders VALUES(?,?,1)
    ON CONFLICT(alias,session_ref) DO UPDATE SET generation=generation+1
    RETURNING generation`,
    )
    .get(alias, session);
  return Number(row!.generation);
}

// On B, advance the order in the same transaction that replaces the prior play.
export function acceptStart(db: DatabaseSync, alias: string, session: string, generation: number) {
  const result = db
    .prepare(
      `INSERT INTO play_start_orders VALUES(?,?,?)
    ON CONFLICT(alias,session_ref) DO UPDATE SET generation=excluded.generation
    WHERE excluded.generation > play_start_orders.generation`,
    )
    .run(alias, session, generation);
  if (!result.changes) changed();
}

// Run in a short transaction. A late renewal cannot replace a newer action.
export function acceptPlay(db: DatabaseSync, session: string, p: PlaybackAction, now: number, until: number) {
  if (until <= now) changed();
  if (p.action === 'start') {
    if (p.sequence !== 1 || db.prepare('SELECT 1 FROM play_sessions WHERE play_id=?').get(p.playId)) changed();
    db.prepare('UPDATE play_sessions SET retired=1 WHERE alias=? AND session_ref=?').run(p.grantAlias, session);
    db.prepare('INSERT INTO play_sessions VALUES(?,?,?,?,?,?,0)').run(
      p.grantAlias,
      session,
      p.playId,
      p.grantRevision,
      p.sequence,
      until,
    );
  } else {
    const result = db
      .prepare(
        `UPDATE play_sessions SET sequence=?,valid_until=? WHERE alias=? AND session_ref=?
      AND play_id=? AND revision=? AND sequence<? AND retired=0 AND valid_until>?`,
      )
      .run(p.sequence, until, p.grantAlias, session, p.playId, p.grantRevision, p.sequence, now);
    if (!result.changes) changed();
  }
}

export function sessionReference(session: string, alias: string) {
  return createHash('sha256')
    .update(session + ':' + alias)
    .digest('hex');
}
