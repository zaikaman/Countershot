import { createHmac, timingSafeEqual } from 'node:crypto';
import { check, exact, integer, sha, uuid } from './protocol.js';

export const shutdown = Date.UTC(2027, 0, 16, 12);
export type Assignment = {
  agent: string;
  generation: number;
  operation: string;
  release: string;
  expires: number;
};
export function assignment(a: Assignment) {
  exact(a, 'agent generation operation release expires');
  check(uuid(a.agent) && integer(a.generation) && uuid(a.operation) && sha(a.release)
    && integer(a.expires, 1, shutdown));
}
export const sign = (key: string, purpose: string, data: unknown) =>
  createHmac('sha256', key).update(purpose + '\n' + JSON.stringify(data)).digest('hex');
export const equal = (a: unknown, b: string) =>
  sha(a) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const quarter = (time: number) => Math.floor(time / 900000);
