import { randomUUID } from 'node:crypto';
import { closeScope, reconcileScope, type ScopePeer } from '../agent/close.js';
import { executeSearchOnB } from '../agent/search.js';
import { discardPreview } from '../store/cleanup.js';
import { atomic } from '../store/database.js';
import { commitWithOutboxEvent } from '../store/events.js';
import { decide } from '../store/reviews.js';
import { authorize, type Authority } from './authorize.js';

export async function refuse(
  ctx: Authority,
  peer: ScopePeer | undefined,
  id: string,
  revision: number,
  session: string,
  decision: 'wrong_moment' | 'subject_absent' | 'decline',
) {
  const { db, clock } = ctx;
  const check = await authorize(ctx, { kind: 'review', reviewId: id, revision, session, requireBytes: false });
  const { instruction: w, review: r } = check;
  const { pairAlias, pairRevision, wishAlias, wishRevision } = w;
  atomic(db, () => {
    check.recheck();
    decide(db, id, revision, decision, new Date(clock()).toISOString());
    if (decision === 'decline') {
      closeScope(db, clock, { sender: 'b', audience: 'a', pairAlias, pairRevision, wishAlias, cause: 'closed' });
    } else {
      db.prepare("UPDATE candidates SET status='dismissed',dismissal_category=? WHERE candidate_id=?").run(
        decision,
        r.candidateId,
      );
      db.prepare("UPDATE wish_instructions SET state='searching' WHERE wish_alias=?").run(wishAlias);
      discardPreview(db, clock, id, 'dismissed');
    }
  });
  await reconcileScope(db, clock, peer);
  if (decision === 'decline') return;
  const outcome = await executeSearchOnB(db, clock, ctx.peer!, { ...w, instantMs: w.instantRelMs });
  if (outcome.state === 'review') return;
  const state = outcome.state === 'incomplete' || outcome.state === 'needs_input' ? 'incomplete' : 'miss';
  if (
    !db
      .prepare("SELECT 1 FROM wish_instructions WHERE wish_alias=? AND state='searching' AND wish_revision=?")
      .get(wishAlias, wishRevision)
  )
    return;
  commitWithOutboxEvent(
    db,
    clock,
    () => {
      db.prepare('UPDATE wish_instructions SET state=? WHERE wish_alias=?').run(state, wishAlias);
    },
    {
      sender: 'b',
      audience: 'a',
      eventId: randomUUID(),
      operationId: randomUUID(),
      kind: 'wish.unavailable',
      pairAlias,
      pairRevision,
      wishAlias,
      wishRevision,
      resourceRevision: wishRevision,
      expiry: w.deadlineAt,
      payload: { state },
    },
  );
  await reconcileScope(db, clock, peer);
}
