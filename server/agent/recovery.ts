import { BoxFailure } from '../integrations/box.js';
import { DiscoveryFailure } from '../integrations/pinecone.js';

export function recovery(error: unknown) {
  if (error instanceof DiscoveryFailure) {
    if (error.reason === 'access') return { kind: 'pause', reason: 'search_access' } as const;
    return { kind: 'retry', reason: 'search_unavailable', delay: error.delay } as const;
  }
  const reason =
    error instanceof BoxFailure ? error.reason : error === 'closed' || error === 'billing' ? error : 'transient';
  switch (reason) {
    case 'billing':
      return { kind: 'policy', reason } as const;
    case 'closed':
      return { kind: 'terminal', reason } as const;
    case 'account':
    case 'storage':
    case 'restricted':
    case 'setup':
    case 'invalid':
      return { kind: 'pause', reason } as const;
    default:
      return { kind: 'retry', reason, delay: error instanceof BoxFailure ? error.delay : undefined } as const;
  }
}
