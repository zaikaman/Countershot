import { useEffect, useRef, useState } from 'react';
import type { EventAction, EventHome } from '@shared/events';
import { ClientApiError, type ApiClient } from './client';
import type { RecordingItem } from './Library';

export function eventError(e: unknown) {
  return e instanceof ClientApiError
    ? e.message + ' ' + e.action
    : 'Couldn’t confirm that change. Check your connection and refresh to see what was saved.';
}
export const mediaPath = (item: RecordingItem) =>
  '/api/recordings/' +
  encodeURIComponent(item.recordingId) +
  '/media?version=' +
  encodeURIComponent(item.versionId);
export const seconds = (value: number) => Number((value / 1000).toFixed(3)) + ' s';
export const date = (value: number) =>
  new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
export type EventFeed = ReturnType<typeof useEvents>;

export function useEvents(client: ApiClient, enabled: boolean, active: boolean) {
  const [home, setHome] = useState<EventHome>();
  const [checking, setChecking] = useState<ReadonlySet<string>>();
  const [failure, setFailure] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<EventAction['action']>();
  const sequence = useRef(0);
  const lock = useRef(false);
  const [revision, refresh] = useState(0);
  const [issued, issue] = useState<{ id: string; token: string; until: number | null }>();
  useEffect(() => {
    if (!enabled || busy) return;
    let timer: number;
    const stop = new AbortController();
    const poll = async () => {
      if (!document.hidden && !lock.current) {
        const id = ++sequence.current;
        try {
          const { data } = await client.request<EventHome>('/api/events', {
            signal: AbortSignal.any([stop.signal, AbortSignal.timeout(8000)]),
            background: true,
          });
          if (stop.signal.aborted) return;
          if (id === sequence.current) {
            setHome(data);
            setChecking(undefined);
            setFailure('');
          }
        } catch {
          if (stop.signal.aborted) return;
          if (id === sequence.current) setFailure('Couldn’t check for new clips. We’ll try again shortly.');
        }
      }
      if (!stop.signal.aborted) timer = window.setTimeout(poll, active ? 2400 : 16000);
    };
    const wake = () => {
      if (!document.hidden) refresh((n) => n + 1);
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    timer = window.setTimeout(poll, 0);
    return () => {
      stop.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [active, busy, enabled, client, revision]);
  async function submit(body: EventAction) {
    const post = (action: EventAction) =>
      client.request<EventHome>('/api/events', { method: 'POST', body: action });
    try {
      return await post(body);
    } catch (error) {
      // A scan can advance a wish between polls. Reopen only the same private draft.
      // Never replay a sharing decision, a cancellation or an uncertain network result.
      if (body.action !== 'offer' || !(error instanceof ClientApiError) || error.code !== 'conflict')
        throw error;
      const group = home?.events.find((g) => g.wishes.some((w) => w.id === body.wishId));
      const before = group?.wishes.find((w) => w.id === body.wishId);
      if (!group || !before || before.revision !== body.revision) throw error;
      const fresh = await client.request<EventHome>('/api/events');
      const event = fresh.data.events.find((g) => g.id === group.id);
      const after = event?.wishes.find((w) => w.id === body.wishId);
      if (
        fresh.data.me !== home?.me ||
        event?.revision !== group.revision ||
        !after ||
        after.revision <= before.revision ||
        after.recordingId !== before.recordingId ||
        after.startMs !== before.startMs ||
        after.instantMs !== before.instantMs ||
        after.endMs !== before.endMs ||
        after.expiry !== before.expiry ||
        after.automatic !== before.automatic ||
        event.reviews.some((r) => r.momentId === body.wishId)
      )
        throw error;
      return post({ ...body, revision: after.revision });
    }
  }
  async function act(body: EventAction) {
    if (lock.current) return;
    lock.current = true;
    sequence.current++;
    setBusy(body.action);
    setError('');
    try {
      const { data } = await submit(body);
      if (body.action === 'invite' && data.invite)
        issue({
          id: body.eventId,
          token: data.invite,
          until: data.events.find((g) => g.id === body.eventId)?.inviteExpires ?? null,
        });
      if (body.action === 'revokeInvite' || body.action === 'leave') issue(undefined);
      delete data.invite;
      setHome(data);
      setFailure('');
      return data;
    } catch (e) {
      setError(eventError(e));
    } finally {
      lock.current = false;
      setBusy(undefined);
      refresh((n) => n + 1);
    }
  }
  return {
    home,
    checking,
    recheckMoment: (id: string) => {
      // A poll started before playback failed may still include the withdrawn angle.
      sequence.current++;
      setChecking((previous) => new Set(previous).add(id));
      refresh((n) => n + 1);
    },
    act,
    busy,
    error,
    failure,
    issued,
    clear: () => setError(''),
    retry: () => refresh((n) => n + 1),
  };
}
