import type { SoloMatch, SoloState, SoloWish } from '@shared/solo';
import type { RecordedPlan } from './AgentPlan';
import { Icon } from './Identity';
import type { RecordingItem } from './Library';
import { mediaPath } from './useEvents';
import jump from './photos/jump.webp';
import reaction from './photos/reaction.webp';
import './home.css';

export type HomeActivity = {
  libraryStatus: 'loading' | 'failed' | 'ready';
  guest: boolean;
  reviews: number;
  replies: number;
  eventReviews: number;
};

type Props = HomeActivity & {
  state: SoloState | null;
  recordings: RecordingItem[];
  watch: (match: SoloMatch, plan?: RecordedPlan) => void;
  open: (item: RecordingItem) => void;
};

function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function date(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function Frame({ item, ms }: { item: RecordingItem; ms: number }) {
  return (
    <video muted playsInline preload="metadata" aria-hidden="true" src={mediaPath(item) + '#t=' + ms / 1000} />
  );
}

function latestMatch(state: SoloState, items: Map<string, RecordingItem>) {
  if (!state.enabled) return;
  const candidates: { match: SoloMatch; wish?: SoloWish }[] = [];
  for (const wish of state.wishes) {
    if (wish.status === 'found' && wish.match) candidates.push({ match: wish.match, wish });
  }
  for (const match of state.discoveries) candidates.push({ match });
  candidates.sort((a, b) => Date.parse(b.match.foundAt) - Date.parse(a.match.foundAt));
  const latest = candidates.find(({ match }) =>
    items.has(match.sourceVersionId) && items.has(match.targetVersionId));
  if (!latest) return;
  // An automatic scan can finish just after a wish for the same overlap.
  // Keep the owner's mark and plan together, even if the scan reversed the cameras.
  const auto = latest.match;
  const saved = !latest.wish && candidates.find(({ match, wish }) => {
    if (!wish) return false;
    const same = match.sourceVersionId === auto.sourceVersionId && match.targetVersionId === auto.targetVersionId;
    const reversed = match.sourceVersionId === auto.targetVersionId && match.targetVersionId === auto.sourceVersionId;
    const at = same ? match.instantMs : match.instantMs + match.offsetMs;
    return (same || reversed) && at >= auto.startMs && at < auto.endMs;
  });
  const { match, wish } = saved || latest;
  return { match, wish, source: items.get(match.sourceVersionId)!, target: items.get(match.targetVersionId)! };
}

function Start({ guest }: { guest: boolean }) {
  return (
    <>
      <section className="home-start">
        <div>
          <h2>Who caught the reaction?</h2>
          <p>{guest
            ? 'Add your video, then choose what to contribute to your event. You review each clip before sharing.'
            : 'Add videos of the same moment from different cameras. Countershot can line them up by sound so you can watch both sides.'}</p>
          <a className="cs-button" href="#recordings"><Icon name="plus" /> Add my videos</a>
        </div>
        <div className="home-prints" aria-hidden="true">
          <img src={jump} alt="" />
          <img src={reaction} alt="" />
        </div>
      </section>
      <section className="home-list">
        <h2>Filmed with others?</h2>
        <a href="#events">
          <Icon name="events" />
          <span>{guest ? 'View your events' : 'Start or join a private event'}
            <small>Find other angles with people who were there.</small>
          </span>
          <Icon name="arrow" />
        </a>
        {!guest && (
          <a href="#partner">
            <Icon name="partner" />
            <span>Connect with a friend<small>Ask each other for a specific moment.</small></span>
            <Icon name="arrow" />
          </a>
        )}
      </section>
    </>
  );
}

function NextStep({ state, recordings, open }: Pick<Props, 'recordings' | 'open'> & { state: SoloState }) {
  const video = recordings.find(item => !item.visualOnly) ?? recordings[0]!;
  const sound = recordings.filter(item => !item.visualOnly).length;
  const needsSecond = state.enabled && sound === 1 && state.status !== 'indexing';
  const [title, copy, action] = !sound
    ? ['Your video is ready to watch', 'Matching uses sound. Add two recordings with audio to compare angles.', 'Watch recording']
    : !state.enabled
      ? ['Find another angle', 'Choose a moment in your videos and set up private discovery. Only you can see the matches.', 'Open Discoveries']
      : state.status === 'indexing'
        ? ['Checking your videos', 'You can leave this page. Matching moments will appear here when they’re ready.', 'Open Discoveries']
        : needsSecond
          ? ['Have a second angle?', 'Add another video with sound from the same moment. We’ll check for an overlap.', 'Add another video']
          : ['No match yet', 'Try marking a distinct sound, like a laugh or a burst of applause.', 'Find a moment'];
  return (
    <section className="home-next">
      <div className="home-still">
        <Frame item={video} ms={Math.floor(video.durationMs / 2)} />
        <span>{video.perspectiveLabel}</span>
      </div>
      <div>
        <h2>{title}</h2>
        <p>{copy}</p>
        {needsSecond
          ? <a className="cs-button" href="#recordings">{action}</a>
          : <button className="cs-button" onClick={() => open(video)}>{action}</button>}
      </div>
    </section>
  );
}

export function Home({ state, recordings, guest, reviews, replies, eventReviews, watch, open, libraryStatus }: Props) {
  const items = new Map(recordings.map(item => [item.versionId, item]));
  const ordered = [...recordings].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const recent = ordered.slice(0, 6);
  const latest = state && latestMatch(state, items);
  const waiting = state?.wishes.filter(wish => wish.status === 'waiting') ?? [];
  const paused = state?.status === 'collection' || state?.status === 'interrupted';
  const needsInput = state?.wishes.some(wish => wish.status === 'needs_plan' || wish.status === 'needs_input');
  return (
    <div className="home-feed">
      {latest && (
        <section aria-labelledby="home-found">
          <div className="row-title">
            <h2 id="home-found">{latest.wish ? 'Your wish came through' : 'Latest discovery'}</h2>
            {latest.wish ? <a href="#wishes">All wishes</a> : <a href="#discoveries">All discoveries</a>}
          </div>
          <button className="home-pair" onClick={() => watch(latest.match, latest.wish?.plan)}>
            <span className="home-still">
              <Frame item={latest.source} ms={latest.match.instantMs} />
              <span>{latest.source.perspectiveLabel}</span>
            </span>
            <span className="home-still">
              <Frame item={latest.target} ms={latest.match.instantMs + latest.match.offsetMs} />
              <span>{latest.target.perspectiveLabel}</span>
            </span>
            <span className="home-reveal">
              <span>
                <strong>{latest.wish?.question || 'Two cameras, one moment'}</strong>
                <small>Found {date(latest.match.foundAt)} · {clock(latest.match.endMs - latest.match.startMs)} overlap</small>
              </span>
              <span className="cs-button"><Icon name="play" /> Show both sides</span>
            </span>
          </button>
        </section>
      )}
      {(!!reviews || !!eventReviews || !!replies || paused || needsInput) && (
        <section className="home-list">
          <h2>{reviews || eventReviews || paused || needsInput ? 'Needs your attention' : 'Ready to watch'}</h2>
          {!!reviews && <a href="#inbox"><Icon name="inbox" />{reviews === 1 ? 'Review a request' : reviews + ' requests to review'}<Icon name="arrow" /></a>}
          {!!eventReviews && <a href="#events"><Icon name="events" />{eventReviews === 1 ? 'Review an event clip' : eventReviews + ' event clips to review'}<Icon name="arrow" /></a>}
          {paused && (state.status === 'collection'
            ? <a href="#recordings"><Icon name="folder" />Search paused · Check Box in Library<Icon name="arrow" /></a>
            : <a href="#discoveries"><Icon name="reset" />Library check interrupted · Retry in Discoveries<Icon name="arrow" /></a>)}
          {needsInput && <a href="#wishes"><Icon name="clock" />Review paused wishes<Icon name="arrow" /></a>}
          {!!replies && <a href="#inbox"><Icon name="play" />{replies === 1 ? 'Watch a shared moment' : 'Watch ' + replies + ' shared moments'}<Icon name="arrow" /></a>}
        </section>
      )}
      {!!waiting.length && (
        <section className="home-list">
          <div className="row-title">
            <h2>{paused ? 'Waiting wishes' : 'Still looking'}</h2>
            <a href="#wishes">All wishes ({waiting.length})</a>
          </div>
          {waiting.slice(0, 2).map(wish => {
            const item = items.get(wish.sourceVersionId);
            return (
              <a key={wish.id} href="#wishes" className={!latest && item ? 'home-wait' : undefined}>
                {item ? (
                  <span className="home-mark">
                    <Frame item={item} ms={wish.instantMs} />
                    <span>{clock(wish.instantMs)}</span>
                  </span>
                ) : <Icon name="clock" />}
                <span>{wish.question || item?.perspectiveLabel || 'Another angle'}
                  <small>Checked {date(wish.checkedAt)}</small>
                  {state?.nextCheckAt && !paused && <small>Next check due {date(state.nextCheckAt)}</small>}
                </span>
                <Icon name="arrow" />
              </a>
            );
          })}
        </section>
      )}
      {state && libraryStatus === 'loading' && <p role="status">Loading recordings…</p>}
      {libraryStatus === 'failed' && (
        <div className="cs-alert" role="alert">
          Couldn’t load your recordings.{' '}
          <button className="cs-quiet" onClick={() => window.location.reload()}>Reload Home</button>
        </div>
      )}
      {state && libraryStatus === 'ready' && !paused && !latest && !waiting.length && !needsInput && (
        recent.length ? <NextStep state={state} recordings={ordered} open={open} /> : <Start guest={guest} />
      )}
      {!!recent.length && (
        <section aria-labelledby="home-recent">
          <div className="row-title">
            <h2 id="home-recent">Recent recordings</h2>
            <a href="#recordings">Open library</a>
          </div>
          <div className="home-strip">
            {recent.map(item => (
              <button key={item.versionId} onClick={() => open(item)}>
                <span>
                  <Frame item={item} ms={Math.floor(item.durationMs / 2)} />
                  <small>{clock(item.durationMs)}</small>
                </span>
                {item.perspectiveLabel}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
