import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { score, validateWorkload } from '../../scripts/benchmark.js';
import { inspectBenchmark, sha } from '../../scripts/benchmark-proof.js';
import { PROJECTION } from '../../server/media/projection.js';

const collection = Array.from({ length: 10 }, (_, i) => sha(String(i)));
const expected = { sha256: collection[0]!, instantMs: 12500 };
const sample = { source: sha('source'), startMs: 4000, endMs: 12000, selectedMs: 8500, expected };
const trials = Array.from({ length: 100 }, (_, i) => ({ ...sample, expected: i % 2 ? null : expected }));
const plan = {
  origin: 'https://countershot-a-test.sprites.app',
  provider: 'test',
  org: 'demo',
  buildId: 'test',
  collection,
  warmup: sample,
  trials,
};

test('T177 freezes 10 separate sources, exact eight-second selections and alternating ground truth', () => {
  validateWorkload(plan);
  for (const invalid of [
    { ...plan, collection: collection.map(() => collection[0]!) },
    { ...plan, origin: 'https://user:pass@a.invalid' },
    { ...plan, trials: trials.slice(1) },
    { ...plan, trials: [...trials].reverse() },
    { ...plan, warmup: { ...sample, endMs: 12001 } },
    { ...plan, warmup: { ...sample, source: collection[4]! } },
    { ...plan, warmup: { ...sample, expected: { ...expected, sha256: sha('wrong') } } },
  ])
    assert.throws(() => validateWorkload(invalid));
});

test('T177 nearest-rank p95 includes failures and uses a strict boundary', () => {
  const rows = trials.map(({ expected }, i) => ({
    correct: true,
    observed: expected ? ('review' as const) : ('miss' as const),
    elapsedMs: i < 94 ? 110 : 3000,
    planningMs: 15,
    renderMs: 5,
    retrievalMs: 15,
    comparisonMs: 70,
    reviewMs: expected ? 1 : null,
  }));
  assert.equal(score(rows).passed, false);
  assert.equal(score(rows).p95Ms, 3000);
  rows[94]!.elapsedMs = 2999.99;
  assert.equal(score(rows).passed, true);
  assert.equal(score(rows).p95Ms, 2999.99);
  assert.equal(score(rows.slice(0, 99)).passed, false);
  for (const [i, r] of rows.slice(0, 6).entries()) {
    if (i === 0) r.correct = false;
    else if (i === 1) r.observed = 'review';
    else if (i === 2) r.reviewMs = null;
    else if (i === 3) r.retrievalMs = 0;
    else if (i === 4) r.elapsedMs = Infinity;
    else r.planningMs = NaN;
    assert.equal(score(rows).raw[i]!.latencyMs, 'infinite');
  }
  assert.equal(score(rows).p95Ms, 'infinite');
  assert.equal(score(rows).under3000, 89);
  assert.equal(score([]).under3000, 0);
});

test('T177 owner audit checks the exact pending camera, cue, corpus, every rival and live ranking', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(fs.readFileSync(new URL('../../server/store/schema.sql', import.meta.url), 'utf8'));
  db.exec('PRAGMA foreign_keys=OFF');
  db.prepare(
    "INSERT INTO search_generations VALUES('g','p',2,'b','binding',?,7,'searchable','now',NULL)",
  ).run(PROJECTION);
  for (const [i, hash] of collection.entries()) {
    const id = String(i);
    db.prepare(
      "INSERT INTO recording_versions VALUES(?,?,'b','b','test','test',42,?,30000,1,1,1,1,0,0,0,'path',1,NULL,'now')",
    ).run(id, id, hash);
    db.prepare("INSERT INTO observations VALUES(?,'p','a','f',?,'1','e',1,'now','indexed',?,NULL)").run(
      id,
      id,
      id,
    );
    db.prepare(
      "INSERT INTO search_windows(id,generation,version,start_ms,end_ms,state) VALUES(?,'g',?,0,8000,'visible')",
    ).run(id, id);
  }
  const scope = inspectBenchmark(db, plan).scope;
  const wish = 'wish-' + randomUUID();
  const input = { ...plan, trial: { wish, attempts: 1, expected } };
  db.prepare(
    "INSERT INTO wish_instructions VALUES(?,'p',2,1,'a',8000,4500,'','',0,'alias',1,'review','later','now')",
  ).run(wish);
  db.prepare(
    "INSERT INTO reviews VALUES('r',?,'candidate','0','','','',10000,15000,12599,4000,1,'pending','later','2026-12-28T00:00:00.030Z','now')",
  ).run(wish);
  const evidence = {
    complete: true,
    compared: 10,
    pairRevision: 2,
    winner: '0',
    score: 8,
    competitor: 1,
    retrievalMs: 6,
    comparisonMs: 12,
  };
  function seed(ranking = 'pinecone-rrf60-' + PROJECTION, compared = 10, outcome = 'matched') {
    db.exec('DELETE FROM retrieval_attempts');
    for (const state of ['ranked', outcome])
      db.prepare(
        "INSERT INTO retrieval_attempts VALUES(NULL,?,1,1,7,'g',?,'[]',0,NULL,?,?,'2026-12-28T00:00:00.025Z')",
      ).run(wish, ranking, JSON.stringify({ ...evidence, compared }), state);
  }
  seed();
  assert.throws(() => inspectBenchmark(db, plan));
  assert.deepEqual(inspectBenchmark(db, input), {
    scope,
    correct: true,
    reviewMs: 5,
    retrievalMs: 6,
    comparisonMs: 12,
  });
  db.exec('UPDATE reviews SET instant_on_b_ms=12600');
  assert.equal(inspectBenchmark(db, input).correct, false);
  db.exec("UPDATE reviews SET version_id='1',instant_on_b_ms=12500");
  assert.equal(inspectBenchmark(db, input).correct, false);
  seed('fixture-rrf60-' + PROJECTION);
  assert.throws(() => inspectBenchmark(db, input));
  seed(undefined, 9);
  assert.throws(() => inspectBenchmark(db, input));
  seed(undefined, 10, 'miss');
  const miss = { ...plan, trial: { wish, attempts: 1, expected: null } };
  assert.equal(inspectBenchmark(db, miss).correct, false);
  db.exec("DELETE FROM reviews;UPDATE wish_instructions SET state='miss'");
  assert.equal(inspectBenchmark(db, miss).correct, true);
  db.exec("UPDATE recording_versions SET duration_ms=19999 WHERE version_id='2'");
  assert.throws(() => inspectBenchmark(db, miss));
});
