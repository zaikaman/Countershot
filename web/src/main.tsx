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

type AppMode = 'owner' | 'sample';

function resolveMode(): AppMode {
  return import.meta.env.MODE === 'sample' ? 'sample' : 'owner';
}

function SampleShell() {
  return (
    <div className="cs-page">
      <header className="cs-header">
        <p className="cs-wordmark">Countershot</p>
      </header>
      <main className="cs-main">
        <section className="cs-panel cs-panel--wide" aria-labelledby="sample-heading">
          <h1 id="sample-heading" className="cs-heading">
            Public sample shell ready
          </h1>
          <p className="cs-copy">
            Isolated sample mode. Cleared recordings and role simulation arrive in a later phase. No private
            accounts, uploads or external connectors are loaded.
          </p>
        </section>
      </main>
    </div>
  );
}

function OwnerWorkspace() {
  const client = useMemo(() => new CountershotClient(), []);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [pair, setPair] = useState<PairState>({ status: 'unpaired' });
  const [tracks, setTracks] = useState<Record<string, CaptionCue[]>>({});
  const handleCues = useCallback((version: string, cues: CaptionCue[]) => {
    setTracks((prev) => ({ ...prev, [version]: cues }));
  }, []);
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [selection, setSelection] = useState<{
    versionId: string;
    recordingId: string;
    position: PlaybackPosition | undefined;
  } | null>(null);
  const [latestWish, setLatestWish] = useState<WishSummary | null>(null);
  const original = useRef<HTMLVideoElement>(null);
  const usernameRef = useRef<HTMLInputElement | null>(null);
  const signOutRef = useRef<HTMLButtonElement | null>(null);
  const shouldFocusUsername = useRef(false);

  const announce = useCallback((msg: string) => {
    setAnnouncement(msg);
  }, []);

  const handlePairUpdate = useCallback((next: PairState) => {
    setPair(next);
  }, []);

  const handleRecordingsChange = useCallback((next: RecordingItem[]) => {
    setRecordings(next);
  }, []);

  const handleSelectRec = useCallback((rec: RecordingItem, position?: PlaybackPosition) => {
    setSelection({ recordingId: rec.recordingId, versionId: rec.versionId, position });
  }, []);

  const selectedRecording = useMemo(
    () => recordings.find((r) => r.recordingId === selection?.recordingId) ?? recordings[0] ?? null,
    [recordings, selection],
  );

  useEffect(() => {
    let active = true;
    client.setSessionLostHandler(() => {
      if (!active) return;
      setSession(null);
      setPair({ status: 'unpaired' });
      setRecordings([]);
      setTracks({});
      setSelection(null);
      setLatestWish(null);
      setError('Your session expired. Sign in again to continue.');
      setAnnouncement('Session expired. Returned to sign in.');
      shouldFocusUsername.current = true;
    });

    client
      .getSession()
      .then((current) => {
        if (!active) return;
        setSession(current);
      })
      .catch(() => {
        if (!active) return;
        setError('Could not check your session right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      client.setSessionLostHandler(null);
      client.clearPrivateState();
    };
  }, [client]);

  useEffect(() => {
    if (!loading && !session && shouldFocusUsername.current) {
      shouldFocusUsername.current = false;
      usernameRef.current?.focus();
    }
  }, [loading, session]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const next = await client.login(username.trim(), password);
      setPassword('');
      setSession(next);
      setAnnouncement(`Signed in as ${next.displayLabel}.`);
      window.requestAnimationFrame(() => signOutRef.current?.focus());
    } catch (err) {
      if (err instanceof ClientApiError) {
        setError(`${err.message} ${err.action}`);
      } else {
        setError('Sign-in failed. Check your connection and try again.');
      }
      setAnnouncement('Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    setError(null);
    setSubmitting(true);
    try {
      await client.logout();
      setSession(null);
      setPair({ status: 'unpaired' });
      setRecordings([]);
      setTracks({});
      setSelection(null);
      setLatestWish(null);
      setPassword('');
      setUsername('');
      shouldFocusUsername.current = true;
      setAnnouncement('Signed out.');
    } catch {
      setError('Could not confirm sign-out. Check your connection and sign out again.');
    } finally {
      setSubmitting(false);
    }
  }

  const pairing = session && (
    <Pairing
      key="pairing"
      client={client}
      role={session.role}
      onPairUpdate={handlePairUpdate}
      onAnnounce={announce}
    />
  );

  return (
    <div className="cs-page">
      <header className="cs-header">
        <div>
          <p className="cs-wordmark">Countershot</p>
          {session ? (
            <p className="cs-muted cs-header-sub">
              {session.displayLabel} · {session.role === 'a' ? 'Requester' : 'Contributor'}
            </p>
          ) : null}
        </div>
        {session ? (
          <button
            ref={signOutRef}
            type="button"
            className="cs-button cs-button--secondary"
            onClick={() => void handleLogout()}
            disabled={submitting}
          >
            Sign out
          </button>
        ) : null}
      </header>

      <main className={session ? 'cs-workspace' : 'cs-main'}>
        <div className="cs-sr-only" role="status" aria-live="polite">
          {announcement}
        </div>

        {loading ? (
          <section className="cs-panel" aria-busy="true">
            <h1 className="cs-heading">Checking session</h1>
            <p className="cs-copy">Verifying your private owner session.</p>
          </section>
        ) : session ? (
          <>
            <h1 className="cs-sr-only">
              {session.role === 'a' ? 'Requester workspace' : 'Contributor workspace'}
            </h1>
            {error ? (
              <p className="cs-alert" role="alert">
                {error}
              </p>
            ) : null}
            {pair.status !== 'active' ? pairing : null}
            {session.role === 'a' && selectedRecording ? (
              <RequestMoment
                key={selectedRecording.versionId}
                initialPosition={
                  selection?.versionId === selectedRecording.versionId ? selection.position : undefined
                }
                videoRef={original}
                client={client}
                pairAlias={pair.pairAlias ?? ''}
                cues={tracks[selectedRecording.versionId] ?? []}
                pairActive={
                  pair.status === 'active' && pair.collectionAlias === selectedRecording.collectionAlias
                }
                recording={selectedRecording}
                onWishCreated={(w) => setLatestWish(w)}
                onAnnounce={announce}
              />
            ) : null}

            {session.role === 'a' ? (
              <WishStatus
                key={pair.status}
                client={client}
                latestWish={latestWish}
                onAnnounce={announce}
                recordings={recordings}
                tracks={tracks}
                original={original}
                onReturn={handleSelectRec}
              />
            ) : (
              <ReviewInbox
                key={pair.status}
                active={pair.status === 'active'}
                client={client}
                onAnnounce={announce}
              />
            )}

            {session.role === 'b' && pair.status === 'active' ? (
              <SharedViews client={client} announce={announce} />
            ) : session.role === 'a' && pair.status === 'active' ? (
              <Keepsake client={client} role="a" />
            ) : null}
            {session.role === 'b' && pair.status === 'active' ? <Collection client={client} /> : null}
            {session.role === 'b' && pair.boxSelected ? null : (
              <Library
                client={client}
                role={session.role}
                collectionAlias={pair.collectionAlias ?? (session.role === 'a' ? 'alex-local' : 'jo-local')}
                selectedId={selectedRecording?.recordingId ?? null}
                onSelect={handleSelectRec}
                onCuesChange={handleCues}
                onRecordingsChange={handleRecordingsChange}
                onAnnounce={announce}
              />
            )}

            {pair.status === 'active' ? pairing : null}
          </>
        ) : (
          <section className="cs-panel" aria-labelledby="signin-heading">
            <h1 id="signin-heading" className="cs-heading">
              Sign in
            </h1>
            <p className="cs-copy">
              Use your local Countershot owner account. Sessions stay isolated to this origin.
            </p>
            {error ? (
              <p className="cs-alert" role="alert">
                {error}
              </p>
            ) : null}
            <form onSubmit={(e) => void handleLogin(e)} noValidate>
              <div className="cs-field">
                <label htmlFor="cs-username" className="cs-label">
                  Username
                </label>
                <input
                  ref={usernameRef}
                  id="cs-username"
                  name="username"
                  type="text"
                  className="cs-input"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div className="cs-field">
                <label htmlFor="cs-password" className="cs-label">
                  Password
                </label>
                <input
                  id="cs-password"
                  name="password"
                  type="password"
                  className="cs-input"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="cs-button cs-button--primary" disabled={submitting}>
                {submitting ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root mount element #root was not found.');
}

createRoot(container).render(
  <StrictMode>{resolveMode() === 'sample' ? <SampleShell /> : <OwnerWorkspace />}</StrictMode>,
);
