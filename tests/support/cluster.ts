import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { bootstrapLocalStores, type BootstrapMaterial } from '../../scripts/bootstrap.js';
import { createOwnerApp } from '../../server/http/owners.js';
import { createPeerListenerApp } from '../../server/http/peers.js';
import { openRoleDatabase, type RoleDatabaseHandle } from '../../server/store/database.js';

export interface TestCluster {
  dataRoot: string;
  aUrl: string;
  bUrl: string;
  peerUrls: {
    aStatus: string;
    bExchange: string;
    cQuery: string;
    cCompare: string;
  };
  users: BootstrapMaterial['users'];
  peerSecrets: BootstrapMaterial['serviceSecrets'];
  stores: { a: RoleDatabaseHandle; b: RoleDatabaseHandle; c: RoleDatabaseHandle };
  seedOperation(input: { role: 'a' | 'b'; operationId: string; state: 'pending' | 'running' | 'completed' }): string;
  stop(): Promise<void>;
}

function listen(server: http.Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.listen(port, '127.0.0.1', (err?: Error) => {
      if (err) {
        reject(err);
        return;
      }
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Expected TCP listener address.'));
        return;
      }
      resolve(addr.port);
    });
  });
}

function closeServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

export async function startTestCluster(options: {
  dataRoot: string;
  aPort?: number;
  bPort?: number;
  clock?: () => number;
  webDistDir?: string;
}): Promise<TestCluster> {
  bootstrapLocalStores({ dataRoot: options.dataRoot, includeMatcher: true });
  const material = JSON.parse(
    fs.readFileSync(path.join(options.dataRoot, 'private', 'bootstrap.json'), 'utf8'),
  ) as BootstrapMaterial;

  const storeA = openRoleDatabase({ dbPath: path.join(options.dataRoot, 'a', 'store.sqlite'), role: 'a' });
  const storeB = openRoleDatabase({ dbPath: path.join(options.dataRoot, 'b', 'store.sqlite'), role: 'b' });
  const storeC = openRoleDatabase({ dbPath: path.join(options.dataRoot, 'c', 'store.sqlite'), role: 'c' });

  const webDistDir = options.webDistDir ?? path.resolve('dist', 'web');

  const servers: http.Server[] = [];

  try {
    // Allocate listener servers first so allowedOrigin matches the exact bound port.
    const srvA = http.createServer();
    const portA = await listen(srvA, options.aPort ?? 0);
    const aUrl = `http://127.0.0.1:${portA}`;
    srvA.on('request', createOwnerApp({ role: 'a', db: storeA.db, allowedOrigin: aUrl, buildId: 'test-cluster', webDistDir, clock: options.clock }));
    servers.push(srvA);

    const srvB = http.createServer();
    const portB = await listen(srvB, options.bPort ?? 0);
    const bUrl = `http://127.0.0.1:${portB}`;
    srvB.on('request', createOwnerApp({ role: 'b', db: storeB.db, allowedOrigin: bUrl, buildId: 'test-cluster', webDistDir, clock: options.clock }));
    servers.push(srvB);

    const secrets = material.serviceSecrets;
    const srvAStatus = http.createServer(
      createPeerListenerApp({
        role: 'a',
        listener: 'status',
        db: storeA.db,
        buildId: 'test-cluster',
        acceptedSecrets: { b: secrets.bToA },
        knownOtherSecrets: [secrets.aToB, secrets.aToC, secrets.bToC],
      }),
    );
    const portAStatus = await listen(srvAStatus, 0);
    servers.push(srvAStatus);

    const srvBExchange = http.createServer(
      createPeerListenerApp({
        role: 'b',
        listener: 'exchange',
        db: storeB.db,
        buildId: 'test-cluster',
        acceptedSecrets: { a: secrets.aToB },
        knownOtherSecrets: [secrets.bToA, secrets.aToC, secrets.bToC],
      }),
    );
    const portBExchange = await listen(srvBExchange, 0);
    servers.push(srvBExchange);

    const srvCQuery = http.createServer(
      createPeerListenerApp({
        role: 'c',
        listener: 'query',
        db: storeC.db,
        buildId: 'test-cluster',
        acceptedSecrets: { a: secrets.aToC },
        knownOtherSecrets: [secrets.aToB, secrets.bToA, secrets.bToC],
      }),
    );
    const portCQuery = await listen(srvCQuery, 0);
    servers.push(srvCQuery);

    const srvCCompare = http.createServer(
      createPeerListenerApp({
        role: 'c',
        listener: 'compare',
        db: storeC.db,
        buildId: 'test-cluster',
        acceptedSecrets: { b: secrets.bToC },
        knownOtherSecrets: [secrets.aToB, secrets.aToC, secrets.bToA],
      }),
    );
    const portCCompare = await listen(srvCCompare, 0);
    servers.push(srvCCompare);

    return {
      dataRoot: options.dataRoot,
      aUrl,
      bUrl,
      peerUrls: {
        aStatus: `http://127.0.0.1:${portAStatus}`,
        bExchange: `http://127.0.0.1:${portBExchange}`,
        cQuery: `http://127.0.0.1:${portCQuery}`,
        cCompare: `http://127.0.0.1:${portCCompare}`,
      },
      users: material.users,
      peerSecrets: secrets,
      stores: { a: storeA, b: storeB, c: storeC },
      seedOperation: ({ role, operationId, state }) => {
        const db = role === 'a' ? storeA.db : storeB.db;
        const owner = db.prepare('SELECT id FROM owners WHERE role = ?').get(role) as { id: string };
        const nowIso = new Date(options.clock?.() ?? Date.now()).toISOString();
        db.prepare(
          `INSERT INTO operations (operation_id, owner_id, session_hash, resource_id, revision, state, retry_after_ms, created_at, updated_at)
           VALUES (?, ?, NULL, ?, 1, ?, 250, ?, ?)`,
        ).run(operationId, owner.id, `res-${operationId}`, state, nowIso, nowIso);
        return operationId;
      },
      stop: async () => {
        for (const s of servers) {
          await closeServer(s);
        }
        storeA.close();
        storeB.close();
        storeC.close();
      },
    };
  } catch (err) {
    for (const s of servers) {
      await closeServer(s);
    }
    storeA.close();
    storeB.close();
    storeC.close();
    throw err;
  }
}
