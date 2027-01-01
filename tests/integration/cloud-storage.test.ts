import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from 'pg';
import { atomic, openRoleDatabase } from '../../server/store/database.js';
import { startStorage, stopStorage, writableStore, keepMedia, eraseMedia, stageMedia } from '../../server/store/cloud.js';
import { localPath, snapshot, restore } from '../../server/store/projection.js';

function fixture(dir: string) {
  const file = path.join(dir, 'accounts.sqlite');
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE owners(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE);
    CREATE TABLE clips(id TEXT PRIMARY KEY, owner INTEGER REFERENCES owners(id) ON DELETE CASCADE, data BLOB);
    CREATE TABLE log(value TEXT);
    CREATE TRIGGER track AFTER INSERT ON owners BEGIN INSERT INTO log VALUES(NEW.name); END;
    INSERT INTO owners(name) VALUES('first'),('second'),('removed');
    DELETE FROM owners WHERE id=3;
    INSERT INTO clips VALUES('before',1,x'00ff');
    INSERT INTO log VALUES(9223372036854775807);`);
  db.close();
  return file;
}

test('storage round trip preserves keys, sequences, triggers, blobs and rollback', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-storage-'));
  try {
    const file = fixture(dir);
    const original = new DatabaseSync(file);
    const { schema, tables } = snapshot(original, 'accounts.sqlite');
    original.close();
    const target = path.join(dir, 'restored.sqlite');
    restore(target, schema!, tables);
    assert.throws(() => restore(target, schema!, tables));
    const db = new DatabaseSync(target);
    assert.deepEqual(snapshot(db, 'accounts.sqlite').tables, tables);
    assert.throws(() => atomic(db, () => db.exec("INSERT INTO owners(name) VALUES('third'),('first')")));
    assert.equal(db.prepare("INSERT INTO owners(name) VALUES('third')").run().lastInsertRowid, 4);
    assert.equal(db.prepare('SELECT count(*) n FROM log').get()?.n, 5);
    db.close();
    assert.throws(() => localPath(dir, '../outside'));
    assert.throws(() => localPath(dir, '/absolute'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('incomplete managed settings fail closed', async () => {
  await assert.rejects(startStorage('/data/workspaces', { COUNTERSHOT_STORAGE: 'managed' }));
});

const proxy = Number(process.env.CS_TEST_PROXY);
if (proxy) test('isolated MPG and private object lifecycle', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-managed-'));
  const source = path.join(dir, 'legacy');
  const root = path.join(dir, 'workspace');
  const namespace = 'cs_test_' + randomUUID().replaceAll('-', '');
  const u = new URL(process.env.COUNTERSHOT_DATABASE_URL!);
  const sql = new Client({ host: '127.0.0.1', port: proxy, ssl: { servername: u.hostname },
    user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: u.pathname.slice(1) });
  await sql.connect();
  try {
    fs.mkdirSync(source);
    fixture(source);
    openRoleDatabase({ dbPath: path.join(source, 'a/store.sqlite'), role: 'a' }).close();
    fs.writeFileSync(path.join(source, 'before.mp4'), 'synthetic');
    await startStorage(root, { ...process.env }, { namespace, proxy, source });
    let db = writableStore(path.join(root, 'accounts.sqlite'));
    const next = path.join(root, 'next.mp4');
    fs.writeFileSync(next, 'new bytes');
    await stageMedia(next);
    assert.throws(() => atomic(db, () => {
      keepMedia(db, next);
      eraseMedia(db, path.join(root, 'before.mp4'));
      db.exec("INSERT INTO owners(name) VALUES('first')");
    }));
    assert.equal(fs.readFileSync(path.join(root, 'before.mp4'), 'utf8'), 'synthetic');
    atomic(db, () => {
      db.prepare('INSERT INTO owners(name) VALUES(?)').run('third');
      db.prepare('DELETE FROM owners WHERE name=?').run('first');
      keepMedia(db, next);
      eraseMedia(db, path.join(root, 'before.mp4'));
    });
    db.prepare("UPDATE owners SET name='changed' WHERE id=2 RETURNING name").get();
    db.close();
    openRoleDatabase({ dbPath: path.join(root, 'b/store.sqlite'), role: 'b' }).close();
    await stopStorage();
    await startStorage(root, { ...process.env }, { namespace, proxy });
    db = writableStore(path.join(root, 'accounts.sqlite'));
    assert.deepEqual(db.prepare('SELECT name FROM owners ORDER BY id').all().map(r => r.name), ['changed','third']);
    assert.equal(db.prepare('SELECT count(*) n FROM clips').get()?.n, 0);
    assert.equal(db.prepare('SELECT count(*) n FROM log').get()?.n, 5);
    assert.equal(fs.readFileSync(next, 'utf8'), 'new bytes');
    assert.equal(fs.existsSync(path.join(root, 'before.mp4')), false);
    assert.equal(fs.existsSync(path.join(root, 'b/store.sqlite')), true);
    eraseMedia(db, next);
    db.close();
    await stopStorage();
    assert.equal((await sql.query('SELECT FROM ' + namespace + '.media')).rowCount, 0);
    await sql.query('DROP SCHEMA ' + namespace + ' CASCADE');
  } finally {
    await stopStorage();
    await sql.end();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
