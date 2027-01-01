import { groupMoments } from '../../shared/moments.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Playback, type PlaybackStop, type PlayerState } from '../../shared/playback.js';
import type { PlaybackAction, PlayPermission } from '../../shared/contracts.js';

class Video {
  src = '';
  playbackRate = 1;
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
function rig(retryInitialAlignment = false, followAudioClock = false, sample = false) {
  const a = new Video(),
    b = new Video();
  a.duration = 20;
  const commands: PlaybackAction[] = [];
  const stops: PlaybackStop[] = [];
  let time = 0;
  let state: PlayerState = { phase: 'checking', elapsed: 0, wantsPlay: false };
  let wait = false;
  const replies: Array<(ok: boolean) => void> = [];
  const player = new Playback({
    a,
    b,
    url: '/cut',
    retryInitialAlignment,
    ...(sample ? { ownOriginalMs: 6000, retryUnansweredStart: true } : {}),
    followAudioClock,
    now: () => time,
    view: { startA: 6200, endA: 12000, excerptOriginA: 6000, grantAlias: 'cut', grantRevision: 2 },
    update: (next, stop) => {
      if (stop) stops.push(stop);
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
    stops,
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

test('a hidden sample can replace one unanswered start, never a refused or closed play', async () => {
  for (const outcome of ['timeout', 'refused', 'closed', 'offline', 'recovered', 'cut']) {
    const f = rig(true, false, outcome !== 'cut');
    f.delay();
    f.player.open(8200, false);
    f.advance(1999);
    assert.equal(f.commands.length, 1);
    if (outcome === 'refused') f.replies[0]!(false);
    if (outcome === 'closed') f.player.dispose();
    if (outcome === 'offline') f.player.deny();
    await settle();
    f.advance(1);
    f.replies[0]!(true);
    await settle();
    assert.equal(f.b.src, '');
    assert.ok(f.a.paused && f.b.paused);
    if (outcome === 'timeout' || outcome === 'recovered') {
      assert.deepEqual(f.commands.map(c => c.action), ['start', 'start']);
      assert.notEqual(f.commands[0]!.playId, f.commands[1]!.playId);
      if (outcome === 'timeout') f.advance(2000);
      f.replies[1]!(true);
      await settle();
      assert.equal(f.commands.length, 2);
      assert.equal(f.state().phase, outcome === 'timeout' ? 'denied' : 'paused');
      assert.equal(f.b.src, outcome === 'timeout' ? '' : '/cut');
    } else {
      assert.equal(f.commands.length, 1);
      if (outcome !== 'closed') assert.equal(f.state().phase, 'denied');
    }
  }
});

test('cold first renewal discards the cut and retries once with a fresh permission', async () => {
  for (const outcome of ['late', 'recovered', 'denied', 'closed', 'ready']) {
    const f = rig(true);
    f.b.readyState = outcome === 'ready' ? 4 : 0;
    f.player.open(8200, false);
    await settle();
    f.delay();
    f.advance(1000);
    if (outcome === 'denied') f.replies[0]!(false);
    if (outcome === 'closed') f.player.dispose();
    await settle();
    f.advance(1000);
    assert.ok(!f.b.src && f.a.paused && f.b.paused);
    if (['denied', 'closed', 'ready'].includes(outcome)) {
      assert.equal(f.commands.length, 2);
      if (outcome !== 'closed') assert.equal(f.state().phase, 'denied');
      continue;
    }
    assert.deepEqual(f.commands.map(c => c.action), ['start', 'renew', 'start']);
    assert.notEqual(f.commands[0]!.playId, f.commands[2]!.playId);
    f.replies[0]!(true);
    await settle();
    assert.equal(f.b.src, '');
    f.replies[1]!(true);
    await settle();
    if (outcome === 'recovered') {
      f.b.readyState = 4;
      f.player.tick();
      assert.equal(f.state().phase, 'paused');
      assert.equal(f.b.currentTime, 2.2);
    } else {
      f.advance(1000);
      f.advance(1000);
      assert.equal(f.commands.length, 4);
      assert.equal(f.state().phase, 'denied');
      assert.equal(f.b.src, '');
    }
  }
});

test('T108 renewing access cannot keep a missing or stalled decoder open forever', async () => {
  for (const mode of ['initial', 'mid-play', 'pending play', 'missed renewal', 'dispose', 'slow']) {
    const f = rig(true);
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => { finish = resolve; });
    if (mode === 'pending play') f.b.play = () => pending;
    else if (mode !== 'mid-play') f.b.readyState = 0;
    f.player.open(8200, true);
    await settle();
    if (mode === 'mid-play') {
      assert.equal(f.state().phase, 'playing');
      f.b.readyState = 2;
      f.player.stall();
    }
    for (let n = 1; n <= 11; n++) {
      if (mode === 'missed renewal' && n === 11) f.delay();
      f.advance(1000);
      await settle();
      assert.equal(f.state().phase, 'aligning');
    }
    assert.equal(f.commands.length, 12);
    if (mode === 'slow') f.b.readyState = 4;
    f.advance(999);
    await settle();
    assert.equal(f.stops.length, 0);
    if (mode === 'dispose') f.player.dispose();
    f.advance(1);
    finish();
    f.replies[0]?.(true);
    await settle();
    if (mode === 'slow') {
      assert.equal(f.state().phase, 'playing');
      assert.equal(f.stops.length, 0);
      continue;
    }
    assert.ok(f.a.paused && f.b.paused && !f.b.src);
    assert.equal(f.commands.length, 12);
    if (mode === 'dispose') {
      assert.equal(f.stops.length, 0);
      continue;
    }
    assert.equal(f.state().phase, mode === 'missed renewal' ? 'denied' : 'failed');
    assert.deepEqual(f.stops, [{
      cause: mode === 'missed renewal' ? 'deadline' : 'buffering',
      phase: 'aligning', action: 'renew', sinceRequestMs: 1000,
    }]);
    f.b.readyState = 4;
    f.player.tick();
    assert.equal(f.b.src, '');
    f.player.open(8200);
    f.replies[1]?.(true);
    await settle();
    assert.equal(f.commands.at(-1)?.action, 'start');
    assert.notEqual(f.commands.at(-1)?.playId, f.commands[0]!.playId);
    assert.equal(f.state().phase, 'paused');
  }
});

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

test('T108 muted cameras wait for the first advancing audio tick and respect interrupted starts', async () => {
  for (const action of ['play', 'pause', 'deny', 'expire', 'end', 'blocked', 'muted', 'slow']) {
    const { a, b, player, state, advance } = rig(false, true);
    a.blocked = action === 'blocked';
    a.muted = action === 'muted';
    player.open(7000, true);
    await settle();
    if (action === 'muted') {
      assert.equal(b.starts, 1);
    } else {
      // The handset reported 190 ms on the silent camera while audio was still at zero.
      advance(190);
      assert.equal(b.starts, 0);
      if (action === 'pause') player.pause();
      if (action === 'deny') player.deny();
      if (action === 'expire') advance(2000);
      if (action === 'slow') advance(170);
      a.currentTime = action === 'end' ? 11.999 : 7.009;
      advance(10);
      await settle();
      if (action === 'play' || action === 'slow') {
        assert.equal(state().phase, 'playing');
        assert.equal(b.starts, 1);
        assert.equal(b.playbackRate, 1);
      } else {
        assert.equal(b.starts, 0);
        assert.ok(a.paused && b.paused);
        if (action === 'expire' || action === 'deny') assert.equal(b.src, '');
      }
    }
    player.dispose();
  }
});

test('T108 mobile startup skew converges without restarting either decoder or interrupting audio', async () => {
  for (const gap of [-180, 180]) {
    const { a, b, player, advance, state, commands } = rig();
    player.open(7000, true);
    await settle();
    a.currentTime = 7.3;
    b.currentTime = 1.3 - gap / 1000;
    for (let i = 0; i < 2; i++) player.sample(7300, 1300 - gap);
    assert.equal(b.playbackRate, 1);
    player.sample(7300, 1300 - gap);
    assert.equal(b.playbackRate, gap > 0 ? 1.5 : 0.5);
    for (let i = 0; i < 12; i++) {
      a.currentTime += 0.04;
      b.currentTime += 0.04 * b.playbackRate;
      advance(40);
      player.sample(a.currentTime * 1000, b.currentTime * 1000);
    }
    assert.ok(Math.abs(a.currentTime - 6 - b.currentTime) <= 0.016);
    assert.deepEqual([a.playbackRate, b.playbackRate, a.starts, b.starts], [1, 1, 1, 1]);
    assert.deepEqual([a.muted, b.muted], [false, true]);
    assert.equal(state().phase, 'playing');
    assert.deepEqual(commands.map((c) => c.action), ['start']);
    player.dispose();
  }
});

test('T108 a decoder that stalls on rate changes settles without another restart', async () => {
  for (const gap of [-180, 180]) {
    const { a, b, player, advance, state } = rig();
    player.open(7000, true);
    await settle();
    b.currentTime = 1 - gap / 1000;
    for (let i = 0; i < 3; i++) player.sample(7000, 1000 - gap);
    let rate = 1;
    let stalled = 0;
    for (let i = 0; i < 75; i++) {
      if (b.playbackRate !== rate) {
        rate = b.playbackRate;
        stalled = 100;
      }
      a.currentTime += 0.02;
      if (stalled) stalled -= 20;
      else b.currentTime += 0.02 * rate;
      advance(20);
    }
    assert.ok(Math.abs(a.currentTime - 6 - b.currentTime) < 0.02);
    assert.equal(b.playbackRate, 1);
    assert.equal(state().phase, 'playing');
    player.dispose();
  }
});

test('T108 a rate correction cannot outlive pause, seek, denial, expiry or the end of the cut', async () => {
  for (const action of ['pause', 'seek', 'deny', 'expire', 'end']) {
    const { a, b, player, advance, state } = rig();
    player.open(7000, true);
    await settle();
    b.currentTime = 1.2;
    for (let i = 0; i < 3; i++) player.sample(7000, 1200);
    assert.equal(b.playbackRate, 0.5);
    if (action === 'pause') player.pause();
    if (action === 'seek') player.seek(300);
    if (action === 'deny') player.deny();
    if (action === 'expire') advance(2000);
    if (action === 'end') {
      b.currentTime = 5.99;
      player.tick();
      assert.equal(state().phase, 'ended');
    }
    assert.equal(b.playbackRate, 1);
    assert.ok(a.paused && b.paused);
    if (action === 'expire' || action === 'deny') assert.equal(b.src, '');
    player.dispose();
  }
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

test('a slow tunnel starts renewal early but never extends the original cutoff', async () => {
  for (const arrives of [true, false]) {
    const f = rig();
    f.delay();
    f.player.open(7200, true);
    f.advance(690);
    f.replies[0]!(true);
    await settle();
    f.advance(30);
    assert.deepEqual(f.commands.map(c => c.action), ['start', 'renew']);
    // The measured 1,167 ms response would miss a request started at 1 s.
    f.advance(1167);
    if (!arrives) f.advance(113);
    f.replies[1]!(true);
    await settle();
    assert.equal(f.state().phase, arrives ? 'playing' : 'denied');
    if (!arrives) assert.ok(f.a.paused && f.b.paused && !f.b.src);
  }
});

test('a replay with 1045 ms left keeps an early renewal in flight and needs a separate approval', async () => {
  for (const outcome of ['granted', 'revoked', 'expired', 'replay expired']) {
    const f = rig();
    f.delay();
    f.player.open(7200, true);
    f.advance(703);
    f.replies[0]!(true);
    await settle();
    f.advance(1);
    f.advance(251);
    f.player.replay();
    assert.deepEqual(f.commands.map(c => c.action), ['start', 'renew']);
    assert.ok(f.a.paused && f.b.paused);
    f.advance(outcome === 'expired' ? 1045 : 449);
    f.replies[1]!(outcome !== 'revoked');
    await settle();
    if (outcome === 'granted' || outcome === 'replay expired') {
      assert.deepEqual(f.commands.map(c => c.action), ['start', 'renew', 'replay']);
      assert.equal(f.state().phase, 'checking');
      f.advance(outcome === 'granted' ? 1100 : 1300);
      assert.ok(f.a.paused && f.b.paused);
      f.replies[2]!(true);
      await settle();
    } else assert.equal(f.commands.length, 2);
    if (outcome === 'granted') {
      assert.equal(f.state().phase, 'playing');
      assert.equal(f.a.currentTime, 6.2);
    } else {
      assert.equal(f.state().phase, 'denied');
      assert.equal(f.b.src, '');
    }
  }
});

test('T108 slow renewal and replay must each succeed without extending an expired lease', async () => {
  for (const outcome of ['ok', 'renew denied', 'replay denied', 'timeout', 'disposed']) {
    const f = rig();
    f.player.open(7200, true);
    await settle();
    f.a.currentTime = 11.999;
    f.player.tick();
    assert.equal(f.state().phase, 'ended');
    f.delay();
    f.advance(1010);
    f.advance(400);
    f.player.replay();
    f.player.replay();
    assert.equal(f.state().phase, 'checking');
    assert.equal(f.commands.length, 2);
    if (outcome === 'disposed') f.player.dispose();
    f.advance(outcome === 'timeout' ? 600 : 350);
    f.replies[0]!(outcome !== 'renew denied');
    await settle();
    assert.ok(f.a.paused && f.b.paused);
    if (outcome === 'ok' || outcome === 'replay denied') {
      assert.equal(f.commands.at(-1)!.action, 'replay');
      f.advance(750);
      assert.equal(f.state().phase, 'checking');
      f.replies[1]!(outcome === 'ok');
      await settle();
    } else assert.equal(f.commands.length, 2);
    if (outcome === 'ok') {
      assert.equal(f.state().phase, 'playing');
      assert.equal(f.a.currentTime, 6.2);
    } else {
      if (outcome !== 'disposed') assert.equal(f.state().phase, 'denied');
      assert.ok(!f.b.src && f.a.paused && f.b.paused);
    }
  }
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
