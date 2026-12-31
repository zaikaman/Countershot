import process from 'node:process';
import console from 'node:console';
import { probeDemo } from '../dist/server/demo/host.js';

try {
  const ready = await probeDemo(process.env.COUNTERSHOT_DEMO_URL, process.env.COUNTERSHOT_DEMO_SHA256);
  console.log(ready ? 'Verified demo accepting visits' : 'Verified demo unavailable for new visits');
  process.exitCode = ready ? 0 : 2;
} catch {
  console.error('Check demo connectivity, release and worker health');
  process.exitCode = 1;
}
