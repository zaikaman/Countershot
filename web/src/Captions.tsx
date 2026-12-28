import { useEffect, useState, type FormEvent } from 'react';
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
  recordingId: string;
  versionId: string;
  durationMs: number;
  onCuesChange?: (version: string, cues: CaptionCue[]) => void;
}

function fmtSec(ms: number): string {
  return (ms / 1000).toFixed(3).replace(/0{1,2}$/, '');
}

export function Captions({ client, recordingId, versionId, durationMs, onCuesChange }: CaptionsProps) {
  const [cues, setCues] = useState<CaptionCue[]>([]);
  const [etag, setEtag] = useState<string>('"0"');
  const [startSec, setStartSec] = useState('0.0');
  const [endSec, setEndSec] = useState(fmtSec(Math.min(durationMs, 3000)));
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
      if (nextCues.length > cues.length) setText('');
      setNotice('Captions saved privately.');
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 409) {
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
    const next = [...cues, { startMs: sMs, endMs: eMs, text: text.trim() }].sort((a, b) => a.startMs - b.startMs);
    void saveCues(next);
  }

  function handleRemoveCue(idx: number) {
    const next = cues.filter((_, i) => i !== idx);
    void saveCues(next);
  }

  return (
    <details className="cs-details">
      <summary className="cs-summary">
        Private captions {cues.length === 0 ? '(none yet)' : `(${cues.length})`}
      </summary>
      <div className="cs-details-body">
        <p className="cs-hint">
          Captions stay inside your account and are never sent to the sound matcher. Preserve sounds like [laughs] in
          plain text.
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
        {notice ? <p className="cs-status">{notice}</p> : null}

        {cues.length === 0 ? (
          <p className="cs-muted">No captions attached to this version yet. Add one below if needed for muted viewing.</p>
        ) : (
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
          <div className="cs-inline-fields">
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
              placeholder="[laughs] paper tears"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <button type="submit" className="cs-button cs-button--secondary" disabled={saving || !loaded}>
            {saving ? 'Saving…' : 'Add caption'}
          </button>
        </form>
      </div>
    </details>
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
