import assert from 'node:assert/strict';
import process from 'node:process';
import test from 'node:test';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { artifact, operate, plan, discoveryPlan } from '../../infra/owner-sprites.mjs';

const sha = (v) => createHash('sha256').update(v).digest('hex');
const asset = await artifact();

test('isolated judge package and private service plan keep administration outside the app', async () => {
  const bundle = await artifact(true);
  assert.deepEqual(Object.keys(bundle.files), ['discovery.mjs','thresholds.json']);
  assert.notEqual(bundle.digest,asset.digest);
  assert.doesNotMatch(bundle.files['discovery.mjs'].toString(), /process\.env|api\.sprites\.dev|node:sqlite|node:child_process/);
  const build = (index) => discoveryPlan('cs-judge-'+randomBytes(8).toString('hex'),randomUUID(),index,bundle.digest);
  const first = build(0);
  assert.equal(first.create.url_settings.auth,'sprite');
  assert.equal(first.limit.spend_limit.amount_cents,150);
  assert.equal(first.automation.enabled,false);
  assert.notEqual(first.automation.when.expression,build(1).automation.when.expression);
  assert.deepEqual(first.policy.rules[0].paths,['/internal/discovery/tick']);
  assert.throws(()=>build(2));
  assert.throws(()=>discoveryPlan('countershot-demo',randomUUID(),1,bundle.digest));
});
const tokens = [0, 1].map(() => randomBytes(32).toString('base64url'));
function fixture(now = Date.now()) {
  return {
    digest: asset.digest,
    quota: 2,
    checkedAt: now,
    capCents: 10,
    cleanupCents: 30,
    pilot: {
      purpose: 'adult-event-landmarks-v1',
      event: randomUUID(),
      eventRevision: 3,
      expires: now + 60000,
      otherCents: 100,
      reservedCents: 50,
      installations: tokens.map((token, k) => ({
        role: k ? 'contributor' : 'requester',
        owner: randomUUID(),
        sprite: 'cs-owner-' + randomBytes(8).toString('hex'),
        generation: 1,
        sequence: 2,
        state: 'provisioning',
        operation: randomUUID(),
        consent: sha(randomUUID()),
        verifier: sha(token),
        revision: 1,
        recordings: [sha('cleared')],
      })),
    },
  };
}

test('offline artifact and two private schedules are deterministic, limited and credential-free', async () => {
  const input = fixture();
  const dry = JSON.parse(
    execFileSync(process.execPath, ['infra/owner-sprites.mjs'], {
      encoding: 'utf8',
      env: {
        ...Object.fromEntries(['PATH', 'SystemRoot'].map((k) => [k, process.env[k]])),
        FAKE_KEY: tokens[0],
      },
    }),
  );
  assert.deepEqual(dry, { dryRun: true, digest: asset.digest, files: ['owner.mjs', 'thresholds.json'] });
  assert.equal((await artifact()).digest, asset.digest);
  const jobs = plan(input, asset);
  assert.notEqual(jobs[0].automation.when.expression, jobs[1].automation.when.expression);
  for (const j of jobs) {
    assert.equal(j.create.start, false);
    assert.deepEqual(j.create.services, {});
    assert.deepEqual(j.create.url_settings, { auth: 'sprite', private_access: 'admins' });
    assert.equal(j.create.config.max_cpus, 1);
    assert.equal(j.automation.enabled, false);
    assert.equal(j.automation.action.after, 'sleep_if_woken');
    assert.deepEqual(
      j.policy.rules.map((r) => r.domain),
      ['countershot.fly.dev'],
    );
    assert.match(j.automation.action.argv.at(-1), /env -i/);
    for (const token of tokens) assert.ok(!JSON.stringify(j).includes(token));
  }
  for (const change of [
    (x) => x.pilot.installations.pop(),
    (x) => x.pilot.installations.push(x.pilot.installations[0]),
    (x) => (x.pilot.installations[0].sprite = x.pilot.installations[1].sprite),
    (x) => (x.pilot.installations[1].verifier = x.pilot.installations[0].verifier),
    (x) => (x.quota = 1),
    (x) => (x.digest = 'x'),
    (x) => (x.pilot.otherCents = 951),
    (x) => delete x.cleanupCents,
    (x) => delete x.pilot.otherCents,
    (x) => (x.checkedAt -= 901000),
    (x) => (x.capCents = 11),
    (x) => (x.pilot.expires = 1),
  ]) {
    const bad = globalThis.structuredClone(input);
    change(bad);
    assert.throws(() => plan(bad, asset));
  }
});

test('lost create acknowledgement, identity pin, paused install, isolated revoke, erasure and confirmed retirement', async () => {
  const input = fixture(),
    i = input.pilot.installations[0];
  let sprite = null,
    automation = null,
    policy = null,
    creates = 0;
  const files = new Map();
  const call = async (method, url, body, admin) => {
    if (url === '/sprites') {
      creates++;
      sprite = { ...body, id: 'sprite-test', backend: 'sprites_2' };
      throw Error('reply lost');
    }
    if (url.endsWith('/policy/network')) {
      if (method === 'POST') policy = body;
      return policy;
    }
    if (url.endsWith('/automations/check')) {
      if (method === 'PUT') automation = globalThis.structuredClone(body);
      if (method === 'PATCH') Object.assign(automation, body);
      if (method === 'DELETE') automation = null;
      return automation ? { data: automation } : null;
    }
    if (url.endsWith('/exec')) {
      assert.equal(sprite.spend_limit.amount_cents, 10);
      assert.ok(policy);
      assert.ok(!JSON.stringify(body).includes(tokens[0]));
      if (body.argv.at(-1).includes('rm -f')) files.delete('identity.json');
      return true;
    }
    if (url.includes('fs/write')) {
      assert.match(url, /mode=0600/);
      files.set(url.split('/').at(-1), body);
      return true;
    }
    if (method === 'PUT') {
      assert.equal(admin, true);
      sprite.spend_limit = { ...body.spend_limit, reached: false };
    }
    if (method === 'DELETE') sprite = null;
    return sprite;
  };
  const state = {};
  const run = (action, confirm) =>
    operate(
      input,
      asset,
      i.role,
      action,
      state,
      (next) => Object.assign(state, next),
      call,
      tokens[0],
      confirm,
    );
  await assert.rejects(run('install'), /reply lost/);
  const saved = sprite;
  sprite = null;
  await assert.rejects(run('install'));
  sprite = saved;
  sprite.url_settings = { auth: 'public' };
  await assert.rejects(run('install'));
  sprite.url_settings = { auth: 'sprite', private_access: 'admins' };
  const http = { exposure: 'authenticated', endpoint: { port: 8080, protocol: 'http' }, grants: [] };
  for (const override of [
    { exposure: 'public' }, { process: { shell: 'listen' } }, { grants: ['peer'] },
    { endpoint: { port: 9000, protocol: 'http' } }, { grants: undefined },
  ]) {
    sprite.services = { http: { ...http, ...override } };
    await assert.rejects(run('install'));
    assert.equal((await run('inspect')).private, false);
  }
  sprite.services = { http, extra: {} };
  await assert.rejects(run('install'));
  sprite.services = { http };
  await run('install');
  await run('install');
  assert.equal(creates, 1);
  assert.equal(automation.enabled, false);
  assert.equal(JSON.parse(files.get('identity.json')).token, tokens[0]);
  i.state = 'active';
  await assert.rejects(run('resume'));
  assert.equal(automation.enabled, false);
  input.pilot.installations[1].state = 'active';
  await run('resume');
  assert.equal(automation.enabled, true);
  automation.last_finished_at = new Date().toISOString();
  automation.last_exit_code = 0;
  automation.last_error = 'private provider details';
  const seen = await run('inspect');
  assert.equal(seen.scheduleMatches && seen.private && seen.limited && seen.egressMatches, true);
  assert.equal(seen.exitCode, 0);
  assert.equal(seen.error, true);
  assert.ok(!JSON.stringify(seen).includes('private provider details'));
  i.state = 'paused';
  await run('pause');
  assert.equal(automation.enabled, false);
  i.state = 'retiring';
  await assert.rejects(run('retire', 'sprite-test'));
  await run('revoke');
  await assert.rejects(run('erase'));
  state.eraseAfter = Date.now();
  await run('erase');
  assert.equal(files.has('identity.json'), false);
  await assert.rejects(run('retire', 'other'));
  await run('retire', 'sprite-test');
  assert.equal(state.stage, 'removed');
  assert.equal(sprite, null);
});
