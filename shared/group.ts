export type MomentShare = {
  id: string;
  owner: string;
  me: string;
  people: { name: string; handle: string; approved: boolean }[];
  // Ordered camera owners. No authorization tokens, private source labels,
  // questions, paths or recording identifiers are sent to other participants.
  cameras: string[];
  status: 'draft' | 'pending' | 'ready' | 'ended';
  expiry: string;
  durationMs: number;
  selectedMs: number;
  createdAt: string;
  mine?: { version: string; instant: number };
};

export const needsConsent = (g: MomentShare) =>
  g.status === 'pending' && g.people.some((p) => p.handle === g.me && !p.approved);
