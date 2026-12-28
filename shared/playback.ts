import type { PlaybackAction, PlayPermission } from './contracts.js';
import { entryTime, type WindowBounds } from './placement.js';

export interface MediaClock {
  currentTime: number;
  duration: number;
  readyState: number;
  seeking: boolean;
  muted: boolean;
  src: string;
  play(): Promise<void>;
  pause(): void;
  removeAttribute(name: string): void;
  load(): void;
}
export type Phase =
  'checking' | 'aligning' | 'paused' | 'playing' | 'ended' | 'blocked' | 'denied' | 'failed';
export interface PlayerState {
  phase: Phase;
  elapsed: number;
  wantsPlay: boolean;
}
export interface Track {
  b: MediaClock;
  view: WindowBounds & { grantAlias: string; grantRevision: number };
  url: string;
  authorize: (command: PlaybackAction, signal: AbortSignal) => Promise<PlayPermission>;
}

export function commonWindow(views: readonly WindowBounds[]) {
  const startA = Math.max(...views.map((v) => v.startA));
  const endA = Math.min(...views.map((v) => v.endA));
  return { startA, endA, durationMs: endA - startA };
}

export interface Options extends Track {
  a: MediaClock;
  others?: Track[];
  update: (state: PlayerState) => void;
  now: () => number;
}

type Action = PlaybackAction['action'];

// No DOM or timers here. The owner supplies a monotonic clock and advances it
// on media events and a watchdog, even when frame callbacks stop arriving.
export class Playback {
  private phase: Phase = 'checking';
  private target = 0;
  private intent = false;
  private live = false;
  private positioned = false;
  private stalled = false;
  private starting = false;
  private attempt = 0;
  private request?: AbortController;
  private readonly tracks;
  private readonly bounds;
  private sequence = 0;
  private expires = 0;
  private renewal = Infinity;
  private repairs: number[] = [];
  private lastElapsed = -1;
  private lastPhase?: Phase;
  private lastIntent = false;

  constructor(private readonly options: Options) {
    this.tracks = [options, ...(options.others ?? [])].map(({ b, url, view, authorize }) => ({
      b,
      url,
      view,
      authorize,
      playId: '',
      misses: 0,
      lastSample: -Infinity,
    }));
    this.bounds = { ...options.view, ...commonWindow(this.tracks.map((t) => t.view)) };
  }

  private publish(phase: Phase) {
    this.phase = phase;
    const elapsed = this.target - this.bounds.startA;
    if (elapsed === this.lastElapsed && phase === this.lastPhase && this.lastIntent === this.intent) return;
    this.lastIntent = this.intent;
    this.lastElapsed = elapsed;
    this.lastPhase = phase;
    this.options.update({ phase, elapsed, wantsPlay: this.intent });
  }

  private freeze() {
    this.options.a.pause();
    for (const t of this.tracks) {
      t.b.pause();
      t.misses = 0;
    }
    this.starting = false;
    this.attempt++;
  }

  dispose() {
    this.live = false;
    this.request?.abort();
    this.freeze();
    for (const { b } of this.tracks) {
      b.removeAttribute('src');
      b.load();
    }
  }

  deny() {
    if (!this.live) return;
    this.dispose();
    this.publish('denied');
  }

  fail() {
    if (!this.live) return;
    this.dispose();
    this.publish('failed');
  }

  open(current: number, play = false, restored = false) {
    if (this.live) return;
    this.live = true;
    if (this.bounds.durationMs <= 0) return this.fail();
    for (const t of this.tracks) {
      t.b.muted = true;
      t.playId = crypto.randomUUID();
    }
    this.sequence = 0;
    this.expires = this.options.now() + 2000;
    this.target = entryTime(this.bounds, current);
    this.intent = play;
    this.repairs = [];
    void this.check('start', restored);
  }

  private valid() {
    if (this.live && this.options.now() >= this.expires) this.deny();
    return this.live;
  }

  private async check(action: Action, restored = false) {
    if (!this.valid()) return;
    const { now } = this.options;
    const started = now();
    this.request?.abort();
    const request = (this.request = new AbortController());
    const sequence = ++this.sequence;
    this.renewal = Infinity;
    if (action !== 'renew') {
      this.freeze();
      this.stalled = this.positioned = false;
      this.publish('checking');
    }
    try {
      // Keep one short lease per friend. A seek or resume waits for every
      // grant, and the earliest expiry bounds the whole presentation.
      const deadlines = await Promise.all(
        this.tracks.map(async ({ playId, view, authorize }) => {
          const { grantAlias, grantRevision } = view;
          const reply = await authorize(
            { action, playId, sequence, grantAlias, grantRevision },
            request.signal,
          );
          if (
            reply.playId !== playId ||
            reply.sequence !== sequence ||
            reply.grantRevision !== grantRevision ||
            !Number.isSafeInteger(reply.validForMs) ||
            reply.validForMs > 2000
          )
            throw Error('Invalid playback permission');
          return started + reply.validForMs;
        }),
      );
      if (request.signal.aborted || !this.valid()) return;
      this.expires = Math.min(...deadlines);
      if (!this.valid()) return;
      this.renewal = started + 1000;
      if (action === 'renew') return;
      // A suspended ID may already be retired. Establish a new play before
      // authorizing reentry, and attach no buffered source until both succeed.
      if (restored) return void this.check('reentry');
      if (action === 'start' || action === 'reentry') for (const { b, url } of this.tracks) b.src = url;
      this.publish('aligning');
      this.tick();
    } catch {
      if (!request.signal.aborted) this.deny();
    }
  }

  pause() {
    if (!this.valid()) return;
    this.intent = false;
    this.freeze();
    if (this.phase === 'playing') this.publish('paused');
    else this.publish(this.phase);
  }

  // Browser media keys and native play events cannot authorize a buffered resume.
  nativePlay() {
    if (!this.valid() || (!this.starting && this.phase !== 'playing')) this.freeze();
  }

  nativePause() {
    if (this.phase !== 'playing' || !this.valid()) return;
    this.tick();
    if (this.phase === 'playing') this.pause();
  }

  resume() {
    if (!this.valid()) return;
    this.intent = true;
    void this.check('resume');
  }

  seek(elapsed: number) {
    if (!this.valid() || !Number.isFinite(elapsed)) return;
    const { startA, endA } = this.bounds;
    this.target = Math.min(endA - 1, startA + Math.max(0, Math.round(elapsed)));
    void this.check('seek');
  }

  replay() {
    if (!this.valid()) return;
    this.intent = true;
    this.target = this.bounds.startA;
    void this.check('replay');
  }

  stall() {
    if (!this.valid() || (this.phase !== 'playing' && !this.starting)) return;
    this.freeze();
    this.stalled = true;
    this.publish('aligning');
  }

  private align() {
    const { a } = this.options;
    const view = this.bounds;
    if (this.starting || a.readyState < 1 || this.tracks.some(({ b }) => b.readyState < 1)) return;
    if (
      !Number.isFinite(a.duration) ||
      Math.round(a.duration * 1000) < view.endA ||
      this.tracks.some(({ b, view: v }) => Math.round(b.duration * 1000) !== v.endA - v.excerptOriginA)
    )
      return this.fail();
    if (!this.positioned) {
      this.positioned = true;
      a.currentTime = this.target / 1000;
      for (const { b, view: v } of this.tracks) b.currentTime = (this.target - v.excerptOriginA) / 1000;
    }
    if (a.seeking || a.readyState < 3 || this.tracks.some(({ b }) => b.seeking || b.readyState < 3)) return;
    if (this.stalled) {
      this.stalled = false;
      if (this.intent) return void this.check('resume');
    }
    if (!this.intent) return this.publish('paused');
    if (this.target >= view.endA - 1) return this.finish();
    this.starting = true;
    const attempt = this.attempt;
    for (const { b } of this.tracks) b.muted = true;
    void Promise.all([a.play(), ...this.tracks.map(({ b }) => b.play())])
      .then(() => {
        if (attempt !== this.attempt || !this.starting || !this.valid()) return;
        this.starting = false;
        for (const t of this.tracks) t.lastSample = this.options.now();
        this.publish('playing');
      })
      .catch(() => {
        if (attempt !== this.attempt || !this.starting || !this.valid()) return;
        this.freeze();
        this.intent = false;
        this.publish('blocked');
      });
  }

  private finish() {
    const { a } = this.options;
    const view = this.bounds;
    this.freeze();
    this.intent = false;
    this.target = view.endA;
    a.currentTime = (view.endA - 1) / 1000;
    for (const { b, view: v } of this.tracks) b.currentTime = (view.endA - 1 - v.excerptOriginA) / 1000;
    this.publish('ended');
  }

  tick() {
    if (!this.valid()) return;
    const { a, now } = this.options;
    const view = this.bounds;
    if (now() >= this.renewal) void this.check('renew');
    if (this.phase === 'aligning') return this.align();
    if (this.phase !== 'playing') return;
    const master = Math.round(a.currentTime * 1000);
    const times = this.tracks.map((t) => Math.round(t.b.currentTime * 1000));
    const timeline = times.map((ms, i) => ms + this.tracks[i]!.view.excerptOriginA);
    if (Math.min(master, ...timeline) < view.startA) return this.fail();
    if (Math.max(master, ...timeline) >= view.endA - 16) return this.finish();
    this.target = master;
    this.publish('playing');
    this.tracks.forEach((track, i) => {
      if (now() - track.lastSample >= 100) this.sample(master, times[i]!, i);
    });
  }

  sample(aMs: number, bMs: number, index = 0) {
    if (!this.valid() || this.phase !== 'playing') return;
    const { now } = this.options;
    const track = this.tracks[index]!;
    track.lastSample = now();
    if (Math.abs(aMs - track.view.excerptOriginA - bMs) <= 80) {
      track.misses = 0;
      return;
    }
    if (++track.misses < 3) return;
    const view = this.bounds;
    this.repairs = this.repairs.filter((at) => now() - at < 5000);
    if (this.repairs.length >= 2) return this.fail();
    this.repairs.push(now());
    this.seek(this.target - view.startA);
  }
}
