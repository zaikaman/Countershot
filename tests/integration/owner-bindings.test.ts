import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { accountDirectory } from '../../server/workspace-accounts.js';
import { bindPilot, readPilot } from '../../server/personal-agent/bindings.js';
import { snapshot, restore, verify } from '../../server/store/projection.js';
import { fixture } from './owner-fixture.js';

test('old store, atomic registration, duplicate reservation, quarantine, rollback and projection restore', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'binding-'));
  const { db } = accountDirectory(root);
  const { pilot: p } = fixture(randomUUID(), 3);
  t.after(() => {
    db.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  assert.equal(readPilot(), undefined);
  db.exec(`CREATE TABLE events(id TEXT PRIMARY KEY,revision INTEGER);
    CREATE TABLE event_members(event TEXT,username TEXT);
    CREATE TABLE event_scans(event TEXT PRIMARY KEY);
    CREATE TABLE event_wishes(id TEXT PRIMARY KEY,event TEXT,due INTEGER,origin TEXT);
    INSERT INTO events VALUES('${p.event}',3);
    INSERT INTO accounts(username,name,workspace,role) VALUES('ev-alex','A','x','a'),('ev-jo','J','y','a');
    INSERT INTO workos_identities VALUES('user1','ev-alex'),('user2','ev-jo');
    INSERT INTO members(workspace,role,username) VALUES('x','a','ev-alex');
    INSERT INTO access_tokens VALUES('session','ev-alex','x',2100000000000);
    INSERT INTO event_members VALUES('${p.event}','ev-alex'),('${p.event}','ev-jo');
    INSERT INTO guests(username,email) VALUES('ev-jo','test@example.invalid')`);
  assert.throws(() => bindPilot(db, p));
  db.exec('DELETE FROM guests');
  const [a, b] = p.installations;
  assert.throws(() => bindPilot(db, { ...p, otherCents: 1000 }));
  for (const key of ['sprite', 'verifier', 'owner', 'consent', 'operation'] as const)
    assert.throws(() => bindPilot(db, { ...p, installations: [a!, { ...b!, [key]: a![key] }] }));
  const other = new DatabaseSync(path.join(root, 'accounts.sqlite'));
  try {
    db.exec('BEGIN IMMEDIATE');
    other.exec('PRAGMA busy_timeout=10');
    assert.throws(() => bindPilot(other, p), /locked/);
    db.exec('ROLLBACK');
    await Promise.all([db, other].map(async (connection) => bindPilot(connection, p)));
  } finally {
    other.close();
  }
  assert.equal(db.prepare('SELECT sum(reserved) n FROM owner_scope').get()!.n, 80);
  assert.equal(db.prepare('SELECT count(*) n FROM owner_binding').get()!.n, 2);
  const step = (i: number, state: (typeof p.installations)[number]['state']) => {
    const next = structuredClone(p);
    Object.assign(next.installations[i]!, { state, sequence: p.installations[i]!.sequence + 1 });
    const result = bindPilot(db, next);
    Object.assign(p, next);
    return result;
  };
  step(0, 'provisioning');
  step(1, 'provisioning');
  const stale = structuredClone(p);
  step(0, 'quarantined');
  assert.throws(() => step(0, 'active'));
  assert.equal(step(1, 'active').active('contributor'), true);
  step(0, 'retiring');
  step(0, 'removed');
  assert.throws(() => bindPilot(db, stale));
  assert.equal(
    db.prepare("SELECT generation FROM owner_binding WHERE role='requester'").get()!.generation,
    2,
  );
  assert.equal(step(1, 'paused').active('contributor'), false);
  step(1, 'active');
  const before = snapshot(db, 'accounts.sqlite');
  const file = path.join(root, 'restored.sqlite');
  restore(file, before.schema!, before.tables);
  const fresh = new DatabaseSync(file);
  try {
    verify(fresh);
    assert.equal(fresh.prepare('SELECT token FROM access_tokens').get()!.token, 'session');
    fresh.prepare('INSERT INTO event_scans VALUES(?)').run(p.event);
    assert.equal(fresh.prepare('SELECT * FROM event_scans').get(), undefined);
    assert.throws(() => fresh.prepare("INSERT INTO event_wishes VALUES('wish',?,0,'wish')").run(p.event));
    assert.equal(bindPilot(fresh, p).active('contributor'), true);
  } finally {
    fresh.close();
  }
});
