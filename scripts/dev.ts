import { loadRoleConfig } from '../server/config.js';
import { runWorker } from '../server/worker.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startTestCluster } from '../tests/support/cluster.js';

const baseRoot = process.env.COUNTERSHOT_DATA_ROOT?.trim() || path.join(os.tmpdir(), `countershot-dev-${Date.now()}`);

fs.mkdirSync(baseRoot, { recursive: true });

void startTestCluster({
  dataRoot: baseRoot,
  aPort: 4101,
  bPort: 4102,
})
  .then((cluster) => {
    console.log(
      JSON.stringify({
        event: 'dev_cluster_ready',
        aUrl: cluster.aUrl,
        bUrl: cluster.bUrl,
        sampleReservedPort: 4104,
        peerUrls: cluster.peerUrls,
        note: 'Credentials stored privately under dataRoot/private/bootstrap.json (never logged).',
      }),
    );

    // Local rehearsal only. Production schedules invoke the worker CLI independently.
    const roles = (['a', 'b', 'c'] as const).map((role) =>
      loadRoleConfig({
        COUNTERSHOT_DATA_ROOT: baseRoot,
        COUNTERSHOT_ROLE: role,
        COUNTERSHOT_CONNECTOR_MODE: role === 'b' ? 'fixture' : 'disabled',
        ...(role === 'a'
          ? {
              COUNTERSHOT_PEER_B_EXCHANGE_URL: cluster.peerUrls.bExchange,
              COUNTERSHOT_PEER_C_QUERY_URL: cluster.peerUrls.cQuery,
              COUNTERSHOT_SVC_A_TO_B_SECRET: cluster.peerSecrets.aToB,
              COUNTERSHOT_SVC_A_TO_C_SECRET: cluster.peerSecrets.aToC,
            }
          : role === 'b'
            ? {
                COUNTERSHOT_PEER_A_STATUS_URL: cluster.peerUrls.aStatus,
                COUNTERSHOT_PEER_C_COMPARE_URL: cluster.peerUrls.cCompare,
                COUNTERSHOT_SVC_B_TO_A_SECRET: cluster.peerSecrets.bToA,
                COUNTERSHOT_SVC_B_TO_C_SECRET: cluster.peerSecrets.bToC,
              }
            : {}),
      }),
    );
    const period = 300000;
    let timer: NodeJS.Timeout;
    let stopping = false;
    async function wake(startup = false) {
      try {
        const slot = Math.floor(Date.now() / period);
        for (const cfg of roles) {
          if (stopping) return;
          await runWorker(cfg, cfg.role === 'b' && !startup && slot % 3 === 0 ? 'scan' : 'maintain');
        }
      } catch {
        console.error('Local maintenance interrupted. Check owner status.');
      } finally {
        if (!stopping) timer = setTimeout(() => void wake(), period - (Date.now() % period));
      }
    }
    void wake(true);
    const shutdown = () => {
      stopping = true;
      clearTimeout(timer);
      void cluster.stop().then(() => process.exit(0));
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  })
  .catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
