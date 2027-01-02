import fs from 'node:fs';
import { landingAsset } from '../../shared/landing-media.js';
import path from 'node:path';
import { createHash } from 'node:crypto';

const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

// The operator pins the packaging receipt separately from the extracted archive.
// Verify every packaged file and reject unexpected publicly served files.
export function verifyDemoPackage(root: string, expected: string) {
  const failed = () => {
    throw Error('Demo package verification failed');
  };
  const read = (name: string) => {
    const file = path.join(root, name);
    if (!fs.lstatSync(file).isFile() || fs.realpathSync(file) !== file) failed();
    return fs.readFileSync(file);
  };
  const receipt = read('dist/demo-manifest.json');
  if (!/^[a-f0-9]{64}$/.test(expected) || hash(receipt) !== expected) failed();
  const files = JSON.parse(receipt.toString('utf8')) as Record<string, string>;
  for (const name of [
    'dist/web-demo/version.json',
    'dist/web-demo/index.html',
    'dist/server/demo/service.js',
    'infra/demo-agent.mjs',
    'infra/demo-agent-ui.mjs',
    'fixtures/party/manifest.json',
    'fixtures/reveal/manifest.json',
  ])
    if (!Object.hasOwn(files, name)) failed();
  for (const [name, digest] of Object.entries(files)) {
    if (
      !/^(?:(?:dist|fixtures|infra)\/[\w./-]+|package\.json|scripts\/memory-models\.py)$/.test(name) ||
      name.split('/').some((part) => !part || part === '.' || part === '..') ||
      hash(read(name)) !== digest
    )
      failed();
  }
  const web = path.join(root, 'dist/web-demo');
  for (const file of fs.readdirSync(web, { recursive: true, withFileTypes: true })) {
    if (file.isDirectory()) continue;
    const name = path.relative(root, path.join(file.parentPath, file.name)).split(path.sep).join('/');
    if (!file.isFile() || !Object.hasOwn(files, name)) failed();
  }
  // The visitor also serves public landing media from the account build. An extra file
  // with a matching prefix must never shadow a signed asset.
  const assets = path.join(root, 'dist/web/assets');
  if (fs.existsSync(assets)) {
    const seen = new Set<string>();
    for (const name of fs.readdirSync(assets)) {
      const url = landingAsset(name);
      if (!url) continue;
      if (seen.has(url) || !Object.hasOwn(files, 'dist/web/assets/' + name)) failed();
      seen.add(url);
    }
  }
  const version = JSON.parse(read('dist/web-demo/version.json').toString('utf8'));
  if (version.role !== 'demo' || !/^[a-f0-9]{64}$/.test(version.artifact)) failed();
  return expected;
}

export function demoWatchdog(verify: () => string, now = Date.now) {
  const release = verify();
  let verified = now();
  let worker = verified;
  let fault = false;
  return {
    heartbeat() {
      worker = now();
    },
    inspect() {
      const current = now();
      if (current < verified || current < worker) fault = true;
      if (!fault && current - verified >= 60000) {
        try {
          if (verify() !== release) throw Error('Release changed');
          verified = now();
        } catch {
          fault = true;
        }
      }
      return {
        release,
        intact: !fault,
        responsive: !fault && current - worker < 120000,
      };
    },
  };
}
