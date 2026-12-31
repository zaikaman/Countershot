// Bundle against the application adapter. Run only inside the authorized demo Sprite.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inventory, demoGateways } from '../dist/server/demo/gateway.js';
import { project } from '../dist/server/media/projection.js';

const root = path.join(os.homedir(), '.countershot-demo');
const config = path.join(root, 'providers.json');
const journal = path.join(root, 'sound-probe.json');
function check(ok) {
  if (!ok) throw Error('Check failed');
}
async function run() {
  const settings = JSON.parse(fs.readFileSync(config, 'utf8'));
  const { bindings } = await inventory();
  check(settings.stopAt > Date.now() && settings.boxGateway === bindings.boxGateway);
  for (const key of ['pineconeGateway', 'pineconeHost'])
    check(!settings[key] || settings[key] === bindings[key]);
  const { index } = demoGateways(bindings);
  await index.verify();
  console.log('Verified isolation and hybrid query');
  const existing = fs.existsSync(journal);
  const { ns, id, binding } = existing
    ? JSON.parse(fs.readFileSync(journal, 'utf8'))
    : { ns: randomUUID(), id: randomUUID(), binding: index.binding };
  check(binding === index.binding);
  if (existing) {
    await index.remove(ns, [id]);
    await index.checkInventory(ns, []);
    fs.unlinkSync(journal);
    console.log('Recovered previous disposable document');
    return;
  }
  const q = project(
    [
      { hash: 0x081003, tMs: 0 },
      { hash: 0x101003, tMs: 12 },
    ],
    0,
    200,
  );
  const docs = [{ _id: id, scope: ns, feature: q.projectionVersion, dense: q.dense, sparse: q.sparse }];
  await index.checkInventory(ns, []);
  fs.writeFileSync(journal, JSON.stringify({ ns, id, binding }), { flag: 'wx', mode: 0o600 });
  try {
    const seq = await index.upsert(ns, docs);
    console.log('Disposable sound pattern accepted');
    await index.visible(ns, docs, seq);
    for (const type of ['dense', 'sparse', 'fused']) {
      check((await index.search(ns, q, 20, type, seq)).join() === id);
      console.log('Verified retrieval', type);
    }
    check(!(await index.fetch(randomUUID(), [id])).size);
    await index.checkInventory(ns, [id]);
    console.log('Verified namespace separation');
  } finally {
    await index.remove(ns, [id]);
    await index.checkInventory(ns, []);
    fs.unlinkSync(journal);
    console.log('Verified removal');
  }
  const temp = config + '.' + randomUUID();
  fs.writeFileSync(temp, JSON.stringify({ ...settings, ...bindings }), { flag: 'wx', mode: 0o600 });
  fs.renameSync(temp, config);
  console.log('Pinned demo-only data plane');
}
run().catch((e) => {
  console.error(
    'Probe interrupted',
    e.name,
    e.stack
      ?.split('\n')
      .slice(1, 4)
      .map((s) => s.match(/:\d+:\d+/)?.[0]),
  );
  process.exitCode = 1;
});
