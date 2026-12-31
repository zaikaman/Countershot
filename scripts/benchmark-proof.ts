import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { PROJECTION } from '../server/media/projection.js';

export type Target = { sha256: string; instantMs: number } | null;
export type Check = {
  collection: string[];
  buildId: string;
  trial?: { wish: string; attempts: number; expected: Target };
};
export const sha = (input: string | Buffer) => createHash('sha256').update(input).digest('hex');
export function valid(condition: unknown): asserts condition {
  if (!condition) throw Error('Benchmark evidence unavailable');
}

export function validateCollection(digests: string[]) {
  valid(
    Array.isArray(digests) &&
      digests.length === 10 &&
      new Set(digests).size === 10 &&
      digests.every((d) => typeof d === 'string' && /^[a-f0-9]{64}$/.test(d)),
  );
}

// Runs under the B operator account only. Never return a version, file, name or offset to A.
export function inspectBenchmark(db: DatabaseSync, check: Check) {
  validateCollection(check.collection);
  const active = db.prepare('SELECT * FROM search_generations WHERE retired_at IS NULL').all();
  const g = active[0];
  valid(active.length === 1 && g && g.state === 'searchable' && g.projection === PROJECTION && g.verified_at);
  const rows = db
    .prepare(
      `SELECT v.version_id,v.sha256,v.duration_ms,
    EXISTS(SELECT 1 FROM search_windows w WHERE w.version=v.version_id AND w.generation=? AND w.state='visible') visible
    FROM recording_versions v JOIN observations o ON o.local_version=v.version_id
    WHERE o.pair=? AND o.outcome='indexed' AND v.is_current=1 AND v.owner_role='b' AND v.collection_alias=?`,
    )
    .all(g.id!, g.pair!, g.collection!);
  valid(
    rows.length === 10 &&
      rows.every(
        (r) => r.visible === 1 && Number(r.duration_ms) >= 20000 && Number(r.duration_ms) <= 40000,
      ) &&
      check.collection.every((hash) => rows.some((r) => r.sha256 === hash)),
  );
  valid(
    !db
      .prepare("SELECT 1 FROM observations WHERE pair=? AND outcome IN ('pending','failed','downloaded')")
      .get(g.pair!),
  );
  const scope = sha(JSON.stringify([g.id, g.corpus, rows.map((r) => r.version_id).sort()]));
  const requests = db.prepare("SELECT * FROM wish_instructions WHERE state!='closed'").all();
  const reviews = db.prepare("SELECT * FROM reviews WHERE state='pending'").all();
  if (!check.trial) {
    valid(!reviews.length && !requests.length);
    return { scope };
  }
  const { wish, attempts, expected } = check.trial;
  valid(/^wish-[a-f0-9-]{36}$/.test(wish) && Number.isInteger(attempts) && attempts >= 1 && attempts <= 3);
  const current = requests[0];
  valid(
    requests.length === 1 &&
      current &&
      current.wish_alias === wish &&
      current.pair_alias === g.pair &&
      current.attempt === attempts &&
      current.saved === 0,
  );
  const audit = db.prepare('SELECT * FROM retrieval_attempts WHERE wish=? ORDER BY id').all(wish);
  valid(audit.length === 2 * attempts);
  let retrievalMs = 0,
    comparisonMs = 0,
    reviewMs: number | null = null;
  let correct = false;
  for (let i = 0; i < attempts; i++) {
    const rank = audit[2 * i]!,
      result = audit[2 * i + 1]!;
    valid(
      rank.outcome === 'ranked' &&
        [rank, result].every(
          (r) =>
            r.generation === g.id &&
            r.corpus === g.corpus &&
            r.ranking === 'pinecone-rrf60-' + PROJECTION &&
            r.revision === current.wish_revision &&
            r.attempt === i + 1,
        ),
    );
    const proof = JSON.parse(String(result.evidence));
    valid(
      proof.complete === true &&
        proof.compared === 10 &&
        proof.pairRevision === g.revision &&
        Number.isFinite(proof.retrievalMs) &&
        proof.retrievalMs > 0 &&
        Number.isFinite(proof.comparisonMs) &&
        proof.comparisonMs >= 0,
    );
    retrievalMs += proof.retrievalMs;
    comparisonMs += proof.comparisonMs;
    if (i !== attempts - 1) {
      valid(['weak', 'ambiguous', 'miss'].includes(String(result.outcome)));
      continue;
    }
    if (expected === null) {
      correct = current.state === 'miss' && !reviews.length && result.outcome === 'miss';
    } else {
      const review = reviews[0];
      if (
        review &&
        reviews.length === 1 &&
        review.wish_alias === wish &&
        current.state === 'review' &&
        result.outcome === 'matched'
      ) {
        reviewMs = Date.parse(String(review.created_at)) - Date.parse(String(result.at));
        valid(Number.isFinite(reviewMs) && reviewMs >= 0);
        correct =
          proof.winner === review.version_id &&
          proof.score > proof.competitor &&
          rows.some((r) => r.version_id === review.version_id && r.sha256 === expected.sha256) &&
          Math.abs(Number(review.instant_on_b_ms) - expected.instantMs) < 100;
      }
    }
  }
  return { scope, correct, retrievalMs, comparisonMs, reviewMs };
}
