import { randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { ApiError } from '../http/errors.js';
import { atomic } from '../store/database.js';
import { digest } from '../store/fixtures.js';

export interface Visit {
  generation: string;
  slot: number;
  role: 'a' | 'b';
  revision: number;
  expiry: number;
}
interface Row extends Visit {
  status: 'open' | 'closing' | 'quarantine';
  attempts: number;
  due: number;
}
const expired = () => new ApiError('unauthorized', 'This sample session ended.', 'Start a fresh sample.');
const stale = () =>
  new ApiError('conflict', 'The sample changed in another tab.', 'Reload before continuing.');
const token = () => randomBytes(32).toString('hex');
const duration = 60 * 60000;

export class Slots {
  private db: DatabaseSync;
  private bindings: string[];
  constructor(
    private root: string,
    bindings: string[],
    private stopAt: number,
    private now = Date.now,
  ) {
    if (
      !bindings.length ||
      bindings.length > 5 ||
      new Set(bindings).size !== bindings.length ||
      !Number.isSafeInteger(stopAt)
    )
      throw Error('Invalid sample capacity');
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    this.bindings = bindings.map((b) => digest(b));
    this.db = new DatabaseSync(path.join(root, 'sessions.sqlite'));
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000;
   CREATE TABLE IF NOT EXISTS slots(
     slot INTEGER PRIMARY KEY,binding TEXT UNIQUE NOT NULL,generation TEXT UNIQUE NOT NULL,session TEXT UNIQUE NOT NULL,
     role TEXT NOT NULL,revision INTEGER NOT NULL,expiry INTEGER NOT NULL,status TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,
     due INTEGER NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS starts(at INTEGER NOT NULL);`);
    for (const row of this.db.prepare('SELECT slot,binding FROM slots').all()) {
      if (this.bindings[Number(row.slot)] !== row.binding) {
        this.db.close();
        throw Error('Reconcile demo bindings before changing slots');
      }
    }
  }
  private row(generation: string) {
    return this.db.prepare('SELECT * FROM slots WHERE generation=?').get(generation) as unknown as
      | Row
      | undefined;
  }
  disabled() {
    return this.now() >= this.stopAt || fs.existsSync(path.join(this.root, 'STOP'));
  }
  private project(r: Row): Visit {
    if (this.disabled() || r.status !== 'open' || r.expiry <= this.now()) throw expired();
    return { slot: r.slot, generation: r.generation, role: r.role, revision: r.revision, expiry: r.expiry };
  }
  directory(generation: string) {
    if (!/^[a-f0-9-]{36}$/.test(generation) || !this.row(generation)) throw expired();
    return path.join(this.root, 'visit-' + generation);
  }
  private recentStarts(now: number) {
    return this.db.prepare('SELECT count(*) n, min(at) first FROM starts WHERE at>?').get(now - 3600000)!;
  }
  availability() {
    if (this.disabled()) return 'unavailable';
    const now = this.now();
    if (Number(this.recentStarts(now).n) >= 12) return 'limited';
    if (this.unused().length) return 'available';
    if (this.db.prepare("SELECT 1 FROM slots WHERE status='open' AND expiry<=? OR status!='open' AND attempts=0").get(now))
      return 'cleaning';
    return this.db.prepare("SELECT 1 FROM slots WHERE status='open'").get() ? 'full' : 'unavailable';
  }
  start() {
    return atomic(this.db, () => {
      const now = this.now();
      if (this.disabled()) throw expired();
      this.db.prepare('DELETE FROM starts WHERE at<=?').run(now - 3600000);
      const starts = this.recentStarts(now);
      if (Number(starts.n) >= 12)
        throw new ApiError(
          'rate_limited',
          'The sample has had a busy hour.',
          'Try again later.',
          new Date(Number(starts.first) + 3600000).toISOString(),
        );
      const slot = this.bindings.findIndex(
        (_, i) => !this.db.prepare('SELECT 1 FROM slots WHERE slot=?').get(i),
      );
      if (slot < 0) {
        // A cleanup lease is a crash recovery deadline, never an estimate of
        // when a visitor can return. Keep the slot occupied until verification.
        if (this.availability() === 'cleaning')
          throw new ApiError(
            'sample_cleaning',
            'We’re clearing a space for a fresh sample.',
            'Try again in a moment.',
          );
        const first = this.db
          .prepare(
            "SELECT min(expiry) at FROM slots WHERE status='open'",
          )
          .get()?.at;
        if (first == null)
          throw new ApiError(
            'service_unavailable',
            'The sample is paused for cleanup.',
            'A new visit can start once cleanup is verified.',
          );
        const retryAt = new Date(Math.max(now + 30000, Number(first))).toISOString();
        throw new ApiError(
          'service_unavailable',
          'All sample spaces are in use.',
          'Please try again later.',
          retryAt,
        );
      }
      const generation = randomUUID(),
        secret = token();
      this.db
        .prepare(
          "INSERT INTO slots(slot,binding,generation,session,role,revision,expiry,status) VALUES(?,?,?,?,'a',1,?,'open')",
        )
        .run(slot, this.bindings[slot]!, generation, digest(secret), Math.min(this.stopAt, now + duration));
      this.db.prepare('INSERT INTO starts VALUES(?)').run(now);
      return { visit: this.project(this.row(generation)!), secret };
    });
  }
  get(secret: string) {
    if (!/^[a-f0-9]{64}$/.test(secret)) throw expired();
    const row = this.db.prepare('SELECT * FROM slots WHERE session=?').get(digest(secret)) as unknown as
      | Row
      | undefined;
    if (!row) throw expired();
    return this.project(row);
  }
  unused() {
    return this.bindings.flatMap((_, i) =>
      this.db.prepare('SELECT 1 FROM slots WHERE slot=?').get(i) ? [] : [i],
    );
  }
  assert(visit: Visit, role = true) {
    const r = this.row(visit.generation);
    if (!r || r.slot !== visit.slot) throw expired();
    const current = this.project(r);
    if (role && (current.revision !== visit.revision || current.role !== visit.role)) throw stale();
  }
  change(visit: Visit, role: 'a' | 'b') {
    this.assert(visit);
    if (role !== visit.role)
      this.db
        .prepare('UPDATE slots SET role=?,revision=revision+1 WHERE generation=?')
        .run(role, visit.generation);
    return this.project(this.row(visit.generation)!);
  }
  retire(visit: Visit) {
    this.assert(visit);
    this.db.prepare("UPDATE slots SET status='closing' WHERE generation=?").run(visit.generation);
  }
  active() {
    if (this.disabled()) return [];
    return (
      this.db
        .prepare("SELECT * FROM slots WHERE status='open' AND expiry>?")
        .all(this.now()) as unknown as Row[]
    ).map((row) => this.project(row));
  }
  async sweep(dispose: (visit: Visit) => Promise<void>, defer?: (visit: Visit) => boolean) {
    this.db
      .prepare("UPDATE slots SET status='closing' WHERE status='open' AND expiry<=?")
      .run(this.disabled() ? Number.MAX_SAFE_INTEGER : this.now());
    const due = this.db
      .prepare("SELECT * FROM slots WHERE status!='open' AND due<=? AND attempts<4")
      .all(this.now()) as unknown as Row[];
    for (const row of due) {
      const { generation, slot, role, revision, expiry } = row;
      const visit = { generation, slot, role, revision, expiry };
      if (defer?.(visit)) continue;
      const claim = this.db
        .prepare("UPDATE slots SET status='quarantine',due=? WHERE generation=? AND due<=?")
        .run(this.now() + 600000, generation, this.now());
      if (!claim.changes) continue;
      try {
        await dispose(visit);
        const root = this.directory(generation);
        if (fs.existsSync(root)) {
          if (
            fs.lstatSync(root).isSymbolicLink() ||
            path.dirname(fs.realpathSync(root)) !== fs.realpathSync(this.root)
          )
            throw Error('Check visitor storage');
          fs.rmSync(root, { recursive: true, maxRetries: 2 });
        }
        if (fs.existsSync(root)) throw Error('Incomplete removal');
        this.db.prepare("DELETE FROM slots WHERE generation=? AND status='quarantine'").run(generation);
      } catch {
        this.db
          .prepare('UPDATE slots SET due=?,attempts=attempts+1 WHERE generation=?')
          .run(this.now() + [15000, 60000, 300000, 600000][row.attempts]!, generation);
      }
    }
  }
  counts() {
    return this.db.prepare('SELECT status,count(*) n FROM slots GROUP BY status').all();
  }
  close() {
    this.db.close();
  }
}
