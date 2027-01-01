import { spawn, spawnSync } from 'node:child_process';
import console from 'node:console';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');
const playwrightCli = path.join(repoRoot, 'node_modules', '@playwright', 'test', 'cli.js');

// Measured durations (seconds) keyed by normalized "<specFile>::<title>" so line shifts never break balancing.
// Unknown/new tests fall back to DEFAULT_BROWSER_WEIGHT and are still assigned deterministically.
export const BROWSER_WEIGHTS = {
  // Keep 72.0 (measured 66.0s) for conservative balancing and ci-shards.test.ts compatibility.
  'workspaces.spec.ts::public members invite multiple friends, keep one library and choose access per video': 72.0,
  'workspaces.spec.ts::Box selections survive stale tabs and independently selected copies survive removal': 52.6,
  'keepsake.spec.ts::T213 keyboard and touch review, refusal, playback, both formats and uncertain write': 49.9,
  'workspaces.spec.ts::signup, private invite, independent consent, uploads, decision and synchronized playback': 43.1,
  'follow-up.spec.ts::US2 visitor arrivals finish with all tabs closed and keep one original private review': 42.6,
  'follow-up.spec.ts::T125 opt in, finish a miss, save another, late scheduled match, release and withdraw': 37.9,
  'workspaces.spec.ts::private event survives restart and only the confirmed audience can watch until withdrawal': 36.8,
  'review.spec.ts::T088 two owners trim, confirm, recover a lost reply, watch, revoke, decline and dismiss': 36.7,
  'demo-entry.spec.ts::Try Countershot opens a separate populated visit and resumes without passing owner state': 34.4,
  'workspaces.spec.ts::a newer scan can reopen a private event draft but a membership revision cannot': 30.5,
  'partners.spec.ts::V8 verified return, private Spanish draft, review, playback and withdrawal': 26.8,
  'owners.spec.ts::T109 two owners, an approved portrait cut, synchronized controls and buffered denial': 23.7,
  'event-discovery.spec.ts::proactive event discovery enforces owner-only previews, declines, late-joiner denial and <2s revocation': 23.4,
  'owners.spec.ts::T109 stalled media expires separately from a late successful renewal': 21.2,
  'follow-up.spec.ts::US2 an independent account wake cold starts after the event pages close': 21.2,
  'guest-return.spec.ts::mobile guest enters via link/QR, rejects unsupported files in mixed batch, discovers match and returns via email to review and withdraw': 20.7,
  'sample.spec.ts::T155 opposite visitor decisions, captions, keyboard, reset, miss and wrong view': 20.6,
  'demo-entry.spec.ts::reset waits for a verified empty space and resumes after status interruptions': 20.1,
  'owners.spec.ts::US3 no invite, automatic Box discovery, private questions, narrowing and disconnection': 17.3,
  'workspaces.spec.ts::a saved personal search explains its own decision and an automatic discovery claims none': 14.6,
  'partners.spec.ts::V8 speech transfer rejects stale scope and cancels late checks': 13.3,
  'demo-entry.spec.ts::a late visitor poll cannot restore a previous role or an expired visit': 11.5,
  'follow-up.spec.ts::US2 visitor scheduled verification is separate from the Add to Box queue': 11.4,
  'follow-up.spec.ts::T125 save, sign out, recover in a new zone, check and cancel': 10.3,
  'partners.spec.ts::V8 a selected speech occurrence opens its recording and needs a separate camera search': 10.3,
  'workspaces.spec.ts::existing friends can upgrade a one-way connection without another link': 7.8,
  'owners.spec.ts::T109 reopen an approved pair outside the cut, switch during playback and return to Alex': 7.4,
  'workspaces.spec.ts::account settings, recovery, session invalidation and restart': 7.1,
  'partners.spec.ts::first WorkOS sign-in links an existing owner inline and preserves password access': 6.8,
  'benchmark.spec.ts::T177 measures rendered requests and restores independent state with fixture providers': 6.2,
  'workspaces.spec.ts::guest can retry a rejected email, join explicitly and return through a fresh private link': 6.2,
  'owners.spec.ts::T109 delayed mobile decoder catches up without restarting the shared cut': 6.2,
  'request.spec.ts::two-profile opt-in, upload, moment search, waiting status and private Jo review (T057)': 5.8,
  'owners.spec.ts::T109 opening an older request restores its own recording and respects idle logout': 5.7,
  'workspaces.spec.ts::library search, private media isolation, delete confirmation, tab sign-out and responsive layout': 5.5,
  'partners.spec.ts::V8 account without providers keeps password entry and manual search': 5.5,
  'follow-up.spec.ts::US2 cancellation or visit expiry during delivery stops a late private review': 4.6,
  'review.spec.ts::T088 fractional-rate preview keeps both endpoints after a label edit and clears on sign-out': 4.5,
  'workspaces.spec.ts::Home distinguishes an unavailable library from first use and keeps search in Discoveries': 4.0,
  'workspaces.spec.ts::landing photos open into two views, reverse and support reduced motion': 4.0,
  'demo-entry.spec.ts::slow sample admission has a deadline and waits for an explicit retry': 3.5,
  'partners.spec.ts::WorkOS opens after idle expiry and returns to the linked library in the same browser': 3.3,
  'partners.spec.ts::V8 changing recording and language alone sends no audio': 3.2,
  'partners.spec.ts::WorkOS signup creates a passwordless library and returns to it': 2.9,
  'workspaces.spec.ts::silent video survives reload with private playback and no sharing or sound search': 2.9,
  'workspaces.spec.ts::owner batch recovers a lost receipt and keeps three distinct private videos': 2.7,
  'workspaces.spec.ts::workspace groups fit a short laptop and stay keyboard accessible on phones': 2.5,
  'workspaces.spec.ts::a moment without a partner opens private search at the same instant': 2.3,
  'workspaces.spec.ts::welcome tour shows real destinations, closes and replays without changing permissions': 2.2,
  'session.spec.ts::owner sign-in, keyboard navigation, logout, cross-origin isolation and operation polling (T044)': 2.0,
  'workspaces.spec.ts::Box explains skipped videos and updates reasons without starting another check': 2.0,
  'partners.spec.ts::signup fits short screens and keeps the draft after a rejected password': 1.9,
  'partners.spec.ts::WorkOS, guest email and password entry preserve the event invitation': 1.3,
  'partners.spec.ts::unlinked guest stays on guest sign-in without creating an owner': 1.2,
  'workspaces.spec.ts::opening prints appear before session lookup and release the page when ready': 0.6,
};

export const INTEGRATION_WEIGHTS = {
  'demo-service.test.js': 70.0,
  'demo-slots.test.js': 56.2,
  'events.test.js': 45.1,
  'solo.test.js': 25.0,
  'event-films.test.js': 22.0,
  'arrivals.test.js': 20.0,
  'release.test.js': 16.0,
  'keepsake.test.js': 12.0,
  'discovery.test.js': 11.0,
  'cleanup.test.js': 10.5,
  'cut.test.js': 6.0,
  'closure.test.js': 5.6,
  'resume.test.js': 5.5,
  'sample-deploy.test.js': 5.3,
  'sample-isolation.test.js': 4.0,
  'evaluation.test.js': 3.1,
  'probe.test.js': 2.8,
  'owner-box.test.js': 2.5,
  'search.test.js': 2.5,
  'guest-access.test.js': 2.4,
  'operator.test.js': 2.2,
};

const DEFAULT_BROWSER_WEIGHT = 12.0;
const DEFAULT_INTEGRATION_WEIGHT = 3.0;

/**
 * Longest-Processing-Time-first greedy bin packing.
 * Every input item appears in exactly one shard, preserving deterministic order.
 */
export function partitionLpt(items, shardCount, options = {}) {
  if (!Number.isInteger(shardCount) || shardCount < 1) {
    throw new Error(`Invalid shard count: ${shardCount}`);
  }
  const shards = Array.from({ length: shardCount }, () => ({ total: 0, items: [] }));
  const ordered = [...items].sort((a, b) => b.weight - a.weight || a.key.localeCompare(b.key));
  const isolateThreshold = options.isolateAbove ?? Infinity;
  let startShard = 0;
  const remaining = [];
  for (const item of ordered) {
    // Isolate dominant single tests on large CI matrices so Playwright's file-order
    // scheduling never leaves them stranded at the end behind smaller specs.
    if (
      item.weight >= isolateThreshold &&
      startShard < shardCount - 1 &&
      ordered.length - startShard >= shardCount
    ) {
      shards[startShard].items.push(item);
      shards[startShard].total = item.weight;
      startShard += 1;
    } else {
      remaining.push(item);
    }
  }
  for (const item of remaining) {
    let best = startShard;
    for (let i = startShard + 1; i < shards.length; i += 1) {
      if (shards[i].total < shards[best].total) best = i;
    }
    shards[best].items.push(item);
    shards[best].total += item.weight;
  }
  return shards;
}

// Playwright can report a transformed line during discovery and the source line
// during execution. Use its --test-list format for both selection and evidence.
function visitBrowserCases(report, visit) {
  const walk = (suite, fallbackFile, parents) => {
    const file = (suite.file || fallbackFile).replaceAll('\\', '/');
    for (const child of suite.suites ?? []) walk(child, file, [...parents, child.title]);
    for (const spec of suite.specs ?? []) {
      const specFile = (spec.file || file).replaceAll('\\', '/').replace(/^tests\/browser\//, '');
      for (const test of spec.tests) {
        const name = [`[${test.projectName}]`, specFile, ...parents, spec.title].join(' › ');
        visit(name, test, specFile, spec);
      }
    }
  };
  for (const suite of report.suites) walk(suite, '', []);
}

// Keep loop-generated tests on one line together for balancing only.
export function collectBrowserUnits(report, weights = BROWSER_WEIGHTS) {
  const byTarget = new Map();
  visitBrowserCases(report, (name, _test, file, spec) => {
    const key = `tests/browser/${file}:${spec.line}`;
    const unit = byTarget.get(key) ?? { key, weight: 0, count: 0, titles: [], cases: [] };
    unit.weight += weights[`${file}::${spec.title}`] ?? DEFAULT_BROWSER_WEIGHT;
    unit.count++;
    if (!unit.titles.includes(spec.title)) unit.titles.push(spec.title);
    unit.cases.push(name);
    byTarget.set(key, unit);
  });
  return [...byTarget.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export function assertBrowserCoverage(planned, report) {
  if (!planned.length) throw Error('No browser cases planned');
  const missing = new Set(planned);
  if (missing.size !== planned.length) throw Error('Duplicate browser case in discovery');
  const seen = new Set();
  visitBrowserCases(report, (name, test) => {
    if (seen.has(name)) throw Error(`Duplicate browser case: ${name}`);
    if (!missing.delete(name)) throw Error(`Unexpected browser case: ${name}`);
    if (test.results?.length !== 1 || test.results[0].status !== 'passed')
      throw Error(`Browser case did not pass exactly once: ${name}`);
    seen.add(name);
  });
  if (missing.size) throw Error(`Missing browser cases: ${[...missing].join('\n')}`);
}

function parseShardArg(value) {
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(value ?? '');
  if (!match) throw new Error(`Invalid --shard value "${value}". Expected "<index>/<total>", e.g. 1/4.`);
  const index = Number(match[1]);
  const total = Number(match[2]);
  if (index > total) throw new Error(`Shard index ${index} exceeds total ${total}.`);
  return { index, total };
}

function getArg(args, name) {
  const prefix = `${name}=`;
  const inline = args.find((a) => a.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const idx = args.indexOf(name);
  return idx >= 0 ? args[idx + 1] : undefined;
}

function assertComplete(units, shards) {
  const seen = new Set();
  for (const shard of shards) {
    for (const item of shard.items) {
      if (seen.has(item.key)) throw new Error(`Duplicate shard assignment for ${item.key}`);
      seen.add(item.key);
    }
  }
  if (seen.size !== units.length) {
    throw new Error(`Shard partition mismatch: assigned ${seen.size} of ${units.length} units.`);
  }
}

function discoverBrowser(project) {
  const listEnv = { ...process.env };
  delete listEnv.PLAYWRIGHT_JSON_OUTPUT_NAME;
  const listArgs = [playwrightCli, 'test', '--list', '--reporter=json'];
  if (project) listArgs.push(`--project=${project}`);
  const listed = spawnSync(process.execPath, listArgs, {
    cwd: repoRoot,
    env: listEnv,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  });
  if (listed.status !== 0) {
    process.stderr.write(listed.stderr || listed.stdout || 'Failed to list Playwright tests.\n');
    process.exit(listed.status ?? 1);
  }
  return JSON.parse(listed.stdout);
}

function runPlaywrightLane({ runArgs, env, listPath, jsonPath, laneCases, logPath }) {
  fs.writeFileSync(listPath, laneCases.join('\n') + '\n');
  return new Promise((resolve, reject) => {
    const logFd = fs.openSync(logPath, 'w');
    const child = spawn(process.execPath, runArgs, {
      cwd: repoRoot,
      env: { ...env, PLAYWRIGHT_JSON_OUTPUT_NAME: jsonPath },
      stdio: ['ignore', logFd, logFd],
      windowsHide: true,
    });
    child.on('error', (error) => {
      fs.closeSync(logFd);
      reject(error);
    });
    child.on('close', (code) => {
      fs.closeSync(logFd);
      resolve(code ?? 1);
    });
  });
}

async function runBrowser(args) {
  const shard = parseShardArg(getArg(args, '--shard'));
  const project = getArg(args, '--project');
  const workers = getArg(args, '--workers') ?? '2';
  const workerCount = Number(workers);
  const schedule = getArg(args, '--schedule');
  const reporter = getArg(args, '--reporter') ?? 'list';
  const outJson = getArg(args, '--out');
  const outputDir = getArg(args, '--output');
  const dryRun = args.includes('--dry-run');
  if (!Number.isInteger(workerCount) || workerCount < 1) {
    throw new Error(`Invalid --workers value: ${workers}`);
  }
  if (!fs.existsSync(playwrightCli)) throw new Error(`Missing Playwright CLI at ${playwrightCli}`);

  const plan = getArg(args, '--plan');
  const report = plan ? JSON.parse(fs.readFileSync(plan, 'utf8')) : discoverBrowser(project);
  if (report.errors?.length) throw Error('Browser discovery reported errors');
  const units = collectBrowserUnits(report);
  if (units.length === 0) throw new Error('Playwright discovered zero browser tests.');
  const isolateAbove = project && shard.total >= 6 ? 60 : Infinity;
  const shards = partitionLpt(units, shard.total, { isolateAbove });
  assertComplete(units, shards);

  const selected = shards[shard.index - 1];
  const cases = selected.items.flatMap((item) => item.cases);
  const totalTests = units.reduce((sum, item) => sum + item.count, 0);
  console.log(
    `Browser shard ${shard.index}/${shard.total}${project ? ` (${project})` : ' (all projects)'}: ` +
      `${cases.length}/${totalTests} test(s) across ${selected.items.length} target(s), est=${selected.total.toFixed(1)}s`,
  );
  if (dryRun) {
    for (const s of shards) {
      const c = s.items.reduce((sum, item) => sum + item.count, 0);
      console.log(`  [plan] shard ${shards.indexOf(s) + 1}/${shard.total}: ${c} test(s), est=${s.total.toFixed(1)}s`);
    }
    if (schedule === 'lpt' && workerCount >= 2 && selected.items.length >= 2) {
      const lanes = partitionLpt(selected.items, Math.min(workerCount, selected.items.length)).filter((l) => l.items.length > 0);
      for (const l of lanes) {
        const c = l.items.reduce((sum, item) => sum + item.count, 0);
        console.log(`  [lane ${lanes.indexOf(l) + 1}/${lanes.length}] ${c} test(s), est=${l.total.toFixed(1)}s`);
      }
    }
    return;
  }
  if (cases.length === 0) {
    console.log('No tests assigned to this shard; exiting cleanly.');
    return;
  }

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-shard-'));
  const reporters = reporter.split(',').includes('json') ? reporter : reporter + ',json';
  const baseEnv = { ...process.env };
  if (!baseEnv.COUNTERSHOT_FFMPEG_THREADS) baseEnv.COUNTERSHOT_FFMPEG_THREADS = '1';

  // Playwright executes --test-list in alphabetical file order, which strands heavy
  // workspaces.spec.ts tests at the tail behind shorter files. With --schedule=lpt,
  // launch one LPT-balanced --workers=1 Playwright process per worker so the heaviest
  // tests start at t=0 and never idle sibling workers.
  if (schedule === 'lpt' && workerCount >= 2 && selected.items.length >= 2) {
    const laneCount = Math.min(workerCount, selected.items.length);
    const lanes = partitionLpt(selected.items, laneCount).filter((l) => l.items.length > 0);
    assertComplete(selected.items, lanes);
    try {
      const results = await Promise.all(
        lanes.map(async (lane, i) => {
          const laneCases = lane.items.flatMap((item) => item.cases);
          const listPath = path.join(temp, `tests-${i}.txt`);
          const jsonPath = path.join(temp, `results-${i}.json`);
          const logPath = path.join(temp, `lane-${i}.log`);
          const laneOut = path.join(outputDir ?? temp, `out-${i}`);
          const runArgs = [
            playwrightCli, 'test', '--workers=1', `--reporter=${reporters}`,
            '--test-list', listPath, '--output', laneOut,
          ];
          if (project) runArgs.push(`--project=${project}`);
          const code = await runPlaywrightLane({ runArgs, env: baseEnv, listPath, jsonPath, laneCases, logPath });
          return { i, lane, laneCases, jsonPath, logPath, code };
        }),
      );
      let failedCode = 0;
      for (const r of results) {
        console.log(`--- Lane ${r.i + 1}/${results.length} (${r.laneCases.length} test(s), est=${r.lane.total.toFixed(1)}s, exit=${r.code}) ---`);
        process.stdout.write(fs.readFileSync(r.logPath, 'utf8'));
        if (r.code !== 0 && failedCode === 0) failedCode = r.code;
      }
      if (failedCode !== 0) {
        process.exitCode = failedCode;
        return;
      }
      const merged = {
        suites: results.flatMap((r) => JSON.parse(fs.readFileSync(r.jsonPath, 'utf8')).suites ?? []),
      };
      if (outJson) fs.writeFileSync(outJson, JSON.stringify(merged));
      assertBrowserCoverage(cases, merged);
      console.log(`Verified all ${cases.length} assigned browser cases across ${results.length} LPT lanes.`);
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
    return;
  }

  const list = path.join(temp, 'tests.txt');
  const json = outJson ?? path.join(temp, 'results.json');
  const runArgs = [playwrightCli, 'test', `--workers=${workers}`, `--reporter=${reporters}`, '--test-list', list];
  if (project) runArgs.push(`--project=${project}`);
  if (outputDir) runArgs.push('--output', outputDir);
  const env = { ...baseEnv, PLAYWRIGHT_JSON_OUTPUT_NAME: json };
  try {
    fs.writeFileSync(list, cases.join('\n') + '\n');
    const res = spawnSync(process.execPath, runArgs, {
      cwd: repoRoot, env, stdio: 'inherit', windowsHide: true,
    });
    if (res.error) throw res.error;
    if (res.status !== 0) {
      process.exitCode = res.status ?? 1;
      return;
    }
    assertBrowserCoverage(cases, JSON.parse(fs.readFileSync(json, 'utf8')));
    console.log(`Verified all ${cases.length} assigned browser cases.`);
  } finally {
    fs.rmSync(list, { force: true });
    if (!outJson) fs.rmSync(json, { force: true });
    fs.rmdirSync(temp);
  }
}

function collectIntegrationFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...collectIntegrationFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.test.js')) results.push(full);
  }
  return results.sort((a, b) => a.localeCompare(b));
}

function runIntegration(args) {
  const shard = parseShardArg(getArg(args, '--shard'));
  const concurrency = Number(getArg(args, '--concurrency') ?? '4');
  const dryRun = args.includes('--dry-run');
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new Error(`Invalid --concurrency value: ${concurrency}`);
  }
  const files = collectIntegrationFiles(path.join(repoRoot, 'dist', 'tests', 'integration'));
  if (files.length === 0) {
    throw new Error('Discovered zero compiled integration test files under dist/tests/integration.');
  }
  const units = files.map((file) => ({
    key: path.relative(repoRoot, file).replaceAll('\\', '/'),
    file,
    weight: INTEGRATION_WEIGHTS[path.basename(file)] ?? DEFAULT_INTEGRATION_WEIGHT,
  }));
  const shards = partitionLpt(units, shard.total);
  assertComplete(units, shards);

  const selected = shards[shard.index - 1];
  const selectedFiles = selected.items.map((item) => item.file);
  console.log(
    `Integration shard ${shard.index}/${shard.total}: ${selectedFiles.length}/${files.length} file(s), ` +
      `est=${selected.total.toFixed(1)}s (concurrency=${Math.min(concurrency, selectedFiles.length || 1)})`,
  );
  if (dryRun) {
    for (const s of shards) {
      console.log(
        `  [plan] shard ${shards.indexOf(s) + 1}/${shard.total}: ${s.items.length} file(s), est=${s.total.toFixed(1)}s ` +
          `[${s.items.slice(0, 3).map((x) => path.basename(x.key)).join(', ')}${s.items.length > 3 ? ', ...' : ''}]`,
      );
    }
    return;
  }
  if (selectedFiles.length === 0) return;

  const env = { ...process.env };
  if (!env.COUNTERSHOT_FFMPEG_THREADS && concurrency > 1) env.COUNTERSHOT_FFMPEG_THREADS = '1';
  const res = spawnSync(
    process.execPath,
    ['--test', `--test-concurrency=${Math.min(concurrency, selectedFiles.length)}`, ...selectedFiles],
    {
      cwd: repoRoot,
      env,
      stdio: 'inherit',
      windowsHide: true,
    },
  );
  if (res.error) throw res.error;
  process.exit(res.status ?? 1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'browser') await runBrowser(rest);
  else if (command === 'check-browser') {
    const [plan, ...reports] = rest.map(file => JSON.parse(fs.readFileSync(file, 'utf8')));
    const cases = collectBrowserUnits(plan).flatMap(unit => unit.cases);
    assertBrowserCoverage(cases, { suites: reports.flatMap(report => report.suites) });
    console.log(`Verified all ${cases.length} discovered browser cases across ${reports.length} reports.`);
  }
  else if (command === 'integration') runIntegration(rest);
  else {
    console.error('Usage: node scripts/ci-shards.mjs <browser|integration> --shard=<i>/<n> [options] or check-browser <plan> <reports...>');
    process.exit(1);
  }
}
