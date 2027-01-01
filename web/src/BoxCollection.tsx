import { useEffect, useRef, useState } from 'react';
import { Icon } from './Identity';
import { ActivityDialog } from './ActivityDialog';
import { Choices } from './Choices';
import { ClientApiError, type CountershotClient } from './client';
import './box-collection.css';

type Scope = { roots: string[]; exclude: string[] };
type State = {
  grant: 'root_readonly' | 'root_readwrite';
  status: 'ready' | 'off' | 'reconnect' | 'revoking';
  phase: string;
  revision: string | null;
  selection: Scope | null;
  imported: number;
  skipped: number;
  duplicates: number;
  removed: number;
  unsupported?: number;
  size?: number;
  exports?: number;
  unknown?: number;
  total: number | null;
  checked: number | null;
};
type Entry = { type: 'folder' | 'file'; name: string; id: string };
type Page = { items: Entry[]; cursor: string | null };
const root: Entry = { id: '0', type: 'folder', name: 'My Box' };
const empty: Scope = { roots: [], exclude: [] };
const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
function importStatus(s: State) {
  if (s.status === 'revoking') return 'Access paused. Finish disconnecting Box.';
  if (s.status === 'reconnect') return 'Sign in again to resume checks.';
  if (s.status === 'off') return 'Import videos from your folders';
  if (s.phase === 'choose') return 'Choose folders to start importing.';
  if (s.phase === 'quota') return 'Library full. Free up space to continue.';
  if (s.phase === 'retry') return 'Check interrupted. We’ll try again.';
  if (s.phase === 'checking')
    return s.total === null ? 'Checking folders…' : `Checking ${s.imported + s.skipped} of ${s.total} videos`;
}

function ImportSummary({ state: s }: { state: State }) {
  const progress = importStatus(s);
  if (progress) return <p role="status">{progress}</p>;
  const { unsupported = 0, size = 0, exports = 0, unknown = 0 } = s;
  // Older servers only explain duplicates and local deletions.
  const other = s.skipped - s.duplicates - s.removed - unsupported - size - exports - unknown;
  const reasons = [
    { count: unsupported, label: 'Unsupported format' },
    { count: size, label: 'Invalid file size' },
    { count: unknown, label: 'Unknown reason' },
    { count: s.duplicates, label: s.duplicates === 1 ? 'Duplicate' : 'Duplicates' },
    { count: s.removed, label: 'Removed here' },
    { count: exports, label: exports === 1 ? 'Saved export' : 'Saved exports' },
    { count: other, label: 'Other skipped files' },
  ].filter(({ count }) => count > 0);
  const denied = s.phase === 'download_denied';
  const inline = reasons.length <= 2 && !unsupported && !size && !unknown && other <= 0;
  return (
    <>
      <p role="status" className="box-stats">
        <span>Imported {s.imported === 1 ? '1 video' : s.imported + ' videos'}</span>
        {inline && reasons.map(({ label, count }) => <span key={label}>{count} {label.toLowerCase()}</span>)}
        {!denied && !!s.checked && (
          <time dateTime={new Date(s.checked).toISOString()}>Checked {new Date(s.checked).toLocaleString(undefined, {
            month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
          })}</time>
        )}
      </p>
      {denied && <p className="box-denied" role="alert">Box blocked a download. Check access or exclude the video.</p>}
      {!inline && s.skipped > 0 && (
        <ActivityDialog icon="info" label={'Review ' + s.skipped + (s.skipped === 1 ? ' skipped file' : ' skipped files')} title="Skipped imports">
          <dl className="box-reasons">
            {reasons.map(({ count, label }) => (
              <div key={label}><dt>{label}</dt><dd>{count}</dd></div>
            ))}
          </dl>
          {(unsupported > 0 || size > 0) && (
            <p className="cs-note"><Icon name="camera" />
              <span>Replace invalid files with H.264 MP4s under 30 MiB (AAC for sound) or exclude them in Manage.</span>
            </p>
          )}
        </ActivityDialog>
      )}
    </>
  );
}
export function BoxCollection({ client, count, changed }: { client: CountershotClient; count: number; changed: () => void }) {
  const [state, set] = useState<State>(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const [basis, setBasis] = useState<State>();
  const [conflict, setConflict] = useState(false);
  const stale = !!basis && (conflict || basis.revision !== state?.revision ||
    basis.status !== state?.status || basis.grant !== state?.grant);
  const review = useRef<HTMLButtonElement>(null);
  const [view, show] = useState<'about' | 'pick' | 'remove' | null>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const [scope, edit] = useState<Scope>(empty),
    [trail, move] = useState<Entry[]>([root]),
    [page, list] = useState<Page>();
  const [reload, retry] = useState(0);
  const update = useRef(changed),
    signature = useRef('');
  useEffect(() => {
    update.current = changed;
  }, [changed]);
  useEffect(() => {
    // The library can stay mounted behind Wishes during a connection change.
    const onReturn = () => {
      if (location.hash === '#recordings') retry((i) => i + 1);
    };
    window.addEventListener('hashchange', onReturn);
    return () => window.removeEventListener('hashchange', onReturn);
  }, []);
  useEffect(() => {
    let done = false,
      timer: number;
    async function poll() {
      let next = 30000;
      try {
        const { data } = await client.request<State>('/api/box', { background: true });
        if (done) return;
        const sig = [
          data.status, data.phase, data.checked, data.revision, data.imported, data.skipped,
          data.duplicates, data.removed, data.unsupported, data.size, data.exports, data.unknown,
        ].join('/');
        if (signature.current && signature.current !== sig) update.current();
        signature.current = sig;
        set(data);
        if (data.phase === 'checking') next = 2500;
        if (location.hash === '#recordings' && location.search.startsWith('?box=')) {
          const ok = location.search === '?box=connected';
          history.replaceState(null, '', '/app#recordings');
          if (ok && data.status === 'ready') {
            setBasis(data);
            edit(data.selection ?? empty);
            show('pick');
          } else fail('Box wasn’t connected. Try again when you’re ready.');
        }
      } catch {
        if (!done) fail('Can’t reach Box settings. Check your connection and retry.');
      }
      if (!done) timer = window.setTimeout(poll, next);
    }
    void poll();
    return () => {
      done = true;
      window.clearTimeout(timer);
    };
  }, [client, count, reload]);
  const folder = trail.at(-1)!;
  const all = scope.roots.includes('0'),
    inside = trail.some((f) => scope.roots.includes(f.id));
  useEffect(() => {
    if (!view) return;
    const el = dialog.current!;
    if (!el.open) el.showModal();
    el.scrollTop = 0;
    if (!stale) el.querySelector<HTMLButtonElement>('header button')?.focus({ preventScroll: true });
  }, [view, stale]);
  useEffect(() => {
    if (stale && !busy) review.current?.focus();
  }, [busy, stale]);
  useEffect(() => {
    if (view !== 'pick' || stale) return;
    let active = true;
    client
      .request<Page>('/api/box/folders?folder=' + folder.id)
      .then((r) => {
        if (active) list(r.data);
      })
      .catch(async () => {
        if (!active) return;
        // A folder read itself can be the first request to lose the grant.
        // Refresh the library immediately instead of waiting for the poll.
        const latest = await client.request<State>('/api/box', { background: true }).catch(() => undefined);
        if (!active) return;
        if (latest?.data.status === 'reconnect') {
          set(latest.data);
          setBasis(latest.data);
          list(undefined);
          move([root]);
          fail('');
          show('about');
          update.current();
        } else fail('Couldn’t open this folder. Go back or try again.');
      });
    return () => {
      active = false;
    };
  }, [client, view, folder.id, reload, stale]);
  async function act(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      await fn();
    } catch (e) {
      if (e instanceof ClientApiError && e.code === 'conflict') {
        setConflict(true);
        retry((i) => i + 1);
        return;
      }
      fail(e instanceof ClientApiError ? e.message + ' ' + e.action : 'Connection interrupted. Try again.');
    } finally {
      wait(false);
    }
  }
  function close() {
    dialog.current?.close();
    show(null);
    setBasis(undefined);
    setConflict(false);
    move([root]);
    list(undefined);
    fail('');
    retry((i) => i + 1);
  }
  function post(action: string) {
    if (!basis || stale) return;
    void act(async () => {
      const { data } = await client.request<State>('/api/box/' + action, {
        method: 'POST',
        body: { revision: basis.revision, ...(action === 'scope' ? scope : {}) },
      });
      set(data);
      close();
      update.current();
    });
  }
  function open(current: State) {
    setBasis(current);
    setConflict(false);
    edit(current.selection ?? empty);
    move([root]);
    list(undefined);
    fail('');
    show(current.status === 'ready' ? 'pick' : current.status === 'revoking' ? 'remove' : 'about');
  }
  function reviewLatest() {
    void act(async () => {
      const { data } = await client.request<State>('/api/box');
      set(data);
      open(data);
      retry((i) => i + 1);
    });
  }
  const issue = error && (
    <p role="alert" className="cs-alert">
      {error}{' '}
      <button
        className="cs-quiet"
        onClick={() => {
          fail('');
          retry((i) => i + 1);
        }}
      >
        Retry
      </button>
    </p>
  );
  if (!state) return issue || null;
  const ready = state.status === 'ready';
  return (
    <div className="box-link">
      <div className="box-line">
        <div className="box-source">
          <Icon name="folder" />
          <div>
            <strong>{state.status === 'off' ? 'Videos from Box' : 'Box'}</strong>
            <ImportSummary state={state} />
          </div>
        </div>
        <button type="button" className="cs-button cs-button--secondary" onClick={() => open(state)}>
          {ready
            ? state.selection
              ? 'Manage'
              : 'Choose folders'
            : state.status === 'off'
              ? 'Connect Box'
              : state.status === 'reconnect'
                ? 'Reconnect'
                : 'Disconnect'}
        </button>
      </div>
      {!view && issue}
      <dialog
        className="box-picker"
        ref={dialog}
        aria-labelledby="box-title"
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}
      >
        <header>
          <h2 id="box-title">
            {stale ? 'Box settings changed' : view === 'about' ? (state.status === 'reconnect' ? 'Reconnect Box' : 'Connect Box') : view === 'remove' ? 'Disconnect Box?' : 'Your Box videos'}
          </h2>
          <button type="button" aria-label="Close Box settings" disabled={busy} onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        {stale && (
          <>
            <p role="status">Review the latest selection before making changes.</p>
            {issue}
            <footer>
              <button ref={review} type="button" className="cs-button cs-button--primary" disabled={busy} onClick={reviewLatest}>
                Review current settings
              </button>
              <button type="button" className="cs-quiet" disabled={busy} onClick={close}>Cancel</button>
            </footer>
          </>
        )}
        {!stale && view === 'about' && (
          <>
            <ul className="cs-facts">
              <li><Icon name="key" /><span>{state.grant === 'root_readwrite'
                ? 'Box requests account-wide read and write access. Countershot only reads files.'
                : 'Box asks to read files across your account. Some accounts block downloads.'}</span></li>
              <li><Icon name="folder" /><span>{state.status === 'reconnect' && state.selection
                ? 'Use the same Box account. We’ll check your saved folders before playback resumes.'
                : 'We copy videos you own in selected folders and check for new ones while you’re away.'}</span></li>
              <li><Icon name="lock" /><span>Originals stay in Box. Disconnect anytime in Library.</span></li>
            </ul>
            {issue}
            <footer>
              <button
                className="cs-button cs-button--primary"
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    const { data } = await client.request<{ url: string }>('/api/box/connect', {
                      method: 'POST',
                      body: { grant: state.grant },
                    });
                    const url = new URL(data.url);
                    if (url.origin !== 'https://account.box.com' || url.pathname !== '/api/oauth2/authorize' ||
                      url.searchParams.get('scope') !== state.grant)
                      throw Error();
                    location.assign(url.href);
                  })
                }
              >
                Continue to Box <Icon name="arrow" />
              </button>
              {state.status === 'reconnect' && (
                <button className="cs-quiet box-disconnect" disabled={busy} onClick={() => show('remove')}>
                  Disconnect
                </button>
              )}
            </footer>
          </>
        )}
        {!stale && view === 'remove' && (
          <>
            <ul className="cs-facts">
              <li><Icon name="close" /><span>Checks stop. Imported copies disappear from Library and their links and discoveries stop working.</span></li>
              <li><Icon name="lock" /><span>Box originals, separate uploads and copies saved by others stay intact.</span></li>
            </ul>
            {issue}
            <footer>
              <button
                className="cs-button cs-button--primary"
                disabled={busy}
                onClick={() => post('disconnect')}
              >
                Disconnect Box
              </button>
              <button disabled={busy} className="cs-quiet" onClick={close}>
                Cancel
              </button>
            </footer>
          </>
        )}
        {!stale && view === 'pick' && (
          <>
            <Choices label="Box library scope" hideLabel disabled={busy}
              value={all ? 'all' : 'folders'}
              onChange={(next) => edit({ ...scope, roots: next === 'all' ? ['0'] : [] })}
              options={[
                { value: 'folders', label: 'Selected folders' },
                { value: 'all', label: 'All videos I own' },
              ]} />
            <p className="box-scope">Includes new videos and subfolders you own.</p>
            {state.phase === 'download_denied' && (
              <div role="status" className="box-warning">
                <Icon name="info" />
                <span><strong>Box refused a download</strong>Uncheck the video or folder to resume searches.</span>
              </div>
            )}
            <div className="box-path">
              {trail.length > 1 && (
                <button
                  aria-label="Back to parent folder"
                  disabled={busy}
                  onClick={() => {
                    list(undefined);
                    fail('');
                    move(trail.slice(0, -1));
                  }}
                >
                  <Icon name="back" />
                </button>
              )}
              <strong>{folder.name}</strong>
              <span role="status">
                {all ? 'All owned videos' : scope.roots.length === 1 ? '1 folder selected' : scope.roots.length + ' folders selected'}
                {scope.exclude.length > 0 && ', ' + (scope.exclude.length === 1 ? '1 exclusion' : scope.exclude.length + ' exclusions')}
              </span>
            </div>
            {!page && !error && <p role="status">Opening folder…</p>}
            {page && !page.items.length && (
              <p className="cs-hint">No owned folders or MP4 videos here yet.</p>
            )}
            {page?.items.map((item) => {
              const dir = item.type === 'folder',
                key = item.type + ':' + item.id;
              const checked = inside ? !scope.exclude.includes(key) : dir && scope.roots.includes(item.id);
              return (
                <div className="box-entry" key={key}>
                  <label>
                    <input
                      type="checkbox"
                      disabled={busy || (!dir && !inside)}
                      checked={checked}
                      onChange={() =>
                        edit(
                          inside
                            ? { ...scope, exclude: toggle(scope.exclude, key) }
                            : {
                                ...scope,
                                roots: toggle(scope.roots, item.id),
                                exclude: scope.exclude.filter((e) => e !== key),
                              },
                        )
                      }
                    />
                    <Icon name={dir ? 'folder' : 'camera'} />
                    <span>{item.name}</span>
                  </label>
                  {dir && (
                    <button
                      disabled={busy || (inside && !checked)}
                      aria-label={'Open ' + item.name}
                      onClick={() => {
                        list(undefined);
                        fail('');
                        move([...trail, item]);
                      }}
                    >
                      <Icon name="arrow" />
                    </button>
                  )}
                </div>
              );
            })}
            {page?.cursor && (
              <button
                className="cs-quiet"
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    const result = await client.request<Page>(
                      '/api/box/folders?folder=' + folder.id + '&cursor=' + encodeURIComponent(page.cursor!),
                    );
                    list({ items: [...page.items, ...result.data.items], cursor: result.data.cursor });
                  })
                }
              >
                Show more
              </button>
            )}
            <ul className="cs-facts box-limits">
              <li><Icon name="camera" /><span>H.264 MP4 under 30 MiB with AAC for sound</span></li>
              <li><Icon name="sound" /><span>Events you join can compare sound. You approve each clip.</span></li>
              <li><Icon name="lock" /><span>{state.selection && 'Removing videos deletes local copies and ends clip access. '}Originals stay in Box.</span></li>
            </ul>
            {issue}
            <footer>
              <button
                className="cs-button cs-button--primary"
                disabled={busy || !scope.roots.length || !page}
                onClick={() => post('scope')}
              >
                {state.selection ? 'Save selection' : 'Add to library'}
              </button>
              {state.phase === 'checking' && <p role="status">Saving changes restarts this check.</p>}
              {state.selection && (
                <button
                  className="cs-quiet"
                  disabled={busy || state.phase === 'checking'}
                  onClick={() => post('check')}
                >
                  Check now
                </button>
              )}
              <button className="cs-quiet box-disconnect" disabled={busy} onClick={() => show('remove')}>
                Disconnect
              </button>
            </footer>
          </>
        )}
      </dialog>
    </div>
  );
}
