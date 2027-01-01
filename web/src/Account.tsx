import { useEffect, useState, type FormEvent } from 'react';
import type { SessionInfo } from '@shared/contracts';
import { ClientApiError, type CountershotClient } from './client';
import { Icon, Wordmark } from './Identity';
import { photos } from './photos';
import type { Profile } from './workspace';

export function Invite({
  client,
  name,
  pending,
  refresh,
}: {
  client: CountershotClient;
  name: string;
  pending: boolean;
  refresh: () => void;
}) {
  const [link, setLink] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  async function issue(cancel = false) {
    setBusy(true);
    setMessage('');
    try {
      const res = await client.request<{ invite: string }>('/api/account', {
        method: 'POST',
        body: { action: cancel ? 'cancel' : 'invite' },
      });
      setLink(cancel ? '' : location.origin + '/signup#invite=' + res.data.invite);
      if (cancel) setMessage('Invitation cancelled.');
      refresh();
    } catch {
      setMessage('Couldn’t create a link. Refresh and try again.');
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setMessage('Copied to clipboard.');
    } catch {
      setMessage('Select the invitation link and copy it manually.');
    }
  }
  return (
    <div className="invite">
      <div className="pair-diagram">
        <span>{Array.from(name)[0]}</span>
        <i />
        <Icon name="frames" />
        <i />
        <span>
          <Icon name="person" />
        </span>
      </div>
      <h2 className="cs-subheading">Invite your partner</h2>
      <p className="cs-hint">
        One link lets you both request and share clips. It works once and expires in seven days. Replacing it
        cancels the previous link.
      </p>
      {location.hostname === '127.0.0.1' && (
        <p className="cs-hint">
          This server runs on this computer. Open the link in another browser profile here to join.
        </p>
      )}
      {link && (
        <div className="copy">
          <input
            className="cs-input"
            aria-label="Invitation link"
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <button className="cs-button cs-button--primary" onClick={() => void copy()}>
            <Icon name="copy" />
            Copy link
          </button>
        </div>
      )}
      <div className="invite-actions">
        <button
          className={link ? 'cs-quiet' : 'cs-button cs-button--primary'}
          disabled={busy}
          onClick={() => void issue()}
        >
          {link || pending ? 'Replace link' : 'Create invite link'}
        </button>
        {(link || pending) && (
          <button className="cs-quiet" disabled={busy} onClick={() => void issue(true)}>
            Cancel invitation
          </button>
        )}
      </div>
      <p role="status">{message}</p>
      <a className="next-link" href="#recordings">
        Add your video while you wait
      </a>
    </div>
  );
}

export function AcceptInvite({
  client,
  invite,
  user,
  join,
  busy,
  error,
}: {
  client: CountershotClient;
  invite: string;
  user: string;
  join: () => void;
  busy: boolean;
  error: string | null;
}) {
  const [from, setFrom] = useState<{ name: string; username: string }>();
  const [failure, setFailure] = useState('');
  useEffect(() => {
    let alive = true;
    void client
      .request<{ name: string; username: string }>('/api/account', {
        method: 'POST',
        body: { action: 'preview', invite },
      })
      .then(({ data }) => {
        if (alive) setFrom(data);
      })
      .catch((e) => {
        if (alive)
          setFailure(
            e instanceof ClientApiError
              ? e.message + ' ' + e.action
              : 'Couldn’t check this invitation. Reload to try again.',
          );
      });
    return () => {
      alive = false;
    };
  }, [client, invite]);
  return (
    <div className="access">
      <header className="cs-header">
        <a href="/app">
          <Wordmark />
        </a>
      </header>
      <main>
        <div className="access-photo">
          <img src={photos[5]} alt="" />
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (from && !busy) join();
          }}
        >
          <h1>{from ? 'Join ' + from.name + '?' : 'Friend invitation'}</h1>
          {from && (
            <p>
              Signed in as @{user}. You and @{from.username} can both request clips. Each of you decides what
              to share. Nothing is shared until you approve a clip.
            </p>
          )}
          {(failure || error) && (
            <p role="alert" className="cs-alert">
              {failure || error}
            </p>
          )}
          {from && (
            <button type="submit" className="cs-button cs-button--primary" disabled={busy}>
              Accept invitation
            </button>
          )}
          <p className="alternate">
            <a href="/app">Back to my account</a>
          </p>
        </form>
      </main>
    </div>
  );
}

export function Welcome({
  session,
  profile,
  onFinish,
  onLogout,
  error,
  busy,
}: {
  session: SessionInfo;
  profile: Profile;
  onFinish: (page: string) => void;
  onLogout: () => void;
  error: string | null;
  busy: boolean;
}) {
  const ask = session.role === 'a';
  const invited = location.hash.startsWith('#event=');
  return (
    <div className="first-run">
      <header className="cs-header">
        <Wordmark />
        <button className="cs-quiet" onClick={onLogout}>
          Sign out
        </button>
      </header>
      <main>
        <div className="welcome-stack" aria-hidden="true">
          <img src={photos[2]} alt="" />
          <img src={photos[ask ? 3 : 1]} alt="" />
        </div>
        <div>
          <h1>Welcome, {session.displayLabel}.</h1>
          {invited ? <p>Your invitation is ready. Check the host and decide whether to allow sound searches before you join.</p> : <><p>
              {profile.partner ? 'You and ' + profile.partner + ' can ask each other for another angle.' :
                'Start with your own videos, or invite someone who filmed the same moment.'} You choose exactly which seconds to share.
          </p>
          <ol>
            <li>
              <Icon name="partner" />
              {ask
                  ? 'Look for other angles in your private library.'
                : 'Review the invitation and sound permissions.'}
            </li>
            <li>
              <Icon name="camera" />
              Add a video and choose who can request clips.
            </li>
            <li>
              <Icon name="frames" />
              Pick a moment or review a friend’s request.
            </li>
          </ol></>}
          {error && (
            <p role="alert" className="cs-alert">
              {error}
            </p>
          )}
          <div className="run-actions">
              {profile.authKit === 'available' && location.hash === '#account' ? (
                <button disabled={busy} className="cs-button cs-button--primary" onClick={() => onFinish('account')}>
                  Continue to Account
                </button>
              ) : invited ? <button disabled={busy} className="cs-button cs-button--primary" onClick={()=>onFinish(location.hash.slice(1))}>Review event invitation</button> : <>
              {ask && <button disabled={busy} className="cs-button cs-button--primary" onClick={()=>onFinish('recordings')}>Add my videos</button>}
            <button
              disabled={busy}
                className={ask?'cs-button cs-button--secondary':'cs-button cs-button--primary'}
              onClick={() => onFinish('partner')}
            >
              {ask ? 'Invite a partner' : 'Review connection'}
            </button>
            <button disabled={busy} className="cs-quiet" onClick={() => onFinish('home')}>
              Go to dashboard
            </button>
            </>}
          </div>
        </div>
      </main>
    </div>
  );
}

export function Account({
  refresh,
  session,
  profile,
  client,
  onName,
}: {
  session: SessionInfo;
  profile: Profile;
  client: CountershotClient;
  onName: (name: string) => void;
  refresh: () => void;
}) {
  const [status, setStatus] = useState({ action: '', message: '', error: false }),
    [key, setKey] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const action = form.id;
    const body = Object.fromEntries(new FormData(form).entries());
    setBusy(true);
    setKey('');
    setStatus({ action, message: '', error: false });
    try {
      const { data } = await client.request<{ key?: string; url?:string }>('/api/account', {
        method: 'POST',
        body: { ...body, action, ...(action === 'notices' && {enabled: !profile.guest?.notices}) },
      });
      if (action === 'authkit') {
        if (!data.url) throw Error('Missing sign-in link');
        location.assign(data.url);
        return;
      }
      if (action === 'password') {
        const channel = new BroadcastChannel('countershot-account');
        channel.postMessage('changed');
        channel.close();
        location.replace('/login');
        return;
      }
      if (action === 'rename') onName(String(body.name).trim());
      else if (action === 'notices') refresh();
      else {
        setKey(data.key ?? '');
        form.reset();
      }
      setStatus({
        action,
        message:
          action === 'rename' ? 'Name saved.' : action === 'notices' ? 'Email preference saved.' : 'Save this code somewhere private. You won’t see it again.',
        error: false,
      });
    } catch (err) {
      setStatus({
        action,
        message:
          err instanceof ClientApiError
            ? err.message + ' ' + err.action
            : 'Couldn’t save changes. Try again.',
        error: true,
      });
    } finally {
      setBusy(false);
    }
  }
  const notice = (action: string) =>
    status.action === action && (
      <p className={status.error ? 'cs-alert' : 'cs-status'} role={status.error ? 'alert' : 'status'}>
        {status.message}
      </p>
    );
  return (
    <section className="account-settings">
      <h1>Account</h1>
      <p className="cs-hint" style={{overflowWrap:'anywhere'}}>Signed in as {profile.guest?.email ?? '@'+session.username}</p>
      {profile.authKit==='available' ? <form id="authkit" onSubmit={e=>void submit(e)}>
        <h2>Sign in with an email code</h2>
        <p>Choose “Email sign-in code” in WorkOS to verify {profile.guest ? 'your guest email' : 'your email'}. You can still sign in the usual way.</p>
        <button className="cs-button cs-button--secondary" disabled={busy}>
          {busy && status.action === 'authkit' ? 'Opening WorkOS…' : 'Connect WorkOS'}
        </button>
        {notice('authkit')}
      </form> : <p className="cs-hint auth-state">{profile.authKit && <Icon name="check" />}{profile.authKit ? 'WorkOS connected. You can sign in with an email code.' : 'WorkOS sign-in is unavailable.'}</p>}
      <form id="rename" onSubmit={(e) => void submit(e)}>
        <label className="cs-field">
          Your name
          <input
            className="cs-input"
            name="name"
            defaultValue={session.displayLabel}
            required
            maxLength={40}
            autoComplete="name"
          />
        </label>
        {notice('rename')}
        <button disabled={busy} className="cs-button cs-button--primary">
          Save name
        </button>
      </form>
      {profile.guest ? <form id="notices" onSubmit={e=>void submit(e)}>
        <h2>Event emails</h2>
        <p>Email me when I have a clip to review or someone shares an angle with me. Messages leave out names, pictures and event details.</p>
        {notice('notices')}
        {profile.guest.mail || profile.guest.notices ? <button className="cs-button cs-button--secondary" disabled={busy}>{profile.guest.notices?'Turn off event emails':'Turn on event emails'}</button> : <p>Email delivery is unavailable.</p>}
        <p>To return on another device, choose guest sign-in and request a new link.</p>
      </form> : profile.passwordless ? (
        <p className="cs-hint">This account uses WorkOS only. Keep access to your verified email to sign in.</p>
      ) : <><form id="recovery" onSubmit={(e) => void submit(e)}>
        <h2>Recovery code</h2>
        <p className="cs-hint">
          {profile.hasRecovery || key
            ? 'A code is active. Generating another replaces it.'
            : 'Make a single-use code now so you can reset a forgotten password.'}
        </p>
        <label className="cs-field">
          Current password
          <input
            className="cs-input"
            type="password"
            name="current"
            required
            autoComplete="current-password"
          />
        </label>
        {notice('recovery')}
        {key && (
          <input
            className="cs-input"
            aria-label="New recovery code"
            value={key}
            readOnly
            onFocus={(e) => e.target.select()}
          />
        )}
        <button disabled={busy} className="cs-button">
          Generate recovery code
        </button>
      </form>
      <form id="password" onSubmit={(e) => void submit(e)}>
        <h2>Change password</h2>
        <p className="cs-hint">Updating signs you out everywhere and cancels any recovery code.</p>
        <label className="cs-field">
          Current password
          <input
            className="cs-input"
            type="password"
            name="current"
            required
            autoComplete="current-password"
          />
        </label>
        <label className="cs-field">
          New password
          <input
            className="cs-input"
            type="password"
            name="password"
            required
            placeholder="At least 15 characters"
            autoComplete="new-password"
          />
        </label>
        {notice('password')}
        <button disabled={busy} className="cs-button">
          Update and sign out
        </button>
      </form></>}
    </section>
  );
}
