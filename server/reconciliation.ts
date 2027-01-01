import type { CutDecision } from '../shared/events.js';
import type { Partners } from './integrations/partners.js';
import { deliverAudit } from './integrations/workos.js';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { ApiError } from './http/errors.js';
import { atomic } from './store/database.js';

export type Outcome = 'complete' | 'deferred' | 'retired';
export interface Lease {
  kind: string;
  subject: string;
  recovered: boolean;
  check(): void;
  commit(outcome: Outcome, publish?: () => void): void;
}
type Wake = { runId: string; limit: number };
type Receipt = {
  trigger: 'scheduled';
  started: number;
  finished: number;
  completed: number;
  deferred: number;
  retired: number;
  recovered: number;
  nextDue: number | null;
};
const busy = () => new ApiError('service_unavailable', 'A check is still running.', 'Retry shortly.');
const conflict = () => new ApiError('conflict', 'This wake changed.', 'Keep the original batch size.');
const lifetime = 120_000;
export const nextWake = (now: number) => (Math.floor(now / 900000) + 1) * 900000;

// Domain tables own the due time, consent, revision and checkpoint. Joining them
// in place includes pre-upgrade jobs without copying credentials or wish text.
export function reconciliation(db: DatabaseSync, source: string, clock = Date.now) {
  atomic(db, () =>
    db.exec(`
    CREATE TABLE IF NOT EXISTS wake_schema(version INTEGER PRIMARY KEY CHECK(version=1));
    INSERT OR IGNORE INTO wake_schema VALUES(1);
    CREATE TABLE IF NOT EXISTS wake_runs(
      id TEXT PRIMARY KEY, batch INTEGER NOT NULL, started INTEGER NOT NULL,
      owner TEXT, until INTEGER, receipt TEXT, completed INTEGER NOT NULL DEFAULT 0,
      deferred INTEGER NOT NULL DEFAULT 0, retired INTEGER NOT NULL DEFAULT 0,
      recovered INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS wake_active ON wake_runs(until) WHERE until IS NOT NULL;
    CREATE TABLE IF NOT EXISTS wake_work(
      kind TEXT, subject TEXT, run TEXT NOT NULL, owner TEXT, until INTEGER,
      finished INTEGER, outcome TEXT, failures INTEGER NOT NULL DEFAULT 0,
      retry INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(kind,subject));
  `),
  );
  const due = `SELECT s.kind,s.subject,max(s.due,coalesce(w.retry,0),coalesce(w.until,0)) ready,
      w.finished, w.owner FROM (${source}) s LEFT JOIN wake_work w USING(kind,subject)
      WHERE s.due IS NOT NULL`;
  const byId = db.prepare('SELECT * FROM wake_runs WHERE id=?');
  const exists = db.prepare(`SELECT 1 FROM (${source}) WHERE kind=? AND subject=?`);
  async function run({ runId, limit }: Wake, execute: (lease: Lease) => Promise<void>): Promise<Receipt> {
    const owner = randomUUID();
    const start = clock();
    const until = start + lifetime;
    const replay = atomic(db, () => {
      const old = byId.get(runId);
      if (old && old.batch !== limit) throw conflict();
      if (old?.receipt) return JSON.parse(String(old.receipt)) as Receipt;
      if (db.prepare('SELECT 1 FROM wake_runs WHERE until>?').get(start)) throw busy();
      // A superseded, abandoned run cannot later consume a different batch.
      if (old && db.prepare('SELECT 1 FROM wake_runs WHERE started>?').get(old.started!)) throw conflict();
      db.prepare(
        `DELETE FROM wake_work WHERE coalesce(until,0)<=? AND NOT EXISTS
        (SELECT 1 FROM (${source}) s WHERE s.kind=wake_work.kind AND s.subject=wake_work.subject)`,
      ).run(start);
      db.prepare(
        `INSERT INTO wake_runs(id,batch,started,owner,until) VALUES(?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET owner=excluded.owner,until=excluded.until`,
      ).run(runId, limit, start, owner, until);
    });
    if (replay) return replay;
    const held = () => {
      const row = byId.get(runId);
      if (row?.owner !== owner || clock() >= until) throw busy();
      return row;
    };
    function claim(): Lease | undefined {
      const row = held();
      if (Number(row.completed) + Number(row.retired) + Number(row.deferred) >= limit) return;
      const item = db
        .prepare(
          `SELECT * FROM (${due}) d WHERE ready<=?
        AND NOT EXISTS (SELECT 1 FROM wake_work w WHERE w.kind=d.kind AND w.subject=d.subject
          AND w.run=? AND w.owner IS NULL)
        ORDER BY coalesce(finished,0)/900000, CASE kind WHEN 'box' THEN 0 WHEN 'event' THEN 1
          WHEN 'event_scan' THEN 1 WHEN 'solo' THEN 2 ELSE 3 END, finished, ready, subject LIMIT 1`,
        )
        .get(clock(), runId);
      if (!item) return;
      const kind = String(item.kind),
        subject = String(item.subject);
      const recovered = !!item.owner;
      db.prepare(
        `INSERT INTO wake_work(kind,subject,run,owner,until) VALUES(?,?,?,?,?)
        ON CONFLICT(kind,subject) DO UPDATE SET owner=excluded.owner,until=excluded.until,run=excluded.run`,
      ).run(kind, subject, runId, owner, until);
      const check = () => {
        held();
        if (
          !db
            .prepare('SELECT 1 FROM wake_work WHERE kind=? AND subject=? AND owner=?')
            .get(kind, subject, owner)
        )
          throw busy();
      };
      return {
        kind,
        subject,
        recovered,
        check,
        commit(outcome, publish) {
          atomic(db, () => {
            check();
            if (!exists.get(kind, subject)) outcome = 'retired';
            if (outcome !== 'retired') publish?.();
            const now = clock();
            const failed = Number(outcome === 'deferred');
            db.prepare(
              `UPDATE wake_work SET owner=NULL,until=NULL,outcome=?,finished=?,
              retry=CASE WHEN ? THEN ?+min(900000,30000*(1<<min(5,failures)))
                WHEN kind='pair' THEN ? ELSE 0 END,
              failures=CASE WHEN ? THEN failures+1 ELSE 0 END WHERE kind=? AND subject=?`,
            ).run(outcome, now, failed, now, nextWake(now), failed, kind, subject);
            db.prepare(
              `UPDATE wake_runs SET completed=completed+?,deferred=deferred+?,
              retired=retired+?, recovered=recovered+? WHERE id=?`,
            ).run(
              Number(outcome === 'complete'),
              failed,
              Number(outcome === 'retired'),
              Number(recovered),
              runId,
            );
          });
        },
      };
    }
    while (clock() < until - 5000) {
      const lease = atomic(db, claim);
      if (!lease) break;
      let timeout: NodeJS.Timeout | undefined;
      try {
        await Promise.race([
          execute(lease),
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => reject(busy()), Math.max(1, until - clock() - 2500));
          }),
        ]);
      } catch {
        // No provider errors, URLs, identifiers or account content in the receipt.
      } finally {
        clearTimeout(timeout);
      }
      held();
      if (db.prepare('SELECT 1 FROM wake_work WHERE owner=?').get(owner)) lease.commit('deferred');
    }
    return atomic(db, () => {
      const row = held();
      const next = db.prepare(`SELECT min(ready) AS due FROM (${due})`).get()!;
      const receipt: Receipt = {
        trigger: 'scheduled',
        started: Number(row.started),
        finished: clock(),
        completed: Number(row.completed),
        deferred: Number(row.deferred),
        retired: Number(row.retired),
        recovered: Number(row.recovered),
        nextDue: next.due === null ? null : Number(next.due),
      };
      db.prepare('UPDATE wake_runs SET receipt=?,owner=NULL,until=NULL WHERE id=?').run(
        JSON.stringify(receipt),
        runId,
      );
      return receipt;
    });
  }
  return { run };
}

// Local decisions commit with the cut. The bounded outbox never participates in playback.
export function auditHistory(db: DatabaseSync, config: Partners['audit'], clock = Date.now) {
  atomic(db, () =>
    db.exec(`
    CREATE TABLE IF NOT EXISTS audit_owners(
      username TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE, actor TEXT UNIQUE NOT NULL);
    CREATE TABLE IF NOT EXISTS cut_decisions(
      id TEXT PRIMARY KEY,actor TEXT REFERENCES audit_owners(actor) ON DELETE CASCADE,
      cut TEXT NOT NULL,revision INTEGER NOT NULL,action TEXT NOT NULL,occurred INTEGER NOT NULL,
      payload TEXT,delivery TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,due INTEGER,
      UNIQUE(cut,revision));
    CREATE INDEX IF NOT EXISTS audit_due ON cut_decisions(due);
    CREATE INDEX IF NOT EXISTS audit_private ON cut_decisions(actor,occurred);
  `),
  );
  function record(user: string, cut: string, revision: number, action: CutDecision['action']) {
    db.prepare('INSERT OR IGNORE INTO audit_owners VALUES(?,?)').run(user, randomUUID());
    const actor = String(db.prepare('SELECT actor FROM audit_owners WHERE username=?').get(user)!.actor);
    const occurred = clock();
    const payload =
      config &&
      JSON.stringify({
        organization_id: config.organization,
        event: {
          action,
          occurred_at: new Date(occurred).toISOString(),
          actor: { type: 'owner', id: actor },
          targets: [{ type: 'cut', id: cut }],
          metadata: { revision },
          context: { location: 'Countershot account service' },
        },
      });
    db.prepare(
      `INSERT INTO cut_decisions(id,actor,cut,revision,action,occurred,payload,delivery,due)
      VALUES(?,?,?,?,?,?,?,?,?)`,
    ).run(
      randomUUID(),
      actor,
      cut,
      revision,
      action,
      occurred,
      payload ?? null,
      config ? 'pending' : 'local',
      config ? occurred : null,
    );
  }
  function list(user: string) {
    return db
      .prepare(
        `SELECT cut,revision,action,occurred,delivery FROM cut_decisions JOIN audit_owners USING(actor)
      WHERE username=? ORDER BY occurred DESC,cut_decisions.rowid DESC LIMIT 100`,
      )
      .all(user) as unknown as CutDecision[];
  }
  let work: Promise<void> | undefined;
  let stopped = false;
  async function drain(provider: NonNullable<Partners['audit']>) {
    for (let i = 0; i < 4 && !stopped; i++) {
      // A crash after remote acceptance can replay only the same bytes within the idempotency window.
      const row = db
        .prepare(
          `UPDATE cut_decisions SET attempts=attempts+1,due=?
        WHERE id=(SELECT id FROM cut_decisions WHERE delivery='pending' AND due<=? ORDER BY due,rowid LIMIT 1)
        RETURNING id,payload,attempts,occurred`,
        )
        .get(clock() + 30000, clock());
      if (!row) break;
      const id = String(row.id),
        body = String(row.payload),
        attempt = Number(row.attempts);
      const allowed =
        attempt <= 4 &&
        clock() - Number(row.occurred) < 23 * 3600000 &&
        JSON.parse(body).organization_id === provider.organization;
      const sent = allowed && (await deliverAudit(provider, id, body).catch(() => false));
      // A confirmation applies to the immutable request, even after its claim expires.
      if (sent) {
        db.prepare(`UPDATE cut_decisions SET delivery='delivered',due=NULL
          WHERE id=? AND payload=? AND delivery IN ('pending','unconfirmed')`).run(id, body);
        continue;
      }
      // Only the current claim can schedule a retry or declare delivery unconfirmed.
      const retry = allowed && attempt < 4;
      const { changes } = db.prepare(`UPDATE cut_decisions SET delivery=?,due=?
        WHERE id=? AND payload=? AND attempts=? AND delivery='pending'`).run(
        retry ? 'pending' : 'unconfirmed',
        retry ? clock() + 1000 * 10 ** (attempt - 1) : null,
        id, body, attempt,
      );
      if (!changes) continue;
    }
  }
  function tick() {
    if (!config || stopped) return;
    return (work ??= Promise.resolve()
      .then(() => drain(config))
      .catch(() => console.error('Audit delivery interrupted.'))
      .finally(() => {
        work = undefined;
      }));
  }
  const timer = config && setInterval(tick, 1000);
  timer?.unref();
  return {
    record,
    list,
    tick,
    enabled: !!config,
    async stop() {
      stopped = true;
      clearInterval(timer);
      await work;
    },
  };
}
