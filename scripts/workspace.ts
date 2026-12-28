import path from 'node:path';
import os from 'node:os';
import { createWorkspaces } from '../server/workspaces.js';
const port = Number(process.env.PORT ?? 4100);
const origin = process.env.COUNTERSHOT_ORIGIN ?? 'http://127.0.0.1:' + port;
const root = process.env.COUNTERSHOT_WORKSPACES ?? path.join(os.homedir(), '.countershot', 'workspaces');
const hosted = origin.startsWith('https://');
if (process.env.NODE_ENV === 'production' && (!hosted || !process.env.COUNTERSHOT_WORKSPACES))
  throw Error('Hosted Countershot requires an HTTPS origin and a dedicated storage path.');
process.umask(0o077);
const service = createWorkspaces(
  root,
  origin,
  process.env.COUNTERSHOT_REGISTRATION === 'public'
    ? { publicRegistration: true }
    : process.env.COUNTERSHOT_SETUP_SHA256,
);
const server = service.app.listen(port, hosted ? '0.0.0.0' : '127.0.0.1', () =>
  console.log('Countershot is ready at ' + origin),
);
server.headersTimeout = 15000;
server.requestTimeout = 180000;
function close() {
  server.close(() => void service.stop());
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
