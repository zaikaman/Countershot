import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { atomic } from './database.js';

export function reserveDecision(db: DatabaseSync, wish: string, revision: number, decision: string) {
  return atomic(db, () => {
    const prior = db
      .prepare('SELECT action FROM model_decisions WHERE wish=? AND revision=? AND decision=?')
      .get(wish, revision, decision);
    if (prior) return { action: prior.action as string | null };
    if (db.prepare("SELECT 1 FROM model_decisions WHERE wish=? AND outcome IN ('reserved','unknown')").get(wish))
      return { action: null };
    const id = randomUUID();
    db.prepare("INSERT INTO model_decisions VALUES(?,?,?,?,'reserved',NULL,?,NULL)").run(
      id,
      wish,
      revision,
      decision,
      new Date().toISOString(),
    );
    return { id };
  });
}
export function finishDecision(db: DatabaseSync, id: string, action: string | null, certain: boolean) {
  db.prepare("UPDATE model_decisions SET action=?,outcome=? WHERE id=? AND outcome='reserved'").run(
    action,
    certain ? 'completed' : 'unknown',
    id,
  );
}
export function recoverBilling(db: DatabaseSync) {
  db.prepare("UPDATE model_decisions SET outcome='unknown' WHERE outcome='reserved'").run();
}
export function reconcileDecision(db: DatabaseSync, id: string, status: string, evidence: string) {
  if (
    !['charged', 'not_charged'].includes(status) ||
    !evidence.trim() ||
    !db
      .prepare("UPDATE model_decisions SET outcome=?,evidence_digest=? WHERE id=? AND outcome='unknown'")
      .run(status, createHash('sha256').update(evidence).digest('hex'), id).changes
  )
    throw Error('Expected an unresolved decision and verified provider evidence.');
}
