import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ClientApiError, type ApiClient } from './client';
import { Icon, Wordmark } from './Identity';
import { photos } from './photos';

export function MagicSignIn({
  client,
  invite,
  name = '',
  signup = false,
}: {
  client: ApiClient;
  invite: string;
  name?: string;
  signup?: boolean;
}) {
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const guest = location.pathname === '/guest';
  async function start() {
    wait(true);
    fail('');
    try {
      const { data } = await client.request<{ url: string }>('/api/authkit', {
        method: 'POST',
        body: { invite, name, ...(signup && { signup: true }), ...(guest && { guest: true }) },
      });
      location.assign(data.url);
    } catch (e) {
      fail(
        e instanceof ClientApiError
          ? e.message + ' ' + e.action
          : 'WorkOS is unavailable. Try your usual sign-in.',
      );
      wait(false);
    }
  }
  return (
    <div className="email-code">
      <button
        type="button"
        className="cs-button cs-button--secondary"
        aria-describedby={invite || guest ? 'workos-hint' : undefined}
        disabled={busy}
        onClick={() => void start()}
      >
        <Icon name="key" />
        {busy ? 'Opening WorkOS…' : invite || guest ? 'Sign in with WorkOS' : 'Continue with WorkOS'}
      </button>
      {(invite || guest) && <p className="cs-hint" id="workos-hint">
        {invite ? (
          'Choose “Email sign-in code” in WorkOS. You’ll decide whether to join when you return.'
        ) : (
          'Use the email you connected to your guest account.'
        )}
      </p>}
      {error && <p className="cs-alert" role="alert">{error}</p>}
    </div>
  );
}

export function GuestAccess({ client, signedIn,authKit,mail }: { client: ApiClient; signedIn: () => void;authKit:boolean;mail:boolean }) {
  const [params] = useState(() => new URLSearchParams(location.hash.slice(1)));
  const event = params.get('event') ?? '';
  const invite = /^[\w-]{32}$/.test(event) ? event : '';
  const [verify, setVerify] = useState(params.has('verify'));
  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(location.search === '?workos=unlinked'
    ? 'This WorkOS sign-in isn’t connected. ' + (mail ? 'Request a guest link below.' : 'Open your event invitation.')
    : '');
  const heading = useRef<HTMLHeadingElement>(null);
  const problem = useRef<HTMLParagraphElement>(null);
  const moved = useRef(false);
  const suffix = invite ? '#event=' + invite : '';
  const title = sent
    ? 'Check your email'
    : verify
      ? 'Confirm your email'
      : invite
        ? 'Open your invitation'
        : 'Welcome back';
  useEffect(() => {
    // Opening a mail link in the existing /guest tab can be a fragment-only
    // navigation. Start a fresh sign-in, including the normal session check.
    const followLink = () => {
      const next = new URLSearchParams(location.hash.slice(1));
      if (next.has('verify') || (next.get('event') ?? '') !== event) location.reload();
    };
    window.addEventListener('hashchange', followLink);
    return () => window.removeEventListener('hashchange', followLink);
  }, [event]);
  useEffect(() => {
    document.title = title + ' · Countershot';
    if (params.has('verify')) history.replaceState(null, '', '/guest' + suffix);
    if (moved.current) heading.current?.focus();
  }, [title, suffix, params]);
  useEffect(() => {
    if (error) problem.current?.focus();
  }, [error]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (verify) {
        await client.request('/api/guest/verify', {
          method: 'POST',
          body: { email, code: params.get('verify'), invite },
        });
        signedIn();
        location.replace('/app' + (suffix || '#events'));
        return;
      }
      await client.request('/api/guest/link', { method: 'POST', body: { email, name, invite } });
      moved.current = true;
      setSent(true);
    } catch (e) {
      setError(
        e instanceof ClientApiError
          ? e.message + ' ' + e.action
          : 'Couldn’t reach Countershot. Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="access guest-access">
      <header className="cs-header">
        <a href="/">
          <Wordmark />
        </a>
        <a href={'/login' + suffix}>Use a password</a>
      </header>
      <main>
        <div className="access-photo">
          <img src={photos[invite ? 0 : 3]} alt="" />
        </div>
        <form onSubmit={submit}>
          <h1 tabIndex={-1} ref={heading}>
            {title}
          </h1>
          {sent ? (
            <>
              <p>
                {invite
                  ? 'Look for a private sign-in link at '
                  : 'If you’ve joined as a guest, look for a private link at '}
                <strong>{email}</strong>.
              </p>
              <p>Open the newest link within 10 minutes. It works once, on any device.</p>
              <p className="cs-hint">No email yet? Check your spam folder or try again in a minute.</p>
              <button type="button" className="cs-button cs-button--secondary" onClick={() => setSent(false)}>
                Change email or resend
              </button>
            </>
          ) : (
            <>
              <p>
                {!mail ? (invite ? 'New here? Enter your name before signing in.' : 'Use the email you joined with.') : verify
                  ? 'Enter the address that received this link. Only continue if you requested it.'
                  : invite
                    ? 'We’ll email you a private link. See who invited you and choose whether to join before any videos are compared.'
                    : 'Use the email you joined with to get a fresh sign-in link. New guests need an invitation from the host.'}
              </p>
              {!verify && !!invite && (
                <label className="cs-field">
                  Your name
                  <input
                    className="cs-input"
                    autoComplete="name"
                    readOnly={busy}
                    value={name}
                    maxLength={40}
                    required
                    onChange={(e) => setName(e.target.value)}
                    placeholder="How friends know you"
                  />
                </label>
              )}
              {!verify && authKit && <MagicSignIn client={client} invite={invite} name={name}/>}
              {mail && (
              <label className="cs-field">
                Email address
                <input
                  className="cs-input"
                  type="email"
                  autoComplete="email"
                  readOnly={busy}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={254}
                  autoCapitalize="none"
                  placeholder="you@example.com"
                />
              </label>
              )}
              {error && (
                <p ref={problem} tabIndex={-1} role="alert" className="cs-alert">
                  {error}
                </p>
              )}
              {mail && <button className="cs-button cs-button--primary" disabled={busy}>
                {busy
                  ? verify
                    ? 'Signing in…'
                    : 'Requesting link…'
                  : verify
                    ? 'Sign in'
                    : 'Email me a link'}
              </button>}
              {verify ? (
                <button
                  type="button"
                  className="cs-quiet"
                  disabled={busy}
                  onClick={() => {
                    moved.current = true;
                    setVerify(false);
                    setError('');
                  }}
                >
                  Request a new link
                </button>
              ) : (
                <p className="cs-hint">Only your name and guest ID appear in events. No password or Box account needed.</p>
              )}
            </>
          )}
        </form>
      </main>
    </div>
  );
}
