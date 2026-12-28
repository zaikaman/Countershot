import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Pinecone } from '../../server/integrations/pinecone.js';
import type { ModelSetup } from '../../server/agent/model.js';
import { DISCLOSURE_VERSION } from '../../server/store/pairs.js';
import { startTestCluster } from './cluster.js';
import { markers, ok, signIn } from './release.js';

export function gateway() {
  const base = 'http://sprite.internal/v1/gateway/box/test';
  const mock = {
    base,
    folder: '1234',
    account: '90210',
    connected: 'connected',
    identity: '90210',
    parent: '1234',
    version: '',
    downloads: 0,
    pages: 0,
    failure: 0,
    bytes: Buffer.alloc(0) as Buffer,
    afterRead: () => {},
    onList: () => {},
    discover: async () => ({
      match: mock.connected,
      connector: { gateway_base_url: base, usage_snippet: 'GET /2.0/folders/0/items' },
    }),
    request: async (url: string, init: RequestInit) => {
      assert.equal(new Headers(init.headers).has('authorization'), false);
      assert.equal(init.redirect, 'error');
      const u = new URL(url);
      assert.ok(url.startsWith(base + '/2.0/'));
      const item = {
        id: '555', name:'source.mp4',
        type: 'file',
        size: mock.bytes.length,
        parent: { id: mock.parent },
        file_version: { id: mock.version },
      };
      if (u.pathname.endsWith('/users/me')) return Response.json({ id: mock.identity });
      if (u.pathname.endsWith('/folders/1234')) return Response.json({ id: '1234', type: 'folder' });
      if (mock.failure) return new Response('secret link', { status: mock.failure, headers: { 'retry-after': '120' } });
      if (u.pathname.endsWith('/items')) {
        mock.pages++;
        mock.onList();
        assert.equal(u.searchParams.get('usemarker'), 'true');
        return Response.json({ entries: mock.version ? [item] : [], next_marker: null });
      }
      if (u.pathname.endsWith('/content')) {
        assert.equal(u.searchParams.get('version'), mock.version);
        mock.downloads++;
        mock.afterRead();
        return new Response(new Uint8Array(mock.bytes));
      }
      assert.ok(u.pathname.endsWith('/files/555'));
      return Response.json(item);
    },
  };
  return mock;
}
export type Wish = {
  pairAlias: string;
  state: string;
  wishId: string;
  scopeRevision: number;
  progressRevision: number;
  keepLooking: boolean;
  deadlineAt: string;
  nextCheckAt: string;
  history: { trigger: string }[];
};
export const etag = (w: Wish) => w.scopeRevision + ':' + w.progressRevision;
type Cleanup = { after(fn: () => Promise<void>): void };
export async function setupFollow(
  t: Cleanup,
  box = gateway(),
  model: ModelSetup = { mode: 'policy' },
  index?: Pinecone,
) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'follow-'));
  box.bytes = fs.readFileSync(markers(root));
  let now = Date.now();
  const clock = () => now;
  const cluster = await startTestCluster({ dataRoot: root, clock, box, model, index });
  t.after(async () => {
    await cluster.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  return {
    cluster,
    box,
    clock,
    root,
    advance: (ms: number) => {
      now += ms;
    },
  };
}
export async function follow(t: Cleanup, box = gateway(), index?: Pinecone) {
  const { cluster, clock, advance } = await setupFollow(t, box, undefined, index);
  const a = await signIn(cluster, 'a'),
    b = await signIn(cluster, 'b');
  for (const role of ['a', 'b'] as const)
    await ok(
      (role === 'a' ? a : b)('pairs', 'POST', {
        invitation: cluster.invitations[role],
        collectionAlias: role === 'a' ? 'alex-local' : 'countershot-input',
        searchDisclosureVersion: DISCLOSURE_VERSION,
        featureProcessingConsent: true,
      }),
    );
  const pair = await ok<{ pairAlias: string; expiresAt: string }>(a('pairs/current'));
  const { versionId } = await ok<{ versionId: string }>(
    a('recordings', 'POST', box.bytes, undefined, { 'x-collection-alias': 'alex-local' }),
  );
  const miss = await ok<Wish>(
    a('wishes', 'POST', {
      pairAlias: pair.pairAlias,
      versionId,
      startMs: 3000,
      selectedMs: 7000,
      endMs: 11000,
      confirmedQuestion: 'Private question',
    }),
  );
  assert.equal(miss.state, 'miss');
  const url = 'wishes/' + miss.wishId;
  const read = () => ok<Wish>(a(url));
  const save = (body: object = {}) => ok<Wish>(a(url + '/save', 'POST', body, etag(miss)));
  const check = async () => ok<Wish>(a(url + '/check', 'POST', {}, etag(await read())));
  return { cluster, a, b, pair, box, read, miss, url, save, check, clock, advance, db: cluster.stores.b.db };
}
