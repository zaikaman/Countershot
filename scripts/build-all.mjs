import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import console from 'node:console';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');
const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
const viteBin = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const eslintBin = path.join(repoRoot, 'node_modules', 'eslint', 'bin', 'eslint.js');

const DEFAULT_TARGETS = ['server', 'web', 'web:sample', 'web:demo', 'sample'];
const VALID_TARGETS = new Set(DEFAULT_TARGETS);

function runNode(label, args) {
  const start = performance.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const out = [];
    const err = [];
    child.stdout.on('data', (chunk) => out.push(chunk));
    child.stderr.on('data', (chunk) => err.push(chunk));
    child.on('error', (error) => {
      resolve({
        label,
        code: 1,
        elapsedMs: performance.now() - start,
        output: `${Buffer.concat(out).toString('utf8')}${Buffer.concat(err).toString('utf8')}\n${error.message}`,
      });
    });
    child.on('close', (code) => {
      resolve({
        label,
        code: code ?? 1,
        elapsedMs: performance.now() - start,
        output: `${Buffer.concat(out).toString('utf8')}${Buffer.concat(err).toString('utf8')}`,
      });
    });
  });
}

async function runBuildServer() {
  const start = performance.now();
  const compiled = await runNode('tsc:server', [tscBin, '-p', 'tsconfig.server.json']);
  if (compiled.code !== 0) return { ...compiled, label: 'build:server' };
  const assets = await runNode('copy-assets', ['dist/scripts/run-tests.js', '--copy-assets']);
  return {
    label: 'build:server',
    code: assets.code,
    elapsedMs: performance.now() - start,
    output: compiled.output + assets.output,
  };
}

function createTask(target) {
  if (target === 'server') return runBuildServer();
  if (target === 'web') return runNode('build:web', [viteBin, 'build', '--config', 'web/vite.config.ts']);
  if (target === 'web:sample') {
    return runNode('build:web:sample', [viteBin, 'build', '--config', 'web/vite.config.ts', '--mode', 'sample']);
  }
  if (target === 'web:demo') {
    return runNode('build:web:demo', [viteBin, 'build', '--config', 'web/vite.config.ts', '--mode', 'demo']);
  }
  throw new Error(`Unexpected parallel target: ${target}`);
}

async function main() {
  const args = process.argv.slice(2);
  let withTypecheckWeb = false;
  let lintCache;
  let withLint = false;
  const targets = [];

  for (const arg of args) {
    if (arg === '--with-typecheck-web') withTypecheckWeb = true;
    else if (arg === '--with-lint') withLint = true;
    else if (arg.startsWith('--with-lint-cache=')) {
      withLint = true;
      lintCache = arg.slice('--with-lint-cache='.length);
    } else if (VALID_TARGETS.has(arg)) {
      targets.push(arg);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  const chosen = targets.length > 0 ? [...new Set(targets)] : DEFAULT_TARGETS;
  const needSample = chosen.includes('sample');
  const firstWaveTargets = chosen.filter((t) => t !== 'sample');
  const tasks = firstWaveTargets.map(createTask);

  if (withTypecheckWeb) {
    tasks.push(runNode('typecheck:web', [tscBin, '-p', 'tsconfig.web.json', '--noEmit']));
  }
  if (withLint) {
    const lintArgs = [eslintBin];
    if (lintCache) {
      fs.mkdirSync(path.dirname(lintCache), { recursive: true });
      lintArgs.push('--cache', '--cache-strategy', 'content', '--cache-location', lintCache);
    }
    lintArgs.push('.');
    tasks.push(runNode('lint', lintArgs));
  }

  const wallStart = performance.now();
  const results = await Promise.all(tasks);
  let failed = false;
  for (const r of results) {
    const tag = r.code === 0 ? 'PASS' : 'FAIL';
    console.log(`[${tag}] ${r.label} (${(r.elapsedMs / 1000).toFixed(2)}s)`);
    if (r.code !== 0) {
      failed = true;
      if (r.output.trim()) process.stderr.write(`${r.output.trim()}\n`);
    }
  }

  if (!failed && needSample) {
    const sampleRes = await runNode('build:sample', ['scripts/build-sample.mjs']);
    const tag = sampleRes.code === 0 ? 'PASS' : 'FAIL';
    console.log(`[${tag}] ${sampleRes.label} (${(sampleRes.elapsedMs / 1000).toFixed(2)}s)`);
    if (sampleRes.code !== 0) {
      failed = true;
      if (sampleRes.output.trim()) process.stderr.write(`${sampleRes.output.trim()}\n`);
    }
  }

  console.log(`Parallel build wave finished in ${((performance.now() - wallStart) / 1000).toFixed(2)}s.`);
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
