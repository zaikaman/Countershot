import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { openRoleDatabase } from './database.js';
import { digest, type FixtureSet } from './fixtures.js';
import { DISCLOSURE_VERSION, recordLocalPairConsent, registerRecordingVersion } from './pairs.js';
import { bindIndex, reserveGeneration } from './windows.js';
import { enqueueCleanupObligation, runCleanupSweep, renderJobs } from './cleanup.js';
import { expireScopes } from '../agent/close.js';
import { ApiError } from '../http/errors.js';
import type { ResourceDefaults } from '../media/limits.js';

const idle = 1800000,
  MiB = 1048576;
const secret = () => randomBytes(32).toString('hex');
export function busy(now: number, wait = 1000): never {
  throw new ApiError(
    'rate_limited',
    'Sample busy. Try again shortly.',
    'Retry',
    new Date(now + wait).toISOString(),
  );
}
export function diskUsage(root: string): number {
  return fs.readdirSync(root, { withFileTypes: true }).reduce((sum, e) => {
    const file = path.join(root, e.name);
    return sum + (e.isDirectory() ? diskUsage(file) : fs.lstatSync(file).size);
  }, 0);
}

export class Visitor {
  readonly generation = randomUUID();
  readonly pairAlias = randomUUID();
  readonly dir: string;
  readonly db;
  readonly sources;
  readonly stop = new AbortController();
  readonly open = new Set<Promise<void>>();
  readonly writes: number[] = [];
  role: 'alex' | 'jo' = 'alex';
  csrfToken = secret();
  session = secret();
  expires: number;
  pending = 0;
  mutations = 0;
  reserved = 0;
  constructor(readonly store: Visitors) {
    const now = store.clock();
    this.expires = now + idle;
    this.dir = path.join(store.root, 'visitor-' + this.generation);
    this.db = openRoleDatabase({ role: 'sample', dbPath: path.join(this.dir, 'visitor.sqlite') }).db;
    const db = this.db;
    db.exec(
      'PRAGMA journal_mode=DELETE; PRAGMA temp_store=MEMORY; PRAGMA max_page_count=' +
        Math.floor(store.limits.sampleVisitorStorageMiB * 256),
    );
    bindIndex(db, 'fixture');
    for (const role of ['a', 'b'] as const) {
      recordLocalPairConsent(db, now, {
        role,
        pairAlias: this.pairAlias,
        disclosureVersion: DISCLOSURE_VERSION,
        collectionAlias: role,
        expiresAtIso: new Date(now + 86400000).toISOString(),
      });
      db.prepare("INSERT INTO owners VALUES(?,?,?,?,'','','',1,?,NULL)").run(
        role,
        role,
        role,
        role,
        new Date(now).toISOString(),
      );
    }
    reserveGeneration(db, this.pairAlias, 1, 'b');
    this.sources = store.fixtures.files.map((f) => ({
      record: registerRecordingVersion(db, now, {
        ...f,
        recordingId: randomUUID(),
        collectionAlias: f.ownerRole,
      }),
      cues: f.cues,
      selectedMs: f.selectedMs,
    }));
    this.switchRole('alex');
  }
  switchRole(role: 'alex' | 'jo') {
    this.role = role;
    this.csrfToken = secret();
    this.session = secret();
    this.db.exec('UPDATE play_sessions SET retired=1; DELETE FROM sessions');
    const now = new Date(this.store.clock()).toISOString(),
      until = new Date(this.expires).toISOString();
    this.db
      .prepare("INSERT INTO sessions VALUES(?,?,'sample',?,?,?,?,?,1,NULL)")
      .run(this.session, role === 'alex' ? 'a' : 'b', this.csrfToken, now, now, until, until);
  }
  touch(write: boolean, background: boolean) {
    const now = this.store.clock();
    if (write) {
      while (this.writes.length && this.writes[0]! <= now - 60000) this.writes.shift();
      if (this.writes.length >= this.store.limits.sampleMaxWritesPerMin)
        busy(now, this.writes[0]! + 60000 - now);
      this.writes.push(now);
    }
    if (!background) {
      this.expires = now + idle;
      const until = new Date(this.expires).toISOString();
      this.db.prepare('UPDATE sessions SET idle_expires_at=?,absolute_expires_at=?').run(until, until);
    }
  }
  info() {
    return { generation: this.generation, role: this.role, csrfToken: this.csrfToken };
  }
}

export class Visitors {
  readonly sessions = new Map<string, Visitor>();
  private readonly ledger;
  private readonly retiring = new Set<string>();
  private running = 0;
  private reserved = 0;
  private queue: Array<() => void> = [];
  constructor(
    readonly root: string,
    readonly fixtures: FixtureSet,
    readonly limits: ResourceDefaults,
    readonly clock: () => number,
  ) {
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    const entries = fs.readdirSync(root);
    if (
      entries.some(
        (name) =>
          !/^visitor-[\da-f-]{36}$|^cleanup\.sqlite(?:-wal|-shm)?$/.test(name) ||
          fs.lstatSync(path.join(root, name)).isSymbolicLink(),
      )
    )
      throw Error('Sample requires dedicated disposable storage');
    this.ledger = openRoleDatabase({ role: 'sample', dbPath: path.join(root, 'cleanup.sqlite') }).db;
    this.ledger.exec('PRAGMA journal_mode=DELETE');
    for (const name of entries) if (name.startsWith('visitor-')) this.enqueue(name, 'restart');
  }
  private enqueue(name: string, cause: string) {
    enqueueCleanupObligation(this.ledger, this.clock, {
      cause,
      scopeKey: 'visitor',
      targetService: 'sample',
      targetRef: name,
    });
  }
  private async cleanup() {
    const target = (name: string) => {
      if (!/^visitor-[\da-f-]{36}$/.test(name) || this.retiring.has(name))
        throw Error('Generation still active');
      return path.join(this.root, name);
    };
    await runCleanupSweep(this.ledger, this.clock, {
      deleteTarget: async (item) =>
        fs.rmSync(target(item.targetRef), { recursive: true, force: true, maxRetries: 2 }),
      verifyAbsent: async (item) => !fs.existsSync(target(item.targetRef)),
    });
    this.ledger.exec(
      "DELETE FROM cleanup_obligations WHERE status='verified' AND id NOT IN (SELECT obligation_id FROM cleanup_breaches)",
    );
  }
  ensureSpace(visitor?: Visitor, reserve = MiB) {
    if (
      diskUsage(this.root) + this.reserved + reserve > this.limits.sampleTotalStorageMiB * MiB ||
      (visitor &&
        diskUsage(visitor.dir) + visitor.reserved + reserve > this.limits.sampleVisitorStorageMiB * MiB)
    )
      busy(this.clock());
  }
  reserve(v: Visitor, size: number) {
    this.ensureSpace(v, size);
    this.reserved += size;
    v.reserved += size;
    return () => {
      this.reserved -= size;
      v.reserved -= size;
    };
  }
  create() {
    if (this.sessions.size >= this.limits.sampleMaxSessions) busy(this.clock());
    this.ensureSpace();
    const token = secret(),
      visitor = new Visitor(this);
    this.sessions.set(digest(token), visitor);
    return { token, visitor };
  }
  async remove(v: Visitor, cause: string) {
    if (v.stop.signal.aborted) return;
    for (const [key, value] of this.sessions) if (value === v) this.sessions.delete(key);
    const name = path.basename(v.dir);
    this.retiring.add(name);
    this.enqueue(name, cause);
    v.stop.abort();
    v.db.exec('UPDATE play_sessions SET retired=1; DELETE FROM sessions');
    for (const [file, job] of renderJobs) if (file.startsWith(v.dir + path.sep)) job.abort();
    await Promise.allSettled(v.open);
    v.db.close();
    this.retiring.delete(name);
    await this.cleanup();
  }
  async sweep() {
    for (const v of this.sessions.values()) {
      if (v.expires <= this.clock()) await this.remove(v, 'idle');
      else if (!v.open.size) {
        expireScopes(v.db, this.clock);
        await runCleanupSweep(v.db, this.clock, { deleteQueryOnC: async () => {} });
      }
    }
    await this.cleanup();
  }
  async acquire(v: Visitor) {
    if (this.running >= this.limits.sampleMaxActiveRenders) {
      if (v.pending >= this.limits.sampleMaxPendingRendersPerVisitor) busy(this.clock());
      v.pending++;
      try {
        await new Promise<void>((resolve, reject) => {
          const take = () => {
            v.stop.signal.removeEventListener('abort', cancel);
            resolve();
          };
          const cancel = () => {
            this.queue = this.queue.filter((fn) => fn !== take);
            reject(Error('Cancelled'));
          };
          this.queue.push(take);
          v.stop.signal.addEventListener('abort', cancel, { once: true });
        });
      } finally {
        v.pending--;
      }
    } else this.running++;
    return () => {
      const next = this.queue.shift();
      if (next) next();
      else this.running--;
    };
  }
  async close() {
    for (const v of this.sessions.values()) await this.remove(v, 'stop');
    this.ledger.close();
  }
}
