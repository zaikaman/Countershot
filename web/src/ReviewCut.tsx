import { usePeople } from './workspace';
import type { CaptionCue } from './Captions';
import { useEffect, useRef, useState } from 'react';
import type { ReviewSummary } from '@shared/contracts';
import type { ApiClient } from './client';
import { ReviewActions, type Choice } from './ReviewActions';

export type Item = ReviewSummary & { recordingId: string; versionId: string };
interface Props {
  item: Item;
  sampleEvent?: boolean;
  client: ApiClient;
  onUpdate: (item: Item) => void;
  onFinish: (message: string) => void;
  onBusy: (busy: boolean) => void;
}

function localTime(iso: string) {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 23);
}

export function ReviewCut({ item, sampleEvent, client, onUpdate, onFinish, onBusy }: Props) {
  const [openedAt] = useState(() => Date.now());
  const [start, setStart] = useState(String(item.startMs / 1000));
  const [end, setEnd] = useState(String(item.endMs / 1000));
  const [label, setLabel] = useState(item.label);
  const [sharing, setSharing] = useState(false);
  const [deadline, setDeadline] = useState(localTime(item.expiry));
  const [dirty, setDirty] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [played, setPlayed] = useState(false);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const preview = useRef<HTMLButtonElement>(null);
  const [cues, setCues] = useState<CaptionCue[]>([]);
  const [sourceMs, setSourceMs] = useState(item.instantOnBMs);
  useEffect(() => {
    if (!client.prefix && !sampleEvent) return;
    const abort = new AbortController();
    client
      .request<{ cues: CaptionCue[] }>(
        '/api/recordings/' + item.recordingId + '/captions?version=' + item.versionId,
        { signal: abort.signal },
      )
      .then((r) => setCues(r.data.cues))
      .catch(() => setCues([]));
    return () => abort.abort();
  }, [client, item.recordingId, item.versionId, sampleEvent]);
  const pending = useRef(false);
  const { a: recipientLabel } = usePeople();
  const { revision, reviewId, previewDigest, instantOnBMs, proposedStartMs, proposedEndMs } = item;
  const exact = !dirty && item.previewState === 'ready' && !!previewDigest;
  useEffect(() => {
    // Rendering remounts the editor. Keep the next action and the cut together on small screens.
    if (exact && document.activeElement === document.body) {
      preview.current?.focus({ preventScroll: true });
      video.current?.scrollIntoView({ block: sampleEvent ? 'start' : 'center' });
    }
  }, [exact, sampleEvent]);
  const cueMs = exact ? item.startMs + Math.round(elapsed * 1000) : sourceMs;
  const cue = cues.find((c) => cueMs >= c.startMs && cueMs < c.endMs);
  const u = Math.round(Number(start) * 1000),
    v = Math.round(Number(end) * 1000);
  const valid =
    !!start &&
    !!end &&
    u >= proposedStartMs &&
    v <= proposedEndMs &&
    u <= instantOnBMs &&
    v > instantOnBMs &&
    v - u >= 40 &&
    !!label.trim() &&
    Date.parse(deadline) > openedAt &&
    Date.parse(deadline) <= Date.parse(item.deadlineAt);
  const duration = valid ? (v - u) / 1000 : 0;
  const base = '/api/reviews/' + reviewId;
  const position = (ms: number) => (100 * (ms - proposedStartMs)) / (proposedEndMs - proposedStartMs) + '%';
  const edit = () => {
    video.current?.pause();
    setPlaying(false);
    setElapsed(0);
    setDirty(true);
    setAck(false);
    setPlayed(false);
    setError('');
  };
  const fail = () => {
    video.current?.pause();
    setPlaying(false);
    setElapsed(0);
    setAck(false);
    setPlayed(false);
    setError('Playback stopped. Prepare the cut again to verify it.');
  };
  async function submit(action: 'preview' | 'acknowledge' | Choice) {
    if (pending.current) return;
    if (action !== 'acknowledge') video.current?.pause();
    pending.current = true;
    setBusy(true);
    onBusy(true);
    setError('');
    const terms = { reviewRevision: revision, previewDigest };
    const path = action === 'preview' || action === 'acknowledge' ? action : 'decision';
    try {
      const body =
        action === 'preview'
          ? { startMs: u, endMs: v, label, expiry: new Date(deadline).toISOString() }
          : action === 'acknowledge'
            ? terms
            : action === 'approve'
              ? {
                  ...terms,
                  decision: action,
                  recipientLabel: item.recipientLabel,
                  rights: item.rights,
                  previewConfirmed: ack,
                  subjectConfirmed: true,
                }
              : { reviewRevision: revision, decision: action };
      const r = await client.request<Item>(base + '/' + path, {
        method: 'POST',
        body,
        ifMatch: String(revision),
      });
      if (action === 'preview') onUpdate(r.data);
      else if (action === 'acknowledge') setAck(true);
      else
        onFinish(
          action === 'approve'
            ? 'Shared with ' + recipientLabel + '.'
            : action === 'decline'
              ? 'Request declined.'
              : 'Recording skipped. Checking other views.',
        );
    } catch {
      setAck(false);
      setError('Could not confirm this change. Refresh reviews and check shared views before trying again.');
    } finally {
      pending.current = false;
      setBusy(false);
      onBusy(false);
    }
  }
  function endpoint(which: 'start' | 'end') {
    const first = which === 'start',
      value = first ? start : end,
      update = first ? setStart : setEnd;
    const min = first ? proposedStartMs : instantOnBMs + 1,
      max = first ? instantOnBMs : proposedEndMs;
    const step = (direction: number) => {
      edit();
      update(String(Math.max(min, Math.min(max, Math.round(Number(value) * 1000) + direction * 100)) / 1000));
    };
    return (
      <div>
        <label className="cs-label" htmlFor={'cut-' + which}>
          Cut {which} (s)
        </label>
        <div className="cs-step">
          <button
            className="cs-button cs-button--secondary"
            aria-label={'Move ' + which + ' earlier'}
            disabled={busy || Number(value) * 1000 <= min}
            onClick={() => step(-1)}
          >
            −
          </button>
          <input
            className="cs-input cs-tabular"
            type="number"
            id={'cut-' + which}
            min={min / 1000}
            max={max / 1000}
            step=".001"
            value={value}
            disabled={busy}
            onChange={(e) => {
              edit();
              update(e.target.value);
            }}
          />
          <button
            className="cs-button cs-button--secondary"
            aria-label={'Move ' + which + ' later'}
            disabled={busy || Number(value) * 1000 >= max}
            onClick={() => step(1)}
          >
            +
          </button>
        </div>
      </div>
    );
  }
  const trimFields = (
    <div className="cs-trim-fields">
      {endpoint('start')}
      {endpoint('end')}
    </div>
  );
  const sharingFields = (
    <div className="cs-trim-fields">
      <label className="cs-label">
        Shared label
        <input
          className="cs-input"
          maxLength={80}
          value={label}
          disabled={busy}
          onChange={(e) => {
            edit();
            setLabel(e.target.value);
          }}
        />
      </label>
      <label className="cs-label">
        Access ends (local time)
        <input
          className="cs-input"
          type="datetime-local"
          step="0.001"
          max={localTime(item.deadlineAt)}
          disabled={busy}
          value={deadline}
          onChange={(e) => {
            edit();
            setDeadline(e.target.value);
          }}
        />
      </label>
    </div>
  );
  return (
    <div className="cs-cut" data-preview={exact}>
      <div className="cs-monitor">
        <p className="cs-stage-question">{item.question || 'Did you catch this moment?'}</p>
        <p className="cs-muted">
          {recipientLabel}’s mark is at {instantOnBMs / 1000} s.{' '}
          {sampleEvent
            ? exact
              ? 'Play the full preview with sound before deciding whether to share.'
              : 'Keep or trim these seconds, then choose “Preview cut”. Only you can see it.'
            : exact
              ? 'Play the whole cut to check the picture and sound.'
              : 'Trim either end. Your preview stays private.'}
        </p>
        <div className="cs-matte">
          {exact ? (
            <video
              className="cs-video"
              playsInline
              ref={video}
              key={revision}
              aria-label="Exact cut with sound"
              src={client.url(base + '/media?revision=' + revision)}
              preload="auto"
              disablePictureInPicture
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onTimeUpdate={(e) => setElapsed(e.currentTarget.currentTime)}
              onEnded={(e) => {
                const v = e.currentTarget;
                if (
                  !v.muted &&
                  v.volume > 0 &&
                  v.played.length === 1 &&
                  v.played.start(0) < 0.05 &&
                  v.played.end(0) >= duration - 0.05
                )
                  setPlayed(true);
                else fail();
              }}
              onError={fail}
              onVolumeChange={(e) => {
                if (e.currentTarget.muted || !e.currentTarget.volume) fail();
              }}
            />
          ) : (
            <video
              className="cs-video"
              ref={video}
              key="source"
              aria-label="Private recording"
              onTimeUpdate={(e) => setSourceMs(Math.round(e.currentTarget.currentTime * 1000))}
              playsInline
              src={
                client.url('/api/recordings/') +
                item.recordingId +
                '/media?version=' +
                item.versionId +
                '#t=' +
                proposedStartMs / 1000 +
                ',' +
                proposedEndMs / 1000
              }
              onLoadedMetadata={(e) => {
                e.currentTarget.currentTime = instantOnBMs / 1000;
              }}
              controls
            />
          )}
          {cue && <p className="cs-caption-overlay">{cue.text}</p>}
        </div>
        {exact ? (
          <div className="cs-choice-row">
            <button
              ref={preview}
              className="cs-button cs-button--primary"
              disabled={busy}
              onClick={() => {
                const v = video.current!;
                if (!v.paused) {
                  v.pause();
                  return;
                }
                if (v.ended || error) v.currentTime = 0;
                setError('');
                v.muted = false;
                void v.play().catch(fail);
              }}
            >
              {playing
                ? 'Pause preview'
                : elapsed > 0 && elapsed < duration
                  ? 'Resume preview'
                  : 'Play preview with sound'}
            </button>
            <span className="cs-tabular">
              {elapsed.toFixed(1)} / {duration} s
            </span>
          </div>
        ) : null}
        <div className="cs-marker-bar" aria-hidden="true">
          <div className="cs-marker-range" />
          {valid ? (
            <span
              className="cs-cut-range"
              style={{ left: position(u), width: position(proposedStartMs + v - u) }}
            />
          ) : null}
          <span className="cs-marker-diamond" style={{ left: position(instantOnBMs) }} />
        </div>
      </div>
      <div className="cs-cut-tools">
        <h4 className="cs-subheading">{valid ? duration + ' s for ' + recipientLabel : 'Your cut'}</h4>
        {sampleEvent ? (
          <>
            <div className="cut-mode" role="group" aria-label="Edit clip">
              <button type="button" aria-pressed={!sharing} onClick={() => setSharing(false)}>Trim clip</button>
              <button type="button" aria-pressed={sharing} onClick={() => setSharing(true)}>Label and access</button>
            </div>
            {sharing ? sharingFields : trimFields}
          </>
        ) : <>{trimFields}{sharingFields}</>}
        <div className="cs-choice-row">
          <button
            hidden={sampleEvent && exact && !error}
            className={exact ? 'cs-button cs-button--secondary' : 'cs-button cs-button--primary'}
            disabled={!valid || busy || item.previewState === 'rendering'}
            onClick={() => void submit('preview')}
          >
            Preview cut
          </button>
          <span className="cs-muted cs-tabular" role="status">
            {busy || item.previewState === 'rendering'
              ? 'Checking your cut…'
              : !valid
                ? 'Keep the chosen moment, a label and a valid deadline.'
                : item.previewState === 'failed'
                  ? 'Preview failed. Adjust the interval and try again.'
                  : <><strong>{duration} s</strong> for playback only until {new Date(deadline).toLocaleString()}</>}
          </span>
        </div>
        {error ? (
          <p role="alert" className="cs-alert">
            {error}
          </p>
        ) : null}
        {(!sampleEvent || exact) && (
          <label className="cs-checkbox-row">
            <input
              type="checkbox"
              checked={ack}
              disabled={!exact || !played || busy}
              onChange={(e) => {
                setAck(e.target.checked);
                if (e.target.checked) void submit('acknowledge');
              }}
            />
            I reviewed the picture and sound from start to finish.
          </label>
        )}
        <ReviewActions
          staged={!!sampleEvent}
          key={String(ack)}
          ready={ack && played && exact && valid}
          busy={busy}
          recipient={recipientLabel}
          duration={valid ? duration + ' second' + (duration === 1 ? '' : 's') : 'cut'}
          decide={(action) => void submit(action)}
        />
      </div>
    </div>
  );
}
