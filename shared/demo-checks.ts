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
