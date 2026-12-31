// Run with Node inside the private, isolated demo Sprite. No tokens or gateway IDs in logs.
// First use --inspect. Creation is opt-in, only in an empty account/project.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const root = path.join(os.homedir(), '.countershot-demo');
const config = path.join(root, 'providers.json');
const [mode, name] = process.argv.slice(2);
function check(value, message = 'Unexpected provider response') {
  if (!value) throw new Error(message);
}
async function main() {
  check(
    ['--inspect', '--prepare'].includes(mode) && ['box', 'pinecone'].includes(name),
    'Use --inspect or --prepare with box or pinecone',
  );
  const setup = mode === '--prepare';
  const result = JSON.parse(
    execFileSync('sprite-env', ['connectors', 'find', name], { encoding: 'utf8', timeout: 10000 }),
  );
  check(result.match === 'connected', 'Demo connection unavailable');
  const base = result.connector.gateway_base_url;
  check(new RegExp('^http://sprite[.]internal/v1/gateway/' + name + '/[a-zA-Z0-9_-]+$').test(base));
  const settings = fs.existsSync(config)
    ? JSON.parse(fs.readFileSync(config, 'utf8'))
    : { stopAt: Date.parse('2027-02-02T08:00:00Z') };
  check(Date.now() < settings.stopAt, 'Demo expired');
  const key = name + 'Gateway';
  check(!settings[key] || settings[key] === base, 'Gateway changed');
  settings[key] = base;
  function save() {
    if (!setup) return;
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    const tmp = config + '.' + randomUUID();
    fs.writeFileSync(tmp, JSON.stringify(settings), { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, config);
  }
  async function call(route, body) {
    const response = await fetch(base + route, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers: {
        ...(name === 'pinecone' ? { 'X-Pinecone-Api-Version': '2026-10' } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    check(response.ok, 'Gateway HTTP ' + response.status);
    return response.json();
  }
  if (name === 'box') {
    const { id } = await call('/2.0/users/me?fields=id');
    check(/^[1-9]\d+$/.test(id) && (!settings.account || settings.account === id), 'Unexpected account');
    settings.account = id;
    const listing = await call('/2.0/folders/0/items?usemarker=true&limit=100&fields=id,type,name,parent');
    check(
      Array.isArray(listing.entries) &&
        listing.entries.length <= 2 &&
        !listing.next_marker &&
        (listing.next_marker === null || (listing.limit === 100 && !('offset' in listing))),
      'Need a separate empty Box account',
    );
    const existing = listing.entries;
    const names =
      settings.inputNames ?? [randomUUID(), randomUUID()].map((uuid) => 'Countershot demo ' + uuid);
    check(
      existing.every((f) => names.includes(f.name) && f.type === 'folder' && f.parent?.id === '0'),
      'Unexpected content in Box',
    );
    settings.inputNames = names;
    console.log('Box connected. Verified dedicated folder count', existing.length);
    if (!setup) return;
    save();
    const folders = [];
    for (const title of names) {
      const entry =
        existing.find((f) => f.name === title) ??
        (await call('/2.0/folders', { name: title, parent: { id: '0' } }));
      check(entry.type === 'folder' && entry.name === title && /^[1-9]\d+$/.test(entry.id));
      folders.push(entry.id);
    }
    check(
      new Set(folders).size === 2 && (!settings.folders || settings.folders.join() === folders.join()),
      'Folder binding changed',
    );
    settings.folders = folders;
  } else {
    const data = await call('/indexes');
    const index = 'countershot-windows';
    check(
      Array.isArray(data.indexes) &&
        data.indexes.length <= 1 &&
        data.indexes.every((f) => settings.indexIntent === index && f.name === index),
      'Need a separate empty Pinecone project',
    );
    console.log('Pinecone connected. Verified demo index count', data.indexes.length);
    if (!setup) return;
    settings.indexIntent = index;
    save();
    if (!data.indexes.length) {
      await call('/indexes', {
        name: index,
        deployment: { deployment_type: 'managed', cloud: 'aws', region: 'us-east-1' },
        schema: {
          fields: {
            dense: { type: 'dense_vector', dimension: 128, metric: 'cosine' },
            sparse: { type: 'sparse_vector' },
          },
        },
      });
    }
  }
  save();
  console.log('Saved private demo binding on the Sprite. Runtime checks still required.');
}
main().catch((error) => {
  const safe = /^(Use --|Demo |Unexpected |Need a separate |Folder binding|Gateway (HTTP|changed))/.test(
    error.message,
  );
  console.error(safe ? error.message : 'Setup interrupted. Verify the connection before retrying.');
  process.exitCode = 1;
});
