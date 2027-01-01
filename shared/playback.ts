import type { PlaybackAction, PlayPermission } from './contracts.js';
import { entryTime, type WindowBounds } from './placement.js';

export interface MediaClock {
  currentTime: number;
  playbackRate: number;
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
export interface PlaybackStop {
  cause: 'deadline' | 'permission' | 'invalid' | 'offline' | 'media' | 'buffering' | 'sync';
  phase: Phase;
  action: PlaybackAction['action'];
  sinceRequestMs: number;
}
export interface Track {
  b: MediaClock;
  /** Only the owner can watch two intact originals. Shared cuts must end exactly at endA. */
  ownOriginalMs?: number;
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
  update: (state: PlayerState, stop?: PlaybackStop) => void;
  now: () => number;
  /** A cold connection may lose its first renewal while both views are still hidden. */
  retryInitialAlignment?: boolean;
  /** Only the sample owner's two original recordings can restart a silent first request. */
  retryUnansweredStart?: boolean;
  /** Browser audio outputs can take longer to start than muted video. */
  followAudioClock?: boolean;
}

type Action = PlaybackAction['action'];
const invalidPermission = new Error('Invalid playback permission');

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
  private audioStart?: { position: number; until: number; release: () => void } | undefined;
  private attempt = 0;
  private request?: AbortController;
  private readonly tracks;
  private readonly bounds;
  private sequence = 0;
  private expires = 0;
  private renewal = Infinity;
  private renewing = false;
  private slowConnection = false;
  private afterRenewal: Action | undefined;
  private repairs: number[] = [];
  private lastElapsed = -1;
  private lastPhase?: Phase;
  private lastIntent = false;
  private canRestart = false;
  private alignmentDeadline = Infinity;
  private lastAction: Action = 'start';
  private requestedAt = 0;

  constructor(private readonly options: Options) {
    this.tracks = [options, ...(options.others ?? [])].map(({ b, url, view, authorize, ownOriginalMs }) => ({
      b,
      ownOriginalMs,
      url,
      view,
      authorize,
      playId: '',
      misses: 0,
      lastSample: -Infinity,
      correction: undefined as { until: number; master: number; side: number; rate: number } | undefined,
    }));
    this.bounds = { ...options.view, ...commonWindow(this.tracks.map((t) => t.view)) };
  }

  private publish(phase: Phase, stop?: PlaybackStop) {
    // Successful renewals are not evidence that either decoder is ready.
    // Bound one uninterrupted wait, including a pending play() promise.
    if (phase === 'aligning' && this.phase !== 'aligning')
      this.alignmentDeadline = this.options.now() + 12000;
    this.phase = phase;
    if (phase !== 'checking' && phase !== 'aligning') this.canRestart = false;
    const elapsed = this.target - this.bounds.startA;
    if (elapsed === this.lastElapsed && phase === this.lastPhase && this.lastIntent === this.intent) return;
    this.lastIntent = this.intent;
    this.lastElapsed = elapsed;
    this.lastPhase = phase;
    this.options.update({ phase, elapsed, wantsPlay: this.intent }, stop);
  }

  private freeze() {
    this.audioStart?.release();
    this.audioStart = undefined;
    this.options.a.pause();
    for (const t of this.tracks) {
      t.b.pause();
      if (t.correction) t.b.playbackRate = 1;
      t.correction = undefined;
      t.misses = 0;
    }
    this.starting = false;
    this.attempt++;
  }

  dispose() {
    this.live = false;
    this.renewing = false;
    this.afterRenewal = undefined;
    this.request?.abort();
    this.freeze();
    for (const { b } of this.tracks) {
      b.removeAttribute('src');
      b.load();
    }
  }

  private stop(phase: 'denied' | 'failed', cause: PlaybackStop['cause']) {
    if (!this.live) return;
    this.dispose();
    this.publish(phase, {
      cause, phase: this.phase, action: this.lastAction,
      sinceRequestMs: Math.max(0, Math.round(this.options.now() - this.requestedAt)),
    });
  }

  deny() {
    this.stop('denied', 'offline');
  }

  fail() {
    this.stop('failed', 'media');
  }

  open(current: number, play = false, restored = false) {
    if (this.live) return;
    this.live = true;
    this.slowConnection = false;
    this.lastAction = 'start';
    this.requestedAt = this.options.now();
    this.alignmentDeadline = Infinity;
    this.canRestart = !restored && !!this.options.retryInitialAlignment;
    this.positioned = this.stalled = false;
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
    if (this.live && this.options.now() >= this.expires) {
      const waitingForStart = this.options.retryUnansweredStart && this.phase === 'checking' &&
        this.sequence === 1 && this.lastAction === 'start' && this.tracks.length === 1 &&
        this.tracks[0]!.ownOriginalMs !== undefined;
      const waitingForMedia = this.phase === 'aligning' && !this.starting &&
        this.renewing && this.sequence === 2 && this.tracks.some(({ b }) => b.readyState < 3);
      if (this.canRestart && (waitingForStart || waitingForMedia)) {
        // Discard the expired play first. A refusal, offline event or
        // invalid reply always stops immediately, even during startup.
        const { target, intent } = this;
        this.dispose();
        this.open(target, intent);
        this.canRestart = false;
        return false;
      }
      this.stop('denied', 'deadline');
    } else if (this.live && this.phase === 'aligning' && this.options.now() >= this.alignmentDeadline) {
      this.stop('failed', 'buffering');
    }
    return this.live;
  }

  private async check(action: Action, restored = false) {
    if (!this.valid()) return;
    const { now } = this.options;
    const started = now();
    // Slow connections renew earlier. Superseding that request even just
    // before the halfway point can leave too little time for the gesture.
    // Freeze now, keep the original deadline and require both permissions.
    if (this.renewing && action !== 'renew' && (this.slowConnection || this.expires - started < 1000)) {
      this.afterRenewal = action;
      this.freeze();
      this.stalled = this.positioned = false;
      this.publish('checking');
      return;
    }
    this.renewing = action === 'renew';
    this.lastAction = action;
    this.requestedAt = started;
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
            reply.validForMs > 2000 ||
            reply.validForMs <= 0
          )
            throw invalidPermission;
          return started + reply.validForMs;
        }),
      );
      if (request.signal.aborted || !this.valid()) return;
      this.expires = Math.min(...deadlines);
      if (!this.valid()) return;
      // A slow round trip can consume most of the next request's budget.
      // Start sooner on that connection without moving the hard cutoff or
      // overlapping renewals. Fast connections keep their normal cadence.
      this.slowConnection = now() - started >= 450;
      this.renewal = Math.min(started + (this.slowConnection ? 700 : 1000), started + (this.expires - started) / 2);
      if (action === 'renew') {
        this.renewing = false;
        const queued = this.afterRenewal;
        this.afterRenewal = undefined;
        if (queued) void this.check(queued);
        return;
      }
      // A suspended ID may already be retired. Establish a new play before
      // authorizing reentry, and attach no buffered source until both succeed.
      if (restored) return void this.check('reentry');
      if (action === 'start' || action === 'reentry') for (const { b, url } of this.tracks) b.src = url;
      this.publish('aligning');
      this.tick();
    } catch (error) {
      if (!request.signal.aborted) this.stop('denied', error === invalidPermission ? 'invalid' : 'permission');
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
    if (this.audioStart) {
      const clock = Math.round(a.currentTime * 1000);
      if (clock >= view.endA - 1) return this.finish();
      if (clock > this.audioStart.position || this.options.now() >= this.audioStart.until) {
        this.audioStart.release();
        this.audioStart = undefined;
      }
      return;
    }
    if (this.starting || a.readyState < 1 || this.tracks.some(({ b }) => b.readyState < 1)) return;
    if (
      !Number.isFinite(a.duration) ||
      Math.round(a.duration * 1000) < view.endA ||
      this.tracks.some(({ b, view: v, ownOriginalMs }) =>
        v.startA < v.excerptOriginA ||
        (ownOriginalMs !== undefined && ownOriginalMs < v.endA - v.excerptOriginA) ||
        Math.round(b.duration * 1000) !== (ownOriginalMs ?? v.endA - v.excerptOriginA))
    )
      return this.fail();
    if (!this.positioned) {
      this.positioned = true;
      // A redundant seek on Play can restart the two mobile decoders at
      // different times even when both already show the requested frame.
      if (Math.round(a.currentTime * 1000) !== this.target) a.currentTime = this.target / 1000;
      for (const { b, view: v } of this.tracks) {
        const local = this.target - v.excerptOriginA;
        if (Math.round(b.currentTime * 1000) !== local) b.currentTime = local / 1000;
      }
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
    // A resolved play() does not mean the audio clock is moving yet. Keep the
    // other views on their aligned frame until the first tick. Bound the wait
    // for coarse clocks and keep all retries inside the original access lease.
    const startOthers = () => Promise.all(this.tracks.map(({ b }) => b.play()));
    const ready = this.options.followAudioClock && !a.muted
      ? new Promise<void>((release) => {
          this.audioStart = {
            position: Math.round(a.currentTime * 1000), until: this.options.now() + 350, release,
          };
        })
      : undefined;
    const primary = a.play();
    const others = ready ? ready.then(() => {
      if (attempt === this.attempt && this.starting && this.valid()) return startOthers();
      return undefined;
    }) : startOthers();
    void Promise.all([primary, others])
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
      const correction = track.correction;
      if (correction) {
        const gap = master - timeline[i]!;
        // Some decoders briefly stop advancing on a rate change. Estimate
        // that cost from both clocks before restoring normal speed.
        const { rate, side, until } = correction;
        const lost = master - correction.master - (timeline[i]! - side) / rate;
        const settling = Math.min(140, Math.max(0, lost));
        const remaining = rate > 1 ? gap + settling : -gap - settling;
        if (remaining <= 10 || now() >= until) {
          track.b.playbackRate = 1;
          track.correction = undefined;
          track.lastSample = now();
        }
        return;
      }
      if (now() - track.lastSample >= 100) this.sample(master, times[i]!, i);
    });
  }

  sample(aMs: number, bMs: number, index = 0) {
    if (!this.valid() || this.phase !== 'playing') return;
    const { now } = this.options;
    const track = this.tracks[index]!;
    track.lastSample = now();
    if (track.correction) return;
    const drift = aMs - track.view.excerptOriginA - bMs;
    if (Math.abs(drift) <= 80) {
      track.misses = 0;
      return;
    }
    if (++track.misses < 3) return;
    const view = this.bounds;
    this.repairs = this.repairs.filter((at) => now() - at < 5000);
    if (this.repairs.length >= 2) return this.stop('failed', 'sync');
    this.repairs.push(now());
    track.misses = 0;
    // A hard restart repeats audio-device startup latency. For a confirmed
    // small offset, let only the muted angle catch up or fall back in place.
    // This counts as a repair and never suspends the lease or end checks.
    const master = Math.round(this.options.a.currentTime * 1000);
    const side = Math.round(track.b.currentTime * 1000) + track.view.excerptOriginA;
    const gap = master - side;
    if (gap * drift > 0 && Math.abs(gap) > 40 && Math.abs(gap) <= 400) {
      const rate = gap > 0 ? 1.5 : 0.5;
      try {
        track.b.playbackRate = rate;
        if (track.b.playbackRate === rate) {
          track.correction = { master, side, rate, until: now() + 2 * Math.abs(gap) + 650 };
          return;
        }
        track.b.playbackRate = 1;
      } catch {
        // Some native players only support normal speed. Use the checked seek.
      }
    }
    this.seek(this.target - view.startA);
  }
}
