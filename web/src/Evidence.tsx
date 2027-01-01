import { Icon } from './Identity';
import { usePeople } from './workspace';
import { useRef } from 'react';
import type { ApprovedView } from '@shared/contracts';
import type { SoloMatch } from '@shared/solo';
import { AgentPlan, type RecordedPlan } from './AgentPlan';

export function Evidence({
  view,
  pause,
  chosenMs,
  personal,
  plan,
}: {
  view: ApprovedView;
  pause: () => void;
  chosenMs: number;
  personal?: SoloMatch | undefined;
  plan?: RecordedPlan | undefined;
}) {
  const { a, b } = usePeople();
  const opener = useRef<HTMLButtonElement>(null);
  const details = useRef<HTMLDialogElement>(null);
  const { sourceLagMs: lag, startA, endA, durationMs, adjustmentMs } = view;
  const marker = (
    <span
      className="cs-marker-diamond"
      aria-hidden="true"
      style={{ left: (chosenMs / durationMs) * 100 + '%' }}
    />
  );
  return (
    <div>
      <button
        ref={opener}
        aria-haspopup="dialog"
        className="cs-quiet"
        onClick={() => {
          pause();
          details.current?.showModal();
        }}
      >
        <Icon name="info" /> How we found this
      </button>
      <dialog
        onCancel={(e) => e.stopPropagation()}
        ref={details}
        className="cs-evidence"
        aria-label="How we found this"
        onClose={() => opener.current?.focus()}
      >
        <div className="cs-section-head">
          <h2 className="cs-subheading">How we found this</h2>
          <button className="cs-button cs-button--secondary" onClick={() => details.current?.close()}>
            Close
          </button>
        </div>
        <ul className="cs-facts">
          {personal ? (
            <li><Icon name="sound" /><span>
              <strong>{personal.supportCount} matching sound cues</strong>
              {personal.joined ? ' in the strongest section. We joined sections with consistent timing.' : ' across the recordings.'}
              {personal.clocksAgree && ' Camera clocks agree within a second.'}
            </span></li>
          ) : (
            <li><Icon name="lock" /><span>
              <strong>{b} approved playback for {a}</strong> after watching the cut.<br /><time className="cs-handle">{new Date(view.confirmedAt).toLocaleString()}</time>
            </span></li>
          )}
          <li><Icon name="clock" /><span>
            {lag === 0
              ? 'Both cameras caught the sound at the same timestamp.'
              : `The sound comes ${Math.abs(lag) / 1000} seconds ${lag > 0 ? 'later' : 'earlier'} in ${b}’s recording.`}
          </span></li>
          {personal && plan && <li><Icon name="discover" /><span><AgentPlan {...plan} inline /></span></li>}
          {!personal && <li><Icon name="sound" /><span>We compared sound and checked alternative timings. Sound alone can’t identify who was there.</span></li>}
        </ul>
        <div className="cs-portions cs-tabular">
          <p>Chosen moment at {chosenMs / 1000} s into playback</p>
          <div>
            <strong>
              {a}<span className="cs-stamp">{view.sourceLabel}</span>
            </strong>{' '}
            <span>
              {startA / 1000}–{endA / 1000} s <span className="cs-stamp">Mark at {(startA + chosenMs) / 1000} s</span>
            </span>
            {marker}
          </div>
          <div>
            <strong>
              {b}<span className="cs-stamp">{view.label}</span>
            </strong>{' '}
            <span>
              {(startA + lag) / 1000}–{(endA + lag) / 1000} s <span className="cs-stamp">Mark at {(startA + lag + chosenMs) / 1000} s</span>
            </span>
            {marker}
          </div>
          <p>
            {personal ? 'Playback' : 'Shared time'} 0–{durationMs / 1000} s
          </p>
        </div>
        {personal && (
          <p className="cs-muted">
            Matched privately on {new Date(personal.foundAt).toLocaleString()}. Both recordings are yours. Sound alone can’t identify who was there.
          </p>
        )}
        {!personal && (
          <>
            <p>
              {adjustmentMs
                ? 'Playback starts ' + adjustmentMs + ' ms inside the approved cut.'
                : 'No timing adjustment after approval.'}
            </p>
            <p className="cs-muted">Playback ends {new Date(view.expiry).toLocaleString()}.</p>
          </>
        )}
      </dialog>
    </div>
  );
}
