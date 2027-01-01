import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { Wordmark, Icon } from './Identity';
import { Guide } from './Welcome';
import { photos } from './photos';
import jump from './photos/jump.webp';
import reaction from './photos/reaction.webp';
import { Cover, Story } from './LandingStory';
import wide from '../../fixtures/party/seat-02.mp4';
import near from '../../fixtures/party/room-02.mp4';
import cues from '../../fixtures/party/seat-02.json';

function Underline() {
  return (
    <svg aria-hidden="true" viewBox="0 0 340 23" preserveAspectRatio="none">
      <path d="M4 18Q128 -5 326 9Q339 11 333 14Q161 7 9 22L2 21Z" />
      <path d="M70 15Q209 3 323 17Q218 11 70 15" />
    </svg>
  );
}

function Example() {
  const left = useRef<HTMLVideoElement>(null),
    right = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false),
    [time, setTime] = useState(0),
    [error, setError] = useState(false);
  function pause() {
    left.current?.pause();
    right.current?.pause();
    setPlaying(false);
  }
  function seek(t: number) {
    left.current!.currentTime = 11 + t;
    right.current!.currentTime = 9 + t;
    setTime(t);
  }
  async function play() {
    if (playing) {
      pause();
      return;
    }
    setError(false);
    try {
      seek(time >= 7.95 ? 0 : time);
      await Promise.all([left.current!.play(), right.current!.play()]);
      setPlaying(true);
    } catch {
      pause();
      setError(true);
    }
  }
  const caption = cues.find((c) => c.startMs <= (time + 11) * 1000 && c.endMs > (time + 11) * 1000);
  return (
    <section className="example" id="example" aria-labelledby="example-title">
      <h2 id="example-title">Who started counting early?</h2>
      <p>Example from the countdown. Watch the parents and the family in the same eight seconds before the reveal.</p>
      <div className="preview">
        <video
          playsInline
          preload="metadata"
          ref={left}
          src={wide + '#t=11'}
          aria-label="The parents"
          onPause={pause}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime - 11;
            if (t < 0) return;
            if (t >= 7.96) {
              pause();
              setTime(8);
              return;
            }
            if (right.current && playing && Math.abs(right.current.currentTime - t - 9) > 0.12)
              right.current.currentTime = t + 9;
            setTime(t);
          }}
        />
        <video
          playsInline
          muted
          ref={right}
          preload="metadata"
          src={near + '#t=9'}
          aria-label="The family"
        />
        <div className="subtitle">{error ? 'Couldn’t play this example. Try again.' : caption?.text}</div>
        <div className="preview-controls">
          <button onClick={() => void play()} aria-label={playing ? 'Pause example' : 'Play example'}>
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <input
            type="range"
            min={0}
            max={8}
            step={0.01}
            aria-label="Example time"
            value={time}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <span className="cs-tabular">{time.toFixed(1)} / 8 s</span>
        </div>
      </div>
      <p>In Try Countershot, mark the pop and search by sound. Then play both roles in a wedding wish. Alex waits for a recording and Jo chooses the exact seconds to share.</p>
    </section>
  );
}

export function Landing({
  signup,
  restricted,
  setupOpen,
  demoOrigin,
}: {
  signup: boolean;
  restricted: boolean;
  setupOpen: boolean;
  demoOrigin?: string | undefined;
}) {
  const details = useRef<HTMLDialogElement>(null);
  const [section, setSection] = useState(location.hash);
  useEffect(() => {
    const navigate = () => setSection(location.hash);
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  useEffect(() => {
    const sheet = details.current!;
    if (['#example', '#privacy', '#how', '#questions'].includes(section)) {
      if (!sheet.open) sheet.showModal();
      sheet.scrollTop = 0;
      sheet.querySelector('button')?.focus();
    } else sheet.close();
  }, [section]);
  function dismiss() {
    history.replaceState(history.state, '', location.pathname + location.search);
    setSection('');
  }
  const [availability, setAvailability] = useState(demoOrigin ? 'checking' : 'offline');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!demoOrigin) return;
    const controller = new AbortController();
    let wake: number | undefined;
    async function probe(first: boolean) {
      try {
        const res = await fetch('/demo-status', {
          credentials: 'omit', redirect: 'error',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]),
        });
        if (!res.ok) throw Error();
        const data = await res.json();
        if (controller.signal.aborted) return;
        // A suspended visitor can briefly fail readiness. Recheck only the
        // public probe, never an admission, upload or planning request.
        if (first && data.availability === 'unavailable') {
          wake = window.setTimeout(() => void probe(false), 1500);
        } else setAvailability(data.availability);
      } catch {
        if (!controller.signal.aborted) setAvailability('unavailable');
      }
    }
    void probe(true);
    return () => {
      controller.abort();
      window.clearTimeout(wake);
    };
  }, [attempt, demoOrigin]);
  const available = availability === 'available';
  const canResume = ['full', 'cleaning', 'limited'].includes(availability);
  const canCreate = signup && (!restricted || setupOpen);
  const start = (
    <a className="cs-button account-link" href={canCreate ? '/signup' : '/login'}>
      {canCreate ? (restricted ? 'Set up workspace' : 'Create account') : 'Sign in'}
    </a>
  );
  return (
    <div className="front">
      <Cover>
        <header className="cs-header">
          <Wordmark />
          <nav aria-label="About Countershot">
            <a href="#how">How it works</a>
            <a href="#privacy">Privacy</a>
            <a href="#questions">FAQ</a>
          </nav>
          <div>
            {canCreate && <a href="/login" className="signin">Sign in</a>}
            {start}
          </div>
        </header>
        <div className="cover-copy">
          <h1>See what<br />you <span>missed.
            <Underline />
          </span></h1>
          <p>Mark a moment. Countershot checks new videos for matching sound while you’re away. Watch both angles in sync.</p>
          <div className="cover-actions">
            {demoOrigin && (available || canResume) ? (
              <a className="cs-button ts-button" href={demoOrigin + '/#sample'} rel="noreferrer" referrerPolicy="no-referrer">
                Try Countershot <Icon name="arrow" />
              </a>
            ) : (
              <button className="cs-button ts-button" disabled aria-describedby="sample-status">
                Try Countershot <Icon name="arrow" />
              </button>
            )}
            <a className="sample-example" href="#example"><Icon name="play" /> Watch example</a>
          </div>
          <div className="sample-note" id="sample-status" role="status">
            {!demoOrigin ? 'The sample is unavailable.' :
              available ? 'No sign-up or uploads needed.' :
              availability === 'checking' ? 'Checking for an open sample…' : (
                <>
                  {canResume ? (
                    <>
                      {availability === 'full' ? 'All sample spaces are in use.' :
                        availability === 'cleaning' ? 'We’re clearing a sample space.' : 'New visits are paused.'}
                      {' '}Reopen your visit in this browser or watch the example.
                    </>
                  ) : 'The sample is unavailable.'}
                  {' '}<button onClick={() => { setAvailability('checking'); retry(attempt + 1); }}>Check again</button>
                </>
              )}
          </div>
        </div>
      </Cover>
      <main>
        <Story />
        <dialog ref={details} className="front-detail" data-film={section === '#example'}
          aria-label={{ '#how': 'How it works', '#example': 'Watch example', '#privacy': 'Privacy', '#questions': 'Before you start' }[section]}
          onCancel={e => { e.preventDefault(); dismiss(); }}>
          <button className="cs-quiet front-close" onClick={dismiss}><Icon name="close" /> Close</button>
          {section === '#how' && <section className="steps" id="how">
          <h2>
            From your camera to theirs.
          </h2>
          <ol>
            {[
              [
                'Start with your recordings',
                'Search your own videos or invite a friend who was there.',
              ],
              [
                'Choose a few seconds',
                'Mark a sound both cameras caught. Save a wish to check later recordings. Your question is a personal note.',
              ],
              [
                'Watch together',
                'Your friend can trim or decline. Only approved seconds play beside your video.',
              ],
            ].map(([title, body], i) => (
              <li key={title}>
                <span>{i + 1}</span>
                <div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>}
        {section === '#example' && <Example />}
        {section === '#privacy' && <section id="privacy" className="privacy">
          <img src={photos[5]} loading="lazy" alt="Friends at sunset" />
          <div>
            <Icon name="lock" />
            <h2>
              Two people.
              <br />
              Two decisions.
            </h2>
            <p>
              Sound matching keeps originals private. You approve each clip. Either person can end access.
            </p>
            <a href="#questions">
              Read about access
            </a>
          </div>
        </section>}
        {section === '#questions' && <section id="questions" className="questions">
          <h2>Before you start</h2>
          {[
            [
              'What videos work?',
              'Normal-speed MP4 under 30 MiB with H.264 video and AAC audio. Both videos need a clear sound in common.',
            ],
            [
              'Can I start on my own?',
              restricted
                ? 'This workspace is private. The owner starts with a setup code. If a friend invited you, open their private link on your own device to join.'
                : 'Yes. Open Discoveries to compare your own videos.',
            ],
            [
              'How long does access last?',
              'Up to seven days. Either person can stop playback and searches sooner. Saved copies remain.',
            ],
            [
              'Where do my recordings go?',
              signup
                ? 'They stay in private libraries on our server in Virginia. The operator can access stored files. Delete a video from Library to end access. Snapshots may retain deleted files for seven days.'
                : 'Your private server stores your library. Check the connection details before agreeing to any processing by external providers.',
            ],
          ].map(([q, a]) => (
            <div key={q}>
              <h3>{q}</h3>
              <p>{a}</p>
            </div>
          ))}
        </section>}
        </dialog>
      </main>
      <footer>
        <a href="#how">How it works</a>
        <a href="#privacy">Privacy</a>
        <a href="#questions">Before you start</a>
      </footer>
    </div>
  );
}

export function Access({
  magic,
  verifiedEmail,
  guestAccess,
  mode,
  signup,
  restricted,
  setupOpen,
  joining,
  error,
  busy,
  focus,
  onSubmit,
}: {
  mode: string;
  guestAccess?: boolean;
  magic?: React.ReactNode;
  verifiedEmail: string;
  signup: boolean;
  restricted: boolean;
  setupOpen: boolean;
  joining: boolean;
  error: string | null;
  busy: boolean;
  focus: RefObject<HTMLInputElement | null>;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const create = signup && mode === 'signup',
    recover = signup && mode === 'recover';
  const eventLink = location.hash.startsWith('#event=');
  const login = !create && !recover;
  const publicSignup = create && !restricted && !joining && !eventLink;
  const suffix = joining || eventLink ? location.hash : '';
  const offerWorkOS = !!magic && !joining && (login || publicSignup);
  const emailSignup = !!verifiedEmail && create;
  const [show, setShow] = useState(false);
  return (
    <div className={recover ? 'access' : create ? 'access access-pair signup' : 'access access-pair'}>
      <header className="cs-header">
        <a href={signup ? '/' : '/about'}>
          <Wordmark />
        </a>
        <Guide />
      </header>
      <main>
        {recover ? (
          <div className="access-photo">
            <img alt="" src={photos[3]} />
          </div>
        ) : (
          <div className="access-scene" aria-hidden="true">
            <img className="access-cover" alt="" src={create ? jump : reaction} />
            {create ? (
              <p>Your angle.<br />Their <span>reaction.<Underline /></span></p>
            ) : (
              <p>One moment.<br />Two <span>angles.<Underline /></span></p>
            )}
            <img className="access-print" alt="" src={create ? reaction : jump} />
          </div>
        )}
        <form onSubmit={onSubmit}>
          <h1>
            {create
              ? eventLink ? 'Open your invitation' : joining
                ? 'Join your partner'
                : 'Sign up'
              : recover
                ? 'Reset password'
                : 'Sign in'}
          </h1>
          {verifiedEmail ? (
            <div className="verified-email">
              <p>WorkOS verified <strong>{verifiedEmail}</strong>. <a href="/login">Start over</a></p>
              {create ? (
                <p>Already have a library? <a href="/login?workos=finish">Link existing account</a></p>
              ) : (
                <p>Enter your Countershot password to connect this email. You can still use your password.</p>
              )}
            </div>
          ) : offerWorkOS && !eventLink ? (
            <p>{create ? 'Choose “Continue with email code”.' : 'Choose “Email sign-in code” in WorkOS.'}</p>
          ) : create && eventLink ? (
            <p>You’ll review the event before joining or allowing searches.</p>
          ) : create && joining ? (
            <p>You each approve the clips you share. The server operator can access stored files.</p>
          ) : create && restricted ? (
            <p>Use your one-time setup code to create the owner account.</p>
          ) : recover ? (
            <p>Use your single-use recovery code. Resetting signs out all other sessions.</p>
          ) : null}
          {offerWorkOS && (
            <div className="login-options">
              {magic}
              {login && guestAccess && (
                <a className="cs-button cs-button--secondary" href={'/guest' + suffix}>
                  <Icon name="mail" /> Guest email
                </a>
              )}
              <span>or use a password</span>
            </div>
          )}
          {error && (
            <p className="cs-alert" role="alert">
              {error}
            </p>
          )}
          {create && restricted && !joining && (
            <label className="cs-field">
              Owner setup code
              <input className="cs-input" name="setup" type="password" autoComplete="off" required />
            </label>
          )}
          {create && (
            <label className="cs-field">
              Your name
              <input
                className="cs-input"
                name="name"
                autoComplete="name"
                maxLength={40}
                required
                placeholder="Your display name"
              />
            </label>
          )}
          <div className="cs-field">
            <div className="field-heading">
              <label htmlFor="access-username">Username</label>
              {create && <span id="username-length">3–32 characters</span>}
            </div>
            <input
              id="access-username"
              className="cs-input"
              ref={focus}
              type="text"
              name="username"
              autoCapitalize="none"
              autoComplete="username"
              aria-describedby={create ? 'username-length' : undefined}
              spellCheck={false}
              maxLength={create ? 32 : 64}
              required
              placeholder={create ? 'e.g. maya.river' : 'Your username'}
            />
          </div>
          {recover && (
            <label className="cs-field">
              Recovery code
              <input className="cs-input" name="key" autoComplete="off" required />
            </label>
          )}
          {!emailSignup && <div className="cs-field password-field">
            <label htmlFor="access-password">{recover ? 'New password' : 'Password'}</label>
            {create && <span id="password-length">At least 15 characters</span>}
            <div className="secret-field">
              <input
                id="access-password"
                className="cs-input"
                type={show ? 'text' : 'password'}
                name="password"
                autoComplete={create || recover ? 'new-password' : 'current-password'}
                aria-describedby={create ? 'password-length' : undefined}
                maxLength={256}
                required
                placeholder={create ? 'Try a phrase' : recover ? 'At least 15 characters' : 'Your password'}
              />
              <button type="button" onClick={() => setShow(!show)}>
                <Icon name={show ? 'eyeOff' : 'eye'} />
                <span className="cs-sr-only">{show ? 'Hide password' : 'Show password'}</span>
              </button>
            </div>
            {signup && login && <a className="forgot" href={'/recover' + suffix}>Forgot password?</a>}
          </div>}
          {publicSignup && (
            <p className="signup-storage">
              <Icon name="info" />
              We store uploads on our Virginia server. Its operator can access your files.
            </p>
          )}
          <button type="submit" className="cs-button cs-button--primary" disabled={busy}>
            {busy ? 'Please wait…' : create ? 'Create account' : recover ? 'Reset and sign in' :
              verifiedEmail ? 'Link and sign in' : 'Sign in'}
          </button>
          {login && !verifiedEmail && !joining && !magic && guestAccess && (
            <div className="login-options">
              <span>or continue with</span>
              <a className="cs-button cs-button--secondary" href={'/guest' + suffix}>
                <Icon name="mail" /> Guest email
              </a>
            </div>
          )}
          {verifiedEmail ? (
            login && !restricted && <p className="alternate">New here? <a href="/signup?workos=finish">Create account</a></p>
          ) : restricted && !setupOpen && login ? (
            <p className="alternate">Joining a friend? Open the private link they sent you on this device.</p>
          ) : signup ? (
            <p className="alternate">
              {create
                ? 'Already have an account? '
                : recover
                  ? 'Remembered your password? '
                  : 'New to Countershot? '}
              <a href={(login ? '/signup' : '/login') + suffix}>
                {create || recover ? 'Sign in' : restricted ? 'Set up workspace' : 'Create account'}
              </a>
            </p>
          ) : (
            <p className="alternate">
              Need access? Ask the person running this server for your username and password.
            </p>
          )}
          {recover && <small>Without a saved code you’ll need help from the server operator.</small>}
        </form>
      </main>
    </div>
  );
}
