import type { DatabaseSync } from 'node:sqlite';
import { MediaError, DEFAULT_RESOURCE_LIMITS } from '../media/limits.js';
import { indexRecording, prepareCollection } from './index.js';
import { retrieve } from './retrieve.js';
import { createHash } from 'node:crypto';
import { verifyCached, type BoxSource } from '../integrations/box.js';
import type { BatchComparisonResult } from '../media/compare.js';
import { loadThresholds } from '../media/compare.js';
import { EXTRACTOR_VERSION } from '../media/features.js';
import { atomic } from '../store/database.js';
import { getPairByAlias, listOwnerRecordings, recordingIsIntact } from '../store/pairs.js';
import {
  createCandidateAndPendingReviewOnB,
  getDismissedVersionsOnB,
  getWishInstructionOnB,
  upsertWishInstructionOnB,
} from '../store/wishes.js';
import { deriveProposalBoundsOnB, mergeCandidateBatches } from './candidates.js';

export interface ActiveWish {
  release?: {grantAlias:string;grantRevision:number} | undefined;
  active: boolean;
  pairAlias: string;
  pairRevision: number;
  wishRevision: number;
  aVersionRef: string;
  lengthMs: number;
  instantMs: number;
  queryAlias: string;
  attempt: number;
  deadlineAt: string;
}

export interface SearchPeerClient {
  featuresOnC?(alias: string, scope: import('../../shared/contracts.js').SearchScope): Promise<unknown>;
  box?: BoxSource | undefined;
  scanLimit?: number | undefined;
  checkActiveOnA(
    wishAlias: string,
    binding?: { grantAlias: string; grantRevision: number; sessionRef: string },
  ): Promise<ActiveWish>;
  compareBatchOnC(payload: Record<string, unknown>): Promise<BatchComparisonResult>;
}

const BATCH_SIZE = 10;

export async function executeSearchOnB(
  db: DatabaseSync,
  clock: () => number,
  peer: SearchPeerClient,
  input: {
    pairAlias: string;
    pairRevision: number;
    wishAlias: string;
    wishRevision: number;
    aVersionRef: string;
    lengthMs: number;
    instantMs: number;
    confirmedQuestion: string;
    recipientLabel: string;
    saved: boolean;
    corpus?: number;
    scan?: string;
    guard?: () => void;
    onReview?: () => void;
    attempt: number;
    deadlineAt: string;
    queryAlias: string;
  },
): Promise<{ state: 'review' | 'miss' | 'weak' | 'tied' | 'incomplete' | 'needs_input'; reasonCode?: string }> {
  const pair = getPairByAlias(db, input.pairAlias);
  const boxScope = !!db.prepare('SELECT 1 FROM box_bindings WHERE pair=?').get(input.pairAlias);
  const inScope = (id: string) =>
    !boxScope ||
    !!db
      .prepare("SELECT 1 FROM observations WHERE local_version=? AND pair=? AND outcome='indexed'")
      .get(id, input.pairAlias);
  const eligible = () => {
    const current = getPairByAlias(db, input.pairAlias);
    return (
      current?.status === 'active' &&
      current.scopeRevision === input.pairRevision &&
      current.bCollectionAlias === pair?.bCollectionAlias &&
      current.featureProcessingConsent &&
      Date.parse(input.deadlineAt) <= Date.parse(current.expiresAt) &&
      Date.parse(input.deadlineAt) > clock() &&
      !db.prepare('SELECT 1 FROM terminal_scopes WHERE scope_key = ?').get(`wish:${input.pairAlias}:${input.wishAlias}`)
    );
  };
  if (!pair || !eligible()) return { state: 'needs_input' };
  async function verifyLive() {
    input.guard?.();
    const check = await peer.checkActiveOnA(input.wishAlias);
    return (
      eligible() &&
      check.active &&
      check.pairAlias === input.pairAlias &&
      check.pairRevision === input.pairRevision &&
      check.wishRevision === input.wishRevision &&
      check.aVersionRef === input.aVersionRef &&
      check.lengthMs === input.lengthMs &&
      check.instantMs === input.instantMs &&
      check.queryAlias === input.queryAlias &&
      check.attempt === input.attempt &&
      check.deadlineAt === input.deadlineAt
    );
  }
  try {
    if (!(await verifyLive())) return { state: 'needs_input' };
  } catch {
    return { state: 'incomplete' };
  }
  const prior = getWishInstructionOnB(db, input.wishAlias);
  if (prior) {
    if (
      prior.state === 'closed' ||
      prior.saved !== input.saved ||
      prior.pairAlias !== input.pairAlias ||
      prior.wishRevision !== input.wishRevision ||
      prior.attempt > input.attempt ||
      prior.attempt + 1 < input.attempt ||
      prior.confirmedQuestion !== input.confirmedQuestion ||
      prior.aVersionRef !== input.aVersionRef ||
      prior.lengthMs !== input.lengthMs ||
      prior.instantRelMs !== input.instantMs ||
      (prior.attempt === input.attempt && prior.queryAlias !== input.queryAlias)
    )
      return { state: 'needs_input' };
    // A focused tool may have missed. Reuse only the same attempt's receipt.
    if (prior.state === 'review' || (prior.state === 'miss' && !input.saved && prior.attempt === input.attempt))
      return { state: prior.state };
  }
  const nowMs = clock();
  upsertWishInstructionOnB(db, nowMs, {
    wishAlias: input.wishAlias,
    pairAlias: input.pairAlias,
    pairRevision: input.pairRevision,
    wishRevision: input.wishRevision,
    aVersionRef: input.aVersionRef,
    lengthMs: input.lengthMs,
    instantRelMs: input.instantMs,
    confirmedQuestion: input.confirmedQuestion,
    recipientLabel: input.recipientLabel,
    saved: input.saved,
    queryAlias: input.queryAlias,
    attempt: input.attempt,
    deadlineAt: input.deadlineAt,
  });

  const existingInstr = getWishInstructionOnB(db, input.wishAlias);
  if (existingInstr?.state === 'closed') {
    return { state: 'needs_input', reasonCode: 'wish_closed' };
  }

  const dismissed = getDismissedVersionsOnB(db, input.wishAlias);
  const currentRecordings = () =>
    listOwnerRecordings(db, 'b').filter((r) => r.collectionAlias === pair.bCollectionAlias && inScope(r.versionId));

  const recordings = currentRecordings();
  const verifyMembers = async () => {
    if (
      boxScope &&
      db
        .prepare("SELECT 1 FROM observations WHERE pair=? AND outcome IN ('pending','failed','downloaded')")
        .get(input.pairAlias)
    )
      return false;
    for (const record of recordings) await verifyCached(db, clock, peer.box, record.versionId);
    input.guard?.();
    return unchanged();
  };
  const unchanged = () =>
    eligible() &&
    getWishInstructionOnB(db, input.wishAlias)?.queryAlias === input.queryAlias &&
    getDismissedVersionsOnB(db, input.wishAlias).size === dismissed.size &&
    currentRecordings()
      .map((r) => r.versionId)
      .join() === recordings.map((r) => r.versionId).join();
  let retrieval;
  try {
    const guard = () => {
      input.guard?.();
      if (!unchanged()) throw Error('Collection changed');
    };
    const verify = async () => (await verifyLive()) && (await verifyMembers());
    if (!(await verify())) return { state: 'incomplete' };
    const prepared = await prepareCollection(
      db,
      clock,
      input.pairAlias,
      recordings.map((r) => r.versionId),
      guard,
    );
    if (input.corpus && input.corpus !== prepared.gen.corpus) return { state: 'incomplete' };
    retrieval = await retrieve(
      db,
      clock,
      prepared,
      peer,
      {
        pairAlias: input.pairAlias,
        pairRevision: input.pairRevision,
        wishAlias: input.wishAlias,
        wishRevision: input.wishRevision,
        attempt: input.attempt,
        extractorVersion: EXTRACTOR_VERSION,
        deadlineAt: input.deadlineAt,
      },
      input.queryAlias,
      dismissed,
      verify,
      input.scan,
    );
    retrieval.guard();
  } catch (error) {
    if (input.corpus) throw error;
    return { state: 'incomplete', reasonCode: 'discovery_unavailable' };
  }
  if (!recordings.length) return { state: 'miss', reasonCode: 'no_eligible_recordings' };

  // Ensure local spectral landmark index exists for each eligible recording version.
  const indexed: Array<{
    versionId: string;
    durationMs: number;
    perspectiveLabel: string;
    landmarks: Array<{ hash: number; tMs: number }>;
  }> = [];
  const priority = new Map([...retrieval.shortlist].map((v, i) => [v, i]));
  const ordered = recordings
    .filter((r) => !dismissed.has(r.versionId))
    .sort((a, b) => (priority.get(a.versionId) ?? Infinity) - (priority.get(b.versionId) ?? Infinity));
  for (const rec of ordered) {
    if (!(await recordingIsIntact(rec)) || !unchanged()) return { state: 'incomplete' };
    let entry;
    try {
      entry = await indexRecording(db, clock, rec, () => {
        input.guard?.();
        if (!unchanged()) throw Error('Changed');
      });
    } catch (error) {
      if (error instanceof MediaError && error.code === 'quiet_interval') continue;
      return { state: 'incomplete' };
    }
    // Up to 120 landmarks per second. Overlap pages to retain boundary matches.
    for (let start = 0; start < entry.durationMs; start += 20_000) {
      const end = start + 30_000;
      const landmarks = entry.landmarks.filter((l) => l.tMs >= start && l.tMs < end);
      indexed.push({ ...entry, landmarks, perspectiveLabel: rec.perspectiveLabel });
      if (end >= entry.durationMs) break;
    }
  }

  if (indexed.length === 0) {
    return { state: 'miss', reasonCode: 'no_usable_audio' };
  }

  const pages: (typeof indexed)[] = [];
  let count = 0;
  for (const candidate of indexed) {
    if (
      !pages.length ||
      pages.at(-1)!.some((item) => item.versionId === candidate.versionId) ||
      pages.at(-1)!.length >= BATCH_SIZE ||
      count + candidate.landmarks.length > DEFAULT_RESOURCE_LIMITS.comparisonMaxLandmarks
    ) {
      pages.push([]);
      count = 0;
    }
    pages.at(-1)!.push(candidate);
    count += candidate.landmarks.length;
  }
  const batchTotal = pages.length;
  const comparisonRevision =
    createHash('sha256')
      .update(JSON.stringify([input.corpus, ordered.map((r) => r.versionId)]))
      .digest()
      .readUIntBE(0, 6) + 1;
  const batchResults: BatchComparisonResult[] = [];
  for (let b = 0; b < batchTotal; b += 1) {
    const slice = pages[b]!;
    try {
      if (!(await verifyLive()) || !(await verifyMembers())) return { state: 'incomplete' };
      retrieval.guard();
      const res = await peer.compareBatchOnC({
        queryAlias: input.queryAlias,
        comparisonRevision,
        pairAlias: input.pairAlias,
        pairRevision: input.pairRevision,
        wishAlias: input.wishAlias,
        wishRevision: input.wishRevision,
        attempt: input.attempt,
        extractorVersion: EXTRACTOR_VERSION,
        batchIndex: b,
        batchTotal,
        candidates: slice.map((s) => ({
          candidateAlias: s.versionId,
          landmarks: s.landmarks,
        })),
      });
      if (
        res.batchIndex !== b ||
        res.batchTotal !== batchTotal ||
        res.results.length !== slice.length ||
        !slice.every((s) => res.results.some((r) => r.candidateAlias === s.versionId))
      )
        return { state: 'incomplete' };
      batchResults.push(res);
    } catch {
      return { state: 'incomplete', reasonCode: 'matcher_unavailable' };
    }
  }

  try {
    if (!(await verifyLive()) || !(await verifyMembers())) return { state: 'incomplete' };
  } catch {
    return { state: 'incomplete' };
  }
  const thresholds = loadThresholds();
  const merged = mergeCandidateBatches(batchResults, thresholds, dismissed);
  try {
    // Overlapping comparison pages can return the same recording more than once.
    const compared = new Set(batchResults.flatMap(batch => batch.results.map(r => r.candidateAlias)));
    if (!(await retrieval.finish(merged, compared.size)))
      return { state: 'incomplete', reasonCode: 'unretrieved_contender' };
  } catch (error) {
    if (input.corpus) throw error;
    return { state: 'incomplete' };
  }

  if (merged.status !== 'matched' || !merged.topCandidateAlias || merged.shiftMs === null) {
    if (merged.status === 'incomplete') return { state: 'incomplete', reasonCode: 'incomplete_batches' };
    if (merged.status === 'ambiguous') return { state: 'tied', reasonCode: 'ambiguous' };
    if (merged.status === 'weak') return { state: 'weak', reasonCode: 'weak_signal' };
    return { state: 'miss', reasonCode: 'no_match' };
  }

  const winner = indexed.find((i) => i.versionId === merged.topCandidateAlias);
  if (!winner) {
    return { state: 'incomplete', reasonCode: 'winner_missing' };
  }

  const bounds = deriveProposalBoundsOnB(merged.shiftMs, input.lengthMs, input.instantMs, winner.durationMs);
  if (!bounds) {
    return { state: 'miss', reasonCode: 'no_overlap_at_instant' };
  }

  const original = recordings.find((r) => r.versionId === winner.versionId);
  if (!original || !(await recordingIsIntact(original)) || !unchanged()) return { state: 'incomplete' };
  try {
    if (!(await verifyLive()) || !(await verifyMembers())) return { state: 'incomplete' };
  } catch {
    return { state: 'incomplete' };
  }

  const proposal = {
    wishAlias: input.wishAlias,
    versionId: winner.versionId,
    attempt: input.attempt,
    shiftMs: merged.shiftMs,
    proposedStartMs: bounds.startB,
    proposedEndMs: bounds.endB,
    instantOnBMs: bounds.instantOnB,
    supportCount: merged.supportCount,
    weightedScore: merged.weightedScore,
    competingScore: merged.competingScore,
    recipientLabel: input.recipientLabel,
    question: input.confirmedQuestion,
    perspectiveLabel: winner.perspectiveLabel,
    deadlineAt: input.deadlineAt,
  };
  atomic(db, () => {
    retrieval.guard();
    input.guard?.();
    if (!unchanged()) throw Error('Scope changed');
    createCandidateAndPendingReviewOnB(db, clock(), proposal);
    input.onReview?.();
  });

  // Never leak candidate IDs, shiftMs, or evidence to A.
  return { state: 'review' };
}
