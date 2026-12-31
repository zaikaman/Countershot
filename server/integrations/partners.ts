// Account entry point only. A test transport is injected by the loopback harness.
export interface Partners {
  speech?: { key: string; seconds: number; send?: typeof fetch };
  auth?: { key: string; client: string; callback: string; send?: typeof fetch };
  audit?: { key: string; organization: string; send?: typeof fetch };
}

export function partnerConfig(env: NodeJS.ProcessEnv, origin: string): Partners {
  const config = configuredPartners(env, origin);
  // Validate before opening the volume or accepting traffic. This never calls a provider.
  if (env.NODE_ENV === 'production') {
    const missing: string[] = [];
    if (origin !== 'https://countershot.fly.dev') missing.push('COUNTERSHOT_ORIGIN');
    if (!config.speech || !/^[a-zA-Z0-9_-]{32,128}$/.test(config.speech.key))
      missing.push('DEEPGRAM_API_KEY, speech enablement, retention or seconds limit');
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
  if (
    env.DEEPGRAM_ENABLED === 'true' &&
    env.DEEPGRAM_API_KEY &&
    env.DEEPGRAM_RETENTION_VERIFIED === 'true' &&
    Number.isSafeInteger(seconds) &&
    seconds > 0
  )
    config.speech = { key: env.DEEPGRAM_API_KEY, seconds };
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
