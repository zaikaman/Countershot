import type { DatabaseSync } from 'node:sqlite';
import type { SearchScope, RetrievalAttempt } from '../../shared/contracts.js';
import { document, maxSequence, type Prepared } from '../store/windows.js';
import { type Projection, validProjection, PROJECTION } from '../media/projection.js';
import type { SearchPeerClient } from './search.js';
import type { MergedMatchDecision } from './candidates.js';
import { DiscoveryFailure } from '../integrations/pinecone.js';
import { loadThresholds } from '../media/compare.js';

// Only the local test harness and explicitly selected fixture mode use these rankings.
function fixtureRanking(p: Prepared, q: Projection, k: number) {
  const sparse = new Map(q.sparse.indices.map((v, i) => [v, q.sparse.values[i]!]));
  const items = p.rows.map((row) => {
    const d = document(p.gen.id, row, p.entries.get(row.version)!);
    const s = d.sparse.indices.reduce((sum, v, i) => sum + (sparse.get(v) ?? 0) * d.sparse.values[i]!, 0);
    const t = d.dense.reduce((sum, v, i) => sum + v * q.dense[i]!, 0);
    return { id: d._id, s, t, fused: 0 };
  });
  for (const key of ['s', 't'] as const) {
    const ordered = [...items].sort((a, b) => b[key] - a[key]);
    ordered.forEach((x, i) => {
      if (x[key] > 0) x.fused += 1 / (61 + i);
    });
  }
  return items
    .sort((a, b) => b.fused - a.fused)
    .slice(0, k)
    .map((x) => x.id);
}

export async function retrieve(
  db: DatabaseSync,
  clock: () => number,
  p: Prepared,
  peer: SearchPeerClient,
  scope: SearchScope,
  alias: string,
  dismissed: Set<string>,
  verify: () => Promise<boolean>,
  scan?: string,
) {
  const { index, gen, guard, rows } = p;
  const began = performance.now();
  let retrievalMs = 0;
  const mapped = new Map(rows.map((r) => [r.id, r.version]));
  const eligibleWindows = [...mapped.keys()].filter(id => !dismissed.has(mapped.get(id)!));
  const live = async () => {
    if (!(await verify())) throw new DiscoveryFailure();
    guard();
  };
  const versionIds = (ids: string[]) => new Set(ids.map((id) => mapped.get(id)!));
  const rank = async (k: number) => {
    const started = performance.now();
    if (!eligibleWindows.length) return [];
    await live();
    if (index !== 'fixture') {
      await index.verify();
      await live();
    }
    // This request-local vector is never returned, stored or reused for ingestion.
    const q = await peer.featuresOnC?.(alias, scope);
    if (!validProjection(q)) throw new DiscoveryFailure();
    await live();
    const ids =
      index === 'fixture' ? fixtureRanking(p, q, k) : await index.search(gen.id, q, k, 'fused', maxSequence(rows));
    await live();
    if (ids.some((id) => !mapped.has(id))) throw new DiscoveryFailure();
    retrievalMs += performance.now() - started;
    return ids.filter((id) => !dismissed.has(mapped.get(id)!));
  };
  const firstHits = await rank(20);
  const shortlist = versionIds(firstHits);
  const initial = {
    version: 1,
    eligibleWindows: eligibleWindows.length,
    eligibleVersions: versionIds(eligibleWindows).size,
    firstHits: new Set(firstHits).size,
    firstVersions: shortlist.size,
  };
  const ranking = (index === 'fixture' ? 'fixture' : 'pinecone') + '-rrf60-' + PROJECTION;
  const record = (expandedHits: string[] | null, outcome: string, result?: MergedMatchDecision, compared = 0) => {
    const attempt: RetrievalAttempt = { ...scope, corpus: gen.corpus, ranking, firstHits, expandedHits, outcome };
    const hits = [...new Set([...firstHits, ...(expandedHits ?? [])])];
    const evidence = {
      scan,
      summary: {
        ...initial,
        expandedHits: expandedHits === null ? null : new Set(expandedHits).size,
        uniqueHits: hits.length,
        shortlistedVersions: versionIds(hits).size,
        comparedVersions: compared,
      },
      pairRevision: scope.pairRevision,
      extractor: scope.extractorVersion,
      deadline: scope.deadlineAt,
      retrievalMs,
      comparisonMs: Math.max(0, performance.now() - began - retrievalMs),
      compared,
      complete: !!result && result.status !== 'incomplete' && outcome !== 'omitted',
      ...(result
        ? {
            winner: result.topCandidateAlias,
            score: result.weightedScore,
            competitor: result.competingScore,
            support: result.supportCount,
            rivals: result.alternatives.map((r) => r.candidateAlias),
          }
        : {}),
    };
    db.prepare(
      'INSERT INTO retrieval_attempts(wish,revision,attempt,corpus,generation,ranking,first_hits,expanded,expanded_hits,evidence,outcome,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
    ).run(
      attempt.wishAlias,
      attempt.wishRevision,
      attempt.attempt,
      attempt.corpus,
      gen.id,
      ranking,
      JSON.stringify(firstHits),
      Number(expandedHits !== null),
      expandedHits ? JSON.stringify(expandedHits) : null,
      JSON.stringify(evidence),
      outcome,
      new Date(clock()).toISOString(),
    );
  };
  // Append-only first pass survives an interruption during the safety check or expansion.
  guard();
  record(null, shortlist.size || rows.length ? 'ranked' : 'empty');
  return {
    shortlist,
    guard,
    finish: async (result: MergedMatchDecision, comparedVersions: number) => {
      await live();
      const t = loadThresholds();
      const omitted = result.alternatives.some(
        (r) =>
          !shortlist.has(r.candidateAlias) &&
          r.coversInstant &&
          r.supportCount >= t.minAnchors &&
          r.spreadMs >= t.minSpreadMs &&
          r.binCount >= t.minBins,
      );
      const missingTop =
        result.topCandidateAlias !== null &&
        !shortlist.has(result.topCandidateAlias) &&
        ['matched', 'ambiguous'].includes(result.status);
      let expanded: string[] | null = null;
      if (omitted || missingTop) expanded = await rank(80);
      const eligible = new Set([...shortlist, ...versionIds(expanded ?? [])]);
      const blocked =
        (missingTop && !eligible.has(result.topCandidateAlias!)) ||
        result.alternatives.some(
          (r) =>
            !eligible.has(r.candidateAlias) &&
            r.coversInstant &&
            r.supportCount >= t.minAnchors &&
            r.spreadMs >= t.minSpreadMs &&
            r.binCount >= t.minBins,
        );
      guard();
      record(expanded, blocked ? 'omitted' : result.status, result, comparedVersions);
      return !blocked;
    },
  };
}
