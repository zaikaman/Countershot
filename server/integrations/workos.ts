import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import type { Partners } from './partners.js';
import { mailbox } from '../guest-access.js';
import { ApiError } from '../http/errors.js';

const nonce = () => randomBytes(32).toString('base64url');
const denied = () =>
  new ApiError(
    'forbidden',
    'Passwordless sign-in could not finish.',
    'Start again with WorkOS or use your usual sign-in.',
  );
type Intent = { invite: string; name: string; link?: string; signup?: boolean; guest?: boolean };
type Pending = Intent & { expires: number; binding: string; session: string; verifier: string };

export function authKit(
  config: NonNullable<Partners['auth']>,
  token: (req: Request) => string,
  cookie: string,
) {
  const pending = new Map<string, Pending>();
  // Keep the verified identity off the URL. The form ID pins the displayed email
  // to this exchange even if another tab starts a different sign-in.
  const verified = new Map<string, {
    id: string; subject: string; email: string; session: string; expires: number;
  }>();
  const bindingFor = (req: Request) => req.headers.cookie?.split(';')
    .map(c => c.trim()).find(c => c.startsWith(cookie + '='))?.slice(cookie.length + 1) ?? '';
  function proof(req: Request) {
    const value = verified.get(bindingFor(req));
    if (!value || value.expires <= Date.now() || value.session !== token(req)) throw denied();
    return value;
  }
  function forget(req: Request) {
    verified.delete(bindingFor(req));
  }
  function stage({ intent, subject, email }: Awaited<ReturnType<typeof finish>>) {
    verified.set(intent.binding, {
      id: nonce(), subject, email, session: intent.session, expires: intent.expires,
    });
  }
  const secure = config.callback.startsWith('https:');
  const clear = () => {
    for (const [key, value] of pending) if (value.expires <= Date.now()) pending.delete(key);
    for (const [key, value] of verified) if (value.expires <= Date.now()) verified.delete(key);
  };
  function start(req: Request, res: Response, intent: Intent) {
    clear();
    forget(req);
    if (pending.size + verified.size >= 500) throw denied();
    const state = nonce(),
      binding = nonce(),
      verifier = nonce();
    pending.set(state, { ...intent, binding, verifier, session: token(req), expires: Date.now() + 600000 });
    res.cookie(cookie, binding, { httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 600000 });
    const params = new URLSearchParams({
      provider: 'authkit',
      ...(intent.signup && { screen_hint: 'sign-up' }),
      response_type: 'code',
      client_id: config.client,
      redirect_uri: config.callback,
      state,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    });
    res.json({ url: 'https://api.workos.com/user_management/authorize?' + params });
  }
  async function finish(req: Request) {
    const { code, state } = req.query;
    if (typeof state !== 'string' || typeof code !== 'string' || !code || code.length > 2048) throw denied();
    const intent = pending.get(state);
    pending.delete(state);
    if (
      !intent ||
      intent.expires <= Date.now() ||
      intent.session !== token(req) ||
      bindingFor(req) !== intent.binding
    )
      throw denied();
    try {
      const res = await (config.send ?? fetch)('https://api.workos.com/user_management/authenticate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          client_id: config.client,
          client_secret: config.key,
          grant_type: 'authorization_code',
          code,
          code_verifier: intent.verifier,
        }),
      });
      if (!res.ok) throw denied();
      const { user, authentication_method, access_token, impersonator } = (await res.json()) as {
        user?: { id: unknown; email: unknown; email_verified: unknown };
        authentication_method: unknown;
        access_token: unknown;
        impersonator: unknown;
      };
      if (
        user?.email_verified !== true ||
        typeof user.id !== 'string' ||
        !/^user_[\w-]{1,128}$/.test(user.id) ||
        authentication_method !== 'MagicAuth' ||
        impersonator ||
        typeof access_token !== 'string' ||
        !access_token ||
        intent.expires <= Date.now()
      )
        throw denied();
      // Trust only the direct one-use exchange. Never accept or retain a browser-supplied provider token.
      return { intent, subject: config.client + '/' + user.id, email: mailbox(user.email) };
    } catch {
      throw denied();
    }
  }
  return { start, finish, stage, proof, forget, clear, denied };
}

export async function deliverAudit(config: NonNullable<Partners['audit']>, id: string, body: string) {
  const response = await (config.send ?? fetch)('https://api.workos.com/audit_logs/events', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: 'Bearer ' + config.key,
      'Idempotency-Key': id,
      'Content-Type': 'application/json',
    },
    body,
  });
  await response.body?.cancel();
  return response.ok;
}
