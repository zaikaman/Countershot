import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankMemories, type Evidence } from '../../server/memory-rank.js';

const vector = (x: number, y: number) => Buffer.from([x, y]).toString('base64');
const query = { words: vector(100, 0), visual: vector(100, 0) };
const rank = (question: string, rows: Evidence[]) =>
  rankMemories(question, query, [{ versionId: 'recording', rows }]);

test('generic groups do not hide sound captions or erase specific qualifiers and visual subjects', () => {
  const cue: Evidence = { kind: 'caption', text: '[Laughter]', at: 1140, embedding: vector(15, 100) };
  const applause = { ...cue, text: '[Applause]' };
  assert.equal(rank('people chuckling together', [cue])[0]?.at, cue.at);
  assert.equal(rank('a group of people clapping', [applause])[0]?.at, applause.at);
  assert.deepEqual(rank('people applauding together', [cue]), []);
  assert.deepEqual(rank('people laughing outside a school', [cue]), []);
  assert.deepEqual(rank('friends giggling on stage', [cue]), []);
  assert.equal(rank('people', [{ ...cue, text: 'People enter' }])[0]?.at, cue.at);
});

test('nearby dialogue can resolve a detail without combining recordings or admitting weak lines', () => {
  const prompt = 'someone talking about a bicycle wheel';
  const subject: Evidence = { kind: 'caption', text: 'My bicycle.', at: 1000, embedding: vector(88, 100) };
  const detail: Evidence = { kind: 'speech', text: 'The wheel came off.', at: 7000, embedding: vector(55, 100) };
  assert.equal(rank(prompt, [detail, subject])[0]?.at, detail.at);
  const direct = { ...subject, text: 'My bicycle wheel.', at: 14000 };
  assert.equal(rank(prompt, [detail, subject, direct])[0]?.at, direct.at);
  assert.equal(rank(prompt, [subject, { ...detail, at: 7001 }])[0]?.at, subject.at);
  assert.equal(rank(prompt, [subject, { ...detail, text: 'It came off.' }])[0]?.at, subject.at);
  assert.equal(rank(prompt, [subject, { ...detail, embedding: vector(1, 100) }]).length, 1);
  assert.equal(rank(prompt, [{ ...subject, text: '[bicycle]' }, detail])[0]?.at, subject.at);
  const split = rankMemories(prompt, query, [
    { versionId: 'a', rows: [subject] },
    { versionId: 'b', rows: [detail] },
  ]);
  assert.equal(split[0]?.versionId, 'a');
});

test('a repeated reference sound cannot stand in for the event before or after it', () => {
  const laughter = (at: number): Evidence => ({
    at, text: '[laughter]', kind: 'caption', embedding: vector(38, 100),
  });
  const rows = [laughter(2000), laughter(3500)];
  const library = [{ versionId: 'recording', rows }];
  for (const direction of ['before', 'after'] as const) {
    const request = { ...query, reference: { direction, words: vector(0, 100) } };
    assert.deepEqual(rankMemories('confetti ' + direction + ' laughter', request, library), []);
    const target = { ...laughter(2800), text: 'confetti', embedding: query.words };
    const hits = rankMemories('confetti ' + direction + ' laughter', request, [
      { versionId: 'recording', rows: [...rows, target] },
    ]);
    assert.equal(hits.length, 1);
    assert.equal(hits[0]?.at, target.at);
    assert.equal(hits[0]?.reference?.at, direction === 'before' ? 3500 : 2000);
  }
});

test('two distinct sound windows and a nearby caption can support a paraphrase together', () => {
  const cue: Evidence = { kind: 'caption', text: '[Laughter]', at: 2000, embedding: vector(34, 100) };
  const first: Evidence = {
    kind: 'sound',
    text: 'Chuckle',
    confidence: 0.24,
    at: 1500,
    embedding: vector(48, 100),
  };
  const second: Evidence = { ...first, at: 2400, text: 'Laughter' };
  const search = (tag: Evidence) => rank('friends giggling on stage', [cue, first, tag]);
  assert.deepEqual(search({ ...second, at: first.at }), []);
  assert.deepEqual(search({ ...second, at: 5000 }), []);
  assert.deepEqual(search({ ...second, confidence: 0.01 }), []);
  assert.deepEqual(search({ ...second, text: 'Singing' }), []);
  const frames = Array.from(
    { length: 10 },
    (_, i): Evidence => ({
      kind: 'visual',
      text: '',
      at: i * 500,
      embedding: vector(i >= 3 && i <= 5 ? 26 : 16, 100),
    }),
  );
  const uncaptioned = (tag: Evidence) => rank('friends giggling on stage', [first, tag, ...frames]);
  assert.deepEqual(uncaptioned({ ...second, at: first.at }), []);
  assert.deepEqual(uncaptioned({ ...second, at: 4800 }), []);
  assert.deepEqual(new Set(uncaptioned(second)[0]?.reasons.map((r) => r.kind)), new Set(['sound', 'visual']));
  const hits = search(second);
  assert.equal(hits.length, 1);
  assert.deepEqual(new Set(hits[0]?.reasons.map((r) => r.kind)), new Set(['caption', 'sound']));
});

test('a short visual change needs an adjacent frame and cannot answer a sound request alone', () => {
  const frames = Array.from(
    { length: 12 },
    (_, i): Evidence => ({
      kind: 'visual',
      text: '',
      at: 500 * i,
      embedding: vector(i === 5 ? 26 : 16, 100),
    }),
  );
  const prompt = 'someone waving';
  assert.deepEqual(rank(prompt, frames), []);
  frames[6]!.embedding = vector(25, 100);
  assert.equal(rank(prompt, frames)[0]?.at, 2500);
  assert.deepEqual(rank('someone clapping', frames), []);
  assert.deepEqual(
    rank(
      prompt,
      frames.map((r) => ({ ...r, at: r.at * 4 })),
    ),
    [],
  );
  assert.deepEqual(
    rank(
      prompt,
      frames.map((r) => ({ ...r, embedding: vector(26, 100) })),
    ),
    [],
  );
});
