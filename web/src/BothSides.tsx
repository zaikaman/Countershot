import { usePeople } from './workspace';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { usePlayback, type Session } from './usePlayback';
import { SharedCaptions, type CaptionCue } from './Captions';
import { PlayerControls } from './PlayerControls';
import { Evidence } from './Evidence';
import { Icon } from './Identity';

export function BothSides({
  session,
  cues,
  selectedMs,
  afterPlayback,
  onViewed,
  backLabel = 'Back to my video',
}: {
  session: Session;
  cues: CaptionCue[];
  selectedMs: number;
  afterPlayback?: ReactNode;
  onViewed?: (() => void) | undefined;
  backLabel?: string;
}) {
  const { a, b } = usePeople();
  const { view, close, original } = session;

  const dialog = useRef<HTMLDialogElement>(null);
  const [angle, setAngle] = useState('Both');
  const [focused, setFocused] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [muted, setMuted] = useState(original?.muted ?? false);
  const [volume, setVolume] = useState(original?.volume ?? 1);
  const { front, side, controller, state, revealed } = usePlayback(session, volume);
  const reachedMark = revealed && view.startA + state.elapsed >= selectedMs;
  useEffect(() => {
    if (reachedMark) onViewed?.();
  }, [reachedMark, onViewed]);

  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  const back = () => {
    controller.current?.dispose();
    // Closing during the initial permission check must leave the source where it was.
    if (revealed) session.returnToOriginal(state.elapsed, muted, volume);
    close();
  };
  const show = revealed;
  return (
    <dialog
      ref={dialog}
      className="cs-theater cs-duet"
      data-opening={!show}
      aria-label="Both sides"
      onCancel={(e) => {
        e.preventDefault();
        back();
      }}
    >
      <div className="cs-theater-head">
        {session.client.prefix === '/sample' && <span>Simulating Alex</span>}
        <button className="cs-button cs-button--secondary" onClick={back}>
          <Icon name="back" /> {backLabel}
        </button>
        <div role="group" aria-label="Camera angle" className="cs-angles" hidden={!show}>
          {['Both', 'Alex', 'Jo'].map((name) => (
            <button
              key={name}
              className="cs-button"
              aria-pressed={angle === name}
              onClick={() => {
                setFocused(true);
                setAngle(name);
              }}
            >
              {session.personal && name !== 'Both' ? (
                <span className="camera-choice">{name === 'Alex' ? view.sourceLabel : view.label}</span>
              ) : name === 'Alex' ? a : name === 'Jo' ? b : name}
            </button>
          ))}
        </div>
      </div>
      <div className="cs-pictures" data-angle={angle} data-ready={show} data-focused={focused}>
        <figure aria-hidden={angle === 'Jo'}>
          <figcaption>
            {session.personal ? view.sourceLabel : <><strong>{a}</strong> <span>{view.sourceLabel}</span></>}
          </figcaption>
          <video
            ref={front}
            src={session.source + '#t=' + view.startA / 1000 + ',' + view.endA / 1000}
            muted={muted}
            playsInline
            preload="auto"
            aria-label={'Original view from ' + a}
            disablePictureInPicture
            disableRemotePlayback
          />
        </figure>
        <figure aria-hidden={angle === 'Alex'}>
          <figcaption>
            {session.personal || view.label === b + '’s camera' ? view.label : <><strong>{b}</strong> <span>{view.label}</span></>}
          </figcaption>
          <video
            ref={side}
            muted
            playsInline
            preload="auto"
            aria-label={'Shared view from ' + b}
            disablePictureInPicture
            disableRemotePlayback
          />
        </figure>
      </div>
      <SharedCaptions cues={cues} view={view} elapsed={state.elapsed} enabled={captions && show} />
      <div role="status" className="cs-player-status">
        {!show && <Icon name={state.phase === 'checking' ? 'lock' : 'frames'} />}
        {state.phase === 'checking'
          ? 'Checking access…'
          : state.phase === 'aligning'
            ? 'Lining up both views…'
            : state.phase === 'blocked'
              ? 'Press Play to start both views.'
              : state.phase === 'ended'
                ? session.personal ? 'End of the moment' : 'End of shared clip'
                : state.phase === 'playing'
                  ? 'Playing'
                  : 'Paused'}
      </div>
      {show && (
        <>
          <PlayerControls
            selectedMs={selectedMs}
            state={state}
            controller={controller}
            view={view}
            muted={muted}
            volume={volume}
            captions={captions}
            toggleCaptions={cues.some(cue => cue.endMs > view.startA && cue.startMs < view.endA) ? () => setCaptions(!captions) : undefined}
            toggleMute={() => {
              if (!volume) setVolume(1);
              setMuted(!muted);
            }}
            changeVolume={(v) => {
              setVolume(v);
              setMuted(v === 0);
            }}
          />
          {state.phase === 'ended' && afterPlayback}
          <Evidence
            view={view}
            personal={session.personal?.match}
            plan={session.personal?.plan}
            chosenMs={selectedMs - view.startA}
            pause={() => controller.current?.pause()}
          />
        </>
      )}
    </dialog>
  );
}
