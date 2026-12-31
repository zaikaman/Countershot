import { DatabaseSync } from 'node:sqlite';
import { safeSignals, inferStrategy } from './planner.js';
import type { ModelSetup } from './model.js';
import { atomic } from '../store/database.js';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type VisitMeter = Pick<
  ReturnType<typeof meteredPlanner>,
  'visit' | 'release' | 'capacity' | 'remaining'
>;

// One private ledger per installation, independent of account deletion and session reset.
// Reserve a conservative maximum before dispatch. An unknown charge stops further calls.
export function meteredPlanner(
  file: string,
  source: ModelSetup,
  cap: number,
  report?: (receipt: { input: number; output: number }) => void,
  minimumRecorded?: number,
) {
  const { provider, model, endpoint, key } = source;
  if (!provider || !model || !endpoint || !Number.isSafeInteger(cap) || cap < 1)
    throw Error('Configure a planning provider and a positive lifetime call limit.');
  // Installed services must resume their existing allowance, even after a reinstall.
  // Only isolated test harnesses bootstrap a new ledger.
  if (minimumRecorded !== undefined) {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (
      !Number.isSafeInteger(minimumRecorded) ||
      minimumRecorded < 1 ||
      !stat?.isFile() ||
      stat.nlink !== 1 ||
      fs.realpathSync(file) !== path.resolve(file) ||
      (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0))
    )
      throw Error('Missing or unsafe planning ledger');
  }
  const db = new DatabaseSync(file);
  if (minimumRecorded !== undefined) {
    try {
      const history = db.prepare('SELECT count(*) AS attempts FROM inference').get();
      if (Number(history?.attempts) < minimumRecorded) throw Error();
    } catch {
      db.close();
      throw Error('Reconcile planning history before restarting');
    }
  }
  db.exec(`CREATE TABLE IF NOT EXISTS inference(
    id INTEGER PRIMARY KEY, started INTEGER NOT NULL, input INTEGER, output INTEGER
  ) STRICT;
  CREATE TABLE IF NOT EXISTS visit_holds(
    id TEXT PRIMARY KEY, remaining INTEGER NOT NULL CHECK(remaining >= 0)
  ) STRICT;`);
  const capacityQuery = db.prepare(`SELECT ? - count(*) -
    (SELECT coalesce(sum(remaining),0) FROM visit_holds) AS free,
    count(*) - count(input) AS uncertain FROM inference`);
  function capacity() {
    const r = capacityQuery.get(cap)!;
    return { free: Math.max(0, Number(r.free)), uncertain: Number(r.uncertain) > 0 };
  }
  const visitKey = (generation: string) => createHash('sha256').update(generation).digest('hex');
  const reserve = db.prepare(`INSERT INTO inference(started) SELECT ?
    WHERE (SELECT COUNT(*) FROM inference) < ? AND NOT EXISTS(SELECT 1 FROM inference WHERE input IS NULL)`);
  const finish = db.prepare('UPDATE inference SET input=?,output=? WHERE id=? AND input IS NULL');
  let tail = Promise.resolve();
  let closed = false;
  const setupFor = (holder?: string): ModelSetup => ({
    mode: 'relay',
    provider,
    model,
    relay: async (raw, signal) => {
      const signals = safeSignals(raw);
      const run = tail.then(async () => {
        if (closed || signal.aborted) throw Error('Planning stopped');
        const url = await endpoint();
        if (closed || signal.aborted) throw Error('Planning stopped');
        const receipt = atomic(db, () => {
          if (holder) {
            if (
              !db
                .prepare('UPDATE visit_holds SET remaining=remaining-1 WHERE id=? AND remaining>0')
                .run(holder).changes
            )
              throw Error('Visit planning allowance ended');
          } else if (!capacity().free) throw Error('Inference limit reached');
          const result = reserve.run(Date.now(), cap);
          if (!result.changes) throw Error('Inference limit reached or charge pending');
          return result;
        });
        const { action, usage } = await inferStrategy(url, model, key, signals, signal);
        if (!usage || usage.input < 1 || usage.output < 1 || usage.input > 4096 || usage.output > 64)
          throw Error('Usage unavailable');
        finish.run(usage.input, usage.output, receipt.lastInsertRowid);
        report?.(usage);
        return action;
      });
      tail = run.then(
        () => {},
        () => {},
      );
      return run;
    },
  });
  return {
    setup: setupFor(),
    capacity,
    remaining(generation: string) {
      const row = db.prepare('SELECT remaining FROM visit_holds WHERE id=?').get(visitKey(generation));
      return Number(row?.remaining ?? 0);
    },
    // Hold two prepared plans and two visitor searches before opening a new workspace.
    // Restoring a visit must never replenish its allowance.
    visit(generation: string) {
      const id = visitKey(generation);
      return atomic(db, () => {
        if (!db.prepare('SELECT 1 FROM visit_holds WHERE id=?').get(id)) {
          const { free, uncertain } = capacity();
          if (uncertain || free < 4) return undefined;
          db.prepare('INSERT INTO visit_holds VALUES(?,4)').run(id);
        }
        return setupFor(id);
      });
    },
    release(generation: string) {
      db.prepare('DELETE FROM visit_holds WHERE id=?').run(visitKey(generation));
    },
    async close() {
      closed = true;
      await tail;
      db.close();
    },
  };
}
