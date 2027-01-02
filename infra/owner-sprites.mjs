// Sprites 2 HTTP API 2026-12-01. Run from a reviewed checkout with npm ci.
// No credentials or external requests in dry run. Operator inputs and state live outside the checkout.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { rolldown } from 'rolldown';

const sha = (value) => createHash('sha256').update(value).digest('hex');
function requireSafe(ok) {
  if (!ok) throw Error('Owner operation refused');
}

export async function artifact(discovery = false) {
  const input = discovery === 'personal' ? 'scripts/personal-sprite.ts' : discovery ? 'scripts/discovery-sprite.ts' : 'scripts/owner-agent.ts';
  const build = await rolldown({ input, platform: 'node' });
  try {
    const { output } = await build.generate({ format: 'esm', sourcemap: false });
    const [chunk] = output;
    const allowed = [
      input,
      ...(discovery === 'personal'
        ? ['server/personal-agent/dedicated-worker.ts','server/personal-agent/dedicated-protocol.ts']
        : ['server/personal-agent/worker.ts']),
      'server/personal-agent/protocol.ts',
      'server/agent/policy.ts',
      'server/media/compare.ts',
      'server/media/features.ts',
      'node_modules/fft.js/lib/fft.js',
    ].map((f) => path.resolve(f));
    requireSafe(
      output.length === 1 &&
        chunk.type === 'chunk' &&
        chunk.moduleIds.every((id) => id === '\0rolldown/runtime.js' || allowed.includes(id)) &&
        !chunk.dynamicImports.length &&
        chunk.imports.every((id) => id.startsWith('node:')),
    );
    const files = {
      [discovery ? 'discovery.mjs' : 'owner.mjs']: Buffer.from(chunk.code.replaceAll('\r\n', '\n')),
      'thresholds.json': Buffer.from(
        fs.readFileSync('server/media/thresholds.json', 'utf8').replaceAll('\r\n', '\n'),
      ),
    };
    const sums =
      Object.entries(files)
        .map(([name, bytes]) => sha(bytes) + '  ' + name)
        .join('\n') + '\n';
    return { files, sums, digest: sha(sums) };
  } finally {
    await build.close();
  }
}

const version = '2026-12-01';
const origin = 'https://countershot.fly.dev';
const dir = '/home/sprite/cs-owner';
const policy = {
  rules: [
    {
      domain: new URL(origin).hostname,
      action: 'allow',
      methods: ['POST'],
      paths: ['claim', 'advance', 'page', 'complete'].map((p) => '/internal/owner-agent/' + p),
    },
  ],
};
const config = {
  max_cpus: 1,
  max_ram_gb: 1,
  max_disk_gb: 10,
  auto_idle: true,
  idle_timeout_ms: 10000,
  ephemeral_disk: false,
};
const privateUrl = { auth: 'sprite', private_access: 'admins' };
// Judge accounts are assigned only preinstalled workers. This offline template
// contains no Fly credentials and the coordinator never receives creation rights.
export function discoveryPlan(name, operation, index, digest) {
  requireSafe(/^cs-judge-[0-9a-f]{16}$/.test(name) && uuid(operation) && [0,1].includes(index) && isSha(digest));
  const cwd = '/home/sprite/cs-discovery';
  const verify = 'cd ' + cwd + ' && echo "' + digest + '  sums" | sha256sum -c --status && sha256sum -c --status sums';
  const start = verify + ' && exec env -i NODE_EXTRA_CA_CERTS=/.fly/run/egress/extra-ca.pem ' +
    '/home/sprite/.local/bin/node --max-old-space-size=256 discovery.mjs';
  return {
    create:{name,labels:['cs-op='+operation],start:false,services:{},url_settings:privateUrl,config},
    limit:{spend_limit:{amount_cents:150}},
    policy:{rules:[{domain:new URL(origin).hostname,action:'allow',methods:['POST'],paths:['/internal/discovery/tick']}]},
    cwd,verify,
    service:{process:{argv:['/bin/sh','-ec',start],cwd}, endpoint:{port:8080,protocol:'http'},restart:'always'},
    automation:{
      enabled:false,
      when:{type:'cron',expression:(index ? '7,22,37,52' : '2,17,32,47')+' * 2-16 1 *',timezone:'UTC'},
      action:{type:'exec',timeout:105,after:'sleep_if_woken',argv:['/bin/sh','-ec',start+' tick']},
    },
  };
}

const states = {
  install: ['provisioning'],
  resume: ['active'],
  pause: ['paused', 'quarantined', 'retiring'],
  revoke: ['retiring'],
  erase: ['retiring'],
  retire: ['retiring'],
  inspect: [],
};
const isSha = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const uuid = (s) =>
  typeof s === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);

export function plan(input, asset, action = 'install', now = Date.now()) {
  const { pilot: p, capCents, cleanupCents, quota, checkedAt } = input;
  const pair = p.installations;
  requireSafe(
    Object.hasOwn(states, action) &&
      input.digest === asset.digest &&
      isSha(asset.digest) &&
      p.purpose === 'adult-event-landmarks-v1' &&
      uuid(p.event) &&
      positive(p.eventRevision) &&
      Array.isArray(pair) &&
      pair.length === 2 &&
      pair.some((i) => i.role === 'requester') &&
      pair.some((i) => i.role === 'contributor'),
  );
  for (const field of ['owner', 'sprite', 'operation', 'consent', 'verifier'])
    requireSafe(new Set(pair.map((i) => i[field])).size === 2);
  if (action === 'install' || action === 'resume') {
    // Reserve separately for setup, delayed metering, storage, the planner and cleanup.
    requireSafe(
      positive(checkedAt) &&
        now >= checkedAt &&
        now - checkedAt <= 900000 &&
        positive(quota) &&
        quota >= 2 &&
        positive(capCents) &&
        positive(cleanupCents) &&
        positive(p.reservedCents) &&
        p.reservedCents >= 2 * capCents + cleanupCents &&
        Number.isSafeInteger(p.otherCents) &&
        p.otherCents >= 0 &&
        p.reservedCents + p.otherCents <= 1000 &&
        positive(p.expires) &&
        p.expires > now &&
        p.expires <= now + 86400000 &&
        new Date(p.expires).toISOString().slice(0, 7) === new Date(now).toISOString().slice(0, 7),
    );
  }
  return pair.map((i) => {
    requireSafe(
      typeof i.sprite === 'string' &&
        /^cs-owner-[0-9a-f]{16}$/.test(i.sprite) &&
        uuid(i.operation) &&
        typeof i.owner === 'string' &&
        i.owner.length > 0 &&
        isSha(i.verifier) &&
        positive(i.generation) &&
        positive(i.revision) &&
        positive(i.sequence) &&
        isSha(i.consent) &&
        Array.isArray(i.recordings) &&
        i.recordings.length > 0 &&
        i.recordings.length <= 8 &&
        i.recordings.every(isSha),
    );
    const schedule = i.role === 'requester' ? '0,15,30,45 * * * *' : '5,20,35,50 * * * *';
    const label = 'cs-op=' + i.operation;
    const verify =
      'cd ' +
      dir +
      ' && echo "' +
      asset.digest +
      '  sums" | sha256sum -c --status && sha256sum -c --status sums';
    return {
      role: i.role,
      base: '/sprites/' + i.sprite,
      create: {
        name: i.sprite,
        labels: [label],
        start: false,
        services: {},
        url_settings: privateUrl,
        config,
      },
      limit: { spend_limit: { amount_cents: capCents } },
      policy,
      verify,
      automation: {
        enabled: false,
        when: { type: 'cron', expression: schedule, timezone: 'UTC' },
        action: {
          type: 'exec',
          timeout: 115,
          after: 'sleep_if_woken',
          argv: [
            '/bin/sh',
            '-ec',
            verify +
              ' && exec env -i NODE_EXTRA_CA_CERTS=/.fly/run/egress/extra-ca.pem "$(command -v node)" --max-old-space-size=256 owner.mjs',
          ],
        },
      },
    };
  });
}

// Sprites 2 includes an authenticated 8080 URL stub even for services: {}.
// It must have no process, service grants, or additional endpoints.
function privateWorker(remote) {
  if (remote.url_settings?.auth !== 'sprite' || remote.url_settings.private_access !== 'admins') return false;
  const services = remote.services ?? {};
  const http = services.http;
  return !Object.keys(services).length || (
    Object.keys(services).length === 1 && http?.exposure === 'authenticated' &&
    !http.process && !http.needs?.length && Array.isArray(http.grants) && !http.grants.length &&
    isDeepStrictEqual(http.endpoint, { port: 8080, protocol: 'http' })
  );
}

// The label-creation and limit credentials never enter the worker payload.
export async function api(method, url, body, admin = false) {
  const create = method === 'POST' && url === '/sprites';
  const token = create && process.env.OWNER_LABEL_CREATE_TOKEN
    ? process.env.OWNER_LABEL_CREATE_TOKEN
    : process.env[admin ? 'OWNER_SPEND_ADMIN_TOKEN' : 'OWNER_PROVISION_TOKEN'];
  requireSafe(token);
  const bytes = Buffer.isBuffer(body);
  const res = await fetch('https://api.sprites.dev/v1' + url, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(60000),
    headers: {
      Authorization: 'Bearer ' + token,
      'Sprites-Api-Version': version,
      'Content-Type': bytes ? 'application/octet-stream' : 'application/json',
    },
    body: bytes ? body : JSON.stringify(body),
  });
  if (res.status === 404 && method === 'GET') return null;
  requireSafe(res.ok);
  const data = await res.text();
  if (url.endsWith('/exec')) {
    const event = JSON.parse(data.trim().split('\n').at(-1));
    requireSafe(event.type === 'exec' && event.exit_status === 0 && !event.truncated);
    return true;
  }
  return data ? JSON.parse(data) : true;
}

// State is operator-owned, persisted BEFORE a non-idempotent create. Never retry an
// ambiguous POST, adopt an unlabelled resource, or delete to compensate for a timeout.
export async function operate(input, asset, role, action, state, save, call = api, token, confirm) {
  const job = plan(input, asset, action).find((j) => j.role === role);
  const i = input.pilot.installations.find((v) => v.role === role);
  requireSafe(i && (action === 'inspect' || states[action].includes(i.state)));
  const { base, create, limit, automation, verify } = job;
  if (action === 'install')
    requireSafe(typeof token === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(token) && sha(token) === i.verifier);
  const schedule = base + '/automations/check';
  const pin = sha(
    JSON.stringify([
      create,
      i.role,
      i.owner,
      i.generation,
      i.verifier,
      i.consent,
      i.revision,
      i.recordings,
      input.pilot.event,
      input.pilot.eventRevision,
      asset.digest,
      input.pilot.expires,
      limit,
    ]),
  );
  requireSafe(!state.pin || state.pin === pin);
  let remote = await call('GET', base);
  if (!remote && action === 'install') {
    requireSafe(!state.pin);
    save({ pin, stage: 'creating' });
    remote = await call('POST', '/sprites', create);
  }
  if (!remote && state.stage === 'deleting' && action === 'retire') {
    save({ ...state, stage: 'removed' });
    return;
  }
  requireSafe(
    remote?.id &&
      remote.backend === 'sprites_2' &&
      remote.name === create.name &&
      isDeepStrictEqual(remote.labels, create.labels) &&
      (!state.id || remote.id === state.id) &&
      state.pin === pin,
  );
  const record = (stage) => save({ pin, id: remote.id, stage });
  if (action === 'inspect') {
    const check = (await call('GET', schedule))?.data;
    return {
      stage: state.stage,
      status: remote.status,
      enabled: check?.enabled,
      scheduleMatches: isDeepStrictEqual(check?.when, automation.when) &&
        isDeepStrictEqual(check?.action, automation.action),
      finished: check?.last_finished_at ?? null,
      exitCode: check?.last_exit_code ?? null,
      error: !!check?.last_error,
      skipped: check?.last_skipped_at ?? null,
      limited: remote.spend_limit?.amount_cents === limit.spend_limit.amount_cents && remote.spend_limit.reached === false,
      private: privateWorker(remote),
      egressMatches: isDeepStrictEqual(await call('GET', base + '/policy/network'), policy),
    };
  }
  const exec = async (command) =>
    requireSafe(
      (await call('POST', base + '/exec', {
        argv: ['/bin/sh', '-ec', command],
        timeout_ms: 30000,
        stream: false,
        max_output_bytes: 1024,
      })) === true,
    );
  const pause = async () => {
    if (await call('GET', schedule)) await call('PATCH', schedule, { enabled: false });
    const observed = await call('GET', schedule);
    requireSafe(!observed || observed.data?.enabled === false);
  };
  if (action === 'pause' || action === 'revoke') {
    await pause();
    if (action === 'revoke' && (await call('GET', schedule))) await call('DELETE', schedule);
    if (action === 'pause') record('paused');
    else {
      requireSafe(!(await call('GET', schedule)));
      save({ pin, id: remote.id, stage: 'revoked', eraseAfter: Date.now() + 120000 });
    }
    return;
  }
  if (action === 'erase') {
    requireSafe(
      state.stage === 'revoked' && Date.now() >= state.eraseAfter && !(await call('GET', schedule)),
    );
    await exec(
      'if [ -d ' +
        dir +
        ' ]; then cd ' +
        dir +
        '; rm -f identity.json pending.json pending.json.new wake.json wake.json.new; ' +
        'for f in identity.json pending.json pending.json.new wake.json wake.json.new; do test ! -e "$f"; done; fi',
    );
    record('erased');
    return;
  }
  if (action === 'retire') {
    requireSafe(
      ['erased', 'deleting'].includes(state.stage) && confirm === remote.id && !(await call('GET', schedule)),
    );
    record('deleting');
    await call('DELETE', base);
    requireSafe(!(await call('GET', base)));
    record('removed');
    return;
  }
  requireSafe(
    privateWorker(remote) &&
      !remote.current_checkpoint_id &&
      remote.config?.max_cpus === 1 &&
      remote.config.max_ram_gb === 1 &&
      remote.config.max_disk_gb === 10 &&
      !remote.config.ephemeral_disk &&
      remote.config.auto_idle !== false &&
      remote.config.idle_timeout_ms === 10000,
  );
  if (action === 'install') {
    requireSafe(['creating', 'installing', 'ready'].includes(state.stage));
    record('installing');
    if (remote.spend_limit?.amount_cents !== limit.spend_limit.amount_cents)
      await call('PUT', base, limit, true);
  }
  const capped = await call('GET', base);
  requireSafe(
    capped.id === remote.id &&
      capped.spend_limit?.amount_cents === limit.spend_limit.amount_cents &&
      capped.spend_limit.reached === false,
  );
  if (action === 'install') {
    await call('POST', base + '/policy/network', policy);
  }
  requireSafe(isDeepStrictEqual(await call('GET', base + '/policy/network'), policy));
  if (action === 'install') {
    const put = (name, bytes) =>
      call('PUT', base + '/fs/write?mode=0600&path=' + dir + '/' + name, Buffer.from(bytes));
    await pause();
    await exec('umask 077; mkdir -p ' + dir + '; chmod 700 ' + dir + '; node --version | grep -q "^v24[.]"');
    for (const [name, bytes] of Object.entries(asset.files)) await put(name, bytes);
    await put('sums', asset.sums);
    await exec(verify + ' && node --check owner.mjs');
    const identity = JSON.stringify({
      origin,
      token,
      role,
      generation: i.generation,
      expires: input.pilot.expires,
    });
    await put('identity.json', identity);
    await exec('cd ' + dir + ' && echo "' + sha(identity) + '  identity.json" | sha256sum -c --status');
    await call('PUT', schedule, automation);
  } else requireSafe(['ready', 'paused', 'running'].includes(state.stage));
  const observed = (await call('GET', schedule))?.data;
  requireSafe(
    isDeepStrictEqual(observed?.when, automation.when) &&
      isDeepStrictEqual(observed.action, automation.action),
  );
  if (action === 'resume') {
    requireSafe(input.pilot.installations.every(installation => installation.state === 'active'));
    await exec(verify + ' && test -s identity.json');
    await call('PATCH', schedule, { enabled: true });
    requireSafe((await call('GET', schedule))?.data?.enabled === true);
    record('running');
  } else {
    requireSafe(observed.enabled === false);
    record('ready');
  }
}

// node infra/owner-sprites.mjs [manifest.json [install|inspect|pause|resume|revoke|erase|retire [role --apply [remote-id]]]]
// Confirm the exact coordinator state before each apply. Keep this file and its .state siblings private.
async function main([file, action = 'install', role, apply, confirm, ...extra]) {
  const asset = await artifact();
  if (!file)
    return console.log(
      JSON.stringify({ dryRun: true, digest: asset.digest, files: Object.keys(asset.files) }),
    );
  const input = JSON.parse(fs.readFileSync(file, 'utf8'));
  const jobs = plan(input, asset, action);
  if (!apply)
    return console.log(
      JSON.stringify({
        dryRun: true,
        action,
        digest: asset.digest,
        workers: jobs.map((j) => ({
          role: j.role,
          config: j.create.config,
          access: j.create.url_settings,
          automation: j.automation,
          limit: j.limit,
          network: j.policy,
        })),
      }),
    );
  requireSafe(
    apply === '--apply' &&
      !extra.length &&
      ['requester', 'contributor'].includes(role) &&
      (action === 'retire' ? !!confirm : !confirm) &&
      process.env.OWNER_CONFIRMED_SCOPE === sha(JSON.stringify(input.pilot)),
  );
  if (action === 'install') requireSafe(process.env.OWNER_SPEND_ADMIN_TOKEN);
  const location = file + '.' + role + '.state';
  const state = fs.existsSync(location) ? JSON.parse(fs.readFileSync(location, 'utf8')) : {};
  const save = (next) => {
    if (!state.pin)
      fs.writeFileSync(location, JSON.stringify(next), { flag: 'wx', mode: 0o600, flush: true });
    else {
      fs.writeFileSync(location + '.new', JSON.stringify(next), { mode: 0o600, flush: true });
      fs.renameSync(location + '.new', location);
    }
    Object.assign(state, next);
  };
  const result = await operate(
    input,
    asset,
    role,
    action,
    state,
    save,
    api,
    action === 'install'
      ? process.env[role === 'requester' ? 'OWNER_REQUESTER_TOKEN' : 'OWNER_CONTRIBUTOR_TOKEN']
      : undefined,
    confirm,
  );
  console.log(JSON.stringify(result ?? { stage: state.stage }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2)).catch(() => {
    console.error(
      'Operation unconfirmed. Keep authorization off and reconcile the private operation record.',
    );
    process.exitCode = 1;
  });
