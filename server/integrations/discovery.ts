import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export type Discovery = () => Promise<{
  match: string;
  connector?: { gateway_base_url: string; usage_snippet: string };
}>;
export type RequestFn = (url: string, init: RequestInit) => Promise<Response>;
export function discover(name: string): Discovery {
  return async () => {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,63}$/.test(name)) throw Error('Invalid connector');
    const { stdout } = await promisify(execFile)('sprite-env', ['connectors', 'find', name], {
      timeout: 3500,
      maxBuffer: 65536,
      windowsHide: true,
    });
    return JSON.parse(stdout);
  };
}
export function safeGateway(base: string) {
  return /^http:\/\/sprite\.internal\/v1\/gateway\/[\w.-]+\/[\w-]+$/.test(base);
}
export async function boundedJson(response: Response, max = 524288): Promise<unknown> {
  if (!response.body) throw Error('Missing response');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw Error('Response limit');
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
