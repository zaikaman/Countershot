import { useLayoutEffect, useRef, useState } from 'react';
import type { EventAngle, EventMoment } from '@shared/events';
import type { PlayPermission } from '@shared/contracts';
import type { ApiClient } from './client';
import type { RecordingItem } from './Library';
import type { CaptionCue } from './Captions';
import { mediaPath, date, seconds, type EventFeed } from './useEvents';
import { AngleTheater, type GroupSession } from './MomentThread';
import { Icon } from './Identity';

const base = (a: EventAngle) => '/api/events/' + a.id;
const media = (a: EventAngle) => base(a) + '/media?revision=' + a.revision;
const ended = 'Playback stopped because we couldn’t confirm access. Reopen the moment to try again.';
type SingleProps = { client: ApiClient; angle: EventAngle; close: (error?: string) => void };
function OneAngle({ client, angle, close }: SingleProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const ref = useRef<HTMLVideoElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!,
      video = ref.current!,
      stop = new AbortController();
    const playId = crypto.randomUUID();
    let sequence = 0,
      expiry = performance.now() + 2000,
      timer: number;
    node.showModal();
    const clear = () => {
      stop.abort();
      window.clearTimeout(timer);
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
    function deny() {
      if (stop.signal.aborted) return;
      clear();
      close(ended);
    }
    async function check() {
      const start = performance.now();
      const seq = ++sequence;
      try {
        const { data } = await client.request<PlayPermission>(base(angle) + '/playback', {
          method: 'POST',
          background: seq > 1,
          signal: stop.signal,
          body: {
            playId,
            grantRevision: angle.revision,
            grantAlias: angle.id,
            sequence: seq,
            action: seq === 1 ? 'start' : 'renew',
          },
        });
        if (stop.signal.aborted) return;
        if (
          performance.now() >= expiry ||
          data.playId !== playId ||
          data.sequence !== seq ||
          data.grantRevision !== angle.revision ||
          !Number.isSafeInteger(data.validForMs) ||
          data.validForMs > 2000 ||
          start + data.validForMs <= performance.now()
        )
          return deny();
        expiry = start + data.validForMs;
        if (seq === 1) video.src = client.url(media(angle));
        timer = window.setTimeout(check, Math.max(0, start + 1000 - performance.now()));
      } catch {
        deny();
      }
    }
    const interval = window.setInterval(() => {
      if (performance.now() >= expiry) deny();
    }, 15);
    const signal = stop.signal;
    window.addEventListener('offline', deny, { signal });
    window.addEventListener('pagehide', deny, { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) {
          clear();
          close();
        }
      },
      { signal },
    );
    video.addEventListener('error', deny, { signal });
    timer = window.setTimeout(check, 0);
    return () => {
      clear();
      window.clearInterval(interval);
      node.close();
    };
  }, [client, angle, close]);
  return (
    <dialog className="ev-single" ref={dialog} onCancel={() => close()}>
      <header className="dash-head">
        <h2>{angle.owner.name}’s clip</h2>
        <button className="cs-button cs-button--secondary" onClick={() => close()}>
          <Icon name="close" /> Close
        </button>
      </header>
      <video
        className="ev-video"
        ref={ref}
        controls
        playsInline
        disablePictureInPicture
        disableRemotePlayback
        aria-label={'Shared clip from ' + angle.owner.name}
      />
    </dialog>
  );
}

type Props = {
  feed: EventFeed;
  sample?: { id: string };
  onViewing?: (id: string | undefined) => void;
  moment: EventMoment;
  client: ApiClient;
  me: string;
  recordings: RecordingItem[];
  tracks: Record<string, CaptionCue[]>;
};
export function EventFilm({ moment: m, feed, client, me, recordings, tracks, sample, onViewing }: Props) {
  const [film, setFilm] = useState<{ session: GroupSession; ms: number } | SingleProps>();
  const [message, report] = useState('');
  const original = useRef<HTMLVideoElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const checking = feed.checking?.has(m.id);
  useLayoutEffect(() => {
    if (message && document.activeElement === document.body)
      (checking ? notice.current : trigger.current)?.focus();
  }, [message, checking]);
  if (checking) return (
    <div className="ev-ended">
      <Icon name="lock" />
      <p role="status" ref={notice} tabIndex={-1}>
        {feed.failure
          ? 'Playback stopped. Reconnect to check which angles are available.'
          : 'Playback stopped. Checking which angles are still available…'}
      </p>
    </div>
  );
  const item = recordings.find((r) => r.recordingId === m.source?.recordingId);
  const list = m.angles.filter((a) => !m.source || a.owner.username !== me);
  const title = m.source?.question || list.map((a) => a.owner.name).join(' & ');
  const count = list.length + (m.source ? 1 : 0);
  function label({ owner }: EventAngle) {
    if (sample) return owner.name;
    if (owner.username === me) return 'You';
    // Keep generated guest IDs out of the player unless a name is ambiguous.
    // Sharing approval still identifies each recipient by handle.
    const name = owner.name.trim();
    const key = name.normalize('NFKC').toLowerCase();
    const ambiguous = list.some(a => a.owner.username !== owner.username &&
      a.owner.name.trim().normalize('NFKC').toLowerCase() === key);
    if (!name || name.length > 24 || /^(you$|all angles$|@)/.test(key) || ambiguous)
      return '@' + owner.username;
    return name;
  }
  function open() {
    report('');
    if (m.source && !item) return report('Your original is unavailable. Refresh to try again.');
    onViewing?.(m.id);
    const close = (error?: string) => {
      setFilm(undefined);
      report(error ?? '');
      if (error) feed.recheckMoment(m.id);
      else onViewing?.(undefined);
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) trigger.current?.focus();
      });
    };
    if (count === 1) {
      setFilm({ client, angle: list[0]!, close });
      return;
    }
    const lead = m.source ? undefined : list[0]!;
    const instant = m.source?.instantMs ?? lead!.selectedMs;
    const duration = lead?.durationMs ?? item!.durationMs;
    const angles = list.slice(lead ? 1 : 0).map((a) => {
      const origin = instant - a.selectedMs;
      const startA = Math.max(0, origin),
        endA = Math.min(duration, origin + a.durationMs);
      return {
        client,
        base: base(a),
        tag: String(a.revision),
        name: label(a),
        cut: { durationMs: a.durationMs },
        view: {
          grantAlias: a.id,
          grantRevision: a.revision,
          label: a.owner.name,
          sourceLabel: item?.perspectiveLabel ?? lead?.owner.name ?? '',
          startA,
          endA,
          excerptOriginA: origin,
          sourceLagMs: -origin,
          durationMs: endA - startA,
          adjustmentMs: 0,
          confirmedAt: new Date(a.approvedAt).toISOString(),
          expiry: new Date(m.expiry).toISOString(),
        },
      };
    });
    const video = original.current;
    const play = !!video && !video.paused;
    video?.pause();
    const start = Math.max(...angles.map((a) => a.view.startA));
    const current = video ? Math.round(video.currentTime * 1000) : start;
    setFilm({
      ms: instant,
      session: {
        ...angles[0]!,
        others: angles.slice(1),
        current,
        play,
        original: video,
        close,
        returnToOriginal: (elapsed, muted, volume) => {
          if (!video) return;
          video.currentTime = Math.min(duration - 1, start + elapsed) / 1000;
          video.muted = muted;
          video.volume = volume;
        },
        source: client.url(lead ? media(lead) : mediaPath(item!)),
        ...(lead
          ? {
              protectedSource: true,
              leadGrant: { id: lead.id, revision: lead.revision },
              lead: label(lead),
            }
          : {}),
      },
    });
  }
  return (
    <article className="ev-film">
      {item && m.source && (
        <video
          ref={original}
          className="ev-video"
          aria-label="Your original angle"
          playsInline
          controls
          src={client.url(mediaPath(item)) + '#t=' + m.source.instantMs / 1000}
        />
      )}
      <div className="ev-stack">
        <h3>{title}</h3>
        <p>
          {count === 1 ? seconds(list[0]!.durationMs) : count + ' angles'} <time className="cs-stamp" dateTime={new Date(m.expiry).toISOString()}>Available until {date(m.expiry)}</time>
        </p>
        <button ref={trigger} className="cs-button cs-button--primary" onClick={open}>
          <Icon name={count === 1 ? 'play' : 'frames'} />
          {count === 1 ? 'Watch clip' : count === 2 ? 'Show both sides' : 'Show all angles'}
        </button>
        {message && <p role="status">{message}</p>}
      </div>
      {film &&
        ('session' in film ? (
          <AngleTheater
            session={film.session}
            title={title}
            owner={film.session.lead ?? 'You'}
            selectedMs={film.ms}
            cues={item ? (tracks[item.versionId] ?? []) : []}
          />
        ) : (
          <OneAngle {...film} />
        ))}
    </article>
  );
}
