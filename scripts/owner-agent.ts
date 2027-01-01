import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { wake } from '../server/personal-agent/worker.js';

// One fixed invocation per automation. No arguments, network listener or inherited service configuration.
const dir = path.dirname(fileURLToPath(import.meta.url));
try {
  if (process.argv.length !== 2) throw Error();
  const id = JSON.parse(fs.readFileSync(path.join(dir, 'identity.json'), 'utf8'));
  await wake(dir, id);
  if (Date.now() >= id.expires) fs.rmSync(path.join(dir, 'identity.json'), { force: true });
} catch {
  console.error('Owner check deferred.');
  process.exitCode = 1;
}
