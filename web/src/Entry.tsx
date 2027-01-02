import { useEffect, useRef, useState } from 'react';
import { Wordmark, Icon } from './Identity';
import { Cover, Story, Underline } from './LandingStory';
import { landingMedia } from './landingMedia';
import cues from '../../fixtures/party/seat-02.json';

const { wide, near, sunset } = landingMedia;
export type VisitorAvailability = 'checking' | 'available' | 'full' | 'cleaning' | 'limited' | 'unavailable';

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
      <p>Watch the parents and the family in the same eight seconds before the reveal.</p>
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
    </section>
  );
}

export function Landing({
  signup,
  restricted,
  setupOpen,
  demoOrigin,
  visitor,
}: {
  signup: boolean;
  restricted: boolean;
  setupOpen: boolean;
  demoOrigin?: string | undefined;
  visitor?: {
    availability: VisitorAvailability;
    accountOrigin: string | null;
    onStart: () => void;
    onRetry: () => void;
  };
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
  const [accountAvailability, setAvailability] = useState(demoOrigin ? 'checking' : 'offline');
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
  const availability = visitor?.availability ?? accountAvailability;
  const available = availability === 'available';
  const account = visitor?.accountOrigin ?? '';
  const sample = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!visitor || section !== '#sample' || availability === 'checking') return;
    const target = available ? sample.current : document.getElementById('demo-sample-status');
    target?.scrollIntoView({ block: 'center', behavior: 'instant' });
    if (available) target?.focus({ preventScroll: true });
  }, [section, availability, available, visitor]);
  const canResume = ['full', 'cleaning', 'limited'].includes(availability);
  const canCreate = signup && (!restricted || setupOpen);
  const start = (
    <a className="cs-button account-link" href={account + (canCreate ? '/signup' : '/login')} rel="noreferrer">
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
          {(!visitor || visitor.accountOrigin) && <div>
            {canCreate && <a href={account + '/login'} rel="noreferrer" className="signin">Sign in</a>}
            {start}
          </div>}
        </header>
        <div className="cover-copy">
          <h1>See what<br />you <span>missed.
            <Underline />
          </span></h1>
          <p>Match videos by sound and watch the same moment from two angles, in sync.</p>
          <div className="cover-actions">
            {visitor ? (
              <button className="cs-button ts-button" disabled={!available} onClick={visitor.onStart}
                aria-describedby="demo-sample-status">
                Try Countershot <Icon name="arrow" />
              </button>
            ) : demoOrigin && (available || canResume) ? (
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
          <div className="sample-note" id={visitor ? 'demo-sample-status' : 'sample-status'} role="status">
            {!visitor && !demoOrigin ? 'The sample is unavailable.' :
              available ? 'No sign-up or uploads needed.' :
              availability === 'checking' ? 'Checking for an open sample…' : (
                <>
                  {canResume ? (
                    <>
                      {availability === 'full' ? 'All sample spaces are in use.' :
                        availability === 'cleaning' ? 'We’re clearing a sample space.' : 'New visits are paused.'}
                      {' '}Reopen your visit in this browser or watch the example.
                    </>
                  ) : visitor ? 'The sample is temporarily unavailable.' : 'The sample is unavailable.'}
                  {' '}<button onClick={visitor?.onRetry ?? (() => { setAvailability('checking'); retry(attempt + 1); })}>Check again</button>
                </>
              )}
          </div>
        </div>
      </Cover>
      <main>
        <Story sampleAction={visitor && available && section === '#sample' && (
          <button className="cs-button ts-button" ref={sample} onClick={visitor.onStart}>
            Open Alex’s sample <Icon name="arrow" />
          </button>
        )} />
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
                'Pause on a sound both cameras caught. Countershot lines up the recordings.',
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
          <img src={sunset} loading="lazy" alt="Friends at sunset" />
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
        {visitor && <span id="inside" className="visit-scope"><Icon name="clock" />
          <span>Shared public sample for up to one hour. No personal agents are created.</span>
        </span>}
        <a href="#how">How it works</a>
        <a href="#privacy">Privacy</a>
        <a href="#questions">Before you start</a>
      </footer>
    </div>
  );
}
