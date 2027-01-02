import { Inbox } from './Inbox';
import { groupMoments } from '@shared/moments';
import { HomeStart } from './HomeStart';
import { Tour } from './Tour';
import { Home } from './Home';
import { useInbox } from './useInbox';
import './inbox.css';
import { Collection } from './Collection';
import { Keepsake } from './Keepsake';
import { SharedViews } from './SharedViews';
import { StrictMode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { SessionInfo } from '@shared/contracts';
import type { CaptionCue } from './Captions';
import { ClientApiError, CountershotClient } from './client';
import { Library, type RecordingItem } from './Library';
import { Pairing, type PairState } from './Pairing';
import { RequestMoment, type PlaybackPosition } from './RequestMoment';
import { ReviewInbox } from './ReviewInbox';
import { WishStatus, type WishSummary } from './WishStatus';
import './styles.css';
import { Landing } from './Entry';
import { Access } from './Access';
import { GuestAccess, MagicSignIn } from './GuestAccess';
import { Dashboard, Sidebar } from './Dashboard';
import { Solo } from './Solo';
import { resumeVersion } from './discovery-position';
import { Events } from './Events';
import { useEvents } from './useEvents';
import { Icon } from './Identity';
import { Welcome, Account, Invite, AcceptInvite, SpriteSetup } from './Account';
import { People, type Profile } from './workspace';
import './welcome.css';
import './entry.css';
import './dashboard.css';

const client = new CountershotClient();

function currentPage() {
  return location.hash.slice(1) || 'home';
}
function Workspace({
  demoOrigin,
  touring,
  setTouring,
  boxDiscovery,
  boxFilms,
  session,
  profile,
  logout,
  busy,
  error,
  rename,
  startConnection,
  refresh,
}: {
  demoOrigin: string | undefined;
  touring: boolean;
  setTouring: (open: boolean) => void;
  boxDiscovery: boolean;
  boxFilms: boolean;
  session: SessionInfo;
  profile: Profile | null;
  logout: () => void;
  busy: boolean;
  error: string | null;
  rename: (name: string) => void;
  startConnection: (action: 'new' | 'join') => void;
  refresh: () => void;
}) {
  const [requested, setPage] = useState(currentPage);
  const guest = !!profile?.guest;
  const route = guest && !/^(home|discoveries|wishes|recordings|account|events(?:\/.*)?|event=[\w-]{32})$/.test(requested) ? 'events' : requested;
  const page = profile && /^(events\/|event=)/.test(route) ? 'events' : profile && ['requests', 'reviews'].includes(route) ? 'inbox' : route;
  const [settingsId, setSettingsId] = useState(profile?.current);
  const settingsClient =
    settingsId && settingsId !== profile?.current ? client.forFriend(settingsId) : client;
  const [announcement, announce] = useState('');
  const [pair, setPair] = useState<PairState>({ status: 'unpaired' });
  const [tracks, setTracks] = useState<Record<string, CaptionCue[]>>({});
  const [library, setLibrary] = useState<RecordingItem[] | null>();
  const recordings = library ?? [];
  const receiveRecordings = useCallback((items: RecordingItem[] | null) => {
    // Keep the current selection on a failed refresh. A failed first read is not an empty library.
    setLibrary(current => items ?? current ?? null);
  }, []);
  const [wishes, setWishes] = useState<WishSummary[]>([]);
  const [reviews, setReviews] = useState(0);
  const [latestWish, setLatestWish] = useState<WishSummary | null>(null);
  const [selection, setSelection] = useState<{
    versionId: string;
    position: PlaybackPosition | undefined;
  } | null>(() => {
    const versionId = profile && resumeVersion();
    return versionId ? { versionId, position: undefined } : null;
  });
  const selected = recordings.find((r) => r.versionId === selection?.versionId) ?? recordings[0];
  const original = useRef<HTMLVideoElement>(null);
  const ask = !!profile || session.role === 'a',
    local = !!profile,
    box = !ask && pair.boxSelected;
  const bothWays = pair.twoWay === 'enabled';
  const canAsk = session.role === 'a' || bothWays;
  const canReview = session.role === 'b' || bothWays;
  const feed = useInbox(client, local && !guest, [profile?.spaces.length, pair.status, pair.twoWay, page].join(':'));
  const events = useEvents(client,local,page==='events');
  const shared = {
    pair,
    profile,
    session,
    recordings,
    wishes: local ? feed.wishes : wishes,
    reviews: local
      ? feed.reviews.length +
        feed.moments.filter(
          (g) => g.status === 'pending' && g.people.some((p) => p.handle === g.me && !p.approved),
        ).length
      : reviews,
    connections: feed.connections.length,
    eligible: feed.connections.some((c) => c.canAsk),
    eventCount: events.home?.events.reduce((n,e)=>n+e.reviews.filter(r=>r.state==='pending').length,0) ?? 0,
  };
  const people = useMemo(
    () => ({
      local,
      a: ask ? session.displayLabel : 'Alex',
      b: ask ? (profile ? (profile.partner ?? 'your partner') : 'Jo') : session.displayLabel,
    }),
    [ask, session, local, profile],
  );
  const handleCues = useCallback(
    (version: string, cues: CaptionCue[]) => setTracks((prev) => ({ ...prev, [version]: cues })),
    [],
  );
  const select = useCallback(
    (rec: RecordingItem, position?: PlaybackPosition) => {
      setSelection({ versionId: rec.versionId, position });
      if (local) location.hash = !rec.visualOnly && feed.connections.some(c=>c.canAsk) ? 'moment' : 'discoveries';
    },
    [local, feed.connections],
  );
  useEffect(() => {
    function change() {
      const versionId = local && resumeVersion();
      if (versionId) setSelection({ versionId, position: undefined });
      setTouring(false);
      setPage(currentPage());
    }
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, [local, setTouring]);
  // Move focus with navigation, before the first keystroke can reach a new form.
  useLayoutEffect(() => {
    const target = document.getElementById('view-' + page);
    if (local)
      document
        .querySelectorAll<HTMLVideoElement>('main > [hidden] video')
        .forEach((video) => video.pause());
    if (local || page === 'home') window.scrollTo(0, 0);
    else target?.scrollIntoView({ block: 'start' });
    target?.focus({ preventScroll: true });
    document.title =
      (
        {
          home: 'Home',
          discoveries: 'Discoveries',
          events: 'Events',
          wishes: 'Wishes',
          requests: ask ? 'Requests' : 'Reviews',
          reviews: 'Reviews',
          inbox: 'Inbox',
          recordings: 'Recordings',
          moment: 'Find a moment',
          account: 'Account',
          setup: 'Set up your agent',
          partner: 'Partner',
          collection: 'Collection',
        } as Record<string, string>
      )[page] + ' | Countershot';
  }, [local, page, ask, route]);
  const sprite = !guest && profile?.sprite?.dedicated ? profile.sprite : undefined;
  if (page === 'setup' && sprite) {
    return <SpriteSetup sprite={sprite} client={client} refresh={refresh} demoOrigin={demoOrigin} error={error} />;
  }
  const show = (key: string) => !local || key === page;
  const activeFriend =
    profile?.spaces.find((s) => s.id === settingsId) ?? profile?.spaces.find((s) => s.id === profile.current);
  const inbox = (
    <>
      <ReviewInbox
        key={pair.status}
        active={pair.status === 'active' && canReview}
        client={client}
        onAnnounce={announce}
        onCount={setReviews}
      />
      {pair.status === 'active' && canReview ? (
        <SharedViews client={client} announce={announce} />
      ) : local ? (
        <a className="next-link" href="#partner">
          Review connection permissions
        </a>
      ) : null}
    </>
  );
  const pairing = (
    <div id="view-partner" className="panel-wrap" tabIndex={-1} hidden={!show('partner')}>
      {profile && profile.spaces.length > 1 && (
        <div className="friend-settings">
          <h1>Partners</h1>
          <div role="group" aria-label="Connection settings">
            {profile.spaces.map((f, i) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={f.id === activeFriend?.id}
                onClick={() => setSettingsId(f.id)}
              >
                <span className="friend-initial">
                  {f.partner ? Array.from(f.partner)[0] : <Icon name="plus" />}
                </span>
                <span>
                  {f.partner ?? (f.pending ? 'Invite sent' : 'New invitation')}
                  <small>{f.handle ? '@' + f.handle : 'Link ' + (i + 1)}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {profile && !activeFriend?.partner && ask ? (
        <Invite
          key={activeFriend?.id}
          client={settingsClient}
          name={session.displayLabel}
          pending={!!activeFriend?.pending}
          refresh={refresh}
        />
      ) : (
        <>
          {profile && (
            <p className="partner-name">
              <strong>{activeFriend?.partner}</strong> <span className="cs-handle">@{activeFriend?.handle}</span>
            </p>
          )}
          <People
            value={
              profile
                ? { local: true, a: session.displayLabel, b: activeFriend?.partner ?? 'your friend' }
                : people
            }
          >
            <Pairing
              key={activeFriend?.id}
              client={settingsClient}
              role={activeFriend?.role ?? session.role}
              onPairUpdate={setPair}
              onAnnounce={announce}
            />
          </People>
          {local && (
            <a href="#recordings" className="next-link">
              Go to recordings
            </a>
          )}
        </>
      )}
      {profile?.multiple && (activeFriend?.partner || activeFriend?.pending) && (
        <div className="more-friends">
          <button
            className="cs-button cs-button--secondary"
            disabled={busy}
            onClick={() => {
              const unused = profile.spaces.find((f) => !f.partner && !f.pending);
              if (unused) setSettingsId(unused.id);
              else startConnection('new');
            }}
          >
            <Icon name="plus" /> Invite another friend
          </button>
        </div>
      )}
    </div>
  );
  return (
    <People value={people}>
      <div className={'desk owner' + (local ? '' : ' provisioned')}>
        <Sidebar {...shared} page={page} logout={logout} busy={busy} touring={touring} />
        <main tabIndex={-1}>
          {touring && page !== 'home' && (
            <Tour kind="workspace" open setOpen={setTouring} returnTo={'view-' + page} />
          )}
          <div className="cs-sr-only" role="status" aria-live="polite">
            {announcement}
          </div>
          {!local && <h1 className="cs-sr-only">{ask ? 'Requester workspace' : 'Contributor workspace'}</h1>}
          {error && (
            <p className="cs-alert" role="alert">
              {error}
            </p>
          )}
          {local && page==='events' && <div id="view-events" tabIndex={-1}><Events boxFilms={boxFilms} guest={guest?session.displayLabel:undefined} key={route} route={route} client={client} feed={events} recordings={recordings.filter(r=>!r.visualOnly)} tracks={tracks}/></div>}
          {local && ['home','discoveries','wishes'].includes(page) && (
            <div id={'view-'+page} tabIndex={-1}>
              {page !== 'home' && !!shared.eventCount && (
                <a className="solo-incoming" href="#events">
                  <Icon name="events" />
                  {shared.eventCount === 1 ? 'Review an event clip' : shared.eventCount + ' event clips to review'}
                  <Icon name="arrow" />
                </a>
              )}
              <Solo client={client} page={page}
                headerAction={page === 'home' && <Tour kind="workspace" open={touring} setOpen={setTouring} />}
                name={session.displayLabel} recordings={recordings} tracks={tracks} selected={selected}
                overview={{
                  View: Home,
                  activity: {
                    sprite,
                    empty: <HomeStart guest={guest} sprite={sprite} client={client} />,
                    libraryStatus: library === undefined ? 'loading' : library === null ? 'failed' : 'ready',
                    reviews: guest ? 0 : shared.reviews,
                    replies: guest ? 0 : groupMoments(shared.wishes.filter(w => w.release)).size,
                    eventReviews: shared.eventCount,
                  },
                }}
                choose={item=>setSelection({versionId:item.versionId,position:undefined})} />
            </div>
          )}
          {!local && page === 'home' && (
            <div id="view-home" tabIndex={-1}>
              <Dashboard
                {...shared}
                select={(rec) => {
                  select(rec);
                  location.hash = ask ? 'moment' : 'recordings';
                }}
              />
            </div>
          )}
          {!guest && (local || pair.status !== 'active') && pairing}
          {!guest && ask && selected && !selected.visualOnly ? (
            <div id="view-moment" tabIndex={-1} hidden={!show('moment')}>
              <RequestMoment
                key={selected.versionId}
                initialPosition={selection?.versionId === selected.versionId ? selection.position : undefined}
                videoRef={original}
                client={client}
                pairAlias={pair.pairAlias ?? ''}
                recipients={
                  profile
                    ? profile.spaces.flatMap((friend) => {
                        const connection = feed.connections.find((c) => c.id === friend.id && c.canAsk);
                        return connection && friend.partner
                          ? [
                              {
                                id: friend.id,
                                name: friend.partner,
                                handle: friend.handle ?? '',
                                pairAlias: connection.pairAlias,
                              },
                            ]
                          : [];
                      })
                    : undefined
                }
                cues={tracks[selected.versionId] ?? []}
                pairActive={
                  canAsk &&
                  pair.status === 'active' &&
                  (local || pair.collectionAlias === selected.collectionAlias)
                }
                recording={selected}
                onWishCreated={(wish) => {
                  setLatestWish(wish);
                  if (local) {
                    void feed.refresh();
                    location.hash = 'inbox';
                  } else {
                    const heading = document.getElementById('wish-status-heading');
                    heading?.focus({ preventScroll: true });
                    heading?.scrollIntoView({ block: 'start' });
                  }
                }}
                onAnnounce={announce}
              />
            </div>
          ) : (
            page === 'moment' && <a href="#recordings">Choose a recording first</a>
          )}
          {local ? (
            page === 'inbox' && (
              <div id="view-inbox" tabIndex={-1}>
                <Inbox
                  feed={feed}
                  client={client}
                  name={session.displayLabel}
                  recordings={recordings}
                  tracks={tracks}
                  original={original}
                  onReturn={select}
                  announce={announce}
                />
              </div>
            )
          ) : (
            <div id="view-requests" className="panel-wrap" tabIndex={-1} hidden={!show('requests')}>
              {ask ? (
                <WishStatus
                  key={pair.status + String(canAsk)}
                  client={client}
                  latestWish={latestWish}
                  onAnnounce={announce}
                  onItems={setWishes}
                  recordings={recordings}
                  tracks={tracks}
                  original={original}
                  onReturn={select}
                />
              ) : (
                inbox
              )}
              {ask && !local && pair.status === 'active' ? <Keepsake client={client} role="a" /> : null}
            </div>
          )}
          {!ask && !local && pair.status === 'active' && (
            <div className="panel-wrap" id="view-collection" tabIndex={-1}>
              <Collection client={client} />
            </div>
          )}
          {!box && (
            <div id="view-recordings" className="panel-wrap" tabIndex={-1} hidden={!show('recordings')}>
              <Library
                boxDiscovery={boxDiscovery && !guest}
                boxFilms={boxFilms && !guest && page==='recordings'}
                eventCount={events.home?.events.length ?? -1}
                profile={profile}
                client={client}
                role={session.role}
                collectionAlias={pair.collectionAlias ?? (session.role === 'a' ? 'alex-local' : 'jo-local')}
                selectedId={selected?.recordingId ?? null}
                onSelect={select}
                onCuesChange={handleCues}
                onRecordingsChange={receiveRecordings}
                onAnnounce={announce}
              />
            </div>
          )}
          {!local && pair.status === 'active' && pairing}
          {profile && page === 'account' && (
            <div id="view-account" tabIndex={-1}>
              <Account client={client} profile={profile} session={session} onName={rename} refresh={refresh} demoOrigin={demoOrigin} />
            </div>
          )}
          {local &&
            !['home', 'discoveries', 'events', 'wishes', 'partner', 'inbox', 'requests', 'reviews', 'moment', 'recordings', 'account'].includes(
              page,
            ) && <a href="#home">Return home</a>}
        </main>
      </div>
    </People>
  );
}

function App() {
  const [touring, setTouring] = useState(false);
  const [eventHash] = useState(()=>/^#event=[a-zA-Z0-9_-]{32}$/.test(location.hash)?location.hash:'');
  const [invitation] = useState(() =>
    ['/signup', '/login', '/recover'].includes(location.pathname)
      ? (new URLSearchParams(location.hash.slice(1)).get('invite') ?? '')
      : '',
  );
  const [loading, setLoading] = useState(true),
    [authKit,setAuthKit] = useState(false),
    [verified, setVerified] = useState<{ id: string; email: string } | null>(null),
    [guestAccess,setGuestAccess] = useState(false),
    [boxDiscovery,setBoxDiscovery] = useState(false),
    [boxFilms,setBoxFilms] = useState(false),
    [signup, setSignup] = useState(false),
    [restricted, setRestricted] = useState(false),
    [demoOrigin, setDemoOrigin] = useState<string>(),
    [setupOpen, setSetupOpen] = useState(false),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const focus = useRef<HTMLInputElement>(null);
  const restore = useRef(false);
  useEffect(() => {
    if (!session && !loading && restore.current) {
      restore.current = false;
      focus.current?.focus();
    }
  }, [session, loading]);
  const leave = useCallback((message: string | null) => {
    setTouring(false);
    client.clearPrivateState();
    setVerified(null);
    setSession(null);
    setProfile(null);
    setError(message);
    history.replaceState(null, '', '/login' + (/^#event=[a-zA-Z0-9_-]{32}$/.test(location.hash)?location.hash:''));
    document.title = 'Sign in | Countershot';
    window.scrollTo(0, 0);
    restore.current = true;
  }, []);
  useEffect(() => {
    let active = true;
    client.setSessionLostHandler(() => {
      if (active) leave('Your session expired. Sign in again to continue.');
    });
    async function init() {
      try {
        const { data } = await client.request<{
          registration?: boolean;
          demoOrigin?: string;
          guestAccess?: boolean;
          authKit?: boolean;
          boxDiscovery?: boolean;
          boxFilms?: boolean;
          privateSetup?: boolean;
          setupOpen?: boolean;
        }>('/health');
        if (!active) return;
        const enabled = !!data.registration;
        setSignup(enabled);
        // Keep the visitor navigation separate even on a malformed health response.
        const visitor = data.demoOrigin;
        if (visitor && visitor !== location.origin &&
            (location.protocol === 'https:'
              ? /^https:\/\/countershot-demo-[a-z0-9]+\.sprites\.app$/.test(visitor)
              : /^http:\/\/localhost:[1-9]\d{0,4}$/.test(visitor))) setDemoOrigin(visitor);
        setAuthKit(!!data.authKit);
        setGuestAccess(!!data.guestAccess);
        setBoxDiscovery(!!data.boxDiscovery);
        setBoxFilms(!!data.boxFilms);
        setRestricted(!!data.privateSetup);
        setSetupOpen(!!data.setupOpen);
        const current = await client.getSession();
        if (!active) return;
        if (current) {
          const info = enabled ? (await client.request<Profile>('/api/account')).data : null;
          if (!active) return;
          if (location.pathname !== '/app' && !invitation) history.replaceState(null, '', '/app'+(eventHash || (info?.guest?'#events':'')));
          setProfile(info);
          setSession(current);
        } else if (location.pathname === '/app') leave(null);
        else if (data.authKit && !invitation && !eventHash &&
          ['/signup', '/login'].includes(location.pathname) && location.search === '?workos=finish') {
          try {
            const proof = await client.request<{ id: string; email: string }>('/api/authkit/verified', {
              method: 'POST', body: {},
            });
            if (active) setVerified(proof.data);
          } catch {
            if (active) leave('WorkOS verification expired. Start again to continue.');
          }
        }
      } catch {
        if (active) setError('Couldn’t reach Countershot. Check your connection and reload.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
      client.setSessionLostHandler(null);
      client.clearPrivateState();
    };
  }, [leave, invitation,eventHash]);
  useEffect(() => {
    if (!profile || !session) return;
    let active = true;
    const timer = setInterval(
      () => {
        void client
          .request<Profile>('/api/account', { background: true })
          .then(({ data }) => {
            if (active) setProfile((prev) => (JSON.stringify(prev) === JSON.stringify(data) ? prev : data));
          })
          .catch(() => {});
      },
      profile.partner && !profile.spaces.some((s) => s.pending) ? 15000 : 2500,
    );
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [profile, session]);
  async function logout() {
    setBusy(true);
    setError(null);
    try {
      await client.logout();
      notifyOtherTabs();
      leave(null);
    } catch {
      setError('Could not confirm sign-out. Check your connection and sign out again.');
    } finally {
      setBusy(false);
    }
  }
  async function welcome(page: string, tour = true) {
    setBusy(true);
    setError(null);
    try {
      const { data } = await client.request<Profile>('/api/account', {
        method: 'POST',
        body: { action: 'welcome' },
      });
      // Welcome is persisted per account. Leave invitation and account setup
      // flows uninterrupted and preserve the destination the owner selected.
      setTouring(tour && !data.guest && !data.partner && session?.role === 'a' &&
        ['home', 'recordings', 'partner'].includes(page));
      history.replaceState(null, '', '/app#' + page);
      setProfile(data);
    } catch {
      setError('Couldn’t save setup. Try again.');
    } finally {
      setBusy(false);
    }
  }
  const tabs = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (!session || !signup) return;
    const channel = new BroadcastChannel('countershot-account');
    tabs.current = channel;
    channel.onmessage = (e) =>
      e.data === 'switch'
        ? location.reload()
        : leave('Your account changed in another tab. Sign in again to continue.');
    function sync(event: PageTransitionEvent) {
      if (event.persisted) location.reload();
    }
    window.addEventListener('pageshow', sync);
    return () => {
      tabs.current = null;
      channel.close();
      window.removeEventListener('pageshow', sync);
    };
  }, [signup, session, leave]);
  function notifyOtherTabs(action = 'changed') {
    if (signup) {
      const channel = tabs.current ?? new BroadcastChannel('countershot-account');
      channel.postMessage(action);
      if (!tabs.current) channel.close();
    }
  }
  const mode = location.pathname.slice(1);
  async function refresh() {
    try {
      const { data } = await client.request<Profile>('/api/account');
      setProfile(data);
    } catch {
      setError('Couldn’t refresh your account. Reload to try again.');
    }
  }
  async function startConnection(action: 'new' | 'join') {
    if (busy || !profile) return;
    setError(null);
    setBusy(true);
    try {
      const body = action === 'join' ? { action, invite: invitation } : { action };
      await client.request('/api/account', { method: 'POST', body });
      client.clearPrivateState();
      notifyOtherTabs('switch');
      history.replaceState(null, '', '/app#partner');
      location.reload();
    } catch (e) {
      setError(
        e instanceof ClientApiError
          ? e.message + ' ' + e.action
          : 'Couldn’t open this connection. Refresh and try again.',
      );
      setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setError(null);
    setBusy(true);
    try {
      let user: SessionInfo;
      if (signup && (mode === 'signup' || mode === 'recover' || verified)) {
        const result = await client.request<SessionInfo>(
          mode === 'signup' ? '/api/register' : mode === 'recover' ? '/api/recover' : '/api/session',
          {
            method: 'POST',
            body: verified ? { ...body, workos: verified.id } :
              mode === 'signup' ? { ...body, invite: invitation } : body,
          },
        );
        user = result.data;
        client.clearPrivateState();
        client.setCsrfToken(user.csrfToken);
      } else user = await client.login(String(body.username).trim(), String(body.password));
      const info = signup ? (await client.request<Profile>('/api/account')).data : null;
      notifyOtherTabs();
      if (!invitation || mode === 'signup')
        history.replaceState(null, '', '/app' + eventHash);
      setVerified(null);
      window.scrollTo(0, 0);
      setProfile(info);
      setSession(user);
    } catch (e) {
      setError(
        e instanceof ClientApiError
          ? e.message + ' ' + e.action
          : 'Could not open your account. Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  if (loading) return null;
  if (!session) {
    if ((guestAccess || authKit) && (mode === 'guest' || (mode === 'signup' && eventHash)))
      return <GuestAccess authKit={authKit} mail={guestAccess} client={client} signedIn={()=>notifyOtherTabs('switch')} />;
    if (!error && ((!mode && signup) || mode === 'about'))
      return <Landing signup={signup} restricted={restricted} setupOpen={setupOpen} demoOrigin={demoOrigin} />;
    return (
      <Access
        verifiedEmail={verified?.email ?? ''}
        magic={authKit && !verified && <MagicSignIn client={client} invite={eventHash.slice(7)} signup={mode === 'signup'}/>}
        guestAccess={guestAccess}
        mode={restricted && !setupOpen && !invitation && mode === 'signup' ? 'login' : mode}
        restricted={restricted}
        setupOpen={setupOpen}
        signup={signup}
        joining={!!invitation}
        error={error}
        busy={busy}
        focus={focus}
        onSubmit={(e) => void submit(e)}
      />
    );
  }
  if (invitation && mode !== 'app' && profile?.multiple)
    return (
      <AcceptInvite
        client={client}
        invite={invitation}
        user={session.username}
        busy={busy}
        error={error}
        join={() => void startConnection('join')}
      />
    );
  if (invitation && mode === 'signup')
    return (
      <main className="signed-in">
        <h1>Already signed in</h1>
        <p>
          You’re signed in as {session.displayLabel}. To join as a different person, open the invite link in
          another browser profile.
        </p>
        <a href="/app">Back to my workspace</a>
      </main>
    );
  const common = { session, profile, error, busy, demoOrigin };
  if (profile && !profile.welcomed)
    return (
      <Welcome
        {...common}
        profile={profile}
        onFinish={welcome}
        onLogout={() => void logout()}
      />
    );
  return (
    <Workspace
      touring={touring}
      setTouring={setTouring}
      boxDiscovery={boxDiscovery}
      boxFilms={boxFilms}
      {...common}
      refresh={refresh}
      startConnection={(space) => void startConnection(space)}
      logout={() => void logout()}
      rename={(name) => setSession({ ...session, displayLabel: name })}
    />
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
