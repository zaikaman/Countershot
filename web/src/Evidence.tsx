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
        {personal ? (
          <p>
            {plan && (
              <>
                <AgentPlan {...plan} inline />{' '}
              </>
            )}
            {personal.joined
              ? `The strongest section had ${personal.supportCount} matching sound cues. We joined sections where the timing stayed consistent.`
              : `We found ${personal.supportCount} matching sound cues and checked other possible timings.`}
            {personal.clocksAgree && ' The recorded start times also agree with the sound alignment to within a second.'}
          </p>
        ) : (
          <p>
            {b} confirmed the view after watching the cut and approved playback for {a} on{' '}
            {new Date(view.confirmedAt).toLocaleString()}.
          </p>
        )}
        {!personal && (
          <p>
            We compared sound patterns in the two recordings and checked their timing against other possible
            matches. Sound alone can’t tell us who was there.
          </p>
        )}
        <p>
          {lag === 0
            ? 'The same sound occurs at the same time on both recording clocks.'
            : `The same sound comes ${Math.abs(lag) / 1000} seconds ${lag > 0 ? 'later' : 'earlier'} in ${b}’s recording.`}
        </p>
        <div className="cs-portions cs-tabular">
          <p>Chosen moment · {chosenMs / 1000} s into playback</p>
          <div>
            <strong>
              {a} · {view.sourceLabel}
            </strong>{' '}
            <span>
              {startA / 1000}–{endA / 1000} s · Mark at {(startA + chosenMs) / 1000} s
            </span>
            {marker}
          </div>
          <div>
            <strong>
              {b} · {view.label}
            </strong>{' '}
            <span>
              {(startA + lag) / 1000}–{(endA + lag) / 1000} s · Mark at {(startA + lag + chosenMs) / 1000} s
            </span>
            {marker}
          </div>
          <p>
            {personal ? 'Playback' : 'Shared time'} 0–{durationMs / 1000} s
          </p>
        </div>
        {personal && (
          <p className="cs-muted">
            Found {new Date(personal.foundAt).toLocaleString()}. Both recordings are yours. No one else
            received a clip. Sound alone can’t tell us who was there.
          </p>
        )}
        {!personal && (
          <>
            <p>
              {adjustmentMs
                ? 'Timing adjustment · Playback starts ' + adjustmentMs + ' ms inside the approved cut.'
                : 'No timing adjustment after approval.'}
            </p>
            <p className="cs-muted">Playback ends {new Date(view.expiry).toLocaleString()}.</p>
          </>
        )}
      </dialog>
    </div>
  );
}
