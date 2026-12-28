import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { loadRoleConfig } from '../../server/config.js';
import { runWorker } from '../../server/worker.js';
import { gateway } from './follow.js';

// The parent terminates this process while it is blocked in a real gateway or peer call.
process.once('message', async ({ env, now, phase, file }) => {
  const cfg = loadRoleConfig(env);
  const db = new DatabaseSync(cfg.dbPath, { readOnly: true });
  const box = gateway();
  box.bytes = fs.readFileSync(file);
  box.version = '11';
  const wait = async () => {
    process.send!({ phase, downloads: box.downloads });
    await new Promise(() => setInterval(() => {}, 1000));
  };
  const original = box.request;
  box.request = async (url, init) => {
    const state = db.prepare("SELECT outcome FROM observations WHERE version='11'").get()?.outcome;
    if (phase === state) await wait();
    const response = await original(url, init);
    if (phase === 'transfer' && url.includes('/content?')) {
      return new Response(
        new ReadableStream({
          async start(controller) {
            controller.enqueue(new Uint8Array(box.bytes.subarray(0, 512)));
            await new Promise((resolve) => setTimeout(resolve, 50));
            await wait();
          },
        }),
      );
    }
    return response;
  };
  const real = global.fetch;
  global.fetch = async (url, init) => {
    if (phase === 'review' && String(url).endsWith('/events') && db.prepare('SELECT 1 FROM reviews').get())
      await wait();
    return real(url, init);
  };
  const result = await runWorker(cfg, 'scan', () => now, box);
  process.send!({ result, downloads: box.downloads });
  process.exit(0);
});
