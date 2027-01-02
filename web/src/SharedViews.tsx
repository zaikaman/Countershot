import { usePeople } from './workspace';
import { useEffect, useRef, useState } from 'react';
import { Keepsake } from './Keepsake';
import { BothSides } from './BothSides';
import type { Session } from './usePlayback';
import type { CaptionCue } from './Captions';
import type { RecordingItem } from './Library';
import type { PlaybackPosition } from './RequestMoment';
import type { SaveView, SaveList, ApprovedView } from '@shared/contracts';
import type { CountershotClient } from './client';
import type { WishSummary } from './WishStatus';

interface Share {
  grantAlias: string;
  revision: number;
  status: 'active' | 'revoked' | 'expired';
  cleanup: string;
  label?: string;
  durationMs?: number;
  recipientLabel?: string;
  expiry: string;
}

export function SharedViews({
  client,
  announce,
  watchAsRecipient,
  afterRevocation,
}: {
  watchAsRecipient?: React.ReactNode;
  afterRevocation?: React.ReactNode;
  client: CountershotClient;
  announce: (message: string) => void;
}) {
  const { a, local } = usePeople();
  const [saves, setSaves] = useState<SaveView[]>([]);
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
        if (!local) {
          const list = await client.request<SaveList>('/api/saves', { background: true, signal });
          if (!signal.aborted) setSaves(list.data.items);
        }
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
  }, [client, busy, local]);
  async function revoke(item: Share) {
    setBusy(true);
    try {
      await client.request('/api/grants/' + item.grantAlias, {
        method: 'DELETE',
        ifMatch: String(item.revision),
      });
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
      {!error && items.some(item => item.status === 'active') && watchAsRecipient}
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
                  {item.label}<span className="cs-stamp">Shared with {a}</span>
                </strong>
                <p className="cs-muted">Playback until {new Date(item.expiry).toLocaleString()}</p>
                {!local && item.durationMs && (
                  <Keepsake
                    client={client}
                    role="b"
                    items={saves.filter((s) => s.grantAlias === item.grantAlias)}
                    release={{
                      grantAlias: item.grantAlias,
                      grantRevision: item.revision,
                      label: item.label ?? 'My view',
                      durationMs: item.durationMs,
                      expiry: item.expiry,
                    }}
                  />
                )}
                <button
                  className="cs-button cs-button--secondary"
                  disabled={busy}
                  onClick={() => void revoke(item)}
                >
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
      {!error && items.length > 0 && items.every(item => item.status === 'revoked') && afterRevocation}
    </section>
  );
}

export function SharedPlayer({
  playOnOpen = false,
  afterPlayback,
  client,
  wish,
  view,
  original,
  onReturn,
  recording,
  cues,
  fallback,
}: {
  client: CountershotClient;
  playOnOpen?: boolean;
  afterPlayback?: React.ReactNode;
  wish: WishSummary;
  view: ApprovedView;
  original: React.RefObject<HTMLVideoElement | null>;
  onReturn: ((recording: RecordingItem, position: PlaybackPosition) => void) | undefined;
  recording: RecordingItem | undefined;
  cues: CaptionCue[];
  fallback: React.RefObject<HTMLButtonElement | null>;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [message, setMessage] = useState('');
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!session) return;
    const trigger = opener.current,
      refresh = fallback.current;
    return () => {
      window.requestAnimationFrame(() => {
        if (document.activeElement === document.body) (trigger?.isConnected ? trigger : refresh)?.focus();
      });
    };
  }, [session, fallback]);
  function open() {
    if (!recording) return;
    // Reopening offline can race media loading against the permission request.
    // Keep the access warning visible without mounting either video.
    if (navigator.onLine === false) {
      setMessage('We couldn’t confirm access. Check your connection and open the view again.');
      return;
    }
    const video = original.current;
    const same = video?.dataset.version === wish.sourceVersionId ? video : null;
    const play = same ? !same.paused : playOnOpen;
    video?.pause();
    setMessage('');
    setSession({
      client,
      view,
      play,
      original: video,
      current: same ? Math.round(same.currentTime * 1000) : -1,
      source:
        '/api/recordings/' +
        encodeURIComponent(recording.recordingId) +
        '/media?version=' +
        encodeURIComponent(recording.versionId),
      base: '/api/wishes/' + encodeURIComponent(wish.wishId),
      tag: wish.scopeRevision + ':' + wish.progressRevision,
      returnToOriginal: (elapsed, muted, volume) => {
        const timeMs = Math.min(view.endA - 1, view.startA + elapsed);
        if (!same?.isConnected) return onReturn?.(recording, { timeMs, muted, volume });
        same.currentTime = timeMs / 1000;
        same.muted = muted;
        same.volume = volume;
        if (same.closest('[hidden]')) onReturn?.(recording, { timeMs, muted, volume });
      },
      close: (reason = '') => {
        setSession(null);
        setMessage(reason);
      },
    });
  }
  return (
    <div className="cs-reveal">
      <button ref={opener} className="cs-button cs-button--primary" disabled={!recording} onClick={open}>
        Show both sides
      </button>
      {message ? (
        <p className="cs-alert" role="alert">
          {message}
        </p>
      ) : null}
      {session && <BothSides session={session} cues={cues} selectedMs={wish.selectedMs}
        afterPlayback={afterPlayback} backLabel={onReturn ? 'Back to my video' : 'Back to wish'} />}
    </div>
  );
}
