import { pathToFileURL } from 'node:url';
import { closeDefaultAnalysisWorkerPool } from './media/analysis-worker.js';
import { loadRoleConfig, type RoleConfig } from './config.js';
import { openRoleDatabase } from './store/database.js';
import { recoverExpiredLeases } from './store/jobs.js';
import { expireScopes, reconcileScope } from './agent/close.js';
import { recoverFollowUp } from './agent/enroll.js';
import { runScan } from './agent/scan.js';
import { recoverSaves } from './http/saves.js';
import { configuredBox, type BoxSource } from './integrations/box.js';
import { configuredIndex, type IndexMode } from './integrations/pinecone.js';
import { bindIndex } from './store/windows.js';
import { createPeerClientForA, createPeerClientForB } from './http/peer-client.js';
import { expireQueriesOnC } from './store/features.js';
import { recoverTransfers, runCleanupSweep } from './store/cleanup.js';

export async function runWorker(
  cfg: RoleConfig,
  command: string,
  clock = Date.now,
  box: BoxSource | undefined = configuredBox(cfg),
  index: IndexMode = configuredIndex(cfg),
) {
  if (command !== 'maintain' && (command !== 'scan' || cfg.role !== 'b'))
    throw Error('Expected maintain on a private role or scan on B');
  const start = clock();
  const store = openRoleDatabase({ dbPath: cfg.dbPath, role: cfg.role });
  const { db } = store;
  let complete = true;
  try {
    recoverExpiredLeases(db, clock);
    expireScopes(db, clock);
    if (cfg.role === 'c') {
      expireQueriesOnC(db, clock());
      await runCleanupSweep(db, clock);
    } else if (cfg.role === 'a') {
      const peer = createPeerClientForA({
        bExchangeUrl: cfg.peerUrls.bExchange,
        cQueryUrl: cfg.peerUrls.cQuery,
        aToBSecret: cfg.svcSecrets.aToB,
        aToCSecret: cfg.svcSecrets.aToC,
      });
      await recoverSaves({ role: 'a', db, clock, consentPeer: peer.consentPeer });
      await recoverFollowUp(db, clock, peer.wishPeer);
      await reconcileScope(db, clock, peer.consentPeer);
    } else {
      const { searchPeer, consentPeer } = createPeerClientForB({
        aStatusUrl: cfg.peerUrls.aStatus,
        cCompareUrl: cfg.peerUrls.cCompare,
        bToASecret: cfg.svcSecrets.bToA,
        bToCSecret: cfg.svcSecrets.bToC,
      });
      bindIndex(db, index);
      recoverTransfers(db);
      searchPeer.box = box;
      searchPeer.scanLimit = cfg.limits.scanMaxItemsPerRun;
      // A suspended requester may take longer to wake than one live check.
      // Retry only the worker's read, with a fresh two-second authorization.
      const active = searchPeer.checkActiveOnA;
      searchPeer.checkActiveOnA = async (wish, binding) => {
        try {
          return await active(wish, binding);
        } catch (error) {
          if (binding || !(error instanceof Error) || error.name !== 'TimeoutError') throw error;
          return active(wish);
        }
      };
      await recoverSaves({ role: 'b', db, clock, peer: searchPeer, consentPeer });
      if (command === 'scan')
        complete = await runScan({ db, clock, peer: searchPeer, consentPeer }, 'scheduled');
      else await reconcileScope(db, clock, consentPeer);
    }
    const stop = clock();
    return {
      command,
      role: cfg.role,
      complete,
      started: new Date(start).toISOString(),
      finished: new Date(stop).toISOString(),
      elapsedMs: stop - start,
      cleanup: db.prepare('SELECT status,count(*) total FROM cleanup_obligations GROUP BY status').all(),
    };
  } finally {
    store.close();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.COUNTERSHOT_DEPLOYED === '1') {
    process.chdir(import.meta.dirname + '/../..');
    process.env.PATH = '/home/sprite/countershot/bin:' + process.env.PATH;
  }
  const timeout = setTimeout(() => {
    console.error('Worker deadline reached. Pending work will recover on wake.');
    process.exit(1);
  }, 570000);
  try {
    const result = await runWorker(loadRoleConfig(process.env), process.argv[2] ?? '');
    console.log(JSON.stringify(result));
    if (!result.complete) process.exitCode = 1;
  } catch {
    console.error('Worker failed. Check role, configuration and pending work.');
    process.exitCode = 1;
  } finally {
    await closeDefaultAnalysisWorkerPool();
    clearTimeout(timeout);
  }
}
