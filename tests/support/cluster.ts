import type { BoxSource } from '../../server/integrations/box.js';
import { recoverSaves } from '../../server/http/saves.js';
import { bindIndex } from '../../server/store/windows.js';
import type { Pinecone } from '../../server/integrations/pinecone.js';
import type { ModelSetup } from '../../server/agent/model.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { expireScopes, reconcileScope } from '../../server/agent/close.js';
import { bootstrapLocalStores, type BootstrapMaterial } from '../../scripts/bootstrap.js';
import { mountMatcherCompareRoutes, mountMatcherQueryRoutes } from '../../server/http/comparison.js';
import { createOwnerApp } from '../../server/http/owners.js';
import { createPeerClientForA, createPeerClientForB } from '../../server/http/peer-client.js';
import { createPeerListenerApp, mountExchangeRoutes, mountStatusRoutes } from '../../server/http/peers.js';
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
  invitations: BootstrapMaterial['invitations'];
  peerSecrets: BootstrapMaterial['serviceSecrets'];
  stores: { a: RoleDatabaseHandle; b: RoleDatabaseHandle; c: RoleDatabaseHandle };
  seedOperation(input: {
    role: 'a' | 'b';
    operationId: string;
    state: 'pending' | 'running' | 'completed';
  }): string;
  stop(): Promise<void>;
}

function listen(server: http.Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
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
  box?: BoxSource;
  index?: Pinecone | undefined;
  model?: ModelSetup;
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
  const clock = options.clock ?? (() => Date.now());
  const secrets = material.serviceSecrets;

  let savePeer: import('../../server/agent/close.js').ScopePeer | undefined;
  let purgeFromA: (alias: string) => Promise<void>;
  const servers: http.Server[] = [];

  try {
    // Start C query and compare listeners first so A/B peer clients know their exact ports.
    const srvCQuery = http.createServer(
      createPeerListenerApp({
        role: 'c',
        listener: 'query',
        db: storeC.db,
        buildId: 'test-cluster',
        acceptedSecrets: { a: secrets.aToC },
        knownOtherSecrets: [secrets.aToB, secrets.bToA, secrets.bToC],
        mountHandlers: (app, auth) => {
          mountMatcherQueryRoutes(app, auth, storeC.db, clock);
        },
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
        mountHandlers: (app, auth) => {
          mountMatcherCompareRoutes(app, auth, storeC.db, clock);
        },
      }),
    );
    const portCCompare = await listen(srvCCompare, 0);
    servers.push(srvCCompare);

    const srvAStatus = http.createServer(
      createPeerListenerApp({
        role: 'a',
        listener: 'status',
        db: storeA.db,
        buildId: 'test-cluster',
        acceptedSecrets: { b: secrets.bToA },
        knownOtherSecrets: [secrets.aToB, secrets.aToC, secrets.bToC],
        mountHandlers: (app, auth) => {
          mountStatusRoutes(app, auth, {
            db: storeA.db,
            clock,
            consentPeer: {
              saveRequest: (route, init) => savePeer!.saveRequest!(route, init),
              deleteQueryOnC: (alias) => purgeFromA(alias),
              postEvent: (event) => savePeer!.postEvent(event),
            },
            deleteQueryOnC: (alias) => purgeFromA(alias),
          });
        },
      }),
    );
    const portAStatus = await listen(srvAStatus, 0);
    servers.push(srvAStatus);

    const aStatusUrl = `http://127.0.0.1:${portAStatus}`;
    const cQueryUrl = `http://127.0.0.1:${portCQuery}`;
    const cCompareUrl = `http://127.0.0.1:${portCCompare}`;

    const peerB = createPeerClientForB({
      aStatusUrl,
      cCompareUrl,
      bToASecret: secrets.bToA,
      bToCSecret: secrets.bToC,
    });

    bindIndex(storeB.db, options.index ?? 'fixture');
    peerB.searchPeer.box = options.box;
    const srvBExchange = http.createServer(
      createPeerListenerApp({
        role: 'b',
        listener: 'exchange',
        db: storeB.db,
        buildId: 'test-cluster',
        acceptedSecrets: { a: secrets.aToB },
        knownOtherSecrets: [secrets.bToA, secrets.aToC, secrets.bToC],
        mountHandlers: (app, auth) => {
          mountExchangeRoutes(app, auth, {
            db: storeB.db,
            clock,
            deleteQueryOnC: peerB.consentPeer?.deleteQueryOnC,
            searchPeer: peerB.searchPeer,
            consentPeer: peerB.consentPeer,
          });
        },
      }),
    );
    const portBExchange = await listen(srvBExchange, 0);
    servers.push(srvBExchange);

    const bExchangeUrl = `http://127.0.0.1:${portBExchange}`;
    const peerA = createPeerClientForA({
      bExchangeUrl,
      cQueryUrl,
      aToBSecret: secrets.aToB,
      aToCSecret: secrets.aToC,
    });

    savePeer = peerA.consentPeer;
    purgeFromA = peerA.wishPeer.deleteQueryOnC;
    expireScopes(storeA.db, clock);
    expireScopes(storeB.db, clock);
    await reconcileScope(storeA.db, clock, peerA.consentPeer);
    await reconcileScope(storeB.db, clock, peerB.consentPeer);

    await recoverSaves({ role: 'a', db: storeA.db, clock, consentPeer: peerA.consentPeer }, true);
    await recoverSaves(
      { role: 'b', db: storeB.db, clock, peer: peerB.searchPeer, consentPeer: peerB.consentPeer },
      true,
    );
    // Allocate owner listener servers so allowedOrigin matches the exact bound port.
    const srvA = http.createServer();
    const portA = await listen(srvA, options.aPort ?? 0);
    const aUrl = `http://127.0.0.1:${portA}`;
    srvA.on(
      'request',
      createOwnerApp({
        role: 'a',
        db: storeA.db,
        allowedOrigin: aUrl,
        buildId: 'test-cluster',
        mediaDir: path.join(options.dataRoot, 'a', 'media'),
        webDistDir,
        clock,
        consentPeer: peerA.consentPeer,
        model: options.model,
        wishPeer: peerA.wishPeer,
      }),
    );
    servers.push(srvA);

    const srvB = http.createServer();
    const portB = await listen(srvB, options.bPort ?? 0);
    const bUrl = `http://127.0.0.1:${portB}`;
    srvB.on(
      'request',
      createOwnerApp({
        role: 'b',
        db: storeB.db,
        allowedOrigin: bUrl,
        buildId: 'test-cluster',
        mediaDir: path.join(options.dataRoot, 'b', 'media'),
        webDistDir,
        clock,
        consentPeer: peerB.consentPeer,
        searchPeer: peerB.searchPeer,
        inputFolderAlias: 'countershot-input',
        outputFolderAlias: 'countershot-output-private',
      }),
    );
    servers.push(srvB);

    return {
      dataRoot: options.dataRoot,
      aUrl,
      bUrl,
      peerUrls: {
        aStatus: aStatusUrl,
        bExchange: bExchangeUrl,
        cQuery: cQueryUrl,
        cCompare: cCompareUrl,
      },
      users: material.users,
      invitations: material.invitations,
      peerSecrets: secrets,
      stores: { a: storeA, b: storeB, c: storeC },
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
      stop: async () => {
        if (!storeA.db.isOpen) return;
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
