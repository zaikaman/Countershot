export interface DemoCheck {
  status: 'queued' | 'leased' | 'completed' | 'paused' | 'failed_permanent' | 'cancelled';
  queued: string;
  attempt: number;
  started: string | null;
  retry: string | null;
  checked: string | null;
  outcome: 'review' | 'waiting' | 'no_open_wish' | null;
  uncertain: 0 | 1;
  reason?: 'ambiguous' | 'no_match' | 'interrupted';
}

// The current grant or proposal takes precedence over historical outcomes.
// A past review never makes a clip playable after the wish is closed.
export function arrivalHeading(current: DemoProgress['current'], check?: DemoCheck): string {
  if (current === 'closed') return 'Search ended';
  if (current === 'shared') return 'Shared with Alex';
  if (current === 'review') return 'Private review ready';
  if (check?.status === 'paused') return 'Check paused';
  if (check?.status === 'failed_permanent') return 'Check failed';
  if (check?.status === 'queued') return check.attempt ? 'Waiting to retry' : 'Recording queued';
  if (check?.status === 'leased') return 'Checking Alex’s wish';
  return 'Waiting for another camera';
}

export interface ContributorCheck extends DemoCheck {
  choice: string;
  arrived: string | null;
  comparedRecordings?: number;
}

export type DemoProgress = {
  revision: number;
  searches?: number | undefined;
  current: 'shared' | 'review' | 'waiting' | 'closed';
} & (
  | { role: 'a'; checks: DemoCheck[] }
  | { role: 'b'; checks: ContributorCheck[] }
);
