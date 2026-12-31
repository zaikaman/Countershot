// No filesystem, credentials or matching code. Labels enter only after predictions are sealed.
export const rankings = ['sparse', 'dense', 'fused'] as const;
export const methods = ['date', 'envelope', 'exhaustive', ...rankings] as const;
export type Method = (typeof methods)[number];
export type Hit = { alias: string; start: number; end: number };
export type Decision = {
  state: 'matched' | 'abstained' | 'weak' | 'ambiguous' | 'miss' | 'incomplete' | 'quiet' | 'no_overlap';
  top: string | null;
  lag: number | null;
  runner: string | null;
  covered: boolean;
  ms: number;
  first?: Hit[];
  expanded?: Hit[];
  missingDates?: string[];
};
export type Prediction = {
  id: string;
  selectedMs: number;
  dependencies: string[];
  methods: Record<Method, Decision>;
  preparationMs?: number;
};
export type Truth = {
  id: string;
  source: string | null;
  lag: number | null;
  subject?: 'visible' | 'other' | 'unknown';
};
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid evaluation record');
}
export function score(predictions: Prediction[], answers: Truth[]) {
  const labels = new Map(answers.map((a) => [a.id, a]));
  check(
    labels.size === answers.length &&
      predictions.length === labels.size &&
      new Set(predictions.map((p) => p.id)).size === labels.size,
  );
  const rows = predictions.map((p) => {
    const t = labels.get(p.id);
    check(
      t &&
        (t.source === null ? t.lag === null : !!t.source && Number.isSafeInteger(t.lag)) &&
        Number.isSafeInteger(p.selectedMs),
    );
    const positive = t.source !== null,
      at = p.selectedMs + (t.lag ?? 0);
    check(!positive || at >= 0);
    const source = (h: Hit) => h.alias === t.source;
    const covers = (h: Hit) => source(h) && h.start <= at && at < h.end;
    return {
      id: p.id,
      positive,
      subject: t.subject ?? 'unknown',
      dependencies: p.dependencies,
      decisions: methods.map((method) => {
        const d = p.methods[method],
          ranked = rankings.some((r) => r === method);
        check(
          d &&
            Number.isFinite(d.ms) &&
            d.ms >= 0 &&
            (!ranked || (d.first && d.first.length <= 20 && (d.expanded?.length ?? 0) <= 80)),
        );
        const proposed = d.state === 'matched';
        check(!proposed || (d.top !== null && Number.isSafeInteger(d.lag)));
        const accepted = proposed && d.covered;
        const error = accepted && positive && d.top === t.source ? Math.abs(d.lag! - t.lag!) : null;
        const correct = error !== null && error < 100;
        const invalid = d.state === 'incomplete' || (proposed && !d.covered);
        return {
          method,
          state: d.state,
          accepted,
          error,
          correct,
          incomplete: invalid,
          falseAccept: proposed && !correct,
          abstain: !proposed && !invalid,
          runnerCorrect: positive && d.runner === t.source,
          ms: d.ms,
          recall:
            positive && ranked
              ? [1, 5, 20].map((k) => ({
                  k,
                  source: d.first!.slice(0, k).some(source),
                  window: d.first!.slice(0, k).some(covers),
                }))
              : [],
          omitted: positive && ranked && ![...d.first!, ...(d.expanded ?? [])].some(covers),
        };
      }),
    };
  });
  return {
    rows,
    positives: rows.filter((r) => r.positive).length,
    negatives: rows.filter((r) => !r.positive).length,
    metrics: methods.map((method, i) => {
      const ds = rows.map((r) => r.decisions[i]!);
      const errors = ds.flatMap((d) => (d.error === null ? [] : [d.error])).sort((a, b) => a - b);
      const n = errors.length;
      return {
        method,
        correct: ds.filter((d) => d.correct).length,
        negativeAccepts: ds.filter((d, j) => !rows[j]!.positive && d.falseAccept).length,
        falseAccepts: ds.filter((d) => d.falseAccept).length,
        incomplete: ds.filter((d) => d.incomplete).length,
        abstentions: ds.filter((d) => d.abstain).length,
        median: n ? (errors[Math.floor((n - 1) / 2)]! + errors[Math.floor(n / 2)]!) / 2 : null,
        worst: errors.at(-1) ?? null,
        missedAfterExpansion: ds.filter((d) => d.omitted).length,
        recall: rankings.some((r) => r === method)
          ? [1, 5, 20].map((k) => ({
              k,
              source: ds.filter((d) => d.recall.some((r) => r.k === k && r.source)).length,
              window: ds.filter((d) => d.recall.some((r) => r.k === k && r.window)).length,
            }))
          : [],
      };
    }),
  };
}

export type PreparedRun = {
  operation: string;
  expected: 'review' | 'miss';
  rendered: 'review' | 'miss' | 'failed';
  elapsedMs: number;
};
export function latency(runs: PreparedRun[]) {
  check(runs.length === 100 && new Set(runs.map((r) => r.operation)).size === 100);
  const times = runs.map((r, i) => {
    check(
      r.operation &&
        r.expected === (i % 2 ? 'miss' : 'review') &&
        Number.isFinite(r.elapsedMs) &&
        r.elapsedMs >= 0,
    );
    return r.expected === r.rendered ? r.elapsedMs : Infinity;
  });
  const successes = times.filter((t) => t < 3000).length;
  const p95 = [...times].sort((a, b) => a - b)[94]!;
  return {
    successes,
    passed: successes >= 95,
    p95: Number.isFinite(p95) ? p95 : 'infinite',
    times: times.map((v) => (Number.isFinite(v) ? v : 'infinite')),
  };
}
