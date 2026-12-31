import { expireQueriesOnC } from './store/features.js';
import { runCleanupSweep } from './store/cleanup.js';
import { recoverFollowUp } from './agent/enroll.js';
import { runScan } from './agent/scan.js';
import type { BoxSource } from './integrations/box.js';
import { recoverSaves } from './http/saves.js';
import { bindIndex } from './store/windows.js';
import type { Pinecone } from './integrations/pinecone.js';
import type { ModelSetup } from './agent/model.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { expireScopes, reconcileScope } from './agent/close.js';
import { bootstrapLocalStores, type BootstrapMaterial } from '../scripts/bootstrap.js';
import { mountMatcherCompareRoutes, mountMatcherQueryRoutes } from './http/comparison.js';
import { createOwnerApp } from './http/owners.js';
import { createPeerClientForA, createPeerClientForB } from './http/peer-client.js';
import { createPeerListenerApp, mountExchangeRoutes, mountStatusRoutes } from './http/peers.js';
import { openRoleDatabase, type RoleDatabaseHandle } from './store/database.js';

export interface LocalCluster {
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
  apps: Record<'a' | 'b', import('express').Express>;
  maintain(scan: boolean, check?: () => void): Promise<void>;
  checkArrival(check?: () => void, id?: string): Promise<boolean>;
  stop(): Promise<void>;
}

// server.close() can wait for a speculative TCP connection that has never
// sent a request. Retiring a visit must release its stores even in that case.
const preconnected = new WeakMap<http.Server, Set<import('node:net').Socket>>();
function listen(server: http.Server, port: number): Promise<number> {
  const unused = new Set<import('node:net').Socket>();
  preconnected.set(server, unused);
  server.on('connection', (socket) => {
    unused.add(socket);
    socket.once('close', () => unused.delete(socket));
  });
  server.prependListener('request', (request) => unused.delete(request.socket));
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
  return new Promise((resolve) => {
    server.close(() => resolve());
    for (const socket of preconnected.get(server) ?? []) socket.destroy();
  });
}

export async function startLocalCluster(options: {
  dataRoot: string;
  box?: BoxSource | ((store: RoleDatabaseHandle) => BoxSource);
  index?: Pinecone | undefined;
  model?: ModelSetup;
  origin?: string;
  cookieName?: string;
  workspace?: string;
  aPort?: number;
  bPort?: number;
  clock?: () => number;
  webDistDir?: string;
}): Promise<LocalCluster> {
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

  let savePeer: import('./agent/close.js').ScopePeer | undefined;
  let purgeFromA: (alias: string) => Promise<void>;
  const servers: http.Server[] = [];

  try {
    // Start C query and compare listeners first so A/B peer clients know their exact ports.
    const srvCQuery = http.createServer(
      createPeerListenerApp({
        role: 'c',
        listener: 'query',
        db: storeC.db,
        buildId: 'local-cluster',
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
        buildId: 'local-cluster',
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
        buildId: 'local-cluster',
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
    peerB.searchPeer.box = typeof options.box === 'function' ? options.box(storeB) : options.box;
    const srvBExchange = http.createServer(
      createPeerListenerApp({
        role: 'b',
        listener: 'exchange',
        db: storeB.db,
        buildId: 'local-cluster',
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
    const portA = options.origin ? 0 : await listen(srvA, options.aPort ?? 0);
    const aUrl = options.origin ?? `http://127.0.0.1:${portA}`;
    const appA = createOwnerApp({
      friendDb: options.workspace ? storeB.db : undefined,
      ...(options.workspace && options.cookieName
        ? { cookieName: options.cookieName, tokenPrefix: options.workspace + '.a.' }
        : {}),
      role: 'a',
      db: storeA.db,
      allowedOrigin: aUrl,
      buildId: 'local-cluster',
      mediaDir: path.join(options.dataRoot, 'a', 'media'),
      webDistDir,
      clock,
      consentPeer: peerA.consentPeer,
      model: options.model,
      wishPeer: peerA.wishPeer,
    });
    if (!options.origin) {
      srvA.on('request', appA);
      servers.push(srvA);
    }

    const srvB = http.createServer();
    const portB = options.origin ? 0 : await listen(srvB, options.bPort ?? 0);
    const bUrl = options.origin ?? `http://127.0.0.1:${portB}`;
    const appB = createOwnerApp({
      friendDb: options.workspace ? storeA.db : undefined,
      ...(options.workspace && options.cookieName
        ? { cookieName: options.cookieName, tokenPrefix: options.workspace + '.b.' }
        : {}),
      role: 'b',
      db: storeB.db,
      allowedOrigin: bUrl,
      ...(options.workspace && options.model?.provider
        ? {model:{mode:options.model.mode,provider:options.model.provider}}
        : {}),
      buildId: 'local-cluster',
      mediaDir: path.join(options.dataRoot, 'b', 'media'),
      webDistDir,
      clock,
      consentPeer: peerB.consentPeer,
      searchPeer: peerB.searchPeer,
      inputFolderAlias: 'countershot-input',
      outputFolderAlias: 'countershot-output-private',
    });
    if (!options.origin) {
      srvB.on('request', appB);
      servers.push(srvB);
    }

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
      apps: { a: appA, b: appB },
      checkArrival: (check,id) => runScan(
        { db: storeB.db, clock, peer: peerB.searchPeer, consentPeer: peerB.consentPeer },
        'arrival', { ...(check && { check }), ...(id && { id }) },
      ),
      async maintain(scan,check) {
        expireScopes(storeA.db, clock);
        expireScopes(storeB.db, clock);
        expireQueriesOnC(storeC.db, clock());
        await recoverFollowUp(storeA.db, clock, peerA.wishPeer);
        await reconcileScope(storeA.db, clock, peerA.consentPeer);
        await reconcileScope(storeB.db, clock, peerB.consentPeer);
        await runCleanupSweep(storeC.db, clock);
        if (scan) {
          check?.();
          const done = await runScan(
            { db: storeB.db, clock, peer: peerB.searchPeer, consentPeer: peerB.consentPeer },
            'scheduled', check ? {check} : {},
          );
          if (check && !done) throw Error('Scheduled comparison deferred');
        }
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
