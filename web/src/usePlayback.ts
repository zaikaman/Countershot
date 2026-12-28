import { useEffect, useRef, useState } from 'react';
import type { ApprovedView, PlayPermission } from '@shared/contracts';
import type { Track } from '@shared/playback';
import type { ApiClient } from './client';
import { observeFrames, Playback, type PlayerState } from './playback';

export interface Angle {
  client: ApiClient;
  base: string;
  tag: string;
  view: ApprovedView;
}

export interface Session extends Angle {
  others?: (Angle & { name: string })[];
  current: number;
  play: boolean;
  original: HTMLVideoElement | null;
  source: string;
  protectedSource?: boolean;
  close: (message?: string) => void;
  returnToOriginal: (elapsed: number, muted: boolean, volume: number) => void;
}

export function usePlayback(session: Session, volume: number) {
  const front = useRef<HTMLVideoElement>(null);
  const side = useRef<HTMLVideoElement>(null);
  const extras = useRef(new Map<number, HTMLVideoElement>());
  const controller = useRef<Playback | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [state, setState] = useState<PlayerState>({ phase: 'checking', elapsed: 0, wantsPlay: false });

  useEffect(() => {
    front.current!.volume = volume;
  }, [volume]);

  useEffect(() => {
    const a = front.current!,
      b = side.current!;
    const { close } = session;
    const events = new AbortController();
    let suspended = false;
    let elapsed = 0;
    const angles = [session, ...(session.others ?? [])];
    const clips = [b, ...angles.slice(1).map((_, i) => extras.current.get(i)!)];
    const tracks: Track[] = angles.map(({ client, base, view, tag }, i) => ({
      b: clips[i]!,
      view,
      url: client.url(base + '/media'),
      authorize: async (body, signal) => {
        const reply = await client.request<PlayPermission>(base + '/playback', {
          method: 'POST',
          ifMatch: tag,
          body,
          signal,
          background: body.action === 'renew',
        });
        if (
          session.protectedSource &&
          i === 0 &&
          !signal.aborted &&
          (body.action === 'start' || body.action === 'reentry')
        )
          a.src = session.source;
        return reply.data;
      },
    }));
    const startA = Math.max(...angles.map((t) => t.view.startA));
    const player = new Playback({
      a,
      ...tracks[0]!,
      others: tracks.slice(1),
      now: () => performance.now(),
      update: (next) => {
        elapsed = next.elapsed;
        if (next.phase !== 'playing') frames.forEach((frame) => frame.reset());
        if (next.phase === 'denied') return close("This view isn't available.");
        if (next.phase === 'failed')
          return close('We couldn’t keep these views together. Try again or play your own video.');
        if (next.phase !== 'checking' && next.phase !== 'aligning') setRevealed(true);
        setState(next);
      },
    });
    controller.current = player;
    const frames = clips.map((video, i) => observeFrames(a, video, player, i));
    const tick = () => player.tick();
    const watch = (target: EventTarget, event: string, callback: () => void) =>
      target.addEventListener(event, callback, { signal: events.signal });
    for (const video of [a, ...clips]) {
      for (const name of ['seeked', 'canplay', 'ended', 'loadedmetadata', 'timeupdate'])
        watch(video, name, tick);
      watch(video, 'play', () => player.nativePlay());
      watch(video, 'pause', () => {
        if (video.paused) player.nativePause();
      });
      watch(video, 'waiting', () => {
        if (video.readyState < 3) player.stall();
      });
      watch(video, 'error', () => player.fail());
    }
    const clearLead = () => {
      if (session.protectedSource) {
        a.pause();
        a.removeAttribute('src');
        a.load();
      }
    };
    const suspend = () => {
      if (suspended) return;
      suspended = true;
      player.dispose();
      clearLead();
      setRevealed(false);
      setState({ phase: 'checking', elapsed, wantsPlay: false });
    };
    const restore = () => {
      if (!suspended || document.hidden) return;
      suspended = false;
      player.open(startA + elapsed, false, true);
    };
    watch(window, 'offline', () => {
      if (suspended) close("This view isn't available.");
      else player.deny();
    });
    watch(window, 'pagehide', suspend);
    watch(window, 'pageshow', restore);
    watch(document, 'freeze', suspend);
    watch(document, 'resume', restore);
    watch(document, 'visibilitychange', () => (document.hidden ? suspend() : restore()));
    const timer = window.setInterval(tick, 10);
    // Wait until the effect is committed before issuing a new play ID.
    const start = window.setTimeout(() => {
      if (document.hidden) return suspend();
      if (!suspended) player.open(session.current, session.play);
    }, 0);
    return () => {
      events.abort();
      window.clearInterval(timer);
      window.clearTimeout(start);
      frames.forEach((frame) => frame.stop());
      controller.current = null;
      player.dispose();
      clearLead();
    };
  }, [session]);

  return { front, side, extras, controller, state, revealed };
}
