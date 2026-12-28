import { useEffect, useRef, useState } from 'react';
import type { ApprovedView, PlayPermission } from '@shared/contracts';
import type { CountershotClient } from './client';
import { observeFrames, Playback, type PlayerState } from './playback';

export interface Session {
  client: CountershotClient;
  base: string;
  tag: string;
  view: ApprovedView;
  current: number;
  play: boolean;
  original: HTMLVideoElement | null;
  source: string;
  close: (message?: string) => void;
  returnToOriginal: (elapsed: number, muted: boolean, volume: number) => void;
}

export function usePlayback(session: Session, volume: number) {
  const front = useRef<HTMLVideoElement>(null);
  const side = useRef<HTMLVideoElement>(null);
  const controller = useRef<Playback | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [state, setState] = useState<PlayerState>({ phase: 'checking', elapsed: 0, wantsPlay: false });

  useEffect(() => {
    front.current!.volume = volume;
  }, [volume]);

  useEffect(() => {
    const a = front.current!,
      b = side.current!;
    const { client, base, view, tag, close } = session;
    const events = new AbortController();
    let suspended = false;
    let elapsed = 0;
    const player = new Playback({
      a,
      b,
      view,
      url: base + '/media',
      now: () => performance.now(),
      authorize: async (body, signal) => {
        const reply = await client.request<PlayPermission>(base + '/playback', {
          method: 'POST',
          ifMatch: tag,
          body,
          signal,
          background: body.action === 'renew',
        });
        return reply.data;
      },
      update: (next) => {
        elapsed = next.elapsed;
        if (next.phase !== 'playing') frames.reset();
        if (next.phase === 'denied') return close("This view isn't available.");
        if (next.phase === 'failed')
          return close('We couldn’t keep these views together. Try again or play your own video.');
        if (next.phase !== 'checking' && next.phase !== 'aligning') setRevealed(true);
        setState(next);
      },
    });
    controller.current = player;
    const frames = observeFrames(a, b, player);
    const tick = () => player.tick();
    const watch = (target: EventTarget, event: string, callback: () => void) =>
      target.addEventListener(event, callback, { signal: events.signal });
    for (const video of [a, b]) {
      for (const name of ['seeked', 'canplay', 'ended', 'loadedmetadata', 'timeupdate']) watch(video, name, tick);
      watch(video, 'play', () => player.nativePlay());
      watch(video, 'pause', () => {
        if (video.paused) player.nativePause();
      });
      watch(video, 'waiting', () => {
        if (video.readyState < 3) player.stall();
      });
      watch(video, 'error', () => player.fail());
    }
    const suspend = () => {
      if (suspended) return;
      suspended = true;
      player.dispose();
      setRevealed(false);
      setState({ phase: 'checking', elapsed, wantsPlay: false });
    };
    const restore = () => {
      if (!suspended || document.hidden) return;
      suspended = false;
      player.open(view.startA + elapsed, false, true);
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
      frames.stop();
      controller.current = null;
      player.dispose();
    };
  }, [session]);

  return { front, side, controller, state, revealed };
}
