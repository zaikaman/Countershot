import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import { ownerBoxCatalog } from '../../server/integrations/owner-box-catalog.js';
import { createWorkspaces } from '../../server/workspaces.js';
import type { Partners } from '../../server/integrations/partners.js';
import { adapterOrigin } from '../../server/integrations/speech-transport.js';
import type { SpeechStatus } from '../../shared/memory.js';
import { plannerConsentId } from '../../server/agent/planner.js';
import { testPlanner } from '../support/workspace-planner.js';
import type { SoloResult, SoloState } from '../../shared/solo.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ownerBoxAuth, ownerBoxConfig, signedDownload } from '../../server/integrations/owner-box-auth.js';
const guard = () => {};
const origin = 'http://127.0.0.1:4111';
function database() {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE accounts(username TEXT PRIMARY KEY);INSERT INTO accounts VALUES('a'),('b'),('c')");
  return db;
}
function provider() {
  let now = Date.now(),
    calls = 0;
  const revoked: string[] = [];
  const history: string[] = [];
  const request: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://api.box.com');
    assert.equal(init?.redirect, 'error');
    if (url.pathname.startsWith('/oauth2/')) {
      const body = init?.body as URLSearchParams;
      assert.equal(body.get('client_secret'), 'example_test_only');
      if (url.pathname.endsWith('/revoke')) {
        revoked.push(body.get('token')!);
        return new Response(null, { status: 200 });
      }
      const refresh = body.get('refresh_token');
      if (refresh) calls++;
      const user = refresh?.split('-').at(-1) ?? body.get('code');
      return Response.json({
        access_token: 'access-token-' + calls + '-' + user,
        refresh_token: 'refresh-token-' + calls + '-' + user,
        expires_in: 3600,
      });
    }
    assert.equal(init?.method, 'GET');
    const auth = new Headers(init?.headers).get('authorization')!;
    history.push(auth);
    if (url.pathname === '/2.0/users/me') return Response.json({ id: auth.endsWith('-a') ? '101' : '202' });
    return Response.json({ entries: [] });
  };
  return {
    cfg: { id: 'client_example_test', secret: 'example_test_only', key: randomBytes(32), request },
    revoked,
    history,
    calls: () => calls,
    clock: () => now,
    advance: () => {
      now += 3600000;
    },
  };
}

function tree() {
  const p = provider(),
    request = p.cfg.request;
  const bytes = fs.readFileSync('fixtures/cleared/seat-01.mp4');
  const folder = (id: string, parent: string) => ({
    id,
    type: 'folder',
    name: 'Folder ' + id,
    parent: { id: parent },
    owned_by: { id: '101' },
    item_status: 'active',
    is_externally_owned: false,
  });
  const video = {
    ...folder('17', '11'),
    type: 'file',
    name: 'The meeting.mp4',
    file_version: { id: '321' },
    size: bytes.length,
    sha1: createHash('sha1').update(bytes).digest('hex'),
  };
  const other = { ...video, id: '19', name: 'Second copy.mp4', file_version: { id: '329' } };
  const controls = { downloadDenied: false, denied: false, offline: false, moved: false, downloads: 0, empty: false, loop: false, duplicate: false, extra: false, stall: undefined as Promise<void> | undefined };
  p.cfg.request = async (input, init) => {
    const url = new URL(String(input));
    const here = url.pathname;
    if (here.startsWith('/oauth2/') || here.endsWith('users/me')) return request(input, init);
    if (url.hostname === 'dl.boxcloud.com') {
      assert.equal(new Headers(init?.headers).has('authorization'), false);
      controls.downloads++;
      return new Response(bytes);
    }
    assert.equal(url.origin, 'https://api.box.com');
    if (controls.denied) return new Response(null, { status: 401 });
    assert.match(new Headers(init?.headers).get('authorization')!, /-a$/);
    if (here === '/2.0/files/17/content' || here === '/2.0/files/19/content') {
      if (controls.downloadDenied) return new Response(null, { status: 403 });
      assert.equal(url.searchParams.get('version'), here.includes('/19/') ? '329' : video.file_version.id);
      return new Response(null, {
        status: 302,
        headers: { location: 'https://dl.boxcloud.com/download/fixture' },
      });
    }
    if (here === '/2.0/files/17') return Response.json(video);
    if (here === '/2.0/files/19' && controls.duplicate) return Response.json(other);
    const match = here.match(/^\/2.0\/folders\/(\d+)(\/items)?$/);
    assert.ok(match);
    const f = match[1]!;
    if (!match[2]) return Response.json(folder(f, f === '11' && !controls.moved ? '10' : '0'));
    const marker = url.searchParams.get('marker');
    if (f === '10' && !marker) return Response.json({ entries: [folder('11', '10')], next_marker: 'next' });
    if (f === '10' && controls.stall) await controls.stall;
    if (f === '10' && controls.offline) return new Response(null, { status: 503 });
    if (f === '10' && controls.loop) return Response.json({ entries: [], next_marker: 'next' });
    const entries =
      f === '0'
        ? [folder('10', '0'), ...(controls.extra ? [folder('13', '0')] : []), { ...folder('12', '0'), owned_by: { id: '888' } }]
        : f === '13' && controls.extra
          ? [{ ...other, parent: { id: '13' } }, { ...video, id: '55', parent: { id: '13' }, owned_by: { id: '888' } }]
          : f === '11' && !controls.empty
          ? [video, ...(controls.duplicate ? [other] : []), { ...video, id: '18', name: 'countershot-' + randomUUID() + '.mp4' }]
          : [];
    return Response.json({ entries, next_marker: null });
  };
  return { p, controls, video };
}
test('Box download permission is explicit and signed delivery receives no credentials', async (t) => {
  const db = database();
  t.after(() => db.close());
  const env = {
    COUNTERSHOT_BOX_DISCOVERY: 'enabled',
    COUNTERSHOT_BOX_CLIENT_ID: 'example_reader_client',
    COUNTERSHOT_BOX_CLIENT_SECRET: 'example_reader_secret',
    COUNTERSHOT_BOX_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    COUNTERSHOT_BOX_DOWNLOAD_GRANT: 'readwrite',
  };
  const auth = ownerBoxAuth(db, origin, ownerBoxConfig(env)!);
  assert.equal(new URL(auth.begin('a', 's')).searchParams.get('scope'), 'root_readwrite');
  const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });
  let calls = 0;
  const deliver: typeof fetch = async (url, init) => {
    calls++;
    assert.equal(String(url), 'https://public.boxcloud.com/clip');
    assert.equal(init?.redirect, 'error');
    assert.equal(init?.headers, undefined);
    return new Response('clip');
  };
  for (const host of ['public.boxcloud.com.example', 'public.boxcloud.com:123', 'user@public.boxcloud.com']) {
    await assert.rejects(signedDownload(redirect('https://' + host + '/clip'), deliver, guard));
  }
  const result = await signedDownload(redirect('https://public.boxcloud.com/clip'), deliver, guard);
  assert.equal(await result.text(), 'clip');
  assert.equal(calls, 1);
});
test('nested roots collapse, cursor resumes after restart, partial pages never retire prior results and moved inputs are blocked', async (t) => {
  const db = database();
  t.after(() => db.close());
  const { p, controls, video } = tree();
  const auth = ownerBoxAuth(db, origin, p.cfg, p.clock);
  const state = new URL(auth.begin('a', 's')).searchParams.get('state');
  await auth.finish('a', 's', state, 'a', guard);
  let catalog = ownerBoxCatalog(db, auth);
  assert.equal((await catalog.browse('a', '0', '')).items.length, 1);
  await catalog.choose('a', null, { roots: ['10', '11'], exclude: [] });
  assert.deepEqual(JSON.parse(catalog.job('a')!.selection).roots, ['10']);
  assert.equal(await catalog.step('a'), false);
  catalog = ownerBoxCatalog(db, auth);
  controls.loop = true;
  await assert.rejects(catalog.step('a'));
  controls.loop = false;
  assert.equal(await catalog.step('a'), false);
  assert.equal(await catalog.step('a'), true);
  const first = catalog.snapshot('a');
  assert.equal(first.videos.length, 1);
  controls.moved = true;
  await assert.rejects(first.download(first.videos[0]!));
  controls.moved = false;
  video.file_version.id = '322';
  await assert.rejects(first.download(first.videos[0]!));
  assert.equal(controls.downloads, 0);
  catalog.restart('a');
  assert.throws(first.guard);
  await catalog.step('a');
  controls.offline = true;
  await assert.rejects(catalog.step('a'));
  assert.throws(() => catalog.snapshot('a'));
  assert.equal(db.prepare('SELECT count(*) n FROM box_catalog').get()!.n, 1);
  controls.offline = false;
  controls.empty = true;
  await catalog.step('a');
  await catalog.step('a');
  assert.equal(catalog.snapshot('a').videos.length, 0);
  controls.empty = false;
  await catalog.choose('a', catalog.job('a')!.revision, { roots: ['0'], exclude: ['file:17'] });
  for (let i = 0; i < 5; i++) if (await catalog.step('a')) break;
  assert.equal(catalog.snapshot('a').videos.length, 0);
});
async function connectedWorkspace(t: TestContext, partners: Partners = {}) {
  const { p, controls, video } = tree();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-owner-box-'));
  const { createServer } = await import('node:http');
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const site = 'http://127.0.0.1:' + addr.port;
  let plans = 0;
  const open = () => createWorkspaces(root, site, undefined, undefined, p.cfg, {
    ...testPlanner,
    async relay(signals, signal) {
      plans++;
      return testPlanner.relay!(signals, signal);
    },
  }, undefined, undefined, undefined, partners);
  let workspace = open();
  server.on('request', workspace.app);
  async function restart(edit?: (db: DatabaseSync) => void) {
    server.off('request', workspace.app);
    await workspace.stop();
    const db = new DatabaseSync(path.join(root, 'accounts.sqlite'));
    try {
      edit?.(db);
    } finally {
      db.close();
    }
    workspace = open();
    server.on('request', workspace.app);
  }
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await workspace.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const headers: Record<string, string> = { origin: site, 'content-type': 'application/json' };
  const call = (route: string, body?: object) =>
    fetch(site + '/api/' + route, {
      headers: { ...headers, 'idempotency-key': randomUUID() },
      redirect: 'manual',
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    });
  const start = await call('register', { name: 'Jamie', username: 'jamie', password: randomUUID() });
  headers.cookie = start.headers.get('set-cookie')!.split(';')[0]!;
  headers['x-csrf-token'] = ((await start.json()) as { csrfToken: string }).csrfToken;
  assert.notEqual((await call('box/connect', {})).status, 200);
  assert.notEqual((await call('box/connect', { grant: 'root_readwrite' })).status, 200);
  const connected = await call('box/connect', { grant: 'root_readonly' });
  assert.equal(connected.status, 200);
  const state = new URL(((await connected.json()) as { url: string }).url).searchParams.get('state');
  const result = await call('box/callback?code=a&state=' + state);
  assert.equal(result.headers.get('location'), '/app?box=connected#recordings');
  const first = (await (await call('box')).json()) as { revision: string };
  assert.ok(first.revision);
  const upload = (name: string) => fetch(site + '/api/recordings', {
    method: 'POST',
    headers: { ...headers, 'content-type': 'video/mp4', 'idempotency-key': randomUUID(), 'x-perspective-label': name },
    body: fs.readFileSync('fixtures/cleared/' + name + '.mp4'),
  });
  const upgrade = () => restart(db => db.exec('DROP TABLE box_duplicates'));
  return { first, call, p, controls, video, plans: () => plans, upgrade, restart, upload, site };
}

type ImportStatus = {
  status: string; phase: string; selection: unknown; revision: string;
  imported: number; duplicates: number; removed: number; unsupported: number;
  size: number; exports: number; unknown: number; skipped: number;
};
test('owner receipt totals reconcile across restart, including legacy outcomes, and stay private', async t => {
  const { first, call, controls, restart, site } = await connectedWorkspace(t);
  controls.duplicate = true;
  await call('box/scope', { revision: first.revision, roots: ['10'], exclude: [] });
  const status = async () => (await call('box')).json() as Promise<ImportStatus>;
  for (let i = 0; i < 120 && (await status()).phase === 'checking'; i++) await delay(40);
  assert.equal((await status()).phase, 'current');
  await restart(db => {
    // A retained local reference wins even over an inconsistent older label.
    db.exec("UPDATE box_imports SET outcome='duplicate' WHERE local IS NOT NULL");
    const add = db.prepare("INSERT INTO box_imports VALUES('jamie',?,'100',NULL,?)");
    for (const [i, reason] of ['imported','format','format','size','export','legacy'].entries())
      add.run(String(i + 50), reason);
  });
  const counts = (s: ImportStatus) => {
    const { imported, duplicates, removed, unsupported, size, exports, unknown, skipped } = s;
    return { imported, duplicates, removed, unsupported, size, exports, unknown, skipped };
  };
  const expected = { imported: 1, duplicates: 1, removed: 1, unsupported: 2, size: 1, exports: 1, unknown: 1, skipped: 7 };
  assert.deepEqual(counts(await status()), expected);
  const second = await fetch(site + '/api/register', {
    method: 'POST', headers: { origin: site, 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'otherowner', name: 'Other', password: randomUUID() }),
  });
  const isolated = await fetch(site + '/api/box', { headers: { cookie: second.headers.get('set-cookie')!.split(';')[0]! } });
  assert.equal(isolated.status, 200);
  assert.deepEqual(counts(await isolated.json() as ImportStatus), {
    imported: 0, duplicates: 0, removed: 0, unsupported: 0, size: 0, exports: 0, unknown: 0, skipped: 0,
  });
  assert.equal((await fetch(site + '/api/box')).status, 401);
  await restart();
  assert.deepEqual(counts(await status()), expected);
});

test('disconnect during an unfinished Box page cannot publish late imports', async t => {
  const { first, call, controls, restart } = await connectedWorkspace(t);
  const status = async () => (await call('box')).json() as Promise<ImportStatus>;
  let release!: () => void;
  controls.stall = new Promise<void>(resolve => { release = resolve; });
  const selected = await call('box/scope', { revision: first.revision, roots: ['10'], exclude: [] });
  const { revision } = await selected.json() as ImportStatus;
  const disconnect = call('box/disconnect', { revision });
  try {
    for (let i = 0; i < 100; i++) {
      if ((await status()).phase === 'removing') break;
      await delay(20);
    }
    assert.equal((await status()).phase, 'removing');
  } finally {
    release();
  }
  assert.equal((await disconnect).status, 200);
  await restart();
  const state = await status();
  assert.equal(state.status, 'off');
  assert.equal(state.selection, null);
  assert.equal(state.imported + state.skipped, 0);
  assert.equal(controls.downloads, 0);
});
test('Box reauthorization pauses only affected personal playback and preserves a saved result', async (t) => {
  const { first, call, controls, plans, upload } = await connectedWorkspace(t);
  const initial = await upload('room-01');
  assert.equal(initial.status, 201);
  const {recordingId: sourceId} = await initial.json() as {recordingId: string};
  await call('solo/settings', {enabled: true});
  async function waitForState(ready: (state: SoloState) => boolean) {
    for (let i = 0; i < 120; i++) {
      const state = await (await call('solo')).json() as SoloState;
      if (ready(state)) return state;
      await delay(150);
    }
    assert.fail('Personal search did not settle');
  }
  await waitForState(s => s.status === 'ready');
  const result = await (await call('solo/search', {
    sourceId, instantMs: 11000, question: 'The drawing', modelConsent: plannerConsentId(testPlanner.provider),
  })).json() as SoloResult;
  assert.equal(result.status, 'miss');
  await call('solo/wishes/' + result.wish!.id, {action: 'keep', deadlineAt: new Date(Date.now()+3600000).toISOString()});
  const scope = await call('box/scope', {revision: first.revision, roots: ['10'], exclude: []});
  const {revision} = await scope.json() as {revision: string};
  const ready = await waitForState(s => s.status === 'ready' && s.total === 2 && !!s.wishes[0]?.match);
  const match = ready.wishes[0]!.match!;
  const play = {
    playId: randomUUID(), sequence: 1, action: 'start', grantRevision: 1,
    source: match.sourceVersionId, grantAlias: match.targetVersionId,
  };
  assert.equal((await call('solo/playback', play)).status, 200);
  const waitForRetry = async () => {
    for (let i = 0; i < 100; i++) {
      const data = (await (await call('box')).json()) as {phase: string; revision: string};
      if (data.phase === 'retry') return data.revision;
      await delay(30);
    }
    assert.fail('Expected an incomplete second page');
  };
  // A transient outage alone leaves the last verified inventory in force.
  controls.offline = true;
  assert.equal((await call('box/check', {revision})).status, 200);
  assert.equal(await waitForRetry(), revision);
  assert.equal((await call('solo/playback', {...play, action: 'renew', sequence: 2})).status, 200);
  controls.denied = true;
  assert.equal((await call('box/check', {revision})).status, 200);
  await waitForRetry();
  const paused = await waitForState(s => s.status === 'collection');
  assert.equal((await call('solo/playback', {...play, action: 'renew', sequence: 3})).status, 503);
  assert.equal((await call('solo/playback', {...play, source: play.grantAlias, grantAlias: play.source})).status, 503);
  const library = await (await call('recordings')).json() as { items: { recordingId: string }[] };
  assert.deepEqual(library.items.map(i => i.recordingId), [sourceId]);
  assert.equal((await call('recordings/' + match.targetId + '/media')).status, 404);
  assert.equal((await call('recordings/' + sourceId + '/media')).status, 200);
  assert.equal(paused.wishes[0]!.match, null);
  assert.deepEqual(paused.discoveries, []);
  controls.denied = false;
  const connected = await call('box/connect', { grant: 'root_readonly' });
  const state = new URL(((await connected.json()) as { url: string }).url).searchParams.get('state');
  await call('box/callback?code=a&state=' + state);
  const next = await waitForRetry();
  assert.notEqual(next, revision);
  assert.equal((await call('solo/playback', {...play, action: 'reentry', sequence: 4})).status, 503);
  controls.offline = false;
  assert.equal((await call('box/check', {revision: next})).status, 200);
  const restored = await waitForState(s => s.status === 'ready');
  assert.deepEqual(restored.wishes, ready.wishes);
  assert.deepEqual(restored.discoveries, ready.discoveries);
  assert.equal((await call('solo/playback', {...play, playId: randomUUID()})).status, 200);
  assert.equal(plans(), 1);
  assert.equal(controls.downloads, 1);
});
test('upgrading Box receipts keeps one private copy and checks its alternative after exclusion', async (t) => {
  const { first, call, controls, upgrade } = await connectedWorkspace(t);
  controls.duplicate = true;
  async function choose(revision: string, exclude: string[]) {
    const result = await call('box/scope', {revision, roots: ['10'], exclude});
    assert.equal(result.status, 200);
    const status = async () => (await (await call('box')).json()) as {phase: string; revision: string; duplicates: number};
    let data = await status();
    for (let n = 0; n < 120 && data.phase === 'checking'; n++) {
      await delay(50);
      data = await status();
    }
    assert.equal(data.phase, 'current');
    return data;
  }
  const library = async () => ((await (await call('recordings')).json()) as {
    items: {versionId: string; recordingId: string; perspectiveLabel: string; fromBox: boolean; friends: string[]}[];
  }).items;
  const initial = await choose(first.revision, []);
  assert.equal(initial.duplicates, 1);
  assert.equal(controls.downloads, 2);
  const before = await library();
  assert.equal(before.length, 1);
  await upgrade();
  assert.deepEqual(await library(), before);
  assert.equal(controls.downloads, 2);
  const next = await choose(initial.revision, ['file:17']);
  assert.equal(next.duplicates, 0);
  assert.equal(controls.downloads, 3);
  const after = await library();
  assert.equal(after.length, 1);
  assert.equal(after[0]!.fromBox, true);
  assert.equal(after[0]!.perspectiveLabel, 'Second copy');
  assert.notEqual(after[0]!.versionId, before[0]!.versionId);
  assert.notEqual(after[0]!.recordingId, before[0]!.recordingId);
  assert.deepEqual(after[0]!.friends, []);
  assert.equal((await call('box/disconnect', {revision: next.revision})).status, 200);
  assert.equal((await library()).length, 0);
});
test('Box scope loss blocks a private speech hit and reimport cannot restore draft consent', async t => {
  let sends = 0;
  const { first, call, controls, plans, restart } = await connectedWorkspace(t, { speech: {
    transport: 'sprite', origin: adapterOrigin, signingKey: 'a'.repeat(64), token: 'proxy', seconds: 40,
    send: async url => {
      sends++;
      assert.equal(url, adapterOrigin + '/speech');
      return Response.json({ results: { channels: [{ alternatives: [{
        transcript: 'privado', words: [{ word: 'privado', start: 1, end: 1.5 }],
      }] }] } });
    },
  } });
  const sync = async (expected: string) => {
    const status = async () => (await call('box')).json() as Promise<ImportStatus>;
    for (let i = 0; i < 150 && (await status()).phase === 'checking'; i++) await delay(40);
    const current = await status();
    assert.equal(current.phase, expected);
    return current;
  };
  const scope = (revision: string, exclude: string[]) => call('box/scope', { revision, roots: ['10'], exclude });
  const memory = async () => (await (await call('solo')).json() as SoloState).memory!;
  const version = async () =>
    (await (await call('recordings')).json() as { items: { versionId: string }[] }).items[0]!.versionId;
  assert.equal((await scope(first.revision, [])).status, 200);
  const current = await sync('current');
  assert.equal(current.imported, 1);
  assert.equal(sends, 0);
  const route = 'solo/memory/speech';
  const input = { action: 'deepgram', versionId: await version(), revision: '', phrase: '', language: 'es' };
  const draft = await (await call(route, input)).json() as SpeechStatus;
  const find = { ...input, action: 'find', revision: draft.items[0]!.revision, phrase: 'privado' };
  assert.deepEqual((await (await call(route, find)).json() as { hits: number[] }).hits, [1000]);
  assert.doesNotMatch(JSON.stringify(await memory()), /privado/);
  controls.offline = true;
  assert.equal((await call('box/check', { revision: current.revision })).status, 200);
  await sync('retry');
  assert.equal((await memory()).paused, true);
  assert.equal((await call(route, find)).status, 409);
  controls.offline = false;
  assert.equal((await scope(current.revision, ['folder:11'])).status, 200);
  const narrowed = await sync('current');
  assert.equal(narrowed.imported, 0);
  assert.deepEqual((await memory()).speech!.items, []);
  await restart(db => {
    assert.equal(db.prepare('SELECT count(*) n FROM private_speech').get()!.n, 0);
    assert.equal(db.prepare('SELECT seconds FROM speech_usage').get()!.seconds, 20);
  });
  assert.equal((await scope(narrowed.revision, [])).status, 200);
  assert.equal((await sync('current')).imported, 1);
  const replacement = await version();
  assert.notEqual(replacement, input.versionId);
  assert.deepEqual((await memory()).speech!.items, []);
  assert.equal((await call(route, find)).status, 409);
  assert.equal((await call(route, { ...find, versionId: replacement })).status, 409);
  assert.equal(sends, 1);
  assert.equal(plans(), 0);
});

test('authenticated workspace imports a pinned MP4 privately and withdraws only its copy on disconnect', async (t) => {
  const { first, call, p, controls, plans } = await connectedWorkspace(t);
  assert.equal((await call('box/scope', { revision: null, roots: ['10'], exclude: [] })).status, 409);
  const choice = await call('box/scope', { revision: first.revision, roots: ['10'], exclude: [] });
  assert.equal(choice.status, 200);
  const { revision } = (await choice.json()) as { revision: string };
  let phase = '';
  for (let i = 0; i < 150; i++) {
    phase = ((await (await call('box')).json()) as { phase: string }).phase;
    if (phase !== 'checking') break;
    await delay(50);
  }
  assert.equal(phase, 'current');
  assert.equal(controls.downloads, 1);
  const library = async () => ((await (await call('recordings')).json()) as { items: unknown[] }).items;
  assert.equal((await library()).length, 1);
  controls.offline = true;
  // A failed page leaves the previous import in place. Never present this as complete coverage.
  assert.equal((await call('box/check', { revision })).status, 200);
  const readPhase = async () => ((await (await call('box')).json()) as { phase: string }).phase;
  for (let i = 0; i < 100 && (await readPhase()) === 'checking'; i++) await delay(30);
  assert.equal(await readPhase(), 'retry');
  const [{ recordingId }] = (await library()) as [{ recordingId: string }];
  const settings = await call('solo/settings', { enabled: true });
  assert.equal(((await settings.json()) as { status: string }).status, 'collection');
  const question = { instantMs: 11000, question: 'Who was laughing?', modelConsent: plannerConsentId(testPlanner.provider) };
  const solo = await call('solo/search', { ...question, sourceId: recordingId });
  assert.deepEqual(await solo.json(), { status: 'incomplete', match: null, wish: null });
  const create = await call('events', { action: 'create', name: 'Drawing class', consent: true });
  const eventId = ((await create.json()) as { events: [{ id: string }] }).events[0].id;
  assert.equal((await call('events', { action: 'request', eventId, recordingId, ...question })).status, 200);
  const eventWish = async () =>
    ((await (await call('events')).json()) as { events: [{ wishes: [{ status: string }] }] }).events[0].wishes[0];
  for (let i = 0; i < 100 && (await eventWish()).status === 'searching'; i++) await delay(30);
  assert.equal((await eventWish()).status, 'interrupted');
  assert.equal(plans(), 0);
  // Polling a slow check must not consume the owner's ability to change or revoke access.
  for (let i = 0; i < 16; i++) {
    const response = await call('box');
    assert.equal(response.status, 200);
    await response.body?.cancel();
  }
  const smaller = await call('box/scope', { revision, roots: ['10'], exclude: ['folder:11'] });
  assert.equal(smaller.status, 200);
  const narrowed = (await smaller.json()) as { revision: string };
  assert.equal((await library()).length, 0);
  assert.equal((await call('box/disconnect', { revision })).status, 409);
  assert.equal((await call('box/check', { revision })).status, 409);
  assert.equal((await call('box/scope', { revision, roots: ['0'], exclude: [] })).status, 409);
  controls.offline = false;
  for (let n = 0; n < 100; n++) {
    const state = (await (await call('box')).json()) as { phase: string };
    if (state.phase !== 'checking') break;
    await delay(20);
  }
  const again = await call('box/scope', { revision: narrowed.revision, roots: ['10'], exclude: [] });
  assert.equal(again.status, 200);
  const restored = (await again.json()) as { revision: string };
  for (let n = 0; n < 100 && !(await library()).length; n++) await delay(40);
  assert.equal((await library()).length, 1);
  assert.equal((await call('box/disconnect', { revision: restored.revision })).status, 200);
  assert.equal((await library()).length, 0);
  assert.equal(p.revoked.length, 1);
  assert.ok(fs.existsSync('fixtures/cleared/seat-01.mp4'));
});
test('a previous Box connection cannot alter a fresh connection before folder selection', async (t) => {
  const { first, call, p } = await connectedWorkspace(t);
  assert.equal((await call('box/disconnect', { revision: first.revision })).status, 200);
  // Both connections can have an empty selection. The earlier settings window
  // must never be able to write into, or remove, the replacement connection.
  const second = await call('box/connect', { grant: 'root_readonly' });
  const token = new URL(((await second.json()) as { url: string }).url).searchParams.get('state');
  assert.equal((await call('box/callback?code=a&state=' + token)).headers.get('location'), '/app?box=connected#recordings');
  const fresh = (await (await call('box')).json()) as { revision: string };
  assert.ok(fresh.revision && fresh.revision !== first.revision);
  assert.equal((await call('box/scope', { revision: first.revision, roots: ['0'], exclude: [] })).status, 409);
  assert.equal((await call('box/disconnect', { revision: first.revision })).status, 409);
  assert.equal(p.revoked.length, 1);
  assert.equal((await call('box/disconnect', { revision: fresh.revision })).status, 200);
  assert.equal(p.revoked.length, 2);
});
test('two Box owners refresh independently offline, bind state to a single active session and revoke independently', async (t) => {
  const db = database();
  t.after(() => db.close());
  const p = provider(),
    auth = ownerBoxAuth(db, origin, p.cfg, p.clock);
  const begin = (user: string) => {
    const url = new URL(auth.begin(user, 'session-' + user));
    assert.equal(url.origin, 'https://account.box.com');
    assert.equal(url.searchParams.get('scope'), 'root_readonly');
    assert.equal(url.searchParams.get('redirect_uri'), origin + '/api/box/callback');
    assert.ok(!url.href.includes(p.cfg.secret));
    return url.searchParams.get('state')!;
  };
  const a = begin('a'),
    b = begin('b');
  await assert.rejects(auth.finish('a', 'wrong', a, 'a', guard));
  await assert.rejects(auth.finish('b', 'session-b', a, 'a', guard));
  await auth.finish('a', 'session-a', a, 'a', guard);
  await assert.rejects(auth.finish('a', 'session-a', a, 'a', guard));
  await auth.finish('b', 'session-b', b, 'b', guard);
  await assert.rejects(auth.finish('c', 'session-c', begin('c'), 'a', guard));
  assert.equal(auth.status('c'), 'off');
  const stored = db.prepare('SELECT * FROM owner_box').all();
  assert.ok(!JSON.stringify(stored).includes('token-'));
  p.advance();
  const restarted = ownerBoxAuth(db, origin, p.cfg, p.clock);
  const read = (user: string) => restarted.read(restarted.identity(user), 'folders/0/items?limit=100');
  await Promise.all([read('a'), read('a'), read('b')]);
  assert.equal(p.calls(), 2);
  const old = restarted.identity('a');
  await restarted.disconnect('a');
  assert.equal(p.revoked.length, 2);
  assert.equal(restarted.status('a'), 'off');
  assert.throws(() => restarted.assert(old));
  await read('b');
  assert.ok(p.history.at(-1)?.endsWith('-b'));
  await restarted.finish('a', 'session-a', begin('a'), 'a', guard);
  assert.notEqual(restarted.identity('a').generation, old.generation);
  await assert.rejects(restarted.read(old, 'users/me?fields=id'));
});
test('Box connection fails closed for disabled setup, expired state, lost session and ciphertext copied to another owner', async (t) => {
  const db = database();
  t.after(() => db.close());
  assert.equal(ownerBoxConfig({}), undefined);
  assert.throws(() => ownerBoxConfig({ COUNTERSHOT_BOX_DISCOVERY: 'enabled' }));
  const p = provider(),
    auth = ownerBoxAuth(db, origin, p.cfg, p.clock);
  const state = (user: string) => new URL(auth.begin(user, 'session')).searchParams.get('state');
  const expired = state('a');
  p.advance();
  await assert.rejects(auth.finish('a', 'session', expired, 'a', guard));
  let live = true;
  await assert.rejects(
    auth.finish('a', 'session', state('a'), 'a', () => {
      if (!live) throw Error();
      live = false;
    }),
  );
  assert.equal(auth.status('a'), 'off');
  for (const user of ['a', 'b']) await auth.finish(user, 'session', state(user), user, guard);
  db.exec("UPDATE owner_box SET sealed=(SELECT sealed FROM owner_box WHERE username='a') WHERE username='b'");
  const through = p.history.length;
  await assert.rejects(auth.read(auth.identity('b'), 'users/me?fields=id'));
  assert.equal(p.history.length, through);
});

test('owned roots and full Box inventory respect nested exclusions, ownership and refresh', async t => {
  const db = database();
  t.after(() => db.close());
  const { p, controls } = tree();
  controls.extra = true;
  const auth = ownerBoxAuth(db, origin, p.cfg, p.clock);
  const state = new URL(auth.begin('a', 'session')).searchParams.get('state');
  await auth.finish('a', 'session', state, 'a', guard);
  const catalog = ownerBoxCatalog(db, auth);
  async function select(roots: string[], exclude: string[]) {
    await catalog.choose('a', catalog.job('a')?.revision ?? null, { roots, exclude });
    for (let i = 0; i < 10; i++) if (await catalog.step('a')) break;
    return catalog.snapshot('a').videos.map(v => v.item);
  }
  assert.deepEqual(await select(['11', '13'], []), ['17', '19']);
  p.advance();
  assert.deepEqual(await select(['0'], ['folder:11']), ['19']);
  assert.equal(p.calls(), 1);
  assert.deepEqual(await select(['0'], ['file:19']), ['17']);
  assert.deepEqual(await select(['13'], []), ['19']);
  await auth.disconnect('a');
  assert.throws(() => catalog.snapshot('a'));
});

test('narrowing supersedes an unfinished inventory, erases excluded metadata and permits a later version', async t => {
  const { first, call, controls, video, upload } = await connectedWorkspace(t);
  const status = async () => (await (await call('box')).json()) as { phase: string; revision: string };
  async function settled() {
    for (let n = 0; n < 150; n++) {
      const s = await status();
      if (s.phase === 'current') return s;
      await delay(40);
    }
    assert.fail('Box did not settle');
  }
  const items = async () => (await (await call('recordings')).json() as {
    items: { recordingId: string; fromBox?: boolean }[];
  }).items;
  assert.equal((await upload('room-01')).status, 201);
  await call('box/scope', { revision: first.revision, roots: ['0'], exclude: [] });
  const { revision } = await settled();
  const old = (await items()).find(i => i.fromBox)!;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  controls.stall = gate;
  try {
    await call('box/check', { revision });
    assert.equal((await status()).phase, 'checking');
    const result = await call('box/scope', { revision, roots: ['0'], exclude: ['folder:11'] });
    assert.equal(result.status, 200);
    assert.equal((await items()).length, 1);
    assert.equal((await call('recordings/' + old.recordingId + '/media')).status, 404);
  } finally {
    release();
  }
  const next = await settled();
  video.file_version.id = '322';
  await call('box/scope', { revision: next.revision, roots: ['11'], exclude: [] });
  const restored = await settled();
  assert.notEqual((await items()).find(i => i.fromBox)!.recordingId, old.recordingId);
  assert.equal(controls.downloads, 2);
  await call('box/disconnect', { revision: restored.revision });
  assert.deepEqual((await items()).map(i => !!i.fromBox), [false]);
});

test('signed delivery distinguishes a denied download from a verified unreadable file and a size limit', async t => {
  const { call, first, p, video } = await connectedWorkspace(t);
  const request = p.cfg.request;
  const bytes = Buffer.alloc(64);
  video.size = bytes.length;
  video.sha1 = createHash('sha1').update(bytes).digest('hex');
  let denied = true;
  p.cfg.request = async (url, options) => {
    if (new URL(String(url)).hostname !== 'dl.boxcloud.com') return request(url, options);
    return denied ? new Response(null, { status: 403 }) : new Response(bytes);
  };
  async function settled() {
    for (let i = 0; i < 120; i++) {
      const result = await (await call('box')).json() as ImportStatus;
      if (result.phase !== 'checking') return result;
      await delay(40);
    }
    assert.fail('Box check did not finish');
  }
  await call('box/scope', { revision: first.revision, roots: ['10'], exclude: [] });
  const blocked = await settled();
  assert.equal(blocked.phase, 'download_denied');
  assert.equal(blocked.skipped, 0);
  denied = false;
  await call('box/check', { revision: blocked.revision });
  const unreadable = await settled();
  assert.equal(unreadable.phase, 'skipped');
  assert.equal(unreadable.unsupported, 1);
  video.file_version.id = '323';
  video.size = 30 * 1024 * 1024;
  await call('box/check', { revision: blocked.revision });
  const large = await settled();
  assert.equal(large.size, 1);
  assert.equal(large.unsupported, 0);
  assert.equal(large.skipped, 1);
});

test('a read-only Box download denial explains how to recover without claiming a miss', async t => {
  const { call, first, controls } = await connectedWorkspace(t);
  controls.downloadDenied = true;
  await call('box/scope', { revision: first.revision, roots: ['10'], exclude: [] });
  const status = async () => await (await call('box')).json() as { phase: string; revision: string };
  for (let n = 0; n < 100 && (await status()).phase === 'checking'; n++) await delay(30);
  const { phase, revision, unsupported, skipped } = await (await call('box')).json() as ImportStatus;
  assert.equal(phase, 'download_denied');
  assert.equal(unsupported, 0);
  assert.equal(skipped, 0);
  assert.equal(controls.downloads, 0);
  assert.equal((await (await call('solo/settings', { enabled: true })).json() as SoloState).status, 'collection');
  assert.equal((await call('box/scope', { revision, roots: ['10'], exclude: ['file:17'] })).status, 200);
  for (let n = 0; n < 100 && (await status()).phase === 'checking'; n++) await delay(30);
  assert.equal((await status()).phase, 'current');
});
