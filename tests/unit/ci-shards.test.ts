import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

interface BrowserUnit {
  key: string;
  weight: number;
  count: number;
  titles: string[];
  cases: string[];
}

interface Shard<T> {
  total: number;
  items: T[];
}

interface CiShardsModule {
  BROWSER_WEIGHTS: Record<string, number>;
  collectBrowserUnits: (report: unknown, weights?: Record<string, number>) => BrowserUnit[];
  assertBrowserCoverage: (planned: string[], report: unknown) => void;
  partitionLpt: <T extends { key: string; weight: number }>(
    items: T[],
    shardCount: number,
    options?: { isolateAbove?: number },
  ) => Shard<T>[];
}

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const { BROWSER_WEIGHTS, collectBrowserUnits, partitionLpt, assertBrowserCoverage } = (await import(
  pathToFileURL(path.join(repoRoot, 'scripts', 'ci-shards.mjs')).href
)) as CiShardsModule;

test('partitionLpt assigns every item once with balanced load across shards', () => {
  const items = [
    { key: 'a', weight: 72 },
    { key: 'b', weight: 46.6 },
    { key: 'c', weight: 46 },
    { key: 'd', weight: 42.8 },
    { key: 'e', weight: 37.6 },
    { key: 'f', weight: 35.1 },
    { key: 'g', weight: 34.2 },
    { key: 'h', weight: 33.2 },
    { key: 'i', weight: 29.3 },
    { key: 'j', weight: 23.6 },
    { key: 'k', weight: 23 },
    { key: 'l', weight: 23 },
  ];
  const shards = partitionLpt(items, 4) as Shard<{ key: string; weight: number }>[];
  assert.equal(shards.length, 4);
  const seen = shards.flatMap((s) => s.items.map((item) => item.key)).sort();
  assert.deepEqual(seen, items.map((item) => item.key).sort());
  const totals = shards.map((s) => s.total);
  assert.ok(Math.max(...totals) - Math.min(...totals) <= 25, `Skew too large: ${totals.join(', ')}`);
  assert.deepEqual(partitionLpt(items, 4), shards);
  assert.throws(() => partitionLpt(items, 0));

  const isolated = partitionLpt(items, 6, { isolateAbove: 60 }) as Shard<{ key: string; weight: number }>[];
  assert.equal(isolated[0]!.items.length, 1);
  assert.equal(isolated[0]!.items[0]!.key, 'a');
  const seenIso = isolated.flatMap((s) => s.items.map((item) => item.key)).sort();
  assert.deepEqual(seenIso, items.map((item) => item.key).sort());
});

test('collectBrowserUnits groups same-line tests atomically and matches weights by title', () => {
  const report = {
    suites: [
      {
        file: 'workspaces.spec.ts',
        specs: [
          {
            file: 'workspaces.spec.ts',
            line: 999,
            title: 'public members invite multiple friends, keep one library and choose access per video',
            tests: [{ projectName: 'laptop-chrome' }, { projectName: 'phone-chrome' }],
          },
          {
            file: 'workspaces.spec.ts',
            line: 500,
            title: 'loop case 1',
            tests: [{ projectName: 'laptop-chrome' }],
          },
          {
            file: 'workspaces.spec.ts',
            line: 500,
            title: 'loop case 2',
            tests: [{ projectName: 'laptop-chrome' }],
          },
        ],
      },
      {
        file: 'new-feature.spec.ts',
        specs: [
          {
            file: 'new-feature.spec.ts',
            line: 10,
            title: 'brand new unweighed test',
            tests: [{ projectName: 'laptop-chrome' }],
          },
        ],
      },
    ],
  };

  const units = collectBrowserUnits(report, BROWSER_WEIGHTS) as BrowserUnit[];
  assert.equal(units.length, 3);
  const moved = units.find((u) => u.key === 'tests/browser/workspaces.spec.ts:999');
  assert.ok(moved);
  assert.equal(moved.weight, 144);
  assert.equal(moved.count, 2);

  const grouped = units.find((u) => u.key === 'tests/browser/workspaces.spec.ts:500');
  assert.ok(grouped);
  assert.equal(grouped.count, 2);
  assert.equal(grouped.weight, 24);
  assert.deepEqual(grouped.titles, ['loop case 1', 'loop case 2']);

  const added = units.find((u) => u.key === 'tests/browser/new-feature.spec.ts:10');
  assert.ok(added);
  assert.equal(added.weight, 12);
});

test('T213 selection survives a transformed line number and requires both browser projects', () => {
  const report = (line: number, ...projects: string[]) => ({
    suites: [{
      file: 'keepsake.spec.ts',
      specs: [{
        line, title: 'T213 review',
        tests: projects.map(projectName => ({ projectName, results: [{ status: 'passed' }] })),
      }],
    }],
  });
  const laptop = 'laptop-chrome', phone = 'phone-chrome';
  const planned = collectBrowserUnits(report(3, laptop, phone))[0]!.cases;
  assert.deepEqual(planned, [
    '[laptop-chrome] › keepsake.spec.ts › T213 review',
    '[phone-chrome] › keepsake.spec.ts › T213 review',
  ]);
  assertBrowserCoverage(planned, report(4, phone, laptop));
  assert.throws(() => assertBrowserCoverage(planned, report(4, laptop)), /Missing.*phone-chrome.*T213/);
  assert.throws(() => assertBrowserCoverage(planned, report(4, laptop, laptop)), /Duplicate.*laptop-chrome/);
  assert.throws(() => assertBrowserCoverage(planned, report(4, laptop, 'other')), /Unexpected.*other/);
  const skipped = report(4, laptop, phone);
  skipped.suites[0]!.specs[0]!.tests[1]!.results[0]!.status = 'skipped';
  assert.throws(() => assertBrowserCoverage(planned, skipped), /did not pass.*phone-chrome/);
});

test('a missing same-line case cannot hide behind another title or suite', () => {
  const suite = (title: string, names: string[]) => ({
    title,
    specs: names.map(name => ({
      title: name, line: 12, tests: [{ projectName: 'phone', results: [{ status: 'passed' }] }],
    })),
  });
  const report = (...suites: ReturnType<typeof suite>[]) => ({ suites: [{ file: 'review.spec.ts', suites }] });
  const listed = report(suite('first', ['allow', 'deny']), suite('second', ['allow']));
  const planned = collectBrowserUnits(listed).flatMap(unit => unit.cases);
  assertBrowserCoverage(planned, listed);
  const missing = report(suite('first', ['allow']), suite('second', ['allow']));
  assert.throws(() => assertBrowserCoverage(planned, missing), /Missing.*first.*deny/);
});

test('release coverage rejects two green reports that omit the entire T213 target', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-browser-coverage-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const suite = (title: string) => ({
    file: title + '.spec.ts',
    specs: [{ title, line: 4, tests: ['laptop', 'phone'].map(projectName => ({
      projectName, results: [{ status: 'passed' }],
    })) }],
  });
  const write = (name: string, titles: string[]) => {
    fs.writeFileSync(path.join(dir, name), JSON.stringify({
      suites: titles.map(suite), stats: { expected: titles.length * 2, unexpected: 0, skipped: 0, flaky: 0 },
    }));
  };
  const check = () => spawnSync(process.execPath, [
    path.join(repoRoot, 'scripts/ci-shards.mjs'), 'check-browser', 'plan.json', 'a.json', 'b.json',
  ], { cwd: dir, encoding: 'utf8', windowsHide: true });
  write('plan.json', ['search', 'T213', 'review']);
  write('a.json', ['search']);
  write('b.json', ['review']);
  const incomplete = check();
  assert.equal(incomplete.status, 1);
  assert.match(incomplete.stderr, /Missing browser cases:.*laptop.*T213\r?\n.*phone.*T213/);
  write('b.json', ['T213', 'review']);
  assert.equal(check().status, 0);
});
