import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatRedactedConfig, loadRoleConfig, type RoleConfig } from './config.js';
import { createOwnerApp } from './http/owners.js';
import { createPeerListenerApp } from './http/peers.js';
import { openRoleDatabase, type RoleDatabaseHandle } from './store/database.js';

export interface StartedRoleService {
  config: RoleConfig;
  store: RoleDatabaseHandle;
  servers: http.Server[];
  close(): Promise<void>;
}

function listenOn(server: http.Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.listen(port, host, (err?: Error) => {
      if (err) reject(err);
      else resolve();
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

  try {
    if (config.role === 'a' || config.role === 'b') {
      const origin = config.publicOrigin ?? `http://${config.host}:${config.webPort ?? 4101}`;
      const ownerApp = createOwnerApp({
        role: config.role,
        db: store.db,
        allowedOrigin: origin,
        buildId: config.buildId,
        webDistDir: options?.webDistDir,
      });
      if (config.webPort !== null) {
        const srv = http.createServer(ownerApp);
        await listenOn(srv, config.webPort, config.host);
        servers.push(srv);
      }
    }

    if (config.role === 'a' && config.peerPorts.status !== null) {
      const statusApp = createPeerListenerApp({
        role: 'a',
        listener: 'status',
        db: store.db,
        buildId: config.buildId,
        acceptedSecrets: config.svcSecrets.bToA ? { b: config.svcSecrets.bToA } : {},
        knownOtherSecrets: [config.svcSecrets.aToB, config.svcSecrets.aToC, config.svcSecrets.bToC].filter(
          (s): s is string => Boolean(s),
        ),
      });
      const srv = http.createServer(statusApp);
      await listenOn(srv, config.peerPorts.status, config.host);
      servers.push(srv);
    }

    if (config.role === 'b' && config.peerPorts.exchange !== null) {
      const exchangeApp = createPeerListenerApp({
        role: 'b',
        listener: 'exchange',
        db: store.db,
        buildId: config.buildId,
        acceptedSecrets: config.svcSecrets.aToB ? { a: config.svcSecrets.aToB } : {},
        knownOtherSecrets: [config.svcSecrets.bToA, config.svcSecrets.aToC, config.svcSecrets.bToC].filter(
          (s): s is string => Boolean(s),
        ),
      });
      const srv = http.createServer(exchangeApp);
      await listenOn(srv, config.peerPorts.exchange, config.host);
      servers.push(srv);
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
