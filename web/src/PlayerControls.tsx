import { usePeople } from './workspace';
import type { RefObject } from 'react';
import type { ApprovedView } from '@shared/contracts';
import type { Playback, PlayerState } from './playback';
import { Icon } from './Identity';

interface Props {
  soundOwner?: string;
  selectedMs?: number;
  state: PlayerState;
  controller: RefObject<Playback | null>;
  view: ApprovedView;
  muted: boolean;
  volume: number;
  captions: boolean;
  toggleCaptions: (() => void) | undefined;
  toggleMute: () => void;
  changeVolume: (value: number) => void;
}

const clock = (ms: number) => (ms / 1000).toFixed(1);

export function PlayerControls({
  soundOwner,
  selectedMs,
  state,
  controller,
  view,
  muted,
  volume,
  captions,
  toggleCaptions,
  toggleMute,
  changeVolume,
}: Props) {
  const { a } = usePeople();
  const speaker = soundOwner ?? a;
  const { phase, elapsed } = state;
  const { durationMs } = view;
  const ended = phase === 'ended';
  const playing = state.wantsPlay;
  const last = durationMs - 1;
  return (
    <div className="cs-transport">
      <div className="cs-scrub cs-tabular">
        <span>{clock(elapsed)} s</span>
        <div className="shared-track">
          {selectedMs !== undefined && (
            <button
              type="button"
              className="moment-pin"
              aria-label="Jump to chosen moment"
              title="Jump to chosen moment"
              style={{ left: ((selectedMs - view.startA) / durationMs) * 100 + '%' }}
              onClick={() => controller.current?.seek(selectedMs - view.startA)}
            />
          )}
          <input
            type="range"
            aria-label="Shared time"
            min={0}
            max={last}
            step={1}
            value={Math.min(elapsed, last)}
            aria-valuetext={clock(elapsed) + ' seconds of ' + clock(durationMs) + ' seconds'}
            onChange={(e) => controller.current?.seek(e.target.valueAsNumber)}
            onKeyDown={(e) => {
              const step = { ArrowRight: 100, ArrowUp: 100, ArrowLeft: -100, ArrowDown: -100 }[e.key];
              if (step !== undefined) {
                e.preventDefault();
                controller.current?.seek(elapsed + step);
              }
            }}
          />
        </div>
        <span>{clock(durationMs)} s</span>
      </div>
      <div className="cs-transport-row">
        <button
          className="cs-button cs-button--primary"
          onClick={() =>
            ended
              ? controller.current?.replay()
              : playing
                ? controller.current?.pause()
                : controller.current?.resume()
          }
        >
          <Icon name={ended ? 'reset' : playing ? 'pause' : 'play'} />
          {ended ? 'Replay' : playing ? 'Pause' : 'Play'}
        </button>
        {!ended && (
          <button className="cs-button cs-button--secondary" onClick={() => controller.current?.replay()}>
            Replay
          </button>
        )}
        {toggleCaptions && <button className="cs-button cs-button--secondary" aria-pressed={captions} onClick={toggleCaptions}>
          Captions
        </button>}
        <button className="cs-button cs-button--secondary" onClick={toggleMute}>
          <Icon name={muted ? 'mute' : 'sound'} /> {muted ? 'Unmute' : 'Mute'}
        </button>
        <input
          type="range"
          aria-label="Volume"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          aria-valuetext={Math.round(volume * 100) + ' percent'}
          onChange={(e) => changeVolume(e.target.valueAsNumber)}
        />
      </div>
      <p className="cs-muted">
        {speaker === 'You' ? 'Sound from your camera' : 'Sound from ' + speaker}
        {speaker !== 'You' && view.sourceLabel && view.sourceLabel !== speaker ? ' (' + view.sourceLabel + ')' : ''}
        {muted || !volume ? ' (muted)' : ''}
      </p>
    </div>
  );
}
