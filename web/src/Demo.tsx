import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { ClientApiError, CountershotClient, type RequestOptions } from './client';
import { WorkspaceSections, WorkspaceNav } from './WorkspaceNav';
import { Icon, Wordmark } from './Identity';
import { ActivityDialog } from './ActivityDialog';
import { People } from './workspace';
import { AgentPanel, Home } from './Home';
import { Tour } from './Tour';
import { RecordingList } from './RecordingList';
import type { RecordingItem } from './Library';
import type { CaptionCue } from './Captions';
import { Solo, type SampleMoment, type SampleReplay } from './Solo';
import { resumeVersion } from './discovery-position';
import { Events } from './Events';
import { useEvents } from './useEvents';
import './moments.css';
import { RequestMoment, type PlaybackPosition } from './RequestMoment';
import { WishStatus, type WishSummary } from './WishStatus';
import { ReviewInbox } from './ReviewInbox';
import { SharedViews } from './SharedViews';
import { arrivalHeading, type DemoCheck, type DemoProgress } from '@shared/demo-checks';
import type { SoloState } from '@shared/solo';
import './demo.css';

type Progress = DemoProgress | {
  role: 'a'; current: 'preparing'; revision: number; checks: []; searches?: undefined;
};
type Sample = Progress & {
  openingState?: SoloState;
  initial?: { id: string; at: number };
  prepared?: { id: string; created: number };
  live: boolean;
  accountOrigin?: string;
  csrf: string;
  expiry: number;
  pairAlias?: string;
  catalog: {
    feature?: SampleMoment;
    challenge?: { versionId: string; instantMs: number };
    recordings: RecordingItem[];
    tracks: Record<string, CaptionCue[]>;
  };
  event: (RecordingItem & { cues: CaptionCue[] })[];
  choices: { id: string; label: string; preview: string }[];
}

const pages = ['home', 'reveal', 'challenge', 'discoveries', 'recordings', 'events', 'wishes', 'inbox'];
const time = (d: string | number) =>
  new Date(d).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
function arrivalStatus(job: DemoCheck) {
  if (job.status === 'cancelled') return 'Check cancelled.';
  if (job.status === 'failed_permanent') return 'The check could not finish. Open search activity for details.';
  if (job.status === 'paused') return 'Check paused. Jo can retry.';
  if (job.retry && job.attempt > 0) return 'Check interrupted. Retry due ' + time(job.retry);
  if (job.status !== 'completed') {
    if ('arrived' in job && job.arrived) return 'Checking the sound…';
    return job.started ? 'Checking the recording…' : 'Waiting to check this recording…';
  }
  if (job.outcome === 'review')
    return 'Sent for private review' + (job.checked ? ' at ' + time(job.checked) : '') + '.';
  if (job.outcome === 'no_open_wish') return 'No open wish to check.';
  if (job.reason === 'ambiguous') return 'Several timings fit. No clear match yet.';
  if (job.reason === 'no_match') return 'No matching sound found.';
  return 'Check finished. Timing evidence is unavailable.';
}
const explain = (e: unknown) =>
  e instanceof ClientApiError
    ? e.message + ' ' + (e.retryAt ? 'Try again around ' + time(e.retryAt) + '.' : e.action)
    : 'Connection interrupted. Check your network and try again.';
const sampleRoute = () =>
  /^#events\/[\w-]+(?:\/[\w-]+)*$/.test(location.hash)
    ? location.hash.slice(1)
    : pages.find(id => location.hash === '#' + id);
const here = () => sampleRoute() ?? 'home';

class DemoClient extends CountershotClient {
  protected override bindReads = true;
  private pending = 0;
  private rotating = false;
  private changed: ((action: 'rotate' | 'refresh') => void) | null = null;

  setChangeHandler(handler: DemoClient['changed']) {
    this.changed = handler;
  }

  constructor(private readonly writing: (active: boolean) => void) {
    super();
  }

  // Switching roles rotates the visit's CSRF token. Keep it stable until
  // the current owner's edits have settled, even across page navigation.
  override async request<T>(path: string, options: RequestOptions = {}) {
    if (this.rotating) throw new DOMException('Visit changing', 'AbortError');
    const rotate = path === '/api/demo/role' || path === '/api/demo/reset';
    if (rotate) {
      // A read from the previous role can return 401 before the rotation
      // reply arrives. Cancel it before sending the current token once.
      this.rotating = true;
      this.lifetime.abort();
      this.lifetime = new AbortController();
      try {
        const response = await super.request<T>(path, options);
        this.changed?.('rotate');
        return response;
      } finally {
        this.rotating = false;
      }
    }
    if (path === '/api/demo/add') {
      const response = await super.request<T>(path, options);
      this.changed?.('refresh');
      return response;
    }
    if (!options.method || options.method === 'GET' || path.endsWith('/playback') || path.startsWith('/api/demo/'))
      return super.request<T>(path, options);
    if (++this.pending === 1) this.writing(true);
    try {
      const response = await super.request<T>(path, options);
      if (path === '/api/solo/search' || /^\/api\/(grants|wishes)\b|^\/api\/reviews\/[^/]+\/decision$/.test(path))
        this.changed?.('refresh');
      return response;
    } finally {
      if (--this.pending === 0) this.writing(false);
    }
  }
}

export function Demo({
  resumeOnly = false,
  initialAccountOrigin = null,
  onRestart,
}: {
  resumeOnly?: boolean;
  initialAccountOrigin?: string | null;
  onRestart?: () => void;
}) {
  const [rotated, change] = useState<Sample>();
  return (
    <Admission
      key={rotated?.revision ?? 0}
      rotated={rotated}
      reopen={change}
      resumeOnly={resumeOnly}
      initialAccountOrigin={initialAccountOrigin}
      onRestart={onRestart}
    />
  );
}

function Admission({
  rotated,
  reopen,
  resumeOnly,
  initialAccountOrigin,
  onRestart,
}: {
  rotated: Sample | undefined;
  reopen: (next: Sample) => void;
  resumeOnly: boolean;
  initialAccountOrigin: string | null;
  onRestart?: (() => void) | undefined;
}) {
  const [writing, setWriting] = useState(false);
  const client = useMemo(() => {
    const instance = new DemoClient(setWriting);
    if (rotated) instance.setCsrfToken(rotated.csrf);
    return instance;
  }, [rotated]);
  const [entry, setEntry] = useState<Sample | null>(rotated ?? null);
  const [issue, setIssue] = useState('');
  const [waiting, setWaiting] = useState('');
  const [slow, setSlow] = useState(false);
  const once = useRef<Promise<Sample> | null>(null);
  useEffect(() => {
    if (rotated) return;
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
        setEntry(null);
        setIssue('We didn’t hear back in time. Wait a moment, then try again in this browser.');
      }, 45000);
      try {
        if (location.hash && !sampleRoute()) history.replaceState(null, '', location.pathname + location.search);
        window.scrollTo({ top: 0, behavior: 'instant' });
        const body = resumeOnly ? { resume: true } : location.hash ? {} : { opening: true };
        once.current ??= client
          .request<Sample>('/api/demo/start', { method: 'POST', body })
          .then((r) => r.data);
        const data = await once.current;
        if (!active || expired) return;
        client.setCsrfToken(data.csrf);
        setEntry(data);
        if (data.current === 'preparing') {
          const { data: ready } = await client.request<Sample>('/api/demo/session');
          if (!active || expired) return;
          if (ready.revision !== data.revision || ready.role !== data.role || ready.expiry !== data.expiry ||
              ready.csrf !== data.csrf || !ready.prepared) throw Error('Sample changed');
          setEntry(ready);
        }
      } catch (e) {
        if (!active || expired) return;
        // Reset and sibling role changes already own the transition.
        if (e instanceof DOMException && e.name === 'AbortError') return;
        setEntry(null);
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
  }, [client, rotated, resumeOnly]);
  const restart = () => {
    if (onRestart) onRestart();
    else location.reload();
  };
  const fallbackAccount = accountOrigin(initialAccountOrigin ?? undefined);
  if (!entry)
    return (
      <main className="demo-wait">
        <Wordmark />
        <div role="status" aria-atomic="true">
          <h1>{issue ? 'We couldn’t open the sample' : 'Opening the shared sample…'}</h1>
          {(issue || waiting || slow) && (
            <p>{issue || waiting || 'This is taking longer than usual. Keep this tab open.'}</p>
          )}
        </div>
        {issue && (
          <>
            <button className="cs-button cs-button--primary" onClick={restart}>
              Try again
            </button>
            {fallbackAccount && (
              <a className="demo-link" href={fallbackAccount + '/#example'} rel="noreferrer" referrerPolicy="no-referrer">
                Watch example
              </a>
            )}
            <ReturnLink local={initialAccountOrigin ?? undefined} />
          </>
        )}
      </main>
    );
  return <Visit data={entry} client={client} writing={writing} reopen={reopen} onRestart={onRestart} />;
}

function accountOrigin(local?: string) {
  return location.hostname.endsWith('.sprites.app') ? 'https://countershot.fly.dev' :
    local && /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(local) ? local : null;
}

function ReturnLink({ local }: { local?: string | undefined }) {
  const account = accountOrigin(local);
  if (account)
    return <a className="demo-link" href={account} rel="noreferrer">Back to Countershot</a>;
  return history.length > 1 ? (
    <button className="demo-link" onClick={() => history.back()}>Go back</button>
  ) : null;
}

// Only the presentation preference for this visit belongs in browser storage.
function useContinuation(data: Sample) {
  const visit = data.prepared?.created + '/' + data.expiry;
  const key = 'countershot.sample.continuation';
  const [state, setState] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved === visit + '/dismissed') return 'dismissed';
      if (saved === visit + '/seen') return 'seen';
    } catch { /* Storage is optional. */ }
    return 'new';
  });
  const remember = useCallback((value: 'seen' | 'dismissed') => {
    setState(value);
    try {
      localStorage.setItem(key, visit + '/' + value);
    } catch { /* Keep the choice in this page. */ }
  }, [visit]);
  const viewed = useCallback(() => {
    if (state === 'new') remember('seen');
  }, [remember, state]);
  return { state, viewed, dismiss: () => remember('dismissed') };
}

function NextMemory({ recording, dismiss }: {
  recording: RecordingItem;
  dismiss: () => void;
}) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    // On return from the player, keep replay and the new action together.
    if (section.current?.parentElement?.classList.contains('sample-moment'))
      section.current.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <section ref={section} className="next-memory" aria-label="Alex’s agent">
      <video muted playsInline preload="metadata" aria-hidden="true"
        src={`/api/recordings/${recording.recordingId}/media?version=${recording.versionId}#t=7.1`} />
      <div>
        <h2>What else did the cameras catch?</h2>
        <p>See what the agent checks on its own.</p>
      </div>
      <a className="cs-button" href="#home">Meet Alex’s agent</a>
      <button aria-label="Dismiss agent suggestion" onClick={(event) => {
        const dialog = event.currentTarget.closest('dialog');
        const target = dialog?.querySelector<HTMLButtonElement>('.cs-transport-row button')
          ?? document.querySelector<HTMLButtonElement>('.sample-moment .solo-panel[data-found=true] .cs-button--primary')
          ?? document.querySelector<HTMLElement>('.solo .dash-head h1');
        if (target) {
          if (target.tagName === 'H1') target.tabIndex = -1;
          target.focus();
        }
        dismiss();
      }}><Icon name="close" /></button>
    </section>
  );
}

function SearchLog({ data, progress }: { data: Sample; progress: Progress }) {
  const [details, showDetails] = useState(false);
  return (
    <>
      <ol className="cs-history">
        {progress.checks.map((check, i) => {
          const own = progress.role === 'b' ? progress.checks[i] : undefined;
          const review = check.status === 'completed' && check.outcome === 'review';
          const result = check.status !== 'completed' ? arrivalStatus(check)
            : review ? 'Sent for private review'
            : check.reason === 'ambiguous' ? 'No clear match. Several timings fit.'
            : check.reason === 'no_match' ? 'No matching sound'
            : check.outcome === 'no_open_wish' ? 'No open wish'
            : 'Result unavailable';
          const at = check.checked || check.queued;
          return (
            <li key={i} className={review ? 'history-match' : undefined}>
              <div>
                <strong>{data.choices.find(c => c.id === own?.choice)?.label ?? 'Recording'}</strong>
                <time dateTime={at}>{time(at)}</time>
              </div>
              <span className="history-outcome">{review && <Icon name="check" />}{result}</span>
              {own?.comparedRecordings !== undefined && (
                <span>Checked the timing of {own.comparedRecordings} {own.comparedRecordings === 1 ? 'recording' : 'recordings'}.</span>
              )}
              {details && (
                <dl className="check-times">
                  <div><dt>Queued</dt><dd><time dateTime={check.queued}>{time(check.queued)}</time></dd></div>
                  {check.started && <div><dt>Started</dt><dd><time dateTime={check.started}>{time(check.started)}</time></dd></div>}
                  {own?.arrived && <div><dt>{data.live ? 'Box file verified' : 'Test file verified'}</dt><dd><time dateTime={own.arrived}>{time(own.arrived)}</time></dd></div>}
                  {check.checked && <div><dt>Check finished</dt><dd><time dateTime={check.checked}>{time(check.checked)}</time></dd></div>}
                </dl>
              )}
            </li>
          );
        })}
      </ol>
      <button type="button" className="activity-trigger" aria-expanded={details} onClick={() => showDetails(!details)}>
        <Icon name="clock" /> {details ? 'Hide timestamps' : 'Show timestamps'}
      </button>
      <p className="cs-note">
        <Icon name="lock" />
        <span>{data.live ? 'Pinecone finds similar sounds in Box videos. Countershot checks their timing.'
          : 'This local test simulates Box and Pinecone.'} Only Jo decides what to share.</span>
      </p>
    </>
  );
}

function Visit({ data, client, writing, reopen, onRestart }: {
  data: Sample;
  client: DemoClient;
  writing: boolean;
  reopen: (next: Sample) => void;
  onRestart?: (() => void) | undefined;
}) {
  const [touring, setTouring] = useState(false);
  const [firstPage, setFirstPage] = useState(true);
  const continuation = useContinuation(data);
  const [replay, rememberReplay] = useState<SampleReplay>();
  const [page, setPage] = useState(() =>
    !location.hash && continuation.state === 'new' && data.role === 'a' &&
    (data.current === 'waiting' || data.current === 'preparing') && !data.checks.length ? 'reveal' : here());
  const [issue, setIssue] = useState('');
  const [behind, setBehind] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [closed, setClosed] = useState('');
  const [switching, setSwitching] = useState(false);
  const arrivalResult = useRef<HTMLDivElement>(null);
  const drawing = page === 'events/drawing';
  const eventRoute = page.startsWith('events/') && !drawing;
  const harderRecording = data.role === 'a'
    ? data.catalog.recordings.find(item => item.versionId === data.catalog.challenge?.versionId) : undefined;
  const challenge = page === 'challenge' ? harderRecording : undefined;
  const activePage = eventRoute || drawing ? 'events' : page === 'reveal' ? 'home'
    : page === 'challenge' ? 'discoveries' : page;
  const events = useEvents(client, !closed && page !== 'reveal' && !challenge,
    eventRoute || ['events', 'inbox', 'wishes'].includes(page));
  const group = events.home?.events.find((e) => e.id === data.prepared?.id);
  const workshopPending = group?.reviews.filter((c) => c.state === 'pending').length;
  const [privatePending, setPrivatePending] = useState(0);
  const workshop = '#events/' + data.prepared?.id;
  const [update, setProgress] = useState<DemoProgress>();
  const progress = update ?? data;
  const { checks, searches, current } = progress;
  const running = checks.find(c => c.status === 'queued' || c.status === 'leased');
  const pollMs = running && !running.retry ? 1000 : 3500;
  const privateChecks = progress.role === 'b' ? progress.checks : [];
  const [refreshing, setRefreshing] = useState(false);
  const [remoteChange, setRemoteChange] = useState(0);
  const [latest, setLatest] = useState<WishSummary | null>(null);
  const [announcement, announce] = useState('');
  const resume = useCallback(() => {
    const id = resumeVersion();
    return id && data.catalog.recordings.find((item) => item.versionId === id);
  }, [data.catalog.recordings]);
  const [selected, choose] = useState(() => resume() || data.catalog.recordings[0]);
  const [filter, setFilter] = useState('');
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
  const countdown = data.catalog.recordings.find(item => item.perspectiveLabel === 'Before the countdown');
  const nextMemory = countdown && continuation.state !== 'dismissed' &&
    <NextMemory recording={countdown} dismiss={continuation.dismiss} />;
  const harder = data.prepared && harderRecording &&
    searches !== 0 && <a className="demo-link demo-challenge" href="#challenge">Try a harder recording</a>;
  useEffect(() => {
    const change = () => {
      const saved = libraryChoice.current ?? resume();
      libraryChoice.current = null;
      if (saved) choose(saved);
      setPage(here());
      setFirstPage(false);
      setTouring(false);
      setConfirm(false);
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, [resume]);
  useEffect(() => {
    if (closed) return;
    let active = true,
      sequence = 0,
      loading = false,
      misses = 0;
    const finish = (message: string) => {
      if (active) {
        active = false;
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
      if (!active || loading || document.hidden || data.current === 'preparing') return;
      if (Date.now() >= data.expiry) return finish('Your sample session has ended.');
      const request = ++sequence;
      loading = true;
      try {
        const { data: next } = await client.request<DemoProgress>('/api/demo/status', {
          background: true, cancelKey: 'demo-progress',
        });
        if (!active || request !== sequence) return;
        if (Date.now() >= data.expiry) return finish('Your sample session has ended.');
        if (next.revision !== data.revision || next.role !== data.role)
          return finish('You switched roles in another tab.');
        misses = 0;
        setBehind(false);
        setProgress(previous => previous?.current === next.current && previous.searches === next.searches &&
          JSON.stringify(previous.checks) === JSON.stringify(next.checks) ? previous : next);
        setRefreshing(false);
      } catch (error) {
        if (!active || request !== sequence) return;
        if (error instanceof ClientApiError && [401, 403, 409].includes(error.status))
          return finish('Your sample changed. Open it again to continue.');
        if (++misses >= 2) setBehind(true);
      } finally {
        if (request === sequence) loading = false;
      }
    }
    const refresh = () => {
      sequence++;
      loading = false;
      void poll();
    };
    // Notify sibling tabs without sharing any session or recording data.
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('countershot-visit') : null;
    if (channel) channel.onmessage = ({ data: action }) => {
      if (action === 'rotate') return finish('Your sample changed in another tab.');
      setRefreshing(true);
      setRemoteChange(n => n + 1);
      refresh();
    };
    client.setChangeHandler(action => {
      channel?.postMessage(action);
      if (action === 'rotate') finish('Opening your sample…');
      else {
        setRefreshing(true);
        refresh();
      }
    });
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener('pageshow', restored);
    document.addEventListener('visibilitychange', refresh);
    // Admission already returned the current status for this role.
    const interval = setInterval(poll, pollMs);
    window.addEventListener('online', poll);
    return () => {
      active = false;
      clearTimeout(expire);
      clearInterval(interval);
      window.removeEventListener('online', poll);
      window.removeEventListener('pageshow', restored);
      document.removeEventListener('visibilitychange', refresh);
      channel?.close();
      client.setChangeHandler(null);
      client.setSessionLostHandler(null);
    };
  }, [client, data, closed, pollMs]);
  const sentToReview = !refreshing && current === 'review';
  const shared = !refreshing && current === 'shared';
  const inboxCount = !ask && sentToReview && page !== 'inbox'
    ? undefined
    : (workshopPending ?? 0) + privatePending;
  async function act(action: 'role' | 'reset' | 'end' | 'add', choice?: string, destination?: string) {
    if (busy || (action === 'role' && writing)) return;
    if (action === 'role') setSwitching(true);
    setBusy(true);
    setIssue('');
    try {
      // Both choices retire the current visit. Only Reset requests a replacement.
      const reply = await client.request<Sample>('/api/demo/' + (action === 'end' ? 'reset' : action), {
        method: 'POST',
        body: action === 'role' ? { role: ask ? 'b' : 'a', open: true } : action === 'add' ? { choice } : {},
      });
      if (action === 'add') {
        // The submitted button disappears once the queue accepts the recording.
        arrivalResult.current?.focus({ preventScroll: true });
        arrivalResult.current?.scrollIntoView({ block: 'nearest' });
      } else {
        const joPage = page === 'inbox' || (page === 'wishes' && (sentToReview || current === 'shared')) ? 'inbox' : 'events/drawing';
        const rolePage = eventRoute ? workshop.slice(1) : ask ? joPage : 'wishes';
        if (action === 'reset' || action === 'end') {
          history.replaceState(null, '', location.pathname + location.search);
          window.scrollTo(0, 0);
          if (action === 'reset' && onRestart) onRestart();
          else location.reload();
        } else {
          history.replaceState(null, '', '#' + (destination ?? rolePage));
          window.scrollTo(0, 0);
          const next = reply.data;
          if (next.role === (ask ? 'b' : 'a') && next.revision === data.revision + 1 &&
              next.expiry === data.expiry && next.csrf && next.csrf !== data.csrf && next.prepared)
            reopen(next);
          else location.reload();
        }
      }
    } catch (e) {
      setSwitching(false);
      if (data.current === 'preparing') setClosed(explain(e));
      else setIssue(explain(e));
    } finally {
      setBusy(false);
    }
  }
  if (!closed && !data.prepared && page !== 'reveal')
    return <main className="demo-wait"><Wordmark /><h1 role="status">Opening your sample…</h1></main>;
  if (switching && !closed)
    return <main className="demo-wait"><Wordmark /><h1 role="status">Switching to {other}…</h1></main>;
  if (closed)
    return (
      <main className="demo-wait">
        <Wordmark />
        <h1>{closed}</h1>
        <button className="cs-button cs-button--primary" onClick={() => {
          if (onRestart) onRestart();
          else location.reload();
        }}>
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
  const changeView = (label: string, destination: string) => (
    <button className="cs-button cs-button--primary" disabled={busy || writing}
      onClick={() => void act('role', undefined, destination)}>
      <Icon name="swap" /> {label}
    </button>
  );
  const account = accountOrigin(data.accountOrigin);
  const paused = checks.find(c => c.status === 'paused');
  const recent = running ?? paused ?? checks.at(-1);
  const receipt = privateChecks.find(check => check === recent);
  const checkedLabel = data.choices.find(choice => choice.id === receipt?.choice)?.label;
  const choices = data.choices.toSorted((a, b) =>
    Number(b.label === 'Before the countdown') - Number(a.label === 'Before the countdown'));
  const remaining = choices.filter(c => !privateChecks.some(job => job.choice === c.id));
  const waiting = !refreshing && current === 'waiting';
  const firstChoice = waiting && !checks.length ? remaining[0] : undefined;
  const suggestion = waiting && !running && !paused && remaining.length === 1 &&
    (recent?.reason === 'ambiguous' || recent?.reason === 'no_match') ? remaining[0]?.label : undefined;
  const summary = refreshing ? 'Updating the search…'
    : shared ? 'Jo shared a clip with Alex.'
    : sentToReview ? 'The sound lined up. Only Jo can review the clip.'
    : current === 'closed' ? 'No open wish.'
    : recent?.outcome === 'review' ? 'The previous review has ended. A wish is still open.'
    : recent ? arrivalStatus(recent) + (suggestion ? ' Try ' + suggestion + '.' : '')
    : '';
  const queued = running && !refreshing && running.reason !== 'interrupted' && (
    <p>The check can continue with this tab closed. Return in this browser before{' '}
      <time dateTime={new Date(data.expiry).toISOString()}>{time(data.expiry)}</time>.</p>
  );
  const timeline = checks.length > 0 && (
    <ActivityDialog label="How the search is going" title="Search activity">
      <SearchLog data={data} progress={progress} />
    </ActivityDialog>
  );
  const signup = account && <a href={account + '/signup'} rel="noreferrer">Get my own Sprite</a>;
  const sampleAgent = (state: SoloState | null) => {
    const scan = state?.discoveries[0];
    const comparisons = scan?.sampleComparisons;
    const status = !state ? null
      : state.status === 'interrupted' ? 'The library check was interrupted.'
      : state.status === 'indexing' ? 'Checking the countdown…'
      : scan ? 'Matched a prepared part of the countdown automatically.'
      : 'No automatic match yet.';
    return (
      <>
        <AgentPanel title="Alex’s Countershot agent" action={signup}>
          <p><strong>{data.live ? 'Shared demo Sprite.' : 'Shared sample running locally.'}</strong>{' '}
            A private Fly Sprite can check your videos and saved wishes while you’re away.</p>
          {status && <div className="cs-metadata">
            <span>{status}</span>
            {comparisons !== undefined && <span>{comparisons} sound {comparisons === 1 ? 'comparison' : 'comparisons'}</span>}
            {scan && <time dateTime={scan.foundAt}>{time(scan.foundAt)}</time>}
          </div>}
        </AgentPanel>
        <section className="home-list home-wedding">
          <a href="#wishes" className="wedding-link">
            {feature && <span className="home-mark">
              <video muted playsInline preload="metadata" aria-hidden="true"
                src={`/api/recordings/${feature.recordingId}/media?version=${feature.versionId}#t=5.2`} />
            </span>}
            <span>{shared ? 'Watch the wedding' : 'Open the wedding wish'}
              <small>{summary || 'Still looking for a camera that caught his reaction.'}</small>
            </span>
            <Icon name="arrow" />
          </a>
        </section>
      </>
    );
  };
  const showArrivals = !ask && (activePage === 'home' || drawing);
  const arrivals = (
    <section className="demo-arrivals">
      <h1>Jo’s recordings</h1>
      {data.choices.length ? (
        <>
          {!sentToReview && !shared && <p>{current === 'closed'
            ? 'Adding a recording won’t reopen a wish.'
            : firstChoice
              ? <>You’re Jo now. Add <strong>{firstChoice.label}</strong> first. Will the sound match Alex’s wedding wish?</>
              : 'Alex sees only what you share.'}</p>}
          {!data.live && <small>Local test with simulated storage and search.</small>}
        </>
      ) : (
        <p>Adding recordings is paused for this private test. You can still review existing requests.</p>
      )}
      <div ref={arrivalResult} tabIndex={-1} className="demo-result" role="status" aria-atomic="true" data-match={sentToReview}>
        <div className="arrival-heading">
          <strong>{refreshing || current === 'preparing' ? 'Updating the wish…' : arrivalHeading(current, recent)}</strong>
          {checkedLabel && (waiting || (sentToReview && receipt?.outcome === 'review')) &&
            <span className="latest-label">{running ? 'Recording' : 'Latest check'} <b>{checkedLabel}</b></span>}
        </div>
        {summary ?
          <p className="arrival-outcome">
            <Icon name={sentToReview || shared ? 'check' : running || refreshing ? 'clock' : 'info'} />
            {summary}
          </p>
          : <p>The agent listens for the same sound Alex recorded at the wedding. Alex sees only what you approve.</p>}
        {receipt?.comparedRecordings !== undefined && (waiting || (sentToReview && receipt.outcome === 'review')) &&
          <div className="arrival-count">
            <span>Compared {receipt.comparedRecordings} {receipt.comparedRecordings === 1 ? 'recording' : 'recordings'}</span>
            {receipt.checked && <time dateTime={receipt.checked}>{time(receipt.checked)}</time>}
          </div>}
        {queued}
      </div>
      {sentToReview && <a className="cs-button cs-button--primary" href="#inbox">Open inbox</a>}
      {shared && <>{changeView('Watch as Alex', 'wishes')}<a className="demo-link" href="#inbox">Manage shared clips</a></>}
      {current === 'closed' && <a className="demo-link" href="#inbox">Check sharing history</a>}
      {choices.map((c) => {
        const job = privateChecks.find((j) => j.choice === c.id);
        const primary = waiting && !running && (!paused || job?.status === 'paused') && (!firstChoice || c === firstChoice);
        return (
          <article className="solo-line" key={c.id} aria-labelledby={'arrival-' + c.id}>
            <video
              src={'/api/demo/choice/' + c.preview + '#t=3'}
              playsInline
              muted
              preload="metadata"
              aria-hidden="true"
            />
            <div>
              <h2 id={'arrival-' + c.id}>{c.label}</h2>
              {job && <p className="arrival-state">{job.status === 'completed'
                ? <><Icon name={job.outcome === 'review' ? 'check' : 'info'} />
                  {job.outcome === 'review' ? 'Sent for private review' : job.outcome === 'no_open_wish'
                    ? 'No open wish' : job.reason === 'ambiguous' ? 'Timing unclear' : job.reason === 'no_match'
                    ? 'Different sound' : 'Check finished'}
                  {job.checked && job !== receipt && <time dateTime={job.checked}>{time(job.checked)}</time>}</>
                : arrivalStatus(job)}</p>}
            </div>
            {!job || job.status === 'paused' ? (
              <button
                className={primary ? 'cs-button cs-button--primary' : 'cs-button cs-button--secondary'}
                aria-describedby={'arrival-' + c.id}
                disabled={busy || refreshing || !!running}
                onClick={() => void act('add', c.id)}
              >
                {job ? 'Retry' : 'Add to Box'}
              </button>
            ) : null}
          </article>
        );
      })}
      {timeline}
    </section>
  );
  const request = feature && data.pairAlias && (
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
      key={remoteChange}
      initial={data.initial}
      preparedAction={(wish) => {
        if (wish.state === 'ready' && wish.release) {
          const trigger = wish.history.findLast(h => h.outcome === 'review')?.trigger;
          return <p>{trigger === 'arrival' ? 'The sound lined up when a recording arrived.'
            : trigger === 'scheduled' ? 'A scheduled check matched the sound.' : 'The sound lined up.'}{' '}
            Jo chose to share just {wish.release.durationMs / 1000} {wish.release.durationMs === 1000 ? 'second' : 'seconds'} with Alex.</p>;
        }
        if (wish.state === 'review') return <>
          <p>Matching sound found. Only Jo can review and share the clip.</p>
          {changeView('Review as Jo', 'inbox')}
        </>;
        if (wish.state === 'paused' && paused) return changeView('Resume as Jo', 'events/drawing');
        if (!wish.keepLooking || !['waiting', 'incomplete'].includes(wish.state)) return null;
        return <>
          {recent && recent.outcome !== 'review' && <p><strong className="latest-label">Latest check</strong>{arrivalStatus(recent)}</p>}
          {queued}
          {!recent && <p>You play both roles. Alex saved this moment. The agent can check Jo’s new recordings even with this tab closed.</p>}
          {!running && changeView(paused ? 'Resume as Jo' : recent ? 'View as Jo' : 'Add recordings as Jo', 'events/drawing')}
        </>;
      }}
      afterPlayback={<div className="wedding-finale">
        <p>Jo shared a clip and kept the original private.</p>
        {signup && <p>Let your private Fly Sprite keep looking. Limited trials, subject to availability.</p>}
        <div>{signup}{changeView('Manage access as Jo', 'inbox')}</div>
      </div>}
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
  const visitDeadline = (
    <span className="demo-expiry">
      <Icon name="clock" />
      <span>Sample ends at <time dateTime={new Date(data.expiry).toISOString()}>{time(data.expiry)}</time></span>
    </span>
  );
  return (
    <People value={{ a: 'Alex', b: 'Jo', local: true, searches }}>
      <div className="desk owner demo">
        <WorkspaceNav page={activePage} footer={visitDeadline}>
          <WorkspaceSections personal page={activePage} recordings={data.catalog.recordings.length}
            eventCount={workshopPending} inboxCount={inboxCount} />
        </WorkspaceNav>
        <main tabIndex={-1} ref={main}>
          <div className="demo-bar">
            <span className="demo-identity"><small>{data.live ? 'Sample' : 'Local test'}</small> {person}</span>
            {page === 'reveal' && ask && opening && originalAngle
              ? <Tour kind="sample" open={touring} setOpen={setTouring} />
              : switcher}
            <button className="cs-quiet" onClick={() => setConfirm(!confirm)} aria-label="Reset sample" title="End or reset this visit"
              aria-expanded={confirm} aria-controls={confirm ? 'demo-reset' : undefined}>
              <Icon name="reset" />
            </button>
          </div>
          {confirm && (
            <div className="cs-alert demo-reset" id="demo-reset" role="group" aria-labelledby="demo-reset-warning">
              <p id="demo-reset-warning">
                Both options clear Alex’s and Jo’s wishes and decisions. Reset starts a new visit with two AI planning requests if space is available.
              </p>
              <button disabled={busy} className="cs-quiet" onClick={() => setConfirm(false)}>
                Keep going
              </button>
              <button disabled={busy} className="cs-quiet" onClick={() => void act('end')}>
                End visit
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
          {eventRoute && data.prepared &&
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
          {page === 'events' && data.prepared && (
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
                  <small>Prepared sample with Alex and Jo <time className="cs-stamp">{time(data.prepared.created)}</time></small>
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
          {page === 'inbox' && !ask && (
            <>
              <ReviewInbox client={client} active sampleEvent onAnnounce={announce} onCount={setPrivatePending} />
              <SharedViews key={'grants-' + remoteChange} client={client} announce={announce}
                watchAsRecipient={changeView('Watch as Alex', 'wishes')}
                afterRevocation={signup && <div className="demo-result">
                  <strong>Alex can no longer play the clip.</strong>
                  <p>Try automatic discovery with your own videos. Opt in after signup if a trial spot is open.</p>
                  {signup}
                </div>} />
            </>
          )}
          {page === 'inbox' && group && (
            <section className="demo-event workshop-queue">
              <h2>Family party</h2>
              <p className="cs-hint">Prepared sample event with Alex and Jo</p>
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
                        {c.state === 'pending' ? 'Review your clip' : 'Manage shared clip'} <time className="cs-stamp">{time(c.created)}</time>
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
          {activePage === 'home' && ask && opening && originalAngle && (
            <>
              {page === 'reveal' && (checks.length > 0 || sentToReview || shared || current === 'closed') && (
                <section className="demo-result" aria-label="The first look">
                  <h2>The first look</h2>
                  <p role="status">{summary}</p>
                  <a className="cs-button cs-button--primary" href="#wishes">
                    {shared ? 'View shared moment' : current === 'closed' ? 'View wishes' : 'Open the wedding wish'}
                  </a>
                </section>
              )}
              {page === 'home' ? (
                <>
                  <Solo key="home" prepared page="home" name={person} client={client}
                    headerAction={<Tour kind="agent" open={touring} setOpen={setTouring} />}
                    afterPlayback={<a className="demo-link" href="#wishes">Open the wedding wish <Icon name="arrow" /></a>}
                    recordings={data.catalog.recordings} tracks={data.catalog.tracks} selected={selected}
                    choose={item => { libraryChoice.current = item; }}
                    overview={{ View: Home, activity: {
                      sampleAgent, libraryStatus: 'ready', replies: 0, reviews: 0, eventReviews: workshopPending ?? 0,
                    } }} />
                  <a className="demo-link" href="#reveal">Open the big reveal <Icon name="arrow" /></a>
                </>
              ) : (
                <Solo key="reveal" prepared {...data.catalog} feature={opening} selected={originalAngle} choose={choose}
                  openingState={firstPage ? data.openingState : undefined} openingPending={data.current === 'preparing'}
                  replay={replay} rememberReplay={rememberReplay}
                  afterPlayback={<>{nextMemory}{harder}</>} onViewed={continuation.viewed}
                  client={client} page="home" name={person}>
                  {continuation.state !== 'new' && nextMemory}
                  {continuation.state !== 'new' && harder}
                  {(!nextMemory || continuation.state === 'new') &&
                    <a className="demo-link" href="#home">Explore Alex’s home <Icon name="arrow" /></a>}
                </Solo>
              )}
            </>
          )}
          {((activePage === 'home' && !ask) || drawing) &&
            (ask ? (
              <>
                <h1>The first look</h1>
                <p className="demo-intro">He turns away. What did Jo see?</p>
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
              <RecordingList items={data.catalog.recordings} local filter={filter} setFilter={setFilter}
                selectedId={selected?.recordingId ?? null} openRecording={rec => {
                  libraryChoice.current = rec;
                  location.hash = 'discoveries';
                }} />
            </>
          )}
          {(page === 'discoveries' || page === 'challenge' || page === 'wishes') && (
            <>
              <Solo
                key={page}
                challengeAt={challenge && data.catalog.challenge?.instantMs}
                prepared
                recordings={data.catalog.recordings}
                tracks={data.catalog.tracks}
                selected={challenge ?? selected}
                choose={choose}
                client={client}
                page={activePage}
                name={person}
              >
                {challenge && <div className="demo-returns">
                  <a className="demo-link" href="#reveal">Back to the reveal</a>
                  <a className="demo-link" href="#wishes">Open the wedding wish</a>
                </div>}
              </Solo>
            </>
          )}
          {page === 'inbox' && ask && wishes}
          <footer>
            <ReturnLink local={data.accountOrigin} />
            {data.live ? (
              <p>You play Alex and Jo in this shared sample.</p>
            ) : (
              !(showArrivals && data.choices.length > 0) && (
                <p>Local test with simulated Box, Pinecone and planning.</p>
              )
            )}
            {visitDeadline}
          </footer>
        </main>
      </div>
    </People>
  );
}
