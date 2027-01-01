import { useEffect, useRef, useState, type FormEvent } from 'react';
import { DraftPreview, type CaptionCue } from './Captions';
import type { SoloState } from '@shared/solo';
import { speechLanguages, type SpeechStatus, memoryModes, type MemoryHit, type MemoryMode, type MemoryStatus } from '@shared/memory';
import { ClientApiError, type ApiClient } from './client';
import { Icon } from './Identity';
import { Choices } from './Choices';
import { RecordingChoices } from './RecordingChoices';
import type { RecordingItem } from './Library';
import { mediaPath, seconds } from './useEvents';
import './memory.css';

const explain: Record<MemoryMode, string> = {
  captions: 'Captions you’ve added · MiniLM',
  speech: 'Spoken English in videos without captions · Whisper and MiniLM',
  sound: 'Sounds such as laughter · YAMNet and MiniLM',
  visual: 'Sampled frames and actions · CLIP',
};
function reason(r: MemoryHit['reasons'][number]) {
  switch (r.kind) {
    case 'visual':
      return 'Similar nearby frames';
    case 'sound':
      return 'Possible sound · ' + r.text;
    case 'speech':
      return 'Possible words · “' + r.text + '”';
    case 'caption':
      return 'Caption · ' + r.text;
  }
}
export function MemoryFinder({
  status,
  client,
  recordings,
  configure,
  open,
  sample,
  busy,
}: {
  status: MemoryStatus;
  client: ApiClient;
  recordings: RecordingItem[];
  sample: boolean;
  busy: boolean;
  configure: (modes: MemoryMode[]) => Promise<boolean>;
  open: (item: RecordingItem, at: number) => void;
}) {
  const [editing, edit] = useState(false);
  const [pending, wait] = useState(false);
  const [question, setQuestion] = useState('');
  const [hits, show] = useState<MemoryHit[]>();
  const [error, fail] = useState('');
  const seq = useRef(0);
  const enabled = status.modes.length > 0;
  const prepared = status.total === status.ready;
  const speech = !sample && status.speech && (
    <SpeechFinder client={client} status={status.speech} paused={!!status.paused}
      recordings={recordings.filter(r => !r.visualOnly)} open={busy ? undefined : open} />
  );
  if (!status.available && !enabled) return speech || null;
  async function setModes(modes: MemoryMode[]) {
    seq.current++;
    show(undefined);
    wait(false);
    fail('');
    if (await configure(modes)) {
      if (!modes.length) setQuestion('');
      edit(false);
    }
  }
  async function search(e: FormEvent) {
    e.preventDefault();
    if (pending || !question.trim()) return;
    const n = ++seq.current;
    wait(true);
    fail('');
    show(undefined);
    try {
      const { data } = await client.request<{ hits: MemoryHit[] }>('/api/solo/memory/find', {
        method: 'POST',
        body: { question },
      });
      if (n === seq.current) show(data.hits);
    } catch (err) {
      if (n === seq.current)
        fail(
          err instanceof ClientApiError
            ? err.message + ' ' + err.action
            : 'Search was interrupted. Try again or mark a moment below.',
        );
    } finally {
      if (n === seq.current) wait(false);
    }
  }
  return (
    <section className="memory" aria-label="Search by description">
      {speech}
      {!sample && (
        <div className="memory-bar">
          <button type="button" className="cs-quiet" aria-expanded={editing} onClick={() => edit(!editing)}>
            <Icon name={enabled ? 'lock' : 'discover'} />
            {enabled ? 'Search settings' : 'Find a moment with words'}
          </button>
          {!enabled && <span>Search by what you heard or saw.</span>}
        </div>
      )}
      {editing && (
        <form
          className="memory-settings"
          onSubmit={(e) => {
            e.preventDefault();
            const selected = new FormData(e.currentTarget);
            void setModes(memoryModes.filter((m) => selected.has(m)));
          }}
        >
          <h2>What can we look for?</h2>
          <p>
            Choose what Countershot can analyze in your current and future uploads. The models run on this
            server, including for Box videos you select. We discard these questions after each search.
            A wish you save separately keeps its title.
          </p>
          {memoryModes.map((m) => (
            <label key={m}>
              <input
                type="checkbox"
                name={m}
                defaultChecked={status.modes.includes(m)}
                disabled={busy || !status.available}
              />
              {explain[m]}
            </label>
          ))}
          <p>
            These local indexes stay here until you remove a recording or turn off word search.
            Changing sources rebuilds them. Withdraw Deepgram drafts separately for each recording.
          </p>
          <div className="memory-buttons">
            {status.available && (
              <button className="cs-button cs-button--primary" disabled={busy}>
                Save choices
              </button>
            )}
            {enabled && (
              <button
                type="button"
                className="cs-button cs-button--secondary"
                disabled={busy}
                onClick={() => void setModes([])}
              >
                Turn off and erase search data
              </button>
            )}
            <button type="button" className="cs-quiet" onClick={() => edit(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {enabled &&
        !editing &&
        (status.paused ? (
          <p role="status">Word search is paused until we can check your Box selection. <a href="#recordings">Open Library</a></p>
        ) : !status.available || status.failed ? (
          <p role="alert">
            Word search couldn’t finish. You can still mark a moment below.{' '}
            {status.available && !sample && (
              <button className="cs-quiet" disabled={busy} onClick={() => void setModes(status.modes)}>
                Retry
              </button>
            )}
          </p>
        ) : !status.total ? (
          <p>Add your first recording to search it with words.</p>
        ) : !prepared ? (
          <div className="memory-progress">
            <div role="status" aria-atomic="true">
              <strong>Preparing word search</strong>
              <span>{status.ready} of {status.total} ready</span>
            </div>
            <progress aria-label="Recordings ready for word search" value={status.ready} max={status.total} />
            {!sample && (
              <span className="cs-hint">You can close this tab. Come back to Discoveries to search your videos.</span>
            )}
          </div>
        ) : (
          <>
            <form className="memory-query" onSubmit={search}>
              <label>
                What do you remember?
                <input
                  type="search"
                  className="cs-input"
                  placeholder="A sound, a few words or a scene"
                  required
                  maxLength={200}
                  value={question}
                  onChange={(e) => {
                    seq.current++;
                    wait(false);
                    setQuestion(e.target.value);
                    show(undefined);
                    fail('');
                  }}
                />
              </label>
              <button className="cs-button cs-button--primary" disabled={!question.trim() || pending}>
                {pending ? 'Looking…' : 'Find moments'}
              </button>
            </form>
            {sample && (
              <p className="cs-hint">
                Search this sample’s prepared captions, sounds and frames. Your question runs here on the
                server.
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            {hits && (
              <div>
                <p role="status">
                  {hits.length
                    ? hits.length === 1
                      ? 'One possible moment · Select it to check the timing.'
                      : 'Possible moments · Select one to check the timing.'
                    : 'No clear result. Try different words or mark a moment below.'}
                </p>
                {hits.map((h) => {
                  const item = recordings.find((r) => r.versionId === h.versionId);
                  return (
                    item && (
                      <button
                        key={h.versionId + h.at}
                        className="memory-hit"
                        onClick={() => open(item, h.at)}
                      >
                        <video
                          playsInline
                          muted
                          preload="metadata"
                          aria-hidden="true"
                          src={mediaPath(item) + '#t=' + h.at / 1000}
                        />
                        <span>
                          <strong>
                            {item.perspectiveLabel} · {seconds(h.at)}
                          </strong>
                          {h.reasons.map((r) => (
                            <small key={r.kind}>{reason(r)}</small>
                          ))}
                          {h.reference && <small>{h.reference.direction==='after'?'After':'Before'} “{h.reference.text}” at {seconds(h.reference.at)}</small>}
                        </span>
                        <Icon name="arrow" />
                      </button>
                    )
                  );
                })}
              </div>
            )}
          </>
        ))}
    </section>
  );
}

function SpeechFinder({
  status,
  client,
  recordings,
  paused,
  open,
}: {
  status: SpeechStatus;
  client: ApiClient;
  recordings: RecordingItem[];
  paused: boolean;
  open?: ((item: RecordingItem, ms: number) => void) | undefined;
}) {
  const [id, select] = useState('');
  const [active, setActive] = useState(false);
  const tool = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const item = recordings.find((r) => r.versionId === id) ?? recordings[0];
  if (!item) return null;
  function switchSearch() {
    const video = active
      ? tool.current?.querySelector<HTMLVideoElement>('.speech-preview video')
      : tool.current?.closest('.solo')?.querySelector<HTMLVideoElement>('.solo-edit video');
    video?.pause();
    toggle.current?.focus({ preventScroll: true });
    setActive(!active);
    requestAnimationFrame(() => {
      if (toggle.current === document.activeElement) toggle.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  return (
    <div className="memory speech-tools" ref={tool} data-active={active}
      onKeyDown={(e) => {
        if (active && e.key === 'Escape' && !e.defaultPrevented) switchSearch();
      }}
    >
      <button type="button" ref={toggle} className="speech-switch" onClick={switchSearch}>
        <Icon name={active ? 'frames' : 'sound'} />
        {active ? 'Back to camera matching' : 'Search spoken words by language'}
      </button>
      <section hidden={!active} aria-label="Spoken words" className="speech-workspace">
        <h2>Spoken words</h2>
        <RecordingChoices recordings={recordings} client={client} item={item}
          onChange={(next) => select(next.versionId)} />
        <SpeechRecording
          key={item.recordingId + ':' + item.versionId + paused}
          item={item}
          client={client}
          status={status}
          paused={paused}
          open={active && open ? (ms) => {
            switchSearch();
            open(item, ms);
          } : undefined}
        />
      </section>
    </div>
  );
}

function SpeechRecording({
  item,
  client,
  status,
  paused,
  open,
}: {
  item: RecordingItem;
  client: ApiClient;
  status: SpeechStatus;
  paused: boolean;
  open?: ((ms: number) => void) | undefined;
}) {
  const { versionId } = item;
  const [local, setLocal] = useState<SpeechStatus>();
  const [baseline, setBaseline] = useState(status);
  const [language, choose] = useState('es');
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const [draft, preview] = useState<{
    cues: CaptionCue[]; hits: number[]; phrase: string; revision: string; query: number;
  }>();
  const sequence = useRef(0);
  const [sending, send] = useState(false);
  // Expose withdrawal while a slow submission is still waiting for the provider.
  useEffect(() => {
    if (!sending) return;
    const n = sequence.current;
    const refresh = setInterval(() => {
      void client
        .request<{ memory: MemoryStatus }>('/api/solo', { background: true })
        .then(({ data }) => {
          if (
            sequence.current === n &&
            data.memory.speech?.items.some((r) => r.versionId === versionId && r.state === 'working')
          )
            setLocal(data.memory.speech);
        })
        .catch(() => {
          /* The original submission reports the outcome. */
        });
    }, 750);
    return () => clearInterval(refresh);
  }, [client, sending, versionId]);
  const current = (s: SpeechStatus) => s.items.find((r) => r.versionId === versionId);
  const row = current(local ?? status);
  if (JSON.stringify(current(status)) !== JSON.stringify(current(baseline))) {
    setBaseline(status);
    setLocal(undefined);
    if (row?.revision !== current(status)?.revision) preview(undefined);
  }
  const revision = row?.revision ?? '';
  const validHit = (ms: number) => Number.isSafeInteger(ms) && ms >= 0 && ms < item.durationMs;
  async function useHit(ms: number, signal: AbortSignal) {
    if (!open || !draft || !revision || draft.revision !== revision || !draft.hits.includes(ms) || !validHit(ms)) return;
    fail('');
    try {
      // The signed-in owner's current snapshot includes only their own speech versions.
      const { data } = await client.request<SoloState>('/api/solo', { signal });
      if (signal.aborted) return;
      const latest = data.memory?.speech && current(data.memory.speech);
      if (data.status === 'collection' || data.memory?.paused || latest?.state !== 'ready' ||
          latest.revision !== draft.revision) {
        preview(undefined);
        fail('Speech access changed. Refresh your recordings and search again.');
        return;
      }
      open(ms);
    } catch {
      if (!signal.aborted) fail('Couldn’t check this recording. Try again.');
    }
  }
  async function act(action: 'find' | 'deepgram' | 'withdraw', phrase = '') {
    const n = ++sequence.current;
    send(action === 'deepgram');
    fail('');
    wait(true);
    preview(undefined);
    try {
      const body = { action, versionId, revision, language, phrase };
      const path = '/api/solo/memory/speech';
      if (action === 'find') {
        const { data } = await client.request<{ cues: CaptionCue[]; hits: number[] }>(path, {
          method: 'POST',
          body,
        });
        if (sequence.current === n) {
          const hits = data.hits.filter(validHit);
          if (hits.length !== data.hits.length) {
            fail('This draft has invalid timing. Refresh your recordings and try again.');
            return;
          }
          preview({ cues: data.cues, hits, phrase, revision, query: n });
        }
      } else {
        const { data } = await client.request<SpeechStatus>(path, { method: 'POST', body });
        if (sequence.current === n) setLocal(data);
      }
    } catch (e) {
      if (sequence.current === n) {
        fail(
          e instanceof ClientApiError
            ? e.message + ' ' + e.action
            : 'Speech search was interrupted. Try again.',
        );
        const fresh = await client.request<{ memory: MemoryStatus }>('/api/solo').catch(() => undefined);
        if (fresh && sequence.current === n) setLocal(fresh.data.memory.speech);
      }
    } finally {
      if (sequence.current === n) {
        ++sequence.current;
        wait(false);
        send(false);
      }
    }
  }
  return (
    <>
      {paused && <p>Speech search is paused until we can check your Box selection.</p>}
      {row?.state === 'ready' && !paused ? (
        <>
          <p className="draft-state">
            <Icon name="lock" /> Private Deepgram draft · {speechLanguages[row.language as keyof typeof speechLanguages]}
          </p>
          <form
            className="memory-query"
            onSubmit={(e) => {
              e.preventDefault();
              void act('find', String(new FormData(e.currentTarget).get('phrase')).trim());
            }}
          >
            <label>
              Spoken phrase
              <input
                className="cs-input"
                type="search"
                name="phrase"
                autoComplete="off"
                readOnly={busy}
                onChange={() => preview(undefined)}
                maxLength={200}
                placeholder="Leave blank to review all lines"
              />
            </label>
            <button className="cs-button cs-button--primary" disabled={busy}>
              {busy ? 'Searching…' : 'Search draft'}
            </button>
          </form>
          {draft && draft.revision === revision && (
            <DraftPreview key={draft.query} {...draft} src={mediaPath(item)} onUse={open ? useHit : undefined} />
          )}
        </>
      ) : row?.state === 'working' ? (
        <p role="status">Preparing your private draft…</p>
      ) : !status.enabled ? (
        <p>Deepgram is unavailable. You can still mark a moment manually.</p>
      ) : (
        !paused && (
          <>
            <p>
              Only this recording’s mono audio goes to Deepgram. We opt out of training and storage of
              audio and transcripts. Request metadata may remain.
            </p>
            <Choices label="Spoken language" disabled={busy} value={language} onChange={choose}
              options={Object.entries(speechLanguages).map(([value, label]) => ({ value, label }))} />
            <div className="memory-query">
              <button
                className="cs-button cs-button--primary"
                disabled={busy}
                onClick={() => void act('deepgram')}
              >
                {busy ? 'Preparing draft…' : 'Send audio to Deepgram'}
              </button>
            </div>
            <p className="cs-hint">Withdraw anytime to erase the draft and its index here. Saved captions stay private and unchanged.</p>
          </>
        )
      )}
      {row && row.state !== 'off' && (
        <div className="memory-buttons">
          <button className="cs-quiet" onClick={() => void act('withdraw')}>
            Withdraw and erase speech
          </button>
        </div>
      )}
      {row?.state === 'off' && <p role="status">Speech withdrawn. Your saved captions are unchanged.</p>}
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        row?.state === 'failed' && <p role="alert">No draft was saved. Try again when ready.</p>
      )}
    </>
  );
}
