import type { SearchPeerClient, ActiveWish } from '../agent/search.js';
import type { WishPeerClient } from '../agent/wishes.js';
import type { BatchComparisonResult } from '../media/compare.js';
import type { PeerEventEnvelope } from '../store/events.js';
import type { ConsentPeerNotifier } from './consent.js';

async function peerFetch(url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15_000) });
    } catch (error) {
      if (attempt) throw error;
    }
  }
}

async function removeQuery(base: string | null, secret: string | undefined, alias: string) {
  if (!base || !secret) throw new Error('Matcher is unavailable.');
  const res = await peerFetch(`${base}/queries/${encodeURIComponent(alias)}`, {
    method: 'DELETE', headers: { authorization: `Bearer ${secret}` },
  });
  if (res.status !== 204) throw new Error('Matcher deletion was not confirmed.');
}

async function deliverEvent(base: string, secret: string, event: PeerEventEnvelope) {
  const route = event.kind === 'pair.accepted' && event.sender === 'a' ? 'pair' : 'events';
  const reply = await postJson<{ status: string }>(`${base}/${route}`, secret, event);
  if (!['applied', 'duplicate', 'ignored_terminal', 'ignored_stale'].includes(reply.status)) {
    throw new Error('Peer event is still pending.');
  }
}

async function postJson<T>(url: string, bearer: string, body: unknown): Promise<T> {
  const res = await peerFetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${bearer}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`Peer POST ${url} failed with status ${res.status}`);
  }
  return (await res.json()) as T;
}

export function createPeerClientForA(options: {
  bExchangeUrl: string | null;
  cQueryUrl: string | null;
  aToBSecret: string | undefined;
  aToCSecret: string | undefined;
}): { consentPeer: ConsentPeerNotifier | undefined; wishPeer: WishPeerClient } {
  const consentPeer: ConsentPeerNotifier | undefined =
    options.bExchangeUrl && options.aToBSecret
      ? {
          postEvent: event => deliverEvent(options.bExchangeUrl!, options.aToBSecret!, event),
          deleteQueryOnC: alias => removeQuery(options.cQueryUrl, options.aToCSecret, alias),
        }
      : undefined;

  const wishPeer: WishPeerClient = {
    putQueryOnC: async (queryAlias, payload) => {
      if (!options.cQueryUrl || !options.aToCSecret) {
        throw new Error('Matcher query endpoint is not configured.');
      }
      const res = await peerFetch(`${options.cQueryUrl}/queries/${encodeURIComponent(queryAlias)}`, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${options.aToCSecret}`,
        },
        body: JSON.stringify(payload),
      });
      const ack = res.ok ? await res.json() as Record<string, unknown> : null;
      if (ack?.acknowledged !== true || ack.queryAlias !== queryAlias || ack.attempt !== payload.attempt) {
        throw new Error(`Matcher query PUT failed with status ${res.status}`);
      }
    },
    deleteQueryOnC: alias => removeQuery(options.cQueryUrl, options.aToCSecret, alias),
    sendRequestToB: async (payload) => {
      if (!options.bExchangeUrl || !options.aToBSecret) {
        throw new Error('Contributor exchange endpoint is not configured.');
      }
      return postJson(`${options.bExchangeUrl}/requests`, options.aToBSecret, payload);
    },
  };

  return { consentPeer, wishPeer };
}

export function createPeerClientForB(options: {
  aStatusUrl: string | null;
  cCompareUrl: string | null;
  bToASecret: string | undefined;
  bToCSecret: string | undefined;
}): { consentPeer: ConsentPeerNotifier | undefined; searchPeer: SearchPeerClient } {
  const consentPeer: ConsentPeerNotifier | undefined =
    options.aStatusUrl && options.bToASecret
      ? {
          postEvent: event => deliverEvent(options.aStatusUrl!, options.bToASecret!, event),
          deleteQueryOnC: alias => removeQuery(options.cCompareUrl, options.bToCSecret, alias),
        }
      : undefined;

  const searchPeer: SearchPeerClient = {
    checkActiveOnA: async (wishAlias) => {
      if (!options.aStatusUrl || !options.bToASecret) {
        throw new Error('Requester status endpoint is not configured.');
      }
      const res = await peerFetch(`${options.aStatusUrl}/active/${encodeURIComponent(wishAlias)}`, {
        method: 'GET',
        headers: { authorization: `Bearer ${options.bToASecret}` },
      });
      if (!res.ok) {
        throw new Error(`Requester active check failed with status ${res.status}`);
      }
      return (await res.json()) as ActiveWish;
    },
    compareBatchOnC: async (payload) => {
      if (!options.cCompareUrl || !options.bToCSecret) {
        throw new Error('Matcher compare endpoint is not configured.');
      }
      return postJson<BatchComparisonResult>(`${options.cCompareUrl}/compare`, options.bToCSecret, payload);
    },
  };

  return { consentPeer, searchPeer };
}
