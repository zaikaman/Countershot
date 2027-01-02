/** Source clock throughout. A frame at t in the source is at t + offsetMs in the other view. */
export interface SoloMatch {
  /** Completed sound comparisons for a prepared visitor scan. No personal Sprite receipt. */
  sampleComparisons?: number;
  /** Automatic discovery whose playable range spans several verified windows. */
  joined?: true;
  /** Approximate agreement only. Never expose a camera timestamp. */
  clocksAgree?: true;
  sourceId: string;
  sourceVersionId: string;
  targetId: string;
  targetVersionId: string;
  instantMs: number;
  startMs: number;
  endMs: number;
  offsetMs: number;
  supportCount: number;
  weightedScore: number;
  competingScore: number;
  foundAt: string;
}

export interface SoloWish {
  plan?: {
    strategy: 'whole' | 'lead' | 'follow';
    startMs: number;
    endMs: number;
    expanded: boolean;
  };
  id: string;
  sourceId: string;
  sourceVersionId: string;
  question: string;
  instantMs: number;
  startMs: number;
  endMs: number;
  createdAt: string;
  checkedAt: string;
  history?: { at: string; trigger: 'scheduled' | 'immediate' | 'manual'; message: string }[];
  deadlineAt: string;
  status: 'miss' | 'waiting' | 'found' | 'expired' | 'needs_input' | 'needs_plan';
  match: SoloMatch | null;
}

export interface SoloSearch {
  sourceId: string;
  instantMs: number;
  question: string;
  startMs?: number;
  endMs?: number;
}

export interface SoloResult {
  strategy?: 'whole' | 'lead' | 'follow';
  expanded?: boolean;
  status: 'matched' | 'miss' | 'weak' | 'ambiguous' | 'copy' | 'incomplete';
  match: SoloMatch | null;
  wish: SoloWish | null;
}

export interface SoloState {
  planner?: string;
  memory?: import('./memory.js').MemoryStatus;
  enabled: boolean;
  agentHeld?: boolean;
  discoveries: SoloMatch[];
  wishes: SoloWish[];
  indexed: number;
  total: number;
  status: 'ready' | 'indexing' | 'interrupted' | 'collection';
  nextCheckAt: string | null;
}
