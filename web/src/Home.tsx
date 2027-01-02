import type { SoloMatch, SoloState, SoloWish } from '@shared/solo';
import type { RecordedPlan } from './AgentPlan';
import { Icon } from './Identity';
import type { RecordingItem } from './Library';
import { mediaPath } from './useEvents';
import { spriteStatus, type Sprite } from './workspace';
import './home.css';

export type HomeActivity = {
  sprite?: Sprite | undefined;
  libraryStatus: 'loading' | 'failed' | 'ready';
  sampleAgent?: (state: SoloState | null) => React.ReactNode;
  empty?: React.ReactNode;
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

function NextStep({ state, recordings, open }: Pick<Props, 'recordings' | 'open'> & { state: SoloState }) {
  const video = recordings.find(item => !item.visualOnly) ?? recordings[0]!;
  const sound = recordings.filter(item => !item.visualOnly).length;
  const needsSecond = state.enabled && sound === 1 && state.status !== 'indexing';
  const [title, copy, action] = !sound
    ? ['Your video is ready to watch', 'Matching uses sound. Add two recordings with audio to compare angles.', 'Watch recording']
    : !state.enabled
      ? ['Find another angle', 'Search your videos by sound. Only you see the matches.', 'Open Discoveries']
      : state.status === 'indexing'
        ? ['Checking your videos', 'Matching moments will appear here.', 'Open Discoveries']
        : needsSecond
          ? ['Have a second angle?', 'Add a recording with the same sound.', 'Add another video']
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

export function AgentPanel({ title, action, children, footer }: {
  title: string;
  action: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="home-agent" aria-labelledby="agent-heading">
      <div className="row-title">
        <h2 id="agent-heading"><Icon name="discover" />{title}</h2>
        {action}
      </div>
      <div role="status">{children}</div>
      {footer}
    </section>
  );
}

function AgentSummary({ sprite, showDiscoveries }: { sprite: Sprite; showDiscoveries: boolean }) {
  const { state, checked, verified, failed } = sprite;
  if (state === 'waiting' || state === 'available' || (!sprite.held && (state === 'expired' || state === 'removed'))) return null;
  const ready = state === 'active' && !failed;
  return (
    <AgentPanel title="Your Countershot agent" action={<a href="#account">Manage agent</a>}
      footer={showDiscoveries && <a className="next-link" href="#discoveries">View discoveries</a>}>
        <p>
          <strong>{spriteStatus(sprite, 'Your private Fly Sprite is ready')}.</strong>{' '}
          {ready ? 'Your agent can check videos and saved wishes while Countershot is closed.'
            : state === 'provisioning' ? 'We’re connecting your private Fly Sprite to your library.'
            : state === 'failed' || (state === 'active' && failed) ? 'Choose “Manage agent” to try again.'
            : 'Automatic checks are off.'}
        </p>
        {(ready || verified > 0) && (
          <div className="cs-metadata">
            <span>{verified ? verified.toLocaleString() + (verified === 1 ? ' verified comparison' : ' verified comparisons') : 'No verified comparisons yet'}</span>
            {checked > 0 && <span>Last verified comparison <time dateTime={new Date(checked).toISOString()}>
              {new Date(checked).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
            </time></span>}
          </div>
        )}
    </AgentPanel>
  );
}

export function Home({ state, sprite, recordings, empty, sampleAgent, reviews, replies, eventReviews, watch, open, libraryStatus }: Props) {
  const items = new Map(recordings.map(item => [item.versionId, item]));
  const ordered = [...recordings].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const recent = ordered.slice(0, 6);
  const latest = state && latestMatch(state, items);
  const waiting = state?.wishes.filter(wish => wish.status === 'waiting') ?? [];
  const paused = state?.status === 'collection' || state?.status === 'interrupted';
  const needsInput = state?.wishes.some(wish => wish.status === 'needs_plan' || wish.status === 'needs_input');
  return (
    <div className="home-feed">
      {sprite && <AgentSummary sprite={sprite} showDiscoveries={!!recent.length && (!latest || !!latest.wish)} />}
      {sampleAgent?.(state)}
      {latest && (
        <section aria-labelledby="home-found">
          <div className="row-title">
            <h2 id="home-found">{latest.wish ? 'Your wish came through' : sampleAgent ? 'Automatic discovery' : 'Latest discovery'}</h2>
            {latest.wish ? <a href="#wishes">All wishes</a> : <a href="#discoveries">{sprite?.state === 'active' ? 'View discoveries' : 'All discoveries'}</a>}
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
                <strong>{latest.wish?.question || (sampleAgent && !latest.wish ? 'Who started counting early?' : 'Two cameras, one moment')}</strong>
                <small className="cs-metadata"><time dateTime={latest.match.foundAt}>Found {date(latest.match.foundAt)}</time><span>{clock(latest.match.endMs - latest.match.startMs)} overlap</span></small>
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
            ? <a href="#recordings"><Icon name="folder" />Resume search from Box settings in Library<Icon name="arrow" /></a>
            : <a href="#discoveries"><Icon name="reset" />Retry the interrupted check in Discoveries<Icon name="arrow" /></a>)}
          {needsInput && <a href="#wishes"><Icon name="clock" />Review paused wishes<Icon name="arrow" /></a>}
          {!!replies && <a href="#inbox"><Icon name="play" />{replies === 1 ? 'Watch a shared moment' : 'Watch ' + replies + ' shared moments'}<Icon name="arrow" /></a>}
        </section>
      )}
      {!!waiting.length && (
        <section className="home-list">
          <div className="row-title">
            <h2>{paused || state?.agentHeld ? 'Waiting wishes' : 'Still looking'}</h2>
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
        recent.length ? !state.agentHeld && <NextStep state={state} recordings={ordered} open={open} /> : empty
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
