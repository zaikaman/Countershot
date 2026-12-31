import type { MemoryHit } from '../shared/memory.js';

export type Evidence = MemoryHit['reasons'][number] & { at: number; embedding: string; confidence?: number };
export type Query = {
  words: string;
  visual: string | null;
  reference?: { direction: 'after' | 'before'; words: string };
};
function decode(s: string) {
  return new Int8Array(Buffer.from(s, 'base64'));
}
function similarity(a: Int8Array, b: Int8Array) {
  if (a.length !== b.length || !a.length) return 0;
  let aa = 0,
    ab = 0,
    bb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!,
      y = b[i]!;
    aa += x * x;
    ab += x * y;
    bb += y * y;
  }
  return ab / Math.sqrt(aa * bb || 1);
}
const tokens = (s: string) =>
  s
    .toLowerCase()
    .replace(
      /\b(laugh(?:ing|ed|ter|s)?|chuckl(?:ing|ed|es?)|gigg(?:le|ling|led|les)|chortl(?:ing|ed|es?))\b/g,
      'laugh',
    )
    .replace(/\b(applaud(?:ing|ed|s)?|applause|clapping)\b/g, 'clap')
    .replace(/\b(start(?:ed|ing)?|began|begins?|first|burst|starts)\b/g, ' ')
    .match(/[\p{L}\p{N}]+/gu)
    ?.filter(
      (t) =>
        t.length > 2 &&
        !/^(what|which|when|where|the|did|was|were|has|are|there|they|any|and|with|said|says|hear|see|that|this|she|someone|somebody|about|video|show|find|does|all|from|everyone|after|before|their|can|who|you|for|how|while|into|moment)$/.test(
          t,
        ),
    ) ?? [];

// An action caption can say "[applause]" without describing a crowd. Only
// discount generic subjects for sound cues, retaining locations, objects,
// negation and other qualifiers. A visual search still needs its subjects.
function searchTerms(target: string) {
  const terms = new Set(tokens(target));
  if (terms.has('laugh') || terms.has('clap')) {
    for (const subject of ['people', 'group', 'crowd', 'together']) terms.delete(subject);
  }
  return terms;
}

// Each recording is authorized and version-checked by the caller. These are suggestions
// for browsing a single original. No score here authorizes playback or aligns two videos.
export function rankMemories(
  question: string,
  q: Query,
  items: { versionId: string; rows: Evidence[] }[],
): MemoryHit[] {
  const words = decode(q.words),
    image = q.visual ? decode(q.visual) : null;
  const target = q.reference ? question.split(/\s+(?:before|after)\s+/i, 1)[0]! : question;
  const terms = searchTerms(target);
  // A speaker can name a subject in one line and describe it in the next.
  // Keep the timestamp and displayed evidence on the line with the detail.
  const dialogue = new Set(tokens(target.replace(/\b(?:talk(?:ing|ed)?|speaking|chatting) about\b/gi, ' ')));
  const useContext = dialogue.size >= 2 && !q.reference && !terms.has('laugh') && !terms.has('clap');
  const reference = q.reference ? decode(q.reference.words) : null;
  if (!terms.size) return [];
  const auditory =
    terms.has('laugh') ||
    terms.has('clap') ||
    /\b(hear|heard|mention(?:s|ed|ing)?|ringing|rang|chimed?|chiming|bark(?:ing|ed|s)?|honk(?:ing|ed|s)?|buzz(?:ing|ed)?|speak\w*|sing\w*|sang|laugh\w*|say\w*|said|sound\w*|cheer\w*|scream\w*|talk\w*|music\w*|loud\w*|shout\w*|noise\w*|appla\w*)\b/i.test(
      target,
    );
  // A static backdrop can answer a scene description. To locate a change
  // in that scene, require a peak above the recording's usual similarity
  // or independent support nearby (e.g. an action caption).
  const action =
    /\bwhen\s+(?:did|does|do)\b/i.test(target) ||
    /\b(?:(?:walk|jump|open|turn|enter)(?:s|ed|ing)|(?:clos|mov|wav)(?:es|ed|ing)|(?:draw|stand|throw)(?:s|ing)|leaving|running|writing|drew|stood|threw|wrote)\b/i.test(target);
  type Candidate = MemoryHit & { score: number };
  const ranked: Candidate[] = [];
  for (const { versionId, rows } of items) {
    // Test the reference event independently. A laugh alone cannot establish what preceded it.
    const anchors = reference
      ? rows.filter(
          (r) =>
            (r.kind === 'caption' ||
              r.kind === 'speech' ||
              (r.kind === 'sound' && (r.confidence ?? 0) >= 0.65)) &&
            similarity(reference, decode(r.embedding)) >= 0.4,
        )
      : [];
    if (reference && !anchors.length) continue;
    const frames = rows.filter((r) => r.kind === 'visual');
    const visual = frames.map((r) => (image ? similarity(image, decode(r.embedding)) : 0));
    const background = visual.reduce((a, b) => a + b, 0) / Math.max(1, visual.length);
    const adjacent = (i: number, k: number, limit: number) => {
      const gap = Math.abs((frames[k]?.at ?? Infinity) - frames[i]!.at);
      return gap > 0 && gap <= limit;
    };
    const frameMeans = visual.map((center, i) => {
      // Long videos sample at most 240 frames. Two distant or duplicated
      // timestamps cannot supply the neighboring picture evidence.
      const nearby = [center, ...[i - 1, i + 1].filter(k => adjacent(i, k, 3000)).map(k => visual[k]!)];
      return nearby.length > 1 ? nearby.reduce((a, b) => a + b, 0) / nearby.length : 0;
    });
    const tags = rows
      .filter((r) => r.kind === 'sound' && (r.confidence ?? 0) >= 0.2)
      .map((r) => ({ r, labels: new Set(tokens(r.text)) }));
    // Count distinct windows, never two labels from a single inference.
    const recurring = (r: Evidence, term: string) =>
      tags.some((t) => t.r.at !== r.at && Math.abs(t.r.at - r.at) <= 1500 && t.labels.has(term));
    const corroborated = new Set<Evidence>();
    for (const { r, labels } of tags) {
      for (const term of labels) {
        if (!terms.has(term) || !recurring(r, term)) continue;
        // Uncaptioned uploads may have a sustained visual cue for the same question.
        if (
          frames.some(
            (frame, i) =>
              Math.abs(frame.at - r.at) <= 1000 &&
              visual[i]! >= 0.24 &&
              frameMeans[i]! >= 0.21 &&
              visual[i]! - background >= 0.025,
          )
        )
          corroborated.add(r);
        for (const cue of rows) {
          if (cue.kind !== 'caption' || Math.abs(cue.at - r.at) > 1000 || !tokens(cue.text).includes(term))
            continue;
          corroborated.add(cue);
          corroborated.add(r);
        }
      }
    }
    const scored: { r: Evidence; score: number }[] = [];
    for (const r of rows) {
      if (r.kind === 'visual') continue;
      const semantic = similarity(words, decode(r.embedding));
      const same = new Set(tokens(r.text).filter((t) => terms.has(t))).size;
      const exact = same / terms.size;
      if (r.kind === 'sound') {
        // Reject isolated weak audio tags. Repeated evidence must come from another window.
        const repeats = tags.some(
          (t) => t.r.at !== r.at && Math.abs(t.r.at - r.at) <= 1500 && t.r.text === r.text,
        );
        if (
          !corroborated.has(r) &&
          ((r.confidence ?? 0) < (repeats ? 0.2 : 0.65) || (semantic < 0.54 && exact < 0.75))
        )
          continue;
        if (corroborated.has(r) && semantic < 0.4 && exact < 0.75) continue;
      } else if (semantic < 0.46 && exact < 0.65 && !(same && semantic >= (corroborated.has(r) ? 0.3 : 0.34)))
        continue;
      scored.push({
        r,
        score: Math.max(semantic, 0.55 * exact + 0.36 * semantic) + (r.kind === 'caption' ? 0.06 : 0),
      });
    }
    if (useContext) {
      // Only rerank independently eligible dialogue in this recording. A
      // distant mention, a sound label or another camera cannot add evidence.
      const lines = scored
        .filter(({ r }) => (r.kind === 'caption' || r.kind === 'speech') && !/^\s*\[/.test(r.text))
        .map((hit) => ({ hit, matches: tokens(hit.r.text).filter((word) => dialogue.has(word)) }))
        .filter(({ matches }) => matches.length > 0)
        .sort((a, b) => a.hit.r.at - b.hit.r.at);
      for (const [i, { hit, matches }] of lines.entries()) {
        const coverage = new Set(matches);
        // A complete line deserves at least the same boost as a split one.
        if (coverage.size === dialogue.size) {
          hit.score += 0.24;
          continue;
        }
        for (let j = i - 1; j >= 0; j--) {
          const prior = lines[j]!;
          const gap = hit.r.at - prior.hit.r.at;
          if (gap > 6000) break;
          if (gap === 0) continue;
          for (const word of prior.matches) coverage.add(word);
          if (coverage.size === dialogue.size) {
            hit.score += 0.24;
            break;
          }
        }
      }
    }
    for (const [i, r] of frames.entries()) {
      const center = visual[i]!;
      const mean = frameMeans[i]!;
      const backed = scored.some((c) => c.r.kind !== 'visual' && Math.abs(c.r.at - r.at) < 1300);
      if (action && !backed && center - background < 0.025) continue;
      // A transient change can stand out against a long, otherwise similar scene.
      // Require support from another nearby frame even for a strong outlier.
      const transient =
        !auditory &&
        visual.length >= 8 &&
        center >= 0.25 &&
        center - background >= 0.045 &&
        [i - 1, i + 1].some(
          (k) => adjacent(i, k, 1000) && visual[k] !== undefined && visual[k]! >= 0.24,
        );
      if (
        !transient &&
        ((auditory && !backed) || center < (backed ? 0.235 : 0.265) || mean < (backed ? 0.21 : 0.25))
      )
        continue;
      scored.push({ r, score: Math.min(0.74, 0.43 + 4 * (center - 0.24) + 2 * (mean - 0.24)) });
    }
    for (const { r, score } of scored.sort((a, b) => b.score - a.score)) {
      const anchor = anchors
        .filter((a) => {
          const gap = (a.at - r.at) * (q.reference?.direction === 'before' ? 1 : -1);
          return gap > 0 && gap <= 6000;
        })
        .sort((a, b) => Math.abs(a.at - r.at) - Math.abs(b.at - r.at))[0];
      if (reference && !anchor) continue;
      const support = scored.filter((s) => Math.abs(s.r.at - r.at) <= 1300 && s.r.kind !== r.kind);
      const reasons = new Map([[r.kind, { kind: r.kind, text: r.text }]]);
      for (const s of support)
        if (!reasons.has(s.r.kind)) reasons.set(s.r.kind, { kind: s.r.kind, text: s.r.text });
      ranked.push({
        ...(anchor && q.reference
          ? { reference: { direction: q.reference.direction, at: anchor.at, text: anchor.text } }
          : {}),
        versionId,
        at: r.at,
        reasons: [...reasons.values()],
        score: score + 0.09 * (reasons.size - 1),
      });
    }
  }
  const best: MemoryHit[] = [];
  for (const hit of ranked.sort((a, b) => b.score - a.score)) {
    if (best.some((b) => b.versionId === hit.versionId && Math.abs(b.at - hit.at) < 3000)) continue;
    if (
      hit.reasons.length === 1 &&
      hit.reasons[0]?.kind === 'visual' &&
      best.some((b) => b.versionId === hit.versionId && b.reasons.some((r) => r.kind === 'visual'))
    )
      continue;
    best.push({
      versionId: hit.versionId,
      at: hit.at,
      reasons: hit.reasons,
      ...(hit.reference ? { reference: hit.reference } : {}),
    });
    if (best.length === 3) break;
  }
  return best;
}

// Keep hosted text out of embeddings, saved wishes and alignment. Match across cue boundaries.
export function phraseTimes(words: { text: string; startMs: number }[], phrase: string) {
  const tokens = (s: string) =>
    s
      .normalize('NFD')
      .toLowerCase()
      .replace(/\p{M}/gu, '')
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const query = tokens(phrase);
  const sequence = words.flatMap((w) => tokens(w.text).map((text) => ({ text, at: w.startMs })));
  return query.length
    ? sequence.filter((_, i) => query.every((t, j) => t === sequence[i + j]?.text)).map((w) => w.at)
    : [];
}
