import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './Identity';
import { ClientApiError, type CountershotClient } from './client';

interface Status {
  search: { state: string; prepared: number; expected: number; insufficient: number; verifiedAt: string | null };
  collectionAlias: string;
  collectionRevision: number;
  source: 'box' | 'local';
  lastComplete: string | null;
  nextRun: string | null;
  failures: number;
  reason: string | null;
  state: 'paused' | 'incomplete' | 'complete' | 'idle';
  pausedCheckId: string | null;
  removal: string | null;
}
const display = (at: string) =>
  new Date(at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
export function Collection({ client }: { client: CountershotClient }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const serial = useRef(0);
  const load = useCallback(async () => {
    const id = ++serial.current;
    try {
      const res = await client.request<Status>('/api/collection/status', { background: true });
      if (id === serial.current) setStatus(res.data);
    } catch {
      if (id === serial.current) setStatus(null);
    }
  }, [client]);
  useEffect(() => {
    if (busy) return;
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => void load(), 5000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load, busy]);
  async function check(s: Status) {
    serial.current++;
    setBusy(true);
    setError('');
    const { collectionRevision, pausedCheckId } = s;
    try {
      const result = await client.request<Status>('/api/collection/' + (pausedCheckId ? 'resume' : 'check'), {
        method: 'POST',
        ifMatch: '"' + collectionRevision + '"',
        body: pausedCheckId ? { collectionRevision, pausedCheckId } : {},
      });
      setStatus(result.data);
    } catch (e) {
      setError(e instanceof ClientApiError ? e.message + ' ' + e.action : 'Check interrupted. Refresh the collection.');
    } finally {
      setBusy(false);
    }
  }
  if (!status)
    return (
      <p className="cs-hint" role="status">
        Checking collection status…
      </p>
    );
  const s = status;
  return (
    <section className="cs-panel cs-panel--wide cs-follow" aria-label="Collection checks">
      <div className="cs-section-head">
        <div>
          <p className="collection-source">
            <Icon name="folder" />{s.source === 'box' ? 'Box folder' : 'Local collection'}
          </p>
          <h2 id="collection-heading" className="cs-subheading">{s.collectionAlias}</h2>
        </div>
        <button type="button" className="cs-button cs-button--secondary" onClick={() => void check(s)} disabled={busy}>
          {busy ? 'Checking…' : s.pausedCheckId ? 'Resume check' : 'Check collection now'}
        </button>
      </div>
      <div role="status">
        <strong className="collection-state" data-state={s.state}>
          <Icon name={s.state === 'paused' ? 'pause' : s.state === 'complete' ? 'check' : 'clock'} />
          {s.state === 'paused' ? 'Checks paused' : s.state === 'incomplete' ? 'Check incomplete'
            : s.state === 'idle' ? 'No checks yet' : 'Check complete'}
        </strong>
        <dl className="follow-dates collection-dates">
          <div>
            <dt>Sound search</dt>
            <dd>{s.search.state === 'searchable'
              ? s.search.prepared ? 'Searchable' : 'No searchable sound yet'
              : s.search.state === 'incomplete' ? 'Incomplete' : 'Preparing'}</dd>
          </div>
          {!!s.search.expected && <div><dt>Sound windows</dt><dd>{s.search.prepared} of {s.search.expected} ready</dd></div>}
          {!!s.search.insufficient && <div><dt>Too little sound</dt><dd>{s.search.insufficient} skipped</dd></div>}
          {s.lastComplete && <div><dt>Last complete check</dt><dd>{display(s.lastComplete)}</dd></div>}
          {s.search.verifiedAt && !!s.search.expected && (!s.lastComplete || display(s.search.verifiedAt) !== display(s.lastComplete)) && (
            <div><dt>Last verified</dt><dd>{display(s.search.verifiedAt)}</dd></div>
          )}
          {s.nextRun && <div><dt>{s.state === 'incomplete' ? 'Retry eligible' : 'Next check'}</dt><dd>{display(s.nextRun)}</dd></div>}
        </dl>
      </div>
      {s.pausedCheckId ? (
        <p className="cs-note"><Icon name="info" />
          {s.reason?.startsWith('search_')
            ? 'Ask the operator to check Pinecone access, then resume.'
            : s.reason === 'storage'
              ? 'Ask the operator to free working space, then resume the check.'
              : s.source === 'box'
                ? 'Ask the operator to reconnect the same Box account. Changing accounts or folders requires a new pairing.'
                : 'Check your recordings and connection, then resume.'}
        </p>
      ) : null}
      {s.failures ? (
        <p className="cs-hint">Check the format and size of {s.failures === 1 ? 'one unreadable file' : s.failures + ' unreadable files'}.</p>
      ) : null}
      {s.removal ? <p className="cs-hint">Removal {s.removal}</p> : null}
      {error ? (
        <p className="cs-alert" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
