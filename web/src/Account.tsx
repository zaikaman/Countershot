import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { SessionInfo } from '@shared/contracts';
import { ClientApiError, type CountershotClient } from './client';
import { Icon, Wordmark } from './Identity';
import { photos } from './photos';
import type { Profile } from './workspace';
import roomCamera from '../../fixtures/cleared/room-01.mp4';
import tableCamera from '../../fixtures/cleared/seat-01.mp4';

const examples = [
  {url: roomCamera, label: 'The drawing', digest: '7b3cd580bf7e46d65d51f4a2462e40f92a779678f95f446caee1cddfd6d133e0'},
  {url: tableCamera, label: 'Across the table', digest: '21813e68a0b80af7098013abe90b1f97775e9ba576a127d812cc2d3562d1afd8'},
];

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
        You can both request clips. Each link works once for seven days. A new link cancels the old one.
      </p>
      {location.hostname === '127.0.0.1' && (
        <p className="cs-hint">
          For local testing, open this link in another browser profile.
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
              Signed in as @{user}. You and @{from.username} can request clips. Each of you approves what you share.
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
          <p>
            {invited ? 'Review the host and sound permissions before joining.'
              : profile.partner ? `You and ${profile.partner} can request clips. You choose which seconds to share.`
              : 'Start with two videos that caught the same sound. We’ll line them up so you can watch both angles together.'}
          </p>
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
              {profile.sprite?.state === 'available' && (
                <button disabled={busy} className="cs-button cs-button--secondary" onClick={() => onFinish('account')}>
                  Set up my Sprite
                </button>
              )}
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

function PersonalSprite({ sprite, client, refresh }: {
  sprite: NonNullable<Profile['sprite']>;
  client: CountershotClient;
  refresh: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const {state, checked, verified, failed} = sprite;
  const [loading, setLoading] = useState('');
  const transfer = useRef<AbortController | null>(null);
  useEffect(() => () => transfer.current?.abort(), []);
  const claimed = ['active','paused','waiting'].includes(state);
  const activate = state === 'available' || state === 'removed' || state === 'paused' || (state === 'active' && failed);
  async function change(current: string, form?: HTMLFormElement) {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const input = form && new FormData(form);
      await client.request('/api/account', {
        method: 'POST',
        body: { action: 'sprite', current, ...(input && { enabled: input.has('permission') }) },
      });
      form?.reset();
      setConfirm(false);
      await refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message + ' ' + err.action : 'Couldn’t check your Sprite. Refresh Account.');
    } finally {
      setPending(false);
    }
  }
  async function sample() {
    if (pending) return;
    const lifetime = new AbortController();
    transfer.current = lifetime;
    setPending(true);
    setError('');
    try {
      await client.addExamplePair(examples, lifetime.signal, index => setLoading('Adding video ' + index + ' of 2…'));
      if (lifetime.signal.aborted) return;
      location.replace('/app?angles=sample#discoveries');
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message + ' ' + err.action
        : 'Couldn’t finish adding the videos. Try again to pick up where you left off.');
      setPending(false);
      setLoading('');
    }
  }
  const until = new Date(sprite.expires).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
  return (
    <form id="personal-sprite" aria-busy={pending} onSubmit={e => {
      e.preventDefault();
      if (activate && !confirm) void change('activate',e.currentTarget);
    }}>
      <h2><Icon name="discover" /> Personal Sprite</h2>
      <p role="status">{pending ? loading || 'Saving Sprite settings…' : {
        available: 'Find another angle automatically. Activate to try two sample videos or add your own.',
        active: failed ? 'Comparison interrupted. Retry or pause your Sprite.' : 'Active · Private discovery is on.',
        paused: 'Paused · Your Sprite is off.',
        waiting: 'Both Sprites are busy. Your check will start automatically.',
        removed: 'Sprite access removed. Standard discovery is available.',
        expired: 'The judging period has ended. Standard discovery is available.',
      }[state]}</p>
      {claimed && checked > 0 && <p className="cs-hint">{verified} verified sound {verified === 1 ? 'comparison' : 'comparisons'} · Last checked {new Date(checked).toLocaleString()}</p>}
      {(state === 'active' || state === 'waiting') && !failed && <>
        <p>See the same meeting from two angles. Add two 20-second clips to your private Library, then choose Show both sides to watch them in sync.</p>
        <button type="button" className="cs-button cs-button--primary" disabled={pending} onClick={() => void sample()}>
          <Icon name="frames" /> Try two sample videos
        </button>
        <p className="cs-hint">AMI Meeting Corpus, ES2011a · University of Edinburgh, Idiap and TNO · Trimmed and amplified · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Delete the clips anytime in Library.</p>
        <p>Or add your own videos. Your Sprite checks for new angles until {until}.</p>
        <div className="sprite-actions">
          <a className="next-link" href="#recordings">Add videos</a>
          <a className="next-link" href="#discoveries">View discoveries</a>
          <button type="button" className="cs-quiet" disabled={pending} onClick={refresh}>Refresh status</button>
        </div>
      </>}
      {activate && !confirm && <>
        <p>Until {until}, a Fly Sprite can compare sound patterns from your current and future videos for matches and saved wishes. Videos and sampled frames stay with Countershot.</p>
        <p className="cs-hint">Two Sprites take turns checking private libraries. Each checks one account at a time and saves only a count and time.</p>
        <label className="sprite-permission"><input name="permission" type="checkbox" required />
          Turn on private discovery and let my Sprite compare sound patterns. Only I can see my matches.
        </label>
        <button className="cs-button cs-button--primary" disabled={pending}>
          {state === 'available' || state === 'removed' ? 'Activate my Sprite' : state === 'paused' ? 'Resume my Sprite' : 'Retry comparison'}
        </button>
      </>}
      {claimed && <>
        <p className="cs-hint">When Sprite access stops, standard discovery can continue. Turn it off in Discoveries to clear stored patterns, results and wishes.</p>
        {confirm && <p role="alert">Stop Sprite checks for this account? You can opt in again.</p>}
        <div className="sprite-actions">
          {confirm ? <>
            <button type="button" className="cs-button cs-button--secondary" disabled={pending} onClick={() => setConfirm(false)}>Cancel</button>
            <button type="button" className="cs-quiet" disabled={pending} onClick={() => void change('remove')}>Confirm removal</button>
          </> : <>
            {state !== 'paused' && <button type="button" className="cs-button cs-button--secondary" disabled={pending} onClick={() => void change('pause')}>Pause Sprite</button>}
            <button type="button" className="cs-quiet" disabled={pending} onClick={() => setConfirm(true)}>Remove Sprite</button>
          </>}
        </div>
      </>}
      {error && <p className="cs-alert" role="alert">{error}</p>}
    </form>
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
      <p className="cs-hint auth-state"><Icon name="person" /> Signed in as {profile.guest?.email ?? '@'+session.username}</p>
      {profile.sprite && <PersonalSprite sprite={profile.sprite} client={client} refresh={refresh} />}
      {profile.authKit==='available' ? <form id="authkit" onSubmit={e=>void submit(e)}>
        <h2><Icon name="mail" /> Sign in with an email code</h2>
        <p>Choose “Email sign-in code” in WorkOS to verify {profile.guest ? 'your guest email' : 'your email'}. You can still sign in the usual way.</p>
        <button className="cs-button cs-button--secondary" disabled={busy}>
          {busy && status.action === 'authkit' ? 'Opening WorkOS…' : 'Connect WorkOS'}
        </button>
        {notice('authkit')}
      </form> : <p className="cs-hint auth-state">{profile.authKit && <Icon name="check" />}{profile.authKit ? 'WorkOS connected' : 'WorkOS sign-in is unavailable.'}</p>}
      {profile.passwordless && <p className="cs-note"><Icon name="lock" />This account uses WorkOS only. Keep access to your verified email.</p>}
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
        <h2><Icon name="mail" /> Event emails</h2>
        <p>Get email about reviews and shared clips. Messages omit names, photos and event details.</p>
        {notice('notices')}
        {profile.guest.mail || profile.guest.notices ? <button className="cs-button cs-button--secondary" disabled={busy}>{profile.guest.notices?'Turn off event emails':'Turn on event emails'}</button> : <p>Email delivery is unavailable.</p>}
      </form> : profile.passwordless ? null : <><form id="recovery" onSubmit={(e) => void submit(e)}>
        <h2><Icon name="key" /> Recovery code</h2>
        <p className="cs-hint">
          {profile.hasRecovery || key
            ? 'A code is active. Generating another replaces it.'
            : 'A single-use code to reset your password.'}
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
        <h2><Icon name="lock" /> Change password</h2>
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
