import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { boundedJson } from '../integrations/discovery.js';
import { finishDecision, reserveDecision } from '../store/decisions.js';
import type { ModelSetup } from './model.js';
import type { AuthorizedWindow } from './policy.js';

export const strategies = ['whole', 'lead', 'follow'] as const;
export type Strategy = (typeof strategies)[number];
export type Signals = {
  intent: 'before' | 'after' | 'neutral';
  variation: Partial<Record<Strategy, 'high' | 'medium' | 'low'>>;
};
export type Planner = (signals: Signals, signal: AbortSignal) => Promise<Strategy>;
export const plannerVersion = 'window-plan-v1';

// Opaque consent token derived from the configured provider so browser responses avoid exposing vendor names.
export function plannerConsentId(provider: string): string;
export function plannerConsentId(provider: string | undefined): string | undefined;
export function plannerConsentId(provider: string | undefined): string | undefined {
  if (!provider) return undefined;
  return (
    'planner-' +
    createHash('sha256')
      .update('countershot-planner-consent-v1:' + provider)
      .digest('hex')
      .slice(0, 16)
  );
}

// Rebuild the wire object at both trust boundaries. Only finite categorical values cross it.
export function safeSignals(raw: unknown): Signals {
  const value = raw as Signals;
  if (
    !value ||
    typeof value !== 'object' ||
    Object.keys(value).sort().join(',') !== 'intent,variation' ||
    !['before', 'after', 'neutral'].includes(value.intent) ||
    !value.variation?.whole ||
    Object.keys(value.variation).some((k) => !strategies.includes(k as Strategy))
  )
    throw Error('Invalid plan request');
  const variation: Signals['variation'] = {};
  for (const k of strategies) {
    const v = value.variation[k];
    if (v === undefined) continue;
    if (!['high', 'medium', 'low'].includes(v)) throw Error('Invalid variation');
    variation[k] = v;
  }
  return { intent: value.intent, variation };
}

export function describeWindows(question: string, windows: AuthorizedWindow[]) {
  const before = /\b(before|leading up|earlier|beforehand|preceded)\b/i.test(question);
  const after = /\b(after|later|next|afterwards|reaction|followed)\b/i.test(question);
  const first = windows[0]!;
  const choices = new Map<Strategy, AuthorizedWindow>([['whole', first]]);
  const variation: Signals['variation'] = {};
  for (const w of windows.slice(1)) choices.set(w.startMs === first.startMs ? 'lead' : 'follow', w);
  const peak = Math.max(...windows.map((w) => w.distinctiveness));
  for (const [k, w] of choices) {
    const ratio = peak > 0 ? w.distinctiveness / peak : 0;
    variation[k] = ratio >= 0.95 ? 'high' : ratio >= 0.75 ? 'medium' : 'low';
  }
  return {
    choices,
    signals: safeSignals({ intent: before === after ? 'neutral' : before ? 'before' : 'after', variation }),
  };
}

export async function inferStrategy(
  url: string,
  model: string,
  key: string | undefined,
  raw: Signals,
  signal: AbortSignal,
) {
  const data = safeSignals(raw);
  const r = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: { 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) },
    body: JSON.stringify({
      model,
      max_tokens: 64,
      temperature: 0,
      messages: [
        {
          role: 'system',
          content:
            'Plan the first audio search for a private video agent. The only available tools are keys in variation. whole checks the full interval, lead concentrates on the preceding sound, follow on the following sound. All include the marked instant. Reason about the requested temporal focus and relative acoustic variation. Favor coverage when intent is neutral or uncertain. Use a focused tool when it fits the requested direction and has enough variation. Return only JSON {"action":"<tool>"} with one available tool name. Never decide a match or grant access.',
        },
        { role: 'user', content: JSON.stringify(data) },
      ],
    }),
  });
  if (!r.ok) {
    await r.body?.cancel();
    throw Error('Provider status ' + r.status);
  }
  const reply = (await boundedJson(r, 16384)) as {
    choices?: { finish_reason: string; message: { content: string } }[];
    usage?: { prompt_tokens: number; completion_tokens: number };
  };
  const only = reply.choices?.[0];
  if (
    reply.choices?.length !== 1 ||
    only?.finish_reason !== 'stop' ||
    typeof only.message.content !== 'string'
  )
    throw Error('Incomplete provider response');
  const match = /^\s*\{\s*"action"\s*:\s*"(whole|lead|follow)"\s*\}\s*$/.exec(only.message.content);
  const action = match?.[1] as Strategy;
  if (!action || !data.variation[action]) throw Error('Invalid tool choice');
  const usage = reply.usage;
  return {
    action,
    usage:
      usage && Number.isSafeInteger(usage.prompt_tokens) && Number.isSafeInteger(usage.completion_tokens)
        ? { input: usage.prompt_tokens, output: usage.completion_tokens }
        : undefined,
  };
}

export async function planSearch(
  db: DatabaseSync,
  setup: ModelSetup,
  wish: string,
  revision: number,
  question: string,
  windows: AuthorizedWindow[],
  current: () => boolean,
) {
  if (!current() || !setup.model || !setup.provider || (!setup.relay && !setup.endpoint))
    throw Error('Agent unavailable');
  const { choices, signals } = describeWindows(question, windows);
  const ticket = reserveDecision(db, wish, revision, plannerVersion);
  const timeout = AbortSignal.timeout(12000);
  let action = ticket.action as Strategy | undefined;
  if (ticket.id) {
    let valid: Strategy | null = null;
    try {
      const run = async () => {
        if (setup.relay) return setup.relay(signals, timeout);
        const url = await setup.endpoint!();
        if (!current() || timeout.aborted) throw Error('Request ended');
        return (await inferStrategy(url, setup.model!, setup.key, signals, timeout)).action;
      };
      action = await Promise.race([
        run(),
        new Promise<never>((_, reject) =>
          timeout.addEventListener('abort', () => reject(Error('Planner timeout')), { once: true }),
        ),
      ]);
      if (timeout.aborted || !current() || !choices.has(action)) throw Error('Invalid plan');
      valid = action;
    } finally {
      if (db.isOpen) finishDecision(db, ticket.id, valid, !!valid);
    }
  }
  if (!action || !choices.has(action) || !current()) throw Error('Missing plan');
  const selected = choices.get(action)!;
  return [selected, ...windows.filter((w) => w !== selected)];
}
