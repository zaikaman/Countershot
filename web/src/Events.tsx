import { useEffect, useState, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { usePeople } from './workspace';
import { AgentPlan, PlanningConsent } from './AgentPlan';
import type { EventWish, PrivateEvent } from '@shared/events';
import type { CaptionCue } from './Captions';
import type { RecordingItem } from './Library';
import type { ApiClient } from './client';
import { Icon } from './Identity';
import { ActivityDialog } from './ActivityDialog';
import { RecordingChoices } from './RecordingChoices';
import { date, seconds, eventError, mediaPath, type EventFeed } from './useEvents';
import { EventReviewEditor } from './EventReviewEditor';
import { EventFilm } from './EventFilm';
import { BoxFilms } from './BoxFilms';
import './events.css';

type Props = {
  boxFilms?: boolean;
  guest?: string | undefined;
  sample?: { created: number; id: string };
  feed: EventFeed;
  client: ApiClient;
  recordings: RecordingItem[];
  tracks: Record<string, CaptionCue[]>;
  route: string;
};
type Detail = Props & { event: PrivateEvent; me: string };
const root = (g: PrivateEvent) => '#events/' + g.id;
const primary = 'cs-button cs-button--primary';
const secondary = 'cs-button cs-button--secondary';
function Consent() {
  return (
    <label className="ev-consent">
      <input type="checkbox" required />
      <span>
        Allow automatic sound comparisons across my current and future Library videos with audio for this
        event. Original videos stay private; only I can review my matches and choose who can watch.
      </span>
    </label>
  );
}

function Join({ feed, client, route, guest }: Props) {
  const token = route.slice(6);
  const [info, setInfo] = useState<Pick<PrivateEvent, 'id' | 'host' | 'name'>>();
  const [failed, fail] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    client
      .request<Pick<PrivateEvent, 'id' | 'host' | 'name'>>('/api/events/invitation', {
        method: 'POST',
        body: { invite: token },
        signal: controller.signal,
      })
      .then((r) => {
        if (!controller.signal.aborted) {
          setInfo(r.data);
          fail('');
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(eventError(e));
      });
    return () => controller.abort();
  }, [client, token, attempt]);
  const joined = feed.home?.events.find((g) => g.id === info?.id);
  return (
    <div className="ev-setup">
      <p className="ev-kicker">
        <Icon name="lock" />
        Private invitation
      </p>
      {failed ? (
        <>
          <p role="alert">{failed}</p>
          <button className={secondary} onClick={() => retry((n) => n + 1)}>
            Check again
          </button>
        </>
      ) : !info ? (
        <p role="status">Checking the invitation…</p>
      ) : (
        <>
          <h1>{info.name}</h1>
          <p>
            Hosted by {info.host.name} · @{info.host.username}
          </p>
          {joined ? (
            <a href={root(joined)} className={primary}>
              Open event
            </a>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (await feed.act({ action: 'join', consent: true, invite: token }))
                  location.replace('#events/' + info.id);
              }}
            >
              <p>
                Joining as <strong>{guest || '@' + feed.home?.me}</strong>.{' '}
                {guest
                  ? 'Members see your name and guest ID. Your email stays private.'
                  : 'Members see your name and username.'}{' '}
                Leave any time to stop searches and withdraw your clips.
              </p>
              <Consent />
              <button disabled={!!feed.busy} className={primary}>
                Join event
              </button>
            </form>
          )}
        </>
      )}
      <a href="#events">Back to events</a>
    </div>
  );
}

function Index({ feed, route, recordings, client, guest }: Props) {
  const [bad, invalid] = useState(false);
  const events = feed.home!.events;
  if (!guest && route === 'events/new')
    return (
      <div className="ev-setup">
        <a className="ev-back" href="#events">
          <Icon name="back" />
          Events
        </a>
        <h1>Create an event</h1>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const name = String(new FormData(e.currentTarget).get('title')).trim();
            const res = await feed.act({ action: 'create', name, consent: true });
            if (res?.events[0]) location.replace(root(res.events[0]) + '/invite');
          }}
        >
          <label>
            Event name
            <input
              name="title"
              type="text"
              placeholder="Grandma’s birthday"
              required
              maxLength={80}
              pattern=".*\S.*"
            />
          </label>
          <p>
            People with your link can join and see each other’s names and usernames. You can close the event
            at any time.
          </p>
          <Consent />
          <button disabled={!!feed.busy} className={primary}>
            Create event
          </button>
        </form>
      </div>
    );
  if (route === 'events/join')
    return (
      <div className="ev-setup">
        <a className="ev-back" href="#events">
          <Icon name="back" />
          Events
        </a>
        <h1>Join an event</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            try {
              const url = new URL(String(new FormData(e.currentTarget).get('link')).trim());
              if (url.origin === location.origin && /^#event=[a-zA-Z0-9_-]{32}$/.test(url.hash)) {
                location.hash = url.hash;
                return;
              }
            } catch {
              /* Show guidance below. */
            }
            invalid(true);
          }}
        >
          <label>
            Invitation link
            <input type="url" name="link" autoComplete="off" required />
          </label>
          {bad && (
            <p className="cs-alert" role="alert">
              Paste the full event link from this Countershot workspace.
            </p>
          )}
          <button className={primary}>Review invitation</button>
        </form>
      </div>
    );
  return (
    <>
      <header className="dash-head">
        <h1>Events</h1>
        <div className="ev-actions">
          <a href="#events/join" className={secondary}>
            Join with a link
          </a>
          {!guest && events.length > 0 && (
            <a className={primary} href="#events/new">
              <Icon name="plus" />
              Create event
            </a>
          )}
        </div>
      </header>
      {events.length ? (
        events.map((g) => {
          const review = g.reviews.find((r) => r.state === 'pending');
          const t = review ?? g.wishes[0];
          const rec = recordings.find((v) => v.recordingId === t?.recordingId);
          return (
            <a key={g.id} className="ev-row" href={root(g)}>
              {rec && t ? (
                <video
                  muted
                  playsInline
                  preload="metadata"
                  aria-hidden="true"
                  src={client.url(mediaPath(rec)) + '#t=' + t.instantMs / 1000}
                />
              ) : (
                <span className="ev-avatar">
                  <Icon name="events" />
                </span>
              )}
              <span>
                <strong>{g.name}</strong>
                <small>
                  {g.members.length === 1 ? 'Just you' : g.members.length + ' members'} ·{' '}
                  {review
                    ? 'Ready for review'
                    : g.moments.length
                      ? 'Shared clips'
                      : g.host.username === feed.home?.me
                        ? 'Hosting'
                        : 'Hosted by ' + g.host.name}
                </small>
              </span>
              <Icon name="arrow" />
            </a>
          );
        })
      ) : guest ? (
        <section className="ev-setup">
          <h2>Have an invitation?</h2>
          <p>Open the link from your host or paste it above to see the event before you join.</p>
        </section>
      ) : (
        <section className="ev-empty">
          <div>
            <h2>Who else was filming?</h2>
            <p>
              Bring everyone’s cameras together. We’ll automatically listen for matching sounds across
              members’ videos — or pick a moment yourself. Each person chooses what to share.
            </p>
            <a className={primary} href="#events/new">
              <Icon name="plus" />
              Create event
            </a>
          </div>
          {recordings.length ? (
            <div className="ev-prints" aria-hidden="true">
              {recordings.slice(0, 2).map((r) => (
                <video
                  key={r.recordingId}
                  muted
                  playsInline
                  preload="metadata"
                  src={client.url(mediaPath(r)) + '#t=' + r.durationMs / 2000}
                />
              ))}
              {recordings.length === 1 && (
                <span>
                  <Icon name="camera" />
                </span>
              )}
            </div>
          ) : (
            <div className="ev-prints" aria-hidden="true">
              <span>
                <Icon name="camera" />
              </span>
              <span>
                <Icon name="camera" />
              </span>
            </div>
          )}
        </section>
      )}
    </>
  );
}

function Invitation({ event: g, feed }: Detail) {
  const [message, report] = useState('');
  const link =
    g.inviteExpires && feed.issued?.id === g.id && feed.issued.until === g.inviteExpires
      ? location.origin + '/signup#event=' + feed.issued.token
      : '';
  const change = async (action: 'invite' | 'revokeInvite') => {
    report('');
    if ((await feed.act({ action, eventId: g.id, revision: g.revision })) && action === 'revokeInvite')
      report('Link turned off. Members can still open the event.');
  };
  return (
    <section className="ev-setup">
      <h2>Invite friends</h2>
      <p>
        Anyone with this private link can join for 24 hours. Send it only to people you trust. A new link
        cancels the old one.
      </p>
      {link && (
        <div className="ev-invite">
          <QRCodeSVG value={link} title="Scan to join the event" marginSize={4} size={180} />
          <div>
            <label>
              Invitation link
              <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
            </label>
            <button
              className={primary}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  report('Link copied.');
                } catch {
                  report('Select the link and copy it manually.');
                }
              }}
            >
              <Icon name="copy" />
              Copy link
            </button>
          </div>
        </div>
      )}
      {g.inviteExpires && (
        <p>
          Link active until {date(g.inviteExpires)}.{!link && ' Create a new one if you didn’t keep a copy.'}
        </p>
      )}
      {location.hostname === '127.0.0.1' && (
        <p className="cs-hint">
          This test runs on this computer. Use another browser profile here to open the link.
        </p>
      )}
      <div className="ev-actions">
        <button
          disabled={!!feed.busy}
          className={link ? secondary : primary}
          onClick={() => change('invite')}
        >
          {g.inviteExpires ? 'Replace link' : 'Create invitation link'}
        </button>
        {g.inviteExpires && (
          <button className="cs-quiet" disabled={!!feed.busy} onClick={() => change('revokeInvite')}>
            Turn off link
          </button>
        )}
      </div>
      <p role="status">{message}</p>
      <a className="ev-back" href={root(g)}>
        Open event <Icon name="arrow" />
      </a>
    </section>
  );
}

function Ask({ client, event: g, recordings, feed, sample }: Detail) {
  const { searches } = usePeople();
  const [approved, approve] = useState<string>();
  const planner = feed.home?.planner;
  const [id, setId] = useState('');
  const [ms, setMs] = useState(0);
  const [error, setError] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const item = recordings.find((r) => r.recordingId === id) ?? recordings[0];
  if (!item)
    return (
      <a href="#recordings" className={primary}>
        Add a recording
      </a>
    );
  return (
    <form
      className="solo-edit"
      onSubmit={async (e) => {
        e.preventDefault();
        video.current?.pause();
        const question = String(new FormData(e.currentTarget).get('question')).trim();
        if (searches === 0 || (planner && planner !== approved)) return;
        approve(undefined);
        if (
          await feed.act({
            action: 'request',
            ...(planner ? { modelConsent: planner } : {}),
            eventId: g.id,
            recordingId: item.recordingId,
            instantMs: ms,
            question,
          })
        )
          location.replace(root(g));
      }}
    >
      <div>
        <video
          key={item.versionId}
          controls
          playsInline
          ref={video}
          aria-label="Your event recording"
          className="ev-video"
          src={client.url(mediaPath(item))}
          onTimeUpdate={(e) =>
            setMs(Math.min(item.durationMs - 1, Math.round(e.currentTarget.currentTime * 1000)))
          }
          onError={() => setError(true)}
        />
        <label>
          Marked instant · {seconds(ms)}
          <input
            type="range"
            min="0"
            max={item.durationMs - 1}
            step="1"
            value={ms}
            onChange={(e) => {
              const next = Number(e.target.value);
              setMs(next);
              if (video.current) {
                video.current.pause();
                video.current.currentTime = next / 1000;
              }
            }}
          />
        </label>
        {error && <p role="alert">Couldn’t load this video. Check your connection or choose another.</p>}
        <RecordingChoices recordings={recordings} client={client} item={item}
          onChange={(next) => {
            setId(next.recordingId);
            setMs(0);
            setError(false);
          }} />
      </div>
      <div className="solo-panel">
        <h2>Find another angle</h2>
        <p>
          Pause at a sound you all heard. We’ll compare up to eight seconds around it. Each match goes to its
          owner for review.
        </p>
        <label>
          Private note (optional)
          <input type="text" name="question" placeholder="Who started laughing?" maxLength={180} />
        </label>
        {planner && (
          <PlanningConsent
            busy={!!feed.busy}
            allowed={approved === planner}
            change={(v) => approve(v ? planner : undefined)}
          />
        )}
        {(searches !== 0 || feed.busy) && (
          <button className={primary} disabled={!!feed.busy || error || !!(planner && approved !== planner)}>
            Search this event
          </button>
        )}
        <p className="cs-hint">
          {sample
            ? 'This search and shared clips expire with your sample.'
            : 'Your note and original stay private. The search and any shared clips expire in seven days.'}
        </p>
      </div>
    </form>
  );
}
function Wish({ w, event: g, feed, recordings, client }: Detail & { w: EventWish }) {
  const item = recordings.find((r) => r.recordingId === w.recordingId);
  const [confirm, ask] = useState(false);
  const act = async (action: 'offer' | 'retry' | 'keep' | 'cancel') => {
    const r = await feed.act({ action, wishId: w.id, revision: w.revision });
    if (action === 'offer') {
      const c = r?.events.find((i) => i.id === g.id)?.reviews.find((c) => c.momentId === w.id);
      if (c) location.hash = root(g) + '/review/' + c.id;
    }
  };
  const states = {
    searching: 'Checking event recordings…',
    miss: 'No angle shared yet',
    waiting: 'Watching for new recordings',
    uncertain: 'Try a clearer sound',
    shared: feed.checking?.has(w.id) ? 'Access unconfirmed' : 'Another angle is ready',
    interrupted: 'Search interrupted',
    review: 'Checked',
    declined: 'No angle shared',
  };
  return (
    <article className="ev-entry">
      <div className="ev-row">
        {item && (
          <video
            aria-hidden="true"
            muted
            playsInline
            preload="metadata"
            src={client.url(mediaPath(item)) + '#t=' + w.instantMs / 1000}
          />
        )}
        <div>
          <strong>{w.question || item?.perspectiveLabel || 'Your moment'}</strong>
          <small>
            {seconds(w.instantMs)} · {states[w.status]}
          </small>
          {w.strategy && <AgentPlan strategy={w.strategy} expanded={false} />}
        </div>
      </div>
      <div className="ev-actions">
        {w.status !== 'searching' && w.status !== 'shared' && w.status !== 'interrupted' && !w.automatic && (
          <button className={primary} disabled={!!feed.busy} onClick={() => act('keep')}>
            Keep looking
          </button>
        )}
        {w.status !== 'searching' && (
          <button className={secondary} disabled={!!feed.busy} onClick={() => act('retry')}>
            Check again
          </button>
        )}
        {!g.reviews.some((r) => r.momentId === w.id) && (
          <button disabled={!!feed.busy} className={secondary} onClick={() => act('offer')}>
            Offer my angle
          </button>
        )}
        <ActivityDialog label="Search history and settings" onClose={() => ask(false)}>
          <p><strong>{w.question || item?.perspectiveLabel || 'Your moment'}</strong> · {seconds(w.instantMs)}</p>
          {w.nextCheck !== null && w.nextCheck < w.expiry && w.status !== 'searching' && (
            <p>
              {w.status === 'interrupted' ? 'Retry' : 'Next check'} due {date(w.nextCheck)}. It may start later
              if the service is busy.
            </p>
          )}
          {w.status === 'interrupted' && w.nextCheck === null && (
            <p>Automatic checks paused. Choose Check again to retry.</p>
          )}
          <ol className="cs-history">
            {[...w.history].reverse().map((h, i) => (
              <li key={i}>
                <div>
                  <strong>
                    {h.trigger === 'scheduled'
                      ? 'Scheduled check'
                      : h.trigger === 'immediate'
                        ? 'Immediate check'
                        : h.trigger === 'retry'
                          ? 'Automatic retry'
                          : h.trigger === 'manual'
                            ? 'Your request'
                            : 'Search update'}
                  </strong>
                  <time dateTime={new Date(h.at).toISOString()}>{new Date(h.at).toLocaleString()}</time>
                </div>
                {h.message}
              </li>
            ))}
          </ol>
          <p>
            Only you see this search. {w.automatic ? 'New recordings trigger another check. ' : ''}Expires{' '}
            {date(w.expiry)}.
          </p>
          {confirm ? (
            <>
              <p>Remove this search and end playback of all clips shared for this moment?</p>
              <div className="ev-actions">
                <button className={secondary} disabled={!!feed.busy} onClick={() => act('cancel')}>
                  Yes, remove search
                </button>
                <button className="cs-quiet" onClick={() => ask(false)}>
                  Keep search
                </button>
              </div>
            </>
          ) : (
            <button className="ev-danger" onClick={() => ask(true)}>
              Remove search
            </button>
          )}
          {feed.error && <p role="alert">{feed.error}</p>}
        </ActivityDialog>
      </div>
    </article>
  );
}

function PlaybackEnded({ dismiss }: { dismiss: () => void }) {
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) message.current?.focus();
  }, []);
  return (
    <div className="ev-ended">
      <Icon name="lock" />
      <p role="status" tabIndex={-1} ref={message}>
        Playback stopped. This moment is no longer shared with you.
      </p>
      <button type="button" className="cs-quiet" onClick={dismiss}>Dismiss</button>
    </div>
  );
}

function DetailPage(props: Detail) {
  const { me, event: g, route, feed, recordings, client } = props;
  const [, , section, clipId] = route.split('/');
  const host = !props.sample && g.host.username === me;
  const pending = g.reviews.filter((r) => r.state === 'pending');
  const approved = g.reviews.filter((r) => r.state === 'approved');
  const review = g.reviews.find((r) => r.id === clipId);
  const [confirm, ask] = useState(false);
  const [viewing, setViewing] = useState<string>();
  const members = useRef<HTMLButtonElement>(null);
  const shared = g.moments.filter(
    (m) => m.angles.some((a) => a.owner.username !== me) || (!m.source && m.angles.length > 1),
  );
  const moment = shared.find((m) => m.id === clipId);
  const rows = (items: typeof pending) =>
    items.map((c) => {
      const rec = recordings.find((r) => r.recordingId === c.recordingId);
      return (
        <a className="ev-row" href={root(g) + '/review/' + c.id} key={c.id}>
          {rec ? (
            <video
              muted
              playsInline
              aria-hidden="true"
              preload="metadata"
              src={client.url(mediaPath(rec)) + '#t=' + c.instantMs / 1000}
            />
          ) : (
            <span className="ev-avatar">
              <Icon name="frames" />
            </span>
          )}
          <span>
            <strong>
              {c.original
                ? 'Your angle'
                : c.origin === 'discovery'
                  ? 'Automatic discovery'
                  : c.requester!.name + '’s moment'}
            </strong>
            <small>
              {rec?.perspectiveLabel} · {seconds(c.endMs - c.startMs)} ·{' '}
              {c.state === 'pending'
                ? 'Only you can see this'
                : c.viewers.length === 1
                  ? '1 viewer'
                  : c.viewers.length + ' viewers'}
            </small>
          </span>
          <Icon name="arrow" />
        </a>
      );
    });
  return (
    <>
      <a href={section ? root(g) : '#events'} className="ev-back">
        <Icon name="back" />
        {section ? 'Back to event' : 'All events'}
      </a>
      <header className="dash-head">
        <h1>{g.name}</h1>
        {!section && (
          <div className="ev-actions">
            {host && (
              <a href={root(g) + '/invite'} className={g.members.length === 1 ? primary : secondary}>
                <Icon name="partner" />
                Invite friends
              </a>
            )}
            <a
              className={g.members.length === 1 ? secondary : primary}
              href={recordings.length ? root(g) + '/ask' : '#recordings'}
            >
              <Icon name={recordings.length ? 'frames' : 'plus'} />
              {recordings.length ? 'Find another angle' : 'Add videos'}
            </a>
          </div>
        )}
      </header>
      {props.sample && !section && (
        <p className="demo-intro">
          Sample event prepared at {date(props.sample.created)}. Switch between Alex and Jo to try both roles.
          Only you can see these decisions.
        </p>
      )}
      {section === 'invite' && host ? (
        <Invitation {...props} />
      ) : section === 'ask' ? (
        <Ask {...props} />
      ) : section === 'moment' ? (
        moment ? <EventFilm key={moment.id} {...props} moment={moment} /> :
          <p role="status">This moment is no longer shared. <a href={root(g)}>Return to event</a></p>
      ) : section === 'review' ? (
        review ? (
          <EventReviewEditor key={review.id + ':' + review.revision} {...props} clip={review} />
        ) : (
          <p role="status">
            This clip is no longer available. <a href={root(g)}>Return to event</a>
          </p>
        )
      ) : (
        <>
          <div className="ev-members">
            <span>{g.members.length === 1 ? 'Just you' : g.members.length + ' members'}</span>
            <ActivityDialog label="Search permissions" title="Members and permissions"
              icon="partner" triggerRef={members} onClose={() => ask(false)}>
              <p>
                Everyone here allows automatic comparisons across current and future Library videos with sound.
                Original videos stay private. Owners choose who can play each clip.
              </p>
              <ul className="ev-roster">
                {g.members.map((p) => (
                  <li key={p.username}>
                    <strong>{p.name}</strong>
                    {!props.sample && <span>@{p.username}</span>}
                    {p.username === g.host.username && <small>Host</small>}
                  </li>
                ))}
              </ul>
              {props.sample ? (
                <p>Sample membership is fixed for this visit.</p>
              ) : confirm ? (
                <>
                  <p>
                    {host
                      ? 'This ends access to the event and all its clips for everyone.'
                      : 'Leaving stops searches and removes your event clips and requests.'}{' '}
                    Your Library videos stay private.
                  </p>
                  <div className="ev-actions">
                    <button
                      disabled={!!feed.busy}
                      className={secondary}
                      onClick={async () => {
                        if (await feed.act({ action: 'leave', eventId: g.id, revision: g.revision }))
                          location.replace('#events');
                      }}
                    >
                      {host ? 'Yes, close event' : 'Yes, leave event'}
                    </button>
                    <button className="cs-quiet" onClick={() => ask(false)}>
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <button className="ev-danger" onClick={() => ask(true)}>
                  {host ? 'Close event' : 'Leave event'}
                </button>
              )}
              {feed.error && <p role="alert">{feed.error}</p>}
            </ActivityDialog>
          </div>
          {!props.sample && g.discoveryStatus === 'scanning' && (
            <p role="status" className="cs-hint">
              Checking event videos for matching sound automatically…
            </p>
          )}
          {!props.sample && g.discoveryStatus === 'incomplete' && (
            <p role="status" className="cs-hint">
              Automatic checks will finish when everyone’s library is available.
            </p>
          )}
          {!props.sample && g.discoveryStatus === 'interrupted' && (
            <p role="status" className="cs-hint">
              Automatic checks paused after an interruption and will retry automatically.
            </p>
          )}
          {viewing && !shared.some(m => m.id === viewing) && (
            <PlaybackEnded dismiss={() => {
              setViewing(undefined);
              members.current?.focus();
            }} />
          )}
          {pending.length > 0 && (
            <section>
              <h2>For your review</h2>
              {rows(pending)}
            </section>
          )}
          {shared.length > 0 && (
            <section>
              <h2>Shared moments</h2>
              {shared.map((m) => (
                <EventFilm key={m.id} {...props} moment={m} onViewing={setViewing} />
              ))}
            </section>
          )}
          {g.wishes.length > 0 && (
            <section>
              <h2>Your searches</h2>
              {g.wishes.map((w) => (
                <Wish key={w.id} w={w} {...props} />
              ))}
            </section>
          )}
          {approved.length > 0 && (
            <section>
              <h2>Clips you shared</h2>
              {rows(approved)}
            </section>
          )}
          {props.boxFilms && !props.sample && !!approved.length && (
            <BoxFilms
              client={client}
              event={feed.checking ? { ...g, moments: g.moments.filter(m => !feed.checking?.has(m.id)) } : g}
              me={me}
              guest={!!props.guest}
              recordings={recordings}
            />
          )}
          {!g.wishes.length && !g.reviews.length && !shared.length && (
            <section className="ev-empty ev-guidance">
              <div>
                <h2>{recordings.length ? 'Automatic discovery is on.' : 'What did your camera catch?'}</h2>
                <p>
                  {recordings.length
                    ? 'Matching sounds across members’ videos appear here for private review with no request needed. You can also pause on a specific moment to search for it.'
                    : 'Add your videos once in Library. We’ll listen for sounds you captured together and bring each match here for you to review.'}
                </p>
              </div>
              {recordings[0] && (
                <video
                  className="ev-video"
                  aria-hidden="true"
                  muted
                  playsInline
                  preload="metadata"
                  src={client.url(mediaPath(recordings[0])) + '#t=' + recordings[0].durationMs / 2000}
                />
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}
export function Events(props: Props) {
  const { feed, route } = props;
  const { home, error, failure } = feed;
  const id = route.split('/')[1];
  const g = home?.events.find((g) => g.id === id);
  return (
    <section className="events">
      {(error || failure) && (
        <div className="cs-alert" role="alert">
          {error || failure}{' '}
          <button
            className="cs-quiet"
            onClick={() => {
              feed.clear();
              feed.retry();
            }}
          >
            Refresh
          </button>
        </div>
      )}
      {!home ? (
        <p role="status">Opening events…</p>
      ) : route.startsWith('event=') ? (
        <Join {...props} />
      ) : g ? (
        <DetailPage key={route} {...props} me={home.me} event={g} />
      ) : id && !['join', 'new'].includes(id) ? (
        <p>
          This event is no longer available. <a href="#events">All events</a>
        </p>
      ) : (
        <Index {...props} />
      )}
      {!props.sample && !!home?.decisions?.length && !route.startsWith('event=') && (
        <div className="ev-history">
          <ActivityDialog label="Your sharing history">
            <p>Only you see this history. Access changes immediately, even if WorkOS is offline.</p>
            <ol>{home.decisions.map(d=><li key={d.cut+d.revision}>
              <strong>{d.action==='cut.approved'?'Approved':'Withdrew access'} · {date(d.occurred)}</strong>
              <span>Cut {d.cut.slice(0,8)} · Revision {d.revision}</span>
              <span className="audit-delivery" data-delivery={d.delivery}>
                {d.delivery === 'delivered' && <Icon name="check" />}
                {{local:'Saved here only',pending:'Waiting for WorkOS',delivered:'Delivered to WorkOS',unconfirmed:'WorkOS delivery unconfirmed'}[d.delivery]}
              </span>
            </li>)}</ol>
          </ActivityDialog>
        </div>
      )}
    </section>
  );
}
