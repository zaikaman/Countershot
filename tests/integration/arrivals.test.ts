import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DemoInputs, clearedMedia, liveProviders } from '../../server/demo/inputs.js';
import { arrivalQueue } from '../../server/demo/queue.js';
import { DISCLOSURE_VERSION } from '../../server/store/pairs.js';
import { testFolder } from '../support/demo-box.js';
import { openOwners } from '../../server/demo/owner.js';
import type { DemoBox } from '../../server/demo/inputs.js';
import { fakeIndex } from '../support/pinecone.js';
import { startTestCluster } from '../support/cluster.js';
import { ok, signIn, type Preview, type Release } from '../support/release.js';
import { etag, type Wish } from '../support/follow.js';

const check = () => {};
test('separate cleanup refuses changed receipts, recovers a lost deletion and keeps credentials out of search', async (t) => {
  const { box, data } = testFolder();
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const media = await clearedMedia();
  let attempts = 0;
  const source: DemoBox = {
    ...box,
    cleanup: {
      async verify() {},
      async remove(pin, guard) {
        guard();
        attempts++;
        assert.equal(pin.account, box.account);
        assert.equal(pin.folder, box.folder);
        assert.equal(pin.item, '1');
        assert.equal(pin.version, '21');
        if (attempts === 1) {
          assert.equal(pin.recover, false);
          assert.equal(pin.etag, '4');
          assert.equal(pin.name, data.get('1')!.name);
          data.delete('1');
          throw Error('Lost reply before trash was checked');
        }
        assert.equal(pin.recover, true);
        assert.equal(pin.etag, null);
      },
    },
  };
  const inputs = new DemoInputs(db, source, media);
  assert.equal('cleanup' in inputs.source(check), false);
  await inputs.deliver(inputs.reserve('seat-01', Date.now()), check);
  data.get('1')!.version = '30';
  await assert.rejects(inputs.clean(check));
  assert.equal(attempts, 0);
  data.get('1')!.version = '21';
  await assert.rejects(inputs.clean(check), /Lost reply/);
  assert.equal(db.prepare('SELECT state FROM arrivals').get()!.state, 'deleting');
  await new DemoInputs(db, source, media).clean(check);
  assert.equal(attempts, 2);
  assert.equal(db.prepare('SELECT count(*) n FROM arrivals').get()!.n, 0);
});

test('a staged arrival survives shutdown and produces one review on the next scheduled check', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-schedule-'));
  const { box, flags, data } = testFolder();
  flags.deletion = true;
  const { index } = fakeIndex();
  const media = await clearedMedia();
  let now = Date.now();
  const open = () => openOwners(root, box, index, media, check, () => now);
  let owner = await open();
  t.after(async () => {
    await owner.cluster.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const pair = await owner.prepare();
  await owner.prepareWish(pair, now + 3600000);
  await owner.stageForSchedule('seat-01');
  assert.equal(owner.cluster.stores.b.db.prepare('SELECT count(*) n FROM reviews').get()!.n, 0);
  await owner.cluster.stop();
  now += 900000;
  owner = await open();
  assert.equal(await owner.prepare(), pair);
  await owner.cluster.maintain(true);
  await owner.cluster.maintain(true);
  const db = owner.cluster.stores.b.db;
  assert.equal(db.prepare('SELECT count(*) n FROM reviews').get()!.n, 1);
  assert.equal(
    db.prepare("SELECT count(*) n FROM scans WHERE trigger='scheduled' AND finished IS NOT NULL").get()!.n,
    1,
  );
  assert.equal(db.prepare("SELECT count(*) n FROM jobs WHERE kind='arrival'").get()!.n, 0);
  assert.equal(flags.uploads, 1);
  await owner.clear();
  assert.equal(data.size, 0);
});
test('private arrival refuses a fixture binding, reconciles a lost reply, and quarantines changed or undeletable inputs', async (t) => {
  await assert.rejects(
    liveProviders({
      account: '123',
      folders: ['321'],
      boxGateway: 'fixture',
      pineconeGateway: 'fixture',
      pineconeHost: 'fixture',
      stopAt: Date.now() + 1000,
    }),
  );
  const { box, data, flags } = testFolder();
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const media = await clearedMedia();
  const inputs = new DemoInputs(db, box, media);
  assert.throws(() => inputs.reserve('../room-01', Date.now()));
  const id = inputs.reserve('seat-01', Date.now());
  flags.shared = true;
  await assert.rejects(inputs.deliver(id, check));
  assert.equal(flags.uploads, 0);
  flags.shared = false;
  flags.lost = true;
  flags.corrupt = true;
  await assert.rejects(inputs.deliver(id, check));
  flags.corrupt = false;
  const restarted = new DemoInputs(db, box, media);
  await restarted.deliver(id, check);
  assert.equal(restarted.reserve('seat-01', Date.now()), id);
  assert.equal(flags.uploads, 1);
  assert.throws(() => restarted.source(check).authorizeInput!('1', '21', 'changed'));
  data.get('1')!.version = '42';
  await assert.rejects(restarted.clean(check));
  data.get('1')!.version = '21';
  await assert.rejects(restarted.clean(check));
  assert.equal(data.size, 1);
  flags.deletion = true;
  await restarted.clean(check);
  assert.equal(data.size, 0);
});

for (const first of ['seat-02', 'seat-01'])
  test('owner arrival flow with simulated gateways, first ' + first, async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arrival-'));
    const { box, flags } = testFolder();
    const media = await clearedMedia();
    let inputs!: DemoInputs;
    const { index, state } = fakeIndex();
    let now = Date.now();
    let latency = 0;
    const originalRequest = box.request;
    box.request = async (address, init) => {
      if (address.includes('/users/me?')) now += latency;
      return originalRequest(address, init);
    };
    const cluster = await startTestCluster({
      dataRoot: root,
      clock: () => now,
      box: ({ db }) => {
        inputs = new DemoInputs(db, box, media);
        return inputs.source(check);
      },
      index,
    });
    const queue = arrivalQueue(cluster, inputs, check, () => now);
    t.after(async () => {
      await cluster.stop();
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    });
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
    const { pairAlias } = await ok<{ pairAlias: string }>(a('pairs/current'));
    const { versionId } = await ok<{ versionId: string }>(
      a('recordings', 'POST', fs.readFileSync('fixtures/party/room-01.mp4'), undefined, {
        'x-collection-alias': 'alex-local',
      }),
    );
    const miss = await ok<Wish>(
      a('wishes', 'POST', {
        pairAlias,
        versionId,
        startMs: 4000,
        selectedMs: 8000,
        endMs: 12000,
        confirmedQuestion: 'Did he kiss her hand?',
      }),
    );
    assert.equal(miss.state, 'miss');
    const url = 'wishes/' + miss.wishId;
    const w = await ok<Wish>(a(url + '/save', 'POST', {}, etag(miss)));
    assert.equal(w.state, 'waiting');
    for (const choice of [first, first === 'seat-02' ? 'seat-01' : 'seat-02']) {
      assert.equal(queue.add(choice), queue.add(choice));
      assert.deepEqual(await Promise.all([queue.run(), queue.run()]), [true, false]);
      assert.equal(queue.statuses().at(-1)?.status, 'completed');
      const read = await ok<Wish>(a(url));
      assert.equal(read.wishId, w.wishId);
      if (choice === 'seat-02' && flags.uploads === 1) {
        assert.equal(read.state, 'incomplete');
        assert.equal((await ok<{ items: unknown[] }>(b('reviews'))).items.length, 0);
      } else assert.equal(read.state, 'review');
    }
    assert.ok(state.calls.some((c) => c.name === 'search' && c.body.top_k === 20 && c.body.fusion));
    const { items } = await ok<{ items: { reviewId: string; deadlineAt: string }[] }>(b('reviews'));
    assert.equal(items.length, 1);
    const review = 'reviews/' + items[0]!.reviewId;
    assert.notEqual((await a(url + '/media')).status, 200);
    if (first === 'seat-01') {
      const decline = await b(review + '/decision', 'POST', { decision: 'decline', reviewRevision: 1 }, 1);
      assert.ok(decline.ok, await decline.text());
      await cluster.checkArrival();
      assert.equal((await ok<{ items: unknown[] }>(b('reviews'))).items.length, 0);
      assert.notEqual((await a(url + '/media')).status, 200);
      return;
    }
    const p = await ok<Preview>(
      b(
        review + '/preview',
        'POST',
        { startMs: 7000, endMs: 13000, label: 'Garden camera', expiry: items[0]!.deadlineAt },
        1,
      ),
    );
    const cut = await b(review + '/media?revision=' + p.revision);
    assert.equal(cut.status, 200);
    const bytes = Buffer.from(await cut.arrayBuffer());
    await ok(
      b(
        review + '/acknowledge',
        'POST',
        { reviewRevision: p.revision, previewDigest: p.previewDigest },
        p.revision,
      ),
    );
    await ok(
      b(
        review + '/decision',
        'POST',
        {
          decision: 'approve',
          reviewRevision: p.revision,
          previewDigest: p.previewDigest,
          recipientLabel: 'Alex',
          rights: 'playback',
          subjectConfirmed: true,
          previewConfirmed: true,
        },
        p.revision,
      ),
    );
    const r = await a(url);
    const { release } = (await r.json()) as { release: Release };
    assert.equal(release.durationMs, 6000);
    assert.ok(Math.abs(release.startA - 5000) < 100);
    // The live gateway took hundreds of milliseconds per Box check. Make the
    // delay deterministic and assert it is charged once from request start.
    const requestStart = now;
    latency = 550;
    const lease = await ok<{ validForMs: number; expiresAt: string }>(
      a(
        url + '/playback',
        'POST',
        {
          action: 'start',
          grantAlias: release.grantAlias,
          grantRevision: release.grantRevision,
          playId: randomUUID(),
          sequence: 1,
        },
        r.headers.get('etag')!.replaceAll('"', ''),
      ),
    );
    assert.equal(now - requestStart, 550);
    assert.equal(lease.validForMs, 2000);
    assert.equal(Date.parse(lease.expiresAt), requestStart + 2000);
    latency = 0;
    const viewed = await a(url + '/media');
    assert.equal(viewed.status, 200);
    assert.ok(bytes.equals(Buffer.from(await viewed.arrayBuffer())));
    now = requestStart + 2000;
    assert.equal((await a(url + '/media')).ok, false);
  });
