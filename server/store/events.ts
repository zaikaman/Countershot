import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export type PeerService = 'a' | 'b' | 'c';

export interface PeerEventEnvelope {
  eventId: string;
  operationId: string;
  sender: PeerService;
  audience: PeerService;
  pairAlias: string;
  pairRevision: number;
  wishAlias?: string | undefined;
  wishRevision?: number | undefined;
  resourceRevision: number;
  sequence: number;
  kind: string;
  expiry?: string | undefined;
  payload: Record<string, unknown>;
}

export interface EventReceipt {
  eventId: string;
  appliedRevision: number;
  status: string;
  appliedAt: string;
}

export type InboundApplyResult =
  | { status: 'applied'; receipt: EventReceipt }
  | { status: 'duplicate'; receipt: EventReceipt }
  | { status: 'conflict'; reason: string }
  | { status: 'gap_deferred'; expectedSequence: number }
  | { status: 'ignored_stale'; appliedRevision: number }
  | { status: 'ignored_terminal'; closedAt: string };

function streamKeyFor(sender: PeerService, audience: PeerService, pairAlias: string): string {
  return `${sender}->${audience}:${pairAlias}`;
}

function scopeKeyFor(envelope: PeerEventEnvelope): string {
  return envelope.wishAlias ? `wish:${envelope.pairAlias}:${envelope.wishAlias}` : `pair:${envelope.pairAlias}`;
}

function isClosureKind(kind: string): boolean {
  return kind === 'close' || kind.endsWith('.closed') || kind.endsWith('.revoked') || kind.endsWith('.cancelled');
}

export function commitWithOutboxEvent(
  db: DatabaseSync,
  clock: () => number,
  localWriteFn: () => void,
  draft: Omit<PeerEventEnvelope, 'sequence'>,
): PeerEventEnvelope {
  const nowIso = new Date(clock()).toISOString();
  const streamKey = streamKeyFor(draft.sender, draft.audience, draft.pairAlias);

  db.exec('SAVEPOINT outbox_write');
  try {
    localWriteFn();

    const seqRow = db
      .prepare('SELECT next_seq FROM event_sequences WHERE stream_key = ?')
      .get(streamKey) as { next_seq: number } | undefined;
    const sequence = seqRow ? seqRow.next_seq : 1;
    if (seqRow) {
      db.prepare('UPDATE event_sequences SET next_seq = ? WHERE stream_key = ?').run(sequence + 1, streamKey);
    } else {
      db.prepare('INSERT INTO event_sequences (stream_key, next_seq) VALUES (?, ?)').run(streamKey, sequence + 1);
    }

    db.prepare(
      `INSERT INTO outbox_events (
        event_id, operation_id, sender, audience, pair_alias, pair_revision,
        wish_alias, wish_revision, resource_revision, sequence, kind, expiry,
        payload_json, state, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    ).run(
      draft.eventId,
      draft.operationId,
      draft.sender,
      draft.audience,
      draft.pairAlias,
      draft.pairRevision,
      draft.wishAlias ?? null,
      draft.wishRevision ?? null,
      draft.resourceRevision,
      sequence,
      draft.kind,
      draft.expiry ?? null,
      JSON.stringify(draft.payload),
      nowIso,
    );

    db.exec('RELEASE outbox_write');
    return { ...draft, sequence };
  } catch (err) {
    try {
      db.exec('ROLLBACK TO outbox_write; RELEASE outbox_write');
    } catch {
      // ignore
    }
    throw err;
  }
}

export function applyInboundEvent(
  db: DatabaseSync,
  clock: () => number,
  envelope: PeerEventEnvelope,
  applyLocalFn: (env: PeerEventEnvelope) => void,
): InboundApplyResult {
  const nowIso = new Date(clock()).toISOString();
  const streamKey = streamKeyFor(envelope.sender, envelope.audience, envelope.pairAlias);
  const scopeKey = scopeKeyFor(envelope);
  const pairScopeKey = `pair:${envelope.pairAlias}`;
  const closure = isClosureKind(envelope.kind);
  const canonical = JSON.stringify(envelope, (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
      : value,
  );
  const digest = createHash('sha256').update(canonical).digest('hex');

  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db
      .prepare(
        `SELECT event_id, resource_revision, applied_status, applied_at, content_digest
         FROM event_receipts
         WHERE sender = ? AND event_id = ?`,
      )
      .get(envelope.sender, envelope.eventId) as
      | { event_id: string; resource_revision: number; applied_status: string; applied_at: string; content_digest: string | null }
      | undefined;

    if (existing) {
      if (existing.resource_revision !== envelope.resourceRevision || existing.content_digest !== digest) {
        db.exec('COMMIT');
        return {
          status: 'conflict',
          reason: `Event "${envelope.eventId}" was already recorded with revision ${existing.resource_revision}.`,
        };
      }
      db.exec('COMMIT');
      return {
        status: 'duplicate',
        receipt: {
          eventId: existing.event_id,
          appliedRevision: existing.resource_revision,
          status: existing.applied_status,
          appliedAt: existing.applied_at,
        },
      };
    }

    const terminal = db
      .prepare(
        `SELECT closed_at FROM terminal_scopes
         WHERE scope_key = ? OR scope_key = ?
         LIMIT 1`,
      )
      .get(scopeKey, pairScopeKey) as { closed_at: string } | undefined;

    if (terminal && !closure) {
      db.prepare(
        `INSERT INTO event_receipts (sender, event_id, audience, stream_key, sequence, resource_revision, kind, content_digest, applied_status, applied_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ignored_terminal', ?)`,
      ).run(
        envelope.sender,
        envelope.eventId,
        envelope.audience,
        streamKey,
        envelope.sequence,
        envelope.resourceRevision,
        envelope.kind,
        digest,
        nowIso,
      );
      db.exec('COMMIT');
      return { status: 'ignored_terminal', closedAt: terminal.closed_at };
    }

    if (!closure) {
      // A closure may overtake a gap for another wish in this pair. Only the
      // contiguous prefix can make that earlier, unrelated event stale.
      const lastSeqRow = db
        .prepare(`SELECT MAX(sequence) AS max_seq FROM (
          SELECT sequence, ROW_NUMBER() OVER (ORDER BY sequence) AS position
          FROM (SELECT DISTINCT sequence FROM event_receipts WHERE stream_key = ?)
        ) WHERE position = sequence`)
        .get(streamKey) as { max_seq: number | null };
      const lastSeq = lastSeqRow.max_seq ?? 0;
      if (envelope.sequence > lastSeq + 1) {
        db.exec('COMMIT');
        return { status: 'gap_deferred', expectedSequence: lastSeq + 1 };
      }
      if (envelope.sequence <= lastSeq) {
        db.prepare(
          `INSERT INTO event_receipts (sender, event_id, audience, stream_key, sequence, resource_revision, kind, content_digest, applied_status, applied_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ignored_stale', ?)`,
        ).run(
          envelope.sender,
          envelope.eventId,
          envelope.audience,
          streamKey,
          envelope.sequence,
          envelope.resourceRevision,
          envelope.kind,
          digest,
          nowIso,
        );
        db.exec('COMMIT');
        return { status: 'ignored_stale', appliedRevision: lastSeq };
      }
    }

    applyLocalFn(envelope);

    if (closure) {
      db.prepare(
        `INSERT INTO terminal_scopes (scope_key, terminal_kind, resource_revision, closed_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(scope_key) DO UPDATE SET
           resource_revision = MAX(terminal_scopes.resource_revision, excluded.resource_revision)`,
      ).run(scopeKey, envelope.kind, envelope.resourceRevision, nowIso);
    }

    db.prepare(
      `INSERT INTO event_receipts (sender, event_id, audience, stream_key, sequence, resource_revision, kind, content_digest, applied_status, applied_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'applied', ?)`,
    ).run(
      envelope.sender,
      envelope.eventId,
      envelope.audience,
      streamKey,
      envelope.sequence,
      envelope.resourceRevision,
      envelope.kind,
      digest,
      nowIso,
    );

    db.exec('COMMIT');
    return {
      status: 'applied',
      receipt: {
        eventId: envelope.eventId,
        appliedRevision: envelope.resourceRevision,
        status: 'applied',
        appliedAt: nowIso,
      },
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore
    }
    throw err;
  }
}

export function getReceiptForCaller(
  db: DatabaseSync,
  sender: PeerService,
  audience: PeerService,
  eventId: string,
): EventReceipt | null {
  const row = db
    .prepare(
      `SELECT event_id, resource_revision, applied_status, applied_at
       FROM event_receipts
       WHERE sender = ? AND audience = ? AND event_id = ?`,
    )
    .get(sender, audience, eventId) as
    | { event_id: string; resource_revision: number; applied_status: string; applied_at: string }
    | undefined;
  if (!row) return null;
  return {
    eventId: row.event_id,
    appliedRevision: row.resource_revision,
    status: row.applied_status,
    appliedAt: row.applied_at,
  };
}

export function listPendingOutboxEvents(db: DatabaseSync): PeerEventEnvelope[] {
  const rows = db
    .prepare(
      `SELECT event_id, operation_id, sender, audience, pair_alias, pair_revision,
              wish_alias, wish_revision, resource_revision, sequence, kind, expiry, payload_json
       FROM outbox_events
       WHERE state = 'pending'
       ORDER BY created_at ASC, sequence ASC`,
    )
    .all() as Array<{
    event_id: string;
    operation_id: string;
    sender: PeerService;
    audience: PeerService;
    pair_alias: string;
    pair_revision: number;
    wish_alias: string | null;
    wish_revision: number | null;
    resource_revision: number;
    sequence: number;
    kind: string;
    expiry: string | null;
    payload_json: string;
  }>;

  return rows.map((r) => ({
    eventId: r.event_id,
    operationId: r.operation_id,
    sender: r.sender,
    audience: r.audience,
    pairAlias: r.pair_alias,
    pairRevision: r.pair_revision,
    ...(r.wish_alias ? { wishAlias: r.wish_alias } : {}),
    ...(r.wish_revision !== null ? { wishRevision: r.wish_revision } : {}),
    resourceRevision: r.resource_revision,
    sequence: r.sequence,
    kind: r.kind,
    ...(r.expiry ? { expiry: r.expiry } : {}),
    payload: JSON.parse(r.payload_json) as Record<string, unknown>,
  }));
}

export function acknowledgeOutboxEvent(db: DatabaseSync, eventId: string, ackedAtIso: string): void {
  db.prepare("UPDATE outbox_events SET state = 'acked', acked_at = ? WHERE event_id = ?").run(ackedAtIso, eventId);
}
