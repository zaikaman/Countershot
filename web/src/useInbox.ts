import type { MomentShare } from '@shared/group';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CountershotClient } from './client';
import type { WishSummary } from './WishStatus';

type Sender = { friend: { id: string; name: string; handle: string }; updatedAt: string };
export type Incoming = Sender & {
  reviewId: string;
  versionId: string;
  question: string;
  perspectiveLabel: string;
  instantOnBMs: number;
};
export type Sent = Sender & WishSummary;
export type Shared = Sender & {
  grantAlias: string;
  revision: number;
  expiry: string;
  label: string;
  durationMs: number;
};
export type Connection = { id: string; pairAlias: string; canAsk: boolean };
type Feed = {
  moments: MomentShare[];
  connections: Connection[];
  reviews: Incoming[];
  wishes: Sent[];
  shares: Shared[];
  unavailable: string[];
};
const empty: Feed = { moments: [], connections: [], reviews: [], wishes: [], shares: [], unavailable: [] };

export function useInbox(client: CountershotClient, enabled: boolean, trigger: string) {
  const [data, setData] = useState(empty);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const sequence = useRef({ value: 0 });
  const pending = useRef(false);
  const refresh = useCallback(
    async (background = false) => {
      if (!enabled || (background && pending.current)) return;
      const serial = ++sequence.current.value;
      pending.current = true;
      try {
        const response = await client.request<Feed>('/api/inbox', { background, cancelKey: 'inbox' });
        if (serial !== sequence.current.value) return;
        const next = response.data;
        setData((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
        setError(next.unavailable.length ? 'Some connections couldn’t be loaded. Retrying…' : '');
      } catch {
        if (serial === sequence.current.value) setError('Couldn’t refresh your inbox. Retrying…');
      } finally {
        if (serial === sequence.current.value) {
          pending.current = false;
          setLoaded(true);
        }
      }
    },
    [client, enabled],
  );
  useEffect(() => {
    if (!enabled) return;
    const active = sequence.current;
    const update = () => {
      if (!document.hidden) void refresh(true);
    };
    const first = window.setTimeout(() => void refresh(true), 0);
    const timer = window.setInterval(update, 2200);
    document.addEventListener('visibilitychange', update);
    return () => {
      active.value++;
      pending.current = false;
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [refresh, enabled, trigger]);
  return { ...data, error, loaded, refresh };
}
