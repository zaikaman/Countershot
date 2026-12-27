import type { DatabaseSync } from 'node:sqlite';

export const TERMINAL_HISTORY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export type HistoryActorClass = 'owner_a' | 'owner_b' | 'peer_a' | 'peer_b' | 'peer_c' | 'worker' | 'system';

export interface HistoryEntryInput {
  occurredAt: string;
  actorClass: HistoryActorClass;
  resourceAlias?: string | undefined;
  action: string;
  triggerKind: 'manual' | 'scheduled' | 'peer' | 'system';
  outcome: 'ok' | 'denied' | 'incomplete' | 'missed' | 'error';
  safeReason?: string | undefined;
  terminal?: boolean | undefined;
}

const REDACT_REASON_RE = /(?:https?:\/\/|bearer\s+\S+|(?:token|secret|password|key)\s*[:=]\s*\S+)/gi;

function sanitizeReason(raw: string | undefined): string | null {
  if (!raw) return null;
  return raw.replace(REDACT_REASON_RE, '[REDACTED]').slice(0, 160);
}

export function recordHistory(db: DatabaseSync, entry: HistoryEntryInput): void {
  db.prepare(
    `INSERT INTO audit_history (
      occurred_at, actor_class, resource_alias, action, trigger_kind, outcome, safe_reason, terminal
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    entry.occurredAt,
    entry.actorClass,
    entry.resourceAlias ?? null,
    entry.action.slice(0, 80),
    entry.triggerKind,
    entry.outcome,
    sanitizeReason(entry.safeReason),
    entry.terminal ? 1 : 0,
  );
}

export function purgeExpiredTerminalHistory(db: DatabaseSync, nowMs: number): number {
  const cutoffIso = new Date(nowMs - TERMINAL_HISTORY_RETENTION_MS).toISOString();
  const res = db
    .prepare('DELETE FROM audit_history WHERE terminal = 1 AND occurred_at < ?')
    .run(cutoffIso);
  return Number(res.changes);
}
