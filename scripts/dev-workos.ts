import { parseEnv } from 'node:util';
import type { Partners } from '../server/integrations/partners.js';

// Only the local account launcher reads these settings. Never use Fly credentials.
export function devWorkOS(env: NodeJS.ProcessEnv, localFile: string, origin: string): Partners {
  const local = parseEnv(localFile);
  if (local.COUNTERSHOT_DEV_WORKOS !== 'true') return {};
  const key = local.WORKOS_API_KEY;
  const client = local.WORKOS_CLIENT_ID;
  if (env.NODE_ENV === 'production' || origin !== 'http://127.0.0.1:4100' ||
      (env.COUNTERSHOT_DEV_PLANNER ?? local.COUNTERSHOT_DEV_PLANNER) !== 'local' ||
      !key?.startsWith('sk_test_') || !client || !/^client_\w+$/.test(client))
    throw Error('Local WorkOS requires isolated local development and a staging key and client ID in .env.local.');
  return { auth: { key, client, callback: origin + '/auth/workos/callback' } };
}
