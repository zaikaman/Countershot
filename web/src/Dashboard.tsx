import { Icon, Wordmark } from './Identity';
import { Guide } from './Welcome';
import { photos } from './photos';
import type { PairState } from './Pairing';
import type { RecordingItem } from './Library';
import type { SessionInfo } from '@shared/contracts';
import type { WishSummary } from './WishStatus';
import type { Profile } from './workspace';

interface Props {
  session: SessionInfo;
  profile: Profile | null;
  pair: PairState;
  recordings: RecordingItem[];
  wishes: WishSummary[];
  reviews: number;
}
export function Sidebar({
  session,
  profile,
  pair,
  recordings,
  wishes,
  reviews,
  page,
  busy,
  logout,
  switchFriend,
}: Props & { page: string; busy: boolean; logout: () => void; switchFriend: (space: string) => void }) {
  const ask = !!profile || session.role === 'a',
    box = !ask && pair.boxSelected;
  const nav = (id: string, title: string, icon: Parameters<typeof Icon>[0]['name'], count?: number) => (
    <a href={'#' + id} aria-current={page === id ? 'page' : undefined}>
      <Icon name={icon} />
      <span>{title}</span>
      {!!count && <small aria-hidden="true">{count}</small>}
    </a>
  );
  return (
    <aside>
      <div className="side-logo">
        <a href="#home">
          <Wordmark />
        </a>
        <button className="cs-quiet" aria-label="Sign out" disabled={busy} onClick={logout}>
          <Icon name="exit" />
        </button>
      </div>
      {profile?.multiple && (profile.partner || profile.spaces.length > 1) && (
        <label className="friend-switch">
          <Icon name="partner" />
          <select
            aria-label="Active friend"
            disabled={busy}
            value={profile.current}
            onChange={(event) => switchFriend(event.currentTarget.value)}
          >
            {profile.spaces.map((space, i) => (
              <option key={space.id} value={space.id}>
                {space.partner
                  ? space.partner +
                    ' · @' +
                    space.handle +
                    (profile.spaces.filter((s) => s.handle === space.handle).length > 1
                      ? ' · ' + (i + 1)
                      : '')
                  : (space.pending ? 'Invite sent' : 'New invitation') + ' · ' + (i + 1)}
              </option>
            ))}
            <option value="new">+ Invite a friend</option>
          </select>
        </label>
      )}
      <nav aria-label="Workspace">
        {nav('home', 'Home', 'home')}
        {!box && nav('recordings', profile ? 'Library' : 'Recordings', 'library', recordings.length)}
        {ask && recordings.length > 0 && nav('moment', 'Moment', 'frames')}
        {nav(
          'requests',
          ask ? 'Requests' : 'Reviews',
          profile ? 'outgoing' : 'inbox',
          ask ? wishes.filter((w) => w.state === 'ready').length : reviews,
        )}
        {profile && nav('reviews', 'Reviews', 'inbox', reviews)}
        {!ask && pair.status === 'active' && !profile && nav('collection', 'Collection', 'library')}
        {nav('partner', profile?.multiple ? 'Partners' : 'Partner', 'partner')}
        {profile && nav('account', 'Account', 'person')}
      </nav>
      <div className="side-base">
        <Guide />
        <div className="side-user">
          <span>{Array.from(session.displayLabel)[0]}</span>
          <div>
            <strong>{session.displayLabel}</strong>
            <small>{profile ? '@' + session.username : ask ? 'Requester' : 'Contributor'}</small>
          </div>
          <button className="cs-quiet" aria-label="Sign out" disabled={busy} onClick={logout}>
            <Icon name="exit" />
          </button>
        </div>
      </div>
    </aside>
  );
}

export function Dashboard({
  session,
  profile,
  pair,
  recordings,
  wishes,
  reviews,
  select,
}: Props & { select: (rec: RecordingItem) => void }) {
  const ask = !!profile || session.role === 'a',
    box = !ask && pair.boxSelected;
  const connected = pair.status === 'active',
    waiting = pair.status === 'pending' && pair.selfConsentedAt;
  const ready = wishes.filter((w) => w.state === 'ready').length;
  const matching = wishes.find((w) => w.state === 'ready') ?? wishes[0];
  const featured = profile
    ? (recordings.find((r) => r.versionId === matching?.sourceVersionId) ?? recordings[0])
    : null;
  const missingPartner = profile && !profile.partner;
  const added = box || recordings.length > 0;
  const next =
    profile && connected && reviews
      ? 'reviews'
      : profile && connected && pair.twoWay !== 'enabled'
        ? 'partner'
        : !connected && (!waiting || missingPartner)
          ? 'partner'
          : !added
            ? 'recordings'
            : !connected
              ? 'partner'
              : !ask || wishes.length
                ? 'requests'
                : 'moment';
  const [heading, copy, button] =
    next === 'partner'
      ? connected
        ? [
            'Requests both ways',
            pair.twoWay === 'waiting'
              ? 'Waiting for your friend to agree to two-way searches.'
              : 'Review sound permissions so either of you can request a clip.',
            'View connection',
          ]
        : [
            missingPartner
              ? 'Who filmed the other angle?'
              : waiting
                ? 'Waiting for your partner'
                : 'Connect your cameras',
            missingPartner
              ? 'Invite a friend to compare sound. Their video stays private until they approve a clip.'
              : waiting
                ? 'Your partner still needs to agree before either video can be compared.'
                : 'Both of you need to agree before Countershot can compare sound.',
            missingPartner ? 'Invite partner' : 'View connection',
          ]
      : next === 'recordings'
        ? [
            'Add your first recording',
            ask
              ? 'Pick a video with a sound you both captured, like a cheer or a laugh.'
              : 'Add the video you filmed. You’ll review each match privately.',
            'Add a video',
          ]
        : next === 'moment'
          ? [
              'Find another angle',
              'Pause on the instant you want to see from the other side.',
              'Choose a moment',
            ]
          : ask && next !== 'reviews'
            ? [
                ready ? 'Ready to watch' : 'Your requests',
                ready
                  ? 'Your partner approved a clip. Play the two angles together.'
                  : 'See the latest search results and your partner’s decisions.',
                'View requests',
              ]
            : [
                reviews ? 'Ready for review' : 'You’re all set',
                reviews
                  ? 'Inspect the cut and decide exactly what to share.'
                  : 'When your partner finds a match, you’ll see it in Reviews.',
                'Open reviews',
              ];
  return (
    <section className="dash">
      <div className="dash-head">
        <h1>Hello, {session.displayLabel}</h1>
        {!box && (
          <a className="cs-button cs-button--primary" href="#recordings">
            <Icon name="plus" />
            Add recording
          </a>
        )}
      </div>
      <div className="next-action">
        <div>
          <h2>{heading}</h2>
          <p>{copy}</p>
          <a className="cs-button" href={'#' + next}>
            {button}
            <Icon name="arrow" />
          </a>
        </div>
        {featured ? (
          <div className="featured-video" aria-hidden="true">
            <video
              muted
              playsInline
              preload="metadata"
              src={
                '/api/recordings/' +
                encodeURIComponent(featured.recordingId) +
                '/media?version=' +
                encodeURIComponent(featured.versionId) +
                '#t=' +
                (featured.versionId === matching?.sourceVersionId
                  ? matching.selectedMs / 1000
                  : featured.durationMs / 2000)
              }
            />
            <span>{featured.perspectiveLabel}</span>
          </div>
        ) : (
          <div className="print-pair" aria-hidden="true">
            <img src={photos[ask ? 0 : 2]} alt="" />
            <img src={photos[ask ? 1 : 5]} alt="" />
          </div>
        )}
      </div>
      <div className="dash-columns">
        <section>
          <div className="row-title">
            <h2>{box ? 'Collection' : 'Recent recordings'}</h2>
            <a href={box ? '#collection' : '#recordings'}>
              {added ? 'View all' : 'Open library'}
              <Icon name="arrow" />
            </a>
          </div>
          {box ? (
            <p className="cs-hint">Your videos come from your selected Box folder.</p>
          ) : !recordings.length ? (
            <a href="#recordings" className="empty-library">
              <Icon name="camera" />
              <strong>Your library is empty</strong>
              <span>Choose an MP4 under 30 MiB</span>
            </a>
          ) : (
            recordings.slice(0, 4).map((rec) => (
              <button className="recent" key={rec.versionId} onClick={() => select(rec)}>
                {profile ? (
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
                      '#t=0.2'
                    }
                  />
                ) : (
                  <Icon name="camera" />
                )}
                <span>
                  <strong>{rec.perspectiveLabel}</strong>
                  <small>
                    {(rec.durationMs / 1000).toFixed(1)} s · {new Date(rec.createdAt).toLocaleDateString()}
                  </small>
                </span>
                <Icon name="arrow" />
              </button>
            ))
          )}
        </section>
        <section>
          <div className="row-title">
            <h2>{connected && added ? 'Activity' : 'Getting started'}</h2>
          </div>
          {[
            [
              connected,
              connected
                ? profile?.partner
                  ? 'Connected with ' + profile.partner
                  : 'Connected'
                : waiting
                  ? 'Awaiting partner'
                  : 'Connect with a partner',
              'partner',
            ],
            [
              added,
              box ? 'Box collection' : added ? 'Video added' : 'Add a recording',
              box ? 'collection' : 'recordings',
            ],
            [
              ask ? wishes.length > 0 : reviews > 0,
              ask
                ? wishes.length
                  ? wishes.length + ' request' + (wishes.length === 1 ? '' : 's')
                  : 'Find a moment'
                : reviews
                  ? reviews + ' pending'
                  : 'Review requests',
              ask && !wishes.length ? (added ? 'moment' : 'recordings') : 'requests',
            ],
            ...(profile && connected
              ? [[reviews === 0, reviews ? reviews + ' to review' : 'Reviews up to date', 'reviews']]
              : []),
          ].map(([done, title, to], i) => (
            <a key={i} className="task" href={'#' + to}>
              <span className={done ? 'done' : ''}>{done ? <Icon name="check" /> : i + 1}</span>
              {title}
              <Icon name="arrow" />
            </a>
          ))}
        </section>
      </div>
    </section>
  );
}
