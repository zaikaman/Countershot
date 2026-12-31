// --visitors wakes the metered service. The older isolated trial remains separate.
import { request } from 'node:http';
import { workerAddress } from '../dist/server/demo/worker.js';
import { setTimeout as delay } from 'node:timers/promises';
import { inventory } from '../dist/server/demo/gateway.js';
import { meteredPlanner } from '../dist/server/agent/budget.js';
import { closeDefaultAnalysisWorkerPool } from '../dist/server/media/analysis-worker.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { privateCleanup } from './demo-cleaner.mjs';
import { clearedMedia, liveProviders, requireEmptyInput } from '../dist/server/demo/inputs.js';
import { openOwners } from '../dist/server/demo/owner.js';

process.umask(0o077);
const home = path.join(os.homedir(), '.countershot-demo');
const root = path.join(home, 'trial-2');
const mode = process.argv[2];
const proof = path.join(home, 'schedule-proof.json');
const stopped = path.join(home, 'stop-schedule');
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
function need(condition) {
  if (!condition) throw Error('Proof guard');
}
function save(data) {
  const tmp = proof + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data), { flag: 'wx', mode: 0o600, flush: true });
  fs.renameSync(tmp, proof);
  console.log(data);
}
let phase = 'startup';
let planner;
async function visitors() {
  const dir = path.join(home, 'visitors');
  const signal = AbortSignal.timeout(110000);
  for (let attempt = 0; attempt < 6; attempt++) {
    need(!fs.existsSync(path.join(dir, 'STOP')) && !fs.existsSync(stopped));
    try {
      const result = await new Promise((resolve, reject) => {
        const req = request(
          {
            socketPath: workerAddress(dir),
            method: 'POST',
            path: '/wake',
            headers: { 'content-length': '0' },
            signal,
          },
          (res) => {
            let text = '';
            res.on('data', (chunk) => {
              text += chunk;
              if (text.length > 512) res.destroy();
            });
            res.on('error', reject);
            res.on('end', () => (res.statusCode === 200 ? resolve(text) : reject(Error())));
          },
        );
        req.on('error', reject);
        req.end();
      });
      const { started, finished, scheduled, queued, deferred } = JSON.parse(result);
      need([started, finished, scheduled, queued, deferred].every(Number.isSafeInteger));
      console.log(JSON.stringify({ started, finished, scheduled, queued, deferred }));
      if (deferred) process.exitCode = 2;
      return;
    } catch (error) {
      if (!['ENOENT', 'ECONNREFUSED'].includes(error.code)) throw error;
      await delay(3000, undefined, { signal });
    }
  }
  throw Error('Worker unavailable');
}
async function run() {
  process.chdir(fileURLToPath(new URL('../', import.meta.url)));
  process.env.PATH = path.resolve('bin') + ':' + process.env.PATH;
  if (mode === '--visitors') return visitors();
  const config = read(path.join(home, 'providers.json'));
  const marker = read(path.join(home, 'oauth-marker.json'));
  need(marker.verified === true && marker.account === config.account && marker.folder === config.folders[0]);
  need(fs.readFileSync(path.join(home, 'end-test'), 'utf8').trim() === 'trial-quarantined');
  need(['--stage', '--scheduled', '--retire', '--verify'].includes(mode));
  const stage = mode === '--stage',
    retire = mode === '--retire';
  const prior = fs.existsSync(proof) ? read(proof) : {};
  if (mode === '--scheduled' && (prior.complete || prior.retired || fs.existsSync(stopped))) return;
  const started = Date.now();
  const guard = () =>
    need(!fs.existsSync(stopped) && Date.now() < config.stopAt && Date.now() < started + 300000);
  if (!retire) guard();
  if (stage) need(!fs.existsSync(proof) && !fs.existsSync(root));
  if (mode === '--scheduled')
    need(prior.uploaded && started >= prior.due && started < prior.due + 300000 && !prior.attempted);
  if (retire || mode === '--scheduled')
    need(fs.lstatSync(root).isDirectory() && fs.realpathSync(root) === root);
  phase = 'providers';
  const { boxes, index } = await liveProviders(config, privateCleanup(config));
  const box = boxes[0];
  await requireEmptyInput(boxes[1]);
  if (stage || mode === '--verify') await requireEmptyInput(box);
  phase = 'media';
  const media = await clearedMedia();
  if (mode === '--verify') {
    console.log('Both folders empty. Providers and cleared media verified.');
    return;
  }
  if (stage) fs.mkdirSync(root, { mode: 0o700 });
  if (mode === '--scheduled') save({ ...prior, attempted: started });
  phase = 'owners';
  if (stage) {
    const { plannerGateway } = (await inventory()).bindings;
    need(plannerGateway);
    // Never borrow reservations from the visitor pool or reset the lifetime ledger.
    planner = meteredPlanner(
      path.join(home, 'ai-trial.sqlite'),
      {
        mode: 'gateway',
        provider: 'CheapKeyAI',
        model: 'claude-haiku-5-5',
        async endpoint() {
          guard();
          need((await inventory()).bindings.plannerGateway === plannerGateway);
          return plannerGateway + '/v1/chat/completions';
        },
      },
      30,
      undefined,
      30,
    );
    need(planner.capacity().free > 0);
  }
  const owner = await openOwners(root, box, index, media, guard,Date.now,planner?.setup);
  try {
    const db = owner.cluster.stores.b.db;
    const count = (table) => db.prepare('SELECT count(*) n FROM ' + table).get().n;
    if (retire) {
      phase = 'removal';
      await owner.clear();
      await requireEmptyInput(box);
      need(!count('search_windows') && !count('arrivals'));
    } else if (stage) {
      phase = 'miss';
      const pair = await owner.prepare();
      const wish = await owner.prepareWish(pair, started + 3600000);
      need(!count('reviews') && !count('arrivals'));
      phase = 'upload';
      await owner.stageForSchedule('seat-01');
      const uploaded = Date.now();
      const due = (Math.floor(uploaded / 900000) + 1) * 900000;
      need(!count('reviews') && !count('demo_checks') && !count('observations'));
      save({ started, missSaved: wish.at, uploaded, due });
    } else {
      phase = 'reopen';
      await owner.prepare();
      need(!count('reviews') && !count('demo_checks') && count('arrivals') === 1);
      phase = 'scheduled';
      need(await owner.queue.scheduled() === 'complete');
      guard();
      phase = 'receipt';
      const rows = db
        .prepare("SELECT trigger,due,started,finished,listed FROM scans WHERE trigger='scheduled'")
        .all();
      const row = rows[0];
      const reviews = count('reviews'),
        windows = count('search_windows'),
        observations = count('observations');
      const record = {
        ...prior,
        attempted: started,
        scan: row ?? null,
        reviews,
        windows,
        observations,
        queued: count('demo_checks'),
      };
      save(record);
      need(
        rows.length === 1 &&
          row.listed === 1 &&
          Date.parse(row.due) === prior.due &&
          Date.parse(row.started) >= started &&
          Date.parse(row.finished) >= Date.parse(row.started) &&
          reviews === 1 &&
          windows > 0 &&
          observations === 1 &&
          record.queued === 0,
      );
      save({ ...record, complete: Date.now() });
    }
  } finally {
    await owner.cluster.stop();
  }
  if (retire) {
    phase = 'erase';
    need(fs.lstatSync(root).isDirectory() && fs.realpathSync(root) === root && path.dirname(root) === home);
    fs.rmSync(root, { recursive: true, maxRetries: 2 });
    save({ ...prior, retired: Date.now() });
  }
}
try {
  await run();
} catch (e) {
  console.error('Private proof held at', phase, e?.constructor?.name);
  process.exitCode = 1;
} finally {
  await planner?.close();
  await closeDefaultAnalysisWorkerPool();
}
