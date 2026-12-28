import { verifyCached } from '../integrations/box.js';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import type { AuthorizationInput, AuthorizationDenial } from '../../shared/contracts.js';
import type { SearchPeerClient } from '../agent/search.js';
import { ApiError } from '../http/errors.js';
import { bounds } from '../media/cut.js';
import { RENDER_MAX_BYTES } from '../media/limits.js';
import { grant } from '../store/grants.js';
import { getPairByAlias, getRecordingVersion, recordingIsIntact } from '../store/pairs.js';
import { cutRevision } from '../store/reviews.js';
import { getReviewOnB, getWishInstructionOnB } from '../store/wishes.js';

export interface Authority {
  db: DatabaseSync;
  clock: () => number;
  peer?: SearchPeerClient | undefined;
}
export function deny(code: AuthorizationDenial = 'not_found'): never {
  throw new ApiError(code, "This view isn't available.", 'Refresh and check access.');
}
export function liveSession(db: DatabaseSync, hash: string, now: number) {
  const time = new Date(now).toISOString();
  return !!db
    .prepare(
      `SELECT 1 FROM sessions s JOIN owners o ON s.owner_id=o.id WHERE s.token_hash=?
    AND s.revoked_at IS NULL AND s.credential_version=o.credential_version AND s.idle_expires_at>? AND s.absolute_expires_at>?`,
    )
    .get(hash, time, time);
}

export function validateLocalAuthorization(ctx: Authority, input: AuthorizationInput) {
  const { db, clock } = ctx;
  const g = input.kind === 'release' ? grant(db, input.grantAlias) : null;
  if (input.kind === 'release' && (!g || g.revision !== input.grantRevision)) return deny();
  if (input.kind === 'review' && !liveSession(db, input.session, clock())) return deny();
  const id = input.kind === 'review' ? input.reviewId : g!.review_id;
  const revision = input.kind === 'review' ? input.revision : g!.review_revision;
  const r = getReviewOnB(db, id);
  if (!r || r.state !== (g ? 'approved' : 'pending') || r.revision !== revision) return deny('conflict');
  const w = getWishInstructionOnB(db, r.wishAlias);
  if (
    !w ||
    w.state !== 'review' ||
    w.deadlineAt !== r.deadlineAt ||
    w.recipientLabel !== 'Alex' ||
    r.recipientLabel !== 'Alex' ||
    r.question !== w.confirmedQuestion ||
    !(Date.parse(w.deadlineAt) > clock())
  )
    return deny();
  const pair = getPairByAlias(db, w.pairAlias);
  const source = getRecordingVersion(db, r.versionId);
  if (
    !pair ||
    pair.status !== 'active' ||
    pair.purpose !== 'moment_match' ||
    !pair.featureProcessingConsent ||
    pair.scopeRevision !== w.pairRevision ||
    pair.aAcceptedRev !== w.pairRevision ||
    pair.bAcceptedRev !== w.pairRevision ||
    !(Date.parse(pair.expiresAt) >= Date.parse(w.deadlineAt)) ||
    !source?.isCurrent ||
    source.ownerRole !== 'b' ||
    source.collectionAlias !== pair.bCollectionAlias
  )
    return deny();
  const cut = cutRevision(db, id, revision);
  const t = cut?.terms;
  if (t) {
    const p = bounds(r, w, source, t.startMs, t.endMs);
    if (
      t.pairAlias !== w.pairAlias ||
      t.pairRevision !== w.pairRevision ||
      t.wishAlias !== w.wishAlias ||
      t.wishRevision !== w.wishRevision ||
      t.aVersionRef !== w.aVersionRef ||
      t.sourceDigest !== source.sha256 ||
      t.versionId !== r.versionId ||
      t.recipientLabel !== 'Alex' ||
      t.purpose !== 'moment_match' ||
      t.rights !== 'playback' ||
      !t.audioIncluded ||
      !t.label ||
      t.shiftMs !== p.shiftMs ||
      t.startRelMs !== p.startRelMs ||
      t.durationMs !== p.durationMs ||
      !(Date.parse(t.expiry) > clock()) ||
      Date.parse(t.expiry) > Date.parse(w.deadlineAt)
    )
      return deny();
  }
  if (input.kind === 'release') {
    const s = input.scope;
    if (
      !g ||
      !t ||
      g.digest !== cut?.digest ||
      g.file_path !== cut.file_path ||
      g.byte_count !== cut.byte_count ||
      g.expiry !== t.expiry ||
      JSON.stringify(g.terms) !== JSON.stringify(t) ||
      s.wishAlias !== t.wishAlias ||
      s.wishRevision !== t.wishRevision ||
      s.pairAlias !== t.pairAlias ||
      s.pairRevision !== t.pairRevision ||
      s.aVersionRef !== t.aVersionRef ||
      s.purpose !== t.purpose ||
      s.recipientLabel !== t.recipientLabel ||
      s.rights !== t.rights
    )
      return deny();
  }
  if (
    (input.kind === 'release' || input.requireBytes) &&
    (!cut || cut.state !== 'ready' || !cut.file_path || !cut.digest)
  )
    return deny('conflict');
  return { review: r, instruction: w, source, cut };
}

// No transaction spans I/O. A verified snapshot is the only object callers can serve.
export async function authorize(
  ctx: Authority,
  input: AuthorizationInput,
  purpose: 'playback' | 'save' = 'playback',
) {
  const start = ctx.clock(),
    mono = performance.now();
  const initial = validateLocalAuthorization(ctx, input);
  const { instruction: w, source, cut } = initial;
  if (!ctx.peer) return deny('service_unavailable');
  const active = await ctx.peer
    .checkActiveOnA(
      w.wishAlias,
      input.kind === 'release' && purpose === 'playback'
        ? {
            grantAlias: input.grantAlias,
            grantRevision: input.grantRevision,
            sessionRef: input.scope.sessionRef,
          }
        : undefined,
    )
    .catch(() => deny('service_unavailable'));
  if (
    !active.active ||
    (purpose === 'save' &&
      (input.kind !== 'release' ||
        active.release?.grantAlias !== input.grantAlias ||
        active.release.grantRevision !== input.grantRevision)) ||
    active.pairAlias !== w.pairAlias ||
    active.pairRevision !== w.pairRevision ||
    active.wishRevision !== w.wishRevision ||
    active.aVersionRef !== w.aVersionRef ||
    active.lengthMs !== w.lengthMs ||
    active.instantMs !== w.instantRelMs ||
    active.queryAlias !== w.queryAlias ||
    active.attempt !== w.attempt ||
    active.deadlineAt !== w.deadlineAt
  )
    return deny();
  await verifyCached(ctx.db, ctx.clock, ctx.peer.box, source.versionId).catch(() =>
    deny('service_unavailable'),
  );
  if (!(await recordingIsIntact(source))) return deny();
  let bytes: Buffer | null = null;
  if (input.kind === 'release' || input.requireBytes) {
    const file = cut!.file_path!;
    const stat = await fs.promises.lstat(file).catch(() => deny());
    if (!stat.isFile() || stat.size !== cut!.byte_count || stat.size > RENDER_MAX_BYTES) return deny();
    bytes = await fs.promises.readFile(file).catch(() => deny());
    if (bytes.length !== stat.size || createHash('sha256').update(bytes).digest('hex') !== cut!.digest)
      return deny();
  }
  const expires = Math.min(start + 2000, Date.parse(cut?.terms.expiry ?? w.deadlineAt));
  const recheck = () => {
    if (
      ctx.clock() >= expires ||
      performance.now() - mono >= 2000 ||
      JSON.stringify(validateLocalAuthorization(ctx, input)) !== JSON.stringify(initial)
    )
      deny('conflict');
  };
  recheck();
  return { ...initial, bytes, expires, recheck };
}
