import { usePeople } from './workspace';
import { useEffect, useMemo, useRef, type RefObject, useState, type FormEvent } from 'react';
import type { CaptionCue } from './Captions';
import { ClientApiError, type CountershotClient } from './client';
import type { RecordingItem } from './Library';
import type { WishSummary } from './WishStatus';
import { Icon } from './Identity';

export interface PlaybackPosition {
  timeMs: number;
  muted: boolean;
  volume: number;
}

interface RequestMomentProps {
  recipients?: { id: string; name: string; handle: string; pairAlias: string }[] | undefined;
  videoRef: RefObject<HTMLVideoElement | null>;
  initialPosition: PlaybackPosition | undefined;
  client: CountershotClient;
  pairAlias: string;
  pairActive: boolean;
  recording: RecordingItem;
  cues: CaptionCue[];
  onWishCreated: (wish: WishSummary) => void;
  onAnnounce: (msg: string) => void;
}

function fmtClock(ms: number): string {
  const sec = Math.max(0, ms / 1000);
  return `${sec.toFixed(1)} s`;
}

export function RequestMoment({
  recipients,
  client,
  videoRef,
  initialPosition,
  pairAlias,
  pairActive,
  recording,
  cues,
  onWishCreated,
  onAnnounce,
}: RequestMomentProps) {
  const { b, local } = usePeople();
  const [picked, setPicked] = useState<string[] | null>(null);
  const available = recipients ?? [];
  const chosen =
    picked === null && available.length === 1 ? available : available.filter((f) => picked?.includes(f.id));
  const [progress, setProgress] = useState('');
  const retry = useRef(new Map<string, { key: string; payload: string }>());
  const ready = local ? chosen.length > 0 : pairActive;
  const label = chosen.length === 1 ? chosen[0]!.name : available.length === 0 ? b : 'friends';
  const initialMs = initialPosition?.timeMs ?? Math.floor(recording.durationMs / 2);
  const initialStart = Math.max(0, Math.min(initialMs - 4000, recording.durationMs - 8000));
  const [manual, setManual] = useState(!local);
  function center(ms: number) {
    const first = Math.max(0, Math.min(ms - 4000, recording.durationMs - 8000));
    setStart(String(first / 1000));
    setEnd(String(Math.min(first + 8000, recording.durationMs) / 1000));
  }
  const [currentMs, setCurrentMs] = useState(initialMs);
  const [start, setStart] = useState(String(initialStart / 1000));
  const [end, setEnd] = useState(String(Math.min(recording.durationMs, initialStart + 8000) / 1000));
  const [moment, setMoment] = useState(String(initialMs / 1000));
  const [planning, setPlanning] = useState<{ modelMode: string; modelProvider?: string } | null>(null);
  const [optIn, setOptIn] = useState(false);
  useEffect(() => {
    let active = true;
    void client
      .request<{ modelMode: string; modelProvider?: string }>('/api/consent')
      .then((res) => {
        if (active) setPlanning(res.data);
      })
      .catch(() => {
        if (active) setPlanning({ modelMode: 'unavailable' });
      });
    return () => {
      active = false;
    };
  }, [client]);
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function seek(seconds: string) {
    setMoment(seconds);
    const ms = Math.round(Number(seconds) * 1000);
    if (!seconds || ms < 0 || ms >= recording.durationMs) return;
    if (!manual) center(ms);
    setCurrentMs(ms);
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = ms / 1000;
    }
  }

  const activeCue = useMemo(
    () => cues.find((c) => currentMs >= c.startMs && currentMs < c.endMs)?.text ?? null,
    [cues, currentMs],
  );

  const clampedStart = Math.round(Number(start) * 1000);
  const clampedEnd = Math.round(Number(end) * 1000);
  const instantMs = Math.round(Number(moment) * 1000);
  const valid =
    start !== '' &&
    moment !== '' &&
    end !== '' &&
    clampedStart >= 0 &&
    clampedStart <= instantMs &&
    instantMs < clampedEnd &&
    clampedEnd <= recording.durationMs;
  const percent = (ms: number) => (ms / recording.durationMs) * 100 + '%';

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!valid) {
      setError('Choose a moment at or after the start and before the end of your selection.');
      return;
    }
    videoRef.current?.pause();
    if (!ready || sending) {
      setError('Connect with your partner before asking for another view.');
      return;
    }
    setSending(true);
    try {
      const body = {
        versionId: recording.versionId,
        startMs: Math.round(clampedStart),
        selectedMs: Math.round(instantMs),
        endMs: Math.round(clampedEnd),
        confirmedQuestion: question.trim(),
        ...(optIn && planning?.modelProvider ? { modelConsent: planning.modelProvider } : {}),
      };
      if (!local) {
        const res = await client.request<WishSummary>('/api/wishes', {
          method: 'POST',
          body: { ...body, pairAlias },
        });
        onWishCreated(res.data);
        setOptIn(false);
        onAnnounce(res.data.statusMessage);
        return;
      }
      const sent: WishSummary[] = [];
      const failed: typeof chosen = [];
      const queue = [...chosen];
      const worker = async () => {
        while (queue.length) {
          const friend = queue.shift()!;
          const request = { ...body, pairAlias: friend.pairAlias };
          const payload = JSON.stringify(request);
          const prior = retry.current.get(friend.id);
          const key = prior?.payload === payload ? prior.key : crypto.randomUUID();
          retry.current.set(friend.id, { key, payload });
          try {
            const res = await client
              .forFriend(friend.id)
              .request<WishSummary>('/api/wishes', { method: 'POST', body: request, idempotencyKey: key });
            sent.push(res.data);
            retry.current.delete(friend.id);
          } catch {
            failed.push(friend);
          }
          setProgress(sent.length + failed.length + ' of ' + chosen.length + ' processed');
        }
      };
      await Promise.all([worker(), worker()]);
      if (failed.length) {
        setPicked(failed.map((f) => f.id));
        setError(
          (sent.length ? sent.length + ' sent. ' : '') +
            'Couldn’t send to ' +
            failed.map((f) => f.name).join(', ') +
            '. Only those friends are selected for retry.',
        );
        return;
      }
      setPicked(null);
      onWishCreated(sent[0]!);
      onAnnounce('Sent to ' + chosen.map((f) => f.name).join(', ') + '.');
    } catch (err) {
      if (err instanceof ClientApiError) {
        setError(`${err.message} ${err.action}`);
      } else {
        setError('Could not start search right now.');
      }
    } finally {
      setProgress('');
      setSending(false);
    }
  }

  return (
    <section className="cs-film-stage" aria-labelledby="request-heading">
      <div className="cs-monitor">
        <div className="cs-stage-header">
          <h2 id="request-heading" tabIndex={-1} className="cs-stage-question">
            {recording.perspectiveLabel}
          </h2>
          <span className="cs-muted cs-tabular">
            {fmtClock(currentMs)} / {fmtClock(recording.durationMs)}
          </span>
        </div>

        <div className="cs-matte">
          <video
            ref={videoRef}
            data-version={recording.versionId}
            className="cs-video"
            src={`/api/recordings/${encodeURIComponent(recording.recordingId)}/media?version=${encodeURIComponent(recording.versionId)}`}
            controls
            playsInline
            onLoadedMetadata={(e) => {
              if (initialPosition) {
                e.currentTarget.volume = initialPosition.volume;
                e.currentTarget.muted = initialPosition.muted;
              }
              e.currentTarget.currentTime = currentMs / 1000;
            }}
            onTimeUpdate={(e) => {
              const ms = Math.min(recording.durationMs - 1, Math.round(e.currentTarget.currentTime * 1000));
              if (!manual) center(ms);
              setCurrentMs(ms);
              if (document.activeElement?.id !== 'cs-req-instant') setMoment(String(ms / 1000));
            }}
          />
          {activeCue ? <p className="cs-caption-overlay">{activeCue}</p> : null}
        </div>

        <div className="cs-marker-bar" aria-hidden={!local}>
          {local && (
            <input
              type="range"
              aria-label="Scrub video"
              aria-valuetext={fmtClock(currentMs)}
              min="0"
              max={recording.durationMs - 1}
              step={1}
              value={currentMs}
              onChange={(e) => seek(String(Number(e.target.value) / 1000))}
            />
          )}

          <span className="cs-marker-range" />
          {valid && (
            <span
              className="cs-cut-range"
              style={{ left: percent(clampedStart), width: percent(clampedEnd - clampedStart) }}
            />
          )}
          {instantMs >= 0 && instantMs <= recording.durationMs && (
            <span className="cs-marker-diamond" style={{ left: percent(instantMs) }} />
          )}
        </div>
      </div>

      <form className="cs-panel cs-panel--wide" onSubmit={(e) => void handleSubmit(e)}>
        <p className="cs-subheading">Choose a moment</p>
        <p className="cs-hint">
          {local
            ? 'Play or drag the marker to find the moment. We’ll compare the highlighted sound.'
            : 'Pause on the moment you want to find. Set the start and end of the sound to compare.'}
        </p>

        {error ? (
          <p className="cs-alert" role="alert">
            {error}
          </p>
        ) : null}

        {local && (
          <div className="window-summary">
            <strong>
              {fmtClock(clampedStart)} – {fmtClock(clampedEnd)}
            </strong>
            <button
              type="button"
              className="cs-quiet"
              aria-expanded={manual}
              aria-controls="request-times"
              onClick={() => {
                if (manual) center(currentMs);
                setManual(!manual);
              }}
            >
              {manual ? 'Use automatic timing' : 'Adjust timing'}
            </button>
          </div>
        )}
        <div id="request-times" className="cs-inline-fields cs-inline-fields--three" hidden={!manual}>
          <div className="cs-field">
            <label htmlFor="cs-req-start" className="cs-label">
              Start (s)
            </label>
            <input
              id="cs-req-start"
              type="number"
              required
              step="0.001"
              min="0"
              max={(recording.durationMs - 1) / 1000}
              className="cs-input cs-tabular"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </div>
          <div className="cs-field">
            <label htmlFor="cs-req-instant" className="cs-label">
              Chosen moment (s)
            </label>
            <input
              id="cs-req-instant"
              type="number"
              required
              step="0.001"
              min="0"
              max={(recording.durationMs - 1) / 1000}
              className="cs-input cs-tabular"
              value={moment}
              onChange={(e) => seek(e.target.value)}
            />
          </div>
          <div className="cs-field">
            <label htmlFor="cs-req-end" className="cs-label">
              End (s)
            </label>
            <input
              id="cs-req-end"
              type="number"
              required
              step="0.001"
              min="0"
              max={(recording.durationMs - 0) / 1000}
              className="cs-input cs-tabular"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </div>
        </div>

        {local && available.length > 0 && (
          <fieldset disabled={sending} className="ask-friends">
            <legend className="cs-label">Who should we ask?</legend>
            {available.length > 1 && (
              <button
                className="cs-quiet"
                type="button"
                onClick={() =>
                  setPicked(chosen.length === available.length ? [] : available.map((f) => f.id))
                }
              >
                {chosen.length === available.length ? 'Clear all' : 'Select all'}
              </button>
            )}
            <div className="ask-options">
              {available.map((f) => (
                <label key={f.id} title={'@' + f.handle}>
                  <input
                    type="checkbox"
                    checked={chosen.includes(f)}
                    onChange={(e) =>
                      setPicked(
                        e.currentTarget.checked
                          ? [...chosen.map((c) => c.id), f.id]
                          : chosen.filter((c) => c.id !== f.id).map((c) => c.id),
                      )
                    }
                  />
                  <span className="friend-initial" aria-hidden="true">
                    {Array.from(f.name)[0]}
                  </span>
                  <span>
                    {f.name}
                    {available.some((other) => other.id !== f.id && other.name === f.name)
                      ? ' @' + f.handle
                      : ''}
                  </span>
                  <Icon name={chosen.includes(f) ? 'check' : 'plus'} />
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="cs-field">
          <label htmlFor="cs-req-question" className="cs-label">
            Question for {local ? label : b} (optional)
          </label>
          <input
            id="cs-req-question"
            placeholder="Did you catch his reaction?"
            type="text"
            maxLength={240}
            className="cs-input"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
        </div>

        <p className="cs-hint">
          {local
            ? 'Each friend sees your question and timing. Your video and the recipient list stay private.'
            : b +
              ' receives your question and the timing within this selection. We compare sound patterns once. No video is shared.'}
        </p>
        {planning?.modelProvider ? (
          <label className="cs-checkbox-row">
            <input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} />
            <span>
              Let {planning.modelProvider} suggest the next interval for this request. It receives the signal
              category, allowed actions and attempts left. Your question, recordings and sound patterns stay
              private. A provider charge may apply.
            </span>
          </label>
        ) : planning?.modelMode === 'unavailable' ? (
          <p className="cs-hint">
            Optional planning is unavailable. Search works locally. Ask the operator to check the provider
            settings.
          </p>
        ) : null}
        {(local ? !available.length : !pairActive) ? (
          <p className="cs-hint">
            {local ? (
              <a href="#partner">Connect with your partner to start searching.</a>
            ) : (
              'Connect with Jo and select a recording from your paired collection.'
            )}
          </p>
        ) : null}
        <button type="submit" className="cs-button cs-button--primary" disabled={sending || !ready}>
          <Icon name="frames" />
          {sending
            ? progress || 'Searching sound patterns…'
            : chosen.length > 1
              ? 'Ask ' + chosen.length + ' friends'
              : 'Find another view'}
        </button>
      </form>
    </section>
  );
}
