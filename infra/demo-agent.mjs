// Runs only on the private demo Sprite, with no API credentials in the process.
import fs from 'node:fs';
import { visitorWorker } from '../dist/server/demo/worker.js';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inventory } from '../dist/server/demo/gateway.js';
import { meteredPlanner } from '../dist/server/agent/budget.js';
import { plannerConsentId } from '../dist/server/agent/planner.js';
import { clearedMedia, liveProviders, requireEmptyInput } from '../dist/server/demo/inputs.js';
import { openOwners } from '../dist/server/demo/owner.js';
import { listOwnerRecordings } from '../dist/server/store/pairs.js';
import { demoListener, demoOrigin, visitorWindow } from '../dist/server/demo/host.js';
import { startPrivateDemo } from '../dist/server/demo/service.js';
import { closeDefaultAnalysisWorkerPool } from '../dist/server/media/analysis-worker.js';
import { privateCleanup } from './demo-cleaner.mjs';

process.umask(0o077);
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
process.env.PATH = path.resolve('bin') + ':' + process.env.PATH;
const home = path.join(os.homedir(), '.countershot-demo');
let planner;
let phase = 'startup';
function check(ok) {
  if (!ok) throw Error('Guard');
}
const log = (s) => console.log('PROOF ' + s);
async function serve(config, origin, visitEnd) {
  const root = path.join(home, 'visitors');
  const stop = path.join(root, 'STOP');
  const service = await startPrivateDemo(root, origin, config, privateCleanup(config), planner, visitEnd);
  const server = demoListener(origin, service.app);
  // Only the local Sprite automation can reach this socket. The public HTTP
  // listener has no route to the worker and cannot supply visitor or file IDs.
  let worker;
  let timer;
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(8080, '0.0.0.0', resolve));
    worker = await visitorWorker(root, visitEnd, service.reconcile);
    log('visitor listener started');
    await new Promise((resolve) => {
      process.once('SIGINT', resolve);
      process.once('SIGTERM', resolve);
      timer = setInterval(() => {
        if (
          Date.now() >= config.stopAt ||
          ((Date.now() >= visitEnd || fs.existsSync(stop)) && !service.slots.counts().length)
        )
          resolve();
      }, 5000);
    });
  } finally {
    clearInterval(timer);
    if (worker?.listening) await new Promise(resolve => worker.close(resolve));
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await service.stop();
  }
}
async function run() {
  check(!process.env.AI_API_KEY);
  const hosted = process.argv[2] === '--serve';
  const origin = hosted ? demoOrigin(process.env.COUNTERSHOT_DEMO_URL) : undefined;
  // A visitor installation needs its own reconciled folder list and cleanup authorization.
  const config = JSON.parse(
    fs.readFileSync(path.join(home, hosted ? 'visitors.json' : 'providers.json'), 'utf8'),
  );
  const start = Date.now();
  const end = hosted ? visitorWindow(config, start) : Math.min(config.stopAt, start + 600000);
  const guard = () => check(Date.now() < (hosted ? config.stopAt : end));
  guard();
  check(hosted || config.folders.length === 2);
  const settings = { ...config, folders: config.folders.slice(1) };
  phase = 'planner inventory';
  const { plannerGateway } = (await inventory()).bindings;
  check(plannerGateway);
  planner = meteredPlanner(
    path.join(home, 'ai-trial.sqlite'),
    {
      mode: 'gateway',
      model: 'claude-haiku-5-5',
      provider: 'CheapKeyAI',
      async endpoint() {
        check((await inventory()).bindings.plannerGateway === plannerGateway);
        guard();
        if (hosted) check(Date.now() < end && !fs.existsSync(path.join(home, 'visitors', 'STOP')));
        return plannerGateway + '/v1/chat/completions';
      },
    },
    // The five-folder installation includes all past receipts in its $4.60 ceiling.
    hosted ? (config.folders.length === 5 ? 460 : 78) : 30,
    ({ input, output }) => log('inference ' + input + ' ' + output),
    hosted && config.folders.length === 5 ? 41 : 30,
  );
  if (hosted) {
    phase = 'visitor service';
    return serve({...config, plannerGateway}, origin, end);
  }
  if (['--session', '--accounts'].includes(process.argv[2])) {
    phase = 'session';
    const { session } = await import('./demo-agent-ui.mjs');
    return session(settings, planner, log, process.argv[2] === '--accounts');
  }
  check(process.argv[2] === '--proof');
  phase = 'connectors';
  const { boxes, index } = await liveProviders(settings);
  const box = boxes[0];
  await requireEmptyInput(box);
  log('box and pinecone verified');
  const media = await clearedMedia();
  const root = fs.mkdtempSync(path.join(home, 'agent-proof-'));
  let blocked = false;
  const model = {
    ...planner.setup,
    relay: async (...args) => {
      if (blocked) throw Error('Disconnected for negative check');
      return planner.setup.relay(...args);
    },
  };
  phase = 'owners';
  const owner = await openOwners(root, box, index, media, guard, Date.now, model);
  try {
    const db = owner.cluster.stores.a.db;
    const pairAlias = await owner.prepare();
    const asset = media.files.find((f) => path.basename(f.privatePath) === 'room-01.mp4');
    const { versionId } = listOwnerRecordings(db, 'a').find((v) => v.sha256 === asset.sha256);
    const data = {
      pairAlias,
      versionId,
      startMs: 4000,
      selectedMs: 8000,
      endMs: 12000,
      confirmedQuestion: 'Did he kiss her hand?',
    };
    phase = 'consent';
    const denied = await owner.a('/wishes', 'POST', data);
    check(denied.status === 403);
    await denied.body?.cancel();
    check(!db.prepare('SELECT 1 FROM model_decisions').get());
    log('no permission no inference');
    phase = 'agent';
    const initial = await owner.prepareWish(pairAlias, start + 3600000);
    const prior = await (await owner.a('/wishes/' + initial.id)).json();
    check(prior.state === 'waiting' && prior.strategy && prior.keepLooking);
    log('saved waiting ' + prior.strategy + ' attempts ' + prior.attemptsUsed);
    phase = 'second';
    const search = async () => {
      const r = await owner.a('/wishes', 'POST', { ...data, modelConsent: plannerConsentId(model.provider) });
      check(r.ok);
      return r.json();
    };
    const result = await search();
    check(result.strategy && result.state === 'miss' && result.canSave);
    log('second miss ' + result.strategy + ' attempts ' + result.attemptsUsed);
    phase = 'offline';
    blocked = true;
    const failure = await search();
    check(
      failure.state === 'incomplete' && failure.attemptsUsed === 0 && !failure.canSave && !failure.strategy,
    );
    check(!db.prepare('SELECT 1 FROM local_queries WHERE wish_id=?').get(failure.wishId));
    check(
      !owner.cluster.stores.b.db
        .prepare('SELECT 1 FROM wish_instructions WHERE wish_alias=?')
        .get(failure.wishId),
    );
    log('disconnected zero comparisons');
  } catch (e) {
    const db = owner.cluster.stores.a.db;
    for (const w of db.prepare('SELECT state,attempts_used FROM wishes').all())
      log('wish ' + w.state + ' attempts ' + w.attempts_used);
    for (const w of db.prepare('SELECT outcome FROM model_decisions').all()) log('model ' + w.outcome);
    for (const w of owner.cluster.stores.b.db.prepare('SELECT state,attempt FROM wish_instructions').all())
      log('peer ' + w.state + ' attempt ' + w.attempt);
    throw e;
  } finally {
    const step = phase;
    phase = 'cleanup';
    try {
      await owner.clear();
      await requireEmptyInput(box);
    } finally {
      await owner.cluster.stop();
    }
    check(
      path.dirname(root) === home &&
        fs.realpathSync(root) === root &&
        path.basename(root).startsWith('agent-proof-'),
    );
    fs.rmSync(root, { recursive: true });
    log('retired');
    phase = step;
  }
}
try {
  await run();
  log('finished');
} catch {
  log('held ' + phase);
  process.exitCode = 1;
} finally {
  await closeDefaultAnalysisWorkerPool();
  await planner?.close();
}
