import { StrictMode, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { SessionInfo } from '@shared/contracts';
import { ClientApiError, CountershotClient } from './client';
import './styles.css';

type AppMode = 'owner' | 'sample';

function resolveMode(): AppMode {
  return import.meta.env.MODE === 'sample' ? 'sample' : 'owner';
}

function formatLocalTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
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
            Isolated sample mode. Cleared recordings and role simulation arrive in a later phase. No private accounts,
            uploads or external connectors are loaded.
          </p>
        </section>
      </main>
    </div>
  );
}

function OwnerSessionShell() {
  const client = useMemo(() => new CountershotClient(), []);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const usernameRef = useRef<HTMLInputElement | null>(null);
  const signOutRef = useRef<HTMLButtonElement | null>(null);
  const shouldFocusUsername = useRef(false);

  useEffect(() => {
    let active = true;
    client.setSessionLostHandler(() => {
      if (!active) return;
      setSession(null);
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
    } finally {
      setSession(null);
      setPassword('');
      setUsername('');
      setSubmitting(false);
      shouldFocusUsername.current = true;
      setAnnouncement('Signed out.');
    }
  }

  return (
    <div className="cs-page">
      <header className="cs-header">
        <p className="cs-wordmark">Countershot</p>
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

      <main className="cs-main">
        <div className="cs-sr-only" role="status" aria-live="polite">
          {announcement}
        </div>

        {loading ? (
          <section className="cs-panel" aria-busy="true">
            <h1 className="cs-heading">Checking session</h1>
            <p className="cs-copy">Verifying your private owner session.</p>
          </section>
        ) : session ? (
          <section className="cs-panel cs-panel--wide" aria-labelledby="owner-heading">
            <h1 id="owner-heading" className="cs-heading">
              Signed in as {session.displayLabel}
            </h1>
            <p className="cs-status">
              {session.role === 'a' ? 'Requester workspace (A)' : 'Contributor workspace (B)'}
            </p>
            <p className="cs-copy">
              Your private session is active and protected on this origin. Pairing, library import, moment selection and
              review workflows land in the next phase.
            </p>
            <dl className="cs-meta">
              <div>
                <dt className="cs-meta-label">Idle expiry</dt>
                <dd className="cs-meta-value">{formatLocalTime(session.idleExpiresAt)}</dd>
              </div>
              <div>
                <dt className="cs-meta-label">Session expiry</dt>
                <dd className="cs-meta-value">{formatLocalTime(session.absoluteExpiresAt)}</dd>
              </div>
            </dl>
          </section>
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
              <button
                type="submit"
                className="cs-button cs-button--primary"
                disabled={submitting}
              >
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
  <StrictMode>{resolveMode() === 'sample' ? <SampleShell /> : <OwnerSessionShell />}</StrictMode>,
);
