import { Icon } from './Identity';
import { usePeople } from './workspace';
import { useRef } from 'react';
import type { ApprovedView } from '@shared/contracts';

export function Evidence({
  view,
  pause,
  chosenMs,
}: {
  view: ApprovedView;
  pause: () => void;
  chosenMs: number;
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
        <p>
          {b} confirmed the view after watching the cut and approved playback for {a} on{' '}
          {new Date(view.confirmedAt).toLocaleString()}.
        </p>
        <p>
          We compared sound patterns in the two recordings and checked their timing against other possible
          matches. Sound alone can’t tell us who was there.
        </p>
        <p>
          {lag === 0
            ? 'The same sound occurs at the same time on both recording clocks.'
            : 'The same sound occurs ' +
              Math.abs(lag) / 1000 +
              ' seconds ' +
              (lag > 0 ? 'later' : 'earlier') +
              ' on ' +
              b +
              '’s recording clock.'}
        </p>
        <div className="cs-portions cs-tabular">
          <p>Chosen moment · {chosenMs / 1000} s</p>
          <div>
            <strong>
              {a} · {view.sourceLabel}
            </strong>{' '}
            {startA / 1000}–{endA / 1000} s{marker}
          </div>
          <div>
            <strong>
              {b} · {view.label}
            </strong>{' '}
            {(startA + lag) / 1000}–{(endA + lag) / 1000} s{marker}
          </div>
          <p>Shared time 0–{durationMs / 1000} s</p>
        </div>
        <p>
          {adjustmentMs
            ? 'Timing adjustment · Playback starts ' + adjustmentMs + ' ms inside the approved cut.'
            : 'No timing adjustment after approval.'}
        </p>
        <p className="cs-muted">Playback ends {new Date(view.expiry).toLocaleString()}.</p>
      </dialog>
    </div>
  );
}
