import { useEffect, useState, useRef } from 'react';
import type {
  OwnerSaveDecision,
  SaveAuthorizeResponse,
  SaveFormat,
  SaveList,
  SaveView,
} from '@shared/contracts';
import type { CountershotClient } from './client';
import { Icon } from './Identity';

type Props = {
  client: CountershotClient;
  role: 'a' | 'b';
  release?: Pick<SaveView, 'grantAlias' | 'grantRevision' | 'label' | 'durationMs' | 'expiry'>;
  items?: SaveView[];
};
const primary = 'cs-button cs-button--primary',
  secondary = 'cs-button cs-button--secondary';
const duration = (ms: number) => ms / 1000 + (ms === 1000 ? ' second' : ' seconds');
function message(s: SaveView, alex: boolean) {
  switch (s.state) {
    case 'offered':
      return alex ? 'Preparing the film' : 'Waiting for Alex';
    case 'jo_review':
      return alex ? 'Sent to Jo for review' : 'Review your copy';
    case 'alex_review':
      return 'Review film for Jo';
    case 'sending':
      return 'Sending to Jo';
    case 'verified':
      return alex ? 'Jo saved the film' : 'Saved to your Box';
    case 'checking':
    case 'dispatching':
      return 'Checking Box';
    case 'declined':
      return 'Copy declined';
    case 'expired':
      return 'Save expired';
    default:
      return 'Copy cancelled';
  }
}
function ReviewFilm({
  client,
  save,
  watched,
}: {
  client: CountershotClient;
  save: SaveView;
  watched: (value: boolean) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'denied'>(
    'loading',
  );
  const action = useRef<() => void>(() => {});
  const [elapsed, setElapsed] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [cues, setCues] = useState<SaveAuthorizeResponse['cues']>([]);
  const { saveId, saveRevision, grantAlias, grantRevision, digest, byteCount, durationMs } = save;
  useEffect(() => {
    const video = ref.current!,
      controller = new AbortController(),
      { signal } = controller;
    let url = '',
      sequence = 0,
      until = 0,
      renew = 0,
      expiry = 0;
    const playId = crypto.randomUUID();
    // A stalled initial permission check has no lease timer yet. The file
    // transfer can also hang even while separate renewals are succeeding.
    const loadingDeadline = window.setTimeout(deny, 12000);
    const clear = () => {
      controller.abort();
      clearTimeout(loadingDeadline);
      clearTimeout(renew);
      clearTimeout(expiry);
      video.pause();
      video.removeAttribute('src');
      video.load();
      if (url) URL.revokeObjectURL(url);
    };
    function deny() {
      if (signal.aborted) return;
      clear();
      watched(false);
      setCues([]);
      setElapsed(0);
      setStatus('denied');
    }
    function allowed() {
      if (signal.aborted) return false;
      if (until > performance.now() && !document.hidden) return true;
      deny();
      return false;
    }
    async function lease(kind: 'start' | 'replay' | 'resume' | 'renew') {
      if (kind !== 'start' && !allowed()) return false;
      const start = performance.now(),
        n = ++sequence;
      clearTimeout(renew);
      const { data } = await client.request<SaveAuthorizeResponse>('/api/saves/' + saveId + '/authorize', {
        method: 'POST',
        ifMatch: String(saveRevision),
        body: { grantAlias, grantRevision, saveRevision, playId, sequence: n, action: kind },
        signal,
      });
      if (signal.aborted || n !== sequence) return false;
      if (
        data.playId !== playId ||
        data.sequence !== n ||
        data.grantRevision !== grantRevision ||
        data.saveRevision !== saveRevision ||
        !(data.validForMs > 0 && data.validForMs <= 2000)
      )
        throw Error();
      // A response queued behind a stalled browser cannot bridge an expired grant.
      if (kind !== 'start' && !allowed()) return false;
      until = start + data.validForMs;
      const remaining = until - performance.now();
      if (remaining <= 0 || document.hidden) throw Error();
      if (kind === 'start') setCues(data.cues ?? []);
      clearTimeout(expiry);
      expiry = window.setTimeout(deny, remaining);
      renew = window.setTimeout(() => void lease('renew').catch(deny), Math.max(50, remaining / 2));
      return true;
    }
    async function open() {
      if (!(await lease('start'))) return;
      const blob = await client.previewFilm(saveId, digest!, byteCount!, signal);
      if (!allowed()) return;
      clearTimeout(loadingDeadline);
      url = URL.createObjectURL(blob);
      video.src = url;
      setStatus('ready');
    }
    action.current = () => {
      if (!video.paused) {
        video.pause();
        setStatus('paused');
        return;
      }
      const kind = video.ended ? 'replay' : 'resume';
      void lease(kind)
        .then(async (valid) => {
          if (!valid || !allowed()) return;
          if (kind === 'replay') video.currentTime = 0;
          await video.play();
          if (allowed()) setStatus('playing');
        })
        .catch(deny);
    };
    const check = () => {
      if (url && allowed()) setElapsed(video.currentTime);
    };
    const ended = () => {
      if (!url || !video.ended || !allowed()) return;
      const complete = video.played.length === 1 && video.played.start(0) < 0.05 &&
        video.played.end(0) >= durationMs / 1000 - 0.05;
      watched(complete);
      setStatus('ended');
    };
    const hidden = () => {
      if (document.hidden) deny();
    };
    video.addEventListener('timeupdate', check);
    video.addEventListener('ended', ended);
    video.addEventListener('error', deny);
    window.addEventListener('offline', deny);
    window.addEventListener('pagehide', deny);
    document.addEventListener('visibilitychange', hidden);
    const init = window.setTimeout(() => void open().catch(deny), 0);
    return () => {
      clearTimeout(init);
      clear();
      video.removeEventListener('timeupdate', check);
      video.removeEventListener('ended', ended);
      video.removeEventListener('error', deny);
      window.removeEventListener('offline', deny);
      window.removeEventListener('pagehide', deny);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [client, saveId, grantAlias, grantRevision, saveRevision, digest, byteCount, durationMs, attempt, watched]);
  return (
    <figure className="cs-film-review" data-status={status}>
      <video
        ref={ref}
        playsInline
        disablePictureInPicture
        disableRemotePlayback
        aria-label="Final film"
        onContextMenu={(e) => e.preventDefault()}
      />
      {status === 'loading' && (
        <div className="cs-film-wait" role="status">
          <Icon name="lock" />
          Checking access to this film…
        </div>
      )}
      {status === 'denied' && (
        <div className="cs-film-wait" role="alert">
          <Icon name="lock" />
          <strong>Preview stopped</strong>
          <span>Retry to check access and watch from the start.</span>
        </div>
      )}
      {status !== 'denied' && status !== 'loading' &&
        cues
          ?.filter((c) => c.startMs <= elapsed * 1000 && elapsed * 1000 < c.endMs)
          .map((c) => <span key={c.startMs}>{c.text}</span>)}
      <figcaption className="cs-metadata">
        <strong>{save.format === 'combined' ? 'Alex and Jo' : 'Jo’s ' + save.label}</strong>
        <span className="cs-tabular">{elapsed.toFixed(1)} / {durationMs / 1000} s</span>
      </figcaption>
      {status === 'denied' ? (
        <>
          <button
            className={secondary}
            onClick={() => {
              setStatus('loading');
              setAttempt((n) => n + 1);
            }}
          >
            Retry preview
          </button>
        </>
      ) : (
        <button className={secondary} disabled={status === 'loading'} onClick={() => action.current()}>
          {status === 'playing'
            ? 'Pause film'
            : status === 'paused'
              ? 'Resume film'
              : status === 'ended'
                ? 'Replay film'
                : 'Play film with sound'}
        </button>
      )}
    </figure>
  );
}

function SaveDialog({
  client,
  role,
  release,
  initial,
  close,
}: Props & { initial: SaveView | undefined; close: (save?: SaveView) => void }) {
  const dialog = useRef<HTMLDialogElement>(null),
    alex = role === 'a';
  const [save, setSave] = useState(initial),
    [destination, setDestination] = useState<SaveList>();
  const [format, setFormat] = useState<SaveFormat>('excerpt');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [watched, setWatched] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [refreshStopped, setRefreshStopped] = useState(false);
  const [refreshAttempt, setRefreshAttempt] = useState(0);
  const s = save,
    review = s?.state === (alex ? 'alex_review' : 'jo_review');
  const url = '/api/saves/' + s?.saveId,
    state = s?.state;
  const [openedAt] = useState(() => Date.now());
  const checking = s?.state === 'checking' || s?.state === 'dispatching' || uncertain;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    document.querySelectorAll('video').forEach((v) => {
      if (!el.contains(v)) v.pause();
    });
    return () => el.close();
  }, []);
  useEffect(() => {
    if (busy) return;
    const controller = new AbortController(),
      { signal } = controller;
    let timer = 0, failures = 0;
    // Only repeat read-only status checks. Never resubmit a save or a decision.
    const resume = () => {
      if (failures && !signal.aborted) {
        clearTimeout(timer);
        failures = 0;
        void poll();
      }
    };
    async function poll() {
      try {
        if (!state) {
          const r = await client.request<SaveList>('/api/saves?destination=1', { signal });
          if (!r.data.folder || !r.data.outputAlias) throw Error('Output unavailable');
          if (!signal.aborted) setDestination(r.data);
        } else if (
          ['offered', 'sending', 'jo_review', 'alex_review', 'dispatching'].includes(state) &&
          !uncertain
        ) {
          const r = await client.request<SaveView>(url, { signal, background: true });
          if (!signal.aborted) {
            failures = 0;
            setRefreshStopped(false);
            setSave(r.data);
            timer = window.setTimeout(poll, 1400);
          }
        }
      } catch {
        if (signal.aborted) return;
        if (!state) setError('Choose a separate private Box folder in setup before saving.');
        else if (++failures <= 3) timer = window.setTimeout(poll, 1400 * 2 ** (failures - 1));
        else setRefreshStopped(true);
      }
    }
    timer = window.setTimeout(poll, 50);
    window.addEventListener('online', resume);
    return () => {
      window.removeEventListener('online', resume);
      controller.abort();
      clearTimeout(timer);
    };
  }, [client, url, state, busy, uncertain, refreshAttempt]);
  async function act(kind: 'offer' | 'check' | 'cancel' | OwnerSaveDecision) {
    if (busy) return;
    setBusy(true);
    setRefreshStopped(false);
    setError('');
    try {
      if (kind === 'offer' && release && destination) {
        const r = await client.request<SaveView>('/api/grants/' + release.grantAlias + '/saves', {
          method: 'POST',
          ifMatch: String(release.grantRevision),
          body: {
            releaseRevision: release.grantRevision,
            format,
            outputAlias: destination.outputAlias,
            ...(format === 'combined' ? { renderPermission: true } : {}),
          },
        });
        setSave(r.data);
      } else if (s) {
        const terms = { digest: s.digest, saveRevision: s.saveRevision },
          ifMatch = String(s.saveRevision);
        if (kind === 'check') {
          const r = await client.request<SaveView>(url);
          setWatched(false);
          setSave(r.data);
          setUncertain(false);
        } else if (kind === 'cancel') {
          const r = await client.request<SaveView>(url, {
            method: 'DELETE',
            ifMatch,
            idempotencyKey: crypto.randomUUID(),
          });
          close(r.data);
        } else {
          if (kind !== 'decline')
            await client.request(url + '/acknowledge', { method: 'POST', body: terms, ifMatch });
          const r = await client.request<SaveView>(url + '/decision', {
            method: 'POST',
            body: { ...terms, decision: kind },
            ifMatch,
          });
          if (kind === 'decline') close(r.data);
          else setSave(r.data);
        }
      }
    } catch {
      if (kind === 'authorize_upload' || kind === 'check') setUncertain(true);
      else setError('Could not confirm the change. Close and reopen to check access.');
    } finally {
      setBusy(false);
    }
  }
  const length = duration((s ?? release)!.durationMs);
  const heading = checking ? 'Checking Box' : s ? message(s, alex) : 'Keep a copy';
  const deadline =
    s?.expiry ?? new Date(Math.min(openedAt + 600000, Date.parse(release!.expiry))).toISOString();
  return (
    <dialog
      ref={dialog}
      aria-labelledby="save-title"
      className="cs-panel cs-save"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close(s);
      }}
    >
      <h2 id="save-title" className="cs-subheading" aria-live="polite">
        {heading}
      </h2>
      <div className={review && !checking ? 'cs-save-layout' : ''}>
        {s && review && !checking && (
          <ReviewFilm key={s.saveId} client={client} save={s} watched={setWatched} />
        )}
        <div className="cs-save-detail">
          {!s && !destination && !error && <p role="status">Checking your private Box folder…</p>}
          {destination?.simulated && <p className="cs-muted">Local test with simulated Box</p>}
          {!alex && (s?.folder || destination?.folder) && (
            <p>
              <Icon name="folder" /> Private Box folder <strong>{s?.folder ?? destination?.folder}</strong>
            </p>
          )}
          {!s && release && destination?.folder && (
            <>
              <p>
                <strong>{release.label}</strong><span className="cs-stamp">{length}</span>
              </p>
              <div role="group" aria-label="Film contents" className="cs-choice-row">
                <button
                  className={secondary}
                  aria-pressed={format === 'excerpt'}
                  onClick={() => setFormat('excerpt')}
                  disabled={busy}
                >
                  My clip
                </button>
                <button
                  className={secondary}
                  aria-pressed={format === 'combined'}
                  onClick={() => setFormat('combined')}
                  disabled={busy}
                >
                  Both sides
                </button>
              </div>
              <p>
                {format === 'combined'
                  ? 'Alex prepares a temporary film with both views and Alex’s sound. You review it if Alex agrees to send it.'
                  : 'Only your approved clip with your sound.'}
              </p>
            </>
          )}
          {s && review && !checking && (
            <p>
              {alex
                ? 'Jo will see these ' + length + ' with your sound and can keep them in Box.'
                : (s.format === 'excerpt' ? 'Your clip with your sound' : 'Both views with Alex’s sound') +
                  ' for ' +
                  length +
                  '.'}
            </p>
          )}
          {((!s && destination?.folder) || (review && !checking)) && (
            <>
              <p className="cs-note">
                <Icon name="lock" />
                {alex
                  ? 'Ending playback won’t remove Jo’s copy.'
                  : 'This file stays in your Box even if playback ends.'}
              </p>
              <p className="cs-muted">
                {s ? 'Decide by ' : 'Review within 10 minutes, by '}
                {new Date(deadline).toLocaleTimeString()}
              </p>
            </>
          )}
          {checking && <p>There may already be a copy in Box. Checking again won’t send another file.</p>}
          {refreshStopped && !checking && !busy && (
            <>
              <p role="status">We couldn’t check the latest status of this copy.</p>
              <button type="button" className={secondary} onClick={() => {
                setRefreshStopped(false);
                setRefreshAttempt(n => n + 1);
              }}>Refresh status</button>
            </>
          )}
          {error && (
            <p className="cs-alert" role="alert">
              {error}
            </p>
          )}
          {busy && <p role="status">Checking permissions…</p>}
          {!s && destination?.folder && (
            <button className={primary} disabled={busy} onClick={() => void act('offer')}>
              {format === 'combined' ? 'Ask Alex to share both sides' : 'Review my clip'}
            </button>
          )}
          {review && !checking && (
            <>
              <button
                className={primary}
                disabled={!watched || busy}
                onClick={() => void act(alex ? 'allow_transfer' : 'authorize_upload')}
              >
                {alex ? 'Send to Jo for saving' : 'Save to my Box'}
              </button>
              <button className={secondary} disabled={busy} onClick={() => void act('decline')}>
                {alex ? 'No thanks' : 'Cancel'}
              </button>
            </>
          )}
          {checking && (
            <button className={secondary} disabled={busy} onClick={() => void act('check')}>
              Check again
            </button>
          )}
          {s && !review && ['sending', 'offered', 'jo_review'].includes(s.state) && (
            <button className={secondary} disabled={busy} onClick={() => void act('cancel')}>
              Cancel request
            </button>
          )}
          <button className={secondary} disabled={busy} onClick={() => close(s)}>
            Close
          </button>
        </div>
      </div>
    </dialog>
  );
}

export function Keepsake(props: Props) {
  const { client, role, items } = props,
    alex = role === 'a';
  const [inbox, setInbox] = useState<SaveView[]>([]);
  const [open, setOpen] = useState<{ initial: SaveView | undefined }>();
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!alex || open) return;
    const controller = new AbortController(),
      { signal } = controller;
    let timer = 0;
    async function poll() {
      try {
        const list = await client.request<SaveList>('/api/saves', { signal, background: true });
        if (!signal.aborted) setInbox(list.data.items);
      } catch {
        if (!signal.aborted) setInbox([]);
      }
      if (!signal.aborted) timer = window.setTimeout(poll, 1500);
    }
    timer = window.setTimeout(poll, 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [client, alex, open]);
  const latest =
    (alex ? inbox.find((s) => s.state === 'alex_review') : undefined) ??
    (items ?? inbox).find((s) =>
      ['alex_review', 'sending', 'jo_review', 'offered', 'checking', 'dispatching'].includes(s.state),
    ) ??
    (items ?? inbox)[0];
  if (alex && !latest && !open) return null;
  const pending =
    latest &&
    ['alex_review', 'sending', 'jo_review', 'offered', 'checking', 'dispatching'].includes(latest.state)
      ? latest
      : undefined;
  const name = alex
    ? pending?.state === 'alex_review'
      ? 'Review film for Jo'
      : 'Check film status'
    : pending?.state === 'jo_review'
      ? 'Review your copy'
      : pending
        ? 'Check copy'
        : 'Keep a copy';
  return (
    <div className={alex ? 'cs-panel cs-panel--wide cs-keepsake' : 'cs-keepsake'}>
      {latest && (
        <p className="cs-muted" role="status">
          <strong>{latest.label}</strong> <span>{message(latest, alex)}</span>
        </p>
      )}
      {(!alex || pending) && (
        <button ref={trigger} className={secondary} onClick={() => setOpen({ initial: pending })}>
          {name}
        </button>
      )}
      {open && (
        <SaveDialog
          {...props}
          initial={open.initial}
          close={(result) => {
            setOpen(undefined);
            if (alex && result)
              setInbox((rows) => rows.map((r) => (r.saveId === result.saveId ? result : r)));
            requestAnimationFrame(() => {
              (trigger.current ?? document.querySelector<HTMLButtonElement>('.cs-reveal button'))?.focus();
            });
          }}
        />
      )}
    </div>
  );
}
