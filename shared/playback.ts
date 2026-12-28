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
export type Phase = 'checking' | 'aligning' | 'paused' | 'playing' | 'ended' | 'blocked' | 'denied' | 'failed';
export interface PlayerState {
  phase: Phase;
  elapsed: number;
  wantsPlay: boolean;
}
export interface Options {
  a: MediaClock;
  b: MediaClock;
  view: WindowBounds & { grantAlias: string; grantRevision: number };
  url: string;
  authorize: (command: PlaybackAction, signal: AbortSignal) => Promise<PlayPermission>;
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
  private playId = '';
  private sequence = 0;
  private expires = 0;
  private renewal = Infinity;
  private repairs: number[] = [];
  private misses = 0;
  private lastSample = -Infinity;
  private lastElapsed = -1;
  private lastPhase?: Phase;
  private lastIntent = false;

  constructor(private readonly options: Options) {}

  private publish(phase: Phase) {
    this.phase = phase;
    const elapsed = this.target - this.options.view.startA;
    if (elapsed === this.lastElapsed && phase === this.lastPhase && this.lastIntent === this.intent) return;
    this.lastIntent = this.intent;
    this.lastElapsed = elapsed;
    this.lastPhase = phase;
    this.options.update({ phase, elapsed, wantsPlay: this.intent });
  }

  private freeze() {
    this.options.a.pause();
    this.options.b.pause();
    this.starting = false;
    this.attempt++;
    this.misses = 0;
  }

  dispose() {
    this.live = false;
    this.request?.abort();
    this.freeze();
    this.options.b.removeAttribute('src');
    this.options.b.load();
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
    this.options.b.muted = true;
    this.playId = crypto.randomUUID();
    this.sequence = 0;
    this.expires = this.options.now() + 2000;
    this.target = entryTime(this.options.view, current);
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
    const { now, authorize, view, b, url } = this.options;
    const started = now();
    this.request?.abort();
    const request = (this.request = new AbortController());
    const command = {
      action,
      playId: this.playId,
      sequence: ++this.sequence,
      grantAlias: view.grantAlias,
      grantRevision: view.grantRevision,
    };
    this.renewal = Infinity;
    if (action !== 'renew') {
      this.freeze();
      this.stalled = this.positioned = false;
      this.publish('checking');
    }
    try {
      const reply = await authorize(command, request.signal);
      if (request.signal.aborted || !this.valid()) return;
      const until = started + reply.validForMs;
      if (
        reply.playId !== command.playId ||
        reply.sequence !== command.sequence ||
        reply.grantRevision !== command.grantRevision ||
        !Number.isSafeInteger(reply.validForMs) ||
        reply.validForMs > 2000 ||
        until <= now()
      )
        return this.deny();
      this.expires = until;
      this.renewal = started + 1000;
      if (action === 'renew') return;
      // A suspended ID may already be retired. Establish a new play before
      // authorizing reentry, and attach no buffered source until both succeed.
      if (restored) return void this.check('reentry');
      if (action === 'start' || action === 'reentry') b.src = url;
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
    const { startA, endA } = this.options.view;
    this.target = Math.min(endA - 1, startA + Math.max(0, Math.round(elapsed)));
    void this.check('seek');
  }

  replay() {
    if (!this.valid()) return;
    this.intent = true;
    this.target = this.options.view.startA;
    void this.check('replay');
  }

  stall() {
    if (!this.valid() || (this.phase !== 'playing' && !this.starting)) return;
    this.freeze();
    this.stalled = true;
    this.publish('aligning');
  }

  private align() {
    const { a, b, view } = this.options;
    if (this.starting || a.readyState < 1 || b.readyState < 1) return;
    if (
      !Number.isFinite(a.duration) ||
      !Number.isFinite(b.duration) ||
      Math.round(a.duration * 1000) < view.endA ||
      Math.round(b.duration * 1000) !== view.endA - view.excerptOriginA
    )
      return this.fail();
    if (!this.positioned) {
      this.positioned = true;
      a.currentTime = this.target / 1000;
      b.currentTime = (this.target - view.excerptOriginA) / 1000;
    }
    if (a.seeking || b.seeking || a.readyState < 3 || b.readyState < 3) return;
    if (this.stalled) {
      this.stalled = false;
      if (this.intent) return void this.check('resume');
    }
    if (!this.intent) return this.publish('paused');
    if (this.target >= view.endA - 1) return this.finish();
    this.starting = true;
    const attempt = this.attempt;
    b.muted = true;
    void Promise.all([a.play(), b.play()])
      .then(() => {
        if (attempt !== this.attempt || !this.starting || !this.valid()) return;
        this.starting = false;
        this.lastSample = this.options.now();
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
    const { a, b, view } = this.options;
    this.freeze();
    this.intent = false;
    this.target = view.endA;
    a.currentTime = (view.endA - 1) / 1000;
    b.currentTime = (view.endA - 1 - view.excerptOriginA) / 1000;
    this.publish('ended');
  }

  tick() {
    if (!this.valid()) return;
    const { a, b, view, now } = this.options;
    if (now() >= this.renewal) void this.check('renew');
    if (this.phase === 'aligning') return this.align();
    if (this.phase !== 'playing') return;
    const master = Math.round(a.currentTime * 1000);
    const other = Math.round(b.currentTime * 1000);
    if (master < view.startA || other < view.startA - view.excerptOriginA) return this.fail();
    // Stop inside the last frame even when the two sources end independently.
    if (Math.max(master, other + view.excerptOriginA) >= view.endA - 16) {
      return this.finish();
    }
    this.target = master;
    this.publish('playing');
    if (now() - this.lastSample >= 100) this.sample(master, other);
  }

  sample(aMs: number, bMs: number) {
    if (!this.valid() || this.phase !== 'playing') return;
    const { view, now } = this.options;
    this.lastSample = now();
    if (Math.abs(aMs - view.excerptOriginA - bMs) <= 80) {
      this.misses = 0;
      return;
    }
    if (++this.misses < 3) return;
    this.repairs = this.repairs.filter((at) => now() - at < 5000);
    if (this.repairs.length >= 2) return this.fail();
    this.repairs.push(now());
    this.seek(this.target - view.startA);
  }
}
