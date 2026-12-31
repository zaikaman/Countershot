import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { accountDirectory } from '../../server/workspace-accounts.js';

test('a missing legacy credential rolls back the entire directory upgrade and can be retried', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-upgrade-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const file = path.join(root, 'accounts.sqlite');
  const original = new DatabaseSync(file);
  original.exec(`
    BEGIN IMMEDIATE;
    CREATE TABLE accounts(username TEXT PRIMARY KEY, name TEXT, workspace TEXT, role TEXT,
      welcomed INTEGER, invite TEXT, expires INTEGER, recovery TEXT, UNIQUE(workspace,role));
    INSERT INTO accounts VALUES ('cora','Cora','event','a',1,NULL,NULL,NULL),
                                ('lena','Lena','event','b',1,NULL,NULL,NULL);
    COMMIT;
  `);
  original.close();
  function prepare(role: string, username: string) {
    const folder = path.join(root, 'event', role);
    fs.mkdirSync(folder, { recursive: true });
    const previous = new DatabaseSync(path.join(folder, 'store.sqlite'));
    previous.exec(
      'CREATE TABLE owners(username TEXT PRIMARY KEY, password_hash TEXT, password_salt TEXT, kdf_params TEXT)',
    );
    previous.prepare('INSERT INTO owners VALUES (?,?,?,?)').run(username, role, 'test', '{}');
    previous.close();
  }
  prepare('a', 'cora');
  assert.throws(() => accountDirectory(root));
  const old = new DatabaseSync(file, { readOnly: true });
  assert.equal(old.prepare('SELECT * FROM accounts').all().length, 2);
  assert.deepEqual(
    old
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((r) => r.name),
    ['accounts'],
  );
  old.close();
  prepare('b', 'lena');
  for (let pass = 0; pass < 2; pass++) {
    const directory = accountDirectory(root);
    try {
      assert.equal(directory.credential('cora')?.hash, 'a');
      assert.equal(directory.credential('lena')?.hash, 'b');
      assert.equal(directory.seat('lena', 'event')?.role, 'b');
      assert.equal(directory.account('cora')?.welcomed, 1);
      assert.equal(directory.db.prepare('PRAGMA foreign_keys').get()?.foreign_keys, 1);
      assert.equal(directory.db.prepare('SELECT * FROM members').all().length, 2);
    } finally {
      directory.db.close();
    }
  }
});
