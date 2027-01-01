import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { devPlanner } from '../../scripts/dev-planner.js';
import { devWorkOS } from '../../scripts/dev-workos.js';
import { plannerConsentId } from '../../server/agent/planner.js';
import { hostedProvider } from '../../server/agent/hosted.js';

const local = 'COUNTERSHOT_DEV_PLANNER=local';

test('loopback WorkOS is explicitly enabled with staging credentials only', () => {
  const origin = 'http://127.0.0.1:4100';
  const settings = local + '\nCOUNTERSHOT_DEV_WORKOS=true\nWORKOS_API_KEY=sk_test_unit\nWORKOS_CLIENT_ID=client_unit';
  assert.deepEqual(devWorkOS({ WORKOS_API_KEY: 'sk_live' }, local, origin), {});
  assert.deepEqual(devWorkOS({}, settings, origin), {
    auth: { key: 'sk_test_unit', client: 'client_unit', callback: origin + '/auth/workos/callback' },
  });
  assert.throws(() => devWorkOS({}, settings.replace('sk_test_', 'sk_'), origin));
  assert.throws(() => devWorkOS({}, settings, 'https://countershot.fly.dev'));
  assert.throws(() => devWorkOS({ COUNTERSHOT_DEV_PLANNER: 'hosted' }, settings, origin));
  assert.throws(() => devWorkOS({ NODE_ENV: 'production' }, settings, origin));
});

test('offline development isolates accounts and selects only authorized search windows', async () => {
  const planner = devPlanner({}, local);
  assert.equal(planner.workspaceRoot, path.join(os.homedir(), '.countershot', 'dev-workspaces'));
  assert.equal(planner.verify, undefined);
  assert.notEqual(plannerConsentId(planner.setup.provider), plannerConsentId(hostedProvider));
  const plan = planner.setup.relay!;
  const signal = new AbortController().signal;
  const variation = { whole: 'medium', lead: 'high', follow: 'high' } as const;
  assert.equal(await plan({ intent: 'before', variation }, signal), 'lead');
  assert.equal(await plan({ intent: 'after', variation }, signal), 'follow');
  assert.equal(await plan({ intent: 'neutral', variation }, signal), 'whole');
  assert.equal(await plan({ intent: 'after', variation: { whole: 'high' } }, signal), 'whole');
  await assert.rejects(plan({ intent: 'before', variation: {} }, signal), /Invalid plan/);
  await assert.rejects(plan({ intent: 'before', variation }, AbortSignal.abort()), /abort/i);
});

test('development requires explicit local opt-in and refuses mixed environments', () => {
  assert.throws(() => devPlanner({}, ''), /COUNTERSHOT_DEV_PLANNER/);
  assert.throws(() => devPlanner({}, 'COUNTERSHOT_DEV_PLANNER=typo'), /local or hosted/);
  for (const env of [
    { NODE_ENV: 'production' },
    { COUNTERSHOT_PLANNER_URL: 'invalid' },
    { COUNTERSHOT_PLANNER_TOKEN: 'invalid' },
    { COUNTERSHOT_WORKSPACES: 'private' },
    { COUNTERSHOT_DATA_ROOT: 'private' },
  ]) assert.throws(() => devPlanner(env, local), /non-production shell/);
  assert.throws(() => devPlanner({ COUNTERSHOT_PLANNER_TOKEN: 'invalid' }, ''), /private planner/);
});

test('a configured hosted planner still requires successful readiness', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const planner = devPlanner({
    COUNTERSHOT_DEV_PLANNER: 'hosted',
    COUNTERSHOT_PLANNER_URL: 'https://countershot-planner-test.sprites.app',
    COUNTERSHOT_PLANNER_TOKEN: 'fm2_' + 'x'.repeat(32),
    COUNTERSHOT_WORKSPACES: 'custom',
  }, local);
  assert.equal(planner.workspaceRoot, 'custom');
  assert.equal(planner.setup.provider, hostedProvider);
  await assert.rejects(planner.verify!(), /Planner unavailable/);
});
