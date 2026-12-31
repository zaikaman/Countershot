import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { memorySearch } from '../../server/memory.js';
import { digest } from '../../server/store/fixtures.js';

const file = 'fixtures/cleared/room-01.mp4';
const bytes = fs.readFileSync(file);
const v = { privatePath: file, byteSize: bytes.length, sha256: digest(bytes), durationMs: 20000 };
function library() {
  const db = new DatabaseSync(':memory:');
  db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE accounts(username TEXT PRIMARY KEY);
 INSERT INTO accounts VALUES('one'),('two');
 CREATE TABLE personal_videos(version_id TEXT PRIMARY KEY,username TEXT,metadata TEXT);
 CREATE TABLE caption_tracks(version_id TEXT PRIMARY KEY,cues_json TEXT);
 INSERT INTO caption_tracks VALUES('one','[]');`);
  for (const username of ['one', 'two'])
    db.prepare('INSERT INTO personal_videos VALUES(?,?,?)').run(
      username,
      username,
      JSON.stringify({ ...v, versionId: username }),
    );
  return db;
}
async function until(check: () => boolean) {
  for (let i = 0; i < 160 && !check(); i++) await delay(20);
  assert.ok(check());
}
const words = Buffer.alloc(384, 1).toString('base64');
const evidence = [{ at: 4100, text: 'Oops.', kind: 'caption', embedding: words }];
test('a later owner gets an indexing turn before the first batch completes', async (t) => {
  const db = library();
  db.prepare('DELETE FROM personal_videos').run();
  for (const [i, username] of ['one', 'one', 'one', 'two', 'two'].entries())
    db.prepare('INSERT INTO personal_videos VALUES(?,?,?)').run(
      String(i), username, JSON.stringify({ ...v, versionId: String(i), durationMs: 20000 + i }),
    );
  const order: number[] = [];
  let resume!: () => void;
  const gate = new Promise<void>(resolve => { resume = resolve; });
  const service = memorySearch(db, Date.now, async input => {
    order.push((input as { duration: number }).duration - 20000);
    if (order.length === 1) await gate;
    return evidence;
  });
  t.after(async () => {
    resume();
    await service.stop();
    db.close();
  });
  service.configure('one', ['captions']);
  await until(() => order.length === 1);
  service.configure('two', ['captions']);
  resume();
  await until(() => service.status('one').ready === 3 && service.status('two').ready === 2);
  assert.deepEqual(order, [0, 3, 1, 4, 2]);
});
test('the reaction upgrade refreshes only opted-in sound indexes and retains originals', async (t) => {
  const db = library();
  const initial = memorySearch(db, Date.now, async () => evidence);
  initial.configure('one', ['captions', 'sound']);
  initial.configure('two', ['captions']);
  await until(() => initial.status('one').ready === 1 && initial.status('two').ready === 1);
  await initial.stop();
  db.exec("UPDATE memory_evidence SET format='local-en-v2'");
  const calls: unknown[] = [];
  const upgraded = memorySearch(db, Date.now, async (request) => {
    calls.push(request);
    return evidence;
  });
  t.after(async () => {
    await upgraded.stop();
    db.close();
  });
  assert.equal(upgraded.status('two').ready, 1);
  assert.equal(upgraded.status('one').ready, 0);
  assert.deepEqual(upgraded.status('one').modes, ['captions', 'sound']);
  await assert.rejects(upgraded.find('one', 'oops', () => {}), /changed/);
  upgraded.queue();
  await until(() => upgraded.status('one').ready === 1);
  assert.equal(calls.length, 1);
  assert.deepEqual((calls[0] as { modes: string[] }).modes, ['captions', 'sound']);
  assert.equal(db.prepare('SELECT count(*) n FROM personal_videos').get()!.n, 2);
  assert.equal(db.prepare("SELECT count(*) n FROM memory_evidence WHERE format='local-en-v3'").get()!.n, 2);
});
test('missing query evidence cannot silently become a keyword hit, reversed reference or miss', async (t) => {
  const db = library();
  const visual = Buffer.alloc(512, 1).toString('base64');
  let reply: unknown;
  const service = memorySearch(db, Date.now, async body => 'question' in (body as object) ? reply : evidence);
  t.after(async () => {
    await service.stop();
    db.close();
  });
  service.configure('one', ['captions', 'visual']);
  await until(() => service.status('one').ready === 1);
  for (reply of [undefined, { words, visual: null }, { words: '', visual },
      { words: Buffer.alloc(384).toString('base64'), visual }, { words, visual: visual + '?' }]) {
    for (const text of ['oops', 'a stranger on a motorbike'])
      await assert.rejects(service.find('one', text, () => {}), /unavailable/);
  }
  reply = { words, visual, reference: { direction: 'before', words } };
  await assert.rejects(service.find('one', 'oops after the game', () => {}), /unavailable/);
  reply = { words, visual };
  await assert.rejects(service.find('one', 'oops before the game', () => {}), /unavailable/);
  assert.equal((await service.find('one', 'oops', () => {}))[0]?.at, 4100);
});
test('a silent recording never starts a sound or speech job', async (t) => {
  const db = library();
  db.prepare("UPDATE personal_videos SET metadata=? WHERE username='one'").run(
    JSON.stringify({ ...v, versionId: 'one', visualOnly: true }),
  );
  const jobs: unknown[] = [];
  const service = memorySearch(db, Date.now, async (body) => {
    jobs.push(body);
    return [];
  });
  t.after(async () => {
    await service.stop();
    db.close();
  });
  service.configure('one', ['sound', 'speech']);
  await until(() => service.status('one').ready === 1);
  assert.equal(jobs.length, 0);
  service.configure('one', ['visual', 'speech', 'sound', 'captions']);
  await until(() => service.status('one').ready === 1);
  assert.deepEqual(jobs, [{ file, duration: 20000, modes: ['captions', 'visual'], captions: [] }]);
});
test('word search isolates owners, rechecks sessions and deletes derived data on consent withdrawal and source loss', async (t) => {
  const db = library();
  let calls = 0,
    block = true,
    aborted = false;
  const service = memorySearch(db, Date.now, async (body, signal) => {
    calls++;
    if ('question' in (body as object)) return { words, visual: null };
    if (block)
      await new Promise<void>((res) =>
        signal.addEventListener('abort', () => {
          aborted = true;
          res();
        }),
      );
    return evidence;
  });
  t.after(async () => {
    await service.stop();
    db.close();
  });
  service.queue();
  await delay(20);
  assert.equal(calls, 0);
  await assert.rejects(service.find('one', 'oops', () => {}));
  service.configure('one', ['captions']);
  await until(() => calls === 1);
  service.configure('one', []);
  await until(() => aborted);
  await delay(20);
  assert.equal(service.status('one').ready, 0);
  assert.equal(calls, 1);
  block = false;
  service.configure('one', ['captions']);
  await until(() => service.status('one').ready === 1);
  assert.equal(service.status('two').ready, 0);
  await assert.rejects(service.find('two', 'oops', () => {}));
  let reads = 0;
  await assert.rejects(
    service.find('one', 'oops', () => {
      if (++reads > 1) throw Error('revoked');
    }),
    /revoked/,
  );
  assert.deepEqual(await service.find('one', 'oops', () => {}), [
    { versionId: 'one', at: 4100, reasons: [{ kind: 'caption', text: 'Oops.' }] },
  ]);
  db.exec("UPDATE caption_tracks SET cues_json='[]'");
  assert.equal(service.status('one').ready, 0);
  service.queue();
  await until(() => service.status('one').ready === 1);
  service.configure('one', []);
  assert.equal(db.prepare('SELECT 1 FROM memory_evidence').get(), undefined);
  service.configure('one', ['captions']);
  await until(() => service.status('one').ready === 1);
  db.exec("DELETE FROM personal_videos WHERE username='one'");
  assert.equal(db.prepare('SELECT 1 FROM memory_evidence').get(), undefined);
});
test('inference errors remain unavailable, only selected inputs enter the job, and retry is bounded', async (t) => {
  const db = library();
  let now = Date.now(),
    calls = 0,
    observed: unknown;
  const service = memorySearch(
    db,
    () => now,
    async (input) => {
      calls++;
      observed = input;
      throw Error('interrupted');
    },
  );
  t.after(async () => {
    await service.stop();
    db.close();
  });
  service.configure('one', ['visual']);
  await until(() => service.status('one').failed);
  assert.deepEqual(observed, { file, duration: 20000, modes: ['visual'], captions: [] });
  for (let i = 0; i < 5; i++) {
    now += 31000;
    service.queue();
    await delay(50);
  }
  assert.equal(calls, 3);
  await assert.rejects(service.find('one', 'a table', () => {}));
  service.configure('one', []);
  service.queue();
  await delay(20);
  assert.equal(calls, 3);
});
