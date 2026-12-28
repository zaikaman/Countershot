import type { DatabaseSync } from 'node:sqlite';
import type { RequestHandler } from 'express';
import type { OperationStatus } from '../../shared/contracts.js';
import { ApiError } from './errors.js';

export function operationStatus(db: DatabaseSync): RequestHandler {
  return (req, res) => {
    const sess = req.countershotSession!;
    const opId = String(req.params.id ?? '').trim();
    const row = db
      .prepare(
        `SELECT operation_id, owner_id, session_hash, resource_id, revision, state, retry_after_ms, result_json, error_json
         FROM operations
         WHERE operation_id = ?`,
      )
      .get(opId) as
      | {
          operation_id: string;
          owner_id: string | null;
          session_hash: string | null;
          resource_id: string;
          revision: number;
          state: OperationStatus['state'];
          retry_after_ms: number;
          result_json: string | null;
          error_json: string | null;
        }
      | undefined;

    if (
      !row ||
      row.owner_id !== sess.ownerId ||
      (row.session_hash !== null && row.session_hash !== sess.tokenHash)
    ) {
      throw new ApiError('not_found', 'Operation not found.', 'Check your active tasks list.');
    }

    const parsedError = row.error_json
      ? (JSON.parse(row.error_json) as NonNullable<OperationStatus['error']>)
      : undefined;
    const body: OperationStatus = {
      operationId: row.operation_id,
      resourceId: row.resource_id,
      revision: row.revision,
      state: row.state,
      retryAfterMs: row.retry_after_ms,
      ...(row.result_json ? { result: JSON.parse(row.result_json) as Record<string, unknown> } : {}),
      ...(parsedError ? { error: parsedError } : {}),
    };
    res.setHeader('ETag', `"${row.revision}"`);
    res.status(200).json(body);
  };
}
