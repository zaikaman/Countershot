import { useRef, useState, type FormEvent, type RefObject } from 'react';
import { Wordmark, Icon } from './Identity';
import { Guide } from './Welcome';
import { photos } from './photos';
import wide from '../../fixtures/cleared/room-01.mp4';
import near from '../../fixtures/cleared/seat-01.mp4';
import cues from '../../fixtures/cleared/room-01.json';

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
    left.current!.currentTime = 6 + t;
    right.current!.currentTime = 8 + t;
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
  const caption = cues.find((c) => c.startMs <= (time + 6) * 1000 && c.endMs > (time + 6) * 1000);
  return (
    <section className="example" id="example" aria-labelledby="example-title">
      <h2 id="example-title">One laugh, two cameras.</h2>
      <p>Watch the same eight seconds from the back of the room and across the table.</p>
      <div className="preview">
        <video
          playsInline
          preload="metadata"
          ref={left}
          src={wide + '#t=6'}
          aria-label="Back of the room"
          onPause={pause}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime - 6;
            if (t < 0) return;
            if (t >= 7.96) {
              pause();
              setTime(8);
              return;
            }
            if (right.current && playing && Math.abs(right.current.currentTime - t - 8) > 0.12)
              right.current.currentTime = t + 8;
            setTime(t);
          }}
        />
        <video
          playsInline
          muted
          ref={right}
          preload="metadata"
          src={near + '#t=8'}
          aria-label="Across the table"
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
      <small>
        Staged meeting from the AMI Meeting Corpus, ES2011a · University of Edinburgh, Idiap and TNO ·{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · Trimmed, amplified and
        captioned
      </small>
    </section>
  );
}

export function Landing({
  signup,
  restricted,
  setupOpen,
}: {
  signup: boolean;
  restricted: boolean;
  setupOpen: boolean;
}) {
  const canCreate = signup && (!restricted || setupOpen);
  const start = (
    <a className="cs-button cs-button--primary" href={canCreate ? '/signup' : '/login'}>
      {canCreate ? (restricted ? 'Set up workspace' : 'Create account') : 'Sign in'}
      <Icon name="arrow" />
    </a>
  );
  return (
    <div className="front">
      <header className="cs-header">
        <Wordmark />
        <nav aria-label="About Countershot">
          <a href="#how">How it works</a>
          <a href="#example">Watch example</a>
          <a href="#privacy">Privacy</a>
        </nav>
        <div>
          {canCreate && (
            <a href="/login" className="signin">
              Sign in
            </a>
          )}
          {start}
        </div>
      </header>
      <main>
        <section className="cover">
          <h1>
            See what <em>they saw.</em>
          </h1>
          <p>
            Pick a moment in your video. Find the same instant in a friend’s recording and watch both angles
            together.
          </p>
          <div className="cover-actions">
            {start}
            <a href="#example">
              <Icon name="play" />
              Watch example
            </a>
          </div>
          <div className="prints" aria-hidden="true">
            {[0, 2, 3, 1, 4, 5, 6].map((index, i) => (
              <figure
                key={index}
                style={{
                  transform: 'translateY(' + Math.pow(i - 3, 2) * 1.22 + 'vw) rotate(' + (i - 3) * 6 + 'deg)',
                }}
              >
                <img alt="" src={photos[index]} draggable={false} />
              </figure>
            ))}
          </div>
        </section>
        <section className="steps" id="how">
          <h2>
            From your camera
            <br />
            to theirs.
          </h2>
          <ol>
            {[
              [
                'Invite your friends',
                'Invite friends with private links. Upload once and choose who can request clips from each video.',
              ],
              [
                'Choose a few seconds',
                'Pause on the moment you remember. Countershot looks for the same sounds in the other recording, even if the cameras started at different times.',
              ],
              [
                'Watch together',
                'Your friend checks the match and can trim it or decline. Only the part they approve plays beside your video.',
              ],
            ].map(([title, body], i) => (
              <li key={title}>
                <span>0{i + 1}</span>
                <div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <Example />
        <section id="privacy" className="privacy">
          <img src={photos[5]} loading="lazy" alt="Friends at sunset" />
          <div>
            <Icon name="lock" />
            <h2>
              Two people.
              <br />
              Two decisions.
            </h2>
            <p>
              Agreeing to compare sound leaves your original video private. Sharing a clip takes a separate
              decision. Either person can disconnect to end access.
            </p>
            <a href="#questions">
              Read about access <Icon name="arrow" />
            </a>
          </div>
        </section>
        <section id="questions" className="questions">
          <h2>Before you start</h2>
          {[
            [
              'What videos work?',
              'Use normal-speed MP4 files with H.264 video and AAC audio, each under 30 MiB. Pick two recordings with a stretch of clear sound in common.',
            ],
            [
              'Can I start on my own?',
              restricted
                ? 'This workspace is private. The owner starts with a setup code. If a friend invited you, open their private link on your own device to join.'
                : 'Yes. Create an account, then invite friends from Partners. You decide which videos each friend can request clips from. You can also sign in to accept a friend’s invitation.',
            ],
            [
              'How long does access last?',
              'A connection lasts up to seven days. Either of you can end it sooner. Ending access stops playback and future searches. It cannot recall a copy already saved.',
            ],
            [
              'Where do my recordings go?',
              signup
                ? 'They stay in private libraries on our server in Virginia. The operator can access stored files. Delete a video from Library to end access. Snapshots may retain deleted files for seven days.'
                : 'Your private server stores your library. Check the connection details before agreeing to any processing by external providers.',
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Icon name="plus" />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
        <section className="closing">
          <h2>What did you miss?</h2>
          {start}
        </section>
      </main>
      <footer>
        <Wordmark />
        <span>
          Photography via <a href="https://unsplash.com/license">Unsplash</a>
        </span>
        <a href="#how">How it works</a>
        <a href="/login">Sign in</a>
      </footer>
    </div>
  );
}

export function Access({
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
  const [show, setShow] = useState(false);
  return (
    <div className="access">
      <header className="cs-header">
        <a href={signup ? '/' : '/about'}>
          <Wordmark />
        </a>
        <Guide />
      </header>
      <main>
        <div className="access-photo">
          <img alt="" src={photos[create ? 0 : 3]} />
        </div>
        <form onSubmit={onSubmit}>
          <h1>
            {create
              ? joining
                ? 'Join your partner'
                : 'Create your account'
              : recover
                ? 'Reset password'
                : 'Sign in'}
          </h1>
          <p>
            {create
              ? joining
                ? 'You can both ask for clips. Each of you chooses what to share. The server operator can access stored files.'
                : restricted
                  ? 'Use your one-time setup code to create the owner account. Invite your friend after signing in.'
                  : 'Invite friends and choose which moments to compare. Your uploads are stored on our server in Virginia and can be accessed by its operator.'
              : recover
                ? 'Use the single-use code you saved in Account. Resetting signs out every other session.'
                : signup
                  ? 'Welcome back to your private library.'
                  : 'Use your private owner credentials.'}
          </p>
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
                placeholder="How your partner knows you"
              />
            </label>
          )}
          <label className="cs-field">
            Username
            <input
              className="cs-input"
              ref={focus}
              type="text"
              name="username"
              autoCapitalize="none"
              autoComplete="username"
              spellCheck={false}
              maxLength={create ? 32 : 64}
              required
              placeholder={create ? '3–32 letters, numbers or . _ -' : 'Your username'}
            />
          </label>
          {recover && (
            <label className="cs-field">
              Recovery code
              <input className="cs-input" name="key" autoComplete="off" required />
            </label>
          )}
          <div className="secret-field">
            <label className="cs-field">
              {recover ? 'New password' : 'Password'}
              <input
                className="cs-input"
                type={show ? 'text' : 'password'}
                name="password"
                autoComplete={create || recover ? 'new-password' : 'current-password'}
                maxLength={256}
                required
                placeholder={create || recover ? 'At least 15 characters' : 'Your password'}
              />
            </label>
            <button type="button" onClick={() => setShow(!show)}>
              {show ? 'Hide' : 'Show'}
            </button>
          </div>
          {signup && !create && !recover && (
            <a className="forgot" href={'/recover' + (joining ? location.hash : '')}>
              Forgot password?
            </a>
          )}
          <button type="submit" className="cs-button cs-button--primary" disabled={busy}>
            {busy ? 'Please wait…' : create ? 'Create account' : recover ? 'Reset and sign in' : 'Sign in'}
            <Icon name="arrow" />
          </button>
          {restricted && !setupOpen && !create && !recover ? (
            <p className="alternate">Joining a friend? Open the private link they sent you on this device.</p>
          ) : signup ? (
            <p className="alternate">
              {create
                ? 'Already have an account? '
                : recover
                  ? 'Remembered your password? '
                  : 'New to Countershot? '}
              <a href={(create || recover ? '/login' : '/signup') + (joining ? location.hash : '')}>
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
