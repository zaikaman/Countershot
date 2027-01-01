import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

type Field = string | number | null | { bytes: string } | { integer: string };
export type RecordData = { id: string; fields: Record<string, Field> };
export type Tables = Record<string, RecordData[]>;
export type Definition = { type: string; name: string; sql: string };
export type Change = { store: string; schema?: Definition[]; tables: Tables; add: string[]; remove: string[] };
export const identifier = (name: string) => '"' + name.replaceAll('"', '""') + '"';

export function relative(root: string, file: string) {
  const key = path.relative(root, file).split(path.sep).join('/');
  if (!key || key.startsWith('.') || path.isAbsolute(key) || key.includes('\\') || key.includes(':'))
    throw Error('Unsafe workspace path');
  return key;
}

export function localPath(root: string, key: string) {
  const file = path.resolve(root, key);
  if (relative(root, file) !== key) throw Error('Invalid storage key');
  return file;
}

export function definitions(db: DatabaseSync) {
  return db.prepare("SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid").all() as Definition[];
}

// Preserve SQLite row order, 64-bit keys and binary feature vectors. JSON strings
// inside application columns stay strings, including their original whitespace.
export function rows(db: DatabaseSync, name: string): RecordData[] {
  const read = db.prepare('SELECT rowid AS __key,* FROM ' + identifier(name) + ' ORDER BY rowid');
  read.setReadBigInts(true);
  return read.all().map(({ __key, ...data }) => {
    const fields: Record<string, Field> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v instanceof Uint8Array) fields[k] = { bytes: Buffer.from(v).toString('base64') };
      else if (typeof v === 'bigint') fields[k] = Number.isSafeInteger(Number(v)) ? Number(v) : { integer: String(v) };
      else if (typeof v === 'number' && !Number.isFinite(v)) throw Error('Unsupported nonfinite value');
      else fields[k] = v;
    }
    return { id: String(__key), fields };
  });
}

export function snapshot(db: DatabaseSync, store: string): Change {
  const schema = definitions(db);
  const tables = Object.fromEntries(schema.filter(d => d.type === 'table').map(d => [d.name, rows(db, d.name)]));
  return { store, schema, tables, add: [], remove: [] };
}

function decode(v: Field): SQLInputValue {
  if (v === null || typeof v !== 'object') return v;
  return 'bytes' in v ? Buffer.from(v.bytes, 'base64') : BigInt(v.integer);
}

export function verify(db: DatabaseSync) {
  if (db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
      db.prepare('PRAGMA foreign_key_check').get()) throw Error('Workspace validation failed');
}

export function restore(file: string, schema: Definition[], tables: Tables) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  if (fs.existsSync(file)) throw Error('Refusing to overwrite an existing store');
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA foreign_keys=OFF; PRAGMA synchronous=OFF; BEGIN');
    for (const d of schema) if (d.type === 'table' && d.name !== 'sqlite_sequence') db.exec(d.sql);
    for (const [table, data] of Object.entries(tables)) {
      if (table === 'sqlite_sequence' || !data.length) continue;
      insertRows(db, table, data);
    }
    if (tables.sqlite_sequence) {
      db.exec('DELETE FROM sqlite_sequence');
      insertRows(db, 'sqlite_sequence', tables.sqlite_sequence);
    }
    // Recreate triggers last so import cannot generate new email, audit or cleanup work.
    for (const d of schema) if (d.type !== 'table') db.exec(d.sql);
    db.exec('COMMIT');
    verify(db);
  } finally {
    db.close();
  }
}

function insertRows(db: DatabaseSync, name: string, data: RecordData[]) {
  if (!data.length) return;
  const keys = Object.keys(data[0]!.fields);
  const stmt = db.prepare('INSERT INTO ' + identifier(name) + '(rowid,' + keys.map(identifier).join(',') +
    ') VALUES(?,' + keys.map(() => '?').join(',') + ')');
  for (const row of data) stmt.run(BigInt(row.id), ...keys.map(k => decode(row.fields[k]!)));
}
