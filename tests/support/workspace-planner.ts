import type { ModelSetup } from '../../server/agent/model.js';

// The account fixture exercises mandatory consent and the same decision journal as the live agent.
// Never import from application code. No provider requests or secrets in CI.
export const testPlanner: ModelSetup = {
  mode: 'relay',
  provider: 'Test provider',
  model: 'test',
  async relay(signals) {
    if (!signals.variation.whole) throw Error('No authorized search window');
    return 'whole';
  },
};
