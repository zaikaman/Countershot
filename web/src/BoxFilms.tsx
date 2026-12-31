import { useCallback, useEffect, useRef, useState } from 'react';
import type { PrivateEvent, EventReview, EventAngle } from '@shared/events';
import type { EventCopies, EventCopy } from '@shared/event-films';
import type { ApiClient } from './client';
import type { RecordingItem } from './Library';
import { date, seconds, eventError } from './useEvents';
import './box-films.css';

const base = '/api/box/films';
const primary = 'cs-button cs-button--primary';
const secondary = 'cs-button cs-button--secondary';
type Props = {
  client: ApiClient;
  event: PrivateEvent;
  me: string;
  guest: boolean;
  recordings: RecordingItem[];
};

function Preview({
  client,
  r,
  watched,
}: {
  client: ApiClient;
  r: EventCopy;
  watched: (done: boolean) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const v = video.current!;
    const prefix = base + '/' + r.id;
    const revision = '?revision=' + r.revision;
    let next = 0,
      expiry = 0,
      until = 0;
    function clear() {
      controller.abort();
      clearTimeout(next);
      clearTimeout(expiry);
      v.pause();
      v.removeAttribute('src');
      v.load();
    }
    function deny() {
      clear();
      watched(false);
      setPaused(true);
    }
    async function renew() {
      const start = performance.now();
      try {
        await client.request(prefix + '/check' + revision, { signal: controller.signal, background: true });
        if (controller.signal.aborted) return;
        if (performance.now() >= start + 1800 || (until && performance.now() >= until)) return deny();
        until = start + 1800;
        clearTimeout(expiry);
        expiry = window.setTimeout(deny, until - performance.now());
        if (!v.hasAttribute('src')) v.src = client.url(prefix + '/preview' + revision);
        next = window.setTimeout(renew, Math.max(0, start + 800 - performance.now()));
      } catch {
        if (!controller.signal.aborted) deny();
      }
    }
    const visibility = () => {
      if (document.hidden || performance.now() >= until) deny();
    };
    document.addEventListener('visibilitychange', visibility);
    void renew();
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      clear();
    };
  }, [client, r.id, r.revision, attempt, watched]);
  return (
    <>
      <video
        ref={video}
        aria-label="Exact copy for Box"
        controls
        controlsList="nodownload"
        playsInline
        disablePictureInPicture
        disableRemotePlayback
        onEnded={(e) => {
          const v = e.currentTarget;
          watched(
            v.played.length === 1 && v.played.start(0) < 0.08 && v.played.end(0) >= r.duration / 1000 - 0.08,
          );
        }}
        onError={(e) => {
          if (e.currentTarget.hasAttribute('src')) {
            setPaused(true);
            watched(false);
          }
        }}
      />
      {paused && (
        <p role="alert">
          Preview stopped. Check that the copy is still available.{' '}
          <button
            className="cs-quiet"
            onClick={() => {
              setPaused(false);
              retry((n) => n + 1);
            }}
          >
            Retry preview
          </button>
        </p>
      )}
    </>
  );
}

type Choice = { clip: EventReview; other?: EventAngle; label: string };
export function BoxFilms({ client, event, me, guest, recordings }: Props) {
  const [data, show] = useState<EventCopies>();
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const [choice, choose] = useState<Choice>();
  const [selected, select] = useState<string>();
  const [confirmed, confirm] = useState(false);
  const [ended, watched] = useState(false);
  const active = useRef(false);
  const epoch = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const section = useRef<HTMLElement>(null);
  const current = data?.items.find((r) => r.id === selected);
  const reload = useCallback(
    async (signal?: AbortSignal) => {
      const key = ++epoch.current;
      const { data: next } = await client.request<EventCopies>(base + '/?event=' + event.id, {
        background: true,
        ...(signal && { signal }),
      });
      if (epoch.current === key && !signal?.aborted) show(next);
    },
    [client, event.id],
  );
  useEffect(() => {
    const stop = new AbortController();
    function refresh() {
      if (!active.current && !document.hidden)
        void reload(stop.signal).catch(() => {
          if (!stop.signal.aborted) fail('Couldn’t check Box copies. Refresh to check again.');
        });
    }
    refresh();
    const timer = setInterval(refresh, 7000);
    return () => {
      clearInterval(timer);
      stop.abort();
    };
  }, [reload]);
  useEffect(() => {
    if (!data || !location.search.includes('film=return')) return;
    history.replaceState(null, '', location.pathname + location.hash);
    section.current?.scrollIntoView({ block: 'start' });
    section.current?.focus({ preventScroll: true });
  }, [data]);
  const items = data?.items ?? [];
  const name = (u: string) => '@' + u;
  const own = event.reviews.filter((c) => c.state === 'approved');
  const label = (clip: EventReview) =>
    recordings.find((v) => v.recordingId === clip.recordingId)?.perspectiveLabel ?? 'Your clip';
  const open = (option?: Choice, r?: EventCopy) => {
    choose(option);
    select(r?.id);
    watched(false);
    confirm(false);
    fail('');
    dialog.current?.showModal();
  };
  function close() {
    dialog.current?.close();
    choose(undefined);
    select(undefined);
    confirm(false);
    watched(false);
  }
  async function post(path: string, body: unknown) {
    if (active.current) return;
    active.current = true;
    epoch.current++;
    wait(true);
    fail('');
    try {
      const { data: answer } = await client.request<{ url?: string; id?: string; review?: boolean }>(
        base + path,
        { method: 'POST', body },
      );
      if (answer.url) {
        const u = new URL(answer.url);
        if (u.origin !== 'https://account.box.com' || u.pathname !== '/api/oauth2/authorize') throw Error();
        location.assign(u.href);
        return;
      }
      await reload();
      if ((answer.id && !choice?.other) || answer.review) {
        choose(undefined);
        select(answer.id ?? selected);
        watched(false);
        confirm(false);
      } else close();
    } catch (e) {
      fail(eventError(e));
    } finally {
      active.current = false;
      wait(false);
    }
  }
  function decide(r: EventCopy, action: string) {
    void post('/' + r.id + '/decision', { action, revision: r.revision, confirmed });
  }
  if (!data && !error) return null;
  if (guest && !items.length) return null;
  const approval = current?.state === 'partner' && current.partner === me;
  const save = current?.state === 'owner' && current.recipient === me;
  const reviewing = approval || save;
  const other = choice?.other;
  const recipient = current?.recipient === me ? 'your' : current ? name(current.recipient) + '’s' : 'your';
  const action = choice
    ? other
      ? 'Ask for both angles'
      : 'Prepare my clip'
    : approval
      ? 'Allow this copy'
      : 'Continue to Box';
  return (
    <section className="ev-copies" ref={section} tabIndex={-1}>
      <h2>Keep a copy</h2>
      {error && !choice && !selected && (
        <p role="alert">
          {error}{' '}
          <button
            className="cs-quiet"
            onClick={() => {
              fail('');
              void reload().catch((e) => fail(eventError(e)));
            }}
          >
            Refresh
          </button>
        </p>
      )}
      {items.map((r) => {
        const mine = r.recipient === me;
        const status =
          r.state === 'verified'
            ? 'Saved and verified in Box'
            : r.state === 'checking'
              ? 'A copy may already be in Box. Check it before taking another action.'
              : r.state === 'permission'
                ? 'Waiting for Box permission'
                : r.state === 'partner'
                  ? mine
                    ? 'Waiting for ' + name(r.partner!)
                    : name(r.recipient) + ' would like a copy'
                  : mine
                    ? 'Ready for your review'
                    : 'Approved for ' + name(r.recipient);
        const canReview = (mine && r.state === 'owner') || (!mine && r.state === 'partner');
        return (
          <article className="ev-copy" key={r.id}>
            <div>
              <strong>
                {r.partner ? 'Both angles' : 'Your clip'} · {seconds(r.duration)}
              </strong>
              <p>{status}</p>
              {r.warning && (
                <p role="alert">
                  Box didn’t confirm that export access ended. Remove the export app in Box settings.
                </p>
              )}
            </div>
            {r.state !== 'verified' && (
              <button className={canReview ? primary : secondary} onClick={() => open(undefined, r)}>
                {canReview ? 'Review copy' : r.state === 'checking' ? 'Check delivery' : 'View details'}
              </button>
            )}
          </article>
        );
      })}
      {!guest && data && !data.connected && (
        <p>
          To keep a clip in Box, <a href="#recordings">connect your Box account in Library</a>.
        </p>
      )}
      {data?.connected &&
        own.map((clip) => {
          const partner = event.moments
            .find((m) => m.id === clip.momentId)
            ?.angles.find(
              (a) =>
                (!clip.requester || a.owner.username === clip.requester.username) &&
                a.owner.username !== me &&
                clip.viewers.includes(a.owner.username),
            );
          const single = !items.some((r) => r.clip === clip.id && !r.partner);
          const joint = partner && !items.some((r) => r.clip === clip.id && r.partner);
          if (!single && !joint) return null;
          return (
            <article className="ev-copy" key={clip.id}>
              <div>
                <strong>{label(clip)}</strong>
                <p>
                  {seconds(clip.startMs)} – {seconds(clip.endMs)}
                </p>
              </div>
              <div className="ev-actions">
                {single && (
                  <button className={secondary} onClick={() => open({ clip, label: label(clip) })}>
                    My clip only
                  </button>
                )}
                {joint && (
                  <button
                    className={secondary}
                    onClick={() => open({ clip, other: partner, label: label(clip) })}
                  >
                    Both angles
                  </button>
                )}
              </div>
            </article>
          );
        })}
      <dialog
        className="ev-copy-dialog"
        aria-labelledby="copy-title"
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}
      >
        <div className="ev-copy-body">
          <div className="ev-actions">
            <h2 id="copy-title">
              {choice
                ? other
                  ? 'Keep both angles'
                  : 'Keep your clip'
                : reviewing
                  ? 'Review this copy'
                  : 'Box copy'}
            </h2>
            <button type="button" className="cs-quiet" disabled={busy} onClick={close}>
              Close
            </button>
          </div>
          {choice ? (
            <>
              <p>
                <strong>{choice.label}</strong> · {seconds(choice.clip.startMs)} –{' '}
                {seconds(choice.clip.endMs)}
              </p>
              <p>
                {other
                  ? 'We’ll combine the overlap of your two shared clips with ' +
                    name(other.owner.username) +
                    '’s sound. They review it first. You get the final say.'
                  : 'Only your shared cut and its sound will be included. Watch it once more before saving.'}
              </p>
              <p>
                Use a private folder called <strong>Countershot exports</strong> directly under All Files in
                your Box account. Create it there first if needed.
              </p>
              <p>
                You have up to one hour to approve, or until the clip expires on {date(choice.clip.expiry)},
                whichever comes first.
              </p>
            </>
          ) : current ? (
            <>
              <p>
                {current.partner === me
                  ? 'Both angles with your sound'
                  : current.partner
                    ? 'Both angles with ' + name(current.partner) + '’s sound'
                    : 'Your clip and its sound'}{' '}
                <span style={{ whiteSpace: 'nowrap' }}>· {seconds(current.duration)}</span>
              </p>
              {reviewing && (
                <Preview key={current.id + current.revision} client={client} r={current} watched={watched} />
              )}
              {current.state === 'checking' ? (
                <p>Box may have received this file. Checking reads it back without uploading again.</p>
              ) : (
                <>
                  <p>
                    This copy will go to <strong>Countershot exports</strong> in {recipient} private Box
                    account. Decide by {date(current.expiry).replace(/ (AM|PM)$/, ' $1')}.
                  </p>
                  {reviewing && !ended && <p>Watch the whole copy from the start to continue.</p>}
                  {save && (
                    <p>
                      Box will ask for account-wide file access. We use it to send this one file and then
                      request revocation.
                    </p>
                  )}
                </>
              )}
            </>
          ) : (
            <p>This decision is no longer available. Check the event again.</p>
          )}
          {(choice || reviewing) && (
            <>
              <p>A saved file is permanent. Withdrawing the clip can’t bring back a copy already sent.</p>
              <label className="ev-consent">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => confirm(e.target.checked)}
                  disabled={busy || (!choice && !ended)}
                />
                <span>
                  {choice
                    ? other
                      ? 'I allow this film to be made for both of us to review.'
                      : 'I want to prepare my excerpt for review.'
                    : approval
                      ? 'I have the rights to let ' +
                        name(current!.recipient) +
                        ' review and keep this exact film in Box.'
                      : 'I have the rights to keep this exact copy in my Box account.'}
                </span>
              </label>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="ev-actions">
            {(choice || reviewing) && (
              <button
                className={primary}
                disabled={!confirmed || busy || (!choice && !ended)}
                onClick={() => {
                  if (choice)
                    void post('/prepare', {
                      clip: choice.clip.id,
                      revision: choice.clip.revision,
                      other: other?.id ?? null,
                      otherRevision: other?.revision ?? null,
                      confirmed,
                    });
                  else if (current) decide(current, approval ? 'approve' : 'save');
                }}
              >
                {busy ? (choice ? 'Preparing copy…' : approval ? 'Confirming…' : 'Checking Box…') : action}
              </button>
            )}
            {current?.state === 'checking' && (
              <button className={primary} disabled={busy} onClick={() => decide(current, 'check')}>
                Check Box now
              </button>
            )}
            {current?.state === 'permission' && (
              <button className={primary} disabled={busy} onClick={() => decide(current, 'retry')}>
                Review again
              </button>
            )}
            {current && !['checking', 'verified'].includes(current.state) && (
              <button className="ev-danger" disabled={busy} onClick={() => decide(current, 'cancel')}>
                {approval ? 'Decline copy' : 'Cancel copy'}
              </button>
            )}
          </div>
        </div>
      </dialog>
    </section>
  );
}
