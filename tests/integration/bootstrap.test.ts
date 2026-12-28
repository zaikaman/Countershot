import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { bootstrapLocalStores, rotateCredentials } from '../../scripts/bootstrap.js';
import { prepareFixtures } from '../../scripts/fixtures.js';
import { openRoleDatabase } from '../../server/store/database.js';

describe('scripts/bootstrap (T037)', () => {
  let tmpBase: string;

  before(() => {
    tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-boot-'));
  });

  after(() => {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  it('initializes disjoint A and B stores with distinct invitations, reruns cleanly and rotates sessions', () => {
    const dataRoot = path.join(tmpBase, 'root1');
    const first = bootstrapLocalStores({ dataRoot });
    assert.equal(first.created, true);
    assert.ok(fs.existsSync(path.join(dataRoot, 'a', 'store.sqlite')));
    assert.ok(fs.existsSync(path.join(dataRoot, 'b', 'store.sqlite')));
    assert.ok(fs.existsSync(path.join(dataRoot, 'private', 'bootstrap.json')));

    const second = bootstrapLocalStores({ dataRoot });
    assert.equal(second.created, false);
    assert.equal(second.preserved, true);

    const meta = JSON.parse(fs.readFileSync(path.join(dataRoot, 'private', 'bootstrap.json'), 'utf8')) as {
      invitations: { a: string; b: string };
      serviceSecrets: Record<string, string>;
    };
    assert.notEqual(meta.invitations.a, meta.invitations.b);
    assert.equal(Object.keys(meta.serviceSecrets).length, 4);

    // Seed a session in A and confirm rotation invalidates it.
    const dbA = openRoleDatabase({ dbPath: path.join(dataRoot, 'a', 'store.sqlite'), role: 'a' });
    const ownerA = dbA.db.prepare("SELECT id FROM owners WHERE role = 'a'").get() as { id: string };
    dbA.db
      .prepare(
        'INSERT INTO sessions (token_hash, owner_id, origin, csrf_token, issued_at, last_seen_at, idle_expires_at, absolute_expires_at, credential_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        'hash-old-session',
        ownerA.id,
        'http://127.0.0.1:4101',
        'csrf-1',
        '2026-12-27T18:00:00Z',
        '2026-12-27T18:00:00Z',
        '2026-12-27T18:30:00Z',
        '2026-12-28T02:00:00Z',
        1,
      );
    dbA.close();

    rotateCredentials({ dataRoot, roles: ['a', 'b'] });
    const dbAAfter = openRoleDatabase({ dbPath: path.join(dataRoot, 'a', 'store.sqlite'), role: 'a' });
    const sess = dbAAfter.db
      .prepare('SELECT revoked_at FROM sessions WHERE token_hash = ?')
      .get('hash-old-session') as { revoked_at: string | null };
    assert.ok(sess.revoked_at !== null);
    dbAAfter.close();
  });

  it('seeds invitations when upgrading stores created before pairing existed', () => {
    const dataRoot = path.join(tmpBase, 'upgrade');
    bootstrapLocalStores({ dataRoot });
    for (const role of ['a','b'] as const) {
      const store = openRoleDatabase({ dbPath: path.join(dataRoot, role, 'store.sqlite'), role });
      store.db.exec('DELETE FROM invitations');
      store.close();
    }
    const file = path.join(dataRoot, 'private', 'bootstrap.json');
    const before = fs.readFileSync(file, 'utf8');
    bootstrapLocalStores({ dataRoot });
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    const aliases = ['a','b'].map(role => {
      const store = openRoleDatabase({ dbPath: path.join(dataRoot, role, 'store.sqlite'), role: role as 'a' | 'b' });
      const alias = store.db.prepare('SELECT pair_alias FROM invitations WHERE intended_role = ?').get(role)?.pair_alias;
      store.close();
      return alias;
    });
    assert.ok(aliases[0]);
    assert.equal(aliases[0], aliases[1]);
  });

  it('refuses missing cleared inputs and private output inside the checkout without replacing any manifest', () => {
    const dataRoot = path.join(tmpBase, 'fixture-root');
    const clearedManifestOut = path.join(tmpBase, 'manifest.json');
    fs.writeFileSync(clearedManifestOut, 'preserve');
    assert.throws(() => prepareFixtures({ dataRoot, clearedManifestOut, clearedInputDir: path.join(tmpBase, 'missing') }));
    assert.throws(() => prepareFixtures({ dataRoot, clearedManifestOut, privateManifestOut: path.join(process.cwd(), 'tmp', 'private-test.json') }));
    assert.equal(fs.readFileSync(clearedManifestOut, 'utf8'), 'preserve');
    assert.equal(fs.existsSync(dataRoot), false);
  });

  it('rejects shared roots and partially initialized roots', () => {
    const partial = path.join(tmpBase, 'partial');
    fs.mkdirSync(path.join(partial, 'a'), { recursive: true });
    fs.writeFileSync(path.join(partial, 'a', 'store.sqlite'), 'partial');
    assert.throws(() => bootstrapLocalStores({ dataRoot: partial }));
    assert.throws(() =>
      bootstrapLocalStores({ dataRoot: path.join(process.cwd(), 'bad-nested-root') }),
    );
  });
});
