import { useRef, useState, type FormEvent } from 'react';
import { memoryModes, type MemoryHit, type MemoryMode, type MemoryStatus } from '@shared/memory';
import { ClientApiError, type ApiClient } from './client';
import { Icon } from './Identity';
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
  if (!status.available && !enabled) return null;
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
            Search data, including any transcripts, stays here until you remove the recording or turn off word
            search. Changing sources rebuilds this data. Original videos and captions stay in your library.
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
