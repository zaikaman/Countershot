import fs from 'node:fs';
import path from 'node:path';
import { writableStore } from './cloud.js';
import type { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export const SCHEMA_VERSION = 7;
export type StoreRole = 'a' | 'b' | 'c' | 'sample';

export interface RoleDatabaseHandle {
  role: StoreRole;
  dbPath: string;
  db: DatabaseSync;
  transaction<T>(fn: () => T): T;
  close(): void;
}

export interface OpenDatabaseOptions {
  dbPath: string;
  role: StoreRole;
  busyTimeoutMs?: number;
  schemaSql?: string;
}

function loadDefaultSchemaSql(): string {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const candidate = path.join(dir, 'schema.sql');
  if (fs.existsSync(candidate)) {
    return fs.readFileSync(candidate, 'utf8');
  }
  const sourceFallback = path.resolve(dir, '..', '..', '..', 'server', 'store', 'schema.sql');
  return fs.readFileSync(sourceFallback, 'utf8');
}

export function atomic<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
}

export function openRoleDatabase(options: OpenDatabaseOptions): RoleDatabaseHandle {
  const resolved = path.resolve(options.dbPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });

  const db = writableStore(resolved);
  const busyTimeout = Math.max(100, options.busyTimeoutMs ?? 5_000);
  db.exec(`PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = ${busyTimeout};`);

  const transaction = <T>(fn: () => T) => atomic(db, fn);

  try {
    const schemaSql = options.schemaSql ?? loadDefaultSchemaSql();
    transaction(() => {
      db.exec(schemaSql);
      const columns = db.prepare('PRAGMA table_info(event_receipts)').all();
      if (columns.length && !columns.some((column) => column.name === 'content_digest')) {
        db.exec('ALTER TABLE event_receipts ADD COLUMN content_digest TEXT');
      }
      const existingRole = db.prepare("SELECT value FROM meta WHERE key = 'role'").get() as
        | { value: string }
        | undefined;
      if (!existingRole) {
        db.prepare("INSERT INTO meta (key, value) VALUES ('role', ?)").run(options.role);
      } else if (existingRole.value !== options.role) {
        throw new Error(
          `Store role mismatch: database belongs to "${existingRole.value}", expected "${options.role}".`,
        );
      }

      const existingVer = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as
        | { value: string }
        | undefined;
      if (!existingVer) {
        db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', ?)").run(String(SCHEMA_VERSION));
      } else if (Number(existingVer.value) > SCHEMA_VERSION) {
        throw new Error(
          `Incompatible newer schema version ${existingVer.value}; this build supports version ${SCHEMA_VERSION}.`,
        );
      } else if (Number(existingVer.value) < SCHEMA_VERSION) {
        db.prepare("UPDATE meta SET value = ? WHERE key = 'schema_version'").run(String(SCHEMA_VERSION));
      }
    });
  } catch (err) {
    db.close();
    throw err;
  }

  return {
    role: options.role,
    dbPath: resolved,
    db,
    transaction,
    close: () => {
      db.close();
    },
  };
}
