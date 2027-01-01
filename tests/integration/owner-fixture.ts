import fs from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { bindPilot, hash, type Pilot } from '../../server/personal-agent/bindings.js';

export function fixture(event: string, eventRevision: number, owners = ['ev-alex', 'ev-jo']) {
  const tokens = [randomBytes(32).toString('base64url'), randomBytes(32).toString('base64url')];
  const manifest = JSON.parse(fs.readFileSync('fixtures/cleared/manifest.json', 'utf8'));
  const recordings = (...aliases: string[]) =>
    aliases.map((alias) => manifest.items.find((v: { alias: string }) => v.alias === alias).sha256);
  const pilot: Pilot = {
    purpose: 'adult-event-landmarks-v1',
    event,
    eventRevision,
    expires: Date.now() + 3600000,
    otherCents: 100,
    reservedCents: 80,
    installations: owners.map((owner, k) => ({
      role: k ? 'contributor' : 'requester',
      owner,
      sprite: 'cs-owner-' + randomBytes(8).toString('hex'),
      operation: randomUUID(),
      verifier: hash(tokens[k]!),
      consent: hash(randomUUID()),
      generation: 1,
      revision: 1,
      state: 'reserved',
      sequence: 1,
      recordings: k ? recordings('seat-02', 'seat-01', 'room-01') : recordings('room-01'),
    })),
  };
  return { pilot, tokens };
}

export async function install(root: string, origin: string, event: string, revision: number) {
  const { pilot, tokens } = fixture(event, revision);
  // The single account writer is closed during this local operator rehearsal.
  const db = new DatabaseSync(path.join(root, 'accounts.sqlite'));
  try {
    bindPilot(db, pilot);
    for (const state of ['provisioning', 'active'] as const) {
      for (const i of pilot.installations) {
        i.state = state;
        i.sequence++;
      }
      bindPilot(db, pilot);
    }
  } finally {
    db.close();
  }
  const { artifact } = await import(pathToFileURL(path.resolve('infra/owner-sprites.mjs')).href);
  const { files } = await artifact();
  const workers = pilot.installations.map(({ role, generation }, index) => {
    const dir = path.join(root, role);
    fs.mkdirSync(dir, { mode: 0o700 });
    for (const [name, bytes] of Object.entries(files))
      fs.writeFileSync(path.join(dir, name), bytes as Buffer);
    fs.writeFileSync(
      path.join(dir, 'identity.json'),
      JSON.stringify({
        origin,
        generation,
        role,
        token: tokens[index],
        expires: pilot.expires,
      }),
      { mode: 0o600 },
    );
    return async () => {
      const child = spawn(process.execPath, ['owner.mjs'], {
        cwd: dir,
        env: {},
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '';
      for (const stream of [child.stdout, child.stderr])
        stream.on('data', (chunk) => {
          output += chunk;
        });
      const [code] = await once(child, 'close');
      if (code !== 0 || output) throw Error('Isolated check failed');
      return child.pid;
    };
  });
  return { pilot, tokens, alex: workers[0]!, jo: workers[1]! };
}
