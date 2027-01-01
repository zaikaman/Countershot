import { useEffect, useRef, useState } from 'react';
import type { ApprovedView, PlayPermission } from '@shared/contracts';
import type { Track } from '@shared/playback';
import type { SoloMatch } from '@shared/solo';
import type { RecordedPlan } from './AgentPlan';
import { ClientApiError, type ApiClient } from './client';
import { observeFrames, Playback, type PlayerState } from './playback';

export interface Angle {
  client: ApiClient;
  base: string;
  tag: string;
  view: ApprovedView;
  cut?: { durationMs: number };
}

export interface Session extends Angle {
  retrySampleStart?: boolean;
  personal?: { match: SoloMatch; target: string; durationMs: number; plan?: RecordedPlan | undefined };
  others?: (Angle & { name: string })[];
  current: number;
  play: boolean;
  original: HTMLVideoElement | null;
  source: string;
  protectedSource?: boolean;
  leadGrant?: { id: string; revision: number };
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
    let rejected = false;
    const interrupted = 'We couldn’t confirm access. Check your connection and open the view again.';
    const angles = [session, ...(session.others ?? [])];
    const startA = Math.max(...angles.map((t) => t.view.startA));
    const endA = Math.min(...angles.map((t) => t.view.endA));
    let elapsed = session.current >= startA && session.current < endA ? session.current - startA : 0;
    const clips = [b, ...angles.slice(1).map((_, i) => extras.current.get(i)!)];
    const tracks: Track[] = angles.map(({ client, base, view, tag, cut }, i) => ({
      b: clips[i]!,
      ...(session.personal ? { ownOriginalMs: session.personal.durationMs } : {}),
      ...(cut ? { ownOriginalMs: cut.durationMs } : {}),
      view,
      url: client.url(
        session.personal?.target ?? base + '/media' + (cut ? '?revision=' + view.grantRevision : ''),
      ),
      authorize: async (body, signal) => {
        const grant = i === 0 ? session.leadGrant : undefined;
        const [reply, lead] = await Promise.all([
          client.request<PlayPermission>(base + '/playback', {
            method: 'POST',
            ifMatch: tag,
            body: session.personal ? { ...body, source: session.personal.match.sourceVersionId } : body,
            signal,
            background: body.action === 'renew',
          }),
          grant
            ? client.request<PlayPermission>('/api/events/' + grant.id + '/playback', {
                method: 'POST',
                body: { ...body, grantAlias: grant.id, grantRevision: grant.revision },
                signal,
                background: body.action === 'renew',
              })
            : undefined,
        ]).catch((error) => {
          if (!signal.aborted && error instanceof ClientApiError && [401, 403, 404, 409, 410].includes(error.status))
            rejected = true;
          throw error;
        });
        if (grant) {
          const proof = lead?.data;
          if (
            !proof ||
            proof.grantRevision !== grant.revision ||
            proof.sequence !== body.sequence ||
            proof.playId !== body.playId ||
            !Number.isSafeInteger(proof.validForMs) ||
            proof.validForMs > 2000 ||
            proof.validForMs <= 0
          )
            throw Error('Invalid lead permission');
          reply.data.validForMs = Math.min(proof.validForMs, reply.data.validForMs);
        }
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
    const player = new Playback({
      a,
      followAudioClock: true,
      ...tracks[0]!,
      others: tracks.slice(1),
      retryInitialAlignment:
        !session.protectedSource && !session.leadGrant && (!session.personal || !!session.retrySampleStart) &&
        !session.cut && !session.others?.length,
      retryUnansweredStart: !!session.retrySampleStart && !!session.personal && !session.protectedSource &&
        !session.leadGrant && !session.cut && !session.others?.length,
      now: () => performance.now(),
      update: (next, stop) => {
        if (next.phase !== 'checking') elapsed = next.elapsed;
        if (next.phase !== 'playing') frames.forEach((frame) => frame.reset());
        if (stop) {
          // Available to a local PerformanceObserver only during the check.
          // No media times, identifiers, names, URLs or error text.
          try {
            const mark = 'countershot-playback-stop';
            performance.mark(mark, { detail: { ...stop, cause: rejected ? 'refused' : stop.cause } });
            performance.clearMarks(mark);
          } catch {
            // Diagnostics must never prevent the player from closing.
          }
        }
        if (next.phase === 'denied')
          return close(
            session.cut
              ? 'Playback stopped because we couldn’t confirm access. Reopen the moment to see available angles.'
              : rejected ? "This view isn't available." : interrupted,
          );
        if (stop?.cause === 'buffering')
          return close('The videos took too long to load. Check your connection and open the view again.');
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
      if (suspended) close(interrupted);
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
