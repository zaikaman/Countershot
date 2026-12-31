import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeAffected } from './affected.js';

type Mode = 'quick' | 'affected' | 'browser' | 'full' | 'profile';

interface StageRecord {
  name: string;
  elapsedMs: number;
  status: 'passed' | 'failed' | 'cached' | 'skipped';
  detail?: string | undefined;
}

interface SlowTestEntry {
  suite: string;
  name: string;
  durationMs: number;
}

interface ProfileReport {
  timestamp: string;
  mode: string;
  totalMs: number;
  status: 'passed' | 'failed';
  stages: StageRecord[];
  cache: { buildHits: number; buildMisses: number; depSkipped: boolean; mediaCacheFiles: number; mediaCacheBytes: number };
  slowestTests: SlowTestEntry[];
  failedCases: string[];
  rerunCommand?: string | undefined;
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
function resolveRepoRoot(): string {
  let cur = path.resolve(scriptDir);
  while (true) {
    if (fs.existsSync(path.join(cur, 'package.json'))) return cur;
    const parent = path.dirname(cur);
    if (parent === cur) return process.cwd();
    cur = parent;
  }
}

const repoRoot = resolveRepoRoot();
const distDir = path.join(repoRoot, 'dist');
const cacheDir = path.join(distDir, '.build-cache');
const buildManifestPath = path.join(cacheDir, 'manifest.json');
const profilePath = path.join(distDir, 'test-profile.json');
const browserProfilePath = path.join(distDir, 'browser-profile.json');
const mediaCacheDir = path.join(os.tmpdir(), 'countershot-test-media-cache');
const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
const eslintBin = path.join(repoRoot, 'node_modules', 'eslint', 'bin', 'eslint.js');
const playwrightBin = path.join(repoRoot, 'node_modules', '@playwright', 'test', 'cli.js');
const viteBin = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const eslintCachePath = path.join(distDir, '.eslintcache');

function runToolAsync(
  binScript: string,
  fallbackCmd: string,
  args: string[],
  envExtra: Record<string, string> = {},
): Promise<{ code: number; stdout: string; stderr: string; elapsedMs: number }> {
  if (fs.existsSync(binScript)) {
    return runCommandAsync(process.execPath, [binScript, ...args], envExtra);
  }
  return runCommandAsync(fallbackCmd, args, envExtra);
}

const DURATION_WEIGHTS: Record<string, number> = {
  'release.test.js': 15.6,
  'solo.test.js': 12.1,
  'demo-service.test.js': 12.0,
  'keepsake.test.js': 11.2,
  'discovery.test.js': 10.8,
  'cleanup.test.js': 10.2,
  'event-films.test.js': 7.0,
  'events.test.js': 6.0,
  'cut.test.js': 5.8,
  'closure.test.js': 5.6,
  'resume.test.js': 5.5,
  'sample-deploy.test.js': 5.3,
  'arrivals.test.js': 5.0,
  'sample-isolation.test.js': 4.0,
  'evaluation.test.js': 3.1,
  'probe.test.js': 2.8,
  'saves.test.js': 10.8,
  'reviews.test.js': 8.4,
  'model.test.js': 7.2,
  'box.test.js': 7.2,
  'placement.test.js': 5.9,
  'workspaces.test.js': 4.3,
  'pinecone.test.js': 3.7,
  'grants.test.js': 3.4,
  'sample.test.js': 3.1,
};

function fmtSec(ms: number): string {
  return `${(ms / 1000).toFixed(2)}s`;
}

function collectMatchingFiles(relDir: string, exts: RegExp, out: string[]): void {
  const absDir = path.join(repoRoot, relDir);
  if (!fs.existsSync(absDir)) return;
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const rel = path.posix.join(relDir.replaceAll('\\', '/'), entry.name);
    if (entry.isDirectory()) collectMatchingFiles(rel, exts, out);
    else if (entry.isFile() && exts.test(entry.name)) out.push(rel);
  }
}

function hashInputs(files: string[]): string {
  const hash = createHash('sha256');
  for (const rel of [...new Set(files)].sort()) {
    const abs = path.join(repoRoot, rel);
    if (!fs.existsSync(abs)) {
      hash.update(`MISSING:${rel}\n`);
      continue;
    }
    hash.update(`FILE:${rel}\n`);
    hash.update(fs.readFileSync(abs));
    hash.update('\n');
  }
  return hash.digest('hex');
}

function readBuildManifest(): Record<string, string> {
  try {
    return JSON.parse(fs.readFileSync(buildManifestPath, 'utf8')) as Record<string, string>;
  } catch {
    return {};
  }
}

function writeBuildManifest(manifest: Record<string, string>): void {
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(buildManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

function runCommandAsync(
  cmd: string,
  args: string[],
  envExtra: Record<string, string> = {},
): Promise<{ code: number; stdout: string; stderr: string; elapsedMs: number }> {
  const start = performance.now();
  return new Promise((resolve) => {
    const isWinCmd = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd);
    const child = spawn(cmd, args, {
      cwd: repoRoot,
      env: { ...process.env, ...envExtra },
      windowsHide: true,
      shell: isWinCmd,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    child.stdout.on('data', (c: Buffer) => outChunks.push(c));
    child.stderr.on('data', (c: Buffer) => errChunks.push(c));
    child.on('error', (err) => {
      resolve({
        code: 1,
        stdout: Buffer.concat(outChunks).toString('utf8'),
        stderr: `${Buffer.concat(errChunks).toString('utf8')}\n${err.message}`,
        elapsedMs: performance.now() - start,
      });
    });
    child.on('close', (code) => {
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(outChunks).toString('utf8'),
        stderr: Buffer.concat(errChunks).toString('utf8'),
        elapsedMs: performance.now() - start,
      });
    });
  });
}

function computeTargetInputs(target: 'server' | 'web' | 'web:sample' | 'sample' | 'web:demo'): {
  inputs: string[];
  outputs: string[];
} {
  if (target === 'server') {
    const inputs = ['package-lock.json', 'tsconfig.json', 'tsconfig.server.json', 'scripts/benchmark-clock.mjs', 'server/store/schema.sql', 'server/media/thresholds.json'];
    for (const d of ['shared', 'server', 'scripts', 'tests/unit', 'tests/contract', 'tests/integration', 'tests/support']) {
      collectMatchingFiles(d, /\.(ts|mjs)$/, inputs);
    }
    return {
      inputs,
      outputs: [
        'dist/server/main.js',
        'dist/server/workspaces.js',
        'dist/server/store/schema.sql',
        'dist/server/media/thresholds.json',
        'dist/scripts/run-tests.js',
      ],
    };
  }
  if (target === 'sample') {
    // Rolldown follows imports beyond sample-main.js, including shared media and consent code.
    const modules: string[] = [];
    for (const dir of ['dist/server', 'dist/shared']) collectMatchingFiles(dir, /\.js$/, modules);
    return {
      inputs: [
        'scripts/build-sample.mjs',
        ...modules,
        'dist/web-sample/version.json',
        'dist/sample/release.json',
        'server/store/schema.sql',
        'server/media/thresholds.json',
        'fixtures/cleared/manifest.json',
        'infra/sample.Dockerfile',
        'infra/sample.Dockerfile.dockerignore',
        'fly.sample.toml',
        'package-lock.json',
      ],
      outputs: ['dist/sample/server.mjs', 'dist/sample/release.json'],
    };
  }
  const inputs = ['package-lock.json', 'tsconfig.json', 'tsconfig.web.json', 'web/vite.config.ts', 'web/index.html', 'web/opening.html'];
  collectMatchingFiles('web/src', /\.(ts|tsx|js|mjs|css|html|svg|woff2)$/, inputs);
  collectMatchingFiles('shared', /\.ts$/, inputs);
  const out =
    target === 'web'
      ? ['dist/web/index.html']
      : target === 'web:sample'
        ? ['dist/web-sample/version.json']
        : ['dist/web-demo/version.json'];
  return { inputs, outputs: out };
}

function getMediaCacheStats(): { files: number; bytes: number } {
  if (!fs.existsSync(mediaCacheDir)) return { files: 0, bytes: 0 };
  let files = 0;
  let bytes = 0;
  for (const name of fs.readdirSync(mediaCacheDir)) {
    const full = path.join(mediaCacheDir, name);
    try {
      const stat = fs.statSync(full);
      if (stat.isFile()) {
        files += 1;
        bytes += stat.size;
      }
    } catch {
      // Ignore concurrent cleanup.
    }
  }
  return { files, bytes };
}

function ensureDependencies(noCache: boolean): { skipped: boolean; stage: StageRecord } {
  const start = performance.now();
  const lockPath = path.join(repoRoot, 'package-lock.json');
  const installedLockPath = path.join(repoRoot, 'node_modules', '.package-lock.json');
  if (!noCache && fs.existsSync(lockPath) && fs.existsSync(installedLockPath)) {
    try {
      const src = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as { packages?: Record<string, unknown> };
      const inst = JSON.parse(fs.readFileSync(installedLockPath, 'utf8')) as { packages?: Record<string, unknown> };
      const sameKeys =
        JSON.stringify(Object.keys(src.packages ?? {}).filter(Boolean).sort()) ===
        JSON.stringify(Object.keys(inst.packages ?? {}).filter(Boolean).sort());
      if (sameKeys && fs.statSync(installedLockPath).mtimeMs >= fs.statSync(lockPath).mtimeMs) {
        return {
          skipped: true,
          stage: { name: 'dependencies', elapsedMs: performance.now() - start, status: 'cached', detail: 'node_modules lock current' },
        };
      }
    } catch {
      // Fall through to npm ci.
    }
  }
  const res = spawnSync(npmBin, ['ci', '--prefer-offline', '--no-audit', '--no-fund'], {
    cwd: repoRoot,
    shell: process.platform === 'win32',
    windowsHide: true,
    stdio: 'inherit',
  });
  const ok = (res.status ?? 1) === 0;
  return {
    skipped: false,
    stage: { name: 'dependencies', elapsedMs: performance.now() - start, status: ok ? 'passed' : 'failed' },
  };
}

function compiledTestPath(tsRel: string): string {
  return path.join(distDir, tsRel.replaceAll('\\', '/').replace(/\.ts$/, '.js'));
}

function parseNodeTestResults(suite: string, text: string): { passed: number; failed: number; slowest: SlowTestEntry[]; failures: string[] } {
  let passed = 0;
  let failed = 0;
  const slowest: SlowTestEntry[] = [];
  const failures: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const passMatch = /^\s*✔\s+(.+?)\s+\(([\d.]+)ms\)\s*$/.exec(line);
    if (passMatch) {
      slowest.push({ suite, name: passMatch[1]!, durationMs: Number(passMatch[2]!) });
      continue;
    }
    const failMatch = /^\s*✖\s+(.+?)(?:\s+\(([\d.]+)ms\))?\s*$/.exec(line);
    if (failMatch) {
      if (failMatch[1]!.trim() !== 'failing tests:') failures.push(`${suite}: ${failMatch[1]!}`);
      continue;
    }
    const sumPass = /^ℹ\s+pass\s+(\d+)\s*$/.exec(line);
    if (sumPass) passed = Number(sumPass[1]!);
    const sumFail = /^ℹ\s+fail\s+(\d+)\s*$/.exec(line);
    if (sumFail) failed = Number(sumFail[1]!);
  }
  return { passed, failed, slowest, failures };
}

interface PlaywrightJsonReport {
  config?: Record<string, unknown>;
  suites?: Array<{ file?: string; suites?: unknown[]; specs?: Array<{ file?: string; title?: string; tests?: Array<{ projectName?: string; results?: Array<{ duration?: number; status?: string; error?: { message?: string } }> }> }> }>;
  errors?: Array<{ message?: string }>;
  stats?: { expected?: number; unexpected?: number; flaky?: number; skipped?: number; duration?: number };
}

function extractPlaywrightStats(report: PlaywrightJsonReport): {
  expected: number;
  unexpected: number;
  flaky: number;
  skipped: number;
  errors: number;
  slowest: SlowTestEntry[];
  failures: string[];
} {
  const slowest: SlowTestEntry[] = [];
  const failures: string[] = [];
  const walk = (suite: PlaywrightJsonReport['suites'] extends Array<infer T> | undefined ? T : never, fallbackFile = '') => {
    const file = suite.file || fallbackFile;
    for (const child of (suite.suites ?? []) as Array<typeof suite>) walk(child, file);
    for (const spec of suite.specs ?? []) {
      const specFile = spec.file || file;
      for (const t of spec.tests ?? []) {
        const last = t.results?.[t.results.length - 1];
        const label = `[${t.projectName}] ${specFile} › ${spec.title}`;
        if (last?.duration !== undefined) {
          slowest.push({ suite: 'browser', name: label, durationMs: last.duration });
        }
        if (last && last.status !== 'passed' && last.status !== 'skipped') {
          failures.push(`browser: ${label} (${last.error?.message?.split('\n', 1)[0] ?? last.status})`);
        }
      }
    }
  };
  for (const s of report.suites ?? []) walk(s);
  return {
    expected: report.stats?.expected ?? 0,
    unexpected: report.stats?.unexpected ?? 0,
    flaky: report.stats?.flaky ?? 0,
    skipped: report.stats?.skipped ?? 0,
    errors: report.errors?.length ?? 0,
    slowest,
    failures,
  };
}

function mergePlaywrightReports(paths: string[], mergedOut: string): ReturnType<typeof extractPlaywrightStats> {
  const merged: PlaywrightJsonReport = { suites: [], errors: [], stats: { expected: 0, unexpected: 0, flaky: 0, skipped: 0, duration: 0 } };
  let maxDuration = 0;
  for (const p of paths) {
    if (!fs.existsSync(p)) continue;
    const data = JSON.parse(fs.readFileSync(p, 'utf8')) as PlaywrightJsonReport;
    if (data.suites) merged.suites!.push(...data.suites);
    if (data.errors) merged.errors!.push(...data.errors);
    merged.stats!.expected = (merged.stats!.expected ?? 0) + (data.stats?.expected ?? 0);
    merged.stats!.unexpected = (merged.stats!.unexpected ?? 0) + (data.stats?.unexpected ?? 0);
    merged.stats!.flaky = (merged.stats!.flaky ?? 0) + (data.stats?.flaky ?? 0);
    merged.stats!.skipped = (merged.stats!.skipped ?? 0) + (data.stats?.skipped ?? 0);
    maxDuration = Math.max(maxDuration, data.stats?.duration ?? 0);
  }
  merged.stats!.duration = maxDuration;
  fs.mkdirSync(path.dirname(mergedOut), { recursive: true });
  fs.writeFileSync(mergedOut, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  return extractPlaywrightStats(merged);
}

async function runBrowserSpecs(
  specs: string[],
  isFull: boolean,
  noCache: boolean,
): Promise<{ stage: StageRecord; slowest: SlowTestEntry[]; failures: string[] }> {
  const start = performance.now();
  const baseEnv: Record<string, string> = {
    COUNTERSHOT_FFMPEG_THREADS: process.env.COUNTERSHOT_FFMPEG_THREADS ?? '1',
    NODE_NO_WARNINGS: '1',
    ...(noCache ? { COUNTERSHOT_NO_TEST_CACHE: '1' } : {}),
  };
  const customWorkers = process.env.COUNTERSHOT_PLAYWRIGHT_WORKERS;
  const totalWorkers = customWorkers && /^[1-9]\d*$/.test(customWorkers) ? Number(customWorkers) : 6;

  if (isFull && totalWorkers >= 4) {
    const outA = path.join(distDir, 'browser-group-a.json');
    const outB = path.join(distDir, 'browser-group-b.json');
    fs.rmSync(outA, { force: true });
    fs.rmSync(outB, { force: true });
    const workspacesSpec = specs.filter((s) => s.endsWith('workspaces.spec.ts'));
    const otherSpecs = specs.filter((s) => !s.endsWith('workspaces.spec.ts'));
    const workersA = Math.max(1, Math.floor(totalWorkers / 2));
    const workersB = Math.max(1, totalWorkers - workersA);
    console.log(`Running browser (2 balanced groups: workspaces=${workersA}, other=${workersB}, total=${totalWorkers})...`);
    const [resA, resB] = await Promise.all([
      runToolAsync(
        playwrightBin,
        npxBin,
        ['playwright', 'test', `--workers=${workersA}`, '--reporter=json', ...workspacesSpec].filter((a, i) => !(i === 0 && fs.existsSync(playwrightBin) && a === 'playwright')),
        { ...baseEnv, PLAYWRIGHT_JSON_OUTPUT_NAME: outA },
      ),
      runToolAsync(
        playwrightBin,
        npxBin,
        ['playwright', 'test', `--workers=${workersB}`, '--reporter=json', ...otherSpecs].filter((a, i) => !(i === 0 && fs.existsSync(playwrightBin) && a === 'playwright')),
        { ...baseEnv, PLAYWRIGHT_JSON_OUTPUT_NAME: outB },
      ),
    ]);
    const stats = mergePlaywrightReports([outA, outB], browserProfilePath);
    fs.rmSync(outA, { force: true });
    fs.rmSync(outB, { force: true });
    const ok = resA.code === 0 && resB.code === 0 && stats.unexpected === 0 && stats.flaky === 0 && stats.errors === 0 && stats.expected > 0;
    return {
      stage: {
        name: 'browser',
        elapsedMs: performance.now() - start,
        status: ok ? 'passed' : 'failed',
        detail: `${stats.expected} passed, ${stats.unexpected} failed, ${stats.flaky} flaky, ${stats.skipped} skipped`,
      },
      slowest: stats.slowest,
      failures: stats.failures,
    };
  }

  fs.rmSync(browserProfilePath, { force: true });
  console.log(`Running browser (${specs.length} spec file(s), workers=${Math.min(totalWorkers, Math.max(1, specs.length * 2))})...`);
  const res = await runToolAsync(
    playwrightBin,
    npxBin,
    ['playwright', 'test', `--workers=${Math.min(totalWorkers, Math.max(1, specs.length * 2))}`, '--reporter=json', ...specs].filter((a, i) => !(i === 0 && fs.existsSync(playwrightBin) && a === 'playwright')),
    { ...baseEnv, PLAYWRIGHT_JSON_OUTPUT_NAME: browserProfilePath },
  );
  let stats = { expected: 0, unexpected: 0, flaky: 0, skipped: 0, errors: 0, slowest: [] as SlowTestEntry[], failures: [] as string[] };
  if (fs.existsSync(browserProfilePath)) {
    stats = extractPlaywrightStats(JSON.parse(fs.readFileSync(browserProfilePath, 'utf8')) as PlaywrightJsonReport);
  }
  const ok = res.code === 0 && stats.unexpected === 0 && stats.flaky === 0 && stats.errors === 0 && stats.expected > 0;
  return {
    stage: {
      name: 'browser',
      elapsedMs: performance.now() - start,
      status: ok ? 'passed' : 'failed',
      detail: `${stats.expected} passed, ${stats.unexpected} failed, ${stats.flaky} flaky, ${stats.skipped} skipped`,
    },
    slowest: stats.slowest,
    failures: stats.failures,
  };
}

async function runNodeTests(
  suite: string,
  tsFiles: string[],
  concurrency: number,
  noCache: boolean,
): Promise<{ stage: StageRecord; slowest: SlowTestEntry[]; failures: string[] }> {
  const compiled = tsFiles
    .map(compiledTestPath)
    .filter((p) => fs.existsSync(p))
    .sort((a, b) => {
      const wa = DURATION_WEIGHTS[path.basename(a)] ?? 1.0;
      const wb = DURATION_WEIGHTS[path.basename(b)] ?? 1.0;
      return wb - wa || a.localeCompare(b);
    });
  if (compiled.length === 0) {
    return {
      stage: { name: suite, elapsedMs: 0, status: 'skipped', detail: 'no matching test files' },
      slowest: [],
      failures: [],
    };
  }
  const res = await runCommandAsync(
    process.execPath,
    ['--test', `--test-concurrency=${Math.min(concurrency, compiled.length)}`, ...compiled],
    {
      COUNTERSHOT_FFMPEG_THREADS: '1',
      ...(noCache ? { COUNTERSHOT_NO_TEST_CACHE: '1' } : {}),
    },
  );
  const parsed = parseNodeTestResults(suite, `${res.stdout}\n${res.stderr}`);
  const ok = res.code === 0 && parsed.failed === 0 && parsed.passed > 0;
  return {
    stage: {
      name: suite,
      elapsedMs: res.elapsedMs,
      status: ok ? 'passed' : 'failed',
      detail: `${parsed.passed} passed, ${parsed.failed} failed`,
    },
    slowest: parsed.slowest,
    failures: parsed.failures,
  };
}

async function runInfraStage(): Promise<{ stage: StageRecord; failures: string[] }> {
  const res = await runCommandAsync(process.execPath, ['dist/scripts/run-tests.js', '--infra']);
  const match = /Passed:\s*(\d+).*?Failed:\s*(\d+)/.exec(`${res.stdout}\n${res.stderr}`);
  const ok = res.code === 0;
  return {
    stage: {
      name: 'infrastructure',
      elapsedMs: res.elapsedMs,
      status: ok ? 'passed' : 'failed',
      detail: match ? `${match[1]} passed, ${match[2]} failed` : undefined,
    },
    failures: ok ? [] : ['infrastructure: Pester check failed'],
  };
}

function printSummary(report: ProfileReport): void {
  console.log(`\n=== Countershot verify:${report.mode} (${report.status.toUpperCase()} in ${fmtSec(report.totalMs)}) ===`);
  for (const s of report.stages) {
    const tag = s.status === 'cached' ? 'CACHE' : s.status === 'skipped' ? 'SKIP ' : s.status === 'passed' ? 'PASS ' : 'FAIL ';
    console.log(`  [${tag}] ${s.name.padEnd(16)} ${fmtSec(s.elapsedMs).padStart(7)}${s.detail ? `  (${s.detail})` : ''}`);
  }
  console.log(
    `Cache: build ${report.cache.buildHits} hit / ${report.cache.buildMisses} miss, deps=${report.cache.depSkipped ? 'skipped' : 'checked'}, media=${report.cache.mediaCacheFiles} file(s) (${(report.cache.mediaCacheBytes / (1024 * 1024)).toFixed(2)} MiB)`,
  );
  if (report.slowestTests.length > 0) {
    console.log('Slowest tests:');
    for (const t of [...report.slowestTests].sort((a, b) => b.durationMs - a.durationMs).slice(0, 10)) {
      console.log(`  ${fmtSec(t.durationMs).padStart(7)}  [${t.suite}] ${t.name}`);
    }
  }
  if (report.failedCases.length > 0) {
    console.log('Failed cases:');
    for (const f of report.failedCases) console.log(`  - ${f}`);
  }
  if (report.rerunCommand) {
    console.log(`Rerun: ${report.rerunCommand}`);
  }
}

function printProfile(): void {
  const media = getMediaCacheStats();
  console.log('=== Countershot Test Performance Profile ===');
  console.log(`Host: ${os.cpus().length} logical CPUs, ${(os.totalmem() / 1024 ** 3).toFixed(1)} GiB RAM, Node ${process.version}`);
  console.log(`Media fixture cache (${mediaCacheDir}): ${media.files} file(s), ${(media.bytes / (1024 * 1024)).toFixed(2)} MiB`);
  console.log('Recommended concurrency: integration=6, contract=8, browser=6 (2 balanced groups: 3+3), ffmpeg threads=1 under parallel runs.');
  if (fs.existsSync(profilePath)) {
    const last = JSON.parse(fs.readFileSync(profilePath, 'utf8')) as ProfileReport;
    printSummary(last);
  } else {
    console.log('No dist/test-profile.json recorded yet. Run npm run verify:full or npm run verify:browser to capture timings.');
  }
  const verifyDir = path.join(distDir, 'verification');
  if (fs.existsSync(verifyDir)) {
    const latest = fs
      .readdirSync(verifyDir)
      .map((name) => ({ name, res: path.join(verifyDir, name, 'results.json') }))
      .filter((x) => fs.existsSync(x.res))
      .sort((a, b) => fs.statSync(b.res).mtimeMs - fs.statSync(a.res).mtimeMs)[0];
    if (latest) {
      const r = JSON.parse(fs.readFileSync(latest.res, 'utf8')) as { status?: string; started?: string; ended?: string; suites?: Array<{ stage: string; status: string; passed?: number }> };
      const elapsed = r.started && r.ended ? ` (${fmtSec(Date.parse(r.ended) - Date.parse(r.started))})` : '';
      console.log(`Latest clean verification: dist/verification/${latest.name} [${r.status}]${elapsed}`);
    }
  }
}

async function ensureBuilds(
  targets: Array<'server' | 'web' | 'web:sample' | 'sample' | 'web:demo'>,
  noCache: boolean,
  manifest: Record<string, string>,
): Promise<{ stages: StageRecord[]; hits: number; misses: number; failed: boolean; failures: string[] }> {
  const stages: StageRecord[] = [];
  const failures: string[] = [];
  let hits = 0;
  let misses = 0;
  let failed = false;

  const checkTarget = (t: 'server' | 'web' | 'web:sample' | 'sample' | 'web:demo') => {
    const spec = computeTargetInputs(t);
    const hash = hashInputs(spec.inputs);
    const outputsExist = spec.outputs.every((o) => fs.existsSync(path.join(repoRoot, o)));
    if (!noCache && manifest[t] === hash && outputsExist) {
      hits += 1;
      stages.push({ name: `build:${t}`, elapsedMs: 0, status: 'cached', detail: hash.slice(0, 8) });
      return { skip: true, hash };
    }
    return { skip: false, hash };
  };

  const parallelBatch: Array<Promise<void>> = [];
  const runTarget = async (t: 'server' | 'web' | 'web:sample' | 'sample' | 'web:demo', hash: string) => {
    misses += 1;
    let res: { code: number; stdout: string; stderr: string; elapsedMs: number };
    if (t === 'sample') {
      res = await runCommandAsync(process.execPath, ['scripts/build-sample.mjs']);
    } else if (t === 'server' && fs.existsSync(tscBin)) {
      const tc = await runCommandAsync(process.execPath, [tscBin, '-p', 'tsconfig.server.json']);
      if (tc.code === 0) {
        const assets = await runCommandAsync(process.execPath, ['dist/scripts/run-tests.js', '--copy-assets']);
        res = { code: assets.code, stdout: tc.stdout + assets.stdout, stderr: tc.stderr + assets.stderr, elapsedMs: tc.elapsedMs + assets.elapsedMs };
      } else {
        res = tc;
      }
    } else if (t.startsWith('web') && fs.existsSync(viteBin)) {
      const modeArgs = t === 'web:demo' ? ['--mode', 'demo'] : t === 'web:sample' ? ['--mode', 'sample'] : [];
      res = await runCommandAsync(process.execPath, [viteBin, 'build', '--config', 'web/vite.config.ts', ...modeArgs]);
    } else {
      res = await runCommandAsync(npmBin, ['run', t === 'server' ? 'build:server' : `build:${t}`]);
    }
    const ok = res.code === 0;
    stages.push({ name: `build:${t}`, elapsedMs: res.elapsedMs, status: ok ? 'passed' : 'failed' });
    if (ok) {
      // Packaging stamps both descriptors. Cache the finished pair so a later
      // standalone Vite build cannot reuse a server with a different build ID.
      manifest[t] = t === 'sample' ? hashInputs(computeTargetInputs(t).inputs) : hash;
    } else {
      failed = true;
      failures.push(`build:${t}: ${res.stderr.trim().split('\n').slice(-2).join(' ') || res.stdout.trim().split('\n').slice(-2).join(' ')}`);
    }
  };

  const needSample = targets.includes('sample');
  const firstWave = targets.filter((t) => t !== 'sample');
  const pendingFirst = firstWave.map((t) => ({ t, state: checkTarget(t) }));
  for (const item of pendingFirst) {
    if (!item.state.skip) {
      parallelBatch.push(runTarget(item.t, item.state.hash));
    }
  }
  await Promise.all(parallelBatch);

  if (!failed && needSample) {
    const sampleState = checkTarget('sample');
    if (!sampleState.skip) {
      await runTarget('sample', sampleState.hash);
    }
  }
  writeBuildManifest(manifest);
  return { stages, hits, misses, failed, failures };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const modeIdx = args.indexOf('--mode');
  const mode = (modeIdx >= 0 ? args[modeIdx + 1] : 'profile') as Mode;
  const noCache = args.includes('--no-cache') || process.env.COUNTERSHOT_NO_BUILD_CACHE === '1';
  const filesIdx = args.indexOf('--files');
  const filesArg = filesIdx >= 0 && args[filesIdx + 1] ? args[filesIdx + 1]!.split(',').map((s) => s.trim()).filter(Boolean) : undefined;

  if (mode === 'profile') {
    printProfile();
    return;
  }

  const totalStart = performance.now();
  const stages: StageRecord[] = [];
  const slowestTests: SlowTestEntry[] = [];
  const failedCases: string[] = [];
  let buildHits = 0;
  let buildMisses = 0;
  let depSkipped = true;
  let failed = false;
  let rerunCommand = `npm run verify:${mode}`;
  const manifest = readBuildManifest();

  if (mode === 'full') {
    const dep = ensureDependencies(noCache);
    depSkipped = dep.skipped;
    stages.push(dep.stage);
    if (dep.stage.status === 'failed') failed = true;
  }

  if (!failed && mode === 'browser') {
    const build = await ensureBuilds(['server', 'web', 'web:sample', 'web:demo', 'sample'], noCache, manifest);
    buildHits += build.hits;
    buildMisses += build.misses;
    stages.push(...build.stages);
    failedCases.push(...build.failures);
    if (build.failed) {
      failed = true;
    } else {
      const allSpecs = fs
        .readdirSync(path.join(repoRoot, 'tests', 'browser'))
        .filter((f) => f.endsWith('.spec.ts'))
        .sort()
        .map((f) => `tests/browser/${f}`);
      const b = await runBrowserSpecs(allSpecs, true, noCache);
      stages.push(b.stage);
      slowestTests.push(...b.slowest);
      failedCases.push(...b.failures);
      if (b.stage.status === 'failed') {
        failed = true;
        rerunCommand = 'npx playwright test --last-failed';
      }
    }
  } else if (!failed && mode === 'full') {
    const buildPromise = ensureBuilds(['server', 'web', 'web:sample', 'web:demo', 'sample'], noCache, manifest);
    const eslintArgs = noCache ? ['.'] : ['--cache', '--cache-location', eslintCachePath, '.'];
    const lintPromise = runToolAsync(eslintBin, npxBin, fs.existsSync(eslintBin) ? eslintArgs : ['eslint', ...eslintArgs]);
    const typecheckWebPromise = runToolAsync(tscBin, npxBin, fs.existsSync(tscBin) ? ['-p', 'tsconfig.web.json', '--noEmit'] : ['tsc', '-p', 'tsconfig.web.json', '--noEmit']);
    const [build, lintRes, tcWebRes] = await Promise.all([buildPromise, lintPromise, typecheckWebPromise]);
    buildHits += build.hits;
    buildMisses += build.misses;
    stages.push(...build.stages);
    failedCases.push(...build.failures);
    stages.push({ name: 'typecheck:web', elapsedMs: tcWebRes.elapsedMs, status: tcWebRes.code === 0 ? 'passed' : 'failed' });
    if (tcWebRes.code !== 0) failedCases.push(`typecheck:web: ${tcWebRes.stdout.trim() || tcWebRes.stderr.trim()}`);
    stages.push({ name: 'lint', elapsedMs: lintRes.elapsedMs, status: lintRes.code === 0 ? 'passed' : 'failed' });
    if (lintRes.code !== 0) failedCases.push(`lint: ${(lintRes.stdout || lintRes.stderr).trim().split('\n').slice(0, 3).join(' ')}`);
    if (build.failed || tcWebRes.code !== 0 || lintRes.code !== 0) {
      failed = true;
    } else {
      const unitFiles = fs.readdirSync(path.join(repoRoot, 'tests', 'unit')).filter((f) => f.endsWith('.test.ts')).map((f) => `tests/unit/${f}`);
      const contractFiles = fs.readdirSync(path.join(repoRoot, 'tests', 'contract')).filter((f) => f.endsWith('.test.ts')).map((f) => `tests/contract/${f}`);
      const integrationFiles = fs.readdirSync(path.join(repoRoot, 'tests', 'integration')).filter((f) => f.endsWith('.test.ts')).map((f) => `tests/integration/${f}`);
      const [unitRes, infraRes] = await Promise.all([
        runNodeTests('unit', unitFiles, 6, noCache),
        runInfraStage(),
      ]);
      stages.push(unitRes.stage, infraRes.stage);
      slowestTests.push(...unitRes.slowest);
      failedCases.push(...unitRes.failures, ...infraRes.failures);
      const contractRes = await runNodeTests('contract', contractFiles, 8, noCache);
      stages.push(contractRes.stage);
      slowestTests.push(...contractRes.slowest);
      failedCases.push(...contractRes.failures);
      const integrationRes = await runNodeTests('integration', integrationFiles, 6, noCache);
      stages.push(integrationRes.stage);
      slowestTests.push(...integrationRes.slowest);
      failedCases.push(...integrationRes.failures);
      const allSpecs = fs.readdirSync(path.join(repoRoot, 'tests', 'browser')).filter((f) => f.endsWith('.spec.ts')).sort().map((f) => `tests/browser/${f}`);
      const browserRes = await runBrowserSpecs(allSpecs, true, noCache);
      stages.push(browserRes.stage);
      slowestTests.push(...browserRes.slowest);
      failedCases.push(...browserRes.failures);
      if (
        unitRes.stage.status === 'failed' ||
        infraRes.stage.status === 'failed' ||
        contractRes.stage.status === 'failed' ||
        integrationRes.stage.status === 'failed' ||
        browserRes.stage.status === 'failed'
      ) {
        failed = true;
      }
    }
  } else if (!failed && (mode === 'quick' || mode === 'affected')) {
    const plan = analyzeAffected({ files: filesArg });
    console.log(`Plan (${plan.confidence}): ${plan.changedFiles.length} changed file(s)${plan.reasons.length ? ` — ${plan.reasons.join('; ')}` : ''}`);

    const buildTargets: Array<'server' | 'web' | 'web:sample' | 'sample' | 'web:demo'> = [];
    if (plan.needsBuildServer || mode === 'quick') buildTargets.push('server');
    if (mode === 'affected') {
      if (plan.needsBuildWeb) buildTargets.push('web');
      if (plan.needsBuildSample) buildTargets.push('web:sample', 'sample');
      if (plan.needsBuildDemo) buildTargets.push('web:demo');
    }

    const buildPromise = buildTargets.length > 0 ? ensureBuilds(buildTargets, noCache, manifest) : Promise.resolve({ stages: [], hits: 0, misses: 0, failed: false, failures: [] });
    const eslintCacheArgs = noCache ? [] : ['--cache', '--cache-location', eslintCachePath];
    const lintPromise =
      plan.lintMode === 'full'
        ? runToolAsync(eslintBin, npxBin, fs.existsSync(eslintBin) ? [...eslintCacheArgs, '.'] : ['eslint', ...eslintCacheArgs, '.'])
        : plan.lintMode === 'files' && plan.lintFiles.length > 0
          ? runToolAsync(eslintBin, npxBin, fs.existsSync(eslintBin) ? [...eslintCacheArgs, ...plan.lintFiles] : ['eslint', ...eslintCacheArgs, ...plan.lintFiles])
          : Promise.resolve({ code: 0, stdout: '', stderr: '', elapsedMs: 0 });
    const tcWebPromise = plan.needsTypecheckWeb
      ? runToolAsync(tscBin, npxBin, fs.existsSync(tscBin) ? ['-p', 'tsconfig.web.json', '--noEmit'] : ['tsc', '-p', 'tsconfig.web.json', '--noEmit'])
      : Promise.resolve({ code: 0, stdout: '', stderr: '', elapsedMs: 0 });
    const [build, lintRes, tcWebRes] = await Promise.all([buildPromise, lintPromise, tcWebPromise]);
    buildHits += build.hits;
    buildMisses += build.misses;
    stages.push(...build.stages);
    failedCases.push(...build.failures);
    if (plan.lintMode !== 'none') {
      stages.push({ name: 'lint', elapsedMs: lintRes.elapsedMs, status: lintRes.code === 0 ? 'passed' : 'failed', detail: plan.lintMode === 'files' ? `${plan.lintFiles.length} file(s)` : 'all files' });
      if (lintRes.code !== 0) failedCases.push(`lint: ${(lintRes.stdout || lintRes.stderr).trim().split('\n').slice(0, 3).join(' ')}`);
    }
    if (plan.needsTypecheckWeb) {
      stages.push({ name: 'typecheck:web', elapsedMs: tcWebRes.elapsedMs, status: tcWebRes.code === 0 ? 'passed' : 'failed' });
      if (tcWebRes.code !== 0) failedCases.push(`typecheck:web: ${(tcWebRes.stdout || tcWebRes.stderr).trim().split('\n').slice(0, 3).join(' ')}`);
    }

    if (build.failed || lintRes.code !== 0 || tcWebRes.code !== 0) {
      failed = true;
    } else if (mode === 'quick') {
      const quickUnits = plan.unitTests.length > 0 && !plan.runFullUnit
        ? plan.unitTests
        : ['tests/unit/config.test.ts', 'tests/unit/timing.test.ts', 'tests/unit/playback.test.ts', 'tests/unit/worker.test.ts'].filter((f) => fs.existsSync(path.join(repoRoot, f)));
      const u = await runNodeTests('unit', quickUnits, 6, noCache);
      stages.push(u.stage);
      slowestTests.push(...u.slowest);
      failedCases.push(...u.failures);
      if (u.stage.status === 'failed') failed = true;
      if (plan.contractTests.length > 0 || plan.integrationTests.length > 0 || plan.browserSpecs.length > 0) {
        console.log(`Note: broader coverage available via "npm run verify:affected" (contract=${plan.contractTests.length}, integration=${plan.integrationTests.length}, browser=${plan.browserSpecs.length}).`);
      }
    } else {
      const tasks: Array<Promise<void>> = [];
      if (plan.unitTests.length > 0) {
        tasks.push(
          runNodeTests('unit', plan.unitTests, 6, noCache).then((r) => {
            stages.push(r.stage);
            slowestTests.push(...r.slowest);
            failedCases.push(...r.failures);
            if (r.stage.status === 'failed') failed = true;
          }),
        );
      }
      if (plan.infra) {
        tasks.push(
          runInfraStage().then((r) => {
            stages.push(r.stage);
            failedCases.push(...r.failures);
            if (r.stage.status === 'failed') failed = true;
          }),
        );
      }
      await Promise.all(tasks);
      if (plan.contractTests.length > 0) {
        const c = await runNodeTests('contract', plan.contractTests, 8, noCache);
        stages.push(c.stage);
        slowestTests.push(...c.slowest);
        failedCases.push(...c.failures);
        if (c.stage.status === 'failed') failed = true;
      }
      if (plan.integrationTests.length > 0) {
        const i = await runNodeTests('integration', plan.integrationTests, 6, noCache);
        stages.push(i.stage);
        slowestTests.push(...i.slowest);
        failedCases.push(...i.failures);
        if (i.stage.status === 'failed') failed = true;
      }
      if (plan.browserSpecs.length > 0) {
        const b = await runBrowserSpecs(plan.browserSpecs, plan.runFullBrowser, noCache);
        stages.push(b.stage);
        slowestTests.push(...b.slowest);
        failedCases.push(...b.failures);
        if (b.stage.status === 'failed') failed = true;
      }
    }
  } else if (!failed) {
    console.error(`Unknown mode: ${mode}`);
    process.exit(1);
  }

  const media = getMediaCacheStats();
  const report: ProfileReport = {
    timestamp: new Date().toISOString(),
    mode,
    totalMs: performance.now() - totalStart,
    status: failed ? 'failed' : 'passed',
    stages,
    cache: { buildHits, buildMisses, depSkipped, mediaCacheFiles: media.files, mediaCacheBytes: media.bytes },
    slowestTests: [...slowestTests].sort((a, b) => b.durationMs - a.durationMs).slice(0, 20),
    failedCases,
    rerunCommand: failed ? rerunCommand : undefined,
  };
  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(profilePath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  printSummary(report);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
