import { BoxFailure } from '../integrations/box.js';

export function recovery(error: unknown) {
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
