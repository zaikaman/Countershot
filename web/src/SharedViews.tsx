import { useEffect, useRef, useState } from 'react';
import type { ApprovedView, PlayPermission } from '@shared/contracts';
import type { CountershotClient } from './client';
import type { WishSummary } from './WishStatus';

interface Share {
  grantAlias: string;
  revision: number;
  status: 'active' | 'revoked' | 'expired';
  cleanup: string;
  label?: string;
  recipientLabel?: string;
  expiry: string;
}

export function SharedViews({ client, announce }: { client: CountershotClient; announce: (message: string) => void }) {
  const [items, setItems] = useState<Share[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    const { signal } = controller;
    const poll = async () => {
      try {
        const reply = await client.request<{ items: Share[] }>('/api/grants', { background: true, signal });
        if (signal.aborted) return;
        setItems(reply.data.items);
        setError('');
      } catch {
        if (signal.aborted) return;
        setError('Could not check shared views. Retrying shortly.');
      }
      timer = window.setTimeout(poll, 1500);
    };
    let timer = window.setTimeout(poll, 0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [client, busy]);
  async function revoke(item: Share) {
    setBusy(true);
    try {
      await client.request('/api/grants/' + item.grantAlias, { method: 'DELETE', ifMatch: String(item.revision) });
      setItems((rows) =>
        rows.map((row) =>
          row.grantAlias === item.grantAlias ? { ...row, status: 'revoked', cleanup: 'pending' } : row,
        ),
      );
      announce('Access revoked.');
    } catch {
      setError('Could not confirm revocation. Check access and retry.');
    } finally {
      setBusy(false);
    }
  }
  if (!items.length && !error) return null;
  return (
    <section className="cs-panel cs-panel--wide" aria-labelledby="shares">
      <h2 className="cs-subheading" id="shares">
        Shared views
      </h2>
      {error ? (
        <p className="cs-alert" role="alert">
          {error}
        </p>
      ) : null}
      <ul className="cs-wish-list">
        {items.map((item) => (
          <li key={item.grantAlias} className="cs-wish-item">
            {item.status === 'active' ? (
              <>
                <strong>
                  {item.label} · {item.recipientLabel}
                </strong>
                <p className="cs-muted">Playback until {new Date(item.expiry).toLocaleString()}</p>
                <button className="cs-button cs-button--secondary" disabled={busy} onClick={() => void revoke(item)}>
                  Revoke access
                </button>
              </>
            ) : (
              <p className="cs-muted" role="status">
                Access {item.status}.{' '}
                {item.cleanup === 'verified'
                  ? 'Cut removed.'
                  : item.cleanup === 'overdue'
                    ? 'Cleanup missed its deadline.'
                    : 'Cleanup pending.'}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SharedPlayer({
  client,
  wish,
  view,
}: {
  client: CountershotClient;
  wish: WishSummary;
  view: ApprovedView;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const suspend = () => stop.current?.();
    document.addEventListener('visibilitychange', suspend);
    window.addEventListener('pagehide', suspend);
    window.addEventListener('offline', suspend);
    return () => {
      document.removeEventListener('visibilitychange', suspend);
      window.removeEventListener('pagehide', suspend);
      window.removeEventListener('offline', suspend);
      suspend();
    };
  }, []);
  function start() {
    if (stop.current) return;
    const v = video.current!,
      controller = new AbortController();
    let renewal = 0,
      expiry = 0,
      sequence = 0,
      expiresAt = 0;
    const playId = crypto.randomUUID(),
      base = '/api/wishes/' + wish.wishId;
    const clear = () => {
      controller.abort();
      window.clearTimeout(renewal);
      window.clearTimeout(expiry);
      stop.current = null;
      v.pause();
      v.removeAttribute('src');
      v.load();
      setPlaying(false);
    };
    const expire = () => {
      if (controller.signal.aborted) return;
      clear();
      setError("This view isn't available.");
    };
    stop.current = clear;
    // The initial request can stall before any permission has been returned.
    expiry = window.setTimeout(expire, 2000);
    setPlaying(true);
    setError('');
    async function check() {
      const started = performance.now(),
        first = sequence === 0;
      const body = {
        action: first ? 'start' : 'renew',
        grantAlias: view.grantAlias,
        grantRevision: view.grantRevision,
        playId,
        sequence: ++sequence,
      };
      try {
        const { data } = await client.request<PlayPermission>(base + '/playback', {
          method: 'POST',
          signal: controller.signal,
          ifMatch: wish.scopeRevision + ':' + wish.progressRevision,
          body,
        });
        if (controller.signal.aborted) return;
        const remaining = Math.min(2000, data.validForMs) - (performance.now() - started);
        if (
          (!first && performance.now() >= expiresAt) ||
          !(remaining > 0) ||
          data.playId !== playId ||
          data.sequence !== sequence ||
          data.grantRevision !== view.grantRevision
        )
          throw Error();
        expiresAt = performance.now() + remaining;
        window.clearTimeout(expiry);
        expiry = window.setTimeout(expire, remaining);
        renewal = window.setTimeout(() => void check(), Math.min(1000, Math.max(250, remaining - 500)));
        if (first) {
          v.src = base + '/media';
          await v.play();
        }
      } catch {
        expire();
      }
    }
    void check();
  }
  return (
    <div className="cs-film-stage">
      <p className="cs-muted">
        {view.label} · {view.durationMs / 1000} s · Until {new Date(view.expiry).toLocaleString()}
      </p>
      <video
        controlsList="nodownload noremoteplayback"
        hidden={!playing}
        className={playing ? 'cs-video' : undefined}
        ref={video}
        aria-label="Shared view from Jo"
        muted
        playsInline
        disablePictureInPicture
        onEnded={() => stop.current?.()}
        onError={() => {
          if (stop.current) {
            stop.current();
            setError('Could not play the shared view.');
          }
        }}
      />
      <button className="cs-button cs-button--primary" onClick={() => (playing ? stop.current?.() : start())}>
        {playing ? 'Stop shared view' : 'Play shared view'}
      </button>
      {error ? (
        <p role="alert" className="cs-alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
