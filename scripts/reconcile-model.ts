import fs from 'node:fs';
import { loadRoleConfig } from '../server/config.js';
import { openRoleDatabase } from '../server/store/database.js';
import { reconcileDecision } from '../server/store/decisions.js';

const cfg = loadRoleConfig(process.env);
if (cfg.role !== 'a') throw Error('Run only on the requester service.');
const store = openRoleDatabase({ dbPath: cfg.dbPath, role: 'a' });
try {
  const [id, result, path] = process.argv.slice(2);
  if (!id) console.log(store.db.prepare("SELECT id,created_at FROM model_decisions WHERE outcome='unknown'").all());
  else {
    if (!result || !path || !fs.statSync(path).isFile() || fs.statSync(path).size > 65536)
      throw Error('Expected decision ID, charged or not_charged, and a local provider receipt.');
    reconcileDecision(store.db, id, result, fs.readFileSync(path, 'utf8'));
    console.log('Payment status recorded. This decision cannot be replayed.');
  }
} finally {
  store.close();
}
