import { startLocalCluster, type LocalCluster } from '../../server/local-cluster.js';
export interface TestCluster extends LocalCluster {
  seedOperation(input: {
    role: 'a' | 'b';
    operationId: string;
    state: 'pending' | 'running' | 'completed';
  }): string;
}
export async function startTestCluster(options: Parameters<typeof startLocalCluster>[0]): Promise<TestCluster> {
  const cluster = await startLocalCluster(options);
  const clock = options.clock ?? Date.now;
  const { a: storeA, b: storeB } = cluster.stores;
  return {
    ...cluster,
    seedOperation: ({ role, operationId, state }) => {
      const db = role === 'a' ? storeA.db : storeB.db;
      const owner = db.prepare('SELECT id FROM owners WHERE role = ?').get(role) as { id: string };
      const nowIso = new Date(clock()).toISOString();
      db.prepare(
        `INSERT INTO operations (operation_id, owner_id, session_hash, resource_id, revision, state, retry_after_ms, created_at, updated_at)
           VALUES (?, ?, NULL, ?, 1, ?, 250, ?, ?)`,
      ).run(operationId, owner.id, `res-${operationId}`, state, nowIso, nowIso);
      return operationId;
    },
  };
}
