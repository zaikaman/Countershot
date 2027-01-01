import { groupMoments, momentKey } from '@shared/moments';
import type { ReactNode } from 'react';
import { WorkspaceLink, WorkspaceNav } from './WorkspaceNav';
import { Icon } from './Identity';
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
  connections: number;
  eligible: boolean;
  eventCount?: number;
}

function NavGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="side-group" role="group" aria-label={label}>
      <span aria-hidden="true">{label}</span>
      {children}
    </div>
  );
}

export function Sidebar({
  session,
  profile,
  pair,
  recordings,
  wishes,
  reviews,
  eventCount,
  page,
  eligible,
  busy,
  logout,
}: Props & { page: string; busy: boolean; logout: () => void }) {
  const ask = !!profile || session.role === 'a',
    box = !ask && pair.boxSelected;
  const nav = (id: string, title: string, icon: Parameters<typeof Icon>[0]['name'], count?: number) => (
    <WorkspaceLink id={id} title={title} icon={icon} active={page === id} count={count} />
  );
  const home = nav('home', 'Home', 'home');
  const library = nav('recordings', profile ? 'Library' : 'Recordings', 'library', recordings.length);
  const moment =
    ask && recordings.length > 0 && (!profile || eligible || page === 'moment') &&
    nav('moment', 'Moment', 'frames');
  const partner = nav('partner', profile?.multiple ? 'Partners' : 'Partner', 'partner');
  return (
    <WorkspaceNav
      page={page}
      compact={!!profile}
      actions={
        <button className="cs-quiet" aria-label="Sign out" disabled={busy} onClick={logout}>
          <Icon name="exit" />
        </button>
      }
      footer={
        <>
          {!profile && <Guide />}
          <div className="side-user">
            <span>{Array.from(session.displayLabel)[0]}</span>
            <div>
              <strong title={session.displayLabel}>{session.displayLabel}</strong>
              <small>{profile?.guest ? 'Guest' : profile ? '@' + session.username : ask ? 'Requester' : 'Contributor'}</small>
            </div>
            <button className="cs-quiet" aria-label="Sign out" disabled={busy} onClick={logout}>
              <Icon name="exit" />
            </button>
          </div>
        </>
      }
    >
      {profile ? (
        <>
          <NavGroup label="Explore">
            {home}
            {nav('discoveries', 'Discoveries', 'discover')}
            {nav('events', 'Events', 'events', eventCount)}
          </NavGroup>
          <NavGroup label="Your videos">
            {library}
            {moment}
            {nav('wishes', 'Wishes', 'clock')}
          </NavGroup>
          {!profile.guest && (
            <NavGroup label="Sharing">
              {nav('inbox', 'Inbox', 'inbox', reviews + groupMoments(wishes.filter((w) => w.release)).size)}
              {partner}
            </NavGroup>
          )}
          <div className="side-tools">
            {nav('account', 'Account', 'person')}
            <Guide />
          </div>
        </>
      ) : (
        <>
          {home}
          {!box && library}
          {moment}
          {nav(
            'requests',
            ask ? 'Requests' : 'Reviews',
            'inbox',
            ask ? wishes.filter((w) => w.state === 'ready').length : reviews,
          )}
          {!ask && pair.status === 'active' && nav('collection', 'Collection', 'library')}
          {partner}
        </>
      )}
    </WorkspaceNav>
  );
}

export function Dashboard({
  session,
  profile,
  pair,
  recordings,
  wishes,
  reviews,
  connections,
  eligible,
  select,
}: Props & { select: (rec: RecordingItem) => void }) {
  const ask = !!profile || session.role === 'a',
    box = !ask && pair.boxSelected;
  const connected = profile ? connections > 0 : pair.status === 'active',
    waiting = pair.status === 'pending' && pair.selfConsentedAt;
  const ready = wishes.filter((w) => w.state === 'ready').length;
  const matching = wishes.find((w) => w.state === 'ready') ?? wishes[0];
  const total = profile ? groupMoments(wishes).size : wishes.length;
  const angles = matching
    ? wishes.filter((w) => w.release && momentKey(w) === momentKey(matching)).length
    : 0;
  const featured = profile
    ? (recordings.find((r) => r.versionId === matching?.sourceVersionId) ?? recordings[0])
    : null;
  const missingPartner = profile && !profile.spaces.some((f) => f.partner);
  const added = box || recordings.length > 0;
  const next =
    profile && connected && reviews
      ? 'reviews'
      : profile && connected && !eligible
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
                  ? angles > 1
                    ? 'Watch all ' + (angles + 1) + ' angles together in sync.'
                    : 'A friend approved a clip. Play the two angles together.'
                  : 'See the latest results and replies from your friends.',
                profile ? 'Open inbox' : 'View requests',
              ]
            : [
                reviews ? 'Ready for review' : 'You’re all set',
                reviews
                  ? 'Inspect the cut and decide exactly what to share.'
                  : 'When your partner finds a match, you’ll see it in Reviews.',
                profile ? 'Open inbox' : 'Open reviews',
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
          <a
            className="cs-button"
            href={'#' + (profile && ['reviews', 'requests'].includes(next) ? 'inbox' : next)}
          >
            {button}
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
            <a href={box ? '#collection' : '#recordings'}>{added ? 'View all' : 'Open library'}</a>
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
                    {(rec.durationMs / 1000).toFixed(1)} s <time className="cs-stamp" dateTime={rec.createdAt}>{new Date(rec.createdAt).toLocaleDateString()}</time>
                  </small>
                </span>
                <span className="cs-button cs-button--compact">Open</span>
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
                ? profile
                  ? connections + ' connected friend' + (connections === 1 ? '' : 's')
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
                  ? total + (profile ? ' moment' : ' request') + (total === 1 ? '' : 's')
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
            <a
              key={i}
              className="task"
              href={'#' + (profile && (to === 'reviews' || to === 'requests') ? 'inbox' : to)}
            >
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
