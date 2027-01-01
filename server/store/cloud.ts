import { DatabaseSync, type StatementSync } from 'node:sqlite';
import fs from 'node:fs';
import { Worker } from 'node:worker_threads';
import { definitions, identifier, localPath, relative, rows, type Change } from './projection.js';

let active: { worker: Worker; root: string; timer: NodeJS.Timeout } | undefined;
const pending = new Map<number, (ok: boolean) => void>();
let serial = 0;

// The existing domain API is synchronous. Never release a committed result to
// its caller before MPG acknowledges it. A lost acknowledgement is ambiguous:
// terminate the single writer and reconstruct from the authoritative database.
function fatal(): never {
  console.error('Storage unavailable. Closing the writer for recovery.');
  process.exit(1);
}

function sync(action: string, file?: string, change?: Change) {
  const signal = new Int32Array(new SharedArrayBuffer(4));
  active!.worker.postMessage({ action, file, change, signal });
  Atomics.wait(signal, 0, 0, 35000);
  if (Atomics.load(signal, 0) !== 1) fatal();
}

function send(worker: Worker, action: string, file?: string) {
  const id = ++serial;
  return new Promise<void>((resolve, reject) => {
    pending.set(id, ok => ok ? resolve() : reject(Error('Storage request failed: ' + action)));
    worker.postMessage({ action, file, id });
  });
}

export async function startStorage(root: string, env: NodeJS.ProcessEnv, test?: { namespace: string; proxy: number; source?: string }) {
  if (!test && !env.COUNTERSHOT_STORAGE && !env.COUNTERSHOT_DATABASE_URL) return;
  if (active || (!test && (env.COUNTERSHOT_STORAGE !== 'managed' || root !== '/data/workspaces')) ||
      !env.COUNTERSHOT_DATABASE_URL || !env.CS_BUCKET_NAME || !env.CS_AWS_ACCESS_KEY_ID || !env.CS_AWS_SECRET_ACCESS_KEY)
    throw Error('Managed account storage configuration incomplete');
  const worker = new Worker(new URL('./cloud-worker.js', import.meta.url), {
    env: {}, workerData: {
      root, source: test ? test.source : env.CS_IMPORT_ONCE === 'yes' ? '/legacy/workspaces' : undefined,
      namespace: test?.namespace ?? 'cs_account', proxy: test?.proxy,
      url: env.COUNTERSHOT_DATABASE_URL, bucket: env.CS_BUCKET_NAME,
      access: env.CS_AWS_ACCESS_KEY_ID, secret: env.CS_AWS_SECRET_ACCESS_KEY,
    },
  });
  for (const key of ['COUNTERSHOT_DATABASE_URL','CS_BUCKET_NAME','CS_AWS_ACCESS_KEY_ID','CS_AWS_SECRET_ACCESS_KEY','CS_IMPORT_ONCE'])
    delete env[key];
  worker.on('error', fatal);
  worker.on('message', ({ fatal: failed, id, ok }) => {
    if (failed) fatal();
    pending.get(id)?.(ok);
    pending.delete(id);
  });
  worker.on('exit', () => { if (active?.worker === worker) fatal(); });
  try { await send(worker, 'open'); }
  catch (e) { await worker.terminate(); throw e; }
  const timer = setInterval(() => void send(worker, 'sweep').catch(fatal), 60000);
  active = { root, worker, timer };
}

export async function stopStorage() {
  if (!active) return;
  const { worker, timer } = active;
  clearInterval(timer);
  await send(worker, 'close');
  active = undefined;
  await worker.terminate();
}

const transactions = new WeakMap<DatabaseSync, Pick<Change, 'add' | 'remove'>>();
export async function stageMedia(file: string) {
  if (active) await send(active.worker, 'stage', relative(active.root, file));
}
export function keepMedia(db: DatabaseSync, file: string) {
  if (!active) return;
  if (!db.isTransaction || !transactions.has(db)) throw Error('Media requires an account transaction');
  transactions.get(db)!.add.push(relative(active.root, file));
}
export function eraseMedia(db: DatabaseSync, file: string) {
  if (active) {
    const key = relative(active.root, file);
    if (db.isTransaction) {
      transactions.get(db)!.remove.push(key);
      return;
    }
    sync('commit', undefined, { store: '', tables: {}, add: [], remove: [key] });
  }
  fs.rmSync(file, { force: true });
}
export function keepBootstrap(file: string) {
  if (active) sync('bootstrap', relative(active.root, file));
}

export function writableStore(filename: string) {
  const db = new DatabaseSync(filename);
  if (!active) return db;
  const store = relative(active.root, filename);
  const prepare = db.prepare.bind(db);
  const exec = db.exec.bind(db);
  const dirty = new Set<string>();
  const media: Pick<Change, 'add' | 'remove'> = { add: [], remove: [] };
  transactions.set(db, media);
  const version = prepare('PRAGMA main.schema_version');
  let revision = version.get()!.schema_version;
  let sequence = false;
  db.function('cs_dirty', name => { dirty.add(String(name)); return null; });
  function track() {
    const schema = definitions(db);
    sequence = schema.some(d => d.name === 'sqlite_sequence');
    for (const { type, name } of schema) {
      if (type !== 'table' || name.startsWith('sqlite_')) continue;
      for (const op of ['INSERT', 'UPDATE', 'DELETE']) {
        exec('CREATE TEMP TRIGGER IF NOT EXISTS ' + identifier('cs_' + op + '_' + name) +
          ' AFTER ' + op + ' ON main.' + identifier(name) +
          " BEGIN SELECT cs_dirty('" + name.replaceAll("'", "''") + "'); END");
      }
    }
    return schema;
  }
  track();
  function publish(ddl: boolean, rollback = false) {
    if (db.isTransaction) return;
    if (rollback) {
      dirty.clear();
      media.add.length = media.remove.length = 0;
      return;
    }
    try {
      const next = ddl ? version.get()!.schema_version : revision;
      const change: Change = { store, tables: {}, ...media };
      if (next !== revision) {
        revision = next;
        change.schema = track();
        dirty.clear();
        for (const d of change.schema) if (d.type === 'table') dirty.add(d.name);
      }
      if (!dirty.size && !change.schema && !media.add.length && !media.remove.length) return;
      if (sequence && dirty.size) dirty.add('sqlite_sequence');
      for (const name of dirty) change.tables[name] = rows(db, name);
      sync('commit', undefined, change);
      for (const key of media.remove) fs.rmSync(localPath(active!.root, key), { force: true });
      dirty.clear();
      media.add.length = media.remove.length = 0;
    } catch { fatal(); }
  }
  db.exec = sql => {
    try { exec(sql); }
    finally { publish(true, /^\s*ROLLBACK\s*;?\s*$/i.test(sql)); }
  };
  db.prepare = sql => {
    const stmt = prepare(sql);
    if (/^\s*(SELECT|PRAGMA)\b/i.test(sql)) return stmt;
    for (const op of ['run', 'get', 'all'] as const) {
      const method = stmt[op];
      Object.defineProperty(stmt, op, { value: function(this: StatementSync, ...args: unknown[]) {
        try { return Reflect.apply(method, this, args); }
        finally { publish(false); }
      } });
    }
    return stmt;
  };
  return db;
}
