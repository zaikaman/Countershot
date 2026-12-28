import { randomUUID } from 'node:crypto';
import { commitWithOutboxEvent } from '../store/events.js';
import { recordGrant } from '../store/grants.js';
import { changed, decide } from '../store/reviews.js';
import { authorize, type Authority } from './authorize.js';

export async function approve(
  ctx: Authority,
  id: string,
  revision: number,
  session: string,
  body: Record<string, unknown>,
) {
  const { db, clock } = ctx;
  const check = await authorize(ctx, { kind: 'review', reviewId: id, revision, session, requireBytes: true });
  const { cut } = check;
  if (
    !cut ||
    !cut.previewed_at ||
    cut.preview_session !== session ||
    body.previewDigest !== cut.digest ||
    body.previewConfirmed !== true ||
    body.subjectConfirmed !== true ||
    body.recipientLabel !== cut.terms.recipientLabel ||
    body.rights !== cut.terms.rights
  )
    return changed();
  const { pairAlias, pairRevision, wishAlias, wishRevision, startRelMs, durationMs, shiftMs, label, expiry } =
    cut.terms;
  const grantAlias = randomUUID();
  const confirmedAt = new Date(clock()).toISOString();
  commitWithOutboxEvent(
    db,
    clock,
    () => {
      check.recheck();
      if (db.prepare('SELECT 1 FROM grants WHERE wish_alias=?').get(wishAlias)) changed();
      decide(db, id, revision, 'approve', confirmedAt);
      recordGrant(db, grantAlias, id, revision, cut, confirmedAt);
    },
    {
      sender: 'b',
      audience: 'a',
      eventId: randomUUID(),
      operationId: randomUUID(),
      kind: 'wish.ready',
      pairAlias,
      pairRevision,
      wishAlias,
      wishRevision,
      resourceRevision: 1,
      expiry,
      payload: {
        grantAlias,
        grantRevision: 1,
        startRelMs,
        durationMs,
        shiftMs,
        label,
        confirmedAt,
        adjustmentMs: 0,
        expiry,
      },
    },
  );
  return grantAlias;
}
