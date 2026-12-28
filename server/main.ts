import { recoverRenders } from './store/cleanup.js';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expireScopes, reconcileScope } from './agent/close.js';
import { formatRedactedConfig, loadRoleConfig, type RoleConfig } from './config.js';
import { mountMatcherCompareRoutes, mountMatcherQueryRoutes } from './http/comparison.js';
import { createOwnerApp } from './http/owners.js';
import { createPeerClientForA, createPeerClientForB } from './http/peer-client.js';
import { createPeerListenerApp, mountExchangeRoutes, mountStatusRoutes } from './http/peers.js';
import { openRoleDatabase, type RoleDatabaseHandle } from './store/database.js';

export interface StartedRoleService {
  config: RoleConfig;
  store: RoleDatabaseHandle;
  servers: http.Server[];
  close(): Promise<void>;
}

function listenOn(server: http.Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
}

function closeServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

export async function startRoleService(config: RoleConfig, options?: { webDistDir?: string }): Promise<StartedRoleService> {
  const store = openRoleDatabase({ dbPath: config.dbPath, role: config.role });
  const servers: http.Server[] = [];
  const clock = () => Date.now();
  const mediaDir = path.join(config.roleRoot, 'media');

  try {
    if (config.role === 'a') {
      const peerA = createPeerClientForA({
        bExchangeUrl: config.peerUrls.bExchange,
        cQueryUrl: config.peerUrls.cQuery,
        aToBSecret: config.svcSecrets.aToB,
        aToCSecret: config.svcSecrets.aToC,
      });

      expireScopes(store.db, clock);
      await reconcileScope(store.db, clock, peerA.consentPeer);
      const origin = config.publicOrigin ?? `http://${config.host}:${config.webPort ?? 4101}`;
      const ownerApp = createOwnerApp({
        role: 'a',
        db: store.db,
        allowedOrigin: origin,
        buildId: config.buildId,
        mediaDir,
        webDistDir: options?.webDistDir,
        clock,
        consentPeer: peerA.consentPeer,
        wishPeer: peerA.wishPeer,
      });
      if (config.webPort !== null) {
        const srv = http.createServer(ownerApp);
        await listenOn(srv, config.webPort, config.host);
        servers.push(srv);
      }

      if (config.peerPorts.status !== null) {
        const statusApp = createPeerListenerApp({
          role: 'a',
          listener: 'status',
          db: store.db,
          buildId: config.buildId,
          acceptedSecrets: config.svcSecrets.bToA ? { b: config.svcSecrets.bToA } : {},
          knownOtherSecrets: [config.svcSecrets.aToB, config.svcSecrets.aToC, config.svcSecrets.bToC].filter(
            (s): s is string => Boolean(s),
          ),
          mountHandlers: (app, auth) => {
            mountStatusRoutes(app, auth, { db: store.db, clock, deleteQueryOnC: peerA.wishPeer.deleteQueryOnC });
          },
        });
        const srv = http.createServer(statusApp);
        await listenOn(srv, config.peerPorts.status, config.host);
        servers.push(srv);
      }
    }

    if (config.role === 'b') {
      recoverRenders(store.db, clock);
      const peerB = createPeerClientForB({
        aStatusUrl: config.peerUrls.aStatus,
        cCompareUrl: config.peerUrls.cCompare,
        bToASecret: config.svcSecrets.bToA,
        bToCSecret: config.svcSecrets.bToC,
      });

      expireScopes(store.db, clock);
      await reconcileScope(store.db, clock, peerB.consentPeer);
      const origin = config.publicOrigin ?? `http://${config.host}:${config.webPort ?? 4102}`;
      const ownerApp = createOwnerApp({
        role: 'b',
        db: store.db,
        allowedOrigin: origin,
        buildId: config.buildId,
        mediaDir,
        webDistDir: options?.webDistDir,
        clock,
        consentPeer: peerB.consentPeer,
        searchPeer: peerB.searchPeer,
        inputFolderAlias: config.boxInputAlias ?? undefined,
        outputFolderAlias: config.boxOutputAlias ?? undefined,
      });
      if (config.webPort !== null) {
        const srv = http.createServer(ownerApp);
        await listenOn(srv, config.webPort, config.host);
        servers.push(srv);
      }

      if (config.peerPorts.exchange !== null) {
        const exchangeApp = createPeerListenerApp({
          role: 'b',
          listener: 'exchange',
          db: store.db,
          buildId: config.buildId,
          acceptedSecrets: config.svcSecrets.aToB ? { a: config.svcSecrets.aToB } : {},
          knownOtherSecrets: [config.svcSecrets.bToA, config.svcSecrets.aToC, config.svcSecrets.bToC].filter(
            (s): s is string => Boolean(s),
          ),
          mountHandlers: (app, auth) => {
            mountExchangeRoutes(app, auth, { db: store.db, clock, deleteQueryOnC: peerB.consentPeer?.deleteQueryOnC, searchPeer: peerB.searchPeer });
          },
        });
        const srv = http.createServer(exchangeApp);
        await listenOn(srv, config.peerPorts.exchange, config.host);
        servers.push(srv);
      }
    }

    if (config.role === 'c') {
      if (config.peerPorts.query !== null) {
        const queryApp = createPeerListenerApp({
          role: 'c',
          listener: 'query',
          db: store.db,
          buildId: config.buildId,
          acceptedSecrets: config.svcSecrets.aToC ? { a: config.svcSecrets.aToC } : {},
          knownOtherSecrets: [config.svcSecrets.aToB, config.svcSecrets.bToA, config.svcSecrets.bToC].filter(
            (s): s is string => Boolean(s),
          ),
          mountHandlers: (app, auth) => {
            mountMatcherQueryRoutes(app, auth, store.db, clock);
          },
        });
        const srv = http.createServer(queryApp);
        await listenOn(srv, config.peerPorts.query, config.host);
        servers.push(srv);
      }
      if (config.peerPorts.compare !== null) {
        const compareApp = createPeerListenerApp({
          role: 'c',
          listener: 'compare',
          db: store.db,
          buildId: config.buildId,
          acceptedSecrets: config.svcSecrets.bToC ? { b: config.svcSecrets.bToC } : {},
          knownOtherSecrets: [config.svcSecrets.aToB, config.svcSecrets.aToC, config.svcSecrets.bToA].filter(
            (s): s is string => Boolean(s),
          ),
          mountHandlers: (app, auth) => {
            mountMatcherCompareRoutes(app, auth, store.db, clock);
          },
        });
        const srv = http.createServer(compareApp);
        await listenOn(srv, config.peerPorts.compare, config.host);
        servers.push(srv);
      }
    }
  } catch (err) {
    for (const s of servers) {
      await closeServer(s);
    }
    store.close();
    throw err;
  }

  return {
    config,
    store,
    servers,
    close: async () => {
      for (const s of servers) {
        await closeServer(s);
      }
      store.close();
    },
  };
}

function isDirectCli(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (isDirectCli()) {
  const cfg = loadRoleConfig(process.env);
  const webDistDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
  console.log(JSON.stringify({ event: 'starting', config: formatRedactedConfig(cfg) }));
  void startRoleService(cfg, { webDistDir })
    .then((svc) => {
      const shutdown = () => {
        void svc.close().then(() => process.exit(0));
      };
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
