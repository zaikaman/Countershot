import type { SearchPeerClient, ActiveWish } from '../agent/search.js';
import type { WishPeerClient } from '../agent/wishes.js';
import type { BatchComparisonResult } from '../media/compare.js';
import type { PeerEventEnvelope } from '../store/events.js';
import type { ConsentPeerNotifier } from './consent.js';

function saveRequest(base: string, key: string) {
  return async (route: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    headers.set('authorization', 'Bearer ' + key);
    return fetch(base + route, {
      ...init,
      headers,
      redirect: 'error',
      signal: AbortSignal.any([AbortSignal.timeout(60000), ...(init.signal ? [init.signal] : [])]),
    });
  };
}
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
    method: 'DELETE',
    headers: { authorization: `Bearer ${secret}` },
  });
  if (res.status !== 204) throw new Error('Matcher deletion was not confirmed.');
}

async function deliverEvent(base: string, secret: string, event: PeerEventEnvelope) {
  const route = event.kind === 'pair.accepted' && event.sender === 'a' ? 'pair' : 'events';
  const send = async () => {
    const response = await fetch(base + '/' + route, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { authorization: 'Bearer ' + secret, 'content-type': 'application/json' },
      body: JSON.stringify(event),
    });
    if (!response.ok) throw Error('Peer did not accept the event');
    return (await response.json()) as { status: string };
  };
  let reply;
  try {
    reply = await send();
  } catch {
    const lookup = await fetch(base + '/receipts/' + encodeURIComponent(event.eventId), {
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { authorization: 'Bearer ' + secret },
    });
    if (!lookup.ok) throw Error('Receipt unavailable');
    const receipt = (await lookup.json()) as {
      status: string;
      eventId: string;
      appliedRevision: number | null;
    };
    if (
      receipt.eventId !== event.eventId ||
      (receipt.status !== 'unknown' && receipt.appliedRevision !== event.resourceRevision)
    )
      throw Error('Unexpected receipt');
    reply = receipt.status === 'unknown' ? await send() : receipt;
  }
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
          saveRequest: saveRequest(options.bExchangeUrl, options.aToBSecret),
          postEvent: (event) => deliverEvent(options.bExchangeUrl!, options.aToBSecret!, event),
          deleteQueryOnC: (alias) => removeQuery(options.cQueryUrl, options.aToCSecret, alias),
        }
      : undefined;

  const wishPeer: WishPeerClient = {
    async followUp(target, route, payload) {
      const base = target === 'c' ? options.cQueryUrl : options.bExchangeUrl;
      const key = target === 'c' ? options.aToCSecret : options.aToBSecret;
      if (!base || !key) throw Error('Peer unavailable');
      const headers = { authorization: 'Bearer ' + key, 'content-type': 'application/json' };
      const request = (path: string, post = false) =>
        fetch(base + path, {
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(30_000),
          ...(post ? { method: 'POST', body: JSON.stringify(payload) } : {}),
        });
      try {
        const res = await request(route, true);
        const ack = (await res.json()) as Record<string, unknown>;
        if (
          !res.ok ||
          ack.eventId !== payload.eventId ||
          ack.appliedRevision !== payload.wishRevision ||
          ack.status !== 'applied'
        )
          throw Error();
      } catch {
        const receipt = await request('/receipts/' + encodeURIComponent(String(payload.eventId)));
        const ack = (await receipt.json()) as Record<string, unknown>;
        if (
          !receipt.ok ||
          ack.eventId !== payload.eventId ||
          ack.appliedRevision !== payload.wishRevision ||
          ack.status !== 'applied'
        )
          throw Error('Acknowledgement pending');
      }
    },
    async release(alias, method, payload, signal, range) {
      if (!options.bExchangeUrl || !options.aToBSecret) throw Error('Exchange is unavailable');
      const url =
        options.bExchangeUrl +
        '/releases/' +
        encodeURIComponent(alias) +
        (method === 'POST' ? '/authorize' : '');
      const json = JSON.stringify(payload);
      return fetch(url, {
        method,
        signal,
        redirect: 'error',
        headers: {
          authorization: 'Bearer ' + options.aToBSecret,
          ...(range ? { range } : {}),
          ...(method === 'POST' ? { 'content-type': 'application/json' } : { 'x-release-scope': json }),
        },
        ...(method === 'POST' ? { body: json } : {}),
      });
    },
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
      const ack = res.ok ? ((await res.json()) as Record<string, unknown>) : null;
      if (ack?.acknowledged !== true || ack.queryAlias !== queryAlias || ack.attempt !== payload.attempt) {
        throw new Error(`Matcher query PUT failed with status ${res.status}`);
      }
    },
    deleteQueryOnC: (alias) => removeQuery(options.cQueryUrl, options.aToCSecret, alias),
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
          saveRequest: saveRequest(options.aStatusUrl, options.bToASecret),
          postEvent: (event) => deliverEvent(options.aStatusUrl!, options.bToASecret!, event),
          deleteQueryOnC: (alias) => removeQuery(options.cCompareUrl, options.bToCSecret, alias),
        }
      : undefined;

  const searchPeer: SearchPeerClient = {
    checkActiveOnA: async (wishAlias, binding) => {
      if (!options.aStatusUrl || !options.bToASecret) {
        throw new Error('Requester status endpoint is not configured.');
      }
      const res = await fetch(`${options.aStatusUrl}/active/${encodeURIComponent(wishAlias)}`, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(2000),
        headers: {
          authorization: `Bearer ${options.bToASecret}`,
          ...(binding ? { 'x-playback-check': JSON.stringify(binding) } : {}),
        },
      });
      if (!res.ok) {
        throw new Error(`Requester active check failed with status ${res.status}`);
      }
      return (await res.json()) as ActiveWish;
    },
    featuresOnC: async (alias, scope) => {
      if (!options.cCompareUrl || !options.bToCSecret) throw Error('Matcher unavailable');
      return postJson<unknown>(
        options.cCompareUrl + '/queries/' + encodeURIComponent(alias) + '/features',
        options.bToCSecret,
        { ...scope },
      );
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
