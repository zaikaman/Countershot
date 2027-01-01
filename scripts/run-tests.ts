import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..', '..');
const distRoot = path.join(repoRoot, 'dist');

const SCORING_ENTRIES = new Set([
  'dist/scripts/proof.js',
  'dist/scripts/calibrate.js',
  'dist/scripts/evaluate.js',
]);

const SUITE_FILTERS: Record<string, { dirs: string[]; names?: string[] }> = {
  unit: { dirs: ['dist/tests/unit'] },
  contract: { dirs: ['dist/tests/contract'] },
  integration: { dirs: ['dist/tests/integration'] },
  foundation: {
    dirs: ['dist/tests/unit', 'dist/tests/contract', 'dist/tests/integration'],
    names: [
      'timing.test.js',
      'probe.test.js',
      'proof.test.js',
      'config.test.js',
      'store.test.js',
      'roles.test.js',
      'http.test.js',
      'jobs.test.js',
      'bootstrap.test.js',
    ],
  },
  'story:us1': {
    dirs: ['dist/tests/unit', 'dist/tests/contract', 'dist/tests/integration'],
    names: [
      'pairs.test.js',
      'recordings.test.js',
      'wishes.test.js',
      'comparison.test.js',
      'policy.test.js',
      'features.test.js',
      'worker.test.js',
      'search.test.js',
    ],
  },
  'story:us2': {
    dirs: ['dist/tests/contract', 'dist/tests/integration'],
    names: ['reviews.test.js', 'grants.test.js', 'cut.test.js', 'release.test.js', 'cleanup.test.js'],
  },
  'story:us3': {
    dirs: ['dist/tests/unit', 'dist/tests/contract'],
    names: ['placement.test.js', 'playback.test.js'],
  },
  'story:us4': {
    dirs: ['dist/tests/contract', 'dist/tests/integration'],
    names: ['follow-up.test.js', 'box.test.js', 'model.test.js', 'resume.test.js', 'closure.test.js'],
  },
  'story:us5': {
    dirs: ['dist/tests/contract', 'dist/tests/integration'],
    names: ['sample.test.js', 'sample-isolation.test.js', 'sample-deploy.test.js'],
  },
  'story:us6': {
    dirs: ['dist/tests/unit', 'dist/tests/contract', 'dist/tests/integration'],
    names: ['projection.test.js', 'pinecone.test.js', 'discovery.test.js'],
  },
  'story:us7': {
    dirs: ['dist/tests/contract', 'dist/tests/integration'],
    names: ['saves.test.js', 'keepsake.test.js'],
  },
  speech: {
    dirs: ['dist/tests/contract', 'dist/tests/integration'],
    names: ['workspaces.test.js', 'speech-transport.test.js', 'memory.test.js', 'solo.test.js'],
  },
};

const ASSET_COPIES: Array<{ src: string; dest: string }> = [
  {
    src: path.join(repoRoot, 'server', 'store', 'schema.sql'),
    dest: path.join(distRoot, 'server', 'store', 'schema.sql'),
  },
  {
    src: path.join(repoRoot, 'server', 'media', 'thresholds.json'),
    dest: path.join(distRoot, 'server', 'media', 'thresholds.json'),
  },
];

function copyAssets(): void {
  let copied = 0;
  for (const item of ASSET_COPIES) {
    if (!fs.existsSync(item.src)) {
      fail(`Missing required runtime asset: ${path.basename(item.src)}`);
    }
    fs.mkdirSync(path.dirname(item.dest), { recursive: true });
    fs.copyFileSync(item.src, item.dest);
    copied += 1;
  }
  console.log(`copy-assets: copied ${copied} asset file(s).`);
}

function collectFiles(dir: string, suffix: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, suffix));
    } else if (entry.isFile() && entry.name.endsWith(suffix)) {
      results.push(full);
    }
  }
  return results.sort((a, b) => a.replaceAll('\\', '/').localeCompare(b.replaceAll('\\', '/')));
}

function sanitizeEnv(allowManifest: boolean): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (!allowManifest) {
    delete env.COUNTERSHOT_TEST_MANIFEST;
  }
  return env;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const DURATION_WEIGHTS: Record<string, number> = {
  // Integration (measured seconds across local and CI runs)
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
  // Contract
  'workspace-upgrade.test.js': 11.8,
  'saves.test.js': 10.8,
  'reviews.test.js': 8.4,
  'workspaces.test.js': 8.0,
  'model.test.js': 7.2,
  'box.test.js': 7.2,
  'placement.test.js': 5.9,
  'pinecone.test.js': 3.7,
  'grants.test.js': 3.4,
  'sample.test.js': 3.1,
};

function sortLongestFirst(files: string[]): string[] {
  return [...files].sort((a, b) => {
    const wa = DURATION_WEIGHTS[path.basename(a)] ?? 1.0;
    const wb = DURATION_WEIGHTS[path.basename(b)] ?? 1.0;
    if (wb !== wa) return wb - wa;
    return a.replaceAll('\\', '/').localeCompare(b.replaceAll('\\', '/'));
  });
}

function resolveSuiteConcurrency(spec: { dirs: string[] }, fileCount: number): number {
  const override = process.env.COUNTERSHOT_TEST_CONCURRENCY;
  if (override && /^[1-9]\d*$/.test(override)) {
    return Math.min(fileCount, Number(override));
  }
  if (spec.dirs.includes('dist/tests/integration')) {
    return Math.min(fileCount, 6);
  }
  if (spec.dirs.includes('dist/tests/contract')) {
    return Math.min(fileCount, 8);
  }
  return Math.min(fileCount, 6);
}

function runSuite(suiteName: string, extraFilter?: string | undefined): void {
  const spec = SUITE_FILTERS[suiteName];
  if (!spec) {
    fail(`Unknown test suite "${suiteName}". Valid suites: ${Object.keys(SUITE_FILTERS).join(', ')}`);
  }
  const found = new Set<string>();
  for (const relDir of spec.dirs) {
    for (const file of collectFiles(path.join(repoRoot, relDir), '.test.js')) {
      const base = path.basename(file);
      if (spec.names && !spec.names.includes(base)) {
        continue;
      }
      if (extraFilter && !file.replaceAll('\\', '/').includes(extraFilter)) {
        continue;
      }
      found.add(file);
    }
  }
  const files = sortLongestFirst([...found]);
  if (files.length === 0) {
    fail(`Suite "${suiteName}" discovered zero compiled test files. Build required tests before running.`);
  }
  const concurrencyCount = resolveSuiteConcurrency(spec, files.length);
  console.log(`Running ${files.length} test file(s) for suite "${suiteName}" (concurrency=${concurrencyCount})...`);
  // Media suites launch FFmpeg and worker threads per file. Bound simultaneous
  // processes and FFmpeg threads without changing assertions or test deadlines.
  const env = sanitizeEnv(false);
  if (!env.COUNTERSHOT_FFMPEG_THREADS && concurrencyCount > 1) {
    env.COUNTERSHOT_FFMPEG_THREADS = '1';
  }
  const result = spawnSync(process.execPath, ['--test', `--test-concurrency=${concurrencyCount}`, ...files], {
    cwd: repoRoot,
    env,
    stdio: 'inherit',
  });
  if (result.error) {
    fail(`Failed to execute node --test: ${result.error.message}`);
  }
  process.exit(result.status ?? 1);
}

function runInfra(): void {
  const packages = collectFiles(path.join(repoRoot, 'tests', 'infra'), '.test.mjs');
  if (!packages.length) fail('Missing offline package checks.');
  for (const args of [['infra/pack-demo.mjs', '--update'], ['--test', ...packages]]) {
    const result = spawnSync(process.execPath, args, {
      cwd: repoRoot, env: sanitizeEnv(false), stdio: 'inherit', windowsHide: true,
    });
    if (result.error || result.status !== 0) fail('Offline package verification failed.');
  }
  const files = collectFiles(path.join(repoRoot, 'tests', 'infra'), '.Tests.ps1');
  if (files.length === 0) {
    fail('Infrastructure suite discovered zero *.Tests.ps1 files under tests/infra/.');
  }
  const shellBin = process.platform === 'win32' ? 'powershell.exe' : 'pwsh';
  const script =
    'if (-not (Get-Module -ListAvailable -Name Pester)) { Write-Error "Pester module is required for tests/infra."; exit 1 }; ' +
    'Import-Module Pester -ErrorAction Stop; ' +
    `$paths = @(${files.map((f) => `'${f.replaceAll("'", "''")}'`).join(', ')}); ` +
    '$major = (Get-Module Pester | Sort-Object Version -Descending | Select-Object -First 1).Version.Major; ' +
    'if ($major -ge 5) { $res = Invoke-Pester -Path $paths -PassThru } else { $res = Invoke-Pester -Script $paths -PassThru }; ' +
    'if ($res.TotalCount -eq 0 -or $res.FailedCount -gt 0) { exit 1 }';
  const result = spawnSync(shellBin, ['-NoProfile', '-NonInteractive', '-Command', script], {
    cwd: repoRoot,
    env: sanitizeEnv(false),
    stdio: 'inherit',
  });
  if (result.error) {
    fail(`Failed to execute ${shellBin}: ${result.error.message}`);
  }
  process.exit(result.status ?? 1);
}

function runEntry(relEntry: string, taskLabel: string | undefined, allowManifest: boolean, forwarded: string[]): void {
  const normalized = relEntry.replaceAll('\\', '/');
  const absEntry = path.resolve(repoRoot, normalized);
  if (!absEntry.startsWith(repoRoot + path.sep)) {
    fail(`Refusing to run entry point outside repository root: ${relEntry}`);
  }
  if (!fs.existsSync(absEntry)) {
    const taskNote = taskLabel ? ` (delivered by ${taskLabel})` : '';
    fail(`Entry point not yet built or missing: ${normalized}${taskNote}. Run npm run build once implemented.`);
  }
  const permitManifest = allowManifest && SCORING_ENTRIES.has(normalized);
  const result = spawnSync(process.execPath, [absEntry, ...forwarded], {
    cwd: repoRoot,
    env: sanitizeEnv(permitManifest),
    stdio: 'inherit',
  });
  if (result.error) {
    fail(`Failed to execute ${normalized}: ${result.error.message}`);
  }
  process.exit(result.status ?? 1);
}

function runPs1(relScript: string, taskLabel: string | undefined, forwarded: string[]): void {
  const normalized = relScript.replaceAll('\\', '/');
  const absScript = path.resolve(repoRoot, normalized);
  if (!absScript.startsWith(repoRoot + path.sep)) {
    fail(`Refusing to run PowerShell script outside repository root: ${relScript}`);
  }
  if (!fs.existsSync(absScript)) {
    const taskNote = taskLabel ? ` (delivered by ${taskLabel})` : '';
    fail(`Verification script not yet present: ${normalized}${taskNote}.`);
  }
  const shellBin = process.platform === 'win32' ? 'powershell.exe' : 'pwsh';
  const result = spawnSync(shellBin, ['-NoProfile', '-File', absScript, ...forwarded], {
    cwd: repoRoot,
    env: sanitizeEnv(false),
    stdio: 'inherit',
  });
  if (result.error) {
    fail(`Failed to execute ${normalized}: ${result.error.message}`);
  }
  process.exit(result.status ?? 1);
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    fail('Usage: run-tests.js --copy-assets | --suite <name> | --infra | --run-entry <path> | --run-ps1 <path>');
  }

  const mode = args[0];
  if (mode === '--copy-assets') {
    copyAssets();
    return;
  }
  if (mode === '--infra') {
    runInfra();
    return;
  }
  if (mode === '--suite') {
    const suiteName = args[1];
    if (!suiteName) {
      fail('Missing suite name after --suite.');
    }
    const filterIdx = args.indexOf('--filter');
    const filter = filterIdx >= 0 ? args[filterIdx + 1] : undefined;
    runSuite(suiteName, filter);
    return;
  }
  if (mode === '--run-entry' || mode === '--run-ps1') {
    const target = args[1];
    if (!target) {
      fail(`Missing target path after ${mode}.`);
    }
    let idx = 2;
    let taskLabel: string | undefined;
    let allowManifest = false;
    while (idx < args.length) {
      const token = args[idx];
      if (token === '--task') {
        taskLabel = args[idx + 1];
        idx += 2;
      } else if (token === '--allow-manifest') {
        allowManifest = true;
        idx += 1;
      } else if (token === '--') {
        idx += 1;
        break;
      } else {
        break;
      }
    }
    const forwarded = args.slice(idx);
    if (mode === '--run-entry') {
      runEntry(target, taskLabel, allowManifest, forwarded);
    } else {
      runPs1(target, taskLabel, forwarded);
    }
    return;
  }

  fail(`Unknown argument "${mode}".`);
}

main();
