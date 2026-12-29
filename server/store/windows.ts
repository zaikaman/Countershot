import { randomUUID, createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { PROJECTION, project, ranges } from '../media/projection.js';
import { EXTRACTOR_VERSION } from '../media/features.js';
import { DiscoveryFailure, type IndexMode, type WindowDocument } from '../integrations/pinecone.js';
import { atomic } from './database.js';
import { enqueueCleanupObligation } from './cleanup.js';
import { getPairByAlias } from './pairs.js';
import { getLocalIndexOnB } from './features.js';
import { iso } from './scans.js';

type DB = DatabaseSync;
type Clock = () => number;
const indexes = new WeakMap<DB, IndexMode>();
export function bindIndex(db: DB, index: IndexMode) {
  const role=db.prepare("SELECT value FROM meta WHERE key='role'").get()?.value;
  if (role !== 'b' && !(role==='sample'&&index==='fixture'))
    throw Error('Only B can prepare sound search');
  indexes.set(db, index);
}
function binding(index: IndexMode) {
  if (!index) throw new DiscoveryFailure('access');
  return index === 'fixture' ? index : createHash('sha256').update(index.binding).digest('hex');
}
// Capture the local destination on consent. No provider request while pairing is pending.
export function reserveGeneration(db: DB, pair: string, revision: number, collection: string) {
  const key = binding(indexes.get(db));
  db.prepare(
    "INSERT INTO search_generations(id,pair,revision,collection,binding,projection,corpus,state) VALUES(?,?,?,?,?,?,-1,'preparing')",
  ).run(randomUUID(), pair, revision, collection, key, PROJECTION);
}
export interface WindowRow {
  id: string;
  generation: string;
  version: string;
  start_ms: number;
  end_ms: number;
  state: string;
  lsn: string | null;
  writing: string | null;
}
export interface Generation {
  id: string;
  pair: string;
  collection: string;
  revision: number;
  corpus: number;
  binding: string;
  state: string;
  projection: string;
}
export function generation(db: DB, pair: string) {
  return db.prepare('SELECT * FROM search_generations WHERE pair=? AND retired_at IS NULL').get(pair) as unknown as
    | Generation
    | undefined;
}
export function activeWindows(db: DB, id: string) {
  return db
    .prepare(
      "SELECT * FROM search_windows WHERE generation=? AND state NOT IN ('retired','deleted','insufficient') ORDER BY rowid",
    )
    .all(id) as unknown as WindowRow[];
}
export function retireWindows(db: DB, clock: Clock, pair: string, version?: string, trigger = clock()) {
  const gen = generation(db, pair);
  if (!gen) return;
  const removal = randomUUID();
  const args = [gen.id, version ?? null, version ?? null] as const;
  db.prepare(
    "UPDATE search_windows SET state='deleted' WHERE generation=? AND (? IS NULL OR version=?) AND (state='insufficient' OR (state='pending' AND writing IS NULL) OR (state='visible' AND ?='fixture'))",
  ).run(...args, gen.binding);
  const affected = db
    .prepare(
      "UPDATE search_windows SET state='retired',removal=? WHERE generation=? AND (? IS NULL OR version=?) AND state IN ('pending','sent','visible')",
    )
    .run(removal, ...args);
  if (affected.changes)
    enqueueCleanupObligation(db, clock, {
      scopeKey: 'pair:' + pair,
      cause: version ? 'superseded' : 'retired',
      targetService: 'b',
      targetRef: 'windows:' + removal,
      triggerAtMs: trigger,
    });
  db.prepare('UPDATE search_generations SET state=?,verified_at=NULL,retired_at=?,corpus=-1 WHERE id=?').run(
    version ? 'preparing' : 'retired',
    version ? null : iso(trigger),
    gen.id,
  );
  if (!version) {
    db.prepare('DELETE FROM retrieval_attempts WHERE generation=?').run(gen.id);
    db.prepare("DELETE FROM search_windows WHERE generation=? AND state='deleted'").run(gen.id);
  }
}
export async function purgeWindows(db: DB, removal: string) {
  const rows = db
    .prepare(
      "SELECT w.*,g.binding FROM search_windows w JOIN search_generations g ON w.generation=g.id WHERE removal=? AND w.state='retired'",
    )
    .all(removal) as unknown as (WindowRow & { binding: string })[];
  if (!rows.length) return true;
  const index = indexes.get(db);
  if (!index || index === 'fixture' || binding(index) !== rows[0]!.binding) return false;
  await index.verify();
  for (let pos = 0; pos < rows.length; pos += 16) {
    const batch = rows.slice(pos, pos + 16);
    const ns = batch[0]!.generation;
    // An unresolved write cannot be called absent. Wait for the effect or its acknowledgment.
    const uncertain = batch.filter((w) => w.writing).map((w) => w.id);
    if (uncertain.length && (await index.fetch(ns, uncertain)).size !== uncertain.length) return false;
    await index.remove(
      ns,
      batch.map((w) => w.id),
    );
    atomic(db, () => {
      for (const w of batch) db.prepare("DELETE FROM search_windows WHERE id=? AND state='retired'").run(w.id);
    });
  }
  return true;
}

export function document(
  ns: string,
  row: WindowRow,
  entry: NonNullable<ReturnType<typeof getLocalIndexOnB>>,
): WindowDocument {
  const q = project(entry.landmarks, row.start_ms, row.end_ms);
  if (!q) throw new DiscoveryFailure();
  return { _id: row.id, scope: ns, feature: PROJECTION, dense: q.dense, sparse: q.sparse };
}
export function requireScope(db: DB, clock: Clock, pair: string) {
  const p = getPairByAlias(db, pair);
  if (
    !p ||
    p.status !== 'active' ||
    !p.bCollectionAlias ||
    !p.featureProcessingConsent ||
    p.aAcceptedRev !== p.scopeRevision ||
    p.bAcceptedRev !== p.scopeRevision ||
    Date.parse(p.expiresAt) <= clock()
  )
    throw new DiscoveryFailure('access');
  return p;
}

// Reserve the entire generation and every expected ID before the first external write.
export async function prepareWindows(
  db: DB,
  clock: Clock,
  pair: string,
  versions: string[],
  corpus: number,
  check: () => void,
) {
  const index = indexes.get(db);
  if (!index) throw new DiscoveryFailure('access');
  const key = binding(index);
  const entries = new Map(versions.map((id) => [id, getLocalIndexOnB(db, id, EXTRACTOR_VERSION)!]));
  const gen = atomic(db, () => {
    check();
    const p = requireScope(db, clock, pair);
    let g = generation(db, pair);
    if (!g || g.binding !== key || g.collection !== p.bCollectionAlias || g.revision !== p.scopeRevision)
      throw new DiscoveryFailure('access');
    if (g.projection !== PROJECTION) {
      retireWindows(db, clock, pair);
      reserveGeneration(db, pair, p.scopeRevision, p.bCollectionAlias!);
      g = generation(db, pair)!;
    }
    for (const { version } of db
      .prepare("SELECT DISTINCT version FROM search_windows WHERE generation=? AND state NOT IN ('retired','deleted')")
      .all(g.id))
      if (!entries.has(String(version))) retireWindows(db, clock, pair, String(version));
    for (const [id, entry] of entries) {
      if (!entry) throw new DiscoveryFailure();
      if (
        db
          .prepare(
            "SELECT 1 FROM search_windows WHERE generation=? AND version=? AND state NOT IN ('retired','deleted')",
          )
          .get(g.id, id)
      )
        continue;
      for (const [start, end] of ranges(entry.durationMs)) {
        const state = project(entry.landmarks, start, end)
          ? index === 'fixture'
            ? 'visible'
            : 'pending'
          : 'insufficient';
        db.prepare('INSERT INTO search_windows(id,generation,version,start_ms,end_ms,state) VALUES(?,?,?,?,?,?)').run(
          randomUUID(),
          g.id,
          id,
          start,
          end,
          state,
        );
      }
    }
    db.prepare(
      "UPDATE search_generations SET state=CASE WHEN corpus=? THEN state ELSE 'preparing' END,corpus=? WHERE id=?",
    ).run(corpus, corpus, g.id);
    return generation(db, pair)!;
  });
  const guard = () => {
    check();
    requireScope(db, clock, pair);
    const live = generation(db, pair);
    if (live?.id !== gen.id || live.corpus !== corpus) throw new DiscoveryFailure();
  };
  const pending = activeWindows(db, gen.id);
  if (index !== 'fixture' && pending.length) {
    await index.verify();
    guard();
    for (let pos = 0; pos < pending.length; pos += 16) {
      const batch = pending.slice(pos, pos + 16);
      const docs = batch.map((w) => document(gen.id, w, entries.get(w.version)!));
      if (batch.every((w) => w.state === 'visible')) {
        await index.visible(gen.id, docs, maxSequence(batch), guard);
        guard();
        continue;
      }
      const prior = batch.filter((w) => w.state === 'sent' || w.writing);
      const found = prior.length
        ? await index.fetch(
            gen.id,
            prior.map((w) => w.id),
          )
        : new Map();
      guard();
      // Reconcile a lost write before reclaiming the same IDs. A read failure
      // leaves every reservation intact, including any concurrent retirement.
      const uncertain = prior.filter((w) => w.writing && !found.has(w.id));
      if (uncertain.length) {
        await index.checkInventory(gen.id, uncertain.map((w) => w.id), guard, true);
        guard();
      }
      const missing = docs.filter(
        (d, i) => batch[i]!.state !== 'visible' && (!found.has(d._id) || !!batch[i]!.writing),
      );
      let lsn = maxSequence(batch);
      if (missing.length) {
        const token = randomUUID();
        atomic(db, () => {
          guard();
          for (const d of missing) {
            const r = db
              .prepare(
                "UPDATE search_windows SET writing=? WHERE id=? AND state IN ('pending','sent') AND writing IS ?",
              )
              .run(token, d._id, batch.find((w) => w.id === d._id)!.writing);
            if (!r.changes) throw new DiscoveryFailure();
          }
        });
        try {
          lsn = await index.upsert(gen.id, missing);
          db.prepare(
            "UPDATE search_windows SET writing=NULL,lsn=?,state=CASE WHEN state='pending' THEN 'sent' ELSE state END WHERE writing=?",
          ).run(lsn, token);
        } catch (e) {
          if (e instanceof DiscoveryFailure && e.reason !== 'incomplete')
            db.prepare('UPDATE search_windows SET writing=NULL WHERE writing=?').run(token);
          throw e;
        }
        guard();
      }
      await index.visible(gen.id, docs, lsn, guard);
      atomic(db, () => {
        guard();
        for (const d of docs)
          db.prepare(
            "UPDATE search_windows SET state='visible',writing=NULL WHERE id=? AND state IN ('sent','pending')",
          ).run(d._id);
      });
    }
    await index.checkInventory(
      gen.id,
      pending.map((w) => w.id),
      guard,
    );
  }
  atomic(db, () => {
    guard();
    if (db.prepare("SELECT 1 FROM search_windows WHERE generation=? AND state IN ('pending','sent')").get(gen.id))
      throw new DiscoveryFailure();
    db.prepare("UPDATE search_generations SET state='searchable',verified_at=? WHERE id=?").run(iso(clock()), gen.id);
  });
  return { gen, index, entries, rows: activeWindows(db, gen.id), guard };
}
export function maxSequence(rows: WindowRow[]) {
  return rows.reduce((v, w) => (w.lsn && BigInt(w.lsn) > BigInt(v) ? w.lsn : v), '0');
}
export type Prepared = Awaited<ReturnType<typeof prepareWindows>>;
