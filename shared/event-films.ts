export type FilmState = 'partner' | 'owner' | 'permission' | 'checking' | 'verified' | 'cancelled';
export interface EventCopy {
  id: string;
  clip: string;
  recipient: string;
  partner: string | null;
  state: FilmState;
  expiry: number;
  revision: number;
  duration: number;
  warning: boolean;
}
export interface EventCopies {
  connected: boolean;
  items: EventCopy[];
}
