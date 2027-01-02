import { startStorage, stopStorage } from '../server/store/cloud.js';
import path from 'node:path';
import os from 'node:os';
import { createWorkspaces } from '../server/workspaces.js';
import { readInventory } from '../server/personal-agent/dedicated.js';
import { readPool } from '../server/personal-agent/enrollment.js';
import { readPilot } from '../server/personal-agent/bindings.js';
import { closeDefaultAnalysisWorkerPool } from '../server/media/analysis-worker.js';
import { guestMail } from '../server/guest-mail.js';
import { ownerBoxConfig } from '../server/integrations/owner-box-auth.js';
import { hostedPlanner } from '../server/agent/hosted.js';
import { partnerConfig } from '../server/integrations/partners.js';
const port = Number(process.env.PORT ?? 4100);
const origin = process.env.COUNTERSHOT_ORIGIN ?? 'http://127.0.0.1:' + port;
const root = process.env.COUNTERSHOT_WORKSPACES ?? path.join(os.homedir(), '.countershot', 'workspaces');
const hosted = origin.startsWith('https://');
if (process.env.NODE_ENV === 'production' && (!hosted || !process.env.COUNTERSHOT_WORKSPACES))
  throw Error('Hosted Countershot requires an HTTPS origin and a dedicated storage path.');
process.umask(0o077);
// A hosted account must never run a media worker with unrestricted networking.
if (hosted && (process.env.COUNTERSHOT_MEMORY_MODELS || process.env.COUNTERSHOT_OWNER_SEARCH)) {
  if (process.env.COUNTERSHOT_OWNER_SEARCH !== 'isolated' ||
      process.env.COUNTERSHOT_MEMORY_PYTHON !== '/usr/local/bin/python3.12' ||
      process.env.COUNTERSHOT_MEMORY_MODELS !== '/opt/countershot/models' ||
      process.platform !== 'linux')
    throw Error('Hosted word search requires the isolated account worker.');
}
const partners = partnerConfig(process.env, origin);
const ownerPilot = readPilot(process.env.COUNTERSHOT_OWNER_PILOT);
delete process.env.COUNTERSHOT_OWNER_PILOT;
const discoveryPool = readPool(process.env.COUNTERSHOT_DISCOVERY_SPRITES);
delete process.env.COUNTERSHOT_DISCOVERY_SPRITES;
const inventory = readInventory(process.env.COUNTERSHOT_PERSONAL_SPRITES);
delete process.env.COUNTERSHOT_PERSONAL_SPRITES;
if (inventory && discoveryPool) throw Error('Choose one discovery configuration.');
if ((inventory || discoveryPool) && (ownerPilot || origin !== 'https://countershot.fly.dev' ||
    process.env.COUNTERSHOT_STORAGE !== 'managed' || process.env.CS_IMPORT_ONCE ||
    process.env.COUNTERSHOT_WAKE_INTERVAL !== '900'))
  throw Error('Discovery Sprites require the managed coordinator and schedule.');
if (ownerPilot && (origin !== 'https://countershot.fly.dev' ||
    process.env.COUNTERSHOT_STORAGE !== 'managed' || process.env.CS_IMPORT_ONCE ||
    process.env.COUNTERSHOT_WAKE_INTERVAL !== '900'))
  throw Error('Owner pilot requires the existing managed coordinator and schedule.');
delete process.env.DEEPGRAM_API_KEY;
delete process.env.DEEPGRAM_SPRITE_TOKEN;
delete process.env.DEEPGRAM_SIGNING_KEY;
delete process.env.WORKOS_API_KEY;
const wakeToken = process.env.COUNTERSHOT_WAKE_TOKEN;
delete process.env.COUNTERSHOT_WAKE_TOKEN;
if (process.env.COUNTERSHOT_WAKE_INTERVAL && (process.env.COUNTERSHOT_WAKE_INTERVAL !== '900' || !wakeToken))
  throw Error('Configure the separate 15-minute scheduler credential.');
const planner = hostedPlanner(process.env.COUNTERSHOT_PLANNER_URL, process.env.COUNTERSHOT_PLANNER_TOKEN);
delete process.env.COUNTERSHOT_PLANNER_TOKEN;
delete process.env.AI_API_KEY;
const box = ownerBoxConfig(process.env);
const mail = guestMail(process.env);
delete process.env.COUNTERSHOT_SMTP_PASSWORD;
delete process.env.COUNTERSHOT_BOX_CLIENT_SECRET;
delete process.env.COUNTERSHOT_BOX_EXPORT_CLIENT_SECRET;
delete process.env.COUNTERSHOT_BOX_ENCRYPTION_KEY;
await startStorage(root, process.env);
// An outage must not strand previously planned wishes or block playback.
await planner.verify().catch(() => console.error('Planner readiness unavailable. New plans require a verified response.'));
const service = createWorkspaces(
  root,
  origin,
  process.env.COUNTERSHOT_REGISTRATION === 'public'
    ? { publicRegistration: true }
    : process.env.COUNTERSHOT_SETUP_SHA256,
  mail,
  box,
  planner.setup,
  process.env.COUNTERSHOT_DEMO_URL,
  hosted && process.env.COUNTERSHOT_DEMO_URL ? process.env.COUNTERSHOT_DEMO_SHA256 : undefined,
  wakeToken,
  partners,
  ownerPilot,
  inventory ?? discoveryPool,
);
const server = service.app.listen(port, hosted ? '0.0.0.0' : '127.0.0.1', () =>
  console.log('Countershot is ready at ' + origin),
);
server.headersTimeout = 15000;
server.requestTimeout = 180000;
function close() {
  server.close(() => void service.stop().finally(closeDefaultAnalysisWorkerPool).finally(stopStorage));
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
