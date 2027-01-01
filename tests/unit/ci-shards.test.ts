import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

interface BrowserUnit {
  key: string;
  weight: number;
  count: number;
  titles: string[];
}

interface Shard<T> {
  total: number;
  items: T[];
}

interface CiShardsModule {
  BROWSER_WEIGHTS: Record<string, number>;
  collectBrowserUnits: (report: unknown, weights?: Record<string, number>) => BrowserUnit[];
  partitionLpt: <T extends { key: string; weight: number }>(
    items: T[],
    shardCount: number,
    options?: { isolateAbove?: number },
  ) => Shard<T>[];
}

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const { BROWSER_WEIGHTS, collectBrowserUnits, partitionLpt } = (await import(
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
