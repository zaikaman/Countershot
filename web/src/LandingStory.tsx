import { useRef, type ReactNode } from 'react';
import { Icon } from './Identity';
import jump from './photos/jump.webp';
import reaction from './photos/reaction.webp';
import parents from './photos/parents.webp';
import family from './photos/family.webp';
import { photos } from './photos';
import './landing.css';

function jumpTo(section: HTMLElement | null) {
  section?.focus({ preventScroll: true });
  section?.scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
}

function OtherAngle() {
  return (
    <svg aria-hidden="true" className="angle-note" viewBox="0 0 182 90" fill="none"
      stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      {/* Hand lettering, “Their view” */}
      <g transform="translate(3 19) rotate(-7) skewX(-12)">
        <path d="M1 6Q14 3 26 5M14 7Q11 24 12 30M22 29Q24 -1 27 1Q30 4 23 24Q34 7 33 23T41 22M40 22C53 20 50 10 43 16C35 25 43 35 55 20M56 15Q50 39 63 20M58 8l.3 -.5M64 15l-1 12Q67 13 74 15"/>
        <path d="M88 15Q92 41 100 14M106 15Q101 38 113 20M108 8l.3 -.5M113 22C124 21 124 11 117 16C107 26 117 34 129 19M130 14Q129 40 139 17Q142 37 151 14Q150 21 158 17"/>
      </g>
      <path d="M76 58C90 78 125 85 137 69C148 54 124 50 129 66C134 81 164 69 178 51M161 56Q174 53 179 49L177 67"/>
    </svg>
  );
}

export function Cover({ children }: { children: ReactNode }) {
  const end = useRef<HTMLElement>(null);
  return (
    <div className="cover">
      <div className="cover-art" aria-hidden="true">
        <div className="jump-shot"><img src={jump} fetchPriority="high" alt="" /></div>
        <div className="reaction-shot">
          <img src={reaction} alt="" />
          <OtherAngle />
        </div>
      </div>
      <div className="opening" id="opening-shot" tabIndex={-1}>
        {children}
        <button className="explore" onClick={() => jumpTo(end.current)}>
          <Icon name="arrow" /> Scroll to explore
        </button>
      </div>
      <section ref={end} tabIndex={-1} className="both-sides">
        <div className="still-pair" aria-hidden="true">
          <img src={jump} alt="" /><img src={reaction} alt="" />
        </div>
        <h2>You filmed the jump.<br />Who filmed your face?</h2>
        <p>That laugh behind the camera could be in a friend’s video.</p>
      </section>
    </div>
  );
}

export function Story() {
  return (
    <>
      <div className="countdown">
        <figure>
          <div className="film-pair">
            <div>
              <img src={parents} loading="lazy" alt="The parents stand by a gold balloon." />
              <span>The parents <time dateTime="PT13.5S">00:13.5</time></span>
            </div>
            <div>
              <img src={family} loading="lazy" alt="The family watches from across the room." />
              <span>The family <time dateTime="PT11.5S">00:11.5</time></span>
            </div>
          </div>
        </figure>
        <div className="chapters">
          <section>
            <h2>“Five! Four!”</h2>
            <p>Someone started the countdown early. Pause on those words and ask for the view across the room.</p>
          </section>
          <section>
            <h2>Two seconds apart.</h2>
            <p>The phones started recording at different times. Countershot uses the sound they share to line up the same shout.</p>
          </section>
          <section>
            <h2>Just eight seconds.</h2>
            <p>The other person can shorten the clip or decline. Once they approve it, you can play both angles with one soundtrack.</p>
            <a className="cs-button ts-button" href="#example"><Icon name="play" /> Watch example</a>
          </section>
        </div>
      </div>
      <section className="late-shot">
        <div>
          <h2>Still waiting for the other angle?</h2>
          <p>Save a wish for the moment. Countershot can check again when your friend adds a recording, even while you’re away.</p>
          <a href="#how">How it works</a>
        </div>
        <div className="late-prints" aria-hidden="true">
          {[0, 5, 3].map(i => <img key={i} src={photos[i]} loading="lazy" alt="" />)}
        </div>
      </section>
      <section className="your-call">
        <Icon name="lock" />
        <h2>Your library stays yours.</h2>
        <p>You decide which videos a friend can ask about. Comparing sound never gives them access to the original.</p>
        <a href="#privacy">How sharing works</a>
      </section>
      <section className="last-shot">
        <h2>What did you miss?</h2>
        <button className="cs-button ts-button" onClick={() => jumpTo(document.getElementById('opening-shot'))}>
          Back to the start <Icon name="arrow" />
        </button>
      </section>
    </>
  );
}
