import assert from 'node:assert/strict';
import test from 'node:test';
import { follow, etag } from '../support/follow.js';
import { ok } from '../support/release.js';
import { fork, spawnSync } from 'node:child_process';
import { startRoleService } from '../../server/main.js';
import { once } from 'node:events';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { loadRoleConfig } from '../../server/config.js';
import { runWorker } from '../../server/worker.js';
import type { TestCluster } from '../support/cluster.js';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { reconciliation } from '../../server/reconciliation.js';

test('T123 late version, simultaneous checks, persisted single proposal, one import', async (t) => {
  const { a, b, url, db, box, save, read, cluster } = await follow(t);
  const w = await save();
  assert.equal(w.state, 'waiting');
  box.version = '11';
  await Promise.all([a(url + '/check', 'POST', {}, etag(w)), b('collection/check', 'POST', {}, 1)]);
  assert.equal((await read()).state, 'review');
  assert.equal(box.downloads, 1);
  assert.equal(db.prepare("SELECT count(*) n FROM reviews WHERE state='pending'").get()?.n, 1);
  assert.equal(db.prepare("SELECT count(*) n FROM observations WHERE outcome='indexed'").get()?.n, 1);
  assert.equal(cluster.stores.c.db.prepare('SELECT saved FROM matcher_queries').get()?.saved, 1);
  await ok(b('collection/check', 'POST', {}, 1));
  assert.equal(box.downloads, 1);
});
test('T123 no activation on lost enrollment and no work before both confirmations', async (t) => {
  const { save, box, cluster, db } = await follow(t);
  const real = global.fetch;
  t.after(() => {
    global.fetch = real;
  });
  global.fetch = async (url, init) =>
    String(url).startsWith(cluster.peerUrls.bExchange + '/requests/enroll')
      ? Promise.reject(Error('offline'))
      : real(url, init);
  const w = await save();
  assert.equal(w.keepLooking, false);
  assert.equal(w.state, 'enrolling');
  assert.equal(box.downloads, 0);
  assert.equal(db.prepare('SELECT saved FROM wish_instructions').get()?.saved, 0);
});

function environment(c: TestCluster, role = 'b') {
  return {
    COUNTERSHOT_DATA_ROOT: c.dataRoot,
    COUNTERSHOT_ROLE: role,
    COUNTERSHOT_CONNECTOR_MODE: role === 'b' ? 'fixture' : 'disabled',
    COUNTERSHOT_PEER_A_STATUS_URL: c.peerUrls.aStatus,
    COUNTERSHOT_PEER_C_COMPARE_URL: c.peerUrls.cCompare,
    COUNTERSHOT_SVC_B_TO_A_SECRET: c.peerSecrets.bToA,
    COUNTERSHOT_SVC_B_TO_C_SECRET: c.peerSecrets.bToC,
    COUNTERSHOT_PEER_B_EXCHANGE_URL: c.peerUrls.bExchange,
    COUNTERSHOT_PEER_C_QUERY_URL: c.peerUrls.cQuery,
    COUNTERSHOT_SVC_A_TO_B_SECRET: c.peerSecrets.aToB,
    COUNTERSHOT_SVC_A_TO_C_SECRET: c.peerSecrets.aToC,
  };
}
test(
  'T123 T146 terminate the worker at each durable boundary and resume one scheduled check',
  { timeout: 60000 },
  async (t) => {
    const { cluster, save, db, clock, box, b, read, miss } = await follow(t);
    const w = await save();
    const env = environment(cluster);
    const cfg = loadRoleConfig(env);
    const file = path.join(cluster.dataRoot, 'marker.mp4');
    let downloads = 0;
    for (const phase of ['pending', 'transfer', 'downloaded', 'indexed', 'review']) {
      const child = fork(fileURLToPath(new URL('../support/scan-child.js', import.meta.url)), [], {
        execArgv: [],
        windowsHide: true,
      });
      const exit = once(child, 'exit');
      try {
        child.send({ env, phase, file, now: clock() });
        const [result] = await Promise.race([once(child, 'message'), exit]);
        assert.equal(result?.phase, phase);
        downloads += result.downloads;
        if (phase === 'transfer') {
          const dir = path.join(cluster.dataRoot, 'b', 'imports');
          await runWorker(cfg, 'maintain', clock, box);
          assert.equal(fs.statSync(path.join(dir, fs.readdirSync(dir)[0]!)).size, 512);
        }
        if (phase === 'pending') await ok(b('collection/check', 'POST', {}, 1));
      } finally {
        child.kill('SIGKILL');
        await exit;
      }
      if (phase === 'review') {
        assert.equal(
          db.prepare("SELECT count(*) n FROM outbox_events WHERE state='pending' AND kind='wish.checked'").get()?.n,
          1,
        );
        assert.equal(
          db.prepare("SELECT count(*) n FROM scans WHERE trigger='scheduled' AND finished IS NOT NULL").get()?.n,
          1,
        );
        continue;
      }
      const lease = db.prepare("SELECT id,attempt,max_retries FROM jobs WHERE status='leased'").get()!;
      assert.equal(lease.max_retries, 2);
      assert.equal(lease.attempt, 0);
      db.prepare('UPDATE jobs SET lease_expires_at=? WHERE id=?').run(new Date(clock() - 1).toISOString(), lease.id!);
      if (phase === 'transfer') {
        await runWorker(cfg, 'maintain', clock, box);
        assert.deepEqual(fs.readdirSync(path.join(cluster.dataRoot, 'b', 'imports')), []);
      }
    }
    assert.equal(downloads, 2);
    assert.equal((await read()).state, 'waiting');
    await runWorker(cfg, 'maintain', clock, box);
    await runWorker(cfg, 'scan', clock, box);
    const completed = await read();
    assert.equal(completed.wishId, miss.wishId);
    assert.equal(completed.state, 'review');
    assert.deepEqual(
      completed.history.map((h) => h.trigger),
      ['scheduled'],
    );
    assert.equal(db.prepare('SELECT count(*) n FROM reviews').get()?.n, 1);
    assert.equal(db.prepare('SELECT count(*) n FROM search_effects').get()?.n, 1);
    assert.equal(db.prepare("SELECT count(*) n FROM observations WHERE outcome!='indexed'").get()?.n, 0);
    assert.equal(db.prepare('SELECT count(*) n FROM scans WHERE marker IS NOT NULL').get()?.n, 0);
    assert.equal(box.downloads, 0);
    assert.ok(w.keepLooking);
  },
);

test('T139 matcher startup expires queries, maintenance CLI reports cleanup and refuses scans on C', async (t) => {
  const { cluster } = await follow(t);
  const env = environment(cluster, 'c');
  const db = cluster.stores.c.db;
  assert.equal(db.prepare('UPDATE matcher_queries SET expires_at=?').run(new Date(0).toISOString()).changes, 1);
  const service = await startRoleService(loadRoleConfig(env));
  await service.close();
  assert.equal(db.prepare('SELECT count(*) n FROM matcher_queries').get()?.n, 0);
  const cli = (command: string) =>
    spawnSync(process.execPath, ['dist/server/worker.js', command], {
      env,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 10000,
    });
  const result = cli('maintain');
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.role, 'c');
  assert.ok(report.complete && report.elapsedMs >= 0 && Array.isArray(report.cleanup));
  assert.equal(cli('scan').status, 1);
});

test('T123 missing confirmations roll back, a new enrollment uses a higher revision', async (t) => {
  const { cluster, save, clock, advance, a, url, read, db } = await follow(t);
  const cfg = loadRoleConfig(environment(cluster, 'a'));
  const real = global.fetch;
  t.after(() => {
    global.fetch = real;
  });
  global.fetch = async (url, init) =>
    String(url).endsWith('/requests/enroll') && JSON.parse(String(init?.body)).phase === 'activate'
      ? Promise.reject(Error())
      : real(url, init);
  assert.equal((await save()).state, 'enrolling');
  for (const delay of [60001, 300001]) {
    advance(delay);
    await runWorker(cfg, 'maintain', clock);
  }
  const restored = await read();
  assert.equal(restored.keepLooking, false);
  assert.equal(restored.state, 'miss');
  assert.equal(db.prepare('SELECT stage FROM enrollment').get()?.stage, 'abandoned');
  assert.equal(cluster.stores.c.db.prepare('SELECT stage FROM enrollment').get()?.stage, 'abandoned');
  global.fetch = real;
  await ok(a(url + '/save', 'POST', {}, etag(restored)));
  assert.equal((await read()).scopeRevision, 3);
  assert.equal((await read()).state, 'waiting');
});

test('T123 every enrollment reply can be lost after commit without repeating the effect', async (t) => {
  const { cluster, save, db } = await follow(t);
  const real = global.fetch;
  t.after(() => {
    global.fetch = real;
  });
  let dropped = 0;
  global.fetch = async (url, init) => {
    const r = await real(url, init);
    if (String(url).endsWith('/enroll')) {
      assert.equal(r.status, 200);
      dropped++;
      throw Error('dropped');
    }
    return r;
  };
  assert.equal((await save()).state, 'waiting');
  assert.equal(dropped, 4);
  for (const store of [db, cluster.stores.c.db])
    assert.equal(store.prepare("SELECT count(*) n FROM event_receipts WHERE kind='follow'").get()?.n, 2);
});

test('US2 durable wake fences a lost process, resumes once and replays only its final receipt', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wake-'));
  const file = path.join(root, 'work.sqlite');
  const db = new DatabaseSync(file);
  const other = new DatabaseSync(file);
  t.after(() => {
    db.close();
    other.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  let now = Date.now();
  db.exec("CREATE TABLE tasks(subject TEXT PRIMARY KEY, due INTEGER); INSERT INTO tasks VALUES('private',0)");
  const source = "SELECT 'event' kind,subject,due FROM tasks";
  const first = reconciliation(db, source, () => now);
  const next = reconciliation(other, source, () => now);
  const wake = { runId: randomUUID(), limit: 2 };
  let resume!: () => void;
  const blocked = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const lost = first.run(wake, async (lease) => {
    await blocked;
    lease.commit('complete', () => assert.fail('stale publication'));
  });
  await assert.rejects(next.run(wake, async () => assert.fail('concurrent replay')));
  now += 180001;
  const receipt = await next.run(wake, async (lease) => {
    assert.equal(lease.recovered, true);
    lease.commit('complete', () => other.exec('DELETE FROM tasks'));
  });
  resume();
  await assert.rejects(lost);
  assert.equal(receipt.completed, 1);
  assert.equal(receipt.recovered, 1);
  assert.equal(receipt.nextDue, null);
  assert.doesNotMatch(JSON.stringify(receipt), /private/);
  assert.deepEqual(await first.run(wake, async () => assert.fail('duplicate work')), receipt);
  await assert.rejects(first.run({ ...wake, limit: 1 }, async () => {}));
});

test('US2 expired permission, cancellation and failed inventory cannot publish completed checks', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(
    "CREATE TABLE tasks(subject TEXT, due INTEGER); INSERT INTO tasks VALUES('cancel',1),('expired',2),('failure',3)",
  );
  const work = reconciliation(db, "SELECT 'event' kind,subject,due FROM tasks");
  const result = await work.run({ runId: randomUUID(), limit: 3 }, async (lease) => {
    if (lease.subject === 'failure') throw Error('provider /secret');
    db.prepare('DELETE FROM tasks WHERE subject=?').run(lease.subject);
    lease.commit('complete', () => assert.fail('retired work'));
  });
  assert.equal(result.completed, 0);
  assert.equal(result.retired, 2);
  assert.equal(result.deferred, 1);
  assert.ok(result.nextDue! > result.finished);
  assert.doesNotMatch(JSON.stringify(result), /secret/);
});

test('US2 an idle connection cannot hold a saved wish volume open during worker shutdown', async (t) => {
  const { cluster, save } = await follow(t);
  assert.equal((await save()).state, 'waiting');
  // A preconnected browser can leave a TCP connection without an HTTP request.
  const idle = connect(Number(new URL(cluster.aUrl).port), '127.0.0.1');
  await once(idle, 'connect');
  await new Promise((resolve) => setTimeout(resolve, 50));
  const stopped = cluster.stop();
  let timeout: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      stopped,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(Error('Idle connection blocked shutdown')), 3000);
      }),
    ]);
    assert.equal(cluster.stores.b.db.isOpen, false);
  } finally {
    clearTimeout(timeout);
    idle.destroy();
    await stopped;
  }
});

test('owner worker reconciles lost acknowledgement without storing peer evidence and clears an expired task',async t=>{
  const {wake}=await import('../../server/personal-agent/worker.js');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'owner-wake-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const file=path.join(dir,'pending.json');
  const identity={origin:'http://127.0.0.1:12345',token:'c'.repeat(43),role:'contributor' as const,
    generation:1,expires:Date.now()+900000};
  const task={work:randomUUID(),role:identity.role,scope:'b'.repeat(64),lease:randomUUID(),
    generation:1,revision:1,expires:Date.now()+60000};
  let request='',effect='';
  await assert.rejects(wake(dir,identity,async (route,body)=>{
    if (route==='claim') {
      request=(body as {request:string}).request;
      return task;
    }
    if (route==='page') return {batchIndex:0,batchTotal:1,lengthMs:4000,instantRelMs:1500,
      queryLandmarks:[{hash:12345,tMs:80}],candidates:[{candidateAlias:'f'.repeat(64),landmarks:[]}]};
    effect=(body as {effect:string}).effect;
    throw Error('lost receipt');
  }));
  const raw=fs.readFileSync(file,'utf8');
  assert.doesNotMatch(raw,/landmarks|candidate|batches|token|hash|lease/i);
  assert.deepEqual(Object.keys(JSON.parse(raw)).sort(),
    ['delivering','effect','expires','generation','next','phase','request','work']);
  assert.equal(JSON.parse(raw).expires,identity.expires, 'receipt lookup survives the short lease');
  assert.equal(JSON.parse(raw).delivering,true);
  assert.equal(JSON.parse(raw).effect,effect);
  let count=0;
  await wake(dir,identity,async (route,body)=>{
    assert.equal(route,'claim');
    if (count++) return;
    assert.equal((body as {request:string}).request,request);
    return {receipt:randomUUID(),effect};
  });
  assert.equal(fs.existsSync(file),false);
  await assert.rejects(wake(dir,identity,async()=>{throw Error('offline');}));
  assert.equal(fs.existsSync(file),true);
  await wake(dir,{...identity,expires:Date.now()-1},async()=>assert.fail());
  assert.deepEqual(fs.readdirSync(dir),[]);
});
