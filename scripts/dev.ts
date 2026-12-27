import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startTestCluster } from '../tests/support/cluster.js';

const baseRoot =
  process.env.COUNTERSHOT_DATA_ROOT?.trim() ||
  path.join(os.tmpdir(), `countershot-dev-${Date.now()}`);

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

    const shutdown = () => {
      void cluster.stop().then(() => process.exit(0));
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  })
  .catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
