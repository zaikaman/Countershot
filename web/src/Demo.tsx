import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { ClientApiError, CountershotClient, type RequestOptions } from './client';
import { WorkspaceLink, WorkspaceNav } from './WorkspaceNav';
import { Icon, Wordmark } from './Identity';
import { People } from './workspace';
import type { RecordingItem } from './Library';
import type { CaptionCue } from './Captions';
import { Solo, type SampleMoment } from './Solo';
import { resumeVersion } from './discovery-position';
import { Events } from './Events';
import { useEvents } from './useEvents';
import './moments.css';
import { RequestMoment, type PlaybackPosition } from './RequestMoment';
import { WishStatus, type WishSummary } from './WishStatus';
import { ReviewInbox } from './ReviewInbox';
import { SharedViews } from './SharedViews';
import './demo.css';

interface Sample {
  checks: Check[];
  searches?: number;
  initial?: { id: string; at: number };
  prepared: { id: string; created: number };
  live: boolean;
  accountOrigin?: string;
  role: 'a' | 'b';
  csrf: string;
  revision: number;
  expiry: number;
  pairAlias: string;
  attribution: string;
  staging: string;
  catalog: { feature?: SampleMoment; recordings: RecordingItem[]; tracks: Record<string, CaptionCue[]> };
  event: (RecordingItem & { cues: CaptionCue[] })[];
  choices: { id: string; label: string; preview: string }[];
}
interface Check {
  choice?: string;
  uncertain?: number;
  attempt: number;
  queued: string;
  started: string | null;
  arrived: string | null;
  checked: string | null;
  retry: string | null;
  status: string;
  outcome: string;
}
const pages = [
  ['home', 'Home', 'home'],
  ['discoveries', 'Discoveries', 'discover'],
  ['recordings', 'Library', 'library'],
  ['events', 'Events', 'events'],
  ['wishes', 'Wishes', 'clock'],
  ['inbox', 'Inbox', 'inbox'],
] as const;
const time = (d: string | number) =>
  new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const explain = (e: unknown) =>
  e instanceof ClientApiError
    ? e.message + ' ' + (e.retryAt ? 'Try again around ' + time(e.retryAt) + '.' : e.action)
    : 'Connection interrupted. Check your network and try again.';
const here = () =>
  location.hash.startsWith('#events/')
    ? location.hash.slice(1)
    : (pages.find(([id]) => location.hash === '#' + id)?.[0] ?? 'home');

class DemoClient extends CountershotClient {
  protected override bindReads = true;
  private pending = 0;

  constructor(private readonly writing: (active: boolean) => void) {
    super();
  }

  // Switching roles rotates the visit's CSRF token. Keep it stable until
  // the current owner's edits have settled, even across page navigation.
  override async request<T>(path: string, options: RequestOptions = {}) {
    if (!options.method || options.method === 'GET' || path.endsWith('/playback') || path.startsWith('/api/demo/'))
      return super.request<T>(path, options);
    if (++this.pending === 1) this.writing(true);
    try {
      return await super.request<T>(path, options);
    } finally {
      if (--this.pending === 0) this.writing(false);
    }
  }
}

export function Demo() {
  const [writing, setWriting] = useState(false);
  const client = useMemo(() => new DemoClient(setWriting), []);
  const [entry, setEntry] = useState<Sample | null>(null);
  const [issue, setIssue] = useState('');
  const [waiting, setWaiting] = useState('');
  const [slow, setSlow] = useState(false);
  const once = useRef<Promise<Sample> | null>(null);
  useEffect(() => {
    let active = true;
    let retry: number | undefined;
    let notice: number | undefined;
    let deadline: number | undefined;
    async function open(attempt: number) {
      let expired = false;
      notice = window.setTimeout(() => setSlow(true), 8000);
      deadline = window.setTimeout(() => {
        expired = true;
        client.clearPrivateState();
        setIssue('We didn’t hear back in time. Wait a moment, then try again in this browser.');
      }, 45000);
      try {
        once.current ??= client
          .request<Sample>('/api/demo/start', { method: 'POST', body: {} })
          .then((r) => r.data);
        const data = await once.current;
        if (!active || expired) return;
        client.setCsrfToken(data.csrf);
        setEntry(data);
      } catch (e) {
        if (!active || expired) return;
        // Only a rejected admission during cleanup is safe to repeat. Never
        // retry ambiguous transport failures, a full sample or a spent budget.
        if (e instanceof ClientApiError && e.status === 503 && e.code === 'sample_cleaning' && attempt < 2) {
          setWaiting(e.message + ' We’ll check again automatically.');
          retry = window.setTimeout(() => {
            if (document.hidden) return setIssue(explain(e));
            once.current = null;
            void open(attempt + 1);
          }, attempt ? 12000 : 6000);
        } else if (e instanceof ClientApiError && e.status === 500) {
          setIssue('There was a problem on our end. Try again in a few minutes.');
        } else setIssue(explain(e));
      } finally {
        window.clearTimeout(notice);
        window.clearTimeout(deadline);
      }
    }
    void open(0);
    return () => {
      active = false;
      window.clearTimeout(retry);
      window.clearTimeout(notice);
      window.clearTimeout(deadline);
    };
  }, [client]);
  if (!entry)
    return (
      <main className="demo-wait">
        <Wordmark />
        <div role="status" aria-atomic="true">
          <h1>{issue ? 'We couldn’t open the sample' : 'Opening your private sample…'}</h1>
          {(issue || waiting || slow) && (
            <p>{issue || waiting || 'This is taking longer than usual. Keep this tab open while we wait for a response.'}</p>
          )}
        </div>
        {issue && (
          <>
            <button className="cs-button cs-button--primary" onClick={() => location.reload()}>
              Try again
            </button>
            <ReturnLink />
          </>
        )}
      </main>
    );
  return <Visit data={entry} client={client} writing={writing} />;
}

function ReturnLink({ local }: { local?: string | undefined }) {
  const account = location.hostname.endsWith('.sprites.app') ? 'https://countershot.fly.dev' :
    local && /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(local) ? local : null;
  if (account)
    return <a className="demo-link" href={account} rel="noreferrer">Back to Countershot</a>;
  return history.length > 1 ? (
    <button className="demo-link" onClick={() => history.back()}>Go back</button>
  ) : null;
}

function Visit({ data, client, writing }: { data: Sample; client: CountershotClient; writing: boolean }) {
  const [page, setPage] = useState(here);
  const [issue, setIssue] = useState('');
  const [behind, setBehind] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [closed, setClosed] = useState('');
  const drawing = page === 'events/drawing';
  const eventRoute = page.startsWith('events/') && !drawing;
  const activePage = eventRoute || drawing ? 'events' : page;
  const events = useEvents(client, !closed, eventRoute || ['events', 'inbox', 'wishes'].includes(page));
  const group = events.home?.events.find((e) => e.id === data.prepared.id);
  const workshopPending = group?.reviews.filter((c) => c.state === 'pending').length;
  const workshop = '#events/' + data.prepared.id;
  const [checks, setChecks] = useState<Check[]>(data.checks);
  const [searches, setSearches] = useState(data.searches);
  const [latest, setLatest] = useState<WishSummary | null>(null);
  const [announcement, announce] = useState('');
  const resume = useCallback(() => {
    const id = resumeVersion();
    return id && data.catalog.recordings.find((item) => item.versionId === id);
  }, [data.catalog.recordings]);
  const [selected, choose] = useState(() => resume() || data.catalog.recordings[0]);
  const libraryChoice = useRef<RecordingItem | null>(null);
  const opening = data.catalog.feature;
  const originalAngle = data.catalog.recordings.find((item) => item.versionId === opening?.versionId);
  const [position, setPosition] = useState<PlaybackPosition>({ timeMs: 8000, volume: 1, muted: true });
  const original = useRef<HTMLVideoElement>(null);
  const main = useRef<HTMLElement>(null);
  const ask = data.role === 'a';
  const person = ask ? 'Alex' : 'Jo';
  const other = ask ? 'Jo' : 'Alex';
  const feature = data.event.find((item) => item.perspectiveLabel === 'The first look');
  useEffect(() => {
    const change = () => {
      const saved = libraryChoice.current ?? resume();
      libraryChoice.current = null;
      if (saved) choose(saved);
      setPage(here());
      setConfirm(false);
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, [resume]);
  useEffect(() => {
    let active = true,
      loading = false,
      misses = 0;
    const finish = (message: string) => {
      if (active) {
        setClosed(message);
        client.clearPrivateState();
      }
    };
    const expire = setTimeout(
      () => finish('Your sample session has ended.'),
      Math.max(0, data.expiry - Date.now()),
    );
    client.setSessionLostHandler(() => finish('Your sample session has ended.'));
    async function poll() {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const reply = await client.request<{ checks: Check[]; revision: number; searches?: number }>(
          '/api/demo/status',
          {
            background: true,
          },
        );
        if (active) {
          if (reply.data.revision !== data.revision) return finish('You switched roles in another tab.');
          misses = 0;
          setBehind(false);
          setChecks(reply.data.checks);
          setSearches(reply.data.searches);
        }
      } catch {
        if (active && ++misses >= 2) setBehind(true);
      } finally {
        loading = false;
      }
    }
    const start = setTimeout(poll, 0),
      interval = setInterval(poll, 3500);
    window.addEventListener('online', poll);
    return () => {
      active = false;
      clearTimeout(start);
      clearTimeout(expire);
      clearInterval(interval);
      window.removeEventListener('online', poll);
      client.setSessionLostHandler(null);
    };
  }, [client, data]);
  async function act(action: 'role' | 'reset' | 'add', choice?: string) {
    if (busy || (action === 'role' && writing)) return;
    setBusy(true);
    setIssue('');
    try {
      await client.request('/api/demo/' + action, {
        method: 'POST',
        body: action === 'role' ? { role: ask ? 'b' : 'a' } : action === 'add' ? { choice } : {},
      });
      if (action === 'add') {
        const { data: result } = await client.request<{ checks: Check[] }>('/api/demo/status');
        setChecks(result.checks);
        announce('Recording queued.');
      } else {
        location.hash =
          action === 'reset'
            ? 'home'
            : eventRoute
              ? workshop
              : page === 'inbox'
                ? 'inbox'
                : ask
                  ? 'events/drawing'
                  : 'wishes';
        location.reload();
      }
    } catch (e) {
      setIssue(explain(e));
    } finally {
      setBusy(false);
    }
  }
  if (closed)
    return (
      <main className="demo-wait">
        <Wordmark />
        <h1>{closed}</h1>
        <button className="cs-button cs-button--primary" onClick={() => location.reload()}>
          Open sample
        </button>
        <ReturnLink local={data.accountOrigin} />
      </main>
    );
  const switcher = (
    <button className="cs-button cs-button--secondary" disabled={busy || writing} aria-busy={writing} onClick={() => void act('role')}>
      <Icon name="swap" />
      Switch to {other}
    </button>
  );
  const timeline = checks.length > 0 && (
    <details className="demo-history">
      <summary>How the search is going</summary>
      {checks.map((c, i) => (
        <div key={i}>
          <p>{data.choices.find((choice) => choice.id === c.choice)?.label ?? 'Recording'} · Queued {time(c.queued)}</p>
          {c.started && <p>New recording check started {time(c.started)}</p>}
          {!ask && c.arrived && <p>{data.live ? 'Box file verified' : 'Test file verified'} {time(c.arrived)}</p>}
          {c.checked && (
            <p>
              Check finished {time(c.checked)} ·{' '}
              {c.outcome === 'review'
                ? 'Matching sound sent for private review'
                : c.uncertain ? 'Several timings fit. Still looking.'
                : c.outcome === 'waiting'
                  ? 'Still looking'
                  : 'No open wish'}
            </p>
          )}
          {c.retry && c.attempt > 0 && <p>Check interrupted. Retry due {time(c.retry)}</p>}
          {c.status === 'paused' && <p>Check paused. Jo can retry.</p>}
        </div>
      ))}
    </details>
  );
  const arrivals = (
    <section className="demo-arrivals">
      <h1>Jo’s recordings</h1>
      {data.choices.length ? (
        <p>
          {!data.live && 'This test uses simulated storage and search providers. '}Add a take to the private Box folder. Only you can preview it. Alex sees the seconds you approve.
        </p>
      ) : (
        <p>Adding recordings is paused for this private test. You can still review existing requests.</p>
      )}
      {data.choices.map((c) => {
        const job = checks.find((j) => j.choice === c.id);
        return (
          <article className="solo-line" key={c.id}>
            <video
              src={'/api/demo/choice/' + c.preview + '#t=3'}
              playsInline
              muted
              preload="metadata"
              aria-hidden="true"
            />
            <div>
              <h2>{c.label}</h2>
              {job && (
                <p role="status">
                  {job.status === 'completed'
                    ? job.outcome === 'review'
                      ? 'Sent to your inbox for review.'
                      : job.outcome === 'waiting'
                        ? 'No clear match yet.'
                        : 'Added to Box.'
                    : job.status === 'paused'
                      ? 'The check was interrupted.'
                      : job.retry && job.attempt > 0
                        ? 'Check interrupted. Retry due ' + time(job.retry)
                      : job.arrived
                        ? 'Checking the sound…'
                        : job.started
                          ? 'Verifying the file in Box…'
                          : 'Waiting to check this recording…'}
                </p>
              )}
            </div>
            {!job || job.status === 'paused' ? (
              <button
                className="cs-button cs-button--primary"
                disabled={busy}
                onClick={() => void act('add', c.id)}
              >
                {job ? 'Retry' : 'Add to Box'}
              </button>
            ) : job.outcome === 'review' ? (
              <a className="cs-button cs-button--primary" href="#inbox">
                Open inbox
              </a>
            ) : null}
          </article>
        );
      })}
      {timeline}
    </section>
  );
  const request = feature && (
    <RequestMoment
      client={client}
      videoRef={original}
      pairActive
      pairAlias={data.pairAlias}
      recording={feature}
      initialQuestion="Did he kiss her hand?"
      initialPosition={position}
      cues={feature.cues}
      onAnnounce={announce}
      onWishCreated={(wish) => {
        setLatest(wish);
        location.hash = 'wishes';
      }}
    />
  );
  const wishes = ask && (
    <WishStatus
      initial={data.initial}
      client={client}
      sessionEnd={data.expiry}
      recordings={data.event}
      tracks={Object.fromEntries(data.event.map((r) => [r.versionId, r.cues]))}
      original={original}
      latestWish={latest}
      onAnnounce={announce}
      onReturn={(_, pos) => {
        setPosition(pos);
        location.hash = 'events/drawing';
      }}
    />
  );
  return (
    <People value={{ a: 'Alex', b: 'Jo', local: true, searches }}>
      <div className="desk owner demo">
        <WorkspaceNav page={activePage} footer={<small>Sample ends at {time(data.expiry)}</small>}>
          {' '}
          {pages.map(([id, title, icon]) => (
            <WorkspaceLink key={id} id={id} title={title} icon={icon} active={activePage === id}
              count={id === 'inbox' ? workshopPending : id === 'recordings' ? data.catalog.recordings.length : undefined} />
          ))}
        </WorkspaceNav>
        <main tabIndex={-1} ref={main}>
          <div className="demo-bar">
            <span>{data.live ? 'Sample' : 'Local test'} · {person}</span>
            {switcher}
            <button className="cs-quiet" onClick={() => setConfirm(!confirm)} aria-label="Reset sample"
              aria-expanded={confirm} aria-controls={confirm ? 'demo-reset' : undefined}>
              <Icon name="reset" />
            </button>
          </div>
          {confirm && (
            <div className="cs-alert demo-reset" id="demo-reset" role="group" aria-labelledby="demo-reset-warning">
              <p id="demo-reset-warning">
                End this visit and clear both roles? You’ll lose your wishes and decisions. A new visit
                depends on available space and searches.
              </p>
              <button disabled={busy} className="cs-quiet" onClick={() => setConfirm(false)}>
                Keep going
              </button>
              <button disabled={busy} className="cs-quiet" onClick={() => void act('reset')}>
                Reset sample
              </button>
            </div>
          )}
          <div role="status" className="cs-sr-only">
            {announcement}
          </div>
          {behind && !issue && (
            <p role="status" className="cs-muted demo-delay">Updates are delayed. We’ll keep checking.</p>
          )}
          {issue && (
            <p className="cs-alert" role="alert">
              {issue}{' '}
              <button className="cs-quiet" onClick={() => location.reload()}>
                Reload
              </button>
            </p>
          )}
          {eventRoute &&
            (page.split('/')[1] === data.prepared.id ? (
              <Events
                key={page}
                sample={data.prepared}
                route={page}
                feed={events}
                client={client}
                {...data.catalog}
              />
            ) : (
              <a href="#events">Return to events</a>
            ))}
          {page === 'events' && (
            <section className="events">
              <header className="dash-head">
                <h1>Events</h1>
              </header>
              <a className="ev-row" href="#events/drawing">
                {feature ? (
                  <video
                    muted
                    playsInline
                    preload="metadata"
                    aria-hidden="true"
                    src={
                      '/api/recordings/' +
                      feature.recordingId +
                      '/media?version=' +
                      feature.versionId +
                      '#t=8'
                    }
                  />
                ) : (
                  <span className="ev-avatar">
                    <Icon name="camera" />
                  </span>
                )}
                <span>
                  <strong>The first look</strong>
                  <small>
                    {ask ? 'Look for a second camera in Jo’s Box folder' : 'Choose a recording to add to Box'}
                  </small>
                </span>
                <Icon name="arrow" />
              </a>
              <a className="ev-row" href={workshop}>
                <span className="ev-avatar">
                  <Icon name="events" />
                </span>
                <span>
                  <strong>The family party</strong>
                  <small>Prepared sample · Alex and Jo · {time(data.prepared.created)}</small>
                </span>
                <Icon name="arrow" />
              </a>
            </section>
          )}
          {drawing && (
            <a href="#events" className="ev-back">
              <Icon name="back" />
              All events
            </a>
          )}
          {(page === 'wishes' || page === 'inbox') && (
            <h1 className="demo-page-title">{page === 'wishes' ? 'Wishes' : 'Inbox'}</h1>
          )}
          {(events.failure || events.error) &&
            !eventRoute &&
            ['wishes', 'events', 'inbox'].includes(page) && (
              <p role="alert">
                {events.failure || events.error}{' '}
                <button
                  className="cs-quiet"
                  onClick={() => {
                    events.clear();
                    events.retry();
                  }}
                >
                  Refresh events
                </button>
              </p>
            )}
          {page === 'wishes' && ask && (
            <section className="demo-event">
              {wishes}
              {timeline}
            </section>
          )}
          {page === 'wishes' && group && group.wishes.length > 0 && (
            <section className="demo-event">
              <h2>Party searches</h2>
              {group.wishes.map((w) => (
                <a className="ev-row" key={w.id} href={workshop}>
                  <span>
                    <strong>{w.question || 'A party moment'}</strong>
                    <small>
                      {w.status === 'shared'
                        ? 'Watch shared angles'
                        : w.status === 'waiting'
                          ? 'Watching for new recordings'
                          : w.history.at(-1)?.message}
                    </small>
                  </span>
                  <Icon name="arrow" />
                </a>
              ))}
            </section>
          )}
          {page === 'inbox' && group && (
            <section className="demo-event workshop-queue">
              <h2>Family party</h2>
              <p className="cs-hint">Prepared sample event · Alex and Jo</p>
              {group.reviews.map((c) => {
                const v = data.catalog.recordings.find((r) => r.recordingId === c.recordingId);
                return (
                  <a key={c.id} className="ev-row" href={workshop + '/review/' + c.id}>
                    {v && (
                      <video
                        muted
                        playsInline
                        aria-hidden="true"
                        preload="metadata"
                        src={
                          '/api/recordings/' +
                          v.recordingId +
                          '/media?version=' +
                          v.versionId +
                          '#t=' +
                          c.instantMs / 1000
                        }
                      />
                    )}
                    <span>
                      <strong>
                        {c.original
                          ? 'Your angle'
                          : c.origin === 'discovery'
                            ? 'Automatic discovery'
                            : c.requester!.name + '’s moment'}
                      </strong>
                      <small>
                        {c.state === 'pending' ? 'Review your clip' : 'Manage shared clip'} ·{' '}
                        {time(c.created)}
                      </small>
                    </span>
                    <Icon name="arrow" />
                  </a>
                );
              })}
              {!group.reviews.length && !group.moments.length && (
                <p className="cs-hint" role="status">
                  {ask
                    ? 'Switch to Jo to check the other camera’s inbox.'
                    : group.sampleCheck === 'searching'
                      ? 'Checking the party recordings…'
                      : group.sampleCheck === 'interrupted'
                        ? 'The party check was interrupted. Switch to Alex to try again.'
                        : 'You’re up to date.'}
                </p>
              )}
              <a className="demo-link" href={workshop}>
                {group.moments.length ? 'View shared moments' : 'Open family party'} <Icon name="arrow" />
              </a>
            </section>
          )}
          {page === 'home' && ask && opening && originalAngle && (
            <>
              <Solo prepared {...data.catalog} feature={opening} selected={originalAngle} choose={choose}
                client={client} page="home" name={person} inbox={0} />
              <div className="sample-shortcuts">
                <a href="#wishes"><Icon name="clock" /> Open the wedding wish</a>
                <a href="#events/drawing"><Icon name="events" /> Find the wedding camera</a>
              </div>
            </>
          )}
          {((page === 'home' && !ask) || drawing) &&
            (ask ? (
              <>
                <h1>The first look</h1>
                <p className="demo-intro">He turns away from this camera. Mark the moment to look for another view.</p>
                {request}
                <a className="demo-link" href="#discoveries">
                    Search your own library <Icon name="arrow" />
                </a>
              </>
            ) : (
              arrivals
            ))}
          {page === 'recordings' && (
            <>
              <h1>{person}’s library</h1>
              <div className="demo-grid">
                {data.catalog.recordings.map((rec) => (
                  <button
                    key={rec.versionId}
                    onClick={() => {
                      libraryChoice.current = rec;
                      location.hash = 'discoveries';
                    }}
                  >
                    <video
                      muted
                      playsInline
                      preload="metadata"
                      src={'/api/recordings/' + rec.recordingId + '/media?version=' + rec.versionId + '#t=3'}
                    />
                    <span>{rec.perspectiveLabel}</span>
                    <small>{Math.round(rec.durationMs / 1000)} s</small>
                  </button>
                ))}
              </div>
            </>
          )}
          {(page === 'discoveries' || page === 'wishes') && (
            <>
              <Solo
                prepared
                recordings={data.catalog.recordings}
                tracks={data.catalog.tracks}
                selected={selected}
                choose={choose}
                client={client}
                page={page}
                name={person}
                inbox={0}
              />
            </>
          )}
          {page === 'inbox' &&
            (ask ? (
              wishes
            ) : (
              <>
                <ReviewInbox client={client} active sampleEvent onAnnounce={announce} />
                <SharedViews client={client} announce={announce} />
              </>
            ))}
          <footer>
            <ReturnLink local={data.accountOrigin} />
            <details>
              <summary>Footage &amp; credits</summary>
              <p>Baby Vazquez Gender Reveal · The Raging Yoni-Hawk ·{' '}
                <a href="https://www.youtube.com/watch?v=fi6G7q2lTP0" rel="noreferrer" target="_blank">Parents camera</a> ·{' '}
                <a href="https://www.youtube.com/watch?v=r5eKwq94piI" rel="noreferrer" target="_blank">Family camera</a>
              </p>
              <p>First Look · Xuanami ·{' '}
                <a href="https://www.youtube.com/watch?v=fNvoJVP3lb4" rel="noreferrer" target="_blank">First camera</a> ·{' '}
                <a href="https://www.youtube.com/watch?v=viaZDZv3dcU" rel="noreferrer" target="_blank">Garden camera</a>
              </p>
              <p>{data.staging} {data.attribution}.</p>
            </details>
            {!data.live && <p>Local test with simulated Box, Pinecone and planning.</p>}
            <p>This sample ends at {time(data.expiry)}.</p>
          </footer>
        </main>
      </div>
    </People>
  );
}
