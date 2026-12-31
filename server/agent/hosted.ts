import { boundedJson } from '../integrations/discovery.js';
import { safeSignals, strategies, type Strategy } from './planner.js';
import type { ModelSetup } from './model.js';
import fs from 'node:fs';

export const hostedModel = 'claude-haiku-5-5';
export const hostedProvider = 'CheapKeyAI';
// Keep this service capability separate from the release archive, owner data and worker environment.
export function requesterPlanner(origin: string, file = '/home/sprite/private/planner.token') {
  const stat = fs.lstatSync(file);
  if (
    !stat.isFile() ||
    stat.size > 4096 ||
    (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0))
  )
    throw Error('Invalid planning grant file');
  return hostedPlanner(origin, fs.readFileSync(file, 'utf8').trim());
}

export function hostedPlanner(origin: string | undefined, token: string | undefined, request = fetch) {
  if (
    !origin ||
    !/^https:\/\/countershot-planner-[a-z0-9]+\.sprites\.app$/.test(origin) ||
    !token ||
    !/^fm2_[a-zA-Z0-9_+./=-]{30,}$/.test(token)
  )
    throw Error('Configure a private planner Sprite and a service-only proxy token.');
  const call = async (path: string, signal: AbortSignal, body?: string) => {
    const response = await request(origin + path, {
      method: body ? 'POST' : 'GET',
      signal,
      redirect: 'error',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      ...(body ? { body } : {}),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw Error('Planner unavailable');
    }
    return (await boundedJson(response, 512)) as { model: string; provider: string; action?: Strategy };
  };
  let retryReadiness = false;
  async function verify(signal = AbortSignal.timeout(15000)) {
    retryReadiness = true;
    const { model, provider } = await call('/ready', signal);
    if (model !== hostedModel || provider !== hostedProvider) throw Error('Planning provider changed');
    retryReadiness = false;
  }
  const setup: ModelSetup = {
    mode: 'relay',
    provider: hostedProvider,
    model: hostedModel,
    async relay(raw, signal) {
      const data = safeSignals(raw);
      if (retryReadiness) await verify(signal);
      const { action, model, provider } = await call('/plan', signal, JSON.stringify(data));
      if (
        model !== hostedModel ||
        provider !== hostedProvider ||
        !action ||
        !strategies.includes(action) ||
        !data.variation[action]
      )
        throw Error('Unusable planner response');
      return action;
    },
  };
  return {
    setup,
    verify,
  };
}
