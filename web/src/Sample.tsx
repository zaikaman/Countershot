import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ApprovedView } from '@shared/contracts';
import type { CaptionCue } from './Captions';
import { ApiClient, ClientApiError } from './client';
import { ReviewInbox } from './ReviewInbox';
import { BothSides } from './BothSides';
import type { Session } from './usePlayback';
import './styles.css';
import './sample.css';
import { Icon, Wordmark } from './Identity';

type Role = 'alex' | 'jo';
type Identity = { role: Role; csrfToken: string; generation: string };
type Clip = {
  recordingId: string;
  versionId: string;
  label: string;
  selectedMs: number;
  durationMs: number;
  cues: CaptionCue[];
};
type Library = {
  items: Clip[];
  pairAlias: string;
  wishId?: string;
  staging: string;
  attribution: string;
  role: Role;
  generation: string;
};
type Wish = {
  state: string;
  wishId: string;
  sourceVersionId: string;
  selectedMs: number;
  release?: ApprovedView;
};
type Proposal = { wish: Wish; tag: string };
type Grant = { grantAlias: string; label: string; revision: number; status: string };
type Workspace = { client: ApiClient; library: Library; initial: Proposal | null };
const primary = 'cs-button cs-button--primary',
  secondary = 'cs-button cs-button--secondary';

function Contributor({ client }: { client: ApiClient }) {
  const [shares, setShares] = useState<Grant[]>([]);
  const [message, setMessage] = useState('');
  const refresh = useCallback(() => {
    client
      .request<{ items: Grant[] }>('/api/grants', { background: true })
      .then((r) => setShares(r.data.items.filter((g) => g.status === 'active')))
      .catch(() => setShares([]));
  }, [client]);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [refresh]);
  return (
    <>
      <ReviewInbox client={client} active onAnnounce={refresh} />
      {shares.map((g) => (
        <div key={g.grantAlias} className="cs-section-head">
          <p>{g.label} · Shared with Alex</p>
          <button
            className={secondary}
            onClick={async () => {
              try {
                await client.request('/api/grants/' + g.grantAlias, {
                  method: 'DELETE',
                  ifMatch: String(g.revision),
                });
                setMessage('Access revoked.');
                refresh();
              } catch {
                setMessage('Could not confirm revocation. Check again.');
              }
            }}
          >
            Revoke access
          </button>
        </div>
      ))}
      <p role="status">{message}</p>
    </>
  );
}

function Requester({ client, library, initial, switchRole }: Workspace & { switchRole: () => void }) {
  const [proposal, setProposal] = useState(initial);
  const [clip, setClip] = useState(
    library.items.find((c) => c.versionId === initial?.wish.sourceVersionId) ?? library.items[0]!,
  );
  const [time, setTime] = useState(initial?.wish.selectedMs ?? clip.selectedMs);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [player, setPlayer] = useState<Session | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const video = useRef<HTMLVideoElement>(null),
    opener = useRef<HTMLButtonElement>(null);
  const source = (c: Clip) => client.url('/api/recordings/' + c.recordingId + '/media?version=' + c.versionId);
  const src = source(clip);
  const cue = clip.cues.find((c) => time >= c.startMs && time < c.endMs);
  const wish = proposal?.wish;
  const startMs = Math.max(0, Math.min(clip.durationMs - 10000, time - 5000));
  const locked = busy || wish?.state === 'review';
  const question =
    clip.label === 'The question'
      ? 'Who asked about the animal?'
      : clip.label === 'Another laugh'
        ? 'Who laughed the second time?'
        : 'Who laughed at the drawing?';
  function choose(next: Clip) {
    setClip(next);
    setTime(next.selectedMs);
    setPlaying(false);
    setProposal(null);
    setMessage('');
  }
  function togglePlayback() {
    const v = video.current!;
    if (!v.paused) v.pause();
    else void v.play().catch(() => setMessage('Could not play this recording. Try again.'));
  }
  function neighbor(direction: number) {
    const clips = library.items;
    if (clips.length < 2) return null;
    const other = clips[(clips.indexOf(clip) + direction + clips.length) % clips.length]!;
    return (
      <button
        className="sample-neighbor"
        disabled={locked}
        onClick={() => choose(other)}
        aria-label={'Choose ' + other.label}
      >
        <video
          aria-hidden="true"
          muted
          playsInline
          preload="metadata"
          disablePictureInPicture
          src={source(other) + '#t=' + other.selectedMs / 1000}
        />
        <span>
          <Icon name="back" />
        </span>
        <strong>{other.label}</strong>
      </button>
    );
  }
  async function search() {
    video.current?.pause();
    setBusy(true);
    setMessage('');
    try {
      const r = await client.request<Wish>('/api/wishes', {
        method: 'POST',
        body: {
          versionId: clip.versionId,
          pairAlias: library.pairAlias,
          startMs,
          endMs: startMs + 10000,
          selectedMs: Math.min(time, clip.durationMs - 1),
          confirmedQuestion: question,
        },
      });
      setProposal({ wish: r.data, tag: r.etag! });
    } catch (e) {
      setMessage(e instanceof ClientApiError ? e.message : 'Could not finish the search. Try again.');
    } finally {
      setBusy(false);
    }
  }
  function show() {
    if (!proposal || !wish?.release) return;
    const view = wish.release,
      original = video.current!;
    original.pause();
    setPlayer({
      client,
      view,
      tag: proposal.tag,
      base: '/api/wishes/' + wish.wishId,
      source: src,
      current: -1,
      original,
      play: false,
      close: (notice) => {
        setPlayer(null);
        if (notice) {
          setProposal(null);
          setMessage(notice);
        } else requestAnimationFrame(() => opener.current?.focus());
      },
      returnToOriginal: (elapsed, muted, volume) => {
        original.currentTime = (view.startA + elapsed) / 1000;
        original.muted = muted;
        original.volume = volume;
      },
    });
  }
  return (
    <div className="sample-stage">
      <div className="sample-intro">
        <h1 className="cs-heading">{question}</h1>
        <p className="cs-muted">
          {wish?.release
            ? 'Jo shared a clip. Play both cameras together to see what happened.'
            : wish?.state === 'review'
              ? 'The sound matched. Jo can now check the picture and choose what to share.'
              : 'Pick a moment in Alex’s video. We’ll compare ten seconds of sound with Jo’s recordings.'}
        </p>
      </div>
      <div className="cs-film-stage">
        {neighbor(-1)}
        <div className="cs-matte">
          <video
            className="cs-video"
            key={src}
            src={src}
            aria-label="Alex’s recording"
            muted={muted}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
            onError={() => setMessage('Could not load this recording. Try reloading the sample.')}
            playsInline
            disablePictureInPicture
            ref={video}
            onLoadedMetadata={(e) => {
              e.currentTarget.currentTime = (wish?.selectedMs ?? clip.selectedMs) / 1000;
            }}
            onTimeUpdate={(e) => setTime(Math.round(e.currentTarget.currentTime * 1000))}
          />
          <button
            className="sample-toggle"
            tabIndex={-1}
            aria-label={playing ? 'Pause recording' : 'Play recording'}
            onClick={togglePlayback}
          />
          <div className="sample-source">
            <Icon name="camera" /> Alex’s camera
          </div>
          {cue && <p className="cs-caption-overlay">{cue.text}</p>}
          <div className="sample-transport">
            <button aria-label={playing ? 'Pause video' : 'Play video'} onClick={togglePlayback}>
              <Icon name={playing ? 'pause' : 'play'} />
            </button>
            <span className="cs-tabular">{(time / 1000).toFixed(1)}s</span>
            <input
              type="range"
              min="0"
              max={clip.durationMs}
              step="100"
              value={time}
              aria-label="Recording time"
              aria-valuetext={(time / 1000).toFixed(1) + ' seconds'}
              style={{ backgroundSize: (time / clip.durationMs) * 100 + '% 4px' }}
              onChange={(e) => {
                video.current!.pause();
                video.current!.currentTime = e.target.valueAsNumber / 1000;
                setTime(e.target.valueAsNumber);
              }}
            />
            <span className="cs-tabular">{clip.durationMs / 1000}s</span>
            <button aria-label={muted ? 'Unmute video' : 'Mute video'} onClick={() => setMuted(!muted)}>
              <Icon name={muted ? 'mute' : 'sound'} />
            </button>
            {document.fullscreenEnabled && (
              <button
                aria-label="Toggle fullscreen"
                onClick={() => {
                  const action = document.fullscreenElement
                    ? document.exitFullscreen()
                    : video.current?.parentElement?.requestFullscreen();
                  void action?.catch(() => setMessage('Full screen is unavailable in this browser.'));
                }}
              >
                <Icon name="full" />
              </button>
            )}
          </div>
        </div>
        {neighbor(1)}
      </div>
      <div className="sample-controls">
        <label className="sample-select">
          <span className="cs-sr-only">Choose a moment</span>
          <select
            className="cs-input"
            disabled={locked}
            value={clip.versionId}
            onChange={(e) => choose(library.items.find((c) => c.versionId === e.target.value)!)}
          >
            {library.items.map((c) => (
              <option key={c.versionId} value={c.versionId}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        {wish?.state === 'review' ? (
          <>
            <button className={primary} onClick={switchRole}>
              <Icon name="swap" /> Review as Jo
            </button>
            <div className="sample-result" role="status">
              <h2 className="cs-subheading">Waiting for Jo</h2>
              <p className="cs-muted">As Jo, you can inspect the match, trim it or decline.</p>
              <button
                className={secondary}
                onClick={async () => {
                  try {
                    await client.request('/api/wishes/' + wish.wishId, {
                      method: 'DELETE',
                      ifMatch: proposal!.tag,
                    });
                    setProposal(null);
                    setMessage('Request cancelled.');
                  } catch {
                    setMessage('Check the request before trying again.');
                  }
                }}
              >
                Cancel request
              </button>
            </div>
          </>
        ) : wish?.release ? (
          <button className={primary} ref={opener} onClick={show}>
            <Icon name="frames" /> Show both sides
          </button>
        ) : (
          <>
            {wish && (
              <div className="sample-result" role="status">
                <h2 className="cs-subheading">
                  {wish.state === 'closed'
                    ? 'Request closed'
                    : wish.state === 'incomplete'
                      ? 'Search interrupted'
                        : wish.state === 'needs_input'
                          ? 'Try a different moment'
                          : 'No matching view'}
                </h2>
                {wish.state === 'needs_input' && (
                    <p className="cs-muted">The sound wasn’t clear enough to choose a view.</p>
                )}
                {wish.state === 'incomplete' && (
                  <p className="cs-muted">
                    We couldn’t finish comparing the sound. Try again or choose a different moment.
                  </p>
                )}
              </div>
            )}
            <button className={primary} disabled={busy} onClick={() => void search()}>
              <Icon name="frames" />
              {busy ? 'Comparing sound…' : 'Find another view'}
            </button>
          </>
        )}
        {message && <p role="status">{message}</p>}
      </div>
      {player && wish && <BothSides session={player} cues={clip.cues} selectedMs={wish.selectedMs} />}
    </div>
  );
}
function Sample() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [problem, setProblem] = useState('');
  const changes = useRef<BroadcastChannel | null>(null);
  const active = useRef<ApiClient | null>(null),
    serial = useRef(0);
  const change = useCallback(async (action: 'session' | 'role' | 'reset', body: object = {}) => {
    const id = ++serial.current;
    const old = active.current;
    setWorkspace(null);
    setProblem('');
    const client = new ApiClient('/sample');
    function lost() {
      if (id === serial.current) {
        serial.current++;
        client.clearPrivateState();
        setWorkspace(null);
        setProblem('This sample ended. Start again with a fresh session.');
      }
    }
    client.setSessionLostHandler(lost);
    try {
      const { data } = await (action === 'session' ? client : old!).request<Identity>('/api/' + action, {
        method: 'POST',
        body,
      });
      if (id !== serial.current) return;
      if (action !== 'session') changes.current?.postMessage('changed');
      old?.clearPrivateState();
      active.current = client;
      client.setCsrfToken(data.csrfToken);
      const { data: library } = await client.request<Library>('/api/fixtures');
      if (data.role !== library.role || data.generation !== library.generation) return lost();
      const current = library.wishId ? await client.request<Wish>('/api/wishes/' + library.wishId) : null;
      if (id === serial.current)
        setWorkspace({
          client,
          library,
          initial: current ? { wish: current.data, tag: current.etag! } : null,
        });
    } catch (e) {
      if (id !== serial.current) return;
      if (e instanceof ClientApiError && e.status === 401) lost();
      else setProblem(e instanceof ClientApiError ? e.message : 'Unable to load this sample.');
    }
  }, []);
  useEffect(() => {
    const start = () => void change('session');
    if (typeof BroadcastChannel !== 'undefined') {
      changes.current = new BroadcastChannel('countershot-sample');
      changes.current.onmessage = start;
    }
    start();
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) start();
    };
    window.addEventListener('pageshow', restore);
    return () => {
      changes.current?.close();
      window.removeEventListener('pageshow', restore);
      active.current?.clearPrivateState();
    };
  }, [change]);
  const role = workspace?.library.role;
  return (
    <div className="cs-page sample">
      <header className="cs-header">
        <Wordmark />
        <span className="cs-muted sample-label">Private sample</span>
        {workspace && (
          <div className="sample-switch">
            <strong aria-live="polite">Simulating {role === 'alex' ? 'Alex' : 'Jo'}</strong>
            <button
              className={secondary}
              onClick={() => void change('role', { role: role === 'alex' ? 'jo' : 'alex' })}
            >
              <Icon name="swap" /> Switch to {role === 'alex' ? 'Jo' : 'Alex'}
            </button>
            <button
              className="cs-quiet"
              onClick={() => void change('reset')}
              title="Reset sample"
              aria-label="Reset sample"
            >
              <Icon name="reset" />
              <span>Reset sample</span>
            </button>
          </div>
        )}
      </header>
      <main className="cs-workspace">
        {problem ? (
          <div role="alert">
            <p>{problem}</p>
            <button className={primary} onClick={() => void change('session', { fresh: true })}>
              Start new sample
            </button>
          </div>
        ) : !workspace ? (
          <p role="status">Opening sample…</p>
        ) : (
          <>
            {role === 'alex' ? (
              <Requester {...workspace} switchRole={() => void change('role', { role: 'jo' })} />
            ) : (
              <Contributor client={workspace.client} />
            )}
            <footer className="cs-muted">
              <p>
                This server ranks only these sample recordings by sound. Switching roles lets you try both
                sides of the decision. No personal accounts are connected.
              </p>
              <p>
                {workspace.library.staging} Reset clears choices and cuts. Sessions end after 30 idle minutes.
              </p>
              <p>
                {workspace.library.attribution} · <a href="https://groups.inf.ed.ac.uk/ami/corpus/">Source</a> ·{' '}
                <a href="https://creativecommons.org/licenses/by/4.0/">License</a>
              </p>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<Sample />);
