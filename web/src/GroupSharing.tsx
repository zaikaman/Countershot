import { useLayoutEffect, useRef, useState } from 'react';
import { needsConsent, type MomentShare } from '@shared/group';
import type { Sent } from './useInbox';
import { ClientApiError, type CountershotClient } from './client';
import { AngleTheater, type GroupSession } from './MomentThread';
import { People } from './workspace';
import { Icon } from './Identity';

type Props = { client: CountershotClient; refresh: () => Promise<void> };
const path = (g: MomentShare) => '/api/moments/' + g.id;
const until = (g: MomentShare) =>
  new Date(g.expiry).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
const who = (g: MomentShare, user: string) => g.people.find((p) => p.handle === user)!;
const failure = (e: unknown) =>
  e instanceof ClientApiError ? e.message + ' ' + e.action : 'Check your connection and try again.';

function Permission({
  client,
  group,
  close,
  done,
}: {
  client: CountershotClient;
  group: MomentShare;
  close: () => void;
  done: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [checked, check] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState<number[]>([]);
  const draft = group.status === 'draft';
  const mine = group.cameras.flatMap((user, i) => (user === group.me ? [i] : []));
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  async function approve() {
    if (!checked || busy) return;
    setBusy(true);
    try {
      await client.request(path(group) + '/approve', { method: 'POST', body: {} });
      done();
    } catch (e) {
      setError(failure(e));
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className="share-permission"
      aria-labelledby="permission-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <h2 id="permission-title">{draft ? 'Share this moment?' : 'Share your angle?'}</h2>
        <button
          className="cs-button cs-button--secondary"
          aria-label="Close preview"
          disabled={busy}
          onClick={close}
        >
          <Icon name="close" />
        </button>
      </header>
      <p>
        {draft
          ? 'Ask everyone who contributed to watch together.'
          : who(group, group.owner).name + ' wants everyone below to see the synced moment.'}{' '}
        All {group.cameras.length} angles unlock only when everyone agrees.
      </p>
      <div className="share-people">
        {group.people.map((p) => (
          <span key={p.handle}>
            <strong>{p.handle === group.me ? 'You' : p.name}</strong> @{p.handle}
          </span>
        ))}
      </div>
      {mine.map((i) => (
        <video
          key={i}
          className="share-preview"
          controls
          playsInline
          preload="auto"
          aria-label="Your private preview"
          disablePictureInPicture
          disableRemotePlayback
          src={path(group) + '/' + i + '/preview'}
          onLoadedData={() => setLoaded((prev) => [...new Set([...prev, i])])}
          onError={() => setError('This preview is unavailable. Close it and refresh your inbox.')}
        />
      ))}
      <div className="share-deadline">
        <span>Your cut lasts {(group.durationMs / 1000).toFixed(2)} s</span>
        <span>Until {until(group)}</span>
      </div>
      <p className="cs-hint">
        Invitations show names and handles. Only these clips are shared. Anyone can stop group playback.
      </p>
      <label className="cs-checkbox-row">
        <input
          type="checkbox"
          disabled={busy || mine.some((i) => !loaded.includes(i))}
          checked={checked}
          onChange={(e) => check(e.target.checked)}
        />
        <span>I agree to share my previewed video and sound with everyone listed above.</span>
      </label>
      {error && (
        <p role="alert" className="cs-alert">
          {error}
        </p>
      )}
      <button
        className="cs-button cs-button--primary"
        disabled={busy || !checked}
        onClick={() => void approve()}
      >
        {busy ? 'Saving…' : draft ? 'Ask for permission' : 'Allow group playback'}
      </button>
    </dialog>
  );
}

export function ShareMoment({
  client,
  refresh,
  wishes,
  existing,
  shared,
}: Props & { wishes: Sent[]; existing: MomentShare | undefined; shared: () => void }) {
  const [draft, setDraft] = useState<MomentShare | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const started = existing && existing.status !== 'draft';
  async function start() {
    if (started) return shared();
    setBusy(true);
    setError('');
    try {
      const { data } = await client.request<MomentShare>('/api/moments', {
        method: 'POST',
        body: {
          version: wishes[0]!.sourceVersionId,
          instant: wishes[0]!.selectedMs,
          grants: wishes.flatMap((w) => (w.release ? [w.release.grantAlias] : [])),
        },
      });
      if (data.status === 'draft') setDraft(data);
      else {
        await refresh();
        shared();
      }
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="cs-quiet moment-invite" disabled={busy} onClick={() => void start()}>
        <Icon name="outgoing" />
        {busy ? 'Preparing your clip…' : started ? 'View group sharing' : 'Share moment'}
      </button>
      {error && (
        <p className="cs-alert" role="alert">
          {error}
        </p>
      )}
      {draft && (
        <Permission
          client={client}
          group={draft}
          close={() => setDraft(null)}
          done={() => {
            setDraft(null);
            void refresh().then(shared);
          }}
        />
      )}
    </>
  );
}

function groupSession(g: MomentShare, client: CountershotClient, close: GroupSession['close']): GroupSession {
  const person = (id: string) =>
    id === g.me
      ? 'You'
      : g.people.some((p) => p.handle !== id && p.name === who(g, id).name)
        ? '@' + id
        : who(g, id).name;
  // The group files have their own zero-based clock and only contain the
  // approved overlap. Never reuse a private wish URL or original recording.
  const angles = g.cameras.slice(1).map((user, i) => ({
    client,
    base: path(g) + '/' + (i + 1),
    tag: g.id,
    name: person(user),
    view: {
      grantAlias: g.id,
      grantRevision: 1,
      label: person(user),
      sourceLabel: 'Shared moment',
      startA: 0,
      endA: g.durationMs,
      durationMs: g.durationMs,
      excerptOriginA: 0,
      sourceLagMs: 0,
      adjustmentMs: 0,
      confirmedAt: g.createdAt,
      expiry: g.expiry,
    },
  }));
  return {
    ...angles[0]!,
    others: angles.slice(1),
    lead: person(g.owner),
    protectedSource: true,
    source: path(g) + '/0/media',
    current: 0,
    play: true,
    original: null,
    close,
    returnToOriginal: () => close(),
  };
}

export function SharedMoment({
  group: g,
  client,
  refresh,
  approved,
}: Props & { group: MomentShare; approved: () => void }) {
  const [preview, setPreview] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [session, setSession] = useState<GroupSession | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const watch = useRef<HTMLButtonElement>(null);
  const pending = needsConsent(g);
  const ready = g.status === 'ready';
  const ended = g.status === 'ended';
  const owner = who(g, g.owner);
  const waiting = g.people.filter((p) => !p.approved);
  const others = g.people.filter((p) => p.handle !== g.me);
  const title = g.me === g.owner ? 'Your shared moment' : owner.name + '’s moment';
  const label = pending ? 'Decline sharing' : ready ? 'Stop group sharing' : 'Withdraw permission';
  async function update(action: 'stop' | 'prepare') {
    setBusy(true);
    setError('');
    try {
      await client.request(path(g) + '/' + action, { method: 'POST', body: {} });
      if (action === 'prepare') setPreview(true);
      else {
        setConfirm(false);
        await refresh();
      }
    } catch (e) {
      setError(failure(e));
      void refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="inbox-row shared-moment">
      <div className="group-portrait" aria-hidden="true">
        {g.people.slice(0, 3).map((p) => (
          <span key={p.handle}>{Array.from(p.name)[0]}</span>
        ))}
      </div>
      <div className="mail-body">
        <div className="mail-meta">
          <strong>{g.cameras.length} angles</strong> <span className="cs-tabular">{(g.durationMs / 1000).toFixed(1)} s</span>
          <time dateTime={g.createdAt}>
            {new Date(g.createdAt).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })}
          </time>
        </div>
        <h2>{title}</h2>
        <p className="share-names">With {others.map((p) => p.name + ' @' + p.handle).join(', ')}</p>
        <div className="mail-status">
          <span className={'cs-wish-state' + (pending || ready ? ' actionable' : '')}>
            {ended
              ? 'Group sharing ended'
              : ready
                ? 'Shared until ' + until(g)
                : pending
                  ? 'Your permission needed'
                  : 'Waiting for ' + waiting.map((p) => p.name).join(', ')}
          </span>
        </div>
      </div>
      {!ended && (
        <div className="mail-actions">
          {ready && (
            <button
              ref={watch}
              className="cs-button cs-button--primary"
              onClick={() => {
                setError('');
                setSession(
                  groupSession(g, client, (reason = '') => {
                    setSession(null);
                    setError(reason);
                    void refresh();
                    requestAnimationFrame(() => watch.current?.focus());
                  }),
                );
              }}
            >
              <Icon name="play" />
              Watch together
            </button>
          )}
          {pending && (
            <button
              className="cs-button cs-button--primary"
              disabled={busy}
              onClick={() => void update('prepare')}
            >
              {busy ? 'Preparing…' : 'Review sharing'}
            </button>
          )}
          {!confirm && (
            <button disabled={busy} className="cs-quiet" onClick={() => setConfirm(true)}>
              {label}
            </button>
          )}
        </div>
      )}
      {confirm && !ended && (
        <div className="group-confirm">
          <p>This ends group access for everyone. Your private exchanges stay as they are.</p>
          <button
            className="cs-button cs-button--secondary"
            disabled={busy}
            onClick={() => void update('stop')}
          >
            End group access
          </button>
          <button className="cs-quiet" disabled={busy} onClick={() => setConfirm(false)}>
            Go back
          </button>
        </div>
      )}
      {error && !ended && (
        <p className="cs-alert" role="alert">
          {error}
        </p>
      )}
      {preview && pending && (
        <Permission
          client={client}
          group={g}
          close={() => setPreview(false)}
          done={() => {
            setPreview(false);
            void refresh().then(approved);
          }}
        />
      )}
      {ready && session && (
        <People value={{ local: true, a: owner.name, b: session.name }}>
          <AngleTheater
            session={session}
            title={title}
            owner={owner.name}
            selectedMs={g.selectedMs}
            cues={[]}
          />
        </People>
      )}
    </li>
  );
}
