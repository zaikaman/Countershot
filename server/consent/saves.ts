import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { SaveFormat } from '../../shared/contracts.js';
import { approvedView, type Grant } from '../store/grants.js';
import { getRecordingVersion, recordingIsIntact } from '../store/pairs.js';
import { getWishOnA } from '../store/wishes.js';
import { boundGrant, hash, type Offer, type Save, type Destination } from '../store/saves.js';
import { authorize, deny, liveSession, type Authority } from './authorize.js';

export function offer(g: Grant, format: SaveFormat, d: Destination, now: number): Offer {
  const { pairAlias, pairRevision, wishAlias, wishRevision, aVersionRef, startRelMs, durationMs, label } =
    g.terms;
  const saveId = randomUUID(),
    combined = format === 'combined';
  return {
    saveId,
    saveRevision: 1,
    grantAlias: g.alias,
    grantRevision: g.revision,
    pairAlias,
    pairRevision,
    wishAlias,
    wishRevision,
    aVersionRef,
    startRelMs,
    durationMs,
    label,
    format,
    releaseDigest: g.digest,
    releaseBytes: g.byte_count,
    expiry: new Date(Math.min(now + 600000, Date.parse(g.expiry))).toISOString(),
    recipient: 'Jo',
    purpose: 'box_copy',
    soundtrack: combined ? 'Alex' : 'Jo',
    layout: combined ? 'side_by_side' : 'single',
    renderGrantId: combined ? randomUUID() : null,
    destinationBinding: hash(saveId + JSON.stringify(d)),
  };
}
export async function releaseForSave(ctx: Authority, t: Offer) {
  const g = boundGrant(ctx.db, t);
  const { pairAlias, pairRevision, wishAlias, wishRevision, aVersionRef, purpose, rights, recipientLabel } =
    g.terms;
  return authorize(
    ctx,
    {
      kind: 'release',
      grantAlias: g.alias,
      grantRevision: g.revision,
      scope: {
        pairAlias,
        pairRevision,
        wishAlias,
        wishRevision,
        aVersionRef,
        purpose,
        rights,
        recipientLabel,
        sessionRef: t.saveId,
      },
    },
    'save',
  );
}
export function localSource(db: DatabaseSync, now: number, t: Offer) {
  const view = approvedView(db, t.wishAlias, now),
    w = getWishOnA(db, t.wishAlias);
  const source = w && getRecordingVersion(db, w.sourceVersionId);
  if (
    !view ||
    !w ||
    !source ||
    t.format !== 'combined' ||
    t.purpose !== 'box_copy' ||
    t.recipient !== 'Jo' ||
    t.soundtrack !== 'Alex' ||
    t.layout !== 'side_by_side' ||
    !t.renderGrantId ||
    w.pairAlias !== t.pairAlias ||
    w.pairRevision !== t.pairRevision ||
    w.scopeRevision !== t.wishRevision ||
    t.aVersionRef !== source.versionId ||
    view.grantAlias !== t.grantAlias ||
    view.grantRevision !== t.grantRevision ||
    view.label !== t.label ||
    view.startA !== view.excerptOriginA ||
    view.excerptOriginA !== w.startMs + t.startRelMs ||
    view.endA - view.excerptOriginA !== t.durationMs ||
    !(Date.parse(t.expiry) > now && Date.parse(t.expiry) <= Math.min(Date.parse(view.expiry), now + 600000))
  )
    return deny();
  return { view, source };
}
export async function activeSource(ctx: Authority, t: Offer) {
  const { source } = localSource(ctx.db, ctx.clock(), t);
  if (!(await recordingIsIntact(source))) return deny();
  return localSource(ctx.db, ctx.clock(), t);
}
export function exactDecision(
  db: DatabaseSync,
  s: Save,
  role: 'a' | 'b',
  now: number,
  session: string,
  decision: unknown,
  digest: unknown,
) {
  if (
    !liveSession(db, session, now) ||
    s.digest !== digest ||
    !s.digest ||
    s.closed_at !== null ||
    s.expiry <= now ||
    s.state !== (role === 'a' ? 'alex_review' : 'jo_review')
  )
    return deny('conflict');
  if (decision === 'decline') return;
  if (
    s.preview_session !== session ||
    !s.acknowledged ||
    decision !== (role === 'a' ? 'allow_transfer' : 'authorize_upload')
  )
    return deny('conflict');
}
