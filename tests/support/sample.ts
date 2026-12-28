import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function sample(t: { after: (fn: () => Promise<void>) => void }, env: NodeJS.ProcessEnv = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sample-'));
  const entry = path.resolve('dist/sample/server.mjs');
  assert.ok(fs.existsSync(entry), 'Expected standalone sample listener for /sample/api/session');
  const { startSample }: typeof import('../../server/sample-main.js') = await import(
    pathToFileURL(entry).href
  );
  let now = Date.now();
  const open = () => startSample({ COUNTERSHOT_SAMPLE_WORK_ROOT: root, ...env }, () => now, 0);
  let app = await open();
  t.after(async () => {
    await app.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 });
  });
  const visitor = async () => {
    let cookie = '',
      csrf = '';
    const call = (route: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}) =>
      fetch(app.origin + '/sample/api/' + route, {
        method,
        headers: {
          origin: app.origin,
          cookie,
          'x-csrf-token': csrf,
          'content-type': 'application/json',
          'idempotency-key': randomUUID(),
          ...headers,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    async function change(route: string, body = {}) {
      const res = await call(route, 'POST', body);
      assert.equal(res.status, 200, route);
      cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      const info = (await res.json()) as { role: string; csrfToken: string; generation: string };
      csrf = info.csrfToken;
      return info;
    }
    const info = await change('session');
    const request = async (index = 0) => {
      const { items, pairAlias } = (await (await call('fixtures')).json()) as {
        items: { versionId: string; selectedMs: number }[];
        pairAlias: string;
      };
      const { versionId, selectedMs } = items[index]!;
      const res = await call('wishes', 'POST', {
        pairAlias,
        versionId,
        startMs: selectedMs - 5000,
        selectedMs,
        endMs: selectedMs + 5000,
        confirmedQuestion: 'Who laughed?',
      });
      assert.equal(res.status, 201);
      return res.json() as Promise<{ state: string; wishId: string }>;
    };
    return { call, change, request, info, role: (role: string) => change('role', { role }) };
  };
  return {
    root,
    visitor,
    get origin() {
      return app.origin;
    },
    advance: async (ms: number) => {
      now += ms;
      await app.sweep();
    },
    restart: async () => {
      await app.close();
      app = await open();
    },
  };
}
