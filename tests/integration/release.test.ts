import { ServerResponse } from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixture, digest, ok } from '../support/release.js';

test('T086 exact bytes, simultaneous reads, placement, integrity and cancellation', async (t) => {
  const f = await fixture(t);
  const p = await f.prepare();
  const preview = Buffer.from(await (await f.b(f.review + '/media')).arrayBuffer());
  assert.equal(digest(preview), p.previewDigest);
  const files = () =>
    fs.readdirSync(path.join(f.root, 'a'), { recursive: true }).filter((n) => String(n).endsWith('.mp4'));
  const before = files();
  await f.approve(p);
  const { action, media, release } = await f.ready();
  assert.equal(release.startA, 4000);
  assert.equal(release.sourceLagMs, 0);
  assert.equal(release.durationMs, 6000);
  assert.equal(release.label, 'Side view');
  await ok(action());
  const reads = await Promise.all([media(), media()]);
  for (const read of reads) assert.equal(digest(Buffer.from(await read.arrayBuffer())), p.previewDigest);
  assert.deepEqual(files(), before);
  const file = String(f.cluster.stores.b.db.prepare('SELECT file_path FROM grants').get()?.file_path);
  fs.writeFileSync(file, Buffer.alloc(preview.length));
  assert.equal((await media()).ok, false);
  fs.writeFileSync(file, preview);
  assert.equal((await f.a(f.wish, 'DELETE')).status, 204);
  assert.equal((await action(2)).ok, false);
  assert.equal((await media()).ok, false);
  assert.ok(!fs.existsSync(file));
});

test('T086 replacement between preview and approval, then stale access', async (t) => {
  const f = await fixture(t);
  const p = await f.prepare();
  await ok(
    f.b('recordings', 'POST', f.bytes, f.source.versionId, {
      'x-recording-id': f.source.recordingId,
      'x-collection-alias': 'jo-local',
    }),
  );
  assert.equal((await f.b(f.review + '/decision', 'POST', f.approval(p), p.revision)).ok, false);
  assert.equal((await f.b(f.review + '/media')).ok, false);
  assert.equal((await f.a(f.wish + '/media')).ok, false);
});

test('T086 lost ready reply, closure before acknowledgment, replay cannot restore a release', async (t) => {
  const f = await fixture(t);
  const p = await f.prepare();
  const original = globalThis.fetch;
  let lost = false;
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    const r = await original(url, init);
    if (url.endsWith('/events') && !lost && String(init?.body).includes('wish.ready')) {
      lost = true;
      await f.a(f.wish, 'DELETE');
      throw Error('lost acknowledgment');
    }
    return r;
  });
  await f.b(f.review + '/decision', 'POST', f.approval(p), p.revision);
  assert.ok(lost);
  assert.equal((await ok<{ state: string }>(f.a(f.wish))).state, 'closed');
  assert.equal((await f.a(f.wish + '/media')).ok, false);
  assert.equal((await f.b(f.review + '/media')).ok, false);
});

test('T086 cancellation before ready delivery leaves later wishes deliverable', async (t) => {
  const f = await fixture(t);
  const p = await f.prepare();
  const original = globalThis.fetch;
  let attempts = 0;
  const outage = t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (url.includes('/receipts/') || String(init?.body).includes('wish.ready')) {
      attempts++;
      throw Error('unreachable');
    }
    return original(url, init);
  });
  await f.approve(p);
  const before = attempts;
  assert.ok(before > 0);
  const { items } = await ok<{ items: { status: string }[] }>(f.b('grants'));
  assert.equal(items[0]?.status, 'active');
  assert.equal(attempts, before, 'local grant management must not wait for a peer retry');
  outage.mock.restore();
  assert.equal((await f.a(f.wish, 'DELETE')).status, 204);
  const next = await f.request();
  await next.approve(await next.prepare());
  await next.ready();
  assert.equal((await f.a(f.wish + '/media')).ok, false);
});

test('T086 a trim or closure during a live check invalidates the pending commit', async (t) => {
  const f = await fixture(t);
  const p = await f.prepare();
  const original = globalThis.fetch;
  let interrupt: (() => Promise<void>) | undefined;
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    const reply = await original(url, init);
    if (url.includes('/active/') && interrupt) {
      const work = interrupt;
      interrupt = undefined;
      await work();
    }
    return reply;
  });
  interrupt = async () => {
    await f.preview({ label: 'Updated' }, 2);
  };
  assert.equal((await f.b(f.review + '/decision', 'POST', f.approval(p), 2)).ok, false);
  assert.equal(f.cluster.stores.b.db.prepare('SELECT count(*) n FROM grants').get()?.n, 0);
  const other = await f.request();
  await other.approve(await other.prepare());
  const play = await other.ready();
  await ok(play.action());
  interrupt = async () => {
    await f.b('grants/' + play.release.grantAlias, 'DELETE', undefined, 1);
  };
  assert.equal((await play.media()).ok, false);
  assert.equal((await play.action(2)).ok, false);
});

test('T086 cancellation during rendering removes the partial job and blocks late publication', async (t) => {
  const f = await fixture(t);
  const pending = f.b(f.review + '/preview', 'POST', f.trim, 1);
  const db = f.cluster.stores.b.db;
  for (let i = 0; i < 200 && !db.prepare("SELECT 1 FROM review_revisions WHERE state='rendering'").get(); i++)
    await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(db.prepare("SELECT 1 FROM review_revisions WHERE state='rendering'").get());
  await f.a(f.wish, 'DELETE');
  assert.equal((await pending).ok, false);
  assert.deepEqual(fs.readdirSync(path.join(f.root, 'b', 'renders')), []);
  assert.equal((await f.b(f.review + '/media')).ok, false);
});

test('T086 revocation aborts an open backpressured relay without a delivery receipt', async (t) => {
  const f = await fixture(t);
  await f.approve(await f.prepare());
  const play = await f.ready();
  await ok(play.action());
  const write = ServerResponse.prototype.write;
  let suspended = false;
  t.mock.method(ServerResponse.prototype, 'write', function (this: ServerResponse, chunk: Uint8Array) {
    if (!suspended && this.req.url?.startsWith('/releases/')) {
      suspended = true;
      // Hold the remainder on B with the connection open after the first authorized bytes.
      Reflect.apply(write, this, [chunk.subarray(0, 512)]);
      return false;
    }
    return Reflect.apply(write, this, [chunk]);
  });
  const response = await play.media();
  assert.equal(response.status, 200);
  const reader = response.body!.getReader();
  assert.equal((await reader.read()).value?.length, 512);
  const pending = assert.rejects(reader.read());
  assert.equal((await f.b('grants/' + play.release.grantAlias, 'DELETE', undefined, 1)).status, 204);
  await pending;
  assert.equal(f.cluster.stores.b.db.prepare('SELECT delivered_at FROM grants').get()?.delivered_at, null);
  assert.equal((await play.media()).ok, false);
});

test('T086 late start cannot retire a newer authorized playback', async (t) => {
  const f = await fixture(t);
  await f.approve(await f.prepare());
  const older = await f.ready();
  const newer = await f.ready();
  const original = globalThis.fetch;
  let delayed = false;
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    const response = await original(url, init);
    if (!delayed && url.includes('/active/')) {
      delayed = true;
      await ok(newer.action());
    }
    return response;
  });
  assert.equal((await older.action()).ok, false);
  assert.ok(delayed);
  assert.equal((await newer.media('HEAD')).status, 200);
  await ok(newer.action(2));
});
