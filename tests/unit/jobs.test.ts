import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { openRoleDatabase } from '../../server/store/database.js';
import {
  cancelScopeJobs,
  claimNextJob,
  enqueueJob,
  failJob,
  recoverExpiredLeases,
  RETRY_BACKOFF_MS,
} from '../../server/store/jobs.js';

describe('server/store/jobs retry, lease and cleanup policy (T030)', () => {
  let tmpDir: string;
  let store: ReturnType<typeof openRoleDatabase>;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-jobs-'));
    store = openRoleDatabase({ dbPath: path.join(tmpDir, 'b.sqlite'), role: 'b' });
  });

  after(() => {
    store.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('enforces unique keys, 1m then 5m backoff, pause after 2 retries, provider delay floor and terminal cancellation', () => {
    let nowMs = Date.parse('2026-12-27T18:00:00Z');
    const clock = () => nowMs;

    assert.deepEqual(RETRY_BACKOFF_MS, [60_000, 300_000]);

    const j1 = enqueueJob(store.db, clock, { opKey: 'scan:w1:1', kind: 'scan', scopeAlias: 'w1' });
    const j1Dup = enqueueJob(store.db, clock, { opKey: 'scan:w1:1', kind: 'scan', scopeAlias: 'w1' });
    assert.equal(j1.id, j1Dup.id);

    const c1 = claimNextJob(store.db, clock, 'worker-1', 30_000);
    assert.equal(c1?.id, j1.id);
    assert.equal(claimNextJob(store.db, clock, 'worker-2', 30_000), null);

    // Retry 1 -> 1 minute floor.
    const f1 = failJob(store.db, clock, j1.id, { kind: 'transient', safeError: 'network timeout' });
    assert.equal(f1.status, 'queued');
    assert.equal(Date.parse(f1.nextRunAt) - nowMs, 60_000);
    assert.equal(claimNextJob(store.db, clock, 'worker-1', 30_000), null);

    nowMs += 60_000;
    assert.equal(claimNextJob(store.db, clock, 'worker-1', 30_000)?.id, j1.id);

    // Retry 2 with provider delay longer than normal 5-minute backoff -> respect floor.
    const f2 = failJob(store.db, clock, j1.id, {
      kind: 'transient',
      safeError: 'rate limited',
      providerDelayMs: 600_000,
    });
    assert.equal(f2.status, 'queued');
    assert.equal(Date.parse(f2.nextRunAt) - nowMs, 600_000);

    nowMs += 600_000;
    assert.equal(claimNextJob(store.db, clock, 'worker-1', 30_000)?.id, j1.id);

    // Third failure pauses after 2 retries.
    const f3 = failJob(store.db, clock, j1.id, { kind: 'transient', safeError: 'still failing' });
    assert.equal(f3.status, 'paused');

    // Permanent failure stops immediately.
    const perm = enqueueJob(store.db, clock, { opKey: 'bad:1', kind: 'scan', scopeAlias: 'w2' });
    claimNextJob(store.db, clock, 'worker-1', 30_000);
    const fPerm = failJob(store.db, clock, perm.id, { kind: 'permanent', safeError: 'invalid format' });
    assert.equal(fPerm.status, 'failed_permanent');

    // Lease expiry recovery & terminal cancellation winning over delayed events.
    const leaseJob = enqueueJob(store.db, clock, { opKey: 'lease:1', kind: 'scan', scopeAlias: 'w3' });
    claimNextJob(store.db, clock, 'worker-1', 10_000);
    nowMs += 15_000;
    assert.equal(recoverExpiredLeases(store.db, clock), 1);

    // Cleanup obligation stays outstanding past ordinary job cancellation.
    store.db
      .prepare(
        "INSERT INTO cleanup_obligations (id, cause, scope_key, target_service, target_ref, trigger_at, due_at, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)",
      )
      .run(
        'cln-1',
        'cancelled',
        'w3',
        'b',
        'tmp/cut-1',
        new Date(nowMs).toISOString(),
        new Date(nowMs + 900_000).toISOString(),
        new Date(nowMs).toISOString(),
      );

    cancelScopeJobs(store.db, clock, 'w3');
    const row = store.db.prepare('SELECT status FROM jobs WHERE id = ?').get(leaseJob.id) as { status: string };
    assert.equal(row.status, 'cancelled');
    const cln = store.db.prepare('SELECT status FROM cleanup_obligations WHERE id = ?').get('cln-1') as { status: string };
    assert.equal(cln.status, 'pending');
  });
});
