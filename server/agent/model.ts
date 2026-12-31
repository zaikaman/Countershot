import type { DatabaseSync } from 'node:sqlite';
import { boundedJson, discover, safeGateway, type Discovery, type RequestFn } from '../integrations/discovery.js';
import { finishDecision, reserveDecision } from '../store/decisions.js';

export interface ModelSetup {
  mode: 'policy' | 'unavailable' | 'direct' | 'gateway' | 'relay';
  relay?: import('./planner.js').Planner;
  provider?: string;
  model?: string;
  endpoint?: () => Promise<string>;
  key?: string;
}
export function modelSetup(
  cfg: {
    aiMode: string;
    aiModel?: string | undefined;
    aiApiKey?: string | undefined;
    aiBaseUrl?: string | undefined;
    aiConnector?: string | undefined;
  },
  lookup?: Discovery,
): ModelSetup {
  const { aiMode: mode, aiModel: model, aiApiKey: key, aiBaseUrl: base, aiConnector: name } = cfg;
  const unavailable = { mode: 'unavailable' } as const;
  if (mode === 'policy' && !key && !model && !base && !name) return { mode };
  if (!model) return unavailable;
  if (mode === 'direct' && key && base && !name) {
    try {
      const url = new URL(base);
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        /\/chat\/completions/.test(url.pathname)
      )
        return unavailable;
      return {
        mode,
        provider: url.host,
        model,
        key,
        endpoint: async () => url.href.replace(/\/$/, '') + '/chat/completions',
      };
    } catch {
      return unavailable;
    }
  }
  if (mode === 'gateway' && name && !key && !base && /^[\w.-]{1,64}$/.test(name))
    return {
      mode,
      provider: name,
      model,
      endpoint: async () => {
        const { match, connector } = await (lookup ?? discover(name))();
        const path = connector?.usage_snippet.match(/(\/(?:v[0-9]+\/)?chat\/completions)(?:\s|$|["'])/)?.[1];
        if (
          match !== 'connected' ||
          !connector ||
          !safeGateway(connector.gateway_base_url) ||
          !path ||
          !connector.gateway_base_url.includes('/gateway/' + name + '/')
        )
          throw Error('Unavailable');
        return connector.gateway_base_url + path;
      },
    };
  return unavailable;
}

export async function planWindows(
  db: DatabaseSync,
  setup: ModelSetup,
  wish: string,
  revision: number,
  key: string,
  consent: boolean,
  current: () => boolean,
  request: RequestFn = fetch,
) {
  if (!consent || !setup.endpoint || !current()) return null;
  const signal = AbortSignal.timeout(5000);
  let url;
  try {
    url = await setup.endpoint();
  } catch {
    return null;
  }
  if (signal.aborted || !current()) return null;
  const reservation = reserveDecision(db, wish, revision, key);
  if (!reservation.id) return reservation.action ?? null;
  const eligible = ['try_window_2', 'try_window_3'];
  let certain = false;
  let action: string | null = null;
  try {
    const content = JSON.stringify({ signal: 'weak', eligible, attemptsLeft: 2 });
    const r = await request(url, {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: { 'content-type': 'application/json', ...(setup.key ? { authorization: 'Bearer ' + setup.key } : {}) },
      body: JSON.stringify({ model: setup.model, messages: [{ role: 'user', content }] }),
    });
    if (!r.ok) throw Error();
    const body = (await boundedJson(r, 16384)) as { choices: [{ message: { content: string } }] };
    certain = true;
    if (body.choices.length !== 1) throw Error();
    const choice = JSON.parse(body.choices[0].message.content);
    if (!signal.aborted && current() && choice && Object.keys(choice).length === 1 && eligible.includes(choice.action))
      action = choice.action;
  } catch {
    /* Local ranking is always available. */
  }
  if (db.isOpen) finishDecision(db, reservation.id, action, certain);
  return action;
}
