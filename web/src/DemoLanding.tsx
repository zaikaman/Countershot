import { useEffect, useRef } from 'react';
import { Icon, Wordmark } from './Identity';
import './demo-landing.css';

export type VisitorAvailability = 'checking' | 'available' | 'full' | 'cleaning' | 'limited' | 'unavailable';

function Underline() {
  return (
    <svg aria-hidden="true" viewBox="0 0 340 23" preserveAspectRatio="none">
      <path d="M4 18Q128 -5 326 9Q339 11 333 14Q161 7 9 22L2 21Z" />
      <path d="M70 15Q209 3 323 17Q218 11 70 15" />
    </svg>
  );
}

function OtherAngle() {
  return (
    <svg
      aria-hidden="true"
      className="demo-angle-note"
      viewBox="0 0 182 90"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Hand lettering, “Their view” */}
      <g transform="translate(3 19) rotate(-7) skewX(-12)">
        <path d="M1 6Q14 3 26 5M14 7Q11 24 12 30M22 29Q24 -1 27 1Q30 4 23 24Q34 7 33 23T41 22M40 22C53 20 50 10 43 16C35 25 43 35 55 20M56 15Q50 39 63 20M58 8l.3 -.5M64 15l-1 12Q67 13 74 15" />
        <path d="M88 15Q92 41 100 14M106 15Q101 38 113 20M108 8l.3 -.5M113 22C124 21 124 11 117 16C107 26 117 34 129 19M130 14Q129 40 139 17Q142 37 151 14Q150 21 158 17" />
      </g>
      <path d="M76 58C90 78 125 85 137 69C148 54 124 50 129 66C134 81 164 69 178 51M161 56Q174 53 179 49L177 67" />
    </svg>
  );
}

function jumpTo(section: HTMLElement | null) {
  section?.focus({ preventScroll: true });
  section?.scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
}

export function DemoLanding({
  availability,
  accountOrigin,
  onStart,
  onRetry,
}: {
  availability: VisitorAvailability;
  accountOrigin: string | null;
  onStart: () => void;
  onRetry: () => void;
}) {
  const splitSection = useRef<HTMLElement>(null);
  const available = availability === 'available';
  // A link from the account homepage can point at the balloon, never start a visit.
  const sample = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (location.hash !== '#sample') return;
    if (available) {
      sample.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
      sample.current?.focus({ preventScroll: true });
    } else if (availability !== 'checking') {
      document.getElementById('demo-sample-status')?.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }, [available, availability]);
  const busyPool = availability === 'full' || availability === 'cleaning' || availability === 'limited';
  const statusCopy =
    availability === 'available'
      ? 'No sign-up or uploads needed. Opens the balloon reveal.'
      : availability === 'checking'
        ? 'Checking for an open sample…'
        : availability === 'full'
          ? 'All sample spaces are in use. Reopen your visit in this browser or watch the example.'
          : availability === 'cleaning'
            ? 'We’re clearing a sample space. Reopen your visit in this browser or watch the example.'
            : availability === 'limited'
              ? 'New visits are paused. Reopen your visit in this browser or watch the example.'
              : 'The sample is temporarily unavailable.';

  const startButton = (
    <button
      type="button"
      className="cs-button ts-button"
      disabled={!available}
      aria-describedby="demo-sample-status"
      onClick={onStart}
    >
      Try Countershot <Icon name="arrow" />
    </button>
  );

  return (
    <div className="demo-front">
      <div className="demo-cover">
        <div className="demo-cover-art" aria-hidden="true">
          <div className="demo-jump-shot">
            <img src="/entry-media/jump.webp" fetchPriority="high" alt="" />
          </div>
          <div className="demo-reaction-shot">
            <img src="/entry-media/reaction.webp" alt="" />
            <OtherAngle />
          </div>
        </div>

        <div className="demo-opening" id="demo-opening-shot" tabIndex={-1}>
          <header className="cs-header">
            <a href="#demo-opening-shot" aria-label="Countershot">
              <Wordmark />
            </a>
            <nav aria-label="About this sample">
              <a href="#how">How it works</a>
              <a href="#inside">Inside the sample</a>
            </nav>
            {accountOrigin && (
              <div>
                <a href={accountOrigin + '/login'} className="demo-signin" rel="noreferrer" referrerPolicy="no-referrer">
                  Sign in
                </a>
                <a
                  className="cs-button demo-account-link"
                  href={accountOrigin + '/signup'}
                  rel="noreferrer"
                  referrerPolicy="no-referrer"
                >
                  Create account
                </a>
              </div>
            )}
          </header>

          <div className="demo-cover-copy">
            <h1>
              See what
              <br />
              you{' '}
              <span>
                missed.
                <Underline />
              </span>
            </h1>
            <p>
              Mark a moment. Countershot checks new videos for matching sound while you’re away. Watch both angles in
              sync.
            </p>
            <div className="demo-cover-actions">
              {startButton}
              {accountOrigin ? (
                <a
                  className="demo-example-link"
                  href={accountOrigin + '/#example'}
                  rel="noreferrer"
                  referrerPolicy="no-referrer"
                >
                  <Icon name="play" /> Watch example
                </a>
              ) : (
                <a className="demo-example-link" href="#how">
                  <Icon name="play" /> See the balloon pair
                </a>
              )}
            </div>
            <div className="demo-sample-note" id="demo-sample-status" role="status" aria-atomic="true">
              {statusCopy}
              {!available && availability !== 'checking' && (
                <>
                  {' '}
                  <button type="button" onClick={onRetry}>
                    Check again
                  </button>
                </>
              )}
            </div>
          </div>

          <button type="button" className="demo-explore" onClick={() => jumpTo(splitSection.current)}>
            <Icon name="arrow" /> Scroll to explore
          </button>
        </div>

        <section ref={splitSection} tabIndex={-1} className="demo-both-sides" aria-labelledby="demo-split-title">
          <div className="demo-still-pair" aria-hidden="true">
            <img src="/entry-media/jump.webp" loading="lazy" alt="" />
            <img src="/entry-media/reaction.webp" loading="lazy" alt="" />
          </div>
          <h2 id="demo-split-title">
            You filmed the jump.
            <br />
            Who filmed your face?
          </h2>
          <p>That laugh behind the camera could be in a friend’s video.</p>
        </section>
      </div>

      <main>
        <section className="demo-countdown" id="how" aria-labelledby="demo-countdown-title">
          <figure>
            <div className="demo-film-pair">
              <div>
                <img
                  src="/entry-media/parents.webp"
                  loading="lazy"
                  alt="The parents standing beside a gold balloon before the pop."
                />
                <span>The parents</span>
              </div>
              <div>
                <img
                  src="/entry-media/family.webp"
                  loading="lazy"
                  alt="The family watching from across the room holding phones."
                />
                <span>The family</span>
              </div>
            </div>
          </figure>
          <div className="demo-chapters">
            <div>
              <h2 id="demo-countdown-title">“Five! Four!”</h2>
              <p>Alex filmed the parents and missed the family’s reaction across the room.</p>
            </div>
            <div>
              <h3>Same sound, one clock.</h3>
              <p>The pop lines up both recordings, even if one phone started late.</p>
            </div>
            <div>
              <h3>Start with the reveal.</h3>
              <p>
                Move the mark, choose whether to allow planning, and play both cameras with one soundtrack.
              </p>
              {available ? (
                <button ref={sample} type="button" className="cs-button ts-button" onClick={onStart}>
                  Open Alex’s sample <Icon name="arrow" />
                </button>
              ) : accountOrigin ? (
                <a
                  className="cs-button ts-button"
                  href={accountOrigin + '/#example'}
                  rel="noreferrer"
                  referrerPolicy="no-referrer"
                >
                  <Icon name="play" /> Watch example
                </a>
              ) : null}
            </div>
          </div>
        </section>

        <section className="demo-scope" id="inside" aria-labelledby="demo-scope-title">
          <h2 id="demo-scope-title">Two moments in one visit.</h2>
          <div className="demo-scope-grid">
            <div>
              <h3>The balloon reveal</h3>
              <p>
                Play the real countdown, mark the pop, and search Alex’s library for the family’s camera. Try{' '}
                <strong>After the pop</strong> to see ambiguous sound stay blocked instead of forcing a match.
              </p>
            </div>
            <div>
              <h3>The wedding wish</h3>
              <p>
                Alex’s wish is ready. As Jo, add <strong>Before the countdown</strong> first, then{' '}
                <strong>Garden camera</strong>. You can close the tab while the search runs. Come back to choose
                which seconds Alex can watch.
              </p>
            </div>
          </div>
          <p className="demo-scope-note">
            <Icon name="lock" />
            <span>
              Shared public sample. You play both Alex and Jo in your own visit for up to one hour.
              No personal agents are created.
            </span>
          </p>
        </section>

        <section className="demo-your-call" aria-labelledby="demo-privacy-title">
          <Icon name="lock" />
          <h2 id="demo-privacy-title">Your library stays yours.</h2>
          <p>
            This sample needs no account or upload and clears on reset or expiry. In your own account,
            originals stay private. You choose each clip and who can watch it.
          </p>
          {accountOrigin && (
            <div className="demo-privacy-actions">
              <a
                className="demo-privacy-link"
                href={accountOrigin + '/signup'}
                rel="noreferrer"
                referrerPolicy="no-referrer"
              >
                Create account
              </a>
              <a
                className="demo-privacy-link"
                href={accountOrigin + '/login'}
                rel="noreferrer"
                referrerPolicy="no-referrer"
              >
                Sign in
              </a>
            </div>
          )}
          {busyPool && (
            <p className="demo-scope-sub">Already started a visit in this browser? Wait a moment or check again above.</p>
          )}
        </section>

        <section className="demo-last-shot" aria-labelledby="demo-closing-title">
          <img className="demo-splash" src="/entry-media/splash.webp" loading="lazy" alt="" aria-hidden="true" />
          <h2 id="demo-closing-title">What did you miss?</h2>
          {available ? (
            <button type="button" className="cs-button ts-button" onClick={onStart}>
              Try Countershot <Icon name="arrow" />
            </button>
          ) : (
            <button
              type="button"
              className="cs-button ts-button demo-back-top"
              onClick={() => jumpTo(document.getElementById('demo-opening-shot'))}
            >
              Back to the start <Icon name="arrow" />
            </button>
          )}
        </section>
      </main>

      <footer className="demo-front-footer">
        <span>Shared sample · Simulated Alex and Jo roles</span>
        <nav aria-label="Countershot links">
          <a href="#how">How it works</a>
          <a href="#inside">Inside the sample</a>
          {accountOrigin && (
            <>
              <a href={accountOrigin} rel="noreferrer" referrerPolicy="no-referrer">
                Countershot
              </a>
              <a href={accountOrigin + '/#privacy'} rel="noreferrer" referrerPolicy="no-referrer">
                Privacy
              </a>
              <a href={accountOrigin + '/#questions'} rel="noreferrer" referrerPolicy="no-referrer">
                Before you start
              </a>
            </>
          )}
        </nav>
      </footer>
    </div>
  );
}
