import { adapterOrigin } from './speech-transport.js';

// Account entry point only. The loopback harness can inject a direct transport.
export type SpeechProvider = { seconds: number; send?: typeof fetch } & (
  | { transport?: 'direct'; key: string }
  | { transport: 'sprite'; origin: typeof adapterOrigin; token: string; signingKey: string }
);

export interface Partners {
  speech?: SpeechProvider;
  auth?: { key: string; client: string; callback: string; send?: typeof fetch };
  audit?: { key: string; organization: string; send?: typeof fetch };
}

export function partnerConfig(env: NodeJS.ProcessEnv, origin: string): Partners {
  const config = configuredPartners(env, origin);
  // Validate before opening the volume or accepting traffic. This never calls a provider.
  if (env.NODE_ENV === 'production') {
    const missing: string[] = [];
    if (origin !== 'https://countershot.fly.dev') missing.push('COUNTERSHOT_ORIGIN');
    if (!config.speech)
      missing.push('Deepgram transport, credentials, speech enablement, retention or seconds limit');
    if (!config.auth || !/^sk_[a-zA-Z0-9_-]{24,}$/.test(config.auth.key))
      missing.push('production WORKOS_API_KEY, WORKOS_CLIENT_ID, AuthKit enablement or callback');
    if (!config.audit)
      missing.push('WORKOS_AUDIT_ORGANIZATION_ID, audit enablement or context');
    if (missing.length) throw Error('Missing or invalid production configuration for ' + missing.join(' / '));
  }
  return config;
}

function configuredPartners(env: NodeJS.ProcessEnv, origin: string): Partners {
  const config: Partners = {};
  if (origin !== 'https://countershot.fly.dev') return config;
  const seconds = Number(env.DEEPGRAM_APPROVED_SECONDS);
  const route = env.DEEPGRAM_TRANSPORT ?? 'direct';
  const { DEEPGRAM_API_KEY: direct, DEEPGRAM_SPRITE_URL: url, DEEPGRAM_SPRITE_TOKEN: token,
    DEEPGRAM_SIGNING_KEY: signingKey } = env;
  if (
    env.DEEPGRAM_ENABLED === 'true' &&
    env.DEEPGRAM_RETENTION_VERIFIED === 'true' &&
    /^[1-9]\d*$/.test(env.DEEPGRAM_APPROVED_SECONDS ?? '') &&
    Number.isSafeInteger(seconds) && seconds <= 36000
  ) {
    if (route === 'direct' && url === undefined && token === undefined && signingKey === undefined &&
        direct && /^[a-zA-Z0-9_-]{32,128}$/.test(direct))
      config.speech = { transport: 'direct', key: direct, seconds };
    if (route === 'sprite' && direct === undefined && url === adapterOrigin &&
        token && /^fm2_[a-zA-Z0-9_+./=-]{30,4092}$/.test(token) && signingKey && /^[a-f0-9]{64}$/.test(signingKey))
      config.speech = { transport: 'sprite', origin: url, token, signingKey, seconds };
  }
  const key = env.WORKOS_API_KEY;
  // WorkOS staging credentials must stay out of the public account environment.
  if (key?.startsWith('sk_test_')) return config;
  const client = env.WORKOS_CLIENT_ID;
  const callback = origin + '/auth/workos/callback';
  if (
    key &&
    env.WORKOS_AUTH_ENABLED === 'true' &&
    client &&
    /^client_\w+$/.test(client) &&
    env.WORKOS_REDIRECT_URI === callback
  )
    config.auth = { key, client, callback };
  const organization = env.WORKOS_AUDIT_ORGANIZATION_ID;
  if (
    key &&
    env.WORKOS_AUDIT_ENABLED === 'true' &&
    organization &&
    /^org_\w+$/.test(organization) &&
    env.WORKOS_AUDIT_CONTEXT_VERIFIED === 'true'
  )
    config.audit = { key, organization };
  return config;
}
