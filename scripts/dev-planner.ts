import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { hostedPlanner } from '../server/agent/hosted.js';
import type { ModelSetup } from '../server/agent/model.js';
import { safeSignals } from '../server/agent/planner.js';

// Only the loopback dev launcher imports this. Keep the normal consent and decision journal.
export const localPlanner: ModelSetup = {
  mode: 'relay',
  provider: 'Local development',
  model: 'window-rules-v1',
  async relay(raw, signal) {
    signal.throwIfAborted();
    const { intent, variation } = safeSignals(raw);
    if (intent === 'before' && variation.lead === 'high') return 'lead';
    if (intent === 'after' && variation.follow === 'high') return 'follow';
    return 'whole';
  },
};

export function devPlanner(env: NodeJS.ProcessEnv, localFile: string) {
  // Read only the switch. Loading an entire env file could expose unrelated credentials to workers.
  const mode = env.COUNTERSHOT_DEV_PLANNER ?? parseEnv(localFile).COUNTERSHOT_DEV_PLANNER;
  const { COUNTERSHOT_PLANNER_URL: url, COUNTERSHOT_PLANNER_TOKEN: token } = env;
  const root = path.join(os.homedir(), '.countershot');
  if (mode === 'local') {
    if (env.NODE_ENV === 'production' || url !== undefined || token !== undefined ||
        env.COUNTERSHOT_WORKSPACES !== undefined || env.COUNTERSHOT_DATA_ROOT !== undefined)
      throw Error('Local development requires a non-production shell without hosted planner or storage settings.');
    return { setup: localPlanner, workspaceRoot: path.join(root, 'dev-workspaces'), verify: undefined };
  }
  if (mode !== undefined && mode !== 'hosted') throw Error('Choose local or hosted for COUNTERSHOT_DEV_PLANNER.');
  if (!url && !token)
    throw Error('Set COUNTERSHOT_DEV_PLANNER=local in .env.local for offline development or configure the private planner.');
  return {
    ...hostedPlanner(url, token),
    workspaceRoot: env.COUNTERSHOT_WORKSPACES ?? path.join(root, 'workspaces'),
  };
}
