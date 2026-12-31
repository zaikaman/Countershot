/** The viewer's projection. Private search and cut metadata only belong to their owner. */
export interface EventPerson {
  username: string;
  name: string;
}
export interface EventWish {
  planner?: string;
  strategy?: 'whole' | 'lead' | 'follow';
  id: string;
  revision: number;
  recordingId: string;
  instantMs: number;
  startMs: number;
  endMs: number;
  question: string;
  automatic: boolean;
  status: 'searching' | 'miss' | 'waiting' | 'review' | 'shared' | 'declined' | 'uncertain' | 'interrupted';
  created: number;
  expiry: number;
  nextCheck: number | null;
  history: { at: number; message: string; trigger?: 'scheduled' | 'immediate' | 'retry' | 'manual' }[];
}
export interface EventReview {
  id: string;
  revision: number;
  momentId: string;
  origin: 'wish' | 'discovery';
  /** Name of the person who owns the first recording when origin is 'wish'. Never their original or query. */
  requester?: EventPerson;
  /** True when offering your own original to others. Optional and independent. */
  original: boolean;
  recordingId: string;
  instantMs: number;
  minMs: number;
  maxMs: number;
  startMs: number;
  endMs: number;
  state: 'pending' | 'approved';
  prepared: boolean;
  viewers: string[];
  expiry: number;
  created: number;
}
export interface EventAngle {
  id: string;
  revision: number;
  owner: EventPerson;
  /** Chosen instant relative to this approved excerpt. */
  selectedMs: number;
  durationMs: number;
  approvedAt: number;
}
export interface EventMoment {
  id: string;
  origin?: 'wish' | 'discovery';
  expiry: number;
  /** Only when the current viewer owns the original. */
  source?: { recordingId: string; instantMs: number; question: string };
  angles: EventAngle[];
}
export interface PrivateEvent {
  id: string;
  name: string;
  host: EventPerson;
  members: EventPerson[];
  revision: number;
  inviteExpires: number | null;
  discoveryStatus?: 'ready' | 'scanning' | 'incomplete' | 'interrupted';
  sampleCheck?: 'searching' | 'interrupted';
  wishes: EventWish[];
  reviews: EventReview[];
  moments: EventMoment[];
}
export interface CutDecision {
  cut:string;
  action:'cut.approved'|'cut.revoked';
  revision:number;
  occurred:number;
  delivery:'local'|'pending'|'delivered'|'unconfirmed';
}
export interface EventHome {
  decisions?: CutDecision[];
  auditEnabled?: boolean;
  planner?: string;
  me: string;
  events: PrivateEvent[];
  /** Returned once on issuing a fresh invitation. */
  invite?: string;
}
export type EventAction =
  | { action: 'create'; name: string; consent: true }
  | { action: 'join'; invite: string; consent: true }
  | { action: 'invite' | 'revokeInvite' | 'leave'; eventId: string; revision: number }
  | {
      action: 'request';
      modelConsent?: string;
      eventId: string;
      recordingId: string;
      instantMs: number;
      question: string;
      startMs?: number;
      endMs?: number;
    }
  | { action: 'keep' | 'retry' | 'cancel' | 'offer'; wishId: string; revision: number; expiry?: number }
  | { action: 'prepare'; clipId: string; revision: number; startMs: number; endMs: number }
  | {
      action: 'approve';
      clipId: string;
      revision: number;
      eventRevision: number;
      viewers: string[];
      confirmed: true;
    }
  | { action: 'decline' | 'revoke'; clipId: string; revision: number };
