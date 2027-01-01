import type { BatchComparisonResult, compareLandmarksBatch } from '../media/compare.js';
import type { Strategy } from '../agent/planner.js';

// One selection (<=10s), one 30s page intersecting at most three 28s extraction blocks.
export const limits = {
  pages: 32,
  pageBytes: 640 * 1024,
  leaseMs: 120000,
  claim: 256,
  advance: 512,
  page: 512,
  complete: 16384,
};
export type Role = 'requester' | 'contributor';
export type Claim = {
  work: string;
  generation: number;
  role: Role;
  revision: number;
  lease: string;
  expires: number;
  scope: string;
};
export type Choice = { strategy: Strategy; lengthMs: number; instantRelMs: number; focusInstantMs: number };
export type Page = Omit<Parameters<typeof compareLandmarksBatch>[0], 'thresholds'>;
type Requests = {
  claim: { version: 1; generation: number; request: string };
  advance: Claim & { action: 'plan' };
  page: Claim & { index: number };
  complete: Claim & { effect: string } & (
      { role: 'requester'; selection: Strategy; startRelMs: number; endRelMs: number } |
      { role: 'contributor'; batches: BatchComparisonResult[] }
    );
};
export type Endpoint = keyof Requests;
export const uuid = (s: unknown): s is string =>
  typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s);
export const sha = (s: unknown): s is string => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
export const integer = (n: number, min = 1, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(n) && n >= min && n <= max;
export function check(ok: unknown): asserts ok {
  if (!ok) throw Error('Invalid owner protocol');
}
export function exact(o: unknown, keys: string) {
  check(
    o &&
      typeof o === 'object' &&
      !Array.isArray(o) &&
      Object.keys(o).sort().join(' ') === keys.split(' ').sort().join(' ') &&
      Object.keys(o).length === keys.split(' ').length &&
      keys.split(' ').every((k) => Object.hasOwn(o, k)),
  );
}
const fields = 'work generation role revision lease expires scope';
export function validateClaim(c: Claim, extra = '') {
  exact(c, fields + extra);
  check(
    uuid(c.work) &&
      uuid(c.lease) &&
      sha(c.scope) &&
      integer(c.generation) &&
      integer(c.revision) &&
      integer(c.expires) &&
      (c.role === 'requester' || c.role === 'contributor'),
  );
}
export const sameClaim = (a: Claim, b: Claim) =>
  fields.split(' ').every((k) => a[k as keyof Claim] === b[k as keyof Claim]);
const strategy = (s: unknown) => s === 'lead' || s === 'follow' || s === 'whole';
export function validateChoice(c: Choice) {
  exact(c, 'strategy lengthMs instantRelMs focusInstantMs');
  check(strategy(c.strategy) && integer(c.lengthMs, 40, 10000) && integer(c.instantRelMs, 0, c.lengthMs - 1)
    && integer(c.focusInstantMs, 0, c.instantRelMs));
}
export function validatePage(p: Page) {
  exact(p, 'batchIndex batchTotal lengthMs instantRelMs queryLandmarks candidates');
  check(
    integer(p.batchTotal, 1, limits.pages) &&
      integer(p.batchIndex, 0, p.batchTotal - 1) &&
      Array.isArray(p.candidates) &&
      p.candidates.length === 1,
  );
  check(integer(p.lengthMs, 40, 10000) && integer(p.instantRelMs, 0, p.lengthMs - 1));
  const c = p.candidates[0]!;
  exact(c, 'candidateAlias landmarks');
  check(sha(c.candidateAlias));
  for (const [points, max, until] of [
    [p.queryLandmarks, 4096, p.lengthMs],
    [c.landmarks, 12288, 86400000],
  ] as const) {
    check(Array.isArray(points) && points.length <= max);
    for (const point of points) {
      exact(point, 'hash tMs');
      check(integer(point.hash, 0, 0xffffff) && integer(point.tMs, 0, until - 1));
    }
  }
}
export function parseRequest<K extends Endpoint>(route: K, body: unknown): Requests[K] {
  if (route === 'claim') {
    const c = body as Requests['claim'];
    exact(c, 'version generation request');
    check(c.version === 1 && uuid(c.request) && integer(c.generation));
  } else if (route === 'advance') {
    const c = body as Requests['advance'];
    validateClaim(c, ' action');
    check(c.role === 'requester' && c.action === 'plan');
  } else if (route === 'page') {
    const c = body as Requests['page'];
    validateClaim(c, ' index');
    check(c.role === 'contributor' && integer(c.index, 0, limits.pages - 1));
  } else {
    const c = body as Requests['complete'];
    validateClaim(c, c.role === 'requester' ? ' effect selection startRelMs endRelMs' : ' effect batches');
    check(uuid(c.effect));
    if (c.role === 'requester') check(strategy(c.selection) && integer(c.startRelMs, 0, 9960) &&
      integer(c.endRelMs, c.startRelMs + 40, 10000));
    else {
      check(Array.isArray(c.batches) && integer(c.batches.length, 1, limits.pages));
      for (const [i, b] of c.batches.entries()) {
        exact(b, 'batchIndex batchTotal results');
        check(
          b.batchIndex === i &&
            b.batchTotal === c.batches.length &&
            Array.isArray(b.results) &&
            b.results.length === 1,
        );
        const r = b.results[0]!;
        exact(
          r,
          'candidateAlias shiftMs supportCount weightedScore spreadMs binCount competingLagScore coversInstant',
        );
        check(
          sha(r.candidateAlias) &&
            (r.shiftMs === null || integer(r.shiftMs, -10000, 86400000)) &&
            integer(r.supportCount, 0, 4096) &&
            integer(r.spreadMs, 0, 10000) &&
            integer(r.binCount, 0, 10) &&
            [r.weightedScore, r.competingLagScore].every((n) => Number.isFinite(n) && n >= 0 && n <= 4096) &&
            typeof r.coversInstant === 'boolean',
        );
      }
    }
  }
  return body as Requests[K];
}
