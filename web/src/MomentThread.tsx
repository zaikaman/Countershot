import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { ApprovedView } from '@shared/contracts';
import { commonWindow } from '@shared/playback';
import type { CountershotClient } from './client';
import type { RecordingItem } from './Library';
import type { PlaybackPosition } from './RequestMoment';
import type { Sent } from './useInbox';
import { SharedCaptions, type CaptionCue } from './Captions';
import { usePlayback, type Session } from './usePlayback';
import { PlayerControls } from './PlayerControls';
import { People } from './workspace';
import { SharedPlayer } from './SharedViews';
import { FollowUp } from './FollowUp';
import { Icon } from './Identity';

export type GroupSession = Session & { name: string; lead?: string };
type Ready = Sent & { release: ApprovedView };
interface Props {
  share: React.ReactNode;
  replies: Sent[];
  name: string;
  client: CountershotClient;
  recording: RecordingItem | undefined;
  original: RefObject<HTMLVideoElement | null>;
  cues: CaptionCue[];
  fallback: RefObject<HTMLButtonElement | null>;
  onReturn: (recording: RecordingItem, position: PlaybackPosition) => void;
  busy: boolean;
  change: (w: Sent, action: 'save' | 'check' | 'cancel', deadlineAt?: string) => void;
}

function theaterAngle(w: Ready, client: CountershotClient, name: string) {
  return {
    name,
    client: client.forFriend(w.friend.id),
    view: w.release,
    base: '/api/wishes/' + encodeURIComponent(w.wishId),
    tag: w.scopeRevision + ':' + w.progressRevision,
  };
}

function Reply({ wish: w, children }: { wish: Sent; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="moment-reply">
      <div className="reply-head">
        <span className="friend-initial" aria-hidden="true">
          {Array.from(w.friend.name)[0]}
        </span>
        <span>
          <strong>{w.release ? 'From' : 'To'} {w.friend.name}</strong>{' '}
          <small>@{w.friend.handle}</small>
        </span>
        <span className={'cs-wish-state' + (w.release ? ' available' : '')}>
          {w.release ? 'Ready to watch' : w.statusMessage.replace(/\bJo\b/g, () => w.friend.name)}
        </span>
        {children && (
          <button
            type="button"
            className="cs-quiet"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Hide details' : 'Details'}
            <span className="cs-sr-only"> for @{w.friend.handle}</span>
          </button>
        )}
      </div>
      <div id={id} className="reply-actions" hidden={!open || !children}>{children}</div>
    </div>
  );
}

export function MomentThread({
  share,
  replies,
  client,
  name,
  recording,
  original,
  cues,
  fallback,
  onReturn,
  busy,
  change,
}: Props) {
  const [session, setSession] = useState<GroupSession | null>(null);
  const [message, setMessage] = useState('');
  const opener = useRef<HTMLButtonElement>(null);
  const recent = replies[0]!;
  const title = recent.confirmedQuestion || 'Your moment';
  const ordered = [...replies].sort(
    (a, b) => a.friend.name.localeCompare(b.friend.name) || a.wishId.localeCompare(b.wishId),
  );
  const ready = ordered.filter((w): w is Ready => !!w.release);
  const first = ready[0];
  const overlap = first ? commonWindow(ready.map((w) => w.release)) : null;
  const source = recording
    ? '/api/recordings/' +
      encodeURIComponent(recording.recordingId) +
      '/media?version=' +
      encodeURIComponent(recording.versionId)
    : '';
  const names = ready.map((w) =>
    ready.filter((other) => other.friend.name === w.friend.name).length > 1
      ? '@' + w.friend.handle
      : w.friend.name,
  );
  const sameQuestion = ordered.every((w) => w.confirmedQuestion === recent.confirmedQuestion);
  const heading = sameQuestion ? title : 'Your moment';
  function open() {
    if (!first || !recording || !overlap) return;
    original.current?.pause();
    const angles = ready.map((w, i) => theaterAngle(w, client, names[i]!));
    setMessage('');
    setSession({
      ...angles[0]!,
      others: angles.slice(1),
      source,
      current: overlap.startA,
      original: original.current,
      play: true,
      returnToOriginal: (elapsed, muted, volume) =>
        onReturn(recording, { timeMs: Math.min(overlap.endA - 1, overlap.startA + elapsed), muted, volume }),
      close: (reason = '') => {
        setMessage(reason);
        setSession(null);
        requestAnimationFrame(() => (opener.current ?? fallback.current)?.focus({ preventScroll: true }));
      },
    });
  }
  function individual(w: Ready) {
    return (
      <People value={{ local: true, a: name, b: w.friend.name }}>
        <SharedPlayer
          key={w.release.grantAlias + ':' + w.progressRevision}
          client={client.forFriend(w.friend.id)}
          fallback={fallback}
          wish={w}
          view={w.release}
          original={original}
          onReturn={onReturn}
          recording={recording}
          cues={cues}
        />
      </People>
    );
  }
  return (
    <li className="inbox-row moment-thread">
      {source ? (
        <video
          muted
          playsInline
          preload="metadata"
          aria-hidden="true"
          src={source + '#t=' + recent.selectedMs / 1000}
        />
      ) : (
        <span className="mail-initial">
          <Icon name="frames" />
        </span>
      )}
      <div className="mail-body">
        <div className="mail-meta">
          <strong>{recording?.perspectiveLabel || 'Your video'}</strong> ·{' '}
          {(recent.selectedMs / 1000).toFixed(1)} s
        </div>
        <h2>{heading}</h2>
        <div className="mail-status">
          <span className={'cs-wish-state' + (ready.length ? ' actionable' : '')}>
            {ready.length} of {ordered.length} replies ready
          </span>
        </div>
      </div>
      <div className="mail-actions">
        {first &&
          (ready.length === 1 ? (
            individual(first)
          ) : overlap && overlap.durationMs > 0 ? (
            <button
              className="cs-button cs-button--primary"
              ref={opener}
              disabled={!recording}
              onClick={open}
            >
              <Icon name="play" />
              Watch {ready.length + 1} angles
            </button>
          ) : (
            <span>Clips don’t overlap</span>
          ))}
        {share}
      </div>
      <div className="moment-replies">
        {message && (
          <p role="alert" className="cs-alert">
            {message}
          </p>
        )}
        {ordered.map((w) => (
          <Reply key={w.wishId} wish={w}>
            {(w.state !== 'closed' || (!sameQuestion && w.confirmedQuestion) || w.safeAction) && (
              <>
                {!sameQuestion && w.confirmedQuestion && <p>{w.confirmedQuestion}</p>}
                {w.safeAction && !w.canSave && (
                  <p className="cs-hint">{w.safeAction.replace(/\bJo\b/g, () => w.friend.name)}</p>
                )}
                {w.release && ready.length > 1 && individual({ ...w, release: w.release })}
                {(w.keepLooking || w.canSave) && (
                  <FollowUp
                    wish={w}
                    busy={busy}
                    act={(action, at) => change(w, action, at)}
                  />
                )}
                {w.state !== 'closed' && !w.canSave && (!w.keepLooking || w.state === 'ready') && (
                  <button className="cs-quiet" disabled={busy} onClick={() => change(w, 'cancel')}>
                    Cancel request
                  </button>
                )}
              </>
            )}
          </Reply>
        ))}
      </div>
      {session && (
        <AngleTheater
          session={session}
          title={heading}
          cues={cues}
          owner={name}
          selectedMs={recent.selectedMs}
        />
      )}
    </li>
  );
}

export function AngleTheater({
  session,
  title,
  cues,
  owner,
  selectedMs,
}: {
  session: GroupSession;
  title: string;
  cues: CaptionCue[];
  owner: string;
  selectedMs: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [focus, setFocus] = useState(-1);
  const [volume, setVolume] = useState(session.original?.volume ?? 1);
  const [muted, setMuted] = useState(session.original?.muted ?? false);
  const [captions, setCaptions] = useState(true);
  const { front, side, extras, state, controller, revealed } = usePlayback(session, volume);
  const angles = [session, ...(session.others ?? [])];
  const view = { ...session.view, ...commonWindow(angles.map((a) => a.view)) };
  const labels = [session.lead ?? 'You', ...angles.map((t) => t.name)];
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const close = () => {
    controller.current?.dispose();
    if (session.cut && session.original) session.returnToOriginal(state.elapsed,muted,volume);
    session.close();
  };
  return (
    <dialog
      className="cs-theater angle-theater"
      data-opening={!revealed}
      ref={dialog}
      aria-label="All angles"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <div>
          <h2>{title}</h2>
          <p>
            {labels.length} angles · {(view.durationMs / 1000).toFixed(1)} s together
          </p>
        </div>
        <button className="cs-button cs-button--secondary" onClick={close}>
          <Icon name="close" />
          Close
        </button>
      </header>
      <div className="angle-grid" data-count={labels.length} data-ready={revealed} data-focus={focus !== -1}>
        {labels.map((label, i) => (
          <div key={i} className="angle-tile" aria-hidden={focus !== -1 && focus !== i}>
            <video
              ref={
                i === 0
                  ? front
                  : i === 1
                    ? side
                    : (node) => {
                        if (node) extras.current.set(i - 2, node);
                        else extras.current.delete(i - 2);
                      }
              }
              src={
                i === 0 && !session.protectedSource
                  ? session.source + '#t=' + view.startA / 1000 + ',' + view.endA / 1000
                  : undefined
              }
              muted={i === 0 ? muted : true}
              aria-label={i === 0 ? 'Original view from ' + owner : 'Shared view from ' + label}
              playsInline
              preload="auto"
              disablePictureInPicture
              disableRemotePlayback
            />
            <button
              type="button"
              aria-label={focus === i ? 'Show all angles' : 'Focus on ' + label}
              tabIndex={focus === -1 || focus === i ? 0 : -1}
              onClick={() => setFocus(focus === i ? -1 : i)}
            >
              <span>{label}</span>
              <Icon name={focus === i ? 'frames' : 'full'} />
            </button>
          </div>
        ))}
      </div>
      <div className="angle-selection" role="group" aria-label="Camera angle" hidden={!revealed}>
        {['All angles', ...labels].map((label, i) => (
          <button
            className="cs-button"
            key={i}
            aria-pressed={focus === i - 1}
            onClick={() => setFocus(i - 1)}
          >
            {label}
          </button>
        ))}
      </div>
      <SharedCaptions cues={cues} view={view} elapsed={state.elapsed} enabled={captions && revealed} />
      <div role="status" className="cs-player-status">
        {!revealed && <Icon name={state.phase === 'checking' ? 'lock' : 'frames'} />}
        {
          {
            checking: 'Checking access…',
            aligning: 'Aligning angles…',
            blocked: 'Press Play to start.',
            ended: 'End of shared clip',
            playing: 'Playing',
            paused: 'Paused',
            failed: '',
            denied: '',
          }[state.phase]
        }
      </div>
      {revealed && (
        <PlayerControls
          {...(session.leadGrant?{soundOwner:session.lead??owner}:{})}
          selectedMs={selectedMs}
          state={state}
          controller={controller}
          view={view}
          volume={volume}
          muted={muted}
          captions={captions}
          toggleCaptions={cues.some(cue => cue.endMs > view.startA && cue.startMs < view.endA) ? () => setCaptions(!captions) : undefined}
          toggleMute={() => {
            if (!volume) setVolume(1);
            setMuted(!muted);
          }}
          changeVolume={(v) => {
            setMuted(v === 0);
            setVolume(v);
          }}
        />
      )}
    </dialog>
  );
}
