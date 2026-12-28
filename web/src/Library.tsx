import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Captions, type CaptionCue } from './Captions';
import { ClientApiError, type CountershotClient } from './client';

export interface RecordingItem {
  recordingId: string;
  versionId: string;
  collectionAlias: string;
  perspectiveLabel: string;
  byteSize: number;
  sha256: string;
  durationMs: number;
  displayWidth: number;
  displayHeight: number;
  rotationDeg: number;
  createdAt: string;
}

interface LibraryProps {
  client: CountershotClient;
  role: 'a' | 'b';
  collectionAlias: string;
  selectedId: string | null;
  onSelect: (rec: RecordingItem) => void;
  onRecordingsChange: (items: RecordingItem[]) => void;
  onCuesChange: (version: string, cues: CaptionCue[]) => void;
  onAnnounce: (msg: string) => void;
}

const EXCLUSIVE_MAX_BYTES = 31_457_280;

function formatDuration(ms: number): string {
  const s = ms / 1000;
  return `${s.toFixed(1)} s`;
}

export function Library({
  client,
  role,
  collectionAlias,
  selectedId,
  onSelect,
  onRecordingsChange,
  onAnnounce,
  onCuesChange,
}: LibraryProps) {
  const [items, setItems] = useState<RecordingItem[]>([]);
  const [label, setLabel] = useState(role === 'a' ? "Alex's camera" : 'Contributor camera');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upload = useRef<AbortController | null>(null);
  useEffect(() => () => upload.current?.abort(), []);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    client
      .request<{ items: RecordingItem[] }>('/api/recordings')
      .then((res) => {
        if (!active) return;
        setItems(res.data.items);
        onRecordingsChange(res.data.items);
        if (res.data.items.length > 0 && !selectedId) {
          onSelect(res.data.items[0]!);
        }
      })
      .catch(() => {
        if (active) setError('Could not load your recordings.');
      });
    return () => {
      active = false;
    };
  }, [client, onRecordingsChange, onSelect, selectedId]);

  async function handleUpload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!file) {
      setError('Select an MP4 recording first.');
      return;
    }
    if (file.size >= EXCLUSIVE_MAX_BYTES) {
      setError('Recording must be strictly under 30 MiB (31,457,280 bytes).');
      return;
    }
    const controller = new AbortController();
    upload.current = controller;
    setUploading(true);
    try {
      const csrf = await client.getSession();
      if (!csrf) {
        client.sessionExpired();
        return;
      }
      const response = await fetch('/api/recordings', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'video/mp4',
          'X-CSRF-Token': csrf?.csrfToken ?? '',
          'Idempotency-Key': crypto.randomUUID(),
          'X-Label-Encoding': 'percent-utf8',
          'X-Collection-Alias': encodeURIComponent(collectionAlias || (role === 'a' ? 'alex-local' : 'jo-local')),
          'X-Perspective-Label': encodeURIComponent(label.trim() || (role === 'a' ? "Alex's camera" : 'Contributor camera')),
        },
        body: file,
        signal: controller.signal,
      });
      if (response.status === 401) {
        client.sessionExpired();
        return;
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string; action?: string } | null;
        throw new ClientApiError(response.status, {
          code: 'unprocessable_entity',
          message: body?.message ?? 'Upload failed.',
          action: body?.action ?? 'Use a normal-speed MP4 (H.264/AAC) under 30 MiB.',
        });
      }
      const added = (await response.json()) as RecordingItem;
      if (controller.signal.aborted) return;
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
      const next = [added, ...items.filter((i) => i.recordingId !== added.recordingId)];
      setItems(next);
      onRecordingsChange(next);
      onSelect(added);
      onAnnounce(`Added ${added.perspectiveLabel}.`);
    } catch (err) {
      if (controller.signal.aborted) {
        setError('Upload stopped. Refresh your library to check whether the recording was added.');
      } else if (err instanceof ClientApiError) {
        setError(`${err.message} ${err.action}`);
      } else {
        setError('Could not add recording right now.');
      }
    } finally {
      upload.current = null;
      setUploading(false);
    }
  }

  return (
    <section className="cs-panel cs-panel--wide" aria-labelledby="library-heading">
      <h2 id="library-heading" className="cs-subheading">
        Your recordings
      </h2>
      <p className="cs-hint">
        MP4 (H.264 video, AAC audio), normal speed, strictly under 30 MiB. Originals remain inside your account.
      </p>

      {error ? (
        <p className="cs-alert" role="alert">
          {error}
        </p>
      ) : null}

      <form className="cs-upload-form" onSubmit={(e) => void handleUpload(e)}>
        <div className="cs-inline-fields">
          <div className="cs-field">
            <label htmlFor={`cs-file-${role}`} className="cs-label">
              Recording file (MP4)
            </label>
            <input
              ref={fileRef}
              id={`cs-file-${role}`}
              type="file"
              disabled={uploading}
              accept="video/mp4,.mp4"
              className="cs-file-input"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="cs-field">
            <label htmlFor={`cs-perspective-${role}`} className="cs-label">
              Perspective label
            </label>
            <input
              id={`cs-perspective-${role}`}
              type="text"
              maxLength={80}
              disabled={uploading}
              className="cs-input"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
        </div>
        <button type="submit" className="cs-button cs-button--secondary" disabled={uploading}>
          {uploading ? 'Verifying & adding…' : 'Add recording'}
        </button>
        {uploading ? (
          <button type="button" className="cs-button cs-button--secondary" onClick={() => upload.current?.abort()}>
            Cancel upload
          </button>
        ) : null}
      </form>

      {items.length === 0 ? (
        <p className="cs-muted">No recordings added yet.</p>
      ) : (
        <ul className="cs-recording-list">
          {items.map((item) => {
            const active = item.recordingId === selectedId;
            return (
              <li key={item.versionId} className={`cs-recording-item ${active ? 'is-selected' : ''}`}>
                <div className="cs-recording-row">
                  <button
                    type="button"
                    className="cs-recording-select"
                    onClick={() => onSelect(item)}
                    aria-pressed={active}
                  >
                    <span className="cs-recording-title">{item.perspectiveLabel}</span>
                    <span className="cs-muted cs-tabular">
                      {formatDuration(item.durationMs)} · {item.displayWidth}×{item.displayHeight}
                    </span>
                  </button>
                </div>
                <Captions
                  client={client}
                  onCuesChange={onCuesChange}
                  recordingId={item.recordingId}
                  versionId={item.versionId}
                  durationMs={item.durationMs}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
