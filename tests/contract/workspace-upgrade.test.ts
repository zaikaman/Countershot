import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { plannerConsentId } from '../../server/agent/planner.js';
import { accountDirectory } from '../../server/workspace-accounts.js';
import { setTimeout as delay } from 'node:timers/promises';
import { createWorkspaces } from '../../server/workspaces.js';
import type { EventAction, EventHome, PrivateEvent } from '../../shared/events.js';
import { clearedUpload, type ClearedAlias } from '../support/discovery.js';
import { testPlanner } from '../support/workspace-planner.js';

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

function database(file: string, inspect: (db: DatabaseSync) => void) {
  const db = new DatabaseSync(file);
  try {
    inspect(db);
  } finally {
    db.close();
  }
}

// Reproduce the first-seat credential layout read by accountDirectory. Keep the
// populated event schema so the same snapshot exercises future migrations too.
function legacyAccount(root: string) {
  database(path.join(root, 'accounts.sqlite'), (db) => {
    const user = db.prepare(`SELECT workspace,role,hash,salt,params FROM accounts
      JOIN credentials USING(username) WHERE username='alex'`).get()!;
    database(path.join(root, String(user.workspace), String(user.role), 'store.sqlite'), (seat) => {
      const update = seat.prepare(`UPDATE owners SET password_hash=?, password_salt=?, kdf_params=?
        WHERE username='alex'`).run(user.hash!, user.salt!, user.params!);
      assert.equal(update.changes, 1);
    });
    db.exec(`DROP TABLE IF EXISTS cut_decisions;
      DROP TABLE IF EXISTS audit_owners;
      DROP TABLE IF EXISTS workos_identities;
      DROP TRIGGER IF EXISTS forget_speech;
      DROP TABLE IF EXISTS private_speech;
      DROP TABLE IF EXISTS speech_usage;
      DROP TABLE IF EXISTS wake_schema;
      DROP TABLE IF EXISTS wake_work;
      DROP TABLE IF EXISTS wake_runs;
      DELETE FROM access_tokens;
      DELETE FROM last_open WHERE username='alex';
      DELETE FROM members WHERE username='alex';
      DELETE FROM credentials WHERE username='alex';`);
    // Downgrade event_wishes back to v1 schema (without event/origin columns or event_scans).
    db.exec('PRAGMA foreign_keys = OFF');
    try {
      db.exec(`
        DROP TABLE IF EXISTS event_scans;
        CREATE TABLE event_wishes_v1(
          id TEXT PRIMARY KEY,
          member TEXT NOT NULL REFERENCES event_members(id) ON DELETE CASCADE,
          version TEXT NOT NULL REFERENCES personal_videos(version_id) ON DELETE CASCADE,
          data TEXT NOT NULL,
          revision INTEGER NOT NULL,
          expiry INTEGER NOT NULL,
          due INTEGER,
          corpus TEXT NOT NULL DEFAULT '',
          attempts INTEGER NOT NULL DEFAULT 0
        );
        INSERT INTO event_wishes_v1(id,member,version,data,revision,expiry,due,corpus,attempts)
          SELECT id,member,version,data,revision,expiry,due,corpus,attempts FROM event_wishes WHERE origin='wish' AND member IS NOT NULL;
        DELETE FROM event_clips WHERE wish NOT IN (SELECT id FROM event_wishes_v1);
        DROP TABLE event_wishes;
        ALTER TABLE event_wishes_v1 RENAME TO event_wishes;
        CREATE INDEX IF NOT EXISTS event_due ON event_wishes(due);
        DROP TABLE IF EXISTS event_schema;
        CREATE TABLE event_schema(version INTEGER PRIMARY KEY CHECK(version=1));
        INSERT INTO event_schema VALUES(1);
      `);
    } finally {
      db.exec('PRAGMA foreign_keys = ON');
    }
  });
}

test('workspace upgrade and offline restore preserve accounts, guest boundaries and exact event grants', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-upgrade-'));
  const root = path.join(dir, 'workspace');
  const snapshot = path.join(dir, 'snapshot');
  const file = path.join(root, 'accounts.sqlite');
  const server = createServer();
  let service: ReturnType<typeof createWorkspaces> | undefined;
  let code: string | undefined;
  const schedulerKey = randomUUID()+randomUUID();
  function start(scheduled = false) {
    service = createWorkspaces(root, origin, undefined, async (mail) => {
      code = mail.text.match(/#verify=([\w-]+)/)?.[1];
    }, undefined, testPlanner, undefined, undefined, scheduled ? schedulerKey : undefined);
    server.on('request', service.app);
  }
  async function stop() {
    if (!service) return;
    server.off('request', service.app);
    await service.stop();
    service = undefined;
  }
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await stop();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4 });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  const password = randomUUID();
  async function call(route: string, body?: object, headers = {}, expected = 200) {
    const res = await fetch(origin + '/api/' + route, {
      method: body ? 'POST' : 'GET',
      headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : null,
    });
    assert.equal(res.status, expected, route);
    return res;
  }
  async function enter(route: string, body: object) {
    const response = await call(route, body);
    const session = await response.json() as { username: string; csrfToken: string };
    const auth = { Cookie: response.headers.get('set-cookie')!.split(';')[0]!, 'X-CSRF-Token': session.csrfToken };
    const events = async (action?: EventAction) =>
      await (await call('events', action, auth)).json() as EventHome;
    const read = async () => (await events()).events[0]!;
    async function waitFor(check: (event: PrivateEvent) => boolean) {
      for (let i = 0; i < 120; i++) {
        const view = await read();
        if (check(view)) return view;
        await delay(150);
      }
      throw Error('Event job did not settle');
    }
    async function upload(alias: ClearedAlias) {
      const media = await clearedUpload(alias);
      const result = await fetch(origin + '/api/recordings', {
        method: 'POST', body: media.buffer,
        headers: { ...auth, Origin: origin, 'Content-Type': media.mimeType,
          'Idempotency-Key': randomUUID(), 'X-Perspective-Label': alias },
      });
      assert.equal(result.status, 201);
      return (await result.json() as { recordingId: string }).recordingId;
    }
    return { username: session.username, auth, events, read, waitFor, upload };
  }
  async function guest(invite = '') {
    code = undefined;
    const email = 'guest@example.test';
    await call('guest/link', { email, name: 'Guest', invite }, {}, 202);
    assert.ok(code);
    return enter('guest/verify', { email, invite, code });
  }

  start();
  const alex = await enter('register', { username: 'alex', name: 'Alex', password });
  const contributor = { username: 'jordan', password: randomUUID() };
  const jo = await enter('register', { ...contributor, name: 'Jo' });
  const event = (await alex.events({ action: 'create', name: 'Workshop', consent: true })).events[0]!;
  const eventId = event.id;
  const invite = (await alex.events({ action: 'invite', eventId, revision: event.revision })).invite!;
  const member = await guest(invite);
  for (const person of [member, jo]) await person.events({ action: 'join', invite, consent: true });
  const recordingId = await alex.upload('room-01');
  assert.ok(testPlanner.provider);
  const request = { action: 'request', eventId, recordingId, question: 'Which camera caught the drawing?',
    instantMs: 11000, modelConsent: plannerConsentId(testPlanner.provider) } as const;
  await alex.events(request);
  const miss = (await alex.waitFor((e) => e.wishes[0]?.status === 'miss')).wishes[0]!;
  await alex.events({ action: 'keep', wishId: miss.id, revision: miss.revision });
  await alex.waitFor((e) => e.wishes[0]?.status === 'waiting');
  await jo.upload('seat-01');
  const review = (await jo.waitFor((e) => e.reviews.some((r) => r.origin === 'wish'))).reviews.find(
    (r) => r.origin === 'wish',
  )!;
  const ready = (await jo.events({ action: 'prepare', clipId: review.id, revision: review.revision,
    startMs: 10000, endMs: 16000 })).events[0]!.reviews.find((r) => r.id === review.id)!;
  const preview = await call(`events/${ready.id}/preview?revision=${ready.revision}`, undefined, jo.auth);
  const bytes = Buffer.from(await preview.arrayBuffer());
  assert.ok(bytes.length > 1000);
  await jo.events({ action: 'approve', clipId: ready.id, revision: ready.revision,
    eventRevision: (await jo.read()).revision, viewers: [alex.username], confirmed: true });
  const angle = (await alex.read()).moments.find((m) => m.origin === 'wish')!.angles[0]!;
  assert.equal(angle.durationMs, 6000);
  await alex.events({ ...request, question: 'Before the guess?', instantMs: 5200 });
  const privateView = await jo.waitFor((e) => e.reviews.some((r) => r.origin === 'wish' && r.state === 'pending'));
  const pending = privateView.reviews.find((r) => r.origin === 'wish' && r.state === 'pending')!;
  const approved = privateView.reviews.find((r) => r.origin === 'wish' && r.state === 'approved')!;
  assert.deepEqual(approved.viewers, [alex.username]);
  assert.deepEqual([approved.startMs, approved.endMs], [10000, 16000]);
  const before = await alex.read();
  assert.equal(before.wishes.length, 2);
  assert.equal(before.wishes.find((w) => w.id === miss.id)?.status, 'shared');
  await stop();

  legacyAccount(root);
  fs.cpSync(root, snapshot, { recursive: true });
  function checkStore(upgraded: boolean) {
    database(file, (db) => {
      assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok');
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
      for (const table of ['members', 'credentials']) {
        assert.equal(db.prepare(`SELECT count(*) AS n FROM ${table} WHERE username='alex'`).get()!.n,
          Number(upgraded));
      }
      assert.equal(db.prepare('SELECT count(*) AS n FROM credentials JOIN guests USING(username)').get()!.n, 0);
      if (upgraded) for (const table of ['workos_identities','private_speech','cut_decisions','audit_owners'])
        assert.equal(db.prepare('SELECT count(*) n FROM '+table).get()!.n,0);
      if (upgraded) assert.equal(db.prepare('SELECT version FROM wake_schema').get()!.version, 1);
      if (upgraded) assert.equal(db.prepare('SELECT max(version) v FROM event_schema').get()!.v, 2);
      assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name IN ('wake_runs','wake_work')").get()!.n, upgraded ? 2 : 0);
      assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='event_scans'").get()!.n, upgraded ? 1 : 0);
      assert.equal(db.prepare('SELECT count(*) AS n FROM event_audience').get()!.n, 1);
    });
  }

  async function verifyUpgrade() {
    checkStore(false);
    // Simulate the first overdue quarter-hour on the old installation.
    database(file, (db) => {
      assert.equal(
        db.prepare('UPDATE event_wishes SET due=0 WHERE id=? AND due IS NOT NULL').run(miss.id).changes,
        1,
      );
    });
    start(true);
    const owner = await enter('session', { username: 'alex', password });
    const camera = await enter('session', contributor);
    assert.deepEqual((await camera.read()).reviews.filter((r) => r.origin === 'wish'), privateView.reviews.filter((r) => r.origin === 'wish'));
    const returning = await guest();
    assert.equal(returning.username, member.username);
    const visible = await owner.read();
    assert.equal(visible.id, eventId);
    assert.deepEqual(visible.members, before.members);
    assert.deepEqual(
      visible.wishes,
      before.wishes.map((w) => (w.id === miss.id ? { ...w, nextCheck: 0 } : w)),
    );
    assert.deepEqual(visible.moments, before.moments);
    assert.equal(visible.reviews.length, 0);
    const restricted = await returning.read();
    assert.equal(restricted.id, eventId);
    assert.deepEqual([restricted.moments, restricted.wishes, restricted.reviews], [[], [], []]);
    const play = () => ({
      action: 'start',
      sequence: 1,
      playId: randomUUID(),
      grantAlias: angle.id,
      grantRevision: angle.revision,
    });
    const playback = 'events/' + angle.id + '/playback';
    const media = `events/${angle.id}/media?revision=${angle.revision}`;
    await call(playback, play(), returning.auth, 404);
    await call(media, undefined, returning.auth, 404);
    await call(`events/${pending.id}/preview?revision=${pending.revision}`, undefined, owner.auth, 404);
    await call(playback, play(), owner.auth);
    const restored = await call(media, undefined, owner.auth);
    assert.deepEqual(Buffer.from(await restored.arrayBuffer()), bytes);
    const input = JSON.stringify({ runId: randomUUID(), limit: 12 });
    const wake = async () => {
      const response = await fetch(origin + '/internal/reconcile', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + schedulerKey, 'content-type': 'application/json' },
        body: input,
      });
      assert.equal(response.status, 200);
      return response.json();
    };
    const receipt = await wake();
    assert.deepEqual(await wake(), receipt);
    const after = await owner.read();
    const preserved = after.wishes.find((w) => w.id === miss.id)!;
    assert.equal(preserved.history.filter((h) => h.trigger === 'scheduled').length, 1);
    assert.equal(preserved.status, 'shared');
    assert.deepEqual(after.moments, before.moments);
    assert.deepEqual((await camera.read()).reviews.filter((r) => r.origin === 'wish'), privateView.reviews.filter((r) => r.origin === 'wish'));
    await stop();
    checkStore(true);
  }

  await verifyUpgrade();
  // Simulate damage on the disposable candidate only. Restore the whole stopped
  // tree at its original path, since stored recording paths can be absolute.
  database(file, (db) => db.exec('DELETE FROM event_audience'));
  fs.renameSync(root, path.join(dir, 'failed'));
  fs.cpSync(snapshot, root, { recursive: true });
  assert.deepEqual(fs.readFileSync(file), fs.readFileSync(path.join(snapshot, 'accounts.sqlite')));
  await verifyUpgrade();
});
