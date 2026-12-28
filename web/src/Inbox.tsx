import { needsConsent } from '@shared/group';
import { ShareMoment, SharedMoment } from './GroupSharing';
import './sharing.css';
import { groupMoments, momentKey } from '@shared/moments';
import { useRef, useState } from 'react';
import type { CountershotClient } from './client';
import type { CaptionCue } from './Captions';
import type { RecordingItem } from './Library';
import type { PlaybackPosition } from './RequestMoment';
import type { Incoming, Sent, Shared, useInbox } from './useInbox';
import { People } from './workspace';
import { Icon } from './Identity';
import { SharedPlayer } from './SharedViews';
import { ReviewCut, type Item } from './ReviewCut';
import { FollowUp } from './FollowUp';
import { MomentThread } from './MomentThread';
import './moments.css';

interface Props {
  feed: ReturnType<typeof useInbox>;
  client: CountershotClient;
  name: string;
  recordings: RecordingItem[];
  tracks: Record<string, CaptionCue[]>;
  original: React.RefObject<HTMLVideoElement | null>;
  onReturn: (rec: RecordingItem, position: PlaybackPosition) => void;
  announce: (text: string) => void;
}
type Row = Incoming | Sent | Shared;
const filters = ['All', 'To review', 'Sent', 'Shared'] as const;
const time = (ms: number) => (ms / 1000).toFixed(1) + ' s';
const date = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

export function Inbox({ feed, client, name, recordings, tracks, original, onReturn, announce }: Props) {
  const [filter, setFilter] = useState<(typeof filters)[number]>('All');
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState<{ row: Incoming; item: Item } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const fallback = useRef<HTMLButtonElement>(null);
  const editorHead = useRef<HTMLButtonElement>(null);
  const groups = groupMoments(feed.wishes);
  const rows: Row[] = [...feed.reviews, ...Array.from(groups.values(), (g) => g[0]!), ...feed.shares];
  const visible = rows
    .filter((r) => {
      if (filter === 'To review' && !('reviewId' in r)) return false;
      if (filter === 'Sent' && !('wishId' in r)) return false;
      if (filter === 'Shared' && !('grantAlias' in r)) return false;
      if ('wishId' in r)
        return groups
          .get(momentKey(r))!
          .some((w) =>
            [w.friend.name, '@' + w.friend.handle, w.confirmedQuestion]
              .join(' ')
              .toLocaleLowerCase()
              .includes(query.trim().toLocaleLowerCase()),
          );
      const detail = 'reviewId' in r ? r.question : r.label;
      return [r.friend.name, '@' + r.friend.handle, detail]
        .join(' ')
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase());
    })
    .sort(
      (a, b) => Number('reviewId' in b) - Number('reviewId' in a) || b.updatedAt.localeCompare(a.updatedAt),
    );
  const requests = feed.moments.filter(needsConsent).length;
  const moments = feed.moments.filter(
    (g) =>
      g.status !== 'draft' &&
      filter !== 'Sent' &&
      (filter !== 'To review' || needsConsent(g)) &&
      (g.status !== 'ended' || filter === 'Shared') &&
      g.people.some((p) =>
        (p.name + ' @' + p.handle).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
      ),
  );
  const showShared = () => {
    setQuery('');
    setFilter('Shared');
    setMessage('');
    window.scrollTo(0, 0);
  };
  const notify = (text: string) => {
    setMessage(text);
    announce(text);
  };
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
    } catch {
      setError('Couldn’t complete that action. Refresh your inbox and try again.');
    } finally {
      setBusy(false);
      void feed.refresh(true);
    }
  }
  function inspect(row: Incoming) {
    void run(async () => {
      const { data } = await client
        .forFriend(row.friend.id)
        .request<Item>('/api/reviews/' + encodeURIComponent(row.reviewId));
      setEditor({ row, item: data });
      requestAnimationFrame(() => {
        window.scrollTo(0, 0);
        editorHead.current?.focus({ preventScroll: true });
      });
    });
  }
  function close(text = '') {
    setEditor(null);
    if (text) {
      notify(text);
      void feed.refresh();
    }
    requestAnimationFrame(() => fallback.current?.focus({ preventScroll: true }));
  }
  function change(w: Sent, action: 'save' | 'check' | 'cancel', deadlineAt?: string) {
    void run(async () => {
      await client
        .forFriend(w.friend.id)
        .request('/api/wishes/' + encodeURIComponent(w.wishId) + (action === 'cancel' ? '' : '/' + action), {
          method: action === 'cancel' ? 'DELETE' : 'POST',
          ...(action === 'cancel' ? {} : { body: deadlineAt ? { deadlineAt } : {} }),
          ifMatch: w.scopeRevision + ':' + w.progressRevision,
        });
      notify(action === 'cancel' ? 'Request to ' + w.friend.name + ' cancelled.' : 'Request updated.');
    });
  }
  if (
    editor &&
    (busy ||
      feed.reviews.some((r) => r.reviewId === editor.item.reviewId && r.friend.id === editor.row.friend.id))
  ) {
    const { row, item } = editor;
    return (
      <People value={{ local: true, a: row.friend.name, b: name }}>
        <section className="inbox-editor">
          <div className="cs-section-head">
            <button
              ref={editorHead}
              className="cs-button cs-button--secondary cs-button--compact"
              disabled={busy}
              onClick={() => close()}
            >
              <Icon name="back" /> Back to inbox
            </button>
            <strong>
              From {row.friend.name} · @{row.friend.handle}
            </strong>
          </div>
          <ReviewCut
            key={item.reviewId + ':' + item.revision + ':' + item.previewState}
            item={item}
            client={client.forFriend(row.friend.id)}
            onBusy={setBusy}
            onUpdate={(updated) => setEditor({ row, item: updated })}
            onFinish={close}
          />
        </section>
      </People>
    );
  }
  return (
    <section className="all-inbox">
      <div className="dash-head">
        <h1>Inbox</h1>
        <button
          ref={fallback}
          className="cs-button cs-button--secondary cs-button--compact"
          onClick={() => void feed.refresh()}
        >
          <Icon name="reset" />
          Refresh
        </button>
      </div>
      <div className="inbox-tools">
        <div className="inbox-tabs" role="group" aria-label="Filter inbox">
          {filters.map((f) => (
            <button
              key={f}
              aria-pressed={filter === f}
              onClick={() => {
                setFilter(f);
                setMessage('');
              }}
            >
              {f}
              {f === 'To review' && !!(feed.reviews.length + requests) && (
                <small aria-hidden="true">{feed.reviews.length + requests}</small>
              )}
            </button>
          ))}
        </div>
        {(rows.length + feed.moments.length > 1 || query) && (
          <input
            className="cs-input"
            type="search"
            placeholder="Search friends or questions"
            aria-label="Search inbox"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
      </div>
      {(feed.error || error) && (
        <p className="cs-alert" role="alert">
          {error || feed.error}
        </p>
      )}
      {message && (
        <p className="cs-status" role="status">
          {message}
        </p>
      )}
      {!feed.loaded ? (
        <p className="cs-muted">Loading your inbox…</p>
      ) : !visible.length && !moments.length ? (
        <div className="inbox-empty">
          <Icon name="inbox" />
          <h2 className="cs-subheading">
            {query
              ? 'No results'
              : filter === 'To review'
                ? 'Nothing to review'
                : filter === 'Shared'
                  ? 'No active shares'
                  : filter === 'Sent'
                    ? 'No requests sent'
                    : 'Your inbox is empty'}
          </h2>
          <p className="cs-hint">
            {query
              ? 'Try another friend or question.'
              : 'Requests, replies and clips from all your friends appear here.'}
          </p>
          {!query && (
            <a className="next-link" href={feed.connections.length ? '#recordings' : '#partner'}>
                {feed.connections.length ? 'Choose a video' : 'Connect with friends'}
            </a>
          )}
        </div>
      ) : (
        <ul className="cs-wish-list inbox-list">
          {moments.map((g) => (
            <SharedMoment approved={showShared} key={g.id} group={g} client={client} refresh={feed.refresh} />
          ))}
          {visible.map((row) => {
            const sent = 'wishId' in row ? row : null,
              review = 'reviewId' in row ? row : null,
              share = 'grantAlias' in row ? row : null;
            const friend = row.friend,
              api = client.forFriend(friend.id);
            const rec = recordings.find((r) => r.versionId === (sent?.sourceVersionId ?? review?.versionId));
            const replies = sent ? groups.get(momentKey(sent)) : undefined;
            const sharing =
              sent && replies?.some((w) => w.release) ? (
                <ShareMoment
                  client={client}
                  wishes={replies}
                  existing={feed.moments.find(
                    (g) =>
                      g.mine?.version === sent.sourceVersionId &&
                      g.mine.instant === sent.selectedMs &&
                      g.status !== 'ended',
                  )}
                  refresh={feed.refresh}
                  shared={showShared}
                />
              ) : null;
            if (sent && replies && replies.length > 1)
              return (
                <MomentThread
                  share={sharing}
                  key={momentKey(sent)}
                  replies={replies}
                  client={client}
                  recording={rec}
                  original={original}
                  name={name}
                  cues={tracks[sent.sourceVersionId] ?? []}
                  fallback={fallback}
                  onReturn={onReturn}
                  busy={busy}
                  change={change}
                />
              );
            const title =
              review?.question ||
              sent?.confirmedQuestion ||
              share?.label ||
              rec?.perspectiveLabel ||
              'Another angle';
            const status = review
              ? 'To review'
              : share
                ? 'Shared'
                : sent?.state === 'ready'
                  ? 'Ready to watch'
                  : sent?.statusMessage.replace(/\bJo\b/g, () => friend.name);
            return (
              <li
                key={friend.id + ':' + (sent?.wishId ?? review?.reviewId ?? share?.grantAlias)}
                className="inbox-row"
              >
                {rec ? (
                  <video
                    muted
                    playsInline
                    preload="metadata"
                    aria-hidden="true"
                    src={
                      '/api/recordings/' +
                      encodeURIComponent(rec.recordingId) +
                      '/media?version=' +
                      encodeURIComponent(rec.versionId) +
                      '#t=' +
                      (sent?.selectedMs ?? review?.instantOnBMs ?? 0) / 1000
                    }
                  />
                ) : (
                  <span className="mail-initial" aria-hidden="true">
                    {Array.from(friend.name)[0]}
                  </span>
                )}
                <div className="mail-body">
                  <div className="mail-meta">
                    <strong>
                      {review ? 'From ' : share ? 'Shared with ' : 'To '}
                      {friend.name}
                    </strong>{' '}
                    <span>@{friend.handle}</span> <time dateTime={row.updatedAt}>{date(row.updatedAt)}</time>
                  </div>
                  <h2>{title}</h2>
                  <div className="mail-status">
                    <span className={'cs-wish-state' + (review || sent?.release ? ' actionable' : '')}>
                      {status}
                    </span>
                    {rec && (
                      <span>
                        {title !== rec.perspectiveLabel ? rec.perspectiveLabel + ' · ' : ''}
                        {time(sent?.selectedMs ?? review?.instantOnBMs ?? 0)}
                      </span>
                    )}
                    {share && (
                      <span>
                        {time(share.durationMs)} · Until {date(share.expiry)}
                      </span>
                    )}
                  </div>
                  {sent?.safeAction && !sent.canSave && (
                    <p className="cs-hint">{sent.safeAction.replace(/\bJo\b/g, () => friend.name)}</p>
                  )}
                </div>
                <div className="mail-actions">
                  {review && (
                    <button
                      className="cs-button cs-button--primary cs-button--compact"
                      disabled={busy}
                      onClick={() => inspect(review)}
                    >
                      <Icon name="lock" />
                      Inspect privately
                    </button>
                  )}
                  {share && (
                    <button
                      className="cs-button cs-button--secondary cs-button--compact"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await api.request('/api/grants/' + encodeURIComponent(share.grantAlias), {
                            method: 'DELETE',
                            ifMatch: String(share.revision),
                          });
                          notify('Access revoked for ' + friend.name + '.');
                        })
                      }
                    >
                      Revoke access
                    </button>
                  )}
                  {sent?.release && (
                    <People value={{ local: true, a: name, b: friend.name }}>
                      <SharedPlayer
                        key={sent.release.grantAlias + ':' + sent.progressRevision}
                        client={api}
                        fallback={fallback}
                        wish={sent}
                        view={sent.release}
                        original={original}
                        onReturn={onReturn}
                        recording={rec}
                        cues={tracks[sent.sourceVersionId] ?? []}
                      />
                    </People>
                  )}
                  {sharing}
                  {sent &&
                    sent.state !== 'closed' &&
                    !sent.canSave &&
                    (!sent.keepLooking || sent.state === 'ready') && (
                      <button className="cs-quiet" disabled={busy} onClick={() => change(sent, 'cancel')}>
                        Cancel request
                      </button>
                    )}
                </div>
                {sent && (
                  <FollowUp
                    wish={sent}
                    busy={busy}
                    act={(action, at) => change(sent, action, at)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
