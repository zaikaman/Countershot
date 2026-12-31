import { usePeople } from './workspace';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiClient } from './client';

import { ReviewCut, type Item as PrivateReviewItem } from './ReviewCut';
import { Icon } from './Identity';

interface ReviewInboxProps {
  sampleEvent?: boolean;
  active: boolean;
  onCount?: (count: number) => void;
  client: ApiClient;
  onAnnounce: (msg: string) => void;
}

export function ReviewInbox(props: ReviewInboxProps) {
  return <ReviewQueue key={props.active ? 'active' : 'inactive'} {...props} />;
}

function ReviewQueue({ active, client, onAnnounce, onCount,sampleEvent }: ReviewInboxProps) {
  const { a } = usePeople();
  const [items, setItems] = useState<PrivateReviewItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<PrivateReviewItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => onCount?.(active ? items.length : 0), [items, active, onCount]);
  const busy = useRef(false);
  const [locked, setLocked] = useState(false);
  const refresh = useRef<HTMLButtonElement>(null);
  const [message, setMessage] = useState('');
  const opener = useRef<HTMLButtonElement | null>(null);
  const back = useRef<HTMLButtonElement | null>(null);
  const serial = useRef(0);
  const loading = useRef<number | null>(null);
  const inspecting = useRef<number | null>(null);
  const load = useCallback(
    async (background = false) => {
      if (!active || busy.current || (background && (inspecting.current !== null || loading.current !== null)))
        return;
      const id = ++serial.current;
      loading.current = id;
      try {
        const res = await client.request<{ items: PrivateReviewItem[] }>('/api/reviews', { background });
        if (id !== serial.current || busy.current) return;
        setError(null);
        setItems(res.data.items);
        setLoaded(true);
        setSelected((prev) => res.data.items.find((item) => item.reviewId === prev?.reviewId) ?? null);
      } catch {
        if (id !== serial.current) return;
        setSelected(null);
        setItems([]);
        setError('Could not verify the requests. Refresh your review queue.');
      } finally {
        if (loading.current === id) loading.current = null;
      }
    },
    [client, active],
  );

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
      setMessage('');
      setSelected(res.data);
      onAnnounce('Private review opened.');
      window.requestAnimationFrame(() => {
        if (document.activeElement === button || document.activeElement === document.body)
          back.current?.focus();
      });
    } catch {
      if (id === serial.current) void load();
    } finally {
      if (inspecting.current === id) inspecting.current = null;
    }
  }

  return (
    <section className="cs-panel cs-panel--wide cs-inbox" aria-labelledby="review-heading">
      <div className="cs-section-head">
        <h2 id="review-heading" className={selected ? 'cs-sr-only' : 'cs-subheading'}>
          {sampleEvent?'The first look':'Private review queue'}
        </h2>
        {selected && (
          <>
            <button
              type="button"
              className="cs-button cs-button--secondary cs-button--compact"
              ref={back}
              disabled={locked}
              onClick={() => {
                setSelected(null);
                requestAnimationFrame(() => opener.current?.focus());
              }}
            >
              <Icon name="back" /> Back to queue
            </button>
            <h3 className="cs-inspecting">{selected.perspectiveLabel}</h3>
          </>
        )}
        {active && <button
          type="button"
          className="cs-button cs-button--secondary cs-button--compact"
          disabled={locked}
          ref={refresh}
          onClick={() => void load()}
        >
          <Icon name="reset" /> Refresh reviews
        </button>}
      </div>

      {message ? (
        <p className="cs-status" role="status">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="cs-alert" role="alert">
          {error}
        </p>
      ) : null}

      {error ? null : !active ? (
        <p className="cs-muted">Reviews are available when both people allow searches.</p>
      ) : !loaded ? (
        <p className="cs-muted" role="status">Checking for clips to review…</p>
      ) : items.length === 0 ? (
        <p className="cs-muted">{sampleEvent?'No new clips from Box to review.':'No pending proposals to inspect.'}</p>
      ) : (
        <ul className="cs-wish-list" hidden={!!selected}>
          {items.map((item) => (
            <li key={item.reviewId} className="cs-wish-item">
              <div className="cs-wish-head">
                <span className="cs-wish-state">Private proposal for {a}</span>
                <span className="cs-muted cs-tabular">
                  {(item.proposedStartMs / 1000).toFixed(1)}–{(item.proposedEndMs / 1000).toFixed(1)} s
                </span>
              </div>
              <p className="cs-subheading">{item.question || 'Did you catch this moment?'}</p>
              <p className="cs-hint">
                {item.perspectiveLabel} · Only you can see this recording.{' '}
                {sampleEvent ? 'Check the reaction and trim the clip before sharing.' : 'Nothing has been shared.'}
              </p>
              <button
                type="button"
                className="cs-button cs-button--primary"
                disabled={locked}
                onClick={(event) => void inspect(item, event.currentTarget)}
              >
                <Icon name="lock" /> Inspect privately
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && selected.recordingId ? (
        <div className="cs-preview-box">
          <ReviewCut
            key={selected.reviewId + ':' + selected.revision + ':' + selected.previewState}
            item={selected}
            sampleEvent={!!sampleEvent}
            client={client}
            onBusy={(value) => {
              setLocked(value);
              busy.current = value;
              if (value) serial.current++;
            }}
            onUpdate={(next) => {
              setSelected(next);
              onAnnounce('Verified cut ready. Play it before sharing.');
            }}
            onFinish={(text) => {
              setMessage(text);
              onAnnounce(text);
              setSelected(null);
              setItems((current) => current.filter((item) => item.reviewId !== selected.reviewId));
              window.requestAnimationFrame(() => {
                if (document.activeElement === document.body) refresh.current?.focus();
              });
              window.setTimeout(() => void load(), 0);
            }}
          />
        </div>
      ) : null}
    </section>
  );
}
