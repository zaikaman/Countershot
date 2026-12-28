import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { openRoleDatabase, SCHEMA_VERSION } from '../../server/store/database.js';
import {
  acknowledgeOutboxEvent,
  applyInboundEvent,
  commitWithOutboxEvent,
  getReceiptForCaller,
  listPendingOutboxEvents,
} from '../../server/store/events.js';
import { purgeExpiredTerminalHistory, recordHistory } from '../../server/store/history.js';

describe('server/store foundation database, events and history (T027)', () => {
  let tmpBase: string;
  const stores: Array<ReturnType<typeof openRoleDatabase>> = [];

  before(() => {
    tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-store-'));
  });

  after(() => {
    for (const s of stores) {
      s.close();
    }
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  it('migrates four isolated role stores idempotently, rejects role mismatch and rolls back failed writes', () => {
    const roles = ['a', 'b', 'c', 'sample'] as const;
    for (const role of roles) {
      const dbPath = path.join(tmpBase, role, 'store.sqlite');
      const first = openRoleDatabase({ dbPath, role });
      first.close();
      const second = openRoleDatabase({ dbPath, role });
      stores.push(second);
      const ver = second.db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as { value: string };
      assert.equal(ver.value, String(SCHEMA_VERSION));
    }

    assert.throws(() =>
      openRoleDatabase({ dbPath: path.join(tmpBase, 'a', 'store.sqlite'), role: 'b' }),
    );

    const dbA = stores[0]!;
    const dbB = stores[1]!;
    assert.throws(() => {
      dbA.transaction(() => {
        dbA.db
          .prepare("INSERT INTO terminal_scopes (scope_key, terminal_kind, resource_revision, closed_at) VALUES (?, ?, ?, ?)")
          .run('pair:p1', 'withdrawn', 1, '2026-12-27T00:00:00Z');
        throw new Error('simulated crash before commit');
      });
    });
    assert.equal(
      dbA.db.prepare('SELECT count(*) as c FROM terminal_scopes').get() as { c: number } | undefined
        ? (dbA.db.prepare('SELECT count(*) as c FROM terminal_scopes').get() as { c: number }).c
        : -1,
      0,
    );

    // Confirm role isolation: B does not see A's history writes.
    recordHistory(dbA.db, {
      occurredAt: '2026-12-20T00:00:00Z',
      actorClass: 'owner_a',
      resourceAlias: 'wish-1',
      action: 'search_started',
      triggerKind: 'manual',
      outcome: 'ok',
      terminal: true,
    });
    const bCount = (dbB.db.prepare('SELECT count(*) as c FROM audit_history').get() as { c: number }).c;
    assert.equal(bCount, 0);

    // Purge terminal history older than 7 days while keeping recent entries.
    recordHistory(dbA.db, {
      occurredAt: '2026-12-27T17:00:00Z',
      actorClass: 'owner_a',
      resourceAlias: 'wish-2',
      action: 'search_started',
      triggerKind: 'manual',
      outcome: 'ok',
      terminal: true,
    });
    const purged = purgeExpiredTerminalHistory(dbA.db, Date.parse('2026-12-27T18:00:00Z'));
    assert.equal(purged, 1);
  });

  it('commits outbox atomically, handles sequence gaps, closure overtaking pending work and idempotent receipts', () => {
    const now = () => Date.parse('2026-12-27T18:00:00Z');
    const dbA = stores[0]!;
    const dbB = stores[1]!;

    const env1 = commitWithOutboxEvent(
      dbA.db,
      now,
      () => {
        // Local transition inside same transaction.
      },
      {
        eventId: 'evt-1',
        operationId: 'op-1',
        sender: 'a',
        audience: 'b',
        pairAlias: 'pair-1',
        pairRevision: 1,
        resourceRevision: 1,
        kind: 'wish.requested',
        payload: { lengthMs: 8000 },
      },
    );
    assert.equal(env1.sequence, 1);
    assert.equal(listPendingOutboxEvents(dbA.db).length, 1);

    // Deliver sequence 2 before sequence 1 -> gap deferred on B.
    const env2 = commitWithOutboxEvent(
      dbA.db,
      now,
      () => {},
      {
        eventId: 'evt-2',
        operationId: 'op-2',
        sender: 'a',
        audience: 'b',
        pairAlias: 'pair-1',
        pairRevision: 1,
        resourceRevision: 2,
        kind: 'wish.updated',
        payload: { lengthMs: 7000 },
      },
    );
    assert.equal(env2.sequence, 2);

    const gapRes = applyInboundEvent(dbB.db, now, env2, () => {});
    assert.equal(gapRes.status, 'gap_deferred');

    // Deliver sequence 1 -> applied. Duplicate -> idempotent replay.
    const app1 = applyInboundEvent(dbB.db, now, env1, () => {});
    assert.equal(app1.status, 'applied');
    const dup1 = applyInboundEvent(dbB.db, now, env1, () => {
      throw new Error('must not reapply duplicate');
    });
    assert.equal(dup1.status, 'duplicate');
    for (const change of [{ pairAlias: 'another' }, { payload: { lengthMs: 42 } }, { sequence: 9 }]) {
      assert.equal(applyInboundEvent(dbB.db, now, { ...env1, ...change }, () => {}).status, 'conflict');
    }
    assert.equal(getReceiptForCaller(dbB.db, 'a', 'b', 'evt-1')?.appliedRevision, 1);
    assert.equal(getReceiptForCaller(dbB.db, 'c', 'b', 'evt-1'), null);

    // An unrelated closure takes effect immediately but leaves the gap open.
    assert.equal(applyInboundEvent(dbB.db, now, {
      ...env1, eventId: 'other-close', sequence: 4, kind: 'wish.closed', wishAlias: 'other',
    }, () => {}).status, 'applied');
    assert.equal(applyInboundEvent(dbB.db, now, env2, () => {}).status, 'applied');

    // Closure overtakes a gap (sequence 5) and blocks delayed positive event (sequence 3).
    const closeEnv = {
      ...env1,
      eventId: 'evt-close',
      operationId: 'op-close',
      sequence: 5,
      resourceRevision: 5,
      kind: 'pair.closed',
      payload: { reason: 'withdrawn' },
    };
    const closeRes = applyInboundEvent(dbB.db, now, closeEnv, () => {});
    assert.equal(closeRes.status, 'applied');

    const latePositive = {
      ...env1,
      eventId: 'evt-late',
      operationId: 'op-late',
      sequence: 3,
      resourceRevision: 3,
      kind: 'wish.requested',
      payload: { lengthMs: 5000 },
    };
    const blocked = applyInboundEvent(dbB.db, now, latePositive, () => {
      throw new Error('closed scope must never apply positive event');
    });
    assert.equal(blocked.status, 'ignored_terminal');

    acknowledgeOutboxEvent(dbA.db, 'evt-1', new Date(now()).toISOString());
    assert.equal(listPendingOutboxEvents(dbA.db).length, 1);
  });
});
