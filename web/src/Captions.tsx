import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Icon } from './Identity';
import { ClientApiError, type CountershotClient } from './client';

export interface CaptionCue {
  startMs: number;
  endMs: number;
  text: string;
}

interface CaptionsPayload {
  recordingId: string;
  versionId: string;
  cueRevision: number;
  cues: CaptionCue[];
  updatedAt: string | null;
}

interface CaptionsProps {
  client: CountershotClient;
  title: string;
  recordingId: string;
  versionId: string;
  durationMs: number;
  onCuesChange?: (version: string, cues: CaptionCue[]) => void;
}

function fmtSec(ms: number): string {
  return (ms / 1000).toFixed(3).replace(/0{1,2}$/, '');
}

function nextInterval(cues: CaptionCue[], durationMs: number, startMs: number) {
  for (const cue of cues) {
    if (cue.startMs > startMs) return [startMs, Math.min(startMs + 3000, cue.startMs)] as const;
    startMs = Math.max(startMs, cue.endMs);
  }
  return startMs < durationMs ? [startMs, Math.min(startMs + 3000, durationMs)] as const : null;
}

export function Captions({ client, title, recordingId, versionId, durationMs, onCuesChange }: CaptionsProps) {
  const editor = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [cues, setCues] = useState<CaptionCue[]>([]);
  const [etag, setEtag] = useState<string>('"0"');
  const [start, setStartSec] = useState<string>();
  const [end, setEndSec] = useState<string>();
  const suggested = nextInterval(cues, durationMs, 0);
  const startSec = start ?? (suggested ? fmtSec(suggested[0]) : '');
  const endSec = end ?? (suggested ? fmtSec(suggested[1]) : '');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    client
      .request<CaptionsPayload>(`/api/recordings/${encodeURIComponent(recordingId)}/captions`, {
        cancelKey: `captions-${recordingId}`,
      })
      .then((res) => {
        if (!active) return;
        if (res.data.versionId !== versionId) {
          setError('This recording has changed. Reload your library to open the new version.');
          return;
        }
        setLoaded(true);
        if (reload) setNotice('Captions reloaded. Review the updated track before saving.');
        setCues(res.data.cues);
        setEtag(res.etag ?? `"${res.data.cueRevision}"`);
        onCuesChange?.(versionId, res.data.cues);
      })
      .catch((err) => {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) return;
        setError('Could not load captions for this recording.');
      });
    return () => {
      active = false;
    };
  }, [client, recordingId, versionId, onCuesChange, reload]);

  async function saveCues(nextCues: CaptionCue[]) {
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await client.request<CaptionsPayload>(`/api/recordings/${encodeURIComponent(recordingId)}/captions`, {
        method: 'PUT',
        ifMatch: etag,
        body: { versionId, cues: nextCues },
      });
      setCues(res.data.cues);
      setEtag(res.etag ?? `"${res.data.cueRevision}"`);
      onCuesChange?.(versionId, res.data.cues);
      if (nextCues.length > cues.length) {
        const next = nextInterval(res.data.cues, durationMs, Math.round(Number(endSec) * 1000));
        setStartSec(next ? fmtSec(next[0]) : undefined);
        setEndSec(next ? fmtSec(next[1]) : undefined);
        setText('');
      }
      setNotice('Captions saved privately.');
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 409) {
        setStartSec(startSec);
        setEndSec(endSec);
        setLoaded(false);
        setError('These captions changed. Reload them to review the latest edits. Your draft will stay here.');
      } else if (err instanceof ClientApiError) {
        setError(`${err.message} ${err.action}`);
      } else {
        setError('Could not save captions right now.');
      }
    } finally {
      setSaving(false);
    }
  }

  function handleAddCue(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setNotice(null);
    const sMs = Math.round(Number(startSec) * 1000);
    const eMs = Math.round(Number(endSec) * 1000);
    if (!startSec || !endSec || !Number.isFinite(sMs) || !Number.isFinite(eMs) || sMs < 0 || eMs <= sMs || eMs > durationMs) {
      setError(`Enter times between 0.0 and ${fmtSec(durationMs)} seconds with start before end.`);
      return;
    }
    if (!text.trim()) {
      setError('Enter plain caption text, such as [laughs].');
      return;
    }
    if (cues.some((cue) => sMs < cue.endMs && eMs > cue.startMs)) {
      setError('Choose a time that doesn’t overlap another caption.');
      return;
    }
    const next = [...cues, { startMs: sMs, endMs: eMs, text: text.trim() }].sort((a, b) => a.startMs - b.startMs);
    void saveCues(next);
  }

  function handleRemoveCue(idx: number) {
    const next = cues.filter((_, i) => i !== idx);
    void saveCues(next);
  }

  return (
    <>
      <button
        type="button"
        className="cs-button cs-button--compact"
        aria-describedby={`${heading}-source`}
        aria-haspopup="dialog"
        onClick={() => editor.current?.showModal()}
      >
        <Icon name="captions" />
        {cues.length ? `Private captions (${cues.length})` : loaded ? 'Add private captions' : 'Private captions'}
      </button>
      <dialog ref={editor} className="cs-captions" aria-labelledby={heading} onClose={() => setNotice(null)}>
        <header>
          <h2 id={heading} className="cs-subheading">Private captions</h2>
          <button type="button" aria-label="Close" className="cs-quiet" onClick={() => editor.current?.close()}>
            <Icon name="close" />
          </button>
        </header>
        <p id={`${heading}-source`} className="cs-caption-source">{title} · {fmtSec(durationMs)} s</p>
        <p className="cs-hint">
          Captions stay in your account. We don’t send them to friends or the sound matcher.
        </p>
        {error ? (
          <p className="cs-alert" role="alert">
            {error}
          </p>
        ) : null}
        {error && !loaded && (
          <button
            type="button"
            className="cs-button cs-button--secondary"
            onClick={() => {
              setError(null);
              setReload((n) => n + 1);
            }}
          >
            Reload captions
          </button>
        )}
        {notice ? <p className="cs-status" role="status">{notice}</p> : null}

        {cues.length > 0 && (
          <ul className="cs-cue-list">
            {cues.map((cue, idx) => (
              <li key={`${cue.startMs}-${cue.endMs}-${idx}`} className="cs-cue-item">
                <span className="cs-tabular cs-muted">
                  {fmtSec(cue.startMs)}–{fmtSec(cue.endMs)} s
                </span>
                <span className="cs-cue-text">{cue.text}</span>
                <button
                  type="button"
                  className="cs-button cs-button--secondary cs-button--compact"
                  aria-label={`Remove caption at ${fmtSec(cue.startMs)} seconds`}
                  onClick={() => handleRemoveCue(idx)}
                  disabled={saving || !loaded}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}

        <form className="cs-cue-form" onSubmit={handleAddCue}>
          <div className="cs-cue-times">
            <div className="cs-field">
              <label htmlFor={`cap-start-${recordingId}`} className="cs-label">
                Start (s)
              </label>
              <input
                id={`cap-start-${recordingId}`}
                type="number"
                required
                disabled={saving}
                step="0.001"
                min="0"
                max={fmtSec(durationMs - 1)}
                className="cs-input"
                value={startSec}
                onChange={(e) => setStartSec(e.target.value)}
              />
            </div>
            <div className="cs-field">
              <label htmlFor={`cap-end-${recordingId}`} className="cs-label">
                End (s)
              </label>
              <input
                id={`cap-end-${recordingId}`}
                type="number"
                required
                disabled={saving}
                step="0.001"
                min="0.001"
                max={fmtSec(durationMs)}
                className="cs-input"
                value={endSec}
                onChange={(e) => setEndSec(e.target.value)}
              />
            </div>
          </div>
          <div className="cs-field">
            <label htmlFor={`cap-text-${recordingId}`} className="cs-label">
              Caption text
            </label>
            <input
              id={`cap-text-${recordingId}`}
              type="text"
              maxLength={240}
              disabled={saving}
              className="cs-input"
              placeholder="e.g. [laughs]"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <button type="submit" className="cs-button cs-button--primary" disabled={saving || !loaded}>
            {saving ? 'Saving…' : 'Add caption'}
          </button>
        </form>
      </dialog>
    </>
  );
}

export function SharedCaptions({cues, view, elapsed, enabled}: {
  cues: CaptionCue[];
  view: {startA: number; endA: number};
  elapsed: number;
  enabled: boolean;
}) {
  const active = enabled && cues.find(cue =>
    elapsed >= Math.max(cue.startMs, view.startA) - view.startA &&
    elapsed < Math.min(cue.endMs, view.endA) - view.startA);
  return <p className="cs-shared-caption">{active ? active.text : null}</p>;
}

type UseHit = (ms: number, signal: AbortSignal) => Promise<void>;

// Keyed by the chosen occurrence. Leaving the preview or changing the selection
// cancels the scope check, even if the owner comes back to the same timestamp.
function UseInstant({ ms, onUse }: { ms: number; onUse: UseHit }) {
  const pending = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  async function transfer() {
    const controller = new AbortController();
    pending.current = controller;
    setChecking(true);
    try {
      await onUse(ms, controller.signal);
    } finally {
      if (!controller.signal.aborted) setChecking(false);
    }
  }
  return (
    <div className="speech-selection">
      <strong className="cs-tabular">Selected · {ms / 1000} s</strong>
      <button type="button" className="cs-button cs-button--primary" disabled={checking}
        onClick={() => void transfer()}>
        {checking ? 'Checking access…' : 'Use this instant'}
      </button>
    </div>
  );
}

export function DraftPreview({
  src,
  cues,
  hits,
  phrase,
  onUse,
}: {
  src: string;
  cues: CaptionCue[];
  hits: number[];
  phrase: string;
  onUse?: UseHit | undefined;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [selectedHitMs, selectHit] = useState<number | undefined>(phrase ? hits[0] : undefined);
  const [at, seek] = useState(hits[0] ?? 0);
  const current = cues.find((c) => c.startMs <= at && c.endMs > at);
  return (
    <div className="speech-preview">
      <video
        aria-label="Private draft preview"
        ref={video}
        controls
        muted
        playsInline
        src={src}
        onLoadedMetadata={(e) => {
          e.currentTarget.currentTime = (selectedHitMs ?? at) / 1000;
        }}
        onTimeUpdate={(e) => seek(Math.round(e.currentTarget.currentTime * 1000))}
      />
      <div className="speech-line">{current?.text}</div>
      <p role="status">
        {phrase
          ? hits.length
            ? hits.length + (hits.length === 1 ? ' match' : ' matches') + ' for “' + phrase + '”'
            : 'No matching phrase in this draft. Try fewer words or clear the search to see all lines.'
          : 'Review the timing before using these words.'}
      </p>
      <div className="memory-buttons">
        {(phrase ? hits : cues.map((c) => c.startMs)).map((ms, i) => (
          <button
            type="button"
            className="cs-quiet"
            aria-current={(phrase ? ms === selectedHitMs : current?.startMs === ms) ? 'time' : undefined}
            key={i}
            onClick={() => {
              if (phrase) selectHit(ms);
              if (video.current) {
                video.current.currentTime = ms / 1000;
                seek(ms);
                video.current.focus();
              }
            }}
          >
            {(ms / 1000).toFixed(ms % 10 ? 3 : 2)} s{!phrase && ' · ' + cues[i]!.text}
          </button>
        ))}
      </div>
      {onUse && selectedHitMs !== undefined && (
        <UseInstant key={selectedHitMs} ms={selectedHitMs} onUse={onUse} />
      )}
    </div>
  );
}
