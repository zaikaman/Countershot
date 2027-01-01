import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { parentPort, workerData } from 'node:worker_threads';
import { Client } from 'pg';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { localPath, relative, restore, snapshot, verify, type Change, type Tables, type Definition } from './projection.js';

const { root, source, url, bucket, access, secret, proxy, namespace } = workerData;
const pgUrl = new URL(url);
if (!/^direct\.[a-z0-9]+\.flympg\.net$/.test(pgUrl.hostname) || !/^cs_[a-z0-9_]+$/.test(namespace))
  throw Error('Invalid storage destination');
const sql = new Client({
  host: proxy ? '127.0.0.1' : pgUrl.hostname, port: proxy || 5432,
  user: decodeURIComponent(pgUrl.username), password: decodeURIComponent(pgUrl.password),
  database: pgUrl.pathname.slice(1), ssl: { servername: pgUrl.hostname },
  connectionTimeoutMillis: 50000, statement_timeout: 30000,
});
const s3 = new S3Client({
  region: 'auto', endpoint: 'https://fly.storage.tigris.dev', maxAttempts: 3,
  credentials: { accessKeyId: access, secretAccessKey: secret },
});
const port = parentPort!;
const query = (text: string, values: unknown[] = []) => sql.query(text, values);
sql.on('error', () => port.postMessage({ fatal: true }));

async function digest(file: string) {
  const h = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) h.update(chunk);
  return h.digest('hex');
}

async function put(file: string, key: string) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1 || fs.realpathSync(file) !== file) throw Error('Unsafe media');
  const sha = await digest(file);
  await s3.send(new PutObjectCommand({
    Bucket: bucket, Key: key, StorageClass: 'STANDARD', Body: fs.createReadStream(file),
    ContentLength: stat.size, ContentType: 'video/mp4', CacheControl: 'private, no-store',
    ChecksumSHA256: Buffer.from(sha, 'hex').toString('base64'),
  }), { abortSignal: AbortSignal.timeout(180000) });
  return sha;
}

async function get(file: string, key: string, sha: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const { Body } = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }),
    { abortSignal: AbortSignal.timeout(180000) });
  if (!Body) throw Error('Missing media');
  await pipeline(Body.transformToWebStream(), fs.createWriteStream(file, { flags: 'wx', mode: 0o600 }));
  if (await digest(file) !== sha) throw Error('Media verification failed');
}

async function discard(key: string) {
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: AbortSignal.timeout(15000) });
}

async function sweep(startup = false) {
  const { rows } = await query("SELECT object_key FROM media WHERE state='retired' OR (state='pending' AND ($1 OR created < now()-interval '1 hour'))", [startup]);
  for (const r of rows) {
    try {
      await discard(r.object_key);
      await query("DELETE FROM media WHERE object_key=$1 AND state<>'active'", [r.object_key]);
    } catch {
      console.error('Object erasure pending retry');
    }
  }
}

// Only the single writer with the session advisory lock may publish changes.
// Keep an independent row per record. Avoid rewriting unrelated rows and TOAST data.
async function save(change: Change) {
  const { store, schema, tables, add, remove } = change;
  if (schema) {
    await query(`INSERT INTO stores VALUES($1,$2) ON CONFLICT(store) DO UPDATE SET definition=excluded.definition`,
      [store, JSON.stringify(schema)]);
    await query('DELETE FROM records WHERE store=$1 AND NOT (relation=ANY($2::text[]))', [store, Object.keys(tables)]);
  }
  const data = Object.entries(tables).flatMap(([relation, entries]) => entries.map(r => ({ relation, ...r })));
  if (Object.keys(tables).length) {
    await query(`WITH incoming AS MATERIALIZED (
      SELECT * FROM jsonb_to_recordset($3::jsonb) AS x(relation text,id bigint,fields jsonb)
    ), removed AS (
      DELETE FROM records r WHERE store=$1 AND relation=ANY($2::text[])
      AND NOT EXISTS (SELECT FROM incoming i WHERE i.relation=r.relation AND i.id=r.id)
    )
    INSERT INTO records SELECT $1,relation,id,fields FROM incoming
    ON CONFLICT(store,relation,id) DO UPDATE SET fields=excluded.fields
    WHERE records.fields IS DISTINCT FROM excluded.fields`, [store, Object.keys(tables), JSON.stringify(data)]);
  }
  for (const key of add) {
    const result = await query("UPDATE media SET state='active' WHERE file=$1 AND state='pending' AND sha IS NOT NULL", [key]);
    if (result.rowCount !== 1) throw Error('Unverified object');
  }
  if (remove.length) await query("UPDATE media SET state='retired' WHERE file=ANY($1::text[])", [remove]);
}

function readStore(file: string, store: string) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    verify(db);
    return snapshot(db, store);
  } finally { db.close(); }
}

async function bootstrap(file: string, key: string) {
  const bytes = fs.readFileSync(file);
  JSON.parse(bytes.toString());
  await query('INSERT INTO materials VALUES($1,$2) ON CONFLICT(file) DO UPDATE SET content=excluded.content', [key, bytes]);
}

async function ingest(original: string, uploads: string[]) {
  if (!fs.existsSync(path.join(original, 'accounts.sqlite'))) throw Error('Missing source');
  for (const item of fs.readdirSync(original, { recursive: true, withFileTypes: true })) {
    if (item.isDirectory()) continue;
    const file = path.join(item.parentPath, item.name);
    const key = relative(original, file);
    if (!item.isFile() || fs.lstatSync(file).nlink !== 1) throw Error('Unexpected source entry');
    if (/\.sqlite-(wal|shm)$/.test(key)) continue;
    if (key.endsWith('.sqlite')) await save(readStore(file, key));
    else if (item.name === 'bootstrap.json') await bootstrap(file, key);
    else if (key.endsWith('.mp4')) {
      const object = namespace + '/' + randomUUID();
      uploads.push(object);
      const sha = await put(file, object);
      await query("INSERT INTO media(file,object_key,sha,state) VALUES($1,$2,$3,'active')", [key, object, sha]);
    } else throw Error('Unclassified source file');
  }
}

async function rebuild(original?: string) {
  const stage = fs.mkdtempSync(root + '.restore-');
  const stores = (await query('SELECT * FROM stores')).rows;
  if (!stores.some(r => r.store === 'accounts.sqlite')) throw Error('No account store');
  let count = 0;
  const data = await query('SELECT * FROM records ORDER BY store,relation,id');
  const grouped = new Map<string, Tables>();
  for (const r of data.rows) {
    if (!grouped.has(r.store)) grouped.set(r.store, {});
    (grouped.get(r.store)![r.relation] ??= []).push({ id: r.id, fields: r.fields });
    count++;
  }
  for (const { store, definition } of stores) {
    const file = localPath(stage, store);
    const tables = grouped.get(store) ?? {};
    for (const d of definition as Definition[]) if (d.type === 'table') tables[d.name] ??= [];
    restore(file, definition, tables);
    if (original && !isDeepStrictEqual(readStore(localPath(original, store), store).tables, readStore(file, store).tables))
      throw Error('Row comparison failed');
  }
  const materials = (await query('SELECT * FROM materials')).rows;
  for (const { file, content } of materials) {
    const target = localPath(stage, file);
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.writeFileSync(target, content, { mode: 0o600, flag: 'wx' });
    if (original && !fs.readFileSync(localPath(original, file)).equals(content)) throw Error('Private material mismatch');
  }
  const objects = (await query("SELECT * FROM media WHERE state='active'")).rows;
  for (const { file, object_key, sha } of objects) await get(localPath(stage, file), object_key, sha);
  fs.writeFileSync(path.join(stage, '.projection'), namespace);
  if (fs.existsSync(root)) {
    const marker = path.join(root, '.projection');
    if (fs.readdirSync(root).length && (!fs.existsSync(marker) || fs.readFileSync(marker, 'utf8') !== namespace))
      throw Error('Refusing to replace unmarked storage');
    fs.rmSync(root, { recursive: true });
  }
  fs.renameSync(stage, root);
  console.log('Verified cloud storage', { imported: !!original, stores: stores.length, rows: count,
    materials: materials.length, objects: objects.length });
}

async function initialize() {
  await sql.connect();
  const locked = (await query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked', [namespace])).rows[0].locked;
  if (!locked) throw Error('Another writer holds the database');
  await query('SET search_path TO ' + namespace + ',pg_catalog');
  const ready = (await query("SELECT to_regclass('installation') AS installed")).rows[0].installed;
  if (!ready) {
    if (!source || path.resolve(root) === path.resolve(source)) throw Error('Import disabled');
    const uploads: string[] = [];
    await query('BEGIN');
    try {
      await query(`CREATE SCHEMA ${namespace};
        CREATE TABLE installation(bucket text PRIMARY KEY, version int NOT NULL);
        CREATE TABLE stores(store text PRIMARY KEY, definition jsonb NOT NULL);
        CREATE TABLE records(store text REFERENCES stores, relation text, id bigint, fields jsonb NOT NULL,
          PRIMARY KEY(store,relation,id));
        CREATE TABLE materials(file text PRIMARY KEY, content bytea NOT NULL);
        CREATE TABLE media(file text UNIQUE NOT NULL, object_key text PRIMARY KEY, sha text,
          state text NOT NULL CHECK(state IN ('pending','active','retired')), created timestamptz DEFAULT now());`);
      await query('INSERT INTO installation VALUES($1,1)', [bucket]);
      await ingest(source, uploads);
      await rebuild(source);
    } catch (error) {
      await query('ROLLBACK');
      for (const key of uploads) await discard(key);
      throw error;
    }
    await query('COMMIT');
  } else {
    if (!(await query('SELECT FROM installation WHERE bucket=$1 AND version=1', [bucket])).rowCount)
      throw Error('Invalid installation');
    await sweep(true);
    await rebuild();
  }
}

async function dispatch(action: string, file: string, change: Change) {
  if (action === 'open') return initialize();
  if (action === 'close') { await sweep(true); await sql.end(); s3.destroy(); return; }
  if (action === 'sweep') { await sweep(); return; }
  if (action === 'bootstrap') return bootstrap(localPath(root, file), file);
  if (action === 'stage') {
    const key = namespace + '/' + randomUUID();
    const old = (await query('SELECT object_key,state FROM media WHERE file=$1', [file])).rows[0];
    if (old) {
      if (old.state === 'active') throw Error('Cannot replace immutable media');
      await discard(old.object_key);
      await query("DELETE FROM media WHERE object_key=$1 AND state<>'active'", [old.object_key]);
    }
    await query("INSERT INTO media(file,object_key,state) VALUES($1,$2,'pending')", [file, key]);
    // Let the database keep processing permission checks while a large upload runs.
    return { upload: put(localPath(root, file), key) };
  }
  if (action === 'uploaded') {
    if (!(await query("UPDATE media SET sha=$2 WHERE file=$1 AND state='pending'", [file, change.store])).rowCount)
      throw Error('Upload retired');
    return;
  }
  if (action !== 'commit') throw Error('Unknown storage request');
  await query('BEGIN');
  try {
    await save(change);
    await query('COMMIT');
  } catch (e) {
    await query('ROLLBACK');
    throw e;
  }
}

let queue = Promise.resolve();
function enqueue(task: () => Promise<void>) {
  queue = queue.then(task).catch(() => port.postMessage({ fatal: true }));
}
port.on('message', ({ action, file, change, signal, id }) => {
  function finish(ok: boolean) {
    if (signal) {
      Atomics.store(signal, 0, ok ? 1 : -1);
      Atomics.notify(signal, 0);
    } else port.postMessage({ id, ok });
  }
  function failure(error: unknown) {
    const code = (error as { code?: string }).code;
    console.error('Storage operation failed', action, code && /^[A-Z0-9_]+$/.test(code) ? code : 'validation or I/O');
    finish(false);
  }
  enqueue(async () => {
    try {
      const result = await dispatch(action, file, change);
      if (result) {
        result.upload.then(sha => enqueue(async () => {
          try { await dispatch('uploaded', file, { ...change, store: sha }); finish(true); }
          catch (error) { failure(error); }
        }), failure);
      } else finish(true);
    } catch (error) { failure(error); }
  });
});
