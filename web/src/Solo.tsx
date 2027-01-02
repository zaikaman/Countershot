import { initialMark, rememberMark } from './discovery-position';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SoloMatch, SoloResult, SoloState, SoloWish } from '@shared/solo';
import { BothSides } from './BothSides';
import { AgentPlan, PlanningConsent, type RecordedPlan } from './AgentPlan';
import type { CaptionCue } from './Captions';
import { ClientApiError, type CountershotClient } from './client';
import { Icon } from './Identity';
import type { RecordingItem } from './Library';
import type { Home, HomeActivity } from './Home';
import type { Session } from './usePlayback';
import { People, usePeople } from './workspace';
import './solo.css';
import { MemoryFinder } from './MemoryFinder';
import { ActivityDialog } from './ActivityDialog';
import { Filmstrip, MatchPreview } from './DiscoveryPreview';
import './discoveries.css';

export interface SampleMoment {
  versionId: string;
  startMs: number;
  instantMs: number;
  endMs: number;
  question: string;
  peaks: number[];
}

// Keep the last verified reveal in this visit only. Returning from the
// challenge can replay it without another search or another planning charge.
export interface SampleReplay {
  selection: string;
  value: SoloResult;
  question: string;
  at: number;
  manual: [string, string] | null;
}

type Props = {
  openingState?: SoloState | undefined;
  openingPending?: boolean;
  replay?: SampleReplay | undefined;
  rememberReplay?: (result: SampleReplay) => void;
  challengeAt?: number | undefined;
  children?: React.ReactNode;
  headerAction?: React.ReactNode;
  afterPlayback?: React.ReactNode;
  onViewed?: () => void;
  feature?: SampleMoment;
  prepared?: boolean;
  client: CountershotClient;
  page: string;
  recordings: RecordingItem[];
  tracks: Record<string, CaptionCue[]>;
  selected: RecordingItem | undefined;
  name: string;
  overview?: {
    View: typeof Home;
    activity: HomeActivity;
  };
  choose: (item: RecordingItem) => void;
};
const media = (item: RecordingItem) =>
  '/api/recordings/' +
  encodeURIComponent(item.recordingId) +
  '/media?version=' +
  encodeURIComponent(item.versionId);
const sec = (ms: number) => Number((ms / 1000).toFixed(2)) + ' s';
function clipTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

const human = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
function dateInput(iso: string) {
  const time = new Date(iso);
  return new Date(time.getTime() - time.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function revealSearchNotice(notice: HTMLParagraphElement | null) {
  if (!notice) return;
  const bounds = notice.getBoundingClientRect();
  if (bounds.top < 64 || bounds.bottom > window.innerHeight)
    notice.scrollIntoView({ block: 'center' });
}
function revealSearchForm(form: HTMLFormElement | null) {
  form?.scrollIntoView({ block: 'nearest' });
}

const errorText = (err: unknown) =>
  err instanceof ClientApiError
    ? err.message + ' ' + err.action
    : 'Connection interrupted. Check your connection and try again.';

function WishRow({
  wish,
  video,
  action,
  watch,
  busy,
}: {
  wish: SoloWish;
  video: RecordingItem;
  busy: boolean;
  action: (action: 'check' | 'keep' | 'cancel', deadline?: string) => void;
  watch: (m: SoloMatch, fromSource: boolean, plan?: RecordedPlan) => void;
}) {
  const [deadline, setDeadline] = useState(dateInput(wish.deadlineAt));
  const title = {
    miss: 'No other angle yet',
    waiting: 'Looking for another camera',
    found: wish.match ? 'Another angle found' : 'Playback paused',
    needs_input: 'Several sounds could fit',
    needs_plan: 'Search paused',
    expired: 'Search ended',
  }[wish.status];
  return (
    <article className="solo-line">
      <video
        muted
        preload="metadata"
        playsInline
        aria-hidden="true"
        src={media(video) + '#t=' + wish.instantMs / 1000}
      />
      <div>
        <h3>{wish.question || video.perspectiveLabel}</h3>
        <p>
          {title}<span className="cs-stamp">{sec(wish.instantMs)}</span>
        </p>
        {wish.status === 'needs_plan' && <p>Open this video in Discoveries to approve a new search.</p>}
        {wish.status !== 'miss' && wish.plan && (
          <AgentPlan strategy={wish.plan.strategy} expanded={wish.plan.expanded} />
        )}
        {wish.status === 'miss' ? (
          <label className="cs-field">
            Look until (local time)
            <input
              className="cs-input"
              type="datetime-local"
              value={deadline}
              max={dateInput(wish.deadlineAt)}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </label>
        ) : (
          <small className="solo-dates">
            <span>Checked {human(wish.checkedAt)}</span>
            {wish.status === 'waiting' && <span>Until {human(wish.deadlineAt)}</span>}
          </small>
        )}
        {!!wish.history?.length && (
          <ActivityDialog label="Search history">
            <p><strong>{wish.question || video.perspectiveLabel}</strong><span className="cs-stamp">{sec(wish.instantMs)}</span></p>
            <ol className="cs-history">
              {[...wish.history].reverse().map((entry, i) => (
                <li key={i}>
                  <div>
                    <strong>
                      {entry.trigger === 'scheduled'
                        ? 'Scheduled check'
                        : entry.trigger === 'manual'
                          ? 'Manual check'
                          : 'Immediate check'}
                    </strong>
                    <time dateTime={entry.at}>{new Date(entry.at).toLocaleString()}</time>
                  </div>
                  {entry.message}
                </li>
              ))}
            </ol>
          </ActivityDialog>
        )}
      </div>
      <div className="solo-actions">
        {wish.match && (
          <button
            className="cs-button cs-button--primary"
            onClick={() => watch(wish.match!, false, wish.plan)}
          >
            Show both sides
          </button>
        )}
        {wish.status === 'miss' && (
          <button
            className="cs-button cs-button--primary"
            disabled={busy || !deadline}
            onClick={() => action('keep', new Date(deadline).toISOString())}
          >
            Keep looking
          </button>
        )}
        {['waiting', 'needs_input'].includes(wish.status) && (
          <button className="cs-quiet" disabled={busy} onClick={() => action('check')}>
            Check now
          </button>
        )}
        <button className="cs-quiet" disabled={busy} onClick={() => action('cancel')}>
          {wish.status === 'waiting' ? 'Cancel wish' : 'Remove wish'}
        </button>
      </div>
    </article>
  );
}

const explanations = {
  matched: 'The same sounds line up in another recording.',
  miss: 'No other angle yet. We can check new recordings as you add them.',
  weak: 'There’s too little distinct sound. Try a moment with voices or a sudden noise.',
  ambiguous: 'More than one timing could fit. Countershot couldn’t verify which one was right. Try a different sound nearby.',
  copy: 'This looks like another edit of the same camera. Try a different recording.',
  incomplete: 'We couldn’t check every recording. Try the search again.',
};

function CollectionPause({ client, refresh }: { client: CountershotClient; refresh: () => Promise<void> }) {
  const [message, setMessage] = useState('Search is paused until we can check your Box videos.');
  const [checking, setChecking] = useState(false);
  const [settings, setSettings] = useState(false);
  const active = useRef(false);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  async function check() {
    if (active.current) return;
    active.current = true;
    setChecking(true);
    setMessage('Checking your Box folders…');
    const controller = new AbortController();
    stop.current = controller;
    const { signal } = controller;
    const read = () =>
      client.request<{ status: string; phase: string; revision: string | null }>('/api/box', { signal });
    try {
      const { data } = await read();
      if (signal.aborted) return;
      if (data.status !== 'ready' || !data.revision || ['skipped', 'quota', 'download_denied'].includes(data.phase)) {
        await refresh();
        setMessage('Review your Box connection and selected videos in Library.');
        setSettings(true);
        return;
      } else if (data.phase === 'retry' || data.phase === 'current') {
        await client.request('/api/box/check', { method: 'POST', body: { revision: data.revision }, signal });
      }
      for (let attempt = 0; attempt < 5; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (signal.aborted) return;
        const { data: next } = await read();
        if (next.phase === 'checking') continue;
        await refresh();
        if (next.phase === 'retry') {
          setMessage('We couldn’t finish checking Box. We’ll try again automatically.');
        } else if (next.phase !== 'current') {
          setMessage('Review your Box connection and selected videos in Library.');
          setSettings(true);
        }
        return;
      }
      await refresh();
      setMessage('You can keep editing your wish. Search will resume when your library is up to date.');
    } catch {
      setMessage('Couldn’t confirm the Box check. Try again or review your connection in Library.');
    } finally {
      active.current = false;
      setChecking(false);
    }
  }
  return (
    <>
      <p role="status">{message}</p>
      <div className="solo-box-actions">
        {!settings && (
          <button type="button" className="cs-button cs-button--primary" disabled={checking} onClick={check}>
            {checking ? 'Checking…' : 'Check Box now'}
          </button>
        )}
        <a className="cs-button cs-button--secondary" href="#recordings" target="_blank" rel="noreferrer">
          Open library in new tab
        </a>
      </div>
    </>
  );
}

export function Solo({
  client, page, recordings, selected, tracks, name, overview, choose, prepared, feature, openingState, openingPending,
  afterPlayback, onViewed, children, headerAction, replay, rememberReplay, challengeAt,
}: Props) {
  const challenge = challengeAt !== undefined;
  const { searches } = usePeople();
  const [loaded, setState] = useState<SoloState | null>(null);
  const state = loaded ?? openingState ?? null;
  const [message, setMessage] = useState('');
  const [issue, setIssue] = useState('');
  const [busy, setBusy] = useState(false);
  const [play, setPlay] = useState<Session | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [editingSearch, setEditingSearch] = useState(challenge);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const [answer, setResult] = useState<
    { selection: string } & ({ value: SoloResult } | { error: string }) | null
  >(replay ?? null);
  const [question, setQuestion] = useState(replay?.question ?? feature?.question ?? '');
  const [started, setStarted] = useState(!!replay);
  const [playhead, setPlayhead] = useState(feature?.startMs ?? 0);
  const [allowed, allow] = useState<string>();
  const [cursor, setCursor] = useState<{ version: string; ms: number }>();
  const [manual, setManual] = useState<[string, string] | null>(replay?.manual ?? null);
  const [broken, setBroken] = useState(false);
  const source = useRef<HTMLVideoElement>(null);
  const marker = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<{ version: string; at: number }>();
  const [view, setView] = useState(selected?.versionId);
  // A delayed timeupdate or replayed render for the previous player cannot
  // supply the initial seek of a newly selected recording.
  const at = target && target.version === selected?.versionId
    ? target.at
    : cursor && cursor.version === selected?.versionId ? cursor.ms
    : replay?.at ?? challengeAt ?? feature?.instantMs ?? initialMark(selected);
  function setAt(ms: number) {
    if (selected) setCursor({ version: selected.versionId, ms });
  }
  if (view !== selected?.versionId) {
    setView(selected?.versionId);
    setEditingSearch(false);
    allow(undefined);
    setCursor(undefined);
    setManual(null);
    setResult(null);
    setBroken(false);
    setQuestion('');
    setMessage('');
  }
  function savePosition(ms: number) {
    if (page === 'discoveries' && selected && ms >= 0 && ms < selected.durationMs)
      rememberMark(selected.versionId, ms);
  }
  useEffect(() => {
    if (!target || target.version !== selected?.versionId) return;
    const video = source.current;
    if (!video) return;
    video.pause();
    if (video.readyState >= 1) video.currentTime = target.at / 1000;
    const control = prepared ? video : marker.current;
    control?.focus({ preventScroll: true });
    control?.scrollIntoView({ block: prepared ? 'start' : 'center' });
  }, [target, selected?.versionId, prepared]);
  const request = useRef({ id: 0 });
  const revision = recordings.map((r) => r.versionId).join();
  const withSound = recordings.filter((r) => !r.visualOnly).length;
  const load = useCallback(async () => {
    const id = ++request.current.id;
    try {
      const { data } = await client.request<SoloState>('/api/solo', { background: true });
      if (request.current.id === id) {
        setState(data);
        setIssue('');
        return data;
      }
    } catch (err) {
      if (request.current.id === id) setIssue(errorText(err));
    }
  }, [client]);
  const preparing =
    state?.status === 'indexing' ||
    !!state?.memory?.speech?.items.some(r=>r.state==='working') ||
    !!(state?.memory?.modes.length && state.memory.ready < state.memory.total && !state.memory.failed);
  const waitingForSound = !!feature && prepared && state?.status === 'indexing' && state.indexed < withSound;
  useEffect(() => {
    const current = request.current;
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const start = openingState ? undefined : setTimeout(refresh, 0);
    window.addEventListener('online', refresh);
    return () => {
      clearTimeout(start);
      window.removeEventListener('online', refresh);
      current.id++;
    };
  }, [load, revision, openingState]);
  useEffect(() => {
    // Changing the cadence after the initial response must not repeat that read.
    if (openingPending || (prepared && play)) return;
    let loading = false;
    const interval = setInterval(() => {
      if (document.hidden || loading) return;
      loading = true;
      void load().finally(() => { loading = false; });
    }, waitingForSound ? 500 : preparing ? 1500 : 10000);
    return () => clearInterval(interval);
  }, [load, preparing, openingPending, waitingForSound, prepared, play]);

  const find = (version: string) => recordings.find((r) => r.versionId === version);
  function watch(match: SoloMatch, fromSource = false, plan?: RecordedPlan) {
    setMessage('');
    const a = find(match.sourceVersionId),
      b = find(match.targetVersionId);
    if (!a || !b) {
      setMessage('This recording is no longer here. Reload the library.');
      return;
    }
    const original = fromSource ? source.current : null;
    source.current?.pause();
    setPlay({
      client,
      base: '/api/solo',
      tag: match.targetVersionId,
      source: media(a),
      original,
      retrySampleStart: !!prepared && !!feature,
      personal: { match, target: media(b), durationMs: b.durationMs, plan },
      // A marked moment needs its setup. The pin still jumps directly to the chosen frame.
      current: feature ? match.startMs : original ? Math.round(original.currentTime * 1000) : match.instantMs,
      play: true,
      view: {
        sourceLabel: a.perspectiveLabel,
        label: b.perspectiveLabel,
        grantAlias: b.versionId,
        grantRevision: 1,
        startA: match.startMs,
        endA: match.endMs,
        excerptOriginA: -match.offsetMs,
        sourceLagMs: match.offsetMs,
        durationMs: match.endMs - match.startMs,
        adjustmentMs: 0,
        confirmedAt: match.foundAt,
        expiry: '',
      },
      close(reason) {
        setPlay(null);
        if (reason) {
          void load().then((latest) => {
            if (latest?.status !== 'collection') setMessage(reason);
          });
        }
      },
      returnToOriginal(elapsed, muted, volume) {
        if (original) {
          original.currentTime = (match.startMs + elapsed) / 1000;
          original.muted = muted;
          original.volume = volume;
        }
      },
    });
  }
  async function change(path: string, body: object) {
    if (busy) return false;
    setMessage('');
    setBusy(true);
    try {
      const { data } = await client.request<SoloState>('/api/solo/' + path, { method: 'POST', body });
      request.current.id++;
      setState(data);
      setIssue('');
      setResult(null);
      setConfirm(false);
      if (path === 'settings') {
        setEditingSearch(false);
        allow(undefined);
      }
      if (path.startsWith('wishes/') && page !== 'wishes') location.hash = 'wishes';
      return true;
    } catch (err) {
      setMessage(errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const duration = selected?.durationMs ?? 0;
  // Include the first exclamation in the challenge. Moving the mark restores
  // ordinary automatic timing, and the visitor can always edit both bounds.
  const auto = challenge && at === challengeAt && at < 8000 ? 0
    : feature && at >= feature.startMs && at < feature.endMs
      ? feature.startMs : Math.max(0, Math.min(at - 4000, duration - 8000));
  const startMs = manual ? Math.round(Number(manual[0]) * 1000) : auto;
  const endMs = manual ? Math.round(Number(manual[1]) * 1000) : Math.min(auto + 8000, duration);
  const selection = JSON.stringify([revision, selected?.versionId, at, startMs, endMs, question]);
  const currentAnswer = state?.enabled && state.status !== 'collection' && answer?.selection === selection ? answer : null;
  const result = currentAnswer && 'value' in currentAnswer ? currentAnswer.value : null;
  const matchedFeature = feature && result?.match;
  const intro = feature && !started && !broken && searches !== 0;
  const valid =
    startMs >= 0 &&
    startMs <= at &&
    at < endMs &&
    endMs <= duration &&
    endMs - startMs <= 10000 &&
    !manual?.includes('');
  const cues = selected ? (tracks[selected.versionId] ?? []) : [];
  const captionTime = feature ? playhead : at;
  const caption = cues.find((c) => c.startMs <= captionTime && c.endMs > captionTime);
  function mark(ms: number) {
    setTarget(undefined);
    source.current?.pause();
    if (source.current) source.current.currentTime = ms / 1000;
    setAt(ms);
    setResult(null);
    setMessage('');
  }
  async function search() {
    const planner = state?.planner;
    if (
      openingPending ||
      searches === 0 ||
      !selected ||
      !valid ||
      busy ||
      !state ||
      state.status === 'interrupted' ||
      state.status === 'collection' ||
      selected.visualOnly ||
      state.indexed < withSound ||
      (planner && planner !== allowed)
    )
      return;
    allow(undefined);
    source.current?.pause();
    setBusy(true);
    setMessage('');
    setResult(null);
    try {
      const { data } = await client.request<SoloResult>('/api/solo/search', {
        method: 'POST',
        body: {
          sourceId: selected.recordingId,
          instantMs: at,
          startMs,
          endMs,
          question,
          ...(planner ? { modelConsent: planner } : {}),
        },
      });
      setResult({ selection, value: data });
      if (feature && data.match) rememberReplay?.({ selection, value: data, question, at, manual });
      if (data.wish) void load();
    } catch (err) {
      setResult({ selection, error: errorText(err) });
    } finally {
      setBusy(false);
    }
  }
  const showWish = (wish: SoloWish) => {
    const video = find(wish.sourceVersionId);
    return video ? (
      <WishRow
        key={wish.id}
        wish={wish}
        video={video}
        busy={busy}
        watch={watch}
        action={(action, deadlineAt) => void change('wishes/' + wish.id, { action, deadlineAt })}
      />
    ) : null;
  };
  const home = page === 'home';
  const discovery = page === 'discoveries';
  const canSearch = discovery && state?.enabled && selected && !selected.visualOnly &&
    state.status !== 'collection' && state.status !== 'interrupted' && state.indexed >= withSound;
  const searchOpen = !!canSearch && editingSearch;
  const pending = state?.wishes.filter((w) => w.status === 'waiting') ?? [];
  const paused = state?.wishes.some((w) => w.status === 'found' && !w.match);
  const hits = state?.discoveries ?? [];
  const title = feature ? 'The big reveal' : home ? 'Hello, ' + name : page === 'wishes' ? 'Wishes' : 'Discoveries';
  if (prepared && page === 'wishes' && state && !state.wishes.length && !issue)
    return (
      <a className="demo-link" href="#discoveries">
        Search your own library <Icon name="arrow" />
      </a>
    );
  const enable = (
    <button
      type="button"
      className="cs-button cs-button--primary"
      disabled={busy}
      onClick={() => void change('settings', { enabled: true })}
    >
      {state?.enabled ? 'Retry check' : 'Turn on private discovery'}
    </button>
  );
  const offer = (
    <>
      <ul className="cs-facts">
        <li><Icon name="sound" /><span>Compare sound and timing across current and future videos. Sampled frames help rule out copies.</span></li>
        <li><Icon name="lock" /><span>Only you see matches. Sound patterns stay on this server until you delete the video or turn off discovery. Sprite access is optional.</span></li>
      </ul>
      {enable}
    </>
  );
  const memoryFinder = state?.memory && (page === 'discoveries' || (!prepared && state.memory.modes.length > 0)) && (
    <MemoryFinder
      key={revision + state.memory.modes.join() + !!state.memory.paused}
      status={state.memory}
      busy={busy}
      sample={!!prepared}
      client={client}
      recordings={recordings}
      configure={(modes) => change('memory/settings', { modes })}
      open={(item, ms) => {
        setEditingSearch(false);
        setManual(null);
        setResult(null);
        setMessage('');
        allow(undefined);
        if (item.versionId === selected?.versionId) setAt(ms);
        else choose(item);
        setTarget({ version: item.versionId, at: ms });
      }}
    />
  );
  const speechOnly = discovery && !state?.memory?.available && !state?.memory?.modes.length;
  const singleIntro = discovery && selected && !selected.visualOnly && !state?.enabled && recordings.length === 1;
  const introduction = (
    <>
      <h2>What else was filmed?</h2>
      {offer}
    </>
  );
  return (
    <div className={feature ? 'solo sample-moment' : discovery ? 'solo discoveries' : 'solo'}>
      <div className="dash-head">
        {prepared && page === 'wishes' ? <h2>Private library wishes</h2> : <h1>{title}</h1>}
        {headerAction}
        {!prepared && (!home || recordings.length > 0) && (
          <a className="cs-button cs-button--secondary" href="#recordings">
            <Icon name="plus" />
            {discovery ? <span>Add<span className="add-label"> recording</span></span> : 'Add recording'}
          </a>
        )}
      </div>
      {feature && <p className="sample-setting">You’re Alex. You filmed the parents but missed the family’s reaction.</p>}
      {issue && (
        <div role="alert" className="cs-alert">
          {issue}{' '}
          <button className="cs-quiet" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}
      {!state && !issue && <p role="status">Checking your library…</p>}
      {message && (
        <p className="cs-alert" role="alert">
          {message}
        </p>
      )}
      {home && overview && (
        <overview.View
          {...overview.activity}
          state={issue ? null : state}
          recordings={recordings}
          watch={(match, plan) => watch(match, false, plan)}
          open={(item) => {
            choose(item);
            location.hash = 'discoveries';
          }}
        />
      )}
      {state && page === 'wishes' && (
        <>
          <div className="solo-explanation">
            {state.agentHeld ? (
              <p role="status">Automatic checks are on hold. <a href="#account">Check your Sprite in Account</a></p>
            ) : state.status === 'collection' && (paused || pending.length > 0) ? (
              <>
                <p role="status">
                  {paused ? 'Your wish is saved. Check your Box connection to watch both sides.' :
                    'Search is paused until we can check your Box videos.'}
                </p>
                <a className="cs-button cs-button--primary" href="#recordings">Check Box in Library</a>
              </>
            ) : state.status === 'interrupted' && pending.length ? (
              <p role="status">Check interrupted. {state.nextCheckAt ? 'We’ll retry automatically.' : 'Choose Check now to try again.'}</p>
            ) : pending.length ? (
              <p className="cs-note"><Icon name="clock" /> Checks continue while you’re away.</p>
            ) : null}
            {state.nextCheckAt && <p className="cs-muted">Next library check due {human(state.nextCheckAt)}</p>}
          </div>
          {state.wishes.map(showWish)}
          {!state.wishes.length && (
            <div className="solo-start">
              <h2>Still looking for a moment?</h2>
              <p>Save a wish after a search to check future recordings.</p>
              <a className="cs-button cs-button--primary" href="#discoveries">
                <Icon name="discover" /> Find a moment
              </a>
            </div>
          )}
        </>
      )}
      {state && (page === 'discoveries' || feature) && (
        <>
          {!speechOnly && !challenge && memoryFinder}
          <div className={discovery ? 'discovery-layout' : undefined} data-searching={searchOpen}>
          {!selected ? (
            <div className="solo-start">
              <h2>{state.enabled ? 'Add two recordings of the same moment' : 'Find your other camera'}</h2>
              {state.agentHeld ? (
                <p role="status">Automatic checks are on hold. <a href="#account">Check your Sprite in Account</a></p>
              ) : state.enabled ? (
                <p>Private discovery checks new videos automatically.</p>
              ) : offer}
              <a className={'cs-button ' + (state.enabled ? 'cs-button--primary' : 'cs-button--secondary')} href="#recordings">
                Open library
              </a>
            </div>
          ) : (
            <div className="solo-edit">
              <div>
                {discovery && (
                  <div className="solo-title">
                    <h2><Icon name="camera" />{selected.perspectiveLabel}</h2>
                    <span className="cs-tabular">{at / 1000} s / {sec(duration)}</span>
                  </div>
                )}
                <div className="cs-matte">
                  <video
                    key={selected.versionId}
                    ref={source}
                    className="cs-video"
                    controls={!intro}
                    playsInline
                    src={media(selected)}
                    aria-label={'Your recording, ' + selected.perspectiveLabel}
                    onLoadedMetadata={(e) => {
                      if (e.currentTarget !== source.current) return;
                      const ms = target?.version === selected.versionId ? target.at : at;
                      e.currentTarget.currentTime = (feature?.startMs ?? ms) / 1000;
                      savePosition(ms);
                      setAt(ms);
                      setBroken(false);
                    }}
                    onSeeked={(e) => {
                      if (e.currentTarget !== source.current) return;
                      if (e.currentTarget.paused) savePosition(Math.round(e.currentTarget.currentTime * 1000));
                      if (
                        target?.version === selected.versionId &&
                        Math.abs(e.currentTarget.currentTime * 1000 - target.at) < 50
                      )
                        setTarget(undefined);
                    }}
                    onPlay={() => setStarted(true)}
                    onError={() => setBroken(true)}
                    onPause={(e) => {
                      if (source.current === e.currentTarget) savePosition(Math.round(e.currentTarget.currentTime * 1000));
                    }}
                    onTimeUpdate={(e) => {
                      if (
                        e.currentTarget !== source.current ||
                        !e.currentTarget.readyState ||
                        e.currentTarget.seeking
                      )
                        return;
                      const pos = Math.max(
                        0,
                        Math.min(duration - 1, Math.round(e.currentTarget.currentTime * 1000)),
                      );
                      if (feature) setPlayhead(pos);
                      else setAt(pos);
                    }}
                  />
                  {intro && (
                    <button type="button" className="cs-button sample-listen" onClick={() => {
                      const video = source.current;
                      if (!video) return;
                      video.focus({ preventScroll: true });
                      void video.play().catch(() => {
                        setStarted(true);
                        setMessage('Press Play on the video to listen.');
                      });
                    }}>
                      <Icon name="play" /> Play the countdown
                    </button>
                  )}
                  {caption && !intro && <p className="cs-caption-overlay">{caption.text}</p>}
                </div>
                {broken && (
                  <p role="alert">
                    Couldn’t open this video.{' '}
                    <button className="cs-quiet" onClick={() => source.current?.load()}>
                      Retry video
                    </button>
                  </p>
                )}
                <div className="cs-marker-bar" data-checking={!!feature && busy}>
                  <input
                    ref={marker}
                    type="range"
                    aria-label="Mark an instant"
                    disabled={busy}
                    aria-valuetext={discovery ? at / 1000 + ' s' : sec(at)}
                    min="0"
                    step="1"
                    max={duration - 1}
                    value={at}
                    onChange={(e) => mark(e.target.valueAsNumber)}
                    onKeyUp={(e) => savePosition(e.currentTarget.valueAsNumber)}
                    onPointerUp={(e) => savePosition(e.currentTarget.valueAsNumber)}
                    onKeyDown={(e) => {
                      if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                        e.preventDefault();
                        mark(Math.max(0, Math.min(duration - 1, at + (e.key === 'ArrowRight' ? 100 : -100))));
                      }
                    }}
                  />
                  {feature ? (
                    <svg className="sample-wave" aria-hidden="true" viewBox="0 0 480 100" preserveAspectRatio="none">
                      {feature.peaks.map((height, i) => (
                        <rect key={i} x={4 * i} y={(100 - height) / 2} width="2.6" height={height} rx="1"
                          fill={i / feature.peaks.length < playhead / duration ? 'var(--blue)' : 'currentColor'} />
                      ))}
                    </svg>
                  ) : discovery ? <Filmstrip key={selected.versionId} item={selected} /> : <span className="cs-marker-range" />}
                  {valid && !selected.visualOnly && (
                    <span
                      className="cs-cut-range"
                      style={{
                        left: (startMs * 100) / duration + '%',
                        width: ((endMs - startMs) * 100) / duration + '%',
                      }}
                    />
                  )}
                  <span className="cs-marker-diamond" style={{ left: (at * 100) / duration + '%' }} />
                </div>
                {!discovery && <div className="solo-title">
                  <h2>{selected.perspectiveLabel}</h2>
                  {feature && !intro && (
                    <button className="cs-quiet" disabled={busy} onClick={() => {
                      if (source.current) mark(Math.min(duration - 1, Math.round(source.current.currentTime * 1000)));
                    }}>Mark this frame</button>
                  )}
                  {feature && at !== feature.instantMs && (
                    <button className="pop-reset" disabled={busy} onClick={() => {
                      setManual(null);
                      mark(feature.instantMs);
                    }}>Return to pop</button>
                  )}
                  <span className="cs-tabular">
                    {feature ? (at === feature.instantMs ? 'Pop marked at ' : 'Marked at ') + sec(at) : sec(at) + ' / ' + sec(duration)}
                  </span>
                </div>}
                {canSearch && (
                  <div className="discovery-selection">
                    <span><Icon name="clock" />{valid ? sec(startMs) + ' – ' + sec(endMs) : 'Check timing'}</span>
                    <button type="button" ref={searchToggle} aria-expanded={editingSearch}
                      className={editingSearch ? 'cs-quiet' : 'cs-button cs-button--primary'}
                      disabled={busy || (broken && !editingSearch)}
                      onClick={() => {
                        source.current?.pause();
                        if (editingSearch) allow(undefined);
                        setEditingSearch(!editingSearch);
                      }}>
                      <Icon name={editingSearch ? 'close' : 'frames'} />
                      {editingSearch ? 'Close search' : 'Find another angle'}
                    </button>
                  </div>
                )}
              </div>
              {!singleIntro && (!canSearch || searchOpen) && <div className="solo-panel" data-found={!!matchedFeature}>
                {intro ? (
                  <div className="sample-brief">
                    <h2>{feature.question}</h2>
                    <p><Icon name="sound" />Listen for the pop or follow the captions.</p>
                    <button className="sample-skip" type="button" onClick={() => {
                      setStarted(true);
                      requestAnimationFrame(() => document.getElementById('solo-question')?.focus());
                    }}>Skip to search</button>
                  </div>
                ) : selected.visualOnly ? (
                  <>
                    <h2>Watch without sound</h2>
                    <p>No audio track. This video stays private and can’t be matched by sound.</p>
                    <a className="cs-button cs-button--secondary" href="#recordings">Open library</a>
                  </>
                ) : !state.enabled ? (
                  introduction
                ) : (
                  <>
                    {feature && !matchedFeature && searches !== 0 && (
                      <div className="sample-step">
                        <h2>Find the other camera</h2>
                        <p>We compare the sound at the red mark. Your question is a private note.</p>
                      </div>
                    )}
                    {searchOpen && !prepared && <>
                      <h2>Find another angle</h2>
                      <p>Pause on a sound both cameras caught.</p>
                    </>}
                    {prepared && !feature && <h2>
                      {searches === 0 && !busy
                        ? result?.match
                          ? 'Another angle found'
                          : 'Your discoveries'
                        : 'Find the other angle'}
                    </h2>}
                    {prepared && !feature && searches !== 0 && (
                      <p>
                        {challenge ? 'Try the first eight seconds after the pop.'
                          : selected.perspectiveLabel === 'Before the countdown'
                          ? 'Someone started the countdown early. Can you spot them in another recording?'
                          : 'Pause on a sound both cameras caught.'}
                      </p>
                    )}
                    {searches === 0 && !busy ? (
                      !result?.match && (
                        <p role="status">
                          No searches left this visit. You can still open <a href="#wishes">your wishes</a>.
                        </p>
                      )
                    ) : (
                      <form
                        onKeyDown={(e) => {
                          if (canSearch && !busy && e.key === 'Escape') {
                            e.preventDefault();
                            setEditingSearch(false);
                            allow(undefined);
                            searchToggle.current?.focus();
                          }
                        }}
                        ref={canSearch ? revealSearchForm : undefined}
                        aria-busy={busy}
                        onSubmit={(e) => {
                          e.preventDefault();
                          void search();
                        }}
                      >
                        {(!discovery || canSearch) && <>
                        <label className={discovery ? 'cs-sr-only' : 'cs-field'} htmlFor="solo-question">
                          {feature ? 'Your question' : 'Name your wish (optional)'}
                        </label>
                        <input
                            id="solo-question"
                            className="cs-input"
                            value={question}
                            readOnly={busy}
                            placeholder={discovery ? 'Name your wish (optional)' : 'A reminder for later'}
                            maxLength={280}
                            onChange={(e) => {
                              setQuestion(e.target.value);
                              setResult(null);
                            }}
                          />
                        <div className="window-summary">
                          <strong>{sec(startMs)} – {sec(endMs)}</strong>
                          <button
                            type="button"
                            className="cs-quiet"
                            disabled={busy}
                            aria-expanded={!!manual}
                            onClick={() => {
                              setManual(manual ? null : [String(startMs / 1000), String(endMs / 1000)]);
                              setResult(null);
                            }}
                          >
                            {manual ? 'Auto timing' : 'Adjust timing'}
                          </button>
                        </div>
                        {manual && (
                          <div className="solo-range">
                            {['Start (s)', 'End (s)'].map((label, i) => (
                              <label className="cs-field" key={label}>
                                {label}
                                <input
                                  className="cs-input"
                                  type="number"
                                  disabled={busy}
                                  step="0.001"
                                  min="0"
                                  max={duration / 1000}
                                  value={manual[i]}
                                  onChange={(e) => {
                                    setManual(
                                      i === 0 ? [e.target.value, manual[1]] : [manual[0], e.target.value],
                                    );
                                    setResult(null);
                                  }}
                                />
                              </label>
                            ))}
                          </div>
                        )}
                        {!valid && (
                          <p role="alert">Include the marked instant in a selection of up to ten seconds.</p>
                        )}
                        </>}
                        {!matchedFeature && state.planner &&
                          state.status !== 'interrupted' &&
                          state.status !== 'collection' &&
                          (feature || state.indexed >= withSound) && (
                            <PlanningConsent
                              compact={!!feature || discovery}
                              busy={busy}
                              allowed={allowed === state.planner}
                              change={(v) => allow(v ? state.planner : undefined)}
                            />
                          )}
                        {matchedFeature ? null : state.status === 'collection' ? (
                          <CollectionPause client={client} refresh={async () => { await load(); }} />
                        ) : state.status === 'interrupted' ? (
                          enable
                        ) : state.agentHeld && state.indexed < withSound ? (
                          <a href="#account">Check your Sprite in Account</a>
                        ) : openingPending || state.indexed < withSound ? (
                          <p role="status" className={feature ? 'sample-index' : undefined}>
                            Preparing sound <span className="cs-stamp">{state.indexed} of {state.total} ready</span>
                          </p>
                        ) : (
                          <button
                            type="submit"
                            className={
                              'cs-button ' +
                              (result?.match || result?.wish ? 'cs-button--secondary' : 'cs-button--primary')
                            }
                            disabled={
                              broken || !valid || busy || !!(state.planner && allowed !== state.planner)
                            }
                          >
                            <Icon name="frames" />
                            {busy ? (feature ? 'Matching sound…' : 'Checking…') : result?.match ? 'Search again' : 'Search my library'}
                          </button>
                        )}
                      </form>
                    )}
                    {currentAnswer && 'error' in currentAnswer && (
                      <p className="cs-alert" role="alert" ref={revealSearchNotice}>
                        {currentAnswer.error}
                      </p>
                    )}
                    {matchedFeature ? (
                      <div role="status" className="sample-found">
                        <h2>Found the other angle.</h2>
                        <p className="cs-metadata"><span><strong>{matchedFeature.supportCount}</strong> sound landmarks</span><span className="cs-tabular">{sec(matchedFeature.endMs - matchedFeature.startMs)} of overlap</span></p>
                      </div>
                    ) : result && <p role="status" ref={revealSearchNotice}>{explanations[result.status]}</p>}
                    {result?.strategy && !matchedFeature && (
                      <AgentPlan strategy={result.strategy} expanded={!!result.expanded} />
                    )}
                    {result?.match && (
                      <button
                        className="cs-button cs-button--primary"
                        autoFocus={!!matchedFeature}
                        onClick={() =>
                          watch(
                            result.match!,
                            true,
                            result.strategy
                              ? { strategy: result.strategy, expanded: !!result.expanded }
                              : undefined,
                          )
                        }
                      >
                        Show both sides
                      </button>
                    )}
                    {matchedFeature && result?.strategy && (
                      <ActivityDialog label="How the search worked" icon="info">
                        <AgentPlan strategy={result.strategy} expanded={!!result.expanded} />
                        <ul className="cs-facts">
                          <li><Icon name="sound" /><span><strong>{matchedFeature.supportCount} sound landmarks</strong> aligned with a {sec(Math.abs(matchedFeature.offsetMs))} shift</span></li>
                          <li><Icon name="lock" /><span>Your question stays here.</span></li>
                        </ul>
                      </ActivityDialog>
                    )}
                    {result?.wish && showWish(result.wish)}
                  </>
                )}
              </div>}
            </div>
          )}
          {/* Keep account speech drafts and their recording picker mounted.
              Only the sample can omit the entire hidden preview list. */}
          {!challenge && !(prepared && searchOpen) && <div className={discovery ? 'discovery-side' : undefined} hidden={searchOpen}>
          {singleIntro && <div className="solo-panel">{introduction}</div>}
          {state.enabled && !feature && (selected || state.status === 'collection') && (
            <section className="solo-find" id="personal-matches" tabIndex={-1} aria-label="Automatic matches"
              ref={section => {
                if (!section || !discovery || prepared || location.search !== '?angles=sample') return;
                history.replaceState(null, '', '/app#discoveries');
                requestAnimationFrame(() => {
                  if (section.isConnected) {
                    section.focus({preventScroll:true});
                    section.scrollIntoView({block:'center'});
                  }
                });
              }}>
              <div className="row-title">
                <h2>Matching moments</h2>
                {pending.length > 0 && <a href="#wishes">Wishes{pending.length ? ' (' + pending.length + ')' : ''}</a>}
              </div>
              {prepared && hits.length > 0 && <p className="cs-hint">Automatic discovery from a prepared part of the countdown. Choose “Find another angle” to search a moment yourself.</p>}
              {state.agentHeld && !hits.length ? (
                <p role="status">Automatic checks are on hold. <a href="#account">Check your Sprite in Account</a></p>
              ) : state.status === 'collection' && !hits.length ? (
                <>
                  <p>We’ll look for new angles once your library is up to date.</p>
                </>
              ) : state.status === 'indexing' ? (
                <p role="status">Looking for other angles in your library…</p>
              ) : state.status === 'interrupted' ? (
                <p role="alert">We couldn’t finish checking the library. Try checking again.</p>
              ) : !hits.length ? (
                <p>
                  {withSound < 2
                    ? withSound < recordings.length ? 'You need two videos with sound to compare angles.' : 'Add a second video to compare both recordings.'
                    : 'No clear overlap yet. Try marking a sound you remember.'}
                </p>
              ) : (
                <div className="discovery-matches">
                  {hits.map((m) => {
                    const item = find(m.sourceVersionId);
                    const other = find(m.targetVersionId);
                    if (!item || !other) return null;
                    return (
                      <MatchPreview key={[m.sourceId, m.targetId, m.startMs].join('/')}
                        source={item} target={other} match={m} watch={watch} />
                    );
                  })}
                </div>
              )}
            </section>
          )}
          {!feature && recordings.length > 1 && (
            <section className="solo-find">
              <div className="row-title">
                <h2>Recordings</h2>
              </div>
              <div className="solo-strip">
                {recordings.map((item) => (
                  <button
                    key={item.versionId}
                    aria-pressed={item === selected}
                    disabled={busy}
                    onClick={() => {
                      setTarget(undefined);
                      choose(item);
                      window.scrollTo(0, 0);
                    }}
                  >
                    <video
                      muted
                      playsInline
                      preload="metadata"
                      aria-hidden="true"
                      src={media(item) + '#t=0.2'}
                    />
                    <span>{item.perspectiveLabel}<small aria-hidden="true">{clipTime(item.durationMs)}</small></span>
                    {item === selected && <Icon name="check" />}
                  </button>
                ))}
              </div>
            </section>
          )}
          {speechOnly && memoryFinder}
          {state.enabled && !home && !prepared && (
            <div className="solo-privacy">
              {confirm ? (
                <>
                  <p>
                    Remove private discovery results, patterns and wishes? Your original videos and friend
                    permissions will stay in place. {state.memory?.modes.length ? 'Word search stays on. You can erase it separately in Search settings.' : ''}
                  </p>
                  <button className="cs-quiet" onClick={() => setConfirm(false)}>
                    Keep discovery on
                  </button>
                  <button
                    className="cs-quiet"
                    disabled={busy}
                    onClick={() => void change('settings', { enabled: false })}
                  >
                    Turn off and remove
                  </button>
                </>
              ) : (
                <button className="cs-quiet" onClick={() => setConfirm(true)}>
                  <Icon name="lock" />
                  Turn off private discovery
                </button>
              )}
            </div>
          )}
          </div>}
          </div>
        </>
      )}
      {play ? (
        <People value={{ local: true, a: 'Camera 1', b: 'Camera 2' }}>
          <BothSides
            afterPlayback={afterPlayback}
            onViewed={onViewed}
            session={play}
            selectedMs={play.personal!.match.instantMs}
            cues={tracks[play.personal!.match.sourceVersionId] ?? []}
          />
        </People>
      ) : children}
    </div>
  );
}
