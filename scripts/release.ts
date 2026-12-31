import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
import { assertSafeBootstrapRoot, bootstrapLocalStores, type BootstrapMaterial } from './bootstrap.js';
import { SCHEMA_VERSION } from '../server/store/database.js';

export const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const fileHash = (name: string) => digest(fs.readFileSync(name));
const read = (name: string) => JSON.parse(fs.readFileSync(name, 'utf8'));
const save = (name: string, value: unknown) => fs.writeFileSync(name, JSON.stringify(value), { mode: 0o600 });
const roles = ['a', 'b', 'c'] as const;
const listeners = {
  a: { STATUS: 4201 },
  b: { EXCHANGE: 4202 },
  c: { QUERY: 4203, COMPARE: 4204 },
};
const peers = {
  a: { B_EXCHANGE: 'exchange--countershot-b', C_QUERY: 'query--countershot-c' },
  b: { A_STATUS: 'status--countershot-a', C_COMPARE: 'compare--countershot-c' },
  c: {},
};
export function fingerprint(env: NodeJS.ProcessEnv) {
  const safe = Object.keys(env)
    .filter((k) => k.startsWith('COUNTERSHOT_') && !/SECRET|TOKEN|PASSWORD|KEY/.test(k))
    .sort();
  return digest(JSON.stringify(safe.map((k) => [k, env[k]])));
}
export function inventory(base: string, names: string[]) {
  return Object.fromEntries(names.sort().map((n) => [n, fileHash(path.join(base, n))]));
}
function files(dir: string) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => path.join(f.parentPath, f.name).replaceAll('\\', '/'));
}
function build() {
  const runtime = 'dist/linux/runtime.tar.gz';
  const names = [
    ...['server', 'shared', 'web', 'fixtures/cleared'].flatMap(files),
    ...files('scripts').filter((n) => /\.(ts|mjs)$/.test(n)),
    ...files('infra').filter((n) => /^infra\/[\w.-]+$/.test(n) && !n.includes('.local.')),
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'tsconfig.server.json',
    'tsconfig.web.json',
    'fly.sample.toml',
    '.env.example',
    'dist/linux/runtime.sha256',
  ].filter((n) => !n.includes('/node_modules/') && !n.includes('/.env') && !n.includes('.private.'));
  const inputs = inventory('.', names);
  const inputDigest = digest(JSON.stringify(inputs));
  const buildId = 'cs-' + inputDigest.slice(0, 16);
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const dirty = !!execFileSync(
    'git',
    [
      'status',
      '--porcelain',
      '--',
      ...[
        'server',
        'shared',
        'web',
        'scripts',
        'infra',
        'fixtures/cleared',
        'package*.json',
        'tsconfig*.json',
        'fly.sample.toml',
        '.env.example',
      ],
    ],
    { encoding: 'utf8' },
  ).trim();
  const schema = SCHEMA_VERSION;
  const web = files('dist/web-sample').filter((n) => n !== 'dist/web-sample/version.json');
  const sample = {
    role: 'sample',
    buildId,
    schema,
    artifact: digest(
      JSON.stringify(
        inventory('.', [
          ...web,
          'dist/sample/server.mjs',
          'dist/sample/thresholds.json',
          'dist/sample/schema.sql',
          ...files('fixtures/cleared'),
          'package-lock.json',
          'infra/sample.Dockerfile',
        ]),
      ),
    ),
    fingerprint: fileHash('fly.sample.toml'),
  };
  save('dist/web-sample/version.json', sample);
  save('dist/sample/release.json', sample);
  save('dist/release-inputs.json', { buildId, revision, dirty, inputDigest, inputs, archiveDigest: fileHash(runtime) });
  console.log(JSON.stringify({ buildId, revision, dirty }));
}
function prepare(root: string) {
  root = assertSafeBootstrapRoot(root);
  const cfg = read(path.join(root, 'operator.json'));
  const { buildId, inputs } = read('dist/release-inputs.json');
  if (Object.keys(inputs).some((n) => fileHash(n) !== inputs[n])) throw Error('Release inputs changed');
  const run = path.join(root, buildId);
  fs.mkdirSync(run, { mode: 0o700 });
  const dataRoot = path.join(run, 'bootstrap');
  const { bootstrapFile } = bootstrapLocalStores({ dataRoot, includeMatcher: true });
  const secrets = (read(bootstrapFile) as BootstrapMaterial).serviceSecrets;
  const targets: Record<string, unknown> = { sample: read('dist/sample/release.json') };
  for (const role of roles) {
    const env: Record<string, string> = {
      COUNTERSHOT_ROLE: role,
      COUNTERSHOT_DEPLOYED: '1',
      COUNTERSHOT_BUILD_ID: buildId,
      COUNTERSHOT_ROLE_ROOT: '/home/sprite/data/' + role,
      COUNTERSHOT_HOST: '127.0.0.1',
      PATH: '/home/sprite/countershot/bin:/usr/local/bin:/usr/bin:/bin',
      NODE_ENV: 'production',
    };
    if (role !== 'c') {
      const url = new URL(cfg[role + 'Origin']);
      if (url.protocol !== 'https:' || url.origin !== cfg[role + 'Origin'] || cfg.aOrigin === cfg.bOrigin)
        throw Error('Distinct, exact HTTPS owner origins required');
      env.COUNTERSHOT_PORT = role === 'a' ? '4101' : '4102';
      env.COUNTERSHOT_PUBLIC_ORIGIN = url.origin;
    }
    if (role === 'a' && cfg.plannerOrigin !== undefined) {
      if (!/^https:\/\/countershot-planner-[a-z0-9]+\.sprites\.app$/.test(cfg.plannerOrigin))
        throw Error('Expected the exact private planner origin');
      env.COUNTERSHOT_PLANNER_URL = cfg.plannerOrigin;
    }
    if (role === 'b') {
      for (const key of [
        'BOX_GATEWAY',
        'BOX_ACCOUNT',
        'BOX_FOLDER',
        'BOX_OUTPUT_FOLDER',
        'PINECONE_GATEWAY',
      ]) {
        const value = cfg[key];
        if (
          typeof value !== 'string' ||
          !(key.endsWith('GATEWAY')
            ? new RegExp(
                '^http://sprite[.]internal/v1/gateway/' +
                  key.split('_')[0]!.toLowerCase() +
                  '/[a-zA-Z0-9_-]+$',
              ).test(value)
            : /^[1-9]\d{0,31}$/.test(value))
        )
          throw Error('Invalid private binding ' + key);
        env['COUNTERSHOT_' + key] = value;
      }
      if (cfg.BOX_FOLDER === cfg.BOX_OUTPUT_FOLDER) throw Error('Separate folders required');
      Object.assign(env, {
        COUNTERSHOT_CONNECTOR_MODE: 'sprites_gateway',
        COUNTERSHOT_BOX_INPUT_ALIAS: 'countershot-input',
        COUNTERSHOT_BOX_OUTPUT_ALIAS: 'countershot-output-private',
        COUNTERSHOT_PINECONE_INDEX: 'countershot-windows',
        COUNTERSHOT_PINECONE_API_VERSION: '2026-10',
      });
    }
    for (const [name, port] of Object.entries(listeners[role]))
      env['COUNTERSHOT_PEER_' + name + '_PORT'] = String(port);
    for (const [name, host] of Object.entries(peers[role]))
      env['COUNTERSHOT_PEER_' + name + '_URL'] = 'http://' + host + '.sprite.internal';
    for (const [key, value] of Object.entries(secrets)) {
      const [from, to] = key.toLowerCase().split('to');
      if (role === from || role === to)
        env['COUNTERSHOT_SVC_' + from!.toUpperCase() + '_TO_' + to!.toUpperCase() + '_SECRET'] = value;
    }
    const settings =
      Object.entries(env)
        .map(([k, v]) => k + '=' + v)
        .join('\n') + '\n';
    fs.writeFileSync(path.join(run, role + '.env'), settings, { mode: 0o600, flag: 'wx' });
    save(
      path.join(run, role + '.probe.json'),
      role === 'b' ? { pin: cfg.pin } : { box: cfg.BOX_GATEWAY, pinecone: cfg.PINECONE_GATEWAY },
    );
    const code = [
      ...files('dist/server').filter((n) => n.endsWith('.js') && fs.existsSync(n.slice(5, -3) + '.ts')),
      ...files('dist/shared').filter((n) => n.endsWith('.js') && fs.existsSync(n.slice(5, -3) + '.ts')),
      'dist/server/store/schema.sql',
      'dist/server/media/thresholds.json',
      'dist/scripts/inspect.js',
      'dist/scripts/benchmark-proof.js',
      'dist/scripts/release.js',
      'dist/scripts/bootstrap.js',
      'package.json',
      ...(role === 'c' ? [] : files('dist/web')),
    ];
    const content = inventory('.', code);
    const runtime = inputs['dist/linux/runtime.sha256'];
    const descriptor = {
      role,
      buildId,
      schema: SCHEMA_VERSION,
      fingerprint: fingerprint(parseEnv(settings)),
      artifact: digest(JSON.stringify({ role, content, runtime })),
    };
    targets[role] = descriptor;
    const folder = path.join(run, role);
    fs.mkdirSync(folder);
    save(path.join(folder, 'descriptor.json'), { descriptor, content, runtime });
    execFileSync('tar', ['-czf', path.join(run, role + '.tar.gz'), ...code, '-C', folder, 'descriptor.json']);
  }
  save(path.join(run, 'expected.json'), { buildId, targets });
  console.log('Prepared ' + buildId + ' outside the checkout');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === 'prepare' && process.argv[3]) prepare(process.argv[3]);
  else if (process.argv[2] === 'build') build();
  else throw Error('Use build or prepare <private root>');
}
