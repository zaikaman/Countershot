import { createServer } from 'node:http';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { demoApplication } from '../../server/demo/service.js';
import { DEFAULT_MEDIA_LIMITS } from '../../server/media/limits.js';
import { readFixtures } from '../../server/store/fixtures.js';
import { clearedMedia, requireEmptyInput } from '../../server/demo/inputs.js';
import { findAngle, indexVideo } from '../../server/personal-match.js';
import { fakeIndex } from '../support/pinecone.js';
import { testFolder } from '../support/demo-box.js';
import type { SoloState } from '../../shared/solo.js';
import type { DemoProgress } from '../../shared/demo-checks.js';
import type { EventHome } from '../../shared/events.js';
import { setTimeout as delay } from 'node:timers/promises';

test('visitor intake rejects edited audio/video, changed cues and misplaced owner roles', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'visitor-inputs-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync('fixtures/reveal', root, { recursive: true });
  for (const name of ['clue.mp4', 'guess.json']) {
    const file = path.join(root, name);
    fs.appendFileSync(file, ' ');
    await assert.rejects(readFixtures(root, DEFAULT_MEDIA_LIMITS, 'visitor'), /Changed sample/);
    fs.copyFileSync(path.join('fixtures/reveal', name), file);
  }
  const receipt = path.join(root, 'manifest.json');
  const data = JSON.parse(fs.readFileSync(receipt, 'utf8'));
  data.items[0].ownerRole = 'b';
  fs.writeFileSync(receipt, JSON.stringify(data));
  await assert.rejects(readFixtures(root, DEFAULT_MEDIA_LIMITS, 'visitor'), /Incomplete sample/);
});

test('cleared discovery, waiting and review windows have independent camera evidence', async (t) => {
  const { files: meeting, visitor, choices } = await clearedMedia();
  assert.equal(meeting.length, 5);
  assert.deepEqual(choices.map(c => c.id).sort(), ['seat-01', 'seat-02']);
  const files = [...meeting, ...visitor.files];
  const guard = () => t.signal.throwIfAborted();
  async function index(alias: string) {
    const file = files.find((f) => path.basename(f.privatePath, '.mp4') === alias);
    assert.ok(file, alias);
    return indexVideo({
      ...file, recordingId: alias, versionId: alias, collectionAlias: 'private',
      isCurrent: true, supersededAt: null, createdAt: new Date(0).toISOString(),
    }, guard);
  }
  await t.test('the balloon pop finds the family, never the later celebration', async () => {
    const clue = await index('clue'), guess = await index('guess'), other = await index('balloon');
    const window = { startMs: 1000, instantMs: 6300, endMs: 9000 };
    const wrong = await findAngle(clue, [other], window, guard);
    assert.equal(wrong.match, null);
    const challenge = { startMs: 0, instantMs: 4300, endMs: 8000 };
    const library = [clue, guess, await index('seat-02'), await index('room-01'), await index('room-02')];
    assert.deepEqual(await findAngle(other, library, challenge, guard), { status: 'ambiguous', match: null });
    assert.deepEqual(await findAngle(other, library, { startMs: 3000, instantMs: 7000, endMs: 11000 }, guard),
      { status: 'weak', match: null });
    const { match } = await findAngle(clue, [other, guess], window, guard);
    assert.equal(match?.targetVersionId, 'guess');
    // The independently measured pop in the second track trails the first by about 342 ms.
    assert.ok(match && Math.abs(match.offsetMs - 342) < 100);
    t.diagnostic(`Reveal: ${match.offsetMs} ms, ${match.supportCount} anchors. After the pop: ${wrong.status}`);
  });
  const drawing = await index('room-01');
  const table = await index('room-02');
  const question = await index('room-03');
  const across = await index('seat-01');
  const board = await index('seat-02');
  const feature = { startMs: 2000, instantMs: 7100, endMs: 10000 };
  const waiting = { startMs: 1200, instantMs: 5200, endMs: 9200 };
  const review = { startMs: 10400, instantMs: 14400, endMs: 18400 };
  assert.ok(feature.endMs < review.startMs);

  await t.test('withheld, wrong take and unrelated question never grant an angle', async () => {
    assert.deepEqual(await findAngle(drawing, [], waiting, guard), { status: 'miss', match: null });
    assert.deepEqual(await findAngle(drawing, [board], waiting, guard), { status: 'ambiguous', match: null });
    const absent = await findAngle(question, [across, board],
      { startMs: 1000, instantMs: 5000, endMs: 9000 }, guard);
    assert.ok(['weak', 'ambiguous', 'miss'].includes(absent.status));
    assert.equal(absent.match, null);
  });

  await t.test('a second ID for the same bytes cannot supply a second camera', async () => {
    const copy = { ...board, video: { ...board.video, recordingId: 'copy', versionId: 'other-version' } };
    assert.deepEqual(await findAngle(board, [copy], feature, guard), { status: 'miss', match: null });
    const result = await findAngle(board, [copy, table], feature, guard);
    assert.equal(result.match?.targetVersionId, table.video.versionId);
  });

  // The countdown camera starts two seconds later. The garden view starts two seconds earlier.
  for (const [name, source, target, window, offset] of [
    ['early countdown', board, table, feature, -2000],
    ['late arrival', drawing, across, waiting, 2000],
    ['later review', board, table, review, -2000],
  ] as const) {
    await t.test(name, async () => {
      const { status, match } = await findAngle(source, [question, target], window, guard);
      assert.equal(status, 'matched');
      assert.ok(match);
      assert.equal(match.targetVersionId, target.video.versionId);
      assert.equal(match.instantMs, window.instantMs);
      assert.ok(match.startMs <= window.instantMs && window.instantMs < match.endMs);
      assert.ok(Math.abs(match.offsetMs - offset) < 100, String(match.offsetMs));
      t.diagnostic(`${name}: ${match.offsetMs} ms, ${match.supportCount} anchors`);
    });
  }
});

test('visitor admission checks fresh ownership and sharing in one folder read before listing', async () => {
  const { box, flags } = testFolder();
  const request = box.request;
  let reads = 0, listings = 0;
  box.request = async (url, init) => {
    const target = new URL(url);
    if (target.pathname.endsWith('/folders/' + box.folder)) {
      reads++;
      assert.match(target.searchParams.get('fields')!, /has_collaborations/);
    }
    if (target.pathname.endsWith('/items')) listings++;
    return request(url, init);
  };
  await requireEmptyInput(box);
  assert.equal(reads, 1);
  flags.shared = true;
  await assert.rejects(requireEmptyInput(box));
  assert.equal(reads, 2);
  assert.equal(listings, 1);
});

type Session = DemoProgress & {
  csrf: string;
  choices: { preview: string }[];
  event: { recordingId: string; versionId: string }[];
  catalog: {
    recordings: { recordingId: string; versionId: string; perspectiveLabel: string }[];
    challenge?: { versionId: string; instantMs: number };
  };
}

test('two independent visitors, no arbitrary input, stale role and reset, and no access to another visitor’s media', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-visitors-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const bound = server.address();
  assert.ok(bound && typeof bound !== 'string');
  const origin = 'http://127.0.0.1:' + bound.port;
  const providers = [testFolder('201'), testFolder('202')];
  const { index, state } = fakeIndex();
  const stopAt = Date.now() + 3600000;
  let offset = 0;
  const boot = () =>
    demoApplication(
      root,
      origin,
      { boxes: providers.map((p) => p.box), index },
      stopAt,
      () => Date.now() + offset,
    );
  let service = await boot();
  server.on('request', service.app);
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await service.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const call = (route: string, cookie = '', csrf = '', body?: object, site = origin) =>
    fetch(origin + '/api/' + route, {
      headers: { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json', origin: site },
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    });
  const start = async (cookie = '') => {
    const response = await call('demo/start', cookie, '', {});
    assert.equal(response.status, 200);
    const data = (await response.json()) as Session;
    assert.equal(JSON.stringify(data).includes('sprite.internal'), false);
    return { ...data, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? cookie };
  };
  const opening = await call('demo/start', '', '', { opening: true });
  assert.equal(opening.status, 200);
  assert.equal(opening.headers.get('content-encoding'), null);
  const provisional = await opening.json() as Omit<Session, 'current'> & { current: string; prepared?: unknown };
  assert.equal(provisional.current, 'preparing');
  assert.equal(provisional.role, 'a');
  assert.equal(provisional.prepared, undefined);
  assert.deepEqual(provisional.event, []);
  assert.deepEqual(provisional.checks, []);
  const cookie = opening.headers.get('set-cookie')!.split(';')[0]!;
  assert.equal((await call('demo/session', cookie)).status, 401);
  const [ready, two] = await Promise.all([call('demo/session', cookie, provisional.csrf), start()]);
  assert.equal(ready.status, 200);
  const one = { ...await ready.json() as Session, cookie };
  assert.equal(one.csrf, provisional.csrf);
  assert.deepEqual(one.catalog.recordings, provisional.catalog.recordings);
  assert.equal((await call('demo/session', two.cookie, provisional.csrf)).status, 401);
  const events = async (v: typeof one) => {
    const response = await call('events', v.cookie, v.csrf);
    assert.equal(response.status, 200);
    return ((await response.json()) as EventHome).events[0]!;
  };
  assert.notEqual((await events(one)).id, (await events(two)).id);
  assert.equal(
    (
      await call('events', one.cookie, one.csrf, {
        action: 'invite',
        eventId: (await events(one)).id,
        revision: 1,
      })
    ).status,
    403,
  );
  assert.notEqual(one.cookie, two.cookie);
  const busy = await call('demo/start', '', '', {});
  assert.equal(busy.status, 503);
  assert.ok(Date.parse(((await busy.json()) as { retryAt: string }).retryAt) > Date.now());
  assert.equal((await fetch(origin + '/assets/seat-01-DOkObdcH.mp4')).status, 404);
  assert.equal((await call('demo/add', one.cookie, one.csrf, { choice: 'seat-01' })).status, 403);
  assert.equal((await call('demo/choice/seat-01', one.cookie)).status, 403);
  assert.equal((await call('demo/reset', one.cookie, two.csrf, {})).status, 403);
  assert.equal((await call('demo/reset', one.cookie, one.csrf, {}, 'https://invalid.example')).status, 403);
  assert.equal(one.catalog.recordings.length, 6);
  assert.deepEqual(one.catalog.challenge, {
    versionId: one.catalog.recordings.find(item => item.perspectiveLabel === 'After the pop')!.versionId,
    instantMs: 4300,
  });
  assert.notEqual(one.catalog.challenge?.versionId, two.catalog.challenge?.versionId);
  for (const item of [one.event[0]!, ...one.catalog.recordings]) {
    const url = 'recordings/' + item.recordingId + '/media?version=' + item.versionId;
    assert.equal((await call(url, two.cookie)).status, 403);
    const original = await call(url, one.cookie);
    assert.equal(original.status, 200);
    await original.body!.cancel();
  }
  const changed = await call('demo/role', one.cookie, one.csrf, { role: 'b', open: true });
  assert.equal(changed.status, 200);
  const jo = await changed.json() as Session & { initial?: unknown; openingState?: unknown };
  assert.equal(jo.role, 'b');
  assert.equal(jo.initial, undefined);
  assert.equal(jo.openingState, undefined);
  assert.notEqual(jo.csrf, one.csrf);
  assert.equal((await call('demo/session', one.cookie, one.csrf)).status, 401);
  assert.equal((await call('demo/reset', one.cookie, one.csrf, {})).status, 403);
  const switched = await start(one.cookie);
  assert.equal(switched.csrf, jo.csrf);
  assert.equal(switched.catalog.recordings.length, 2);
  assert.equal(switched.catalog.challenge, undefined);
  assert.equal((await call('demo/add', switched.cookie, switched.csrf, { choice: 'guess' })).status, 403);
  for (const v of one.catalog.recordings) {
    assert.equal((await call('recordings/' + v.recordingId + '/media?version=' + v.versionId, switched.cookie)).status, 403);
  }
  for (let i = 0; i < 90; i++) {
    if (
      (await events(switched)).reviews.length &&
      (await events(two)).wishes.every((w) => w.status !== 'searching')
    )
      break;
    await delay(300);
  }
  const prepared = await events(switched);
  assert.equal(prepared.reviews.length, 1);
  assert.equal(prepared.reviews[0]!.state, 'pending');
  assert.equal(prepared.wishes.length, 0);
  const otherSearch = await events(two);
  const library = async (v: typeof one) => {
    const response = await call('solo', v.cookie, v.csrf);
    assert.equal(response.status, 200);
    return await response.json() as SoloState;
  };
  let scan = await library(two);
  for (let i = 0; scan.status === 'indexing' && i < 80; i++) {
    await delay(250);
    scan = await library(two);
  }
  assert.equal(scan.status, 'ready');
  assert.equal(scan.discoveries.length, 1);
  const automatic = scan.discoveries[0]!;
  assert.equal(automatic.sampleComparisons, 5);
  assert.equal(automatic.instantMs, 7100);
  assert.ok(Math.abs(automatic.offsetMs + 2000) < 100);
  assert.deepEqual((await library(two)).discoveries, [automatic]);
  assert.deepEqual((await library(switched)).discoveries, []);
  const saved = (await (await call('wishes', two.cookie, two.csrf)).json()) as {
    items: { keepLooking: boolean; state: string }[];
  };
  assert.equal(saved.items.filter((w) => w.keepLooking && w.state === 'waiting').length, 1);
  assert.equal(otherSearch.moments.length, 0);
  const proposal = prepared.reviews[0]!;
  const decline = { action: 'decline', clipId: proposal.id, revision: proposal.revision };
  assert.equal((await call('events', two.cookie, two.csrf, decline)).status, 404);
  assert.equal((await call('events', one.cookie, switched.csrf, decline)).status, 200);
  assert.equal((await events(switched)).reviews.length, 0);
  const preview = 'demo/choice/' + switched.choices[0]!.preview;
  assert.equal((await call('demo/status', one.cookie, one.csrf)).status, 401);
  const video = await call(preview, one.cookie);
  assert.equal(video.status, 200);
  await video.body?.cancel();
  assert.equal((await call('demo/choice/seat-01', one.cookie)).status, 403);
  assert.equal((await call('demo/role', two.cookie, two.csrf, { role: 'b' })).status, 200);
  assert.equal((await call(preview, two.cookie)).status, 403);
  const other = await start(two.cookie);
  assert.equal((await events(other)).reviews.length, 1);
  assert.equal((await call('demo/role', two.cookie, other.csrf, { role: 'a' })).status, 200);
  assert.equal(switched.role, 'b');
  assert.equal(switched.event.length, 0);
  assert.equal((await call('wishes', one.cookie)).status, 403);
  assert.equal(
    (await call('demo/add', one.cookie, switched.csrf, { choice: 'seat-01', folder: '201' })).status,
    400,
  );
  assert.equal((await call('demo/add', one.cookie, switched.csrf, { choice: 'room-01' })).status, 403);
  assert.equal((await call('recordings', one.cookie, switched.csrf, {})).status, 403);
  assert.equal((await call('demo/role', one.cookie, switched.csrf, { role: 'a' })).status, 200);
  const alex = await start(one.cookie);
  assert.equal((await call('demo/role', one.cookie, alex.csrf, { role: 'b' })).status, 200);
  const back = await start(one.cookie);
  assert.equal((await call(preview, one.cookie)).status, 403);
  assert.equal((await call('demo/reset', one.cookie, back.csrf, {})).status, 200);
  assert.equal((await call('demo/status', one.cookie)).status, 401);
  assert.equal((await call('demo/status', two.cookie)).status, 200);
  await service.tick();
  const next = await start();
  assert.notEqual(next.event[0]!.recordingId, one.event[0]!.recordingId);
  assert.equal(
    (
      await call(
        'recordings/' + one.event[0]!.recordingId + '/media?version=' + one.event[0]!.versionId,
        next.cookie,
      )
    ).status,
    403,
  );
  assert.deepEqual((await start(two.cookie)).event, two.event);
  assert.ok(providers.every((p) => p.flags.uploads === 0));
  const add = async (choice: string) => {
    assert.equal((await call('demo/add', next.cookie, next.csrf, { choice })).status, 202);
    await service.tick();
    const checks = (await (await call('demo/status', next.cookie, next.csrf)).json()) as {
      checks: { status: string; outcome: string }[];
    };
    return checks.checks.at(-1)!;
  };
  assert.equal((await call('demo/role', next.cookie, next.csrf, { role: 'b' })).status, 200);
  next.csrf = (await start(next.cookie)).csrf;
  const wrong = await add('seat-02');
  assert.equal(wrong.status, 'completed');
  assert.equal(wrong.outcome, 'waiting');
  const first = await start(next.cookie);
  assert.equal(first.role, 'b');
  assert.equal(first.checks[0]?.comparedRecordings, 1);
  const right = await add('seat-01');
  assert.equal(right.status, 'completed');
  assert.equal(right.outcome, 'review');
  const reopened = await start(next.cookie);
  assert.equal(reopened.role, 'b');
  assert.equal(reopened.current, 'review');
  assert.equal(reopened.checks[0]?.reason, 'ambiguous');
  assert.ok(reopened.checks.every(c => c.arrived));
  assert.deepEqual(reopened.checks.map(c => c.comparedRecordings), [undefined, 2]);
  assert.doesNotMatch(JSON.stringify(reopened.checks), /generation|expanded|retrieval|winner|score|rival|comparisonMs|firstHits/i);
  const calls = state.calls.filter(c => c.body.fusion).length;
  const progress = async (v: typeof next) =>
    (await (await call('demo/status', v.cookie, v.csrf)).json()) as DemoProgress;
  assert.deepEqual((await progress(reopened)).checks, reopened.checks);
  assert.deepEqual((await start(two.cookie)).checks, []);
  assert.equal((await call('demo/add', reopened.cookie, reopened.csrf, { choice: 'seat-01' })).status, 202);
  await service.tick();
  assert.deepEqual((await progress(reopened)).checks, reopened.checks);
  assert.equal(state.calls.filter(c => c.body.fusion).length, calls);
  assert.equal(reopened.checks.find((c) => c.choice === 'seat-01')?.outcome, 'review');
  assert.equal(reopened.checks.find((c) => c.choice === 'seat-02')?.outcome, 'waiting');
  assert.equal(
    ((await (await call('reviews', next.cookie, next.csrf)).json()) as { items: unknown[] }).items.length,
    1,
  );
  assert.equal((await call('demo/role', next.cookie, reopened.csrf, { role: 'a' })).status, 200);
  const requester = await start(next.cookie);
  assert.equal(requester.checks.length, 2);
  assert.equal(requester.role, 'a');
  assert.equal((await call('demo/status', reopened.cookie, reopened.csrf)).status, 401);
  assert.deepEqual((await progress(requester)).checks, requester.checks);
  for (const c of requester.checks)
    assert.deepEqual(Object.keys(c).sort(), [
      'attempt', 'checked', 'outcome', 'queued', ...(c.reason ? ['reason'] : []),
      'retry', 'started', 'status', 'uncertain',
    ]);
  // Leave without resetting. On restart the expired session must be denied even
  // while Box blocks erasure. Only the clean folder may be reused.
  assert.equal(
    providers.reduce((n, p) => n + p.data.size, 0),
    2,
  );
  assert.ok(state.docs.size > 0);
  server.removeListener('request', service.app);
  await service.stop();
  offset += 61 * 60000;
  service = await boot();
  server.on('request', service.app);
  assert.equal((await call('demo/status', next.cookie)).status, 401);
  await service.tick();
  assert.equal(state.docs.size, 0);
  assert.equal(service.slots.unused().length, 1);
  assert.equal(service.slots.counts()[0]?.status, 'quarantine');
  assert.equal(
    providers.reduce((n, p) => n + p.data.size, 0),
    2,
  );
  for (const p of providers) p.flags.deletion = true;
  offset += 16000;
  await service.tick();
  assert.equal(service.slots.unused().length, 2);
  assert.ok(providers.every((p) => p.data.size === 0));
  assert.ok(fs.readdirSync(root).every((name) => !name.startsWith('visit-')));
  assert.equal((await call('demo/status', next.cookie)).status, 401);
});

test('admission reserves both prepared decisions, preserves returns and rejects an unfunded visit', async (t) => {
  const { meteredPlanner } = await import('../../server/agent/budget.js');
  const { demoWatchdog } = await import('../../server/demo/watchdog.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-demo-meter-'));
  const server = createServer();
  let dispatched = 0;
  const provider = createServer((req, res) => {
    req.resume();
    dispatched++;
    res.end(
      JSON.stringify({
        choices: [{ finish_reason: 'stop', message: { content: '{"action":"whole"}' } }],
        usage: { prompt_tokens: 212, completion_tokens: 9 },
      }),
    );
  });
  async function listen(s: ReturnType<typeof createServer>) {
    await new Promise<void>((resolve) => s.listen(0, '127.0.0.1', resolve));
    const bound = s.address();
    assert.ok(bound && typeof bound !== 'string');
    return 'http://127.0.0.1:' + bound.port;
  }
  const origin = await listen(server);
  const endpoint = await listen(provider);
  const planner = meteredPlanner(
    path.join(root, 'meter.sqlite'),
    {
      provider: 'local-test',
      model: 'test',
      mode: 'gateway',
      endpoint: async () => endpoint,
    },
    4,
  );
  let now = Date.now();
  const release = 'a'.repeat(64);
  const watchdog = demoWatchdog(
    () => release,
    () => now,
  );
  const service = await demoApplication(
    path.join(root, 'demo'),
    origin,
    {
      boxes: [testFolder('400').box, testFolder('401').box],
      index: fakeIndex().index,
    },
    now + 3600000,
    Date.now,
    undefined,
    undefined,
    planner,
    watchdog,
  );
  server.on('request', service.app);
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await service.stop();
    await planner.close();
    provider.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const start = (cookie = '') =>
    fetch(origin + '/api/demo/start', {
      method: 'POST',
      headers: { cookie, origin, 'content-type': 'application/json' },
      body: '{}',
    });
  assert.deepEqual(await (await fetch(origin + '/health')).json(), { demo: true, release });
  assert.equal((await fetch(origin + '/ready')).status, 503);
  const response = await start();
  assert.equal(response.status, 200);
  const { csrf } = (await response.json()) as Session;
  const cookie = response.headers.get('set-cookie')!.split(';')[0]!;
  for (let i = 0; i < 100 && dispatched < 2; i++) await delay(100);
  assert.equal(dispatched, 2);
  assert.equal((await start()).status, 503);
  assert.equal(service.slots.unused().length, 1);
  assert.equal((await start(cookie)).status, 200);
  assert.equal(dispatched, 2);
  assert.equal(
    (
      await fetch(origin + '/api/demo/reset', {
        method: 'POST',
        headers: {
          cookie,
          origin,
          'content-type': 'application/json',
          'x-csrf-token': csrf,
        },
        body: '{}',
      })
    ).status,
    200,
  );
  await service.tick();
  assert.equal(planner.capacity().free, 2);
  assert.equal((await start()).status, 503);
  assert.equal(service.slots.unused().length, 2);
  now += 121000;
  assert.equal(watchdog.inspect().responsive, false);
  assert.equal((await fetch(origin + '/health')).status, 200);
  assert.equal(watchdog.inspect().responsive, true);
  assert.equal((await fetch(origin + '/health')).status, 200);
  fs.writeFileSync(path.join(root, 'demo', 'STOP'), '');
  assert.equal((await fetch(origin + '/health')).status, 503);
});

test('no-allocation entry checks handle full pool, valid return, duplicate start, role switch, reset, expiry and stop', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-demo-resume-'));
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const bound = server.address();
  assert.ok(bound && typeof bound !== 'string');
  const origin = 'http://127.0.0.1:' + bound.port;
  const box = testFolder('501');
  box.flags.deletion = true;
  let offset = 0;
  const service = await demoApplication(
    path.join(root, 'demo'),
    origin,
    { boxes: [box.box], index: fakeIndex().index },
    Date.now() + 3600000,
    () => Date.now() + offset,
    undefined,
    undefined,
    undefined,
    undefined,
    'http://127.0.0.1:4100',
  );
  server.on('request', service.app);
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await service.stop();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  });

  // Landing page, health, ready, resume and allowlisted images allocate zero slots.
  assert.equal((await fetch(origin + '/health')).status, 200);
  const ready = await fetch(origin + '/ready');
  assert.equal(ready.status, 503);
  assert.deepEqual(await ready.json(), { ready: false, availability: 'available' });
  const emptyResume = await fetch(origin + '/api/demo/resume');
  assert.equal(emptyResume.status, 200);
  assert.equal(emptyResume.headers.get('set-cookie'), null);
  assert.equal(emptyResume.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await emptyResume.json(), { active: false, accountOrigin: 'http://127.0.0.1:4100' });
  assert.equal((await fetch(origin + '/api/demo/resume', { headers: { cookie: 'countershot_demo=not-hex' } })).status, 200);
  for (const name of ['jump', 'reaction', 'parents', 'family', 'splash']) {
    const img = await fetch(origin + '/entry-media/' + name + '.webp');
    assert.equal(img.status, 200, name);
    assert.equal(img.headers.get('content-type'), 'image/webp');
    assert.equal(img.headers.get('set-cookie'), null);
    await img.body?.cancel();
  }
  for (const file of ['seat-02.mp4', 'room-02.mp4', '1516483638261-f4dbaf036963.jpg',
    '1511632765486-a01980e01a18.jpg', '1524250502761-1ac6f2e30d43.jpg']) {
    const asset = await fetch(origin + '/entry-media/' + file, { headers: { Range: 'bytes=0-15' } });
    assert.equal(asset.status, 206, file);
    assert.equal(asset.headers.get('set-cookie'), null);
    assert.equal(asset.headers.get('content-type'), file.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg');
    const source = file.endsWith('.mp4') ? 'fixtures/party/' : 'web/src/photos/';
    assert.deepEqual(Buffer.from(await asset.arrayBuffer()), fs.readFileSync(source + file).subarray(0, 16));
  }
  for (const file of ['seat-01.mp4', 'room-01.mp4', 'room-03.mp4', 'balloon.mp4', 'seat-02.json']) {
    assert.equal((await fetch(origin + '/entry-media/' + file)).status, 404);
  }
  assert.equal((await fetch(origin + '/entry-media/seat-01.webp')).status, 404);
  assert.equal((await fetch(origin + '/entry-media/other.png')).status, 404);
  assert.equal((await fetch(origin + '/entry-media/../package.json')).status, 404);
  assert.equal(service.slots.unused().length, 1);

  // Resume-only POST must never allocate even when called directly without a session.
  const noSessionResumeStart = await fetch(origin + '/api/demo/start', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ resume: true }),
  });
  assert.equal(noSessionResumeStart.status, 401);
  assert.equal(service.slots.unused().length, 1);

  // Duplicate concurrent explicit starts with an existing session reuse one slot.
  const firstStart = await fetch(origin + '/api/demo/start', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(firstStart.status, 200);
  const first = (await firstStart.json()) as Session;
  const cookie = firstStart.headers.get('set-cookie')!.split(';')[0]!;
  assert.equal(service.slots.unused().length, 0);

  // Pool is full: stranger sees full + active: false; returning visitor sees active: true.
  const fullReady = await (await fetch(origin + '/ready')).json();
  assert.deepEqual(fullReady, { ready: false, availability: 'full' });
  assert.deepEqual(await (await fetch(origin + '/api/demo/resume')).json(), {
    active: false,
    accountOrigin: 'http://127.0.0.1:4100',
  });
  const strangerResume = await fetch(origin + '/api/demo/start', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ resume: true }),
  });
  assert.equal(strangerResume.status, 401);

  const validResume = (await (await fetch(origin + '/api/demo/resume', { headers: { cookie } })).json()) as Record<
    string,
    unknown
  >;
  assert.deepEqual(Object.keys(validResume).sort(), ['accountOrigin', 'active', 'expiry', 'role']);
  assert.equal(validResume.active, true);
  assert.equal(validResume.role, 'a');

  const [dupA, dupB] = await Promise.all([
    fetch(origin + '/api/demo/start', {
      method: 'POST',
      headers: { cookie, origin, 'content-type': 'application/json' },
      body: JSON.stringify({ resume: true }),
    }),
    fetch(origin + '/api/demo/start', {
      method: 'POST',
      headers: { cookie, origin, 'content-type': 'application/json' },
      body: JSON.stringify({ resume: true }),
    }),
  ]);
  assert.equal(dupA.status, 200);
  assert.equal(dupB.status, 200);
  assert.equal(service.slots.active().length, 1);

  // Role switch reflects immediately in read-only resume check without exposing CSRF or secrets.
  const switchRes = await fetch(origin + '/api/demo/role', {
    method: 'POST',
    headers: { cookie, origin, 'x-csrf-token': first.csrf, 'content-type': 'application/json' },
    body: JSON.stringify({ role: 'b', open: true }),
  });
  assert.equal(switchRes.status, 200);
  const jo = (await switchRes.json()) as Session;
  const joResume = (await (await fetch(origin + '/api/demo/resume', { headers: { cookie } })).json()) as Record<
    string,
    unknown
  >;
  assert.equal(joResume.active, true);
  assert.equal(joResume.role, 'b');

  // Reset retires the visit; resume reports inactive and resume-only start refuses allocation.
  assert.equal(
    (
      await fetch(origin + '/api/demo/reset', {
        method: 'POST',
        headers: { cookie, origin, 'x-csrf-token': jo.csrf, 'content-type': 'application/json' },
        body: '{}',
      })
    ).status,
    200,
  );
  assert.deepEqual(await (await fetch(origin + '/api/demo/resume', { headers: { cookie } })).json(), {
    active: false,
    accountOrigin: 'http://127.0.0.1:4100',
  });
  assert.equal(
    (
      await fetch(origin + '/api/demo/start', {
        method: 'POST',
        headers: { cookie, origin, 'content-type': 'application/json' },
        body: JSON.stringify({ resume: true }),
      })
    ).status,
    401,
  );

  // Finish cleanup, start another visit, expire it, and verify resume reports inactive.
  await service.tick();
  const secondStart = await fetch(origin + '/api/demo/start', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(secondStart.status, 200);
  const secondCookie = secondStart.headers.get('set-cookie')!.split(';')[0]!;
  offset += 61 * 60000;
  assert.deepEqual(await (await fetch(origin + '/api/demo/resume', { headers: { cookie: secondCookie } })).json(), {
    active: false,
    accountOrigin: 'http://127.0.0.1:4100',
  });

  // STOP closes health, ready and resume.
  fs.writeFileSync(path.join(root, 'demo', 'STOP'), '');
  assert.equal((await fetch(origin + '/health')).status, 503);
  assert.deepEqual(await (await fetch(origin + '/ready')).json(), { ready: false, availability: 'unavailable' });
  assert.deepEqual(await (await fetch(origin + '/api/demo/resume', { headers: { cookie: secondCookie } })).json(), {
    active: false,
    accountOrigin: 'http://127.0.0.1:4100',
  });
});
