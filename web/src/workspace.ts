import { createContext, useContext } from 'react';
export type Friend = {
  id: string;
  role: 'a' | 'b';
  partner: string | null;
  handle: string | null;
  pending: number | null;
};
export type Profile = {
  partner: string | null;
  welcomed: boolean;
  hasRecovery: boolean;
  current: string;
  spaces: Friend[];
  multiple: boolean;
};
export const People = createContext<{ a: string; b: string; local: boolean }>({
  a: 'Alex',
  b: 'Jo',
  local: false,
});
export function usePeople() {
  return useContext(People);
}
