import { usePeople } from './workspace';
import { useEffect, useMemo, type RefObject, useState, type FormEvent } from 'react';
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
    if (!pairActive) {
      setError('Connect with your partner before asking for another view.');
      return;
    }
    setSending(true);
    try {
      const res = await client.request<WishSummary>('/api/wishes', {
        method: 'POST',
        body: {
          pairAlias,
          versionId: recording.versionId,
          startMs: Math.round(clampedStart),
          selectedMs: Math.round(instantMs),
          endMs: Math.round(clampedEnd),
          confirmedQuestion: question.trim(),
          ...(optIn && planning?.modelProvider ? { modelConsent: planning.modelProvider } : {}),
        },
      });
      onWishCreated(res.data);
      setOptIn(false);
      onAnnounce(res.data.statusMessage);
    } catch (err) {
      if (err instanceof ClientApiError) {
        setError(`${err.message} ${err.action}`);
      } else {
        setError('Could not start search right now.');
      }
    } finally {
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
              onClick={() => {
                if (manual) center(currentMs);
                setManual(!manual);
              }}
            >
              {manual ? 'Use automatic timing' : 'Adjust timing'}
            </button>
          </div>
        )}
        <div className="cs-inline-fields cs-inline-fields--three" hidden={!manual}>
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

        <div className="cs-field">
          <label htmlFor="cs-req-question" className="cs-label">
            Question for {b} (optional)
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
          {b} receives your question and the timing within this selection. We compare sound patterns once. No
          video is shared.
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
        {!pairActive ? (
          <p className="cs-hint">
            {local ? (
              <a href="#partner">Connect with your partner to start searching.</a>
            ) : (
              'Connect with Jo and select a recording from your paired collection.'
            )}
          </p>
        ) : null}
        <button type="submit" className="cs-button cs-button--primary" disabled={sending || !pairActive}>
          <Icon name="frames" />
          {sending ? 'Searching sound patterns…' : 'Find another view'}
        </button>
      </form>
    </section>
  );
}
