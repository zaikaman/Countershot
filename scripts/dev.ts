import { spawn } from 'node:child_process';
import { loadRoleConfig } from '../server/config.js';
import { runWorker } from '../server/worker.js';
import { closeDefaultAnalysisWorkerPool } from '../server/media/analysis-worker.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startLocalCluster } from '../server/local-cluster.js';
import { createWorkspaces } from '../server/workspaces.js';
import { devPlanner } from './dev-planner.js';
import { startDevDemo } from './dev-demo.js';
import { devWorkOS } from './dev-workos.js';

const localFile = fs.existsSync('.env.local') ? fs.readFileSync('.env.local', 'utf8') : '';
const planner = devPlanner(process.env, localFile);
const workspaceOrigin = 'http://127.0.0.1:4100';
const partners = devWorkOS(process.env, localFile, workspaceOrigin);
delete process.env.COUNTERSHOT_PLANNER_TOKEN;
delete process.env.AI_API_KEY;
if (planner.verify) await planner.verify();
else console.log('Local development: rule-based search planning, separate accounts, no cloud planner calls.');

const baseRoot =
  process.env.COUNTERSHOT_DATA_ROOT?.trim() || path.join(os.tmpdir(), `countershot-dev-${Date.now()}`);

fs.mkdirSync(baseRoot, { recursive: true });

void startLocalCluster({
  dataRoot: baseRoot,
  model: planner.setup,
  aPort: 4101,
  bPort: 4102,
})
  .then(async (cluster) => {
    const demo = await startDevDemo(baseRoot, workspaceOrigin);
    const workspace = createWorkspaces(
      planner.workspaceRoot,
      workspaceOrigin,
      undefined, undefined, undefined, planner.setup, demo.origin,
      undefined, undefined, partners,
    );
    const workspaceServer = workspace.app.listen(4100, '127.0.0.1');
    workspaceServer.on('error', () =>
      console.error('Workspace port 4100 unavailable. Check whether npm start is already running.'),
    );
    // Never inherit private environment variables in the visitor process.
    const sample = spawn(process.execPath, ['dist/sample/server.mjs'], {
      stdio: 'inherit',
      windowsHide: true,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        TEMP: os.tmpdir(),
        TMP: os.tmpdir(),
        PORT: '4104',
        COUNTERSHOT_SAMPLE_WORK_ROOT: path.join(baseRoot, 'sample'),
      },
    });
    sample.once('exit', () => {
      if (!stopping) console.error('Sample stopped. Check port 4104 and the built sample.');
    });
    console.log(
      JSON.stringify({
        event: 'dev_cluster_ready',
        workspaceUrl: workspaceOrigin,
        demoUrl: demo.origin,
        aUrl: cluster.aUrl,
        bUrl: cluster.bUrl,
        sampleUrl: 'http://127.0.0.1:4104/sample/',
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
      sample.kill();
      workspaceServer.close();
      void Promise.all([cluster.stop(), workspace.stop(), demo.stop()])
        .finally(closeDefaultAnalysisWorkerPool)
        .then(() => process.exit(0));
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  })
  .catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
