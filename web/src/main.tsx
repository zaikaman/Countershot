import { Collection } from './Collection';
import { Keepsake } from './Keepsake';
import { SharedViews } from './SharedViews';
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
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
import { Landing, Access } from './Entry';
import { Dashboard, Sidebar } from './Dashboard';
import { Icon } from './Identity';
import { Welcome, Account, Invite, AcceptInvite } from './Account';
import { People, type Profile } from './workspace';
import './welcome.css';
import './entry.css';
import './dashboard.css';

const client = new CountershotClient();

function currentPage() {
  return location.hash.slice(1) || 'home';
}
function Workspace({
  session,
  profile,
  logout,
  busy,
  error,
  rename,
  switchFriend,
  refresh,
}: {
  session: SessionInfo;
  profile: Profile | null;
  logout: () => void;
  busy: boolean;
  error: string | null;
  rename: (name: string) => void;
  switchFriend: (space: string) => void;
  refresh: () => void;
}) {
  const [page, setPage] = useState(currentPage);
  const [announcement, announce] = useState('');
  const [pair, setPair] = useState<PairState>({ status: 'unpaired' });
  const [tracks, setTracks] = useState<Record<string, CaptionCue[]>>({});
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [wishes, setWishes] = useState<WishSummary[]>([]);
  const [reviews, setReviews] = useState(0);
  const [latestWish, setLatestWish] = useState<WishSummary | null>(null);
  const [selection, setSelection] = useState<{
    versionId: string;
    position: PlaybackPosition | undefined;
  } | null>(null);
  const selected = recordings.find((r) => r.versionId === selection?.versionId) ?? recordings[0];
  const original = useRef<HTMLVideoElement>(null);
  const ask = !!profile || session.role === 'a',
    local = !!profile,
    box = !ask && pair.boxSelected;
  const bothWays = pair.twoWay === 'enabled';
  const canAsk = session.role === 'a' || bothWays;
  const canReview = session.role === 'b' || bothWays;
  const shared = { pair, profile, session, recordings, wishes, reviews };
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
      if (local) location.hash = 'moment';
    },
    [local],
  );
  useEffect(() => {
    function change() {
      setPage(currentPage());
    }
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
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
            requests: ask ? 'Requests' : 'Reviews',
            reviews: 'Reviews',
            recordings: 'Recordings',
            moment: 'Find a moment',
            account: 'Account',
            partner: 'Partner',
            collection: 'Collection',
          } as Record<string, string>
        )[page] + ' · Countershot';
    });
    return () => cancelAnimationFrame(id);
  }, [local, page, ask]);
  const show = (key: string) => !local || key === page;
  const activeFriend = profile?.spaces.find((s) => s.id === profile.current);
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
          Review connection permissions →
        </a>
      ) : null}
    </>
  );
  const pairing = (
    <div id="view-partner" className="panel-wrap" tabIndex={-1} hidden={!show('partner')}>
      {profile && !profile.partner && ask ? (
        <Invite
          client={client}
          name={session.displayLabel}
          pending={!!activeFriend?.pending}
          refresh={refresh}
        />
      ) : (
        <>
          {profile && (
            <p className="partner-name">
              <strong>{profile.partner}</strong> · @{activeFriend?.handle}
            </p>
          )}
          <Pairing client={client} role={session.role} onPairUpdate={setPair} onAnnounce={announce} />
          {local && (
            <a href="#recordings" className="next-link">
              Go to recordings →
            </a>
          )}
        </>
      )}
      {profile?.multiple && (profile.partner || activeFriend?.pending) && (
        <div className="more-friends">
          <button
            className="cs-button cs-button--secondary"
            disabled={busy}
            onClick={() => switchFriend('new')}
          >
            <Icon name="plus" /> Invite another friend
          </button>
          <p className="cs-hint">
            Choose who can request each video in Library. Switch friends above the menu to see your requests
            and reviews.
          </p>
        </div>
      )}
    </div>
  );
  return (
    <People value={people}>
      <div className={'desk owner' + (local ? '' : ' provisioned')}>
        <Sidebar {...shared} page={page} logout={logout} busy={busy} switchFriend={switchFriend} />
        <main>
          <div className="cs-sr-only" role="status" aria-live="polite">
            {announcement}
          </div>
          {!local && <h1 className="cs-sr-only">{ask ? 'Requester workspace' : 'Contributor workspace'}</h1>}
          {error && (
            <p className="cs-alert" role="alert">
              {error}
            </p>
          )}
          {page === 'home' && (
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
          {(local || pair.status !== 'active') && pairing}
          {ask && selected ? (
            <div id="view-moment" tabIndex={-1} hidden={!show('moment')}>
              <RequestMoment
                key={selected.versionId}
                initialPosition={selection?.versionId === selected.versionId ? selection.position : undefined}
                videoRef={original}
                client={client}
                pairAlias={pair.pairAlias ?? ''}
                cues={tracks[selected.versionId] ?? []}
                pairActive={
                  canAsk &&
                  pair.status === 'active' &&
                  (local || pair.collectionAlias === selected.collectionAlias)
                }
                recording={selected}
                onWishCreated={(wish) => {
                  setLatestWish(wish);
                  if (local) location.hash = 'requests';
                  else {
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
          {local && (
            <div id="view-reviews" className="panel-wrap" tabIndex={-1} hidden={!show('reviews')}>
              <People value={{ local, a: people.b, b: people.a }}>{inbox}</People>
            </div>
          )}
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
            {local && !wishes.length && (
              <a
                className="next-link"
                href={!canAsk || pair.status !== 'active' ? '#partner' : selected ? '#moment' : '#recordings'}
              >
                {!canAsk || pair.status !== 'active'
                  ? 'Check partner connection'
                  : selected
                    ? 'Choose a moment'
                    : 'Open recordings'}{' '}
                →
              </a>
            )}
          </div>
          {!ask && !local && pair.status === 'active' && (
            <div className="panel-wrap" id="view-collection" tabIndex={-1}>
              <Collection client={client} />
            </div>
          )}
          {!box && (
            <div id="view-recordings" className="panel-wrap" tabIndex={-1} hidden={!show('recordings')}>
              <Library
                profile={profile}
                client={client}
                role={session.role}
                collectionAlias={pair.collectionAlias ?? (session.role === 'a' ? 'alex-local' : 'jo-local')}
                selectedId={selected?.recordingId ?? null}
                onSelect={select}
                onCuesChange={handleCues}
                onRecordingsChange={setRecordings}
                onAnnounce={announce}
              />
            </div>
          )}
          {!local && pair.status === 'active' && pairing}
          {profile && page === 'account' && (
            <div id="view-account" tabIndex={-1}>
              <Account client={client} profile={profile} session={session} onName={rename} />
            </div>
          )}
          {local &&
            !['home', 'partner', 'requests', 'reviews', 'moment', 'recordings', 'account'].includes(page) && (
              <a href="#home">Return home</a>
            )}
        </main>
      </div>
    </People>
  );
}

function App() {
  const [invitation] = useState(() =>
    ['/signup', '/login', '/recover'].includes(location.pathname)
      ? (new URLSearchParams(location.hash.slice(1)).get('invite') ?? '')
      : '',
  );
  const [loading, setLoading] = useState(true),
    [signup, setSignup] = useState(false),
    [restricted, setRestricted] = useState(false),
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
    client.clearPrivateState();
    setSession(null);
    setProfile(null);
    setError(message);
    history.replaceState(null, '', '/login');
    document.title = 'Sign in · Countershot';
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
          privateSetup?: boolean;
          setupOpen?: boolean;
        }>('/health');
        if (!active) return;
        const enabled = !!data.registration;
        setSignup(enabled);
        setRestricted(!!data.privateSetup);
        setSetupOpen(!!data.setupOpen);
        const current = await client.getSession();
        if (!active) return;
        if (current) {
          const info = enabled ? (await client.request<Profile>('/api/account')).data : null;
          if (!active) return;
          if (location.pathname !== '/app' && !invitation) history.replaceState(null, '', '/app');
          setProfile(info);
          setSession(current);
        } else if (location.pathname === '/app') leave(null);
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
  }, [leave, invitation]);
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
  async function welcome(page: string) {
    setBusy(true);
    setError(null);
    try {
      const { data } = await client.request<Profile>('/api/account', {
        method: 'POST',
        body: { action: 'welcome' },
      });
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
      setError('Couldn’t refresh your friends. Reload to try again.');
    }
  }
  async function switchFriend(space: string) {
    if (busy || !profile) return;
    setError(null);
    setBusy(true);
    try {
      const unused = profile.spaces.find((s) => !s.partner && !s.pending);
      if (space === 'new' && unused) space = unused.id;
      if (space !== profile.current) {
        const body =
          space === 'join'
            ? { action: 'join', invite: invitation }
            : space === 'new'
              ? { action: 'new' }
              : { action: 'switch', space };
        await client.request('/api/account', { method: 'POST', body });
        client.clearPrivateState();
        notifyOtherTabs('switch');
        const keepLibrary =
          body.action === 'switch' &&
          location.hash === '#recordings' &&
          profile.spaces.find((s) => s.id === space)?.partner;
        history.replaceState(null, '', keepLibrary ? '/app#recordings' : '/app#partner');
        location.reload();
      } else {
        location.hash = 'partner';
        setBusy(false);
      }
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
      if (signup && (mode === 'signup' || mode === 'recover')) {
        const result = await client.request<SessionInfo>(
          mode === 'signup' ? '/api/register' : '/api/recover',
          {
            method: 'POST',
            body: mode === 'signup' ? { ...body, invite: invitation } : body,
          },
        );
        user = result.data;
        client.setCsrfToken(user.csrfToken);
      } else user = await client.login(String(body.username).trim(), String(body.password));
      const info = signup ? (await client.request<Profile>('/api/account')).data : null;
      notifyOtherTabs();
      if (!invitation || mode === 'signup') history.replaceState(null, '', '/app');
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
    if (!error && ((!mode && signup) || mode === 'about'))
      return <Landing signup={signup} restricted={restricted} setupOpen={setupOpen} />;
    return (
      <Access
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
        join={() => void switchFriend('join')}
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
  const common = { session, profile, error, busy };
  if (profile && !profile.welcomed)
    return (
      <Welcome
        {...common}
        profile={profile}
        onFinish={(page) => void welcome(page)}
        onLogout={() => void logout()}
      />
    );
  return (
    <Workspace
      {...common}
      refresh={() => void refresh()}
      switchFriend={(space) => void switchFriend(space)}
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
