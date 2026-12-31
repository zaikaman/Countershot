import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  assertDisjointRoleRoots,
  ConfigError,
  formatRedactedConfig,
  loadRoleConfig,
  validateSampleConfig,
} from '../../server/config.js';
import { INPUT_MAX_BYTES } from '../../server/media/limits.js';

describe('server/config (T026)', () => {
  let tmpBase: string;

  before(() => {
    tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-cfg-'));
  });

  after(() => {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  function baseEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
    return {
      COUNTERSHOT_ROLE: 'a',
      COUNTERSHOT_DATA_ROOT: path.join(tmpBase, 'run1'),
      COUNTERSHOT_HOST: '127.0.0.1',
      COUNTERSHOT_PORT: '4101',
      COUNTERSHOT_PUBLIC_ORIGIN: 'http://127.0.0.1:4101',
      COUNTERSHOT_PEER_STATUS_PORT: '4201',
      COUNTERSHOT_PEER_B_EXCHANGE_URL: 'http://127.0.0.1:4202',
      COUNTERSHOT_PEER_C_QUERY_URL: 'http://127.0.0.1:4203',
      COUNTERSHOT_SVC_A_TO_B_SECRET: 'fake-secret-a2b-xyz',
      COUNTERSHOT_SVC_A_TO_C_SECRET: 'fake-secret-a2c-xyz',
      COUNTERSHOT_SVC_B_TO_A_SECRET: 'fake-secret-b2a-xyz',
      ...overrides,
    };
  }

  it('restricts planning access to deployed A and refuses direct secrets in a role environment', () => {
    const grant = { COUNTERSHOT_PLANNER_URL: 'https://countershot-planner-test.sprites.app' };
    const deployed = { COUNTERSHOT_DEPLOYED: '1', ...grant };
    assert.equal(loadRoleConfig(baseEnv(deployed)).plannerOrigin, grant.COUNTERSHOT_PLANNER_URL);
    assert.throws(() => validateSampleConfig(grant));
    assert.throws(() => validateSampleConfig({ COUNTERSHOT_PLANNER_TOKEN: 'token' }));
    for (const invalid of [grant, { ...deployed, AI_API_KEY: 'no' },
      { ...deployed, COUNTERSHOT_PLANNER_URL: grant.COUNTERSHOT_PLANNER_URL + '.invalid' },
      { ...deployed, COUNTERSHOT_PLANNER_TOKEN: 'no' }, { ...deployed, COUNTERSHOT_AI_MODE: 'gateway' }])
      assert.throws(() => loadRoleConfig(baseEnv(invalid)), ConfigError);
  });

  it('loads valid role config and redacts all secrets', () => {
    const cfg = loadRoleConfig(baseEnv({ AI_MODEL: 'm', AI_API_KEY: 'sk-fake-999', AI_BASE_URL: 'https://api.example.com/v1', COUNTERSHOT_AI_MODE: 'direct' }));
    assert.equal(cfg.role, 'a');
    assert.equal(cfg.limits.inputMaxBytes, INPUT_MAX_BYTES);
    const redacted = JSON.stringify(formatRedactedConfig(cfg));
    assert.equal(redacted.includes('fake-secret-a2b-xyz'), false);
    assert.equal(redacted.includes('sk-fake-999'), false);
    assert.equal(redacted.includes('[REDACTED]'), true);
  });

  it('rejects unknown role, missing root, nested repo root and shared role roots', () => {
    assert.throws(
      () => loadRoleConfig(baseEnv({ COUNTERSHOT_ROLE: 'z' })),
      (err: unknown) => err instanceof ConfigError && err.code === 'invalid_role',
    );
    assert.throws(
      () => loadRoleConfig(baseEnv({ COUNTERSHOT_DATA_ROOT: '' })),
      (err: unknown) => err instanceof ConfigError && err.code === 'missing_root',
    );
    assert.throws(
      () => loadRoleConfig(baseEnv({ COUNTERSHOT_DATA_ROOT: path.join(process.cwd(), 'inside-repo') })),
      (err: unknown) => err instanceof ConfigError && err.code === 'unsafe_root',
    );
    assert.throws(
      () => assertDisjointRoleRoots({ a: path.join(tmpBase, 'shared'), b: path.join(tmpBase, 'shared') }),
      (err: unknown) => err instanceof ConfigError && err.code === 'shared_root',
    );
    assert.throws(
      () => assertDisjointRoleRoots({ a: path.join(tmpBase, 'parent'), b: path.join(tmpBase, 'parent', 'nested') }),
      (err: unknown) => err instanceof ConfigError && err.code === 'shared_root',
    );
  });

  it('rejects conflicting ports, malformed origins, public internal binds, eval manifests and cross-role credentials', () => {
    assert.throws(
      () => loadRoleConfig(baseEnv({ COUNTERSHOT_PEER_STATUS_PORT: '4101' })),
      (err: unknown) => err instanceof ConfigError && err.code === 'conflicting_ports',
    );
    assert.throws(
      () => loadRoleConfig(baseEnv({ COUNTERSHOT_PUBLIC_ORIGIN: 'http://a.test,http://b.test' })),
      (err: unknown) => err instanceof ConfigError && err.code === 'invalid_origin',
    );
    assert.throws(
      () => loadRoleConfig(baseEnv({ COUNTERSHOT_PUBLIC_ORIGIN: 'http://127.0.0.1:4101/subpath' })),
      (err: unknown) => err instanceof ConfigError && err.code === 'invalid_origin',
    );
    assert.throws(
      () => loadRoleConfig(baseEnv({ COUNTERSHOT_HOST: '0.0.0.0' })),
      (err: unknown) => err instanceof ConfigError && err.code === 'public_internal_listener',
    );
    assert.throws(
      () => loadRoleConfig(baseEnv({ COUNTERSHOT_TEST_MANIFEST: '/tmp/truth.json' })),
      (err: unknown) => err instanceof ConfigError && err.code === 'eval_data_forbidden',
    );
    assert.throws(
      () => loadRoleConfig(baseEnv({ COUNTERSHOT_ROLE: 'b', AI_API_KEY: 'sk-should-reject' })),
      (err: unknown) => err instanceof ConfigError && err.code === 'forbidden_role_var',
    );
    assert.throws(
      () => loadRoleConfig(baseEnv({ COUNTERSHOT_CONNECTOR_MODE: 'sprites_gateway' })),
      (err: unknown) => err instanceof ConfigError && err.code === 'forbidden_role_var',
    );
    assert.throws(
      () => validateSampleConfig({ AI_API_KEY: 'sk-sample-bad' }),
      (err: unknown) => err instanceof ConfigError && err.code === 'forbidden_sample_var',
    );
    assert.throws(
      () => validateSampleConfig({ COUNTERSHOT_SVC_A_TO_B_SECRET: 'bad' }),
      (err: unknown) => err instanceof ConfigError && err.code === 'forbidden_sample_var',
    );
  });

  it('rejects unsafe budget overrides and reports deterministic insufficient disk space errors', () => {
    assert.throws(
      () => loadRoleConfig(baseEnv({ COUNTERSHOT_LIMIT_INPUT_MAX_BYTES: String(INPUT_MAX_BYTES + 1) })),
      (err: unknown) => err instanceof ConfigError && err.code === 'invalid_budget',
    );
    assert.throws(
      () => loadRoleConfig(baseEnv({ COUNTERSHOT_LIMIT_PROBE_TIMEOUT_MS: '0' })),
      (err: unknown) => err instanceof ConfigError && err.code === 'invalid_budget',
    );
    assert.throws(
      () =>
        loadRoleConfig(baseEnv(), {
          minFreeBytes: 100_000_000,
          checkDiskSpace: () => 1024,
        }),
      (err: unknown) => err instanceof ConfigError && err.code === 'insufficient_disk_space',
    );
  });
});
