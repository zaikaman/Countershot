import { useRef, useState } from 'react';
import type { EventReview, PrivateEvent } from '@shared/events';
import type { ApiClient } from './client';
import { date, seconds, mediaPath, type EventFeed } from './useEvents';
import type { RecordingItem } from './Library';
import { Icon } from './Identity';

type Props = {
  sample?: { id: string };
  clip: EventReview;
  event: PrivateEvent;
  me: string;
  feed: EventFeed;
  client: ApiClient;
  recordings: RecordingItem[];
};
const primary = 'cs-button cs-button--primary';
const secondary = 'cs-button cs-button--secondary';
function Audience({ event: g, me, feed, clip: c, sample }: Props) {
  const people = g.members.filter((p) => p.username !== me);
  const [names, setNames] = useState<string[]>([]);
  const [confirm, ask] = useState(false);
  if (!people.length)
    return (
      <p>
        Invite someone before sharing. <a href={'#events/' + g.id + '/invite'}>Invite friends</a>
      </p>
    );
  return (
    <div className="ev-stack">
      <fieldset>
        <legend>Who can watch?</legend>
        {people.length > 1 && (
          <label className="ev-check">
            <input
              type="checkbox"
              checked={names.length === people.length}
              onChange={(e) => {
                setNames(e.target.checked ? people.map((p) => p.username) : []);
                ask(false);
              }}
            />
            All current members
          </label>
        )}
        {people.map((p) => (
          <label key={p.username} className="ev-check">
            <input
              type="checkbox"
              checked={names.includes(p.username)}
              onChange={(e) => {
                setNames(e.target.checked ? [...names, p.username] : names.filter((n) => n !== p.username));
                ask(false);
              }}
            />
            <span>
              {p.name}
              {!sample && ' · @' + p.username}
            </span>
          </label>
        ))}
      </fieldset>
      {confirm ? (
        <div className="ev-stack">
          <p>
            Share{' '}
            <strong>
              {seconds(c.startMs)} to {seconds(c.endMs)}
            </strong>{' '}
            with{' '}
            <strong>
              {names.map((n) => (sample ? people.find((p) => p.username === n)?.name : '@' + n)).join(', ')}
            </strong>{' '}
            for playback until {date(c.expiry)}? They can record their screen. New members won’t get access.
          </p>
          {!sample && feed.home?.auditEnabled && <p className="cs-hint">
            WorkOS records approvals and withdrawals with the time, revision and private IDs for you and this cut.
            Your video and captions stay here.
          </p>}
          <button
            className={primary}
            disabled={!!feed.busy}
            onClick={() =>
              feed.act({
                action: 'approve',
                clipId: c.id,
                revision: c.revision,
                eventRevision: g.revision,
                viewers: names,
                confirmed: true,
              })
            }
          >
            Approve and share
          </button>
          <button className="cs-quiet" onClick={() => ask(false)}>
            Back to selection
          </button>
        </div>
      ) : (
        <button className={primary} disabled={!!feed.busy || !names.length} onClick={() => ask(true)}>
          Review sharing
        </button>
      )}
    </div>
  );
}

export function EventReviewEditor(props: Props) {
  const { clip: c, feed, client, event: g, recordings } = props;
  const [start, setStart] = useState(String(c.startMs / 1000)),
    [end, setEnd] = useState(String(c.endMs / 1000));
  const [checked, watch] = useState(false),
    [failed, fail] = useState(false),
    [confirm, ask] = useState(false);
  const [revision] = useState(g.revision);
  const [editing, edit] = useState(!c.prepared);
  const video = useRef<HTMLVideoElement>(null);
  const approved = c.state === 'approved';
  const item = recordings.find((r) => r.recordingId === c.recordingId);
  const a = Math.round(Number(start) * 1000),
    b = Math.round(Number(end) * 1000);
  const valid =
    start !== '' &&
    end !== '' &&
    a >= c.minMs &&
    a <= c.instantMs &&
    b > c.instantMs &&
    b <= c.maxMs &&
    b - a >= 40;
  const url =
    editing && item
      ? mediaPath(item) + '#t=' + c.instantMs / 1000
      : '/api/events/' + c.id + '/preview?revision=' + c.revision;
  const decline = async () => {
    if (await feed.act({ action: approved ? 'revoke' : 'decline', clipId: c.id, revision: c.revision }))
      location.replace('#events/' + g.id);
  };
  return (
    <div className="solo-edit">
      <div className="ev-stack">
        <video
          ref={video}
          key={url}
          className="ev-video"
          playsInline
          controls
          aria-label={editing ? 'Private original' : 'Exact clip preview'}
          disablePictureInPicture
          disableRemotePlayback
          src={client.url(url)}
          onError={() => fail(true)}
          onEnded={(e) => {
            const ranges = e.currentTarget.played;
            if (
              !editing &&
              ranges.length === 1 &&
              ranges.start(0) < 0.05 &&
              ranges.end(0) >= (c.endMs - c.startMs) / 1000 - 0.08
            )
              watch(true);
          }}
        />
        <div className="solo-title">
          <strong>
            {item?.perspectiveLabel} · {editing ? 'Private original' : 'Exact clip'}
          </strong>
          <span>
            {seconds(c.startMs)} – {seconds(c.endMs)}
          </span>
        </div>
        {failed && (
          <p role="alert">
            Couldn’t open this video.{' '}
            <button
              className="cs-quiet"
              onClick={() => {
                fail(false);
                video.current?.load();
              }}
            >
              Try again
            </button>
          </p>
        )}
        {editing && (
          <>
            <p>
              Keep the marked instant at <strong>{seconds(c.instantMs)}</strong> inside your cut. You can trim
              between {seconds(c.minMs)} and {seconds(c.maxMs)}.
            </p>
            <div className="ev-times">
              {(['Start', 'End'] as const).map((name, i) => (
                <label key={name}>
                  {name} (seconds)
                  <input
                    type="number"
                    step="0.001"
                    min={(i ? c.instantMs + 1 : c.minMs) / 1000}
                    max={(i ? c.maxMs : c.instantMs) / 1000}
                    value={i ? end : start}
                    onChange={(e) => {
                      const value = e.target.value;
                      (i ? setEnd : setStart)(value);
                      if (video.current && value && e.target.validity.valid) {
                        video.current.pause();
                        video.current.currentTime = Math.max(0, Number(value) - (i ? 0.04 : 0));
                      }
                    }}
                  />
                </label>
              ))}
            </div>
            {!valid && <p role="alert">Keep the marked instant and at least 0.04 seconds in the cut.</p>}
          </>
        )}
      </div>
      <div className="ev-box ev-stack">
        <p className="ev-kicker">
          <Icon name="lock" />
          {approved
            ? 'Playback access'
            : c.origin === 'discovery'
              ? 'Only you can see this · Automatic discovery'
              : 'Only you can see this · Event request'}
        </p>
        <h2>
          {approved
            ? 'Your shared clip'
            : c.original
              ? 'Offer your angle'
              : c.origin === 'discovery'
                ? 'Automatic discovery'
                : c.requester!.name + '’s moment'}
        </h2>
        {approved ? (
          <>
            <p>
              {c.viewers.length
                ? 'Shared with ' +
                  c.viewers
                    .map((n) => (props.sample ? g.members.find((p) => p.username === n)?.name : '@' + n))
                    .join(', ') +
                  ' until ' +
                  date(c.expiry) +
                  '.'
                : 'No current members have access.'}
            </p>
            {!props.feed.checking?.has(c.momentId) && g.moments.some((m) => m.id === c.momentId && m.angles.some(a => a.owner.username !== props.me)) && (
              <a className={primary} href={'#events/' + g.id + '/moment/' + c.momentId}>
                View shared moment
              </a>
            )}
          </>
        ) : editing ? (
          <>
            <p>
              {c.original
                ? 'Choose which seconds to offer.'
                : c.origin === 'discovery'
                  ? 'Your video captured the same sound as another recording in this event. No wish was needed.'
                  : 'Your video captured the same sound as ' +
                    (props.sample ? c.requester!.name : '@' + c.requester!.username) +
                    '’s recording.'}{' '}
              Check the picture and sound before sharing.
            </p>
            <button
              disabled={!valid || !!feed.busy || failed || !item}
              className={primary}
              onClick={() => {
                video.current?.pause();
                void feed.act({
                  action: 'prepare',
                  clipId: c.id,
                  revision: c.revision,
                  startMs: a,
                  endMs: b,
                });
              }}
            >
              {feed.busy === 'prepare' ? 'Preparing cut…' : 'Prepare preview'}
            </button>
          </>
        ) : (
          <button
            className={secondary}
            onClick={() => {
              edit(true);
              watch(false);
              fail(false);
            }}
          >
            Adjust trim
          </button>
        )}
        {!editing &&
          (!checked ? (
            <p role="status">{approved ? 'Replay the full clip to change who can watch.' : 'Play all ' + seconds(c.endMs - c.startMs) + ' of your preview to choose viewers.'}</p>
          ) : (
            <>
              {g.revision !== revision && (
                <p role="status">The event changed. Confirm the current viewers.</p>
              )}
              <Audience key={g.revision} {...props} />
            </>
          ))}
        {confirm ? (
          <>
            <p>
              {approved
                ? 'Everyone will lose playback access to this cut. Your original stays in Library. Copies already sent to Box can’t be recalled.'
                : 'Discard this proposal? No one will see the clip or your decision.'}
            </p>
            <div className="ev-actions">
              <button disabled={!!feed.busy} className={secondary} onClick={decline}>
                {approved ? 'Yes, withdraw' : 'Yes, decline'}
              </button>
              <button className="cs-quiet" onClick={() => ask(false)}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <button className="ev-danger" onClick={() => ask(true)}>
            {approved ? 'Withdraw access' : 'Decline'}
          </button>
        )}
      </div>
    </div>
  );
}
