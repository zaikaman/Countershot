import { useState } from 'react';

export type Choice = 'approve' | 'wrong_moment' | 'subject_absent' | 'decline';
interface Props {
  recipient: string;
  duration: string;
  ready: boolean;
  staged?: boolean;
  busy: boolean;
  decide: (decision: Choice) => void;
}

export function ReviewActions({ staged, recipient, duration, ready, busy, decide }: Props) {
  const [confirmed, setConfirmed] = useState(false);
  return (
    <div className="cs-decisions">
      {(!staged || ready) && (
        <>
          <label className="cs-checkbox-row">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={!ready || busy}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I can see the requested view in this cut.
          </label>
          <p className="cs-muted">
            Only {recipient} can play this cut with sound. Revoking stops future access. Buffered, downloaded or recorded
            copies may remain.
          </p>
        </>
      )}
      <div className="cs-choice-row">
        {(!staged || ready) && (
          <button
            className="cs-button cs-button--primary"
            disabled={!ready || !confirmed || busy}
            onClick={() => decide('approve')}
          >
            Share {duration} with {recipient}
          </button>
        )}
        <button className="cs-button cs-button--secondary" disabled={busy} onClick={() => decide('decline')}>
          Decline request
        </button>
      </div>
      <p className="cs-muted">
        Decline to close the request, or skip just this recording with a private reason.
      </p>
      <div className="cs-choice-row">
        <button className="cs-button cs-button--secondary" disabled={busy} onClick={() => decide('wrong_moment')}>
          Wrong moment
        </button>
        <button className="cs-button cs-button--secondary" disabled={busy} onClick={() => decide('subject_absent')}>
          Subject absent
        </button>
      </div>
    </div>
  );
}
