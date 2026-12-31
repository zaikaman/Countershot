// A disposable process with a real account volume and an out-of-process folder fixture.
import { createWorkspaces } from '../../server/workspaces.js';
import { testPlanner } from './workspace-planner.js';
import { exportBox } from './export-box.js';
import fs from 'node:fs';
import path from 'node:path';
import { closeDefaultAnalysisWorkerPool } from '../../server/media/analysis-worker.js';

const [root, origin, advance] = process.argv.slice(2);
if (!root || !origin?.startsWith('http://127.0.0.1:') || !process.send) throw Error();
const now = Date.now;
Date.now = () => now() + Number(advance);
const box = exportBox();
box.flags.moved = true;
box.config.key = Buffer.alloc(32, 61);
for (const name of fs.readdirSync(path.join(root, 'folder')))
  box.files.set(name, fs.readFileSync(path.join(root, 'folder', name)));
const request = box.config.request;
box.config.request = async (input, init) => {
  if (
    Number(advance) === 901000 &&
    fs.existsSync(path.join(root, 'interrupt')) &&
    new URL(String(input)).pathname.endsWith('/content')
  ) {
    // Hard process loss after listing, before import. No shutdown hooks or DB edits.
    process.exit(73);
  }
  if (
    Number(advance) === 901000 &&
    fs.existsSync(path.join(root, 'outage')) &&
    new URL(String(input)).pathname.endsWith('/items')
  )
    return new Response(null, { status: 503 });
  return request(input, init);
};
const service = createWorkspaces(
  path.join(root, 'vol'),
  origin,
  undefined,
  undefined,
  box.config,
  testPlanner,
  undefined,
  undefined,
  process.env.COUNTERSHOT_WAKE_TOKEN,
);
const server = service.app.listen(0, '127.0.0.1', () => {
  const address = server.address();
  if (address && typeof address !== 'string') process.send!(address.port);
});
process.on('disconnect', async () => {
  server.closeAllConnections();
  server.close();
  await service.stop();
  await closeDefaultAnalysisWorkerPool();
});
