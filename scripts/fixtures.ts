import { canonicalizePath, isInsideOrEqual } from '../server/config.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
function findRepoRoot(startDir: string): string {
  let cur = path.resolve(startDir);
  while (true) {
    if (fs.existsSync(path.join(cur, 'package.json'))) return cur;
    const parent = path.dirname(cur);
    if (parent === cur) return path.resolve(startDir);
    cur = parent;
  }
}
const repoRoot = findRepoRoot(scriptDir);

export interface ClearedFixtureEntry {
  alias: string;
  label: string;
  permissionClass: 'publication';
  orientation: 'landscape' | 'portrait';
  durationMs: number;
  sha256: string;
  captionFile?: string;
}

export interface ClearedManifest {
  schemaVersion: 1;
  status: 'pending_cleared_footage' | 'ready';
  generatedAt: string;
  syntheticMarkers: Array<{
    alias: string;
    purpose: 'timing_positive' | 'timing_negative' | 'trim_boundary';
    durationMs: number;
    markerMs: number[];
  }>;
  items: ClearedFixtureEntry[];
}

export interface PrepareFixturesOptions {
  dataRoot: string;
  clearedInputDir?: string | undefined;
  clearedManifestOut?: string | undefined;
  privateManifestOut?: string | undefined;
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

function assertSafeDataRoot(rawRoot: string): string {
  if (!rawRoot || !rawRoot.trim()) {
    throw new Error('COUNTERSHOT_DATA_ROOT (or --root) is required.');
  }
  const resolved = canonicalizePath(rawRoot);
  const realRepo = fs.realpathSync(repoRoot);
  if (isInsideOrEqual(resolved, realRepo) || isInsideOrEqual(realRepo, resolved)) {
    throw new Error(`Refusing data root nested inside or overlapping repository checkout: ${resolved}`);
  }
  if (fs.existsSync(resolved)) {
    const existing = fs.readdirSync(resolved);
    if (existing.length > 0) {
      throw new Error(`Refusing to overwrite non-empty data root: ${resolved}`);
    }
  }
  return resolved;
}

function parseArg(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx >= 0 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

export function prepareFixtures(options: PrepareFixturesOptions): {
  dataRoot: string;
  subdirs: string[];
  clearedManifestPath: string;
  itemCount: number;
} {
  const dataRoot = assertSafeDataRoot(options.dataRoot);
  const subdirs = ['a', 'b', 'c', 'sample', 'private'];
  const clearedManifestPath =
    options.clearedManifestOut ?? path.join(repoRoot, 'fixtures', 'cleared', 'manifest.json');

  const privateManifestPath = canonicalizePath(options.privateManifestOut ?? path.join(dataRoot, 'private', 'evaluation-template.json'));
  if (isInsideOrEqual(privateManifestPath, fs.realpathSync(repoRoot)) || fs.existsSync(privateManifestPath)) {
    throw new Error('Private manifest must use a new path outside the repository.');
  }
  if (options.clearedInputDir && !fs.existsSync(path.join(options.clearedInputDir, 'sources.json'))) {
    throw new Error('The selected cleared input directory must contain sources.json.');
  }
  const items: ClearedFixtureEntry[] = [];
  if (options.clearedInputDir && fs.existsSync(options.clearedInputDir)) {
    const manifestIn = path.join(options.clearedInputDir, 'sources.json');
    if (fs.existsSync(manifestIn)) {
      const raw = JSON.parse(fs.readFileSync(manifestIn, 'utf8')) as {
        items?: Array<Record<string, unknown>>;
      };
      if (!Array.isArray(raw.items) || !raw.items.length) throw new Error('No cleared sources found.');
      const sourceRoot = fs.realpathSync(options.clearedInputDir);
      for (const entry of raw.items) {
        if (typeof entry.alias !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(entry.alias) ||
            items.some(item => item.alias === entry.alias)) {
          throw new Error('Each cleared recording must have a unique, public-safe alias.');
        }
        if (entry.orientation !== 'portrait' && entry.orientation !== 'landscape') {
          throw new Error('Specify portrait or landscape for every cleared source.');
        }
        if (entry.permissionClass !== 'publication') {
          throw new Error(`Fixture ${String(entry.alias)} lacks publication permissionClass.`);
        }
        const fileName = String(entry.file ?? '');
        const fullFile = path.join(options.clearedInputDir, fileName);
        if (!fileName || !fs.existsSync(fullFile) || !isInsideOrEqual(fs.realpathSync(fullFile), sourceRoot)) {
          throw new Error(`Missing cleared fixture file: ${fileName}`);
        }
        const actualHash = sha256File(fullFile);
        if (entry.sha256 !== actualHash) {
          throw new Error(`Checksum mismatch for fixture ${String(entry.alias)}.`);
        }
        const durationMs = Number(entry.durationMs);
        if (!Number.isSafeInteger(durationMs) || durationMs <= 0) {
          throw new Error(`Invalid durationMs for fixture ${String(entry.alias)}.`);
        }
        const orientation = entry.orientation === 'portrait' ? 'portrait' : 'landscape';
        const captionFile = typeof entry.captionFile === 'string' ? entry.captionFile : undefined;
        if (captionFile && (!/^[a-zA-Z0-9_.-]+$/.test(captionFile) ||
            !fs.existsSync(path.join(sourceRoot, captionFile)) ||
            !isInsideOrEqual(fs.realpathSync(path.join(sourceRoot, captionFile)), sourceRoot) ||
            !fs.statSync(path.join(sourceRoot, captionFile)).isFile())) {
          throw new Error(`Missing caption file for fixture ${String(entry.alias)}: ${captionFile}`);
        }
        items.push({
          alias: String(entry.alias),
          label: String(entry.label ?? entry.alias),
          permissionClass: 'publication',
          orientation,
          durationMs,
          sha256: actualHash,
          ...(captionFile ? { captionFile } : {}),
        });
      }
    }
  }

  // Create root and role directories atomically; leave pre-existing initialized roots untouched (checked above).
  const createdDirs: string[] = [];
  try {
    fs.mkdirSync(dataRoot, { recursive: true });
    for (const sub of subdirs) {
      const full = path.join(dataRoot, sub);
      fs.mkdirSync(full, { recursive: false });
      createdDirs.push(full);
    }

    const manifest: ClearedManifest = {
      schemaVersion: 1,
      status: items.length > 0 ? 'ready' : 'pending_cleared_footage',
      generatedAt: new Date().toISOString(),
      syntheticMarkers: [
        { alias: 'synth-positive-pos-lag', purpose: 'timing_positive', durationMs: 12_000, markerMs: [1500, 3200, 6400] },
        { alias: 'synth-negative-unrelated', purpose: 'timing_negative', durationMs: 10_000, markerMs: [2000, 7000] },
        { alias: 'synth-trim-boundary', purpose: 'trim_boundary', durationMs: 10_000, markerMs: [1900, 2000, 8000, 8100] },
      ],
      items,
    };

    fs.writeFileSync(privateManifestPath,
      `${JSON.stringify({ schemaVersion: 1, warning: 'Keep truth labels outside Git.', pairs: [] }, null, 2)}\n`,
      { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    fs.mkdirSync(path.dirname(clearedManifestPath), { recursive: true });
    if (options.clearedInputDir || !fs.existsSync(clearedManifestPath)) {
      fs.writeFileSync(clearedManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    }
  } catch (err) {
    for (const dir of createdDirs.reverse()) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    throw err;
  }

  return { dataRoot, subdirs, clearedManifestPath, itemCount: items.length };
}

function isDirectCli(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (isDirectCli()) {
  const args = process.argv.slice(2);
  const dataRoot = parseArg(args, '--root') ?? process.env.COUNTERSHOT_DATA_ROOT ?? '';
  const clearedInputDir = parseArg(args, '--cleared-dir');
  const clearedManifestOut = parseArg(args, '--manifest-out');
  const result = prepareFixtures({ dataRoot, clearedInputDir, clearedManifestOut });
  console.log(
    JSON.stringify({
      ok: true,
      dataRoot: result.dataRoot,
      subdirs: result.subdirs,
      clearedManifestPath: result.clearedManifestPath,
      itemCount: result.itemCount,
    }),
  );
}
