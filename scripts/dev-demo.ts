import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { demoApplication } from '../server/demo/service.js';
import { testFolder } from '../tests/support/demo-box.js';
import { fakeIndex } from '../tests/support/pinecone.js';
import { localPlanner } from './dev-planner.js';

// Use the visitor app and real media checks, with disposable local providers.
// A different hostname keeps account cookies off the visitor requests.
export async function startDevDemo(baseRoot: string, accountOrigin: string, capacity = 3) {
  const server = createServer();
  const root = mkdtempSync(path.join(baseRoot, 'visitor-'));
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Missing local visitor address.');
    const origin = 'http://localhost:' + address.port;
    const boxes = Array.from({ length: capacity }, (_, i) => {
      const folder = testFolder(String(321 + i));
      folder.flags.deletion = true;
      return folder.box;
    });
    // The service lives with the launcher. Individual visits retain their normal expiry.
    const demo = await demoApplication(
      root, origin, { boxes, index: fakeIndex().index }, Number.MAX_SAFE_INTEGER,
      Date.now, undefined, localPlanner, undefined, undefined, accountOrigin,
    );
    server.on('request', demo.app);
    return {
      origin,
      async stop() {
        server.close();
        server.closeAllConnections();
        await demo.stop();
        rmSync(root, { recursive: true, force: true, maxRetries: 3 });
      },
    };
  } catch (error) {
    server.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    throw error;
  }
}
