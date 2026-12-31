export interface CaptionCue {
  startMs: number;
  endMs: number;
  text: string;
}

const MAX_CUES = 200;
const MAX_CUE_TEXT_LEN = 240;

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if ((code >= 0 && code <= 8) || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127) {
      return true;
    }
  }
  return false;
}

/**
 * Validates plain-text timed caption cues against exact recording version duration.
 * Preserves descriptive sound cues such as `[laughs]`, and strictly rejects HTML/script markup,
 * control characters, reversed bounds, overlapping intervals, or out-of-range timestamps.
 */
export function validateCaptionCues(raw: unknown, durationMs: number): { ok: true; cues: CaptionCue[] } | { ok: false; code: 'bad_request' | 'unprocessable_entity'; message: string } {
  if (!Array.isArray(raw)) {
    return { ok: false, code: 'bad_request', message: 'cues must be an array.' };
  }
  if (raw.length > MAX_CUES) {
    return { ok: false, code: 'bad_request', message: `Too many caption cues (max ${MAX_CUES}).` };
  }

  const parsed: CaptionCue[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return { ok: false, code: 'bad_request', message: 'Each cue must be an object with startMs, endMs and text.' };
    }
    const obj = item as Record<string, unknown>;
    const allowed = new Set(['startMs', 'endMs', 'text']);
    for (const k of Object.keys(obj)) {
      if (!allowed.has(k)) {
        return { ok: false, code: 'bad_request', message: `Unexpected cue field "${k}".` };
      }
    }
    const startMs = obj.startMs;
    const endMs = obj.endMs;
    const text = obj.text;
    if (
      typeof startMs !== 'number' ||
      !Number.isSafeInteger(startMs) ||
      typeof endMs !== 'number' ||
      !Number.isSafeInteger(endMs)
    ) {
      return { ok: false, code: 'bad_request', message: 'Cue timestamps must be integers in milliseconds.' };
    }
    if (typeof text !== 'string') {
      return { ok: false, code: 'bad_request', message: 'Cue text must be a plain string.' };
    }
    const trimmed = text.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_CUE_TEXT_LEN) {
      return { ok: false, code: 'bad_request', message: `Cue text must be 1–${MAX_CUE_TEXT_LEN} characters.` };
    }
    // Reject angle brackets / active markup and non-printable control characters.
    if (/[<>]/.test(trimmed) || hasControlChars(trimmed)) {
      return { ok: false, code: 'bad_request', message: 'Caption text must be plain text without HTML or markup.' };
    }
    if (startMs < 0 || endMs <= startMs || endMs > durationMs) {
      return {
        ok: false,
        code: 'unprocessable_entity',
        message: 'Caption timestamps must stay inside the recording duration with start before end.',
      };
    }
    parsed.push({ startMs, endMs, text: trimmed });
  }

  parsed.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  for (let i = 1; i < parsed.length; i += 1) {
    if (parsed[i]!.startMs < parsed[i - 1]!.endMs) {
      return { ok: false, code: 'unprocessable_entity', message: 'Caption cues must not overlap.' };
    }
  }
  return { ok: true, cues: parsed };
}

// Prefer short phrases. Repack dense speech before rejecting the entire draft.
export function speechCues(words: CaptionCue[], duration: number) {
  let prior = 0;
  for (const word of words) {
    if (!validateCaptionCues([word], duration).ok || word.startMs < prior)
      throw Error('Invalid speech timing');
    prior = word.endMs;
  }
  for (const width of [70, 140, MAX_CUE_TEXT_LEN]) {
    const cues: CaptionCue[] = [];
    for (const word of words) {
      const last = cues.at(-1);
      if (
        last &&
        last.text.length + word.text.length + 1 <= width &&
        (width === MAX_CUE_TEXT_LEN || (word.startMs - last.endMs < 750 && word.endMs - last.startMs <= 5000))
      ) {
        last.text += ' ' + word.text;
        last.endMs = word.endMs;
      } else cues.push({ ...word });
    }
    const parsed = validateCaptionCues(cues, duration);
    if (parsed.ok && cues.length) return parsed.cues;
  }
  throw Error('Speech cannot fit the draft');
}
