import { useCallback, useEffect, useRef, useState } from 'react';
import type { CountershotClient } from './client';

interface PrivateReviewItem {
  reviewId: string;
  wishAlias: string;
  versionId: string;
  recordingId: string | null;
  recipientLabel: string;
  question: string;
  perspectiveLabel: string;
  proposedStartMs: number;
  proposedEndMs: number;
  instantOnBMs: number;
  revision: number;
  state: string;
  deadlineAt: string;
  releaseAvailable: false;
  createdAt: string;
}

interface ReviewInboxProps {
  active: boolean;
  client: CountershotClient;
  onAnnounce: (msg: string) => void;
}

export function ReviewInbox({ active, client, onAnnounce }: ReviewInboxProps) {
  const [items, setItems] = useState<PrivateReviewItem[]>([]);
  const [selected, setSelected] = useState<PrivateReviewItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  const opener = useRef<HTMLButtonElement | null>(null);
  const back = useRef<HTMLButtonElement | null>(null);
  const serial = useRef(0);
  const inspecting = useRef<number | null>(null);
  const load = useCallback(async (background = false) => {
    if (!active || (background && inspecting.current !== null)) return;
    const id = ++serial.current;
    try {
      const res = await client.request<{ items: PrivateReviewItem[] }>('/api/reviews', { background });
      if (id !== serial.current) return;
      setError(null);
      setItems(res.data.items);
      setSelected(prev => res.data.items.find(item => item.reviewId === prev?.reviewId) ?? null);
    } catch {
      if (id !== serial.current) return;
      setSelected(null);
      setItems([]);
      setError('Could not verify the requests. Refresh your review queue.');
    }
  }, [client, active]);

  useEffect(() => {
    if (!active) return;
    const first = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => void load(true), 2000);
    return () => {
      serial.current += 1;
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [active, load]);

  async function inspect(item: PrivateReviewItem, button: HTMLButtonElement) {
    const id = ++serial.current;
    inspecting.current = id;
    try {
      const res = await client.request<PrivateReviewItem>(`/api/reviews/${encodeURIComponent(item.reviewId)}`);
      if (id !== serial.current) return;
      opener.current = button;
      setSelected(res.data);
      onAnnounce('Private review opened.');
      window.requestAnimationFrame(() => back.current?.focus());
    } catch {
      if (id === serial.current) void load();
    } finally {
      if (inspecting.current === id) inspecting.current = null;
    }
  }

  return (
    <section className="cs-panel cs-panel--wide" aria-labelledby="review-heading">
      <div className="cs-section-head">
        <h2 id="review-heading" className="cs-subheading">
          Private review queue
        </h2>
        <button
          type="button"
          className="cs-button cs-button--secondary cs-button--compact"
          onClick={() => void load()}
        >
          Refresh reviews
        </button>
      </div>

      {error ? (
        <p className="cs-alert" role="alert">
          {error}
        </p>
      ) : null}

      {items.length === 0 ? (
        <p className="cs-muted">No pending proposals to inspect.</p>
      ) : (
        <ul className="cs-wish-list">
          {items.map((item) => (
            <li key={item.reviewId} className="cs-wish-item">
              <div className="cs-wish-head">
                <span className="cs-wish-state">Private proposal for {item.recipientLabel}</span>
                <span className="cs-muted cs-tabular">
                  {(item.proposedStartMs / 1000).toFixed(1)}–{(item.proposedEndMs / 1000).toFixed(1)} s
                </span>
              </div>
              <p className="cs-hint">
                {item.question || 'Matched moment proposal'} · Source: {item.perspectiveLabel}
              </p>
              <p className="cs-muted">
                Only you can inspect this recording. Nothing has been shared.
              </p>
              <button
                type="button"
                className="cs-button cs-button--secondary cs-button--compact"
                onClick={(event) => void inspect(item, event.currentTarget)}
              >
                Inspect privately
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && selected.recordingId ? (
        <div className="cs-preview-box">
          <div className="cs-stage-header">
            <h3 className="cs-subheading">Inspecting {selected.perspectiveLabel}</h3>
            <button
              type="button"
              className="cs-button cs-button--secondary cs-button--compact"
              ref={back}
              onClick={() => {
                setSelected(null);
                opener.current?.focus();
              }}
            >
              Back to queue
            </button>
          </div>
          <div className="cs-matte">
            <video
              key={selected.reviewId}
              className="cs-video"
              src={`/api/recordings/${encodeURIComponent(selected.recordingId)}/media?version=${encodeURIComponent(selected.versionId)}`}
              onLoadedMetadata={e => { e.currentTarget.currentTime = selected.instantOnBMs / 1000; }}
              controls
              playsInline
            />
          </div>
          <p className="cs-hint cs-tabular">
            Proposed interval: {(selected.proposedStartMs / 1000).toFixed(1)} s to{' '}
            {(selected.proposedEndMs / 1000).toFixed(1)} s · Chosen moment around{' '}
            {(selected.instantOnBMs / 1000).toFixed(1)} s.
          </p>
        </div>
      ) : null}
    </section>
  );
}
