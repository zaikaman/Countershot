import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { localModels, validateMemoryQuery } from '../memory.js';

function check(ok: unknown): asserts ok {
  if (!ok) throw Error('The demo search installation is incomplete');
}

// Walk the actual installation without following links. A listed Python module
// is insufficient if an extra module can shadow it on the import path.
export function verifyQueryFiles(root: string, expected: Record<string, string>) {
  check(fs.lstatSync(root).isDirectory() && fs.realpathSync(root) === root);
  const remaining = new Map(Object.entries(expected));
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(file);
        continue;
      }
      const name = path.relative(root, file).split(path.sep).join('/');
      const digest = remaining.get(name);
      check(digest && remaining.delete(name));
      if (entry.isSymbolicLink()) {
        check(digest === 'link:' + fs.readlinkSync(file) && fs.realpathSync(file).startsWith(root + path.sep));
        continue;
      }
      check(entry.isFile());
      const hash = createHash('sha256');
      const fd = fs.openSync(file, 'r');
      try {
        for (;;) {
          const count = fs.readSync(fd, buffer, 0, buffer.length, null);
          if (!count) break;
          hash.update(buffer.subarray(0, count));
        }
      } finally {
        fs.closeSync(fd);
      }
      check(hash.digest('hex') === digest);
    }
  }
  walk(root);
  check(remaining.size === 0);
}

// Called once after the app package has been verified, before provider
// discovery. Never use an operator's ambient Python or private model path.
export async function startDemoQuery(expected: string) {
  const receipt = fs.readFileSync('dist/demo-manifest.json');
  check(createHash('sha256').update(receipt).digest('hex') === expected);
  const files: Record<string, string> = JSON.parse(receipt.toString('utf8'));
  const name = 'dist/linux/query-files.json';
  delete process.env.COUNTERSHOT_MEMORY_PYTHON;
  delete process.env.COUNTERSHOT_MEMORY_MODELS;
  check(Object.hasOwn(files, name));
  const runtime = fs.readFileSync(name);
  check(createHash('sha256').update(runtime).digest('hex') === files[name]);
  check(Object.hasOwn(files, 'scripts/memory-models.py'));
  check(Object.keys(files).filter(f => /^dist\/prepared-memory\/[a-f0-9]{64}\.json$/.test(f)).length === 3);
  const root = path.resolve('query');
  const installed = JSON.parse(runtime.toString('utf8'));
  verifyQueryFiles(root, installed);
  process.env.COUNTERSHOT_MEMORY_MODELS = path.join(root, 'models');
  process.env.COUNTERSHOT_MEMORY_PYTHON = path.join(root, 'python/bin/python3.12');
  const run = localModels();
  check(run);
  const question = 'someone at a table';
  const result = await run({ question, visual: true }, AbortSignal.timeout(20000));
  validateMemoryQuery(result, question, true);
  return true;
}
