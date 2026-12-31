import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { toRelativeLandmarkX, toWireQueryCoords, validateSelection } from '../../shared/timing.js';
import { extractPcmWindow } from '../media/audio.js';
import { getDefaultAnalysisWorkerPool } from '../media/analysis-worker.js';
import { EXTRACTOR_VERSION } from '../media/features.js';
import { MediaError } from '../media/limits.js';
import { storeQueryOnA } from '../store/features.js';
import { getPairByAlias, getRecordingVersion, recordingIsIntact } from '../store/pairs.js';
import { createWishOnA, getWishOnA, updateWishProgressOnA, type WishRecord } from '../store/wishes.js';
import type { ModelSetup } from './model.js';
import { planSearch } from './planner.js';
import { decideNextAction, rankAuthorizedWindows } from './policy.js';

export interface WishPeerClient {
  followUp?(target: 'b' | 'c', route: string, payload: Record<string, unknown>): Promise<void>;
  release?(
    alias: string,
    method: 'POST' | 'GET' | 'HEAD',
    payload: unknown,
    signal: AbortSignal,
    range?: string,
  ): Promise<Response>;
  putQueryOnC(queryAlias: string, payload: Record<string, unknown>): Promise<void>;
  deleteQueryOnC(queryAlias: string): Promise<void>;
  sendRequestToB(payload: Record<string, unknown>): Promise<{
    state: 'review' | 'miss' | 'weak' | 'tied' | 'incomplete' | 'needs_input';
    reasonCode?: string;
  }>;
}

const DEFAULT_WISH_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export async function startWishSearchOnA(
  db: DatabaseSync,
  clock: () => number,
  peer: WishPeerClient,
  input: {
    pairAlias: string;
    versionId: string;
    startMs: number;
    selectedMs: number;
    endMs: number;
    confirmedQuestion: string;
    model?: ModelSetup | undefined;
    onPlan?: (elapsedMs: number) => void;
  },
): Promise<WishRecord> {
  const nowMs = clock();
  const pair = getPairByAlias(db, input.pairAlias);
  if (!pair || !pair.featureProcessingConsent || pair.status !== 'active' || Date.parse(pair.expiresAt) <= nowMs) {
    throw new Error('permission_lost:Active pairing and consent are required.');
  }

  const version = getRecordingVersion(db, input.versionId);
  if (
    !version ||
    version.ownerRole !== 'a' ||
    !version.isCurrent ||
    version.collectionAlias !== pair.aCollectionAlias
  ) {
    throw new Error('invalid_version:Selected recording version is not available.');
  }

  const sel = validateSelection(input.startMs, input.selectedMs, input.endMs, version.durationMs);
  const wire = toWireQueryCoords({
    startMs: sel.startMs,
    instantMs: sel.instantMs,
    endMs: sel.endMs,
    durationA: version.durationMs,
  });

  let queryAlias = `q-${crypto.randomUUID()}`;
  const deadlineMs = Math.min(nowMs + DEFAULT_WISH_LIFETIME_MS, Date.parse(pair.expiresAt));
  const deadlineAt = new Date(deadlineMs).toISOString();

  const wish = createWishOnA(db, nowMs, {
    pairAlias: pair.pairAlias,
    pairRevision: pair.scopeRevision,
    sourceVersionId: version.versionId,
    startMs: sel.startMs,
    selectedMs: sel.instantMs,
    endMs: sel.endMs,
    confirmedQuestion: input.confirmedQuestion.trim().slice(0, 240),
    recipientLabel: 'Jo',
    deadlineAt,
    queryAlias,
  });

  try {
    if (!(await recordingIsIntact(version))) {
      return updateWishProgressOnA(db, clock(), wish.wishId, {
        state: 'incomplete',
        statusMessage: 'Recording unavailable',
        safeAction: 'Check the original and import it again.',
      })!;
    }
    // Keep the full request clock even when analysing a tighter interval.
    const span = Math.min(wire.lengthMs, 30_000);
    const offset = Math.max(0, Math.min(wire.instantMs - Math.floor(span / 2), wire.lengthMs - span));
    const pcm = await extractPcmWindow(version.privatePath, sel.startMs + offset, sel.startMs + offset + span);
    const windows = rankAuthorizedWindows(pcm.samples, pcm.sampleRateHz, 0, span, wire.instantMs - offset);
    // Start with all available evidence, then try the most distinctive alternatives.
    windows.sort((a, b) => b.endMs - b.startMs - (a.endMs - a.startMs));
    const current = () => {
      const live = getPairByAlias(db, wish.pairAlias);
      return (
        live?.status === 'active' &&
        live.scopeRevision === wish.pairRevision &&
        getWishOnA(db, wish.wishId)?.state === 'searching' &&
        clock() < deadlineMs &&
        getRecordingVersion(db, input.versionId)?.isCurrent
      );
    };
    let ordered = windows;
    if (input.model) {
      try {
        const began = performance.now();
        ordered = await planSearch(db, input.model, wish.wishId, wish.scopeRevision,
          wish.confirmedQuestion, windows, () => db.isOpen && !!current());
        input.onPlan?.(performance.now() - began);
      } catch {
        if (!current()) return getWishOnA(db, wish.wishId)!;
        return updateWishProgressOnA(db, clock(), wish.wishId, {
          state: 'incomplete',
          attemptsUsed: 0,
          statusMessage: 'The search agent is unavailable',
          safeAction: 'No comparison ran. Try a new search when the agent is back.',
        })!;
      }
    }
    for (const [index, window] of ordered.entries()) {
      if (!current()) break;
      const attempt = index + 1;
      if (index > 0) {
        // Retire the old descriptor before opening the next authorized window.
        await peer.deleteQueryOnC(queryAlias);
        if (!current()) break;
        queryAlias = `q-${crypto.randomUUID()}`;
        updateWishProgressOnA(db, clock(), wish.wishId, {
          state: 'searching',
          statusMessage: 'Checking another part of your selection',
          attemptsUsed: attempt,
          queryAlias,
        });
      }
      const extracted = await getDefaultAnalysisWorkerPool().runExtract({
        kind: 'extract',
        samples: pcm.samples,
        sampleRateHz: pcm.sampleRateHz,
        windowStartMs: window.startMs,
        windowEndMs: window.endMs,
      });
      if (!current()) break;
      const bounded = extracted.landmarks.map((l) => ({
        hash: l.hash,
        tMs: toRelativeLandmarkX(sel.startMs + offset + window.startMs + l.tMs, sel.startMs, wire.lengthMs),
      }));

      storeQueryOnA(db, clock(), {
        queryAlias,
        wishId: wish.wishId,
        attempt,
        extractorVersion: EXTRACTOR_VERSION,
        lengthMs: wire.lengthMs,
        instantRelMs: wire.instantMs,
        landmarks: bounded,
        expiresAt: deadlineAt,
      });

      // Submit query to C first and await acknowledgment BEFORE notifying B.
      await peer.putQueryOnC(queryAlias, {
        pairAlias: pair.pairAlias,
        pairRevision: pair.scopeRevision,
        wishAlias: wish.wishId,
        wishRevision: wish.scopeRevision,
        saved: false,
        attempt,
        lengthMs: wire.lengthMs,
        instantMs: wire.instantMs,
        extractorVersion: EXTRACTOR_VERSION,
        expiry: deadlineAt,
        landmarks: bounded,
      });

      if (!current()) break;
      const outcome = await peer.sendRequestToB({
        pairAlias: pair.pairAlias,
        pairRevision: pair.scopeRevision,
        wishAlias: wish.wishId,
        wishRevision: wish.scopeRevision,
        aVersionRef: version.versionId,
        purpose: 'moment_match',
        attempt,
        recipientLabel: 'Alex',
        confirmedQuestion: wish.confirmedQuestion,
        lengthMs: wire.lengthMs,
        instantMs: wire.instantMs,
        saved: false,
        deadlineAt,
        queryAlias,
      });

      if (!current()) break;
      if (outcome.state === 'review') {
        return updateWishProgressOnA(db, clock(), wish.wishId, {
          state: 'review',
          statusMessage: 'Waiting for a reply',
        })!;
      }
      if (outcome.state === 'incomplete') {
        return updateWishProgressOnA(db, clock(), wish.wishId, {
          state: 'incomplete',
          statusMessage: 'Search could not complete',
          safeAction: 'Try again once the other workspace is reachable.',
        })!;
      }
      if (outcome.state === 'needs_input') {
        return updateWishProgressOnA(db, clock(), wish.wishId, {
          state: 'needs_input',
          statusMessage: 'Access required',
          safeAction: 'Check that both owners are still connected.',
        })!;
      }

      // A narrower first tool cannot establish a miss for the entire selection.
      if (index === 0 && window !== windows[0] && outcome.state === 'miss') continue;
      const decision = decideNextAction({
        signal: outcome.state === 'tied' ? 'tied' : outcome.state === 'weak' ? 'weak' : 'miss',
        attemptsUsed: attempt,
        maxAttempts: wish.maxAttempts,
        remainingWindows: windows.length - attempt,
      });
      if (decision.action === 'retry_window') {
        continue;
      }
      if (decision.action === 'completed_miss') {
        return updateWishProgressOnA(db, clock(), wish.wishId, {
          state: 'miss',
          statusMessage: "This view isn't available",
          safeAction: 'Try a different interval or keep looking later.',
        })!;
      }
      return updateWishProgressOnA(db, clock(), wish.wishId, {
        state: 'needs_input',
        statusMessage: 'Needs a different interval',
        safeAction: decision.reason,
      })!;
    }
    return updateWishProgressOnA(db, clock(), wish.wishId, {
      state: 'closed',
      statusMessage: 'Closed',
      closed: true,
    })!;
  } catch (err) {
    if (err instanceof MediaError && err.code === 'quiet_interval') {
      return updateWishProgressOnA(db, clock(), wish.wishId, {
        state: 'needs_input',
        statusMessage: 'Selected sound is too quiet',
        safeAction: err.action,
      })!;
    }
    return updateWishProgressOnA(db, clock(), wish.wishId, {
      state: 'incomplete',
      statusMessage: 'Search could not complete',
      safeAction: 'Check connection and retry.',
    })!;
  }
}

export function followUpDeadline(db: DatabaseSync, now: number, wish: WishRecord, requested: unknown) {
  const pair = getPairByAlias(db, wish.pairAlias);
  if (
    !pair ||
    pair.status !== 'active' ||
    pair.scopeRevision !== wish.pairRevision ||
    Date.parse(pair.expiresAt) <= now ||
    Date.parse(wish.deadlineAt) <= now ||
    !getRecordingVersion(db, wish.sourceVersionId)?.isCurrent
  )
    return null;
  const date =
    requested === undefined
      ? now + DEFAULT_WISH_LIFETIME_MS
      : typeof requested === 'string' && requested.endsWith('Z')
        ? Date.parse(requested)
        : NaN;
  if (!Number.isFinite(date) || date <= now) return null;
  return new Date(Math.min(date, Date.parse(pair.expiresAt), now + DEFAULT_WISH_LIFETIME_MS)).toISOString();
}
