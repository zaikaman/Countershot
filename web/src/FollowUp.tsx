import { useId, useState } from 'react';
import { Icon } from './Identity';
import type { WishSummary } from './WishStatus';
import type { RecordingItem } from './Library';

function localInput(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
const display = (at: string) =>
  new Date(at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });

export function FollowUp({
  wish: w,
  recording,
  busy,
  act,
}: {
  wish: WishSummary;
  recording?: RecordingItem | undefined;
  busy: boolean;
  act: (action: 'save' | 'check' | 'cancel', deadlineAt?: string) => void;
}) {
  const [custom, setCustom] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const historyId = useId();
  const date = custom ?? localInput(new Date(w.deadlineAt));
  const complete = w.history?.find((h) => ['review', 'waiting'].includes(h.outcome));
  const secondary = 'cs-button cs-button--secondary';
  if (w.canSave)
    return (
      <form
        className="cs-follow"
        onSubmit={(e) => {
          e.preventDefault();
          const chosen = new Date(date);
          if (
            custom !== null &&
            (!Number.isFinite(chosen.getTime()) || chosen.getTime() <= Date.now() || localInput(chosen) !== date)
          ) {
            setInvalid(true);
            return;
          }
          act('save', custom === null ? undefined : chosen.toISOString());
        }}
      >
        <label className="cs-field cs-label">
          Look until
          <input
            type="datetime-local"
            className="cs-input"
            required
            value={date}
            max={localInput(new Date(w.deadlineAt))}
            onChange={(e) => {
              setInvalid(false);
              setCustom(e.target.value);
            }}
          />
        </label>
        <p className="cs-hint">
          Times use {Intl.DateTimeFormat().resolvedOptions().timeZone.replaceAll('_', ' ')}. The deadline follows your
          local time zone when you travel. Checks run every 15 minutes until the deadline or the end of your pairing.
        </p>
        {invalid ? <p role="alert">Choose a valid future time.</p> : null}
        <div className="cs-follow-actions">
          <button disabled={busy} className="cs-button cs-button--primary">
            {busy ? 'Confirming…' : custom === null ? 'Keep looking for 7 days' : 'Keep looking until then'}
          </button>
          <button disabled={busy} type="button" className={secondary} onClick={() => act('cancel')}>
            Finish here
          </button>
        </div>
      </form>
    );
  if (!w.keepLooking || w.state === 'ready' || w.state === 'closed') return null;
  return (
    <div className="cs-follow">
      <div className="cs-follow-summary">
        {recording ? (
          <video
            aria-hidden="true"
            muted
            playsInline
            preload="metadata"
            src={
              '/api/recordings/' +
              encodeURIComponent(recording.recordingId) +
              '/media?version=' +
              encodeURIComponent(recording.versionId) +
              '#t=' +
              w.selectedMs / 1000
            }
          />
        ) : null}
        <div>
          {w.nextCheckAt ? (
            <p>
              Next check <time dateTime={w.nextCheckAt}>{display(w.nextCheckAt)}</time>
            </p>
          ) : null}
          <p className="cs-muted">Until {display(w.deadlineAt)}</p>
          {complete ? <p className="cs-hint">Last complete check {display(complete.at)}</p> : null}
        </div>
      </div>
      <div className="cs-follow-actions">
        {['waiting', 'incomplete'].includes(w.state) ? (
          <button type="button" className="cs-button cs-button--primary" disabled={busy} onClick={() => act('check')}>
            {busy ? 'Checking…' : 'Check now'}
          </button>
        ) : null}
        {w.history.length > 0 && (
          <button
            type="button"
            className={secondary}
            aria-expanded={showHistory}
            aria-controls={historyId}
            onClick={() => setShowHistory(!showHistory)}
          >
            <Icon name="clock" /> {showHistory ? 'Hide history' : 'View history'}
          </button>
        )}
        <button type="button" className="cs-quiet" disabled={busy} onClick={() => act('cancel')}>
          Cancel wish
        </button>
      </div>
      <ol id={historyId} className="cs-history" hidden={!showHistory || !w.history.length}>
        {w.history.map((event, index) => (
          <li key={index}>
            <div>
              <strong>{event.trigger === 'scheduled' ? 'Scheduled check' : 'Manual check'}</strong>
              <time dateTime={event.at}>{display(event.at)}</time>
            </div>
            {event.outcome === 'waiting'
              ? 'No new view'
              : event.outcome === 'review'
                ? 'Waiting for a reply'
                : event.outcome === 'paused'
                  ? 'Paused'
                  : 'Incomplete'}
          </li>
        ))}
      </ol>
    </div>
  );
}
