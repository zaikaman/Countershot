import fs from 'node:fs';
import { createServer, request as post } from 'node:http';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { dispatch } from '../../server/personal-agent/dispatch.js';
import { bindPilot } from '../../server/personal-agent/bindings.js';
import { fixture } from '../integration/owner-fixture.js';
import { testPlanner } from '../support/workspace-planner.js';
import { noStoreHeaders, errorHandler } from '../../server/http/middleware.js';
import { ApiError } from '../../server/http/errors.js';
import type { RecordingVersionRecord } from '../../server/store/pairs.js';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { parseRequest, sameClaim, type Claim } from '../../server/personal-agent/protocol.js';

test('distinct installations cannot exchange leases or supply an owner', () => {
  const alex: Claim = {
    work: randomUUID(),
    generation: 1,
    role: 'requester',
    revision: 1,
    lease: randomUUID(),
    expires: Date.now() + 30000,
    scope: 'a'.repeat(64),
  };
  const jo: Claim = { ...alex, work: randomUUID(), lease: randomUUID(), role: 'contributor' };
  assert.equal(sameClaim(alex, jo), false);
  const claim = { version: 1, generation: 1, request: randomUUID() };
  assert.deepEqual(parseRequest('claim', claim), claim);
  assert.throws(() => parseRequest('claim', { ...claim, owner: 'jo' }));
  assert.throws(() => parseRequest('page', { ...alex, index: 0 }));
  assert.throws(() => parseRequest('advance', { ...jo, action: 'plan' }));
  assert.throws(() => parseRequest('advance', { ...alex, action: 'plan', provider: 'other' }));
  assert.throws(() => parseRequest('complete', { ...jo, effect: randomUUID(), batches: [] }));
  for (const field of ['generation', 'revision', 'expires', 'lease', 'scope', 'role', 'work'])
    assert.equal(sameClaim(alex, { ...alex, [field]: null }), false);
});

test('pinned host, credential, generation, browser denial, lease recovery, revocation and rate limit', async (t) => {
  const { pilot: p, tokens } = fixture(randomUUID(), 1);
  const db = new DatabaseSync(':memory:');
  const server = createServer();
  t.after(() => {
    server.close();
    db.close();
  });
  db.exec(`CREATE TABLE accounts(username TEXT PRIMARY KEY);
    CREATE TABLE credentials(username TEXT); CREATE TABLE guests(username TEXT); CREATE TABLE workos_identities(username TEXT);
    INSERT INTO accounts VALUES('ev-alex'),('ev-jo'); INSERT INTO credentials SELECT * FROM accounts;
    CREATE TABLE events(id TEXT,revision INTEGER); INSERT INTO events VALUES('${p.event}',1);
    CREATE TABLE event_members(id TEXT,event TEXT,username TEXT);
    INSERT INTO event_members SELECT username,'${p.event}',username FROM accounts;
    CREATE TABLE event_scans(event TEXT);
    CREATE TABLE model_decisions(id TEXT PRIMARY KEY,wish TEXT,revision INTEGER,decision TEXT,
      outcome TEXT,action TEXT,created_at TEXT,evidence_digest TEXT,UNIQUE(wish,revision,decision));
    CREATE TABLE event_wishes(id TEXT PRIMARY KEY,event TEXT,member TEXT,version TEXT,origin TEXT,data TEXT,
      revision INTEGER,expiry INTEGER,due INTEGER)`);
  let now = Date.now(),
    calls = 0;
  bindPilot(db, p, now);
  for (const i of p.installations) {
    i.state = 'provisioning';
    i.sequence++;
  }
  bindPilot(db, p, now);
  for (const i of p.installations) {
    i.state = 'active';
    i.sequence++;
  }
  const binding = bindPilot(db, p, now);
  db.prepare("INSERT INTO event_wishes VALUES('w',?,'ev-alex','v','wish',?,1,?,NULL)").run(
    p.event,
    JSON.stringify({planner:testPlanner.provider,startMs:6000,instantMs:10000,endMs:14000,question:'test'}),
    p.expires,
  );
  db.prepare("INSERT INTO owner_delegation(wish,stage,next,scope) VALUES('w','request',?,?)").run(
    now,
    binding.scope,
  );
  let paid=0;
  const privatePath='fixtures/cleared/room-01.mp4';
  const source = {
    privatePath,byteSize:fs.statSync(privatePath).size,
    versionId: 'v',
    isCurrent: true,
    sha256: p.installations[0]!.recordings[0],
  } as RecordingVersionRecord;
  const agent = dispatch(
    db,
    binding,
    {...testPlanner,async relay(){paid++;throw Error('ambiguous provider timeout');}},
    {
      live: () => true,
      complete: () => true,
      videos: () => [source],
      index: async () => {
        throw Error();
      },
      publish: () => assert.fail(),
    },
    () => now,
  );
  const app = express();
  app.use(noStoreHeaders);
  app.use(
    '/internal/owner-agent',
    agent.router('pilot.test', (_key, n) => {
      if (++calls > n) throw new ApiError('rate_limited', 'Slow down', 'Retry');
    }),
  );
  app.use(errorHandler);
  server.on('request', app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const claim = { request: randomUUID(), generation: 1, version: 1 };
  const call = (
    status: number,
    body: unknown = claim,
    headers: Record<string, string> = {},
    endpoint = 'claim',
  ) =>
    new Promise<string>((resolve, reject) => {
      const r = post(
        'http://127.0.0.1:' + address.port + '/internal/owner-agent/' + endpoint,
        {
          method: 'POST',
          headers: {
            host: 'pilot.test',
            authorization: 'Bearer ' + tokens[0],
            'content-type': 'application/json',
            ...headers,
          },
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          res.on('end', () => {
            try {
              assert.equal(res.statusCode, status);
              assert.match(res.headers['cache-control']!, /no-store/);
              assert.doesNotMatch(data, /ev-jo|ev-alex|privatePath|recordingId/);
              resolve(data);
            } catch (e) {
              reject(e);
            }
          });
        },
      );
      r.on('error', reject);
      r.end(JSON.stringify(body));
    });
  for (const key of [
    'origin',
    'cookie',
    'referer',
    'sec-fetch-site',
    'sec-fetch-mode',
    'host',
    'authorization',
  ])
    await call(403, claim, { [key]: 'other' });
  await call(403, { ...claim, generation: 2 });
  await call(400, { ...claim, username: 'x' });
  await call(413, { padding: 'x'.repeat(300) });
  const jo = { authorization: 'Bearer ' + tokens[1] };
  await call(204, claim, jo);
  const raw = await call(200);
  assert.equal(await call(200), raw);
  const task = JSON.parse(raw);
  await call(403, { ...task, action: 'plan' }, jo, 'advance');
  await call(409, { ...task, lease: randomUUID(), action: 'plan' }, {}, 'advance');
  now += 120001;
  await call(409, { ...task, action: 'plan' }, {}, 'advance');
  const replacement = JSON.parse(await call(200));
  assert.notEqual(replacement.lease, task.lease);
  await call(409, { ...task, action: 'plan' }, {}, 'advance');
  for (let n=0;n<2;n++) await call(503,{...replacement,action:'plan'},{},'advance');
  assert.equal(paid,1);
  assert.equal(db.prepare('SELECT outcome FROM model_decisions').get()!.outcome,'unknown');
  assert.equal(JSON.parse(String(db.prepare('SELECT data FROM event_wishes').get()!.data)).status,'interrupted');
  db.exec("DELETE FROM event_wishes WHERE id='w'");
  await call(409, { ...replacement, action: 'plan' }, {}, 'advance');
  calls = 96;
  await call(429);
  calls = 0;
  db.exec("UPDATE owner_binding SET state='paused' WHERE role='contributor'");
  await call(403, claim, jo);
  now = p.expires;
  await call(403);
});
