import type { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import type { SaveView, SaveState, SaveFormat } from '../../shared/contracts.js';
import { changed } from './reviews.js';
import { grant } from './grants.js';
import { deny } from '../consent/authorize.js';

export interface Destination {
  source?: { version: string; digest: string; startMs: number; endMs: number };
  parents: string[];
  account: string;
  folder: string;
  name: string;
  gateway: string;
  alias: string;
}
export interface Offer {
  saveId: string;
  saveRevision: 1;
  format: SaveFormat;
  grantAlias: string;
  grantRevision: number;
  pairAlias: string;
  pairRevision: number;
  wishAlias: string;
  wishRevision: number;
  aVersionRef: string;
  releaseDigest: string;
  releaseBytes: number;
  startRelMs: number;
  durationMs: number;
  label: string;
  expiry: string;
  purpose: 'box_copy';
  recipient: 'Jo';
  soundtrack: 'Alex' | 'Jo';
  layout: 'side_by_side' | 'single';
  destinationBinding: string;
  renderGrantId: string | null;
}
export interface Save {
  id: string;
  wish: string;
  terms: Offer;
  destination: Destination | null;
  state: SaveState;
  expiry: number;
  digest: string | null;
  bytes: number | null;
  preview_session: string | null;
  acknowledged: string | null;
  decision: string | null;
  decided_at: string | null;
  actor: string | null;
  transfer_id: string | null;
  transfer_at: string | null;
  dispatch_at: number | null;
  closed_at: number | null;
  receipt: string | null;
  notified: string | null;
  retries: number;
  retry_at: number | null;
}
export const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export function getSave(db: DatabaseSync, id: string): Save {
  const r = db.prepare('SELECT * FROM saves WHERE id=?').get(id);
  if (!r) return deny();
  return { ...r, terms: JSON.parse(String(r.terms)), destination: JSON.parse(String(r.destination)) } as Save;
}
export function insertOffer(db: DatabaseSync, t: Offer, d: Destination | null) {
  if (
    db
      .prepare('SELECT 1 FROM saves WHERE wish=? AND closed_at IS NULL AND dispatch_at IS NULL')
      .get(t.wishAlias)
  )
    return changed();
  const clip = t.format === 'excerpt';
  if (d) {
    const { versionId, sourceDigest, startMs, endMs } = boundGrant(db, t).terms;
    d = { ...d, source: { version: versionId, digest: sourceDigest, startMs, endMs } };
  }
  db.prepare(
    'INSERT INTO saves(id,wish,terms,destination,state,expiry,digest,bytes) VALUES(?,?,?,?,?,?,?,?)',
  ).run(
    t.saveId,
    t.wishAlias,
    JSON.stringify(t),
    d ? JSON.stringify(d) : null,
    clip ? 'jo_review' : 'offered',
    Date.parse(t.expiry),
    clip ? t.releaseDigest : null,
    clip ? t.releaseBytes : null,
  );
}
export function requireStage(db: DatabaseSync, now: number, id: string, ...states: SaveState[]) {
  const s = getSave(db, id);
  if (s.closed_at !== null || now >= s.expiry || !states.includes(s.state)) return changed();
  return s;
}
export function saveView(s: Save, session: string): SaveView {
  const {
    saveId,
    saveRevision,
    grantAlias,
    grantRevision,
    format,
    recipient,
    soundtrack,
    label,
    durationMs,
    expiry,
  } = s.terms;
  return {
    saveId,
    saveRevision,
    grantAlias,
    grantRevision,
    format,
    recipient,
    soundtrack,
    label,
    durationMs,
    expiry,
    state: s.state,
    digest: s.digest,
    byteCount: s.bytes,
    acknowledgedAt: s.preview_session === session ? s.acknowledged : null,
    ...(s.destination
      ? { folder: s.destination.name, ...(s.receipt ? { receipt: JSON.parse(s.receipt) } : {}) }
      : {}),
  };
}
export function boundGrant(db: DatabaseSync, t: Offer) {
  const g = grant(db, t.grantAlias);
  if (
    !g ||
    g.revision !== t.grantRevision ||
    g.digest !== t.releaseDigest ||
    g.byte_count !== t.releaseBytes ||
    g.terms.wishAlias !== t.wishAlias ||
    g.terms.wishRevision !== t.wishRevision ||
    g.terms.pairRevision !== t.pairRevision ||
    g.terms.pairAlias !== t.pairAlias ||
    g.terms.aVersionRef !== t.aVersionRef ||
    g.terms.durationMs !== t.durationMs ||
    g.terms.startRelMs !== t.startRelMs ||
    Date.parse(g.expiry) < Date.parse(t.expiry)
  )
    return deny();
  return g;
}

// Acquire by compare-and-set before the first network byte. No lease takeover
// can post a second file. Recovery can only inspect the reserved name.
export function claimDispatch(db: DatabaseSync, s: Save, now: number, session: string) {
  const claimed = db
    .prepare(
      `UPDATE saves SET decision='authorize_upload',actor=?,decided_at=?,dispatch_at=?,state='dispatching'
 WHERE id=? AND digest=? AND state='jo_review' AND preview_session=? AND acknowledged IS NOT NULL AND decision IS NULL AND expiry>? AND closed_at IS NULL AND dispatch_at IS NULL`,
    )
    .run(session, new Date(now).toISOString(), now, s.id, s.digest, session, now);
  if (!claimed.changes) changed();
}
