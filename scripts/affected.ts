import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type ConfidenceLevel = 'focused' | 'expanded' | 'full';

export interface AffectedPlan {
  changedFiles: string[];
  confidence: ConfidenceLevel;
  reasons: string[];
  needsBuildServer: boolean;
  needsBuildWeb: boolean;
  needsBuildSample: boolean;
  needsBuildDemo: boolean;
  needsTypecheckServer: boolean;
  needsTypecheckWeb: boolean;
  lintMode: 'none' | 'files' | 'full';
  lintFiles: string[];
  unitTests: string[];
  contractTests: string[];
  integrationTests: string[];
  infra: boolean;
  browserSpecs: string[];
  runFullUnit: boolean;
  runFullContract: boolean;
  runFullIntegration: boolean;
  runFullBrowser: boolean;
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

const GLOBAL_FULL_FILES = new Set([
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'tsconfig.server.json',
  'tsconfig.web.json',
  'eslint.config.js',
  'playwright.config.ts',
  'scripts/verify.ps1',
  'scripts/run-tests.ts',
  'scripts/test-runner.ts',
  'scripts/affected.ts',
]);

const CORE_EXPAND_PATTERNS: Array<{ re: RegExp; reason: string; expandBrowser?: boolean }> = [
  { re: /^server\/store\/schema\.sql$/, reason: 'database schema changed', expandBrowser: true },
  { re: /^server\/store\/database\.ts$/, reason: 'database initialization changed', expandBrowser: true },
  { re: /^server\/config\.ts$/, reason: 'runtime configuration changed', expandBrowser: true },
  { re: /^server\/local-cluster\.ts$/, reason: 'local test cluster wiring changed', expandBrowser: true },
  { re: /^server\/http\/session\.ts$/, reason: 'session/auth flow changed', expandBrowser: true },
  { re: /^server\/http\/(auth|errors|owners|peers|peer-client)\.ts$/, reason: 'shared HTTP/auth layer changed', expandBrowser: true },
  { re: /^server\/consent\//, reason: 'consent/authorization rules changed', expandBrowser: true },
  { re: /^server\/media\/(process|limits|probe)\.ts$/, reason: 'core media processing changed', expandBrowser: true },
  { re: /^server\/media\/thresholds\.json$/, reason: 'matching thresholds changed', expandBrowser: true },
  { re: /^server\/workspace-accounts\.ts$/, reason: 'workspace authentication changed', expandBrowser: true },
  { re: /^fixtures\/cleared\//, reason: 'cleared sample fixtures changed', expandBrowser: true },
  { re: /^shared\//, reason: 'shared contract/module changed', expandBrowser: true },
  { re: /^tests\/support\//, reason: 'shared test support helper changed', expandBrowser: true },
];

const UI_SHARED_EXPAND_RE = /^web\/(index\.html|opening\.html|vite\.config\.ts|src\/(main\.tsx|client\.ts|usePlayback\.ts|playback\.ts|opening\.css|styles\.css|workspace\.ts|index\.css))$/;
const DOC_ONLY_RE = /\.(md|txt)$|^(docs|specs)\//;

function toPosix(p: string): string {
  return p.replaceAll('\\', '/').replace(/^\.\//, '');
}

function walkFiles(absDir: string, repoRoot: string, exts: RegExp, out: string[]): void {
  if (!fs.existsSync(absDir)) return;
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = path.join(absDir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, repoRoot, exts, out);
    } else if (entry.isFile() && exts.test(entry.name)) {
      out.push(toPosix(path.relative(repoRoot, full)));
    }
  }
}

function resolveImportTarget(fromRel: string, spec: string, allKnown: Set<string>): string | null {
  let base: string;
  if (spec.startsWith('@shared/')) {
    base = `shared/${spec.slice('@shared/'.length)}`;
  } else if (spec.startsWith('./') || spec.startsWith('../')) {
    base = toPosix(path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec)));
  } else {
    return null;
  }

  const candidates = [base];
  if (base.endsWith('.js')) {
    const stem = base.slice(0, -3);
    candidates.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mjs`, `${stem}.js`);
  } else if (base.endsWith('.mjs')) {
    candidates.push(base, `${base.slice(0, -4)}.ts`);
  } else {
    candidates.push(`${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.mjs`, `${base}/index.ts`, `${base}/index.tsx`);
  }

  for (const c of candidates) {
    if (allKnown.has(c)) return c;
  }
  return null;
}

const IMPORT_RE =
  /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const ASSET_REF_RE = /['"]([^'"]*(?:schema\.sql|thresholds\.json|fixtures\/cleared[^'"]*|opening\.html|opening\.css))['"]/g;

function buildReverseGraph(repoRoot: string): {
  allSourceFiles: string[];
  allUnit: string[];
  allContract: string[];
  allIntegration: string[];
  allBrowser: string[];
  reverseDeps: Map<string, Set<string>>;
} {
  const allSourceFiles: string[] = [];
  for (const dir of ['shared', 'server', 'scripts', 'web/src', 'tests']) {
    walkFiles(path.join(repoRoot, dir), repoRoot, /\.(ts|tsx|js|mjs|sql|json|css|html)$/, allSourceFiles);
  }
  const allKnown = new Set(allSourceFiles);
  const reverseDeps = new Map<string, Set<string>>();

  const addEdge = (target: string, importer: string) => {
    let set = reverseDeps.get(target);
    if (!set) {
      set = new Set();
      reverseDeps.set(target, set);
    }
    set.add(importer);
  };

  for (const rel of allSourceFiles) {
    if (!/\.(ts|tsx|js|mjs)$/.test(rel)) continue;
    const abs = path.join(repoRoot, rel);
    let text: string;
    try {
      text = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    IMPORT_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = IMPORT_RE.exec(text)) !== null) {
      const spec = m[1] ?? m[2] ?? m[3];
      if (!spec) continue;
      const target = resolveImportTarget(rel, spec, allKnown);
      if (target) addEdge(target, rel);
    }
    ASSET_REF_RE.lastIndex = 0;
    while ((m = ASSET_REF_RE.exec(text)) !== null) {
      const raw = m[1];
      if (!raw) continue;
      if (raw.includes('schema.sql') && allKnown.has('server/store/schema.sql')) addEdge('server/store/schema.sql', rel);
      if (raw.includes('thresholds.json') && allKnown.has('server/media/thresholds.json')) addEdge('server/media/thresholds.json', rel);
      if (raw.includes('opening.html') && allKnown.has('web/opening.html')) addEdge('web/opening.html', rel);
      if (raw.includes('opening.css') && allKnown.has('web/src/opening.css')) addEdge('web/src/opening.css', rel);
      const resolved = resolveImportTarget(rel, raw, allKnown);
      if (resolved) addEdge(resolved, rel);
    }
  }

  const allUnit = allSourceFiles.filter((f) => /^tests\/unit\/.*\.test\.ts$/.test(f)).sort();
  const allContract = allSourceFiles.filter((f) => /^tests\/contract\/.*\.test\.ts$/.test(f)).sort();
  const allIntegration = allSourceFiles.filter((f) => /^tests\/integration\/.*\.test\.ts$/.test(f)).sort();
  const allBrowser = allSourceFiles.filter((f) => /^tests\/browser\/.*\.spec\.ts$/.test(f)).sort();

  return { allSourceFiles, allUnit, allContract, allIntegration, allBrowser, reverseDeps };
}

function getGitChangedFiles(repoRoot: string, baseRef?: string): string[] {
  const files = new Set<string>();
  if (baseRef) {
    const out = execFileSync('git', ['diff', '--name-only', `${baseRef}...HEAD`], {
      cwd: repoRoot,
      encoding: 'utf8',
      windowsHide: true,
    });
    for (const line of out.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed) files.add(toPosix(trimmed));
    }
  }
  const status = execFileSync('git', ['status', '--porcelain=v1', '-uall'], {
    cwd: repoRoot,
    encoding: 'utf8',
    windowsHide: true,
  });
  for (const line of status.split(/\r?\n/)) {
    if (line.length < 4) continue;
    const rawPath = line.slice(3).trim();
    if (!rawPath) continue;
    if (rawPath.includes(' -> ')) {
      const [oldPath, newPath] = rawPath.split(' -> ');
      if (oldPath) files.add(toPosix(oldPath.replace(/^"|"$/g, '')));
      if (newPath) files.add(toPosix(newPath.replace(/^"|"$/g, '')));
    } else {
      files.add(toPosix(rawPath.replace(/^"|"$/g, '')));
    }
  }
  return [...files].sort();
}

export function analyzeAffected(options?: {
  repoRoot?: string | undefined;
  files?: string[] | undefined;
  baseRef?: string | undefined;
}): AffectedPlan {
  const repoRoot = options?.repoRoot ?? resolveRepoRoot();
  const graph = buildReverseGraph(repoRoot);
  const reasons: string[] = [];

  let changedFiles: string[];
  if (options?.files && options.files.length > 0) {
    changedFiles = [...new Set(options.files.map(toPosix))].sort();
  } else {
    try {
      changedFiles = getGitChangedFiles(repoRoot, options?.baseRef);
    } catch {
      reasons.push('git status failed; expanding safely to full verification');
      return fullPlan(graph, [], reasons);
    }
  }

  if (changedFiles.length === 0) {
    return {
      changedFiles: [],
      confidence: 'focused',
      reasons: ['no working-tree changes detected'],
      needsBuildServer: false,
      needsBuildWeb: false,
      needsBuildSample: false,
      needsBuildDemo: false,
      needsTypecheckServer: false,
      needsTypecheckWeb: false,
      lintMode: 'none',
      lintFiles: [],
      unitTests: [],
      contractTests: [],
      integrationTests: [],
      infra: false,
      browserSpecs: [],
      runFullUnit: false,
      runFullContract: false,
      runFullIntegration: false,
      runFullBrowser: false,
    };
  }

  // Filter pure doc changes only if EVERY changed file is documentation.
  const codeFiles = changedFiles.filter((f) => !DOC_ONLY_RE.test(f));
  if (codeFiles.length === 0) {
    return {
      changedFiles,
      confidence: 'focused',
      reasons: ['documentation-only changes detected'],
      needsBuildServer: false,
      needsBuildWeb: false,
      needsBuildSample: false,
      needsBuildDemo: false,
      needsTypecheckServer: false,
      needsTypecheckWeb: false,
      lintMode: 'none',
      lintFiles: [],
      unitTests: [],
      contractTests: [],
      integrationTests: [],
      infra: false,
      browserSpecs: [],
      runFullUnit: false,
      runFullContract: false,
      runFullIntegration: false,
      runFullBrowser: false,
    };
  }

  for (const file of codeFiles) {
    if (GLOBAL_FULL_FILES.has(file)) {
      reasons.push(`${file} affects global build/test configuration`);
      return fullPlan(graph, changedFiles, reasons);
    }
  }

  const visited = new Set<string>();
  const queue: string[] = [];
  for (const f of codeFiles) {
    if (!visited.has(f)) {
      visited.add(f);
      queue.push(f);
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const deps = graph.reverseDeps.get(cur);
    if (!deps) continue;
    for (const next of deps) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }

  let confidence: ConfidenceLevel = 'focused';
  let needsBuildServer = false;
  let needsBuildWeb = false;
  let needsBuildSample = false;
  let needsBuildDemo = false;
  let needsTypecheckServer = false;
  let needsTypecheckWeb = false;
  let infra = false;
  let runFullUnit = false;
  let runFullContract = false;
  let runFullIntegration = false;
  let runFullBrowser = false;

  const unitSet = new Set<string>();
  const contractSet = new Set<string>();
  const integrationSet = new Set<string>();
  const browserSet = new Set<string>();
  const lintFiles = new Set<string>();

  for (const f of codeFiles) {
    if (/^(server\/personal-agent\/|scripts\/personal-sprite\.ts|infra\/personal-sprites\.mjs|tests\/(infra|support)\/personal-)/.test(f)) {
      infra = true;
      integrationSet.add('tests/integration/dedicated.test.ts');
      integrationSet.add('tests/integration/owner-enrollment.test.ts');
      browserSet.add('tests/browser/dedicated.spec.ts');
      browserSet.add('tests/browser/owner-enrollment.spec.ts');
    }
    if (/^(server\/personal-agent\/|scripts\/owner-agent\.ts|infra\/owner-sprites\.mjs|tests\/infra\/owner-sprites\.test\.mjs|tests\/integration\/owner-fixture\.ts)/.test(f)) {
      infra = true;
      contractSet.add('tests/contract/owner-agent.test.ts');
      for (const suite of ['owner-bindings', 'owner-event', 'events', 'resume'])
        integrationSet.add('tests/integration/' + suite + '.test.ts');
      browserSet.add('tests/browser/event-discovery.spec.ts');
    }
    if (/^(web\/src\/(Demo|demo-landing|Entry)|server\/demo\/|infra\/(pack-demo|sync-visitor|visitor-install)\.mjs)/.test(f)) {
      infra = true;
      integrationSet.add('tests/integration/demo-service.test.ts');
      browserSet.add('tests/browser/demo-entry.spec.ts');
    }
    if (/\.(ts|tsx|js|mjs)$/.test(f) && fs.existsSync(path.join(repoRoot, f))) {
      lintFiles.add(f);
    }
    if (/^(infra\/|tests\/infra\/|fly\.(sample|workspace)\.toml$|\.dockerignore$|scripts\/.*\.ps1$)/.test(f)) {
      infra = true;
      reasons.push(`${f} affects infrastructure or PowerShell deployment scripts`);
      if (/sample/.test(f)) {
        needsBuildSample = true;
        needsBuildServer = true;
        integrationSet.add('tests/integration/sample-deploy.test.ts');
      }
    }
    if (/^web\//.test(f) || f === 'web/vite.config.ts') {
      needsBuildWeb = true;
      needsBuildSample = true;
      needsBuildDemo = true;
      needsTypecheckWeb = true;
      if (UI_SHARED_EXPAND_RE.test(f)) {
        runFullBrowser = true;
        confidence = 'expanded';
        reasons.push(`${f} is a shared web entrypoint/client module`);
      } else if (/Sample/i.test(f)) {
        browserSet.add('tests/browser/sample.spec.ts');
        browserSet.add('tests/browser/demo-entry.spec.ts');
      } else if (/Demo/i.test(f)) {
        browserSet.add('tests/browser/demo-entry.spec.ts');
        // These journeys also start on the visitor landing page and resume after tabs close.
        browserSet.add('tests/browser/follow-up.spec.ts');
      } else if (/Keepsake|ReviewCut|ReviewInbox/i.test(f)) {
        browserSet.add('tests/browser/keepsake.spec.ts');
        browserSet.add('tests/browser/review.spec.ts');
      } else if (/MomentThread|BoxCollection|Events|Solo|SharedViews|WishStatus/i.test(f)) {
        browserSet.add('tests/browser/workspaces.spec.ts');
        browserSet.add('tests/browser/owners.spec.ts');
        browserSet.add('tests/browser/follow-up.spec.ts');
        browserSet.add('tests/browser/request.spec.ts');
      } else {
        runFullBrowser = true;
        confidence = 'expanded';
        reasons.push(`${f} web dependency maps conservatively to all browser specs`);
      }
    }
    if (/^(server|shared|scripts|tests\/(unit|contract|integration|support))\//.test(f)) {
      needsBuildServer = true;
      needsTypecheckServer = true;
    }
    if (/^scripts\/build-sample\.mjs$/.test(f)) {
      needsBuildServer = true;
      needsBuildSample = true;
      integrationSet.add('tests/integration/sample-deploy.test.ts');
      browserSet.add('tests/browser/sample.spec.ts');
    }
    for (const rule of CORE_EXPAND_PATTERNS) {
      if (rule.re.test(f)) {
        confidence = 'expanded';
        reasons.push(`${f}: ${rule.reason}`);
        needsBuildServer = true;
        needsBuildWeb = true;
        needsBuildSample = true;
        needsBuildDemo = true;
        needsTypecheckServer = true;
        needsTypecheckWeb = true;
        runFullUnit = true;
        runFullContract = true;
        runFullIntegration = true;
        if (rule.expandBrowser) runFullBrowser = true;
      }
    }
    if (
      !/^(server|shared|scripts|web|tests|infra|fixtures\/cleared)\//.test(f) &&
      !/^fly\.(sample|workspace)\.toml$/.test(f) &&
      f !== '.dockerignore'
    ) {
      reasons.push(`unclassified file ${f}; expanding safely to full verification`);
      return fullPlan(graph, changedFiles, reasons);
    }
  }

  for (const dep of visited) {
    if (/^tests\/unit\/.*\.test\.ts$/.test(dep)) unitSet.add(dep);
    if (/^tests\/contract\/.*\.test\.ts$/.test(dep)) contractSet.add(dep);
    if (/^tests\/integration\/.*\.test\.ts$/.test(dep)) integrationSet.add(dep);
    if (/^tests\/browser\/.*\.spec\.ts$/.test(dep)) browserSet.add(dep);
    if (/^server\/demo\//.test(dep) || /^server\/sample-main\.ts$/.test(dep)) {
      needsBuildSample = true;
      needsBuildDemo = true;
    }
    if (/^server\/workspaces\.ts$/.test(dep)) {
      needsBuildWeb = true;
    }
  }

  const totalSelected = unitSet.size + contractSet.size + integrationSet.size + browserSet.size + (infra ? 1 : 0);
  if (!runFullUnit && !runFullContract && !runFullIntegration && !runFullBrowser && totalSelected === 0) {
    confidence = 'expanded';
    reasons.push('no direct test edges matched changed code; expanding to full server test suites');
    runFullUnit = true;
    runFullContract = true;
    runFullIntegration = true;
    needsBuildServer = true;
    needsTypecheckServer = true;
  }

  // Offline infra tests package the visitor using both current browser builds.
  if (infra) {
    needsBuildServer = true;
    needsBuildWeb = true;
    needsBuildDemo = true;
  }
  // If browser specs were transitively affected through shared server modules, ensure web dist is ready.
  if (runFullBrowser || browserSet.size > 0) {
    needsBuildWeb = true;
    needsBuildSample = true;
    needsBuildDemo = true;
  }

  return {
    changedFiles,
    confidence,
    reasons: [...new Set(reasons)],
    needsBuildServer,
    needsBuildWeb,
    needsBuildSample,
    needsBuildDemo,
    needsTypecheckServer,
    needsTypecheckWeb,
    lintMode: lintFiles.size > 0 ? 'files' : 'none',
    lintFiles: [...lintFiles].sort(),
    unitTests: runFullUnit ? graph.allUnit : [...unitSet].sort(),
    contractTests: runFullContract ? graph.allContract : [...contractSet].sort(),
    integrationTests: runFullIntegration ? graph.allIntegration : [...integrationSet].sort(),
    infra,
    browserSpecs: runFullBrowser ? graph.allBrowser : [...browserSet].sort(),
    runFullUnit,
    runFullContract,
    runFullIntegration,
    runFullBrowser,
  };
}

function fullPlan(
  graph: ReturnType<typeof buildReverseGraph>,
  changedFiles: string[],
  reasons: string[],
): AffectedPlan {
  return {
    changedFiles,
    confidence: 'full',
    reasons: [...new Set(reasons)],
    needsBuildServer: true,
    needsBuildWeb: true,
    needsBuildSample: true,
    needsBuildDemo: true,
    needsTypecheckServer: true,
    needsTypecheckWeb: true,
    lintMode: 'full',
    lintFiles: [],
    unitTests: graph.allUnit,
    contractTests: graph.allContract,
    integrationTests: graph.allIntegration,
    infra: true,
    browserSpecs: graph.allBrowser,
    runFullUnit: true,
    runFullContract: true,
    runFullIntegration: true,
    runFullBrowser: true,
  };
}

function main(): void {
  const args = process.argv.slice(2);
  const filesIdx = args.indexOf('--files');
  const baseIdx = args.indexOf('--base');
  const json = args.includes('--json');
  const files = filesIdx >= 0 && args[filesIdx + 1] ? args[filesIdx + 1]!.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
  const baseRef = baseIdx >= 0 ? args[baseIdx + 1] : undefined;
  const plan = analyzeAffected({ files, baseRef });
  if (json) {
    console.log(JSON.stringify(plan, null, 2));
    return;
  }
  console.log(`Affected analysis (${plan.confidence}): ${plan.changedFiles.length} changed file(s)`);
  if (plan.reasons.length > 0) console.log(`Reasons: ${plan.reasons.join('; ')}`);
  console.log(
    `Selected: unit=${plan.unitTests.length}${plan.runFullUnit ? '(all)' : ''}, contract=${plan.contractTests.length}${plan.runFullContract ? '(all)' : ''}, integration=${plan.integrationTests.length}${plan.runFullIntegration ? '(all)' : ''}, infra=${plan.infra}, browser=${plan.browserSpecs.length}${plan.runFullBrowser ? '(all)' : ''}`,
  );
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) main();
