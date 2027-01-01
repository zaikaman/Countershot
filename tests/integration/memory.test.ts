import { test } from 'node:test';
import { speechDrafts } from '../../server/integrations/deepgram.js';
import { adapterOrigin } from '../../server/integrations/speech-transport.js';
import { speechCues } from '../../server/media/captions.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { rankMemories } from '../../server/memory-rank.js';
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
  const service = memorySearch(db, Date.now, async body => 'question' in (body as object) ? reply :
    [...evidence, { at: 100, kind: 'visual', text: '', embedding: visual }]);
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
    return [{ at: 100, kind: 'visual', text: '', embedding: Buffer.alloc(512, 1).toString('base64') }];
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

test('a paraphrase requires evidence, a missing cue stays absent and withdrawal cancels a late answer', async t => {
  const db = library();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let blocked = false;
  let signal: AbortSignal | undefined;
  const service = memorySearch(db, Date.now, async (input, abort) => {
    if (!('question' in (input as object))) return [
      { ...evidence[0]!, kind: 'sound', text: 'Laughter', confidence: 0.93 },
    ];
    if (blocked) {
      signal = abort;
      await gate;
    }
    return { words: Buffer.alloc(384, 255).toString('base64'), visual: null };
  });
  t.after(async () => { release(); await service.stop(); db.close(); });
  service.configure('one', ['sound']);
  await until(() => service.status('one').ready === 1);
  const ask = () => service.find('one', 'When did everyone chuckle?', () => {});
  assert.equal((await ask())[0]?.at, 4100);
  assert.deepEqual(await service.find('one', 'a truck horn', () => {}), []);
  blocked = true;
  const late = assert.rejects(ask(), /changed/);
  await until(() => !!signal);
  service.configure('one', []);
  assert.equal(signal!.aborted, true);
  release();
  await late;
  assert.equal(db.prepare('SELECT 1 FROM memory_evidence').get(), undefined);
});

test('invalid confidence and incomplete visual inference cannot publish an index', async t => {
  const db = library();
  const service = memorySearch(db, Date.now, async body =>
    (body as { modes: string[] }).modes.includes('visual') ? [] : [
      { ...evidence[0]!, kind: 'sound', text: 'Laughter', confidence: 3 },
    ]);
  t.after(async () => { await service.stop(); db.close(); });
  for (const modes of [['sound'], ['visual']]) {
    service.configure('one', modes);
    await until(() => service.status('one').failed || service.status('one').ready > 0);
    assert.equal(service.status('one').ready, 0);
    assert.equal(service.status('one').failed, true);
  }
});

test('a sound question needs more than a visually similar room', () => {
  const visual = Buffer.alloc(512, 1).toString('base64');
  const rows = [0, 500].map(at => ({ at, kind: 'visual' as const, text: '', embedding: visual }));
  const ask = (prompt: string) => rankMemories(prompt, { words, visual }, [{ versionId: 'v', rows }]);
  assert.equal(ask('a doorbell on the wall').length, 1);
  assert.deepEqual(ask('a ringing doorbell'), []);
  assert.deepEqual(ask('a dog barking'), []);
  assert.deepEqual(ask('Who mentioned the doorbell?'), []);
});

test('a lost collection permission stops in-flight indexing without starving other owners', async t => {
  const db = library();
  let permitted = true;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let calls = 0;
  let active: AbortSignal | undefined;
  const service = memorySearch(db, Date.now, async (_, signal) => {
    active = signal;
    calls++;
    await gate;
    return evidence;
  }, undefined, user => user === 'two' || permitted);
  t.after(async () => { release(); await service.stop(); db.close(); });
  service.configure('one', ['captions']);
  await until(() => calls === 1);
  permitted = false;
  service.configure('two', ['captions']);
  assert.equal(active?.aborted, true);
  release();
  await until(() => service.status('two').ready === 1);
  assert.equal(service.status('one').paused, true);
  assert.equal(service.status('one').ready, 0);
  permitted = true;
  service.queue();
  await until(() => service.status('one').ready === 1);
  permitted = false;
  await assert.rejects(service.find('one', 'oops', () => {}), /changed/);
  assert.equal(calls, 3);
});

test('unrelated frames far apart or at one instant cannot support a visual result', () => {
  const visual = Buffer.alloc(512, 1).toString('base64');
  for (const gap of [0, 12000]) {
    const rows = [0, gap].map(at => ({ at, kind: 'visual' as const, text: '', embedding: visual }));
    assert.deepEqual(rankMemories('people holding a sign', { words, visual }, [{ versionId: 'v', rows }]), []);
  }
});

test('a constant backdrop can suggest a scene but cannot locate an action', () => {
  const visual = Buffer.alloc(512, 1).toString('base64');
  const rows = Array.from({ length: 12 }, (_, i) => ({
    at: 500 * i, kind: 'visual' as const, text: '', embedding: visual,
  }));
  const ask = (prompt: string) => rankMemories(prompt, { words, visual }, [{ versionId: 'v', rows }]);
  assert.equal(ask('a whiteboard by the door').length, 1);
  assert.deepEqual(ask('When did someone draw on the whiteboard?'), []);
  assert.deepEqual(ask('someone walking through a door'), []);
  for (const [i, row] of rows.entries())
    if (i < 4 || i > 6) row.embedding = Buffer.alloc(512, 255).toString('base64');
  assert.equal(ask('someone walking through a door').length, 1);
});

test('only current owner consent sends mono PCM, publishes searchable timed drafts and erases them', async (t) => {
  const db = library();
  db.exec('ALTER TABLE personal_videos ADD COLUMN revision INTEGER DEFAULT 1');
  const authored = JSON.stringify([{ startMs: 1000, endMs: 2000, text: 'Authored caption' }]);
  db.prepare('UPDATE caption_tracks SET cues_json=?').run(authored);
  let permitted = true;
  let calls = 0,
    aborted = false;
  const speech = speechDrafts(
    db,
    {
      seconds: 80,
      key: 'unit',
      send: async (url, init) => {
        calls++;
        const target = new URL(String(url));
        assert.equal(target.searchParams.get('language'), 'es');
        assert.equal(target.searchParams.get('mip_opt_out'), 'true');
        assert.equal(target.searchParams.get('channels'), '1');
        assert.ok(!target.href.includes('room-01'));
        assert.ok(init!.body instanceof Uint8Array && init!.body.byteLength <= 20000 * 32);
        assert.doesNotMatch(Buffer.from(init!.body).toString('utf8'), /Authored caption|alegría/);
        if (calls === 1) return new Response('', { status: 429 });
        if (calls === 3)
          await new Promise<void>((resolve) =>
            init!.signal!.addEventListener('abort', () => {
              aborted = true;
              resolve();
            }),
          );
        return Response.json({
          results: {
            channels: [
              {
                alternatives: [
                  {
                    transcript: 'Qué alegría',
                    words: [
                      { start: 1, end: 1.1, word: 'qué', punctuated_word: '¡Qué' },
                      { start: 1.1, end: 1.5, word: 'alegría', punctuated_word: 'alegría!' },
                    ],
                  },
                ],
              },
            ],
          },
        });
      },
    },
    () => permitted,
  );
  t.after(() => db.close());
  const act = (revision: string, user = 'one') => speech.analyze(user, 'one', revision, 'es', () => {});
  await assert.rejects(act('', 'two'));
  assert.equal(calls, 0);
  await assert.rejects(act(''), /unavailable/);
  assert.throws(() => speech.read('one', 'one', '', 'hola'));
  const revision = () => speech.status('one')!.items[0]!.revision;
  const failed = revision();
  await act(revision());
  assert.throws(() => speech.read('one', 'one', failed, 'alegría'), /changed/);
  permitted = false;
  assert.throws(() => speech.read('one', 'one', revision(), 'alegría'), /changed/);
  permitted = true;
  assert.throws(() => speech.read('two', 'one', revision(), 'hola'));
  const result = speech.read('one', 'one', revision(), 'QUE alegria');
  assert.deepEqual(result.hits, [1000]);
  assert.equal(result.cues[0]!.endMs, 1500);
  assert.deepEqual(speech.read('one', 'one', revision(), 'alegría').hits, [1100]);
  const ready = revision();
  speech.remove('one', 'one', ready);
  assert.throws(() => speech.read('one', 'one', ready, 'alegría'), /changed/);
  assert.throws(() => speech.read('one', 'one', revision(), 'hola'));
  await assert.rejects(act(''));
  const pending = act(revision());
  await until(() => calls === 3);
  speech.remove('one', 'one', revision());
  await assert.rejects(pending);
  assert.ok(aborted);
  assert.equal(db.prepare('SELECT cues_json FROM caption_tracks').get()!.cues_json, authored);
  assert.equal(db.prepare('SELECT words FROM private_speech').get()!.words, null);
  await act(revision());
  const lost = revision();
  db.exec("UPDATE personal_videos SET username='two' WHERE version_id='one'");
  for (const owner of ['one', 'two']) {
    assert.deepEqual(speech.status(owner).items, []);
    assert.throws(() => speech.read(owner, 'one', lost, 'alegría'), /changed/);
  }
  assert.equal(db.prepare('SELECT cues_json FROM caption_tracks').get()!.cues_json, authored);
  db.exec('DELETE FROM personal_videos');
  assert.equal(db.prepare('SELECT count(*) n FROM private_speech').get()!.n, 0);
});

test('private route keeps reservations, rejects late or invalid words and never tries direct', async t => {
  const db = library();
  const ids = new Set<string>();
  let calls = 0;
  const speech = speechDrafts(db, {
    transport: 'sprite', origin: adapterOrigin, signingKey: 'f'.repeat(64), token: 'proxy', seconds: 80,
    send: async (url, init) => {
      calls++;
      assert.equal(url, adapterOrigin + '/speech');
      assert.equal(db.prepare('SELECT seconds FROM speech_usage').get()!.seconds, calls * 20);
      const headers = new Headers(init!.headers);
      assert.equal(headers.get('x-speech-language'), 'fr');
      ids.add(headers.get('x-speech-operation')!);
      assert.doesNotMatch(JSON.stringify([...headers]), /room-01|one|fixtures|bonjour/);
      if (calls === 1) throw Error('lost response');
      if (calls === 3) await new Promise<void>(resolve => init!.signal!.addEventListener('abort', () => resolve()));
      return Response.json({ results: { channels: [{ alternatives: [{
        transcript: 'bonjour', words: [{ word: 'bonjour', start: 1, end: calls === 2 ? 21 : 2 }],
      }] }] } });
    },
  }, () => true);
  t.after(async () => { await speech.stop(); db.close(); });
  const revision = () => speech.status('one').items[0]?.revision ?? '';
  const act = () => speech.analyze('one', 'one', revision(), 'fr', () => {});
  await assert.rejects(act(), /unavailable/);
  assert.equal(calls, 1);
  await assert.rejects(act(), /complete timed draft/);
  const pending = assert.rejects(act());
  await until(() => calls === 3);
  speech.remove('one', 'one', revision());
  await pending;
  assert.equal(db.prepare('SELECT words FROM private_speech').get()!.words, null);
  await act();
  assert.deepEqual(speech.read('one', 'one', revision(), 'bonjour').hits, [1000]);
  speech.remove('one', 'one', revision());
  await assert.rejects(act(), /unavailable/);
  assert.equal(calls, 4);
  assert.equal(ids.size, 4);
});

test('configured local speech still finds a mark without a cloud draft', async t => {
  const db = library();
  const service = memorySearch(db, Date.now, async input => {
    if ('question' in (input as object)) return { words, visual: null };
    assert.deepEqual(input, { file, duration: 20000, modes: ['speech'], captions: [] });
    return [{ ...evidence[0]!, kind: 'speech' }];
  }, undefined, () => true, speechDrafts(db, undefined, () => true));
  t.after(async () => { await service.stop(); db.close(); });
  service.configure('one', ['speech']);
  await until(() => service.status('one').ready === 1);
  assert.deepEqual(service.status('one').speech, { enabled: false, items: [] });
  assert.deepEqual(await service.find('one', 'oops', () => {}), [
    { versionId: 'one', at: 4100, reasons: [{ kind: 'speech', text: 'Oops.' }] },
  ]);
});
test('word timing is complete, plain and bounded even for dense speech', () => {
  const many = Array.from({ length: 401 }, (_, i) => ({
    startMs: i * 100,
    endMs: i * 100 + 100,
    text: 'mot',
  }));
  assert.equal(
    speechCues(many, 40100)
      .map((c) => c.text)
      .join(' ')
      .split(' ').length,
    401,
  );
  for (const text of ['<script>', 'x'.repeat(241), ''])
    assert.throws(() => speechCues([{ ...many[0]!, text }], 40100));
  assert.throws(() =>
    speechCues(
      many.map((w) => ({ ...w, text: 'x'.repeat(130) })),
      40100,
    ),
  );
  assert.throws(() => speechCues(many, 40090));
});

test('malformed words never publish, failed sends consume the cap and replacement erases consent', async (t) => {
  const db = library();
  let calls = 0;
  const speech = speechDrafts(
    db,
    {
      key: 'unit',
      seconds: 20,
      send: async () => {
        calls++;
        return Response.json({
          results: {
            channels: [
              {
                alternatives: [
                  { transcript: 'bonjour monde', words: [{ word: 'bonjour', start: 1, end: 1.4 }] },
                ],
              },
            ],
          },
        });
      },
    },
    () => true,
  );
  t.after(() => db.close());
  await assert.rejects(
    speech.analyze('one', 'one', '', 'fr', () => {}),
    /complete timed draft/,
  );
  const first = speech.status('one').items[0]!;
  assert.equal(first.state, 'failed');
  assert.throws(() => speech.read('one', 'one', first.revision, 'bonjour'));
  await assert.rejects(
    speech.analyze('one', 'one', first.revision, 'fr', () => {}),
    /unavailable/,
  );
  assert.equal(calls, 1);
  db.exec("UPDATE personal_videos SET metadata=json_set(metadata,'$.durationMs',18000) WHERE username='one'");
  assert.deepEqual(speech.status('one').items, []);
});
