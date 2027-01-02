import { createContext, useContext } from 'react';
export type Friend = {
  id: string;
  role: 'a' | 'b';
  partner: string | null;
  handle: string | null;
  pending: number | null;
};
export type Profile = {
  sprite?: {
    state: 'active'|'paused'|'removed'|'expired'|'available'|'waiting'|'provisioning'|'failed'|'retiring';
    dedicated?: boolean;
    canActivate?: boolean;
    held?: boolean;
    checking?: boolean;
    checked: number;
    verified: number;
    failed: boolean;
    expires: number;
  };
  authKit?: 'linked'|'available';
  passwordless?: boolean;
  guest?: { email: string; notices: boolean; mail: boolean };
  partner: string | null;
  welcomed: boolean;
  hasRecovery: boolean;
  current: string;
  spaces: Friend[];
  multiple: boolean;
};
export const People = createContext<{ a: string; b: string; local: boolean; searches?: number | undefined }>({
  a: 'Alex',
  b: 'Jo',
  local: false,
});
export function usePeople() {
  return useContext(People);
}
