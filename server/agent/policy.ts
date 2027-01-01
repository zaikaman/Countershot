export interface AuthorizedWindow {
  startMs: number;
  endMs: number;
  distinctiveness: number;
  reason: string;
}

export type PolicySignal =
  | 'matched'
  | 'quiet'
  | 'weak'
  | 'tied'
  | 'miss'
  | 'archive_unavailable'
  | 'permission_lost'
  | 'cancelled';

export interface PolicyDecision {
  action: 'propose_review' | 'retry_window' | 'needs_input' | 'incomplete' | 'completed_miss' | 'closed';
  reason: string;
  attemptsLeft: number;
}

function windowDistinctiveness(samples: Float32Array, sr: number, startMs: number, endMs: number): number {
  const s = Math.max(0, Math.floor((startMs / 1000) * sr));
  const e = Math.min(samples.length, Math.floor((endMs / 1000) * sr));
  if (e <= s) return 0;

  const frameLen = Math.max(1, Math.floor(0.05 * sr));
  const frameCount = Math.floor((e - s) / frameLen);
  if (frameCount === 0) return 0;

  let sum = 0;
  const envs: number[] = [];
  for (let f = 0; f < frameCount; f += 1) {
    let sq = 0;
    const base = s + f * frameLen;
    for (let i = 0; i < frameLen; i += 1) {
      const v = samples[base + i] ?? 0;
      sq += v * v;
    }
    const rms = Math.sqrt(sq / frameLen);
    envs.push(rms);
    sum += rms;
  }
  const mean = sum / frameCount;
  let variance = 0;
  for (const v of envs) {
    const d = v - mean;
    variance += d * d;
  }
  const std = Math.sqrt(variance / frameCount);
  // Reward dynamic variation (speech, paper tearing, laughter) over flat hum.
  return mean * 0.4 + std * 1.6;
}

/**
 * Ranks up to three distinct authorized sub-windows inside [authStartMs, authEndMs)
 * that ALL cover instantMs. Never widens the authorized interval.
 */
export function rankAuthorizedWindows(
  samples: Float32Array,
  sampleRateHz: number,
  authStartMs: number,
  authEndMs: number,
  instantMs: number,
): AuthorizedWindow[] {
  const candidates = authorizedIntervals(authStartMs, authEndMs, instantMs).map(window => ({
    ...window,
    distinctiveness: windowDistinctiveness(samples, sampleRateHz, window.startMs, window.endMs),
  }));
  candidates.sort((a, b) => b.distinctiveness - a.distinctiveness);
  return candidates.slice(0, 3);
}

// Also used on the requester with relative times only. Audio stays on the coordinator.
export function authorizedIntervals(authStartMs: number, authEndMs: number, instantMs: number) {
  const length = authEndMs - authStartMs;
  if (length <= 0 || instantMs < authStartMs || instantMs >= authEndMs) {
    return [];
  }

  const candidates: Omit<AuthorizedWindow, 'distinctiveness'>[] = [
    {
      startMs: authStartMs,
      endMs: authEndMs,
      reason: 'Full authorized interval.',
    },
  ];

  // Add up to two shorter focused sub-windows clamped strictly inside authorized bounds and covering instantMs.
  const subSpan = Math.max(2_000, Math.floor(length * 0.65));
  if (subSpan < length) {
    const leftStart = Math.max(authStartMs, Math.min(instantMs, authEndMs - subSpan));
    const leftEnd = Math.min(authEndMs, leftStart + subSpan);
    if (leftStart <= instantMs && instantMs < leftEnd && (leftStart !== authStartMs || leftEnd !== authEndMs)) {
      candidates.push({
        startMs: leftStart,
        endMs: leftEnd,
        reason: 'Tighter window centered from the chosen moment forward.',
      });
    }

    const rightEnd = Math.min(authEndMs, Math.max(instantMs + 1, authStartMs + subSpan));
    const rightStart = Math.max(authStartMs, rightEnd - subSpan);
    if (
      rightStart <= instantMs &&
      instantMs < rightEnd &&
      (rightStart !== leftStart || rightEnd !== leftEnd) &&
      (rightStart !== authStartMs || rightEnd !== authEndMs)
    ) {
      candidates.push({
        startMs: rightStart,
        endMs: rightEnd,
        reason: 'Tighter window capturing sound leading into the chosen moment.',
      });
    }
  }

  return candidates;
}

export function decideNextAction(input: {
  signal: PolicySignal;
  attemptsUsed: number;
  maxAttempts: number;
  remainingWindows: number;
}): PolicyDecision {
  const attemptsLeft = Math.max(0, input.maxAttempts - input.attemptsUsed);
  switch (input.signal) {
    case 'cancelled':
      return { action: 'closed', reason: 'Request was closed or cancelled.', attemptsLeft: 0 };
    case 'matched':
      return { action: 'propose_review', reason: 'Supported alignment awaits owner review.', attemptsLeft };
    case 'permission_lost':
      return { action: 'needs_input', reason: 'Active pairing or consent is required before searching.', attemptsLeft };
    case 'archive_unavailable':
      return {
        action: 'incomplete',
        reason: 'Archive check could not finish; retry once access returns.',
        attemptsLeft,
      };
    case 'quiet':
      return { action: 'needs_input', reason: 'Selected sound is too quiet to compare reliably.', attemptsLeft: 0 };
    case 'weak':
      if (attemptsLeft > 0 && input.remainingWindows > 0) {
        return {
          action: 'retry_window',
          reason: 'Trying another distinctive sub-window inside your selection.',
          attemptsLeft,
        };
      }
      return {
        action: 'needs_input',
        reason: 'Sound evidence stayed weak across authorized attempts.',
        attemptsLeft: 0,
      };
    case 'tied':
      return {
        action: 'needs_input',
        reason: 'Competing clips or timings could not be separated safely.',
        attemptsLeft: 0,
      };
    case 'miss':
    default:
      return {
        action: 'completed_miss',
        reason: 'No matching view was found in the current authorized collection.',
        attemptsLeft: 0,
      };
  }
}

export function orderRemainingWindows(windows: AuthorizedWindow[], suggestion: string | null) {
  if (windows.length === 3 && suggestion === 'try_window_3') {
    [windows[1], windows[2]] = [windows[2]!, windows[1]!];
  }
}
