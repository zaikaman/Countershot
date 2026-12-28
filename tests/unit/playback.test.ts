import { groupMoments } from '../../shared/moments.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Playback, type PlayerState } from '../../shared/playback.js';
import type { PlaybackAction, PlayPermission } from '../../shared/contracts.js';

class Video {
  src = '';
  seeking = false;
  readyState = 4;
  currentTime = 0;
  duration = 6;
  muted = false;
  paused = true;
  blocked = false;
  starts = 0;
  async play() {
    if (this.blocked) throw Error('Autoplay blocked');
    this.starts++;
    this.paused = false;
  }
  pause() {
    this.paused = true;
  }
  removeAttribute() {
    this.src = '';
  }
  load() {
    this.currentTime = 0;
  }
}
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
function rig() {
  const a = new Video(),
    b = new Video();
  a.duration = 20;
  const commands: PlaybackAction[] = [];
  let time = 0;
  let state: PlayerState = { phase: 'checking', elapsed: 0, wantsPlay: false };
  let wait = false;
  const replies: Array<(ok: boolean) => void> = [];
  const player = new Playback({
    a,
    b,
    url: '/cut',
    now: () => time,
    view: { startA: 6200, endA: 12000, excerptOriginA: 6000, grantAlias: 'cut', grantRevision: 2 },
    update: (next) => {
      state = next;
    },
    authorize: async (p) => {
      commands.push(p);
      const reply: PlayPermission = {
        ...p,
        validForMs: 2000,
        expiresAt: new Date(Date.now() + 2000).toISOString(),
      };
      if (wait)
        return new Promise((resolve, reject) => {
          replies.push((ok) => (ok ? resolve(reply) : reject(Error('revoked'))));
        });
      return reply;
    },
  });
  return {
    a,
    b,
    player,
    commands,
    replies,
    state: () => state,
    delay: () => {
      wait = true;
    },
    advance: (ms: number) => {
      time += ms;
      player.tick();
    },
  };
}

test('T108 staggered readiness, paused seeks, rapid supersession and stalls', async () => {
  const { a, b, player: p, commands, delay, replies } = rig();
  b.readyState = 0;
  p.open(8200, true);
  assert.equal(b.src, '');
  await settle();
  assert.equal(b.src, '/cut');
  assert.ok(a.paused && b.paused);
  b.readyState = 4;
  p.tick();
  await settle();
  assert.deepEqual(
    [a.currentTime, b.currentTime, a.muted, b.muted, a.paused, b.paused],
    [8.2, 2.2, false, true, false, false],
  );
  b.readyState = 2;
  p.stall();
  assert.ok(a.paused && b.paused);
  b.readyState = 4;
  p.tick();
  await settle();
  assert.equal(commands.at(-1)?.action, 'resume');
  p.pause();
  p.seek(0);
  await settle();
  assert.deepEqual([a.currentTime, b.currentTime, a.paused, b.paused], [6.2, 0.2, true, true]);
  p.resume();
  await settle();
  delay();
  p.seek(100);
  p.seek(900);
  assert.ok(a.paused && b.paused);
  replies[1]!(true);
  await settle();
  replies[0]!(false);
  await settle();
  assert.deepEqual([a.currentTime, b.currentTime, a.paused, b.paused], [7.1, 1.1, false, false]);
  a.seeking = b.seeking = true;
  p.seek(300);
  replies[2]!(true);
  await settle();
  a.seeking = false;
  p.tick();
  assert.ok(a.paused && b.paused);
  b.seeking = false;
  p.tick();
  await settle();
  assert.ok(!a.paused && !b.paused);
  p.dispose();
  assert.ok(a.paused && b.paused && !b.src);
});

test('T108 blocked play, currentTime fallback, exclusive end and replay', async () => {
  const { a, b, player: p, state, commands } = rig();
  a.blocked = true;
  p.open(12000, true);
  await settle();
  assert.equal(state().phase, 'blocked');
  assert.ok(a.paused && b.paused);
  a.blocked = false;
  p.resume();
  await settle();
  a.currentTime = 7;
  b.currentTime = 1;
  p.tick();
  assert.equal(state().elapsed, 800);
  a.currentTime = 12;
  p.tick();
  assert.equal(state().phase, 'ended');
  assert.ok(a.paused && b.paused);
  p.replay();
  await settle();
  assert.equal(commands.at(-1)?.action, 'replay');
  assert.equal(a.currentTime, 6.2);
  assert.equal(b.currentTime, 0.2);
  assert.equal(b.paused, false);
  p.dispose();
});

test('T108 drift requires three consecutive samples >80 ms, at most two repairs in five seconds', async () => {
  const { player: p, state, commands, b } = rig();
  p.open(7000, true);
  await settle();
  for (const delta of [81, 81, 80, 80, 80, 81, 81]) p.sample(7000, 1000 + delta);
  assert.equal(commands.length, 1);
  for (let i = 0; i < 3; i++) {
    if (i) for (let j = 0; j < 2; j++) p.sample(7000, 1081);
    p.sample(7000, 1081);
    await settle();
    assert.equal(commands.filter((c) => c.action === 'seek').length, Math.min(i + 1, 2));
  }
  assert.equal(state().phase, 'failed');
  assert.ok(b.paused && !b.src);
});

test('T108 pending buffered replay denial beats late renewal, offline attempts and disposal', async () => {
  const { a, b, player: p, state, advance, commands, delay, replies } = rig();
  p.open(7200, true);
  await settle();
  assert.equal(b.paused, false);
  p.pause();
  delay();
  advance(1000);
  p.replay();
  assert.deepEqual(
    commands.map((c) => c.action),
    ['start', 'renew', 'replay'],
  );
  replies[1]!(false);
  await settle();
  replies[0]!(true);
  await settle();
  p.resume();
  p.seek(200);
  p.replay();
  p.tick();
  assert.equal(state().phase, 'denied');
  assert.equal(commands.length, 3);
  assert.ok(!b.src && a.paused && b.paused && b.starts === 1);
  const second = rig();
  second.delay();
  second.player.open(7000, true);
  second.player.dispose();
  second.replies[0]!(true);
  await settle();
  assert.equal(second.b.starts, 0);
});

test('T108 expiration counts from request start and mismatched cut duration fails closed', async () => {
  const f = rig();
  f.delay();
  f.player.open(7000, true);
  f.advance(1500);
  f.replies[0]!(true);
  await settle();
  f.advance(500);
  assert.equal(f.state().phase, 'denied');
  assert.ok(!f.b.src && f.b.paused);
  const g = rig();
  g.b.duration = 6.1;
  g.player.open(7000, true);
  await settle();
  assert.equal(g.state().phase, 'failed');
  assert.equal(g.b.starts, 0);
});

test('T108 native control attempts cannot resume a paused player or bypass a pending check', async () => {
  const f = rig();
  f.player.open(7200);
  await settle();
  f.b.paused = false;
  f.player.nativePlay();
  assert.ok(f.a.paused && f.b.paused);
  f.delay();
  f.player.resume();
  f.player.pause();
  f.replies[0]!(true);
  await settle();
  assert.equal(f.state().phase, 'paused');
  assert.equal(f.b.starts, 0);
  f.player.dispose();
});

test('group playback uses each cut origin and the intersection of their approved intervals', async () => {
  const a = new Video(),
    b = new Video(),
    c = new Video();
  a.duration = 20;
  c.duration = 4;
  c.readyState = 0;
  const commands: PlaybackAction[] = [];
  const authorize = async (p: PlaybackAction) => {
    commands.push(p);
    return { ...p, validForMs: 2000, expiresAt: new Date(Date.now() + 2000).toISOString() };
  };
  let phase = '';
  const player = new Playback({
    a,
    b,
    authorize,
    url: '/first',
    view: { startA: 6200, endA: 12000, excerptOriginA: 6000, grantAlias: 'first', grantRevision: 1 },
    others: [
      {
        b: c,
        authorize,
        url: '/second',
        view: { startA: 7500, endA: 11000, excerptOriginA: 7000, grantAlias: 'second', grantRevision: 4 },
      },
    ],
    update: (s) => {
      phase = s.phase;
    },
    now: () => 0,
  });
  player.open(7000, true);
  await settle();
  assert.equal(phase, 'aligning');
  assert.ok(a.paused && b.paused && c.paused);
  assert.notEqual(commands[0]!.playId, commands[1]!.playId);
  c.readyState = 4;
  player.tick();
  await settle();
  assert.deepEqual([a.currentTime, b.currentTime, c.currentTime], [7.5, 1.5, 0.5]);
  assert.ok(!a.paused && !b.paused && !c.paused && b.muted && c.muted);
  player.seek(1200);
  await settle();
  assert.deepEqual([a.currentTime, b.currentTime, c.currentTime], [8.7, 2.7, 1.7]);
  for (let i = 0; i < 3; i++) {
    player.sample(8700, 2700, 0);
    player.sample(8700, 1900, 1);
  }
  await settle();
  assert.equal(commands.filter((p) => p.action === 'seek').length, 4);
  c.currentTime = 3.99;
  player.tick();
  assert.equal(phase, 'ended');
  assert.ok(a.paused && b.paused && c.paused);
  assert.deepEqual([a.currentTime, b.currentTime, c.currentTime], [10.999, 4.999, 3.999]);
  player.dispose();
});

test('a missing renewal for any angle stops playback and clears every buffered shared source', async () => {
  const a = new Video(),
    b = new Video(),
    c = new Video();
  a.duration = 20;
  let now = 0;
  let phase = '';
  const authorize = async (p: PlaybackAction) => {
    if (p.action === 'renew' && p.grantAlias === 'second') throw Error('revoked');
    return { ...p, validForMs: 2000, expiresAt: new Date(Date.now() + 2000).toISOString() };
  };
  const view = { startA: 6200, endA: 12000, excerptOriginA: 6000, grantAlias: 'first', grantRevision: 2 };
  const player = new Playback({
    a,
    b,
    authorize,
    url: '/one',
    view,
    others: [{ b: c, authorize, url: '/two', view: { ...view, grantAlias: 'second' } }],
    update: (s) => {
      phase = s.phase;
    },
    now: () => now,
  });
  player.open(7000, true);
  await settle();
  assert.equal(phase, 'playing');
  now = 1001;
  player.tick();
  await settle();
  assert.equal(phase, 'denied');
  assert.ok(a.paused && b.paused && c.paused && !b.src && !c.src);
});

test('moment threads follow the exact original instant across separate sends and trimmed replies', () => {
  const first = {
    sourceVersionId: 'v1',
    selectedMs: 4300,
    updatedAt: '2026-12-27',
    startMs: 100,
    friend: 'Alex',
  };
  const second = { ...first, updatedAt: '2026-12-28', startMs: 800, friend: 'Sam' };
  const next = { ...first, selectedMs: 4301 };
  const other = { ...first, sourceVersionId: 'v2' };
  const groups = groupMoments([first, next, other, second]);
  assert.deepEqual([...groups.values()], [[second, first], [next], [other]]);
});
