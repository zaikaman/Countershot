import { useEffect, useState } from 'react';
import type { ApiClient } from './client';
import { date, seconds } from './useEvents';
import type { FilmState } from '@shared/event-films';
import './box-films.css';
import { ActivityDialog } from './ActivityDialog';

type Receipt = {
  id: string;
  revision: number;
  state: FilmState;
  duration: number;
  at: number;
  combined: boolean;
  warning: boolean;
};
export function BoxHistory({ client }: { client: ApiClient }) {
  const [rows, show] = useState<Receipt[]>([]);
  const [issue, fail] = useState('');
  const [busy, wait] = useState('');
  const [generation, refresh] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    void client
      .request<{ items: Receipt[] }>('/api/box/films/history', { signal: stop.signal, background: true })
      .then(({ data }) => {
        if (!stop.signal.aborted) {
          show(data.items);
          fail('');
        }
      })
      .catch(() => {
        if (!stop.signal.aborted) fail('Couldn’t check your Box save history.');
      });
    return () => stop.abort();
  }, [client, generation]);
  async function check(r: Receipt) {
    wait(r.id);
    fail('');
    try {
      await client.request('/api/box/films/' + r.id + '/decision', {
        method: 'POST',
        body: { action: 'check', revision: r.revision },
      });
      refresh((n) => n + 1);
    } catch {
      fail(
        'We couldn’t verify this file. Check the original Box connection and folder. No new file was sent.',
      );
    } finally {
      wait('');
    }
  }
  if (!rows.length && !issue) return null;
  return (
    <ActivityDialog icon="folder" title="Box save history"
      label={issue || rows.some((r) => r.state === 'checking' || r.warning)
        ? 'Review Box save issues' : 'Box save history'}>
      <div className="ev-receipts">
        <p>
          Last 50 saves in <strong>Countershot exports</strong>. Withdrawing playback leaves delivered files in Box.
        </p>
        {issue && (
          <p role="alert">
            {issue}{' '}
            <button className="cs-quiet" onClick={() => refresh((n) => n + 1)}>
              Refresh
            </button>
          </p>
        )}
        {rows.map((r) => (
          <article className="ev-copy" key={r.id}>
            <div>
              <strong>
                {r.combined ? 'Both angles' : 'Your clip'}<span className="cs-stamp">{seconds(r.duration)}</span>
              </strong>
              <p>
                {r.state === 'verified'
                  ? 'Verified on delivery'
                  : r.state === 'checking'
                    ? 'Delivery uncertain'
                    : 'Save stopped'}{' '}
                <time className="cs-stamp" dateTime={new Date(r.at).toISOString()}>{date(r.at)}</time>
              </p>
              {r.warning && <p>Box didn’t confirm revocation. Remove the export app in Box settings.</p>}
            </div>
            {r.state === 'checking' && (
              <button
                className="cs-button cs-button--secondary"
                disabled={!!busy}
                onClick={() => void check(r)}
              >
                {busy === r.id ? 'Checking…' : 'Check without resending'}
              </button>
            )}
          </article>
        ))}
      </div>
    </ActivityDialog>
  );
}
