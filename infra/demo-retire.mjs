// Operator-only. Run offline after confirming individual Trash removals in Box.
// No remote writes, no folder recycling, no public route. A blocked trash API
// must never count as proof in the application's automatic cleanup path.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { demoGateways } from '../dist/server/demo/gateway.js';
import { requireEmptyInput } from '../dist/server/demo/inputs.js';
import { json } from '../dist/server/integrations/box.js';

function requireCheck(ok) {
  if (!ok) throw Error('Hold visit for reconciliation');
}
const digest = (parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const numeric = (s) => typeof s === 'string' && /^[1-9][0-9]{0,31}$/.test(s);
function directory(parent, part) {
  const dir = path.join(parent, part);
  requireCheck(fs.lstatSync(dir).isDirectory() && fs.realpathSync(dir) === dir);
  return dir;
}
function open(dir, name, readOnly) {
  const file = path.join(dir, name);
  requireCheck(fs.lstatSync(file).isFile());
  return new DatabaseSync(file, { readOnly });
}

const home = directory(fs.realpathSync(os.homedir()), '.countershot-demo');
const root = directory(home, 'trial');
const [mode, ...receipts] = process.argv.slice(2);
requireCheck(mode === '--confirmed-individual-trash-removal');
requireCheck(receipts.length > 0 && receipts.every(numeric) && new Set(receipts).size === receipts.length);
requireCheck(fs.readFileSync(path.join(home, 'end-test'), 'utf8').trim() === 'trial-quarantined');
const settings = JSON.parse(fs.readFileSync(path.join(home, 'providers.json'), 'utf8'));
const { box: discover, index } = demoGateways(settings);
requireCheck(settings.folders.length === 2 && settings.folders[0] !== settings.folders[1]);
const box = {
  base: settings.boxGateway,
  account: settings.account,
  folder: settings.folders[1],
  discover,
  request: fetch,
};
const binding = [box.base, box.account, box.folder];
const db = open(root, 'sessions.sqlite', false);
try {
  const rows = db.prepare('SELECT * FROM slots').all();
  const slot = rows[0];
  requireCheck(rows.length === 1 && slot.slot === 0 && slot.status === 'quarantine' && slot.attempts > 0);
  requireCheck(
    slot.binding === digest([...binding, index.binding]) && /^[a-f0-9-]{36}$/.test(slot.generation),
  );
  const visit = directory(root, 'visit-' + slot.generation);
  const b = open(directory(visit, 'b'), 'store.sqlite', true);
  try {
    const items = b.prepare('SELECT item,version,binding,state FROM arrivals').all();
    requireCheck(
      items.length === receipts.length &&
        items.every(
          (r) =>
            r.binding === digest(binding) &&
            receipts.includes(r.item) &&
            numeric(r.version) &&
            ['confirmed', 'deleting'].includes(r.state),
        ),
    );
    requireCheck(b.prepare('SELECT count(*) n FROM search_windows').get().n === 0);
    const generations = b.prepare('SELECT id,retired_at FROM search_generations').all();
    requireCheck(generations.length > 0 && generations.every((r) => r.retired_at));
    for (const row of generations) await index.checkInventory(row.id, []);
    await requireEmptyInput(box);
    for (const id of receipts) requireCheck((await json(box, 'files/' + id + '?fields=id')) === null);
    await requireEmptyInput(box);
  } finally {
    b.close();
  }
  // Retain a disabled capacity record even if the process dies during erasure.
  requireCheck(fs.existsSync(path.join(home, 'end-test')));
  requireCheck(
    db
      .prepare("UPDATE slots SET attempts=4 WHERE generation=? AND status='quarantine' AND attempts=?")
      .run(slot.generation, slot.attempts).changes === 1,
  );
  requireCheck(directory(root, 'visit-' + slot.generation) === visit);
  fs.rmSync(visit, { recursive: true, maxRetries: 2 });
  requireCheck(!fs.existsSync(visit));
  console.log('Local trial visit removed. Capacity remains quarantined.');
} finally {
  db.close();
}
