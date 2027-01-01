import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { assertSafeBootstrapRoot } from '../../scripts/bootstrap.js';
import { ApiError, assertExactKeys } from '../http/errors.js';
import { strictJsonBody, errorHandler, noStoreHeaders } from '../http/middleware.js';
import { serializeRecording, sendOriginal } from '../http/recordings.js';
import { listOwnerRecordings, recordingIsIntact } from '../store/pairs.js';
import { digest } from '../store/fixtures.js';
import { clearedMedia, liveProviders, requireEmptyInput, type DemoSettings, type DemoBox } from './inputs.js';
import { visibleChecks } from './checks.js';
import { openOwners } from './owner.js';
import { preparedLibrary } from './library.js';
import { Slots, type Visit } from './slots.js';
import type { ModelSetup } from '../agent/model.js';
import type { VisitMeter } from '../agent/budget.js';
import { demoWatchdog, verifyDemoPackage } from './watchdog.js';
import { startDemoQuery } from './query.js';

type Providers = Awaited<ReturnType<typeof liveProviders>>;
const forbidden = () =>
  new ApiError('forbidden', 'This action is unavailable in the sample.', 'Return to the sample home.');
const denied = () => new ApiError('unauthorized', 'This sample session ended.', 'Start another sample.');
const unavailable = () =>
  new ApiError(
    'service_unavailable',
    'The sample is temporarily unavailable.',
    'Try again in a few minutes.',
  );
const get = (s: string) => /^\/(consent|wishes|reviews|grants)(\/[\w-]+(\/media)?)?$/.test(s);
const post = (s: string) =>
  /^\/(wishes|wishes\/[\w-]+\/(playback|check|save)|reviews\/[\w-]+\/(acknowledge|preview|decision))$/.test(
    s,
  );
const remove = (s: string) => /^\/(wishes|grants)\/[\w-]+$/.test(s);

export async function startPrivateDemo(
  root: string,
  origin: string,
  settings: DemoSettings,
  cleanup?: DemoBox['cleanup'],
  meter?: VisitMeter,
  visitEnd = settings.stopAt,
) {
  if (!meter?.visit || !meter.release || !meter.capacity) throw Error('A metered planning relay is required');
  if (new URL(origin).protocol !== 'https:' || new URL(origin).origin !== origin)
    throw Error('Private HTTPS origin required');
  const expected = process.env.COUNTERSHOT_DEMO_SHA256 ?? '';
  const watchdog = demoWatchdog(() => verifyDemoPackage(process.cwd(), expected));
  await startDemoQuery(expected);
  const gateways = await liveProviders(settings, cleanup);
  if (!Number.isSafeInteger(visitEnd) || visitEnd > settings.stopAt) throw unavailable();
  return demoApplication(root, origin, gateways, visitEnd, Date.now, live, undefined, meter, watchdog);
}

const live = Symbol('verified gateway providers');
export async function demoApplication(
  root: string,
  origin: string,
  gateways: Providers,
  stopAt: number,
  clock = Date.now,
  mode?: typeof live,
  testModel?: ModelSetup,
  meter?: VisitMeter,
  watchdog?: ReturnType<typeof demoWatchdog>,
  localAccountOrigin?: string,
) {
  if (localAccountOrigin && (mode === live || !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(localAccountOrigin) ||
      new URL(localAccountOrigin).origin !== localAccountOrigin)) throw unavailable();
  const { boxes, index } = gateways;
  if (!index || !boxes.length) throw unavailable();
  root = assertSafeBootstrapRoot(root);
  const media = await clearedMedia();
  const slots = new Slots(
    root,
    boxes.map((b) => JSON.stringify([b.base, b.account, b.folder, index.binding])),
    stopAt,
    clock,
  );
  const secure = origin.startsWith('https:');
  const supervised = origin === 'https://127.0.0.1:4397';
  const intakeClosed = () => slots.disabled() || (mode === live && stopAt - clock() < 5 * 60000);
  try {
    for (const slot of slots.unused()) await requireEmptyInput(boxes[slot]!);
  } catch {
    slots.close();
    throw unavailable();
  }
  const cookie = secure ? '__Host-countershot_demo' : 'countershot_demo';
  const app = express();
  const counters = new Map<string, number>();
  function limit(key: string, budget: number) {
    const count = (counters.get(key) ?? 0) + 1;
    if (count > budget)
      throw new ApiError('rate_limited', 'Too many actions.', 'Wait a minute before trying again.');
    counters.set(key, count);
  }
  let closing = false;
  const expiry = setInterval(() => counters.clear(), 60000);
  expiry.unref();
  type Library = Awaited<ReturnType<typeof preparedLibrary>>;
  const openings = new Map<string, Library>();
  async function boot(v: Visit, show?: (library: Library) => void) {
    const live = () => slots.assert(v, false);
    live();
    const model = meter ? meter.visit(v.generation) : testModel;
    if (meter && (model?.mode !== 'relay' || !model.relay || !model.provider || !model.model))
      throw unavailable();
    const folder = slots.directory(v.generation);
    if (!fs.existsSync(folder)) await requireEmptyInput(boxes[v.slot]!);
    live();
    const owner = await openOwners(folder, boxes[v.slot]!, index, media, live, clock, model);
    let library: Library | undefined;
    try {
      // Only an admitted new Alex can start the original countdown while
      // the pair and wish are prepared. Keep both metered plans in order.
      if (show) {
        library = await preparedLibrary(folder, media, v.expiry, clock, model);
        slots.assert(v);
        openings.set(v.generation, library);
        show(library);
      }
      const pairAlias = await owner.prepare();
      const initial = await owner.prepareWish(pairAlias, v.expiry);
      live();
      library ??= await preparedLibrary(folder, media, v.expiry, clock, model);
      live();
      const prepared = library.prepareEvent();
      return { owner, library, pairAlias, initial, prepared };
    } catch (error) {
      openings.delete(v.generation);
      try {
        await library?.stop();
      } finally {
        await owner.cluster.stop();
      }
      throw error;
    } finally {
      openings.delete(v.generation);
    }
  }
  const running = new Map<string, ReturnType<typeof boot>>();
  function handle(v: Visit, show?: (library: Library) => void) {
    slots.assert(v, false);
    const existing = running.get(v.generation);
    if (existing) return existing;
    const promise = boot(v, show).catch((err) => {
      running.delete(v.generation);
      throw err;
    });
    running.set(v.generation, promise);
    return promise;
  }
  const active = new Map<string, number>();
  const waitingCleanup = new Set<string>();
  async function dispose(v: Visit) {
    if (active.get(v.generation)) throw unavailable();
    const cached = running.get(v.generation);
    const folder = slots.directory(v.generation);
    if (!cached && !fs.existsSync(folder)) {
      meter?.release(v.generation);
      return;
    }
    const instance = await cached;
    if (instance) {
      running.delete(v.generation);
      await instance.library.stop();
    }
    const owner =
      instance?.owner ??
      (await openOwners(
        folder,
        boxes[v.slot]!,
        index,
        media,
        () => {
          throw denied();
        },
        clock,
      ));
    try {
      await owner.clear();
    } finally {
      await owner.cluster.stop();
    }
    meter?.release(v.generation);
    active.delete(v.generation);
  }
  let pending: Promise<void> | undefined,
    again = false;
  async function drain(scheduled = false) {
    const receipt = { started: clock(), queued: 0, scheduled: 0, deferred: 0 };
    if (watchdog && !watchdog.inspect().intact) throw unavailable();
    await slots.sweep(dispose, (visit) => {
      if (!active.get(visit.generation)) {
        waitingCleanup.delete(visit.generation);
        return false;
      }
      // Keep the slot in cleaning (not quarantined) until in-flight requests finish.
      waitingCleanup.add(visit.generation);
      return true;
    });
    for (const visit of slots.active()) {
      if (closing) break;
      try {
        const { owner } = await handle(visit);
        if (await owner.queue.run()) receipt.queued++;
        else if (scheduled && (await owner.queue.scheduled()) === 'complete') receipt.scheduled++;
        await owner.cluster.maintain(false);
      } catch {
        receipt.deferred++;
        console.error('Private sample worker interrupted.');
      }
    }
    watchdog?.heartbeat();
    return { ...receipt, finished: clock() };
  }
  async function reconcile() {
    if (pending) await pending;
    if (closing || pending) throw unavailable();
    const work = drain(true);
    pending = work
      .then(
        () => {},
        () => {},
      )
      .finally(() => {
        pending = undefined;
      });
    return work;
  }
  function tick() {
    if (closing) return;
    if (pending) {
      again = true;
      return pending;
    }
    pending = drain().then(() => {})
      .catch(() => console.error('Check sample service.'))
      .finally(() => {
        pending = undefined;
        if (again) {
          again = false;
          setImmediate(tick);
        }
      });
    return pending;
  }
  const timer = setInterval(tick, 15000);
  timer.unref();
  setImmediate(tick);
  app.disable('x-powered-by');
  app.enable('case sensitive routing');
  app.enable('strict routing');
  app.use(noStoreHeaders);
  app.use((req, res, next) => {
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    if (closing) throw unavailable();
    if (!['GET', 'HEAD'].includes(req.method) && req.get('origin') !== origin) throw forbidden();
    next();
  });
  app.get('/health', async (_req, res) => {
    let status = watchdog?.inspect();
    // A suspended Sprite has no timer ticks. Require an actual successful worker
    // pass on wake, bounded by the front door's five-second probe budget.
    if (status?.intact && !status.responsive && !slots.disabled()) {
      await Promise.race([pending ?? tick(), new Promise(resolve => setTimeout(resolve, 2000).unref())]);
      status = watchdog?.inspect();
    }
    const ok = !slots.disabled() && (!status || (status.intact && status.responsive));
    return res.status(ok ? 200 : 503).json({ demo: true, ...(status && { release: status.release }) });
  });
  // A full demo can still serve current visitors. Local trials never assert live readiness.
  function intake() {
    const status = watchdog?.inspect();
    if (intakeClosed() || (status && (!status.intact || !status.responsive)) ||
        (mode === live && !supervised && (!status || !meter || !boxes.every((box) => box.cleanup))))
      return 'unavailable';
    const capacity = meter?.capacity();
    if (capacity && (capacity.uncertain || capacity.free < 4)) return 'limited';
    return slots.availability();
  }
  app.get('/ready', (_req, res) => {
    const status = watchdog?.inspect();
    const availability = intake();
    const ready = mode === live && !supervised && availability === 'available';
    return res
      .status(ready ? 200 : 503)
      .json({ ready, availability, ...(status && { release: status.release }) });
  });
  app.use((_req, _res, next) => {
    if (watchdog && !watchdog.inspect().intact) throw unavailable();
    next();
  });
  app.use('/api', strictJsonBody({ maxBytes: 8192 }));
  app.use('/api', async (req, res, next) => {
    const raw =
      req.headers.cookie
        ?.split(';')
        .map((s) => s.trim())
        .find((s) => s.startsWith(cookie + '='))
        ?.slice(cookie.length + 1) ?? '';
    let secret = raw;
    const read = ['GET', 'HEAD'].includes(req.method);
    if (req.path === '/demo/resume' && req.method === 'GET') {
      let activeVisit: Visit | undefined;
      try {
        activeVisit = slots.get(secret);
      } catch {
        /* missing, malformed, expired, retired, or stopped */
      }
      const localOrigin = mode !== live && localAccountOrigin ? { accountOrigin: localAccountOrigin } : {};
      if (!activeVisit) return res.json({ active: false, ...localOrigin });
      return res.json({
        active: true,
        role: activeVisit.role,
        expiry: activeVisit.expiry,
        ...localOrigin,
      });
    }
    if (req.path === '/demo/start' && req.method === 'POST') {
      assertExactKeys(
        req.body,
        req.body?.opening === true ? ['opening'] : req.body?.resume === true ? ['resume'] : [],
      );
      let prior: Visit | undefined;
      try {
        prior = slots.get(secret);
      } catch {
        /* expired */
      }
      if (!prior && req.body?.resume === true) throw denied();
      if (!prior) {
        const admission = intake();
        if (admission === 'unavailable') throw unavailable();
        if (admission === 'limited' && slots.availability() !== 'limited')
          throw new ApiError(
            'service_unavailable',
            'All sample searches are spoken for.',
            'Try again later. If you already started a visit, reopen it in the same browser.',
          );
        limit('start', 12);
        const created = slots.start();
        if (meter && !meter.visit(created.visit.generation)) {
          slots.retire(created.visit);
          setImmediate(tick);
          throw unavailable();
        }
        secret = created.secret;
        res.cookie(cookie, secret, {
          sameSite: 'strict',
          httpOnly: true,
          secure,
          path: '/',
          maxAge: created.visit.expiry - clock(),
        });
      }
    }
    let v = slots.get(secret);
    const token = (visit: Visit) => digest([secret, visit.generation, visit.revision].join('/'));
    let csrf = token(v);
    const preview = (id: string) => digest([csrf, 'preview', id].join('/'));
    if (read && req.get('x-csrf-token') && req.get('x-csrf-token') !== csrf) throw denied();
    if (req.path === '/demo/session' && req.get('x-csrf-token') !== csrf) throw denied();
    if (!read && req.path !== '/demo/start' && req.get('x-csrf-token') !== csrf) throw forbidden();
    limit(
      v.generation + (read ? '/read' : req.path.endsWith('/playback') ? '/play' : '/write'),
      read ? 480 : req.path.endsWith('/playback') ? 240 : 45,
    );
    const switchRole = req.path === '/demo/role' && req.method === 'POST';
    if (switchRole) {
      const { role, open } = assertExactKeys(req.body, req.body?.open === true ? ['role', 'open'] : ['role']);
      if (role !== 'a' && role !== 'b') throw forbidden();
      v = slots.change(v, role);
      if (!open) return res.json({ changed: true });
      csrf = token(v);
    }
    if (req.path === '/demo/reset' && req.method === 'POST') {
      assertExactKeys(req.body, []);
      slots.retire(v);
      res.clearCookie(cookie, { path: '/', httpOnly: true, sameSite: 'strict', secure });
      setImmediate(tick);
      return res.json({ ended: true });
    }
    active.set(v.generation, (active.get(v.generation) ?? 0) + 1);
    let closed = res.destroyed,
      finished = false,
      released = false;
    function release() {
      if (!closed || !finished || released) return;
      released = true;
      const count = active.get(v.generation)!;
      if (count > 1) active.set(v.generation, count - 1);
      else {
        active.delete(v.generation);
        if (!closing && waitingCleanup.delete(v.generation)) setImmediate(tick);
      }
    }
    res.once('close', () => {
      closed = true;
      release();
    });
    try {
      const opening = openings.get(v.generation);
      if (opening && read && v.role === 'a' && v.revision === 1) {
        const original = /^\/recordings\/([\w-]+)\/media$/.exec(req.path);
        if (original && opening.serve(req, res, 'a', original[1]!, true)) return;
      }
      const start = req.path === '/demo/start' && req.method === 'POST';
      const show = start && secret !== raw && req.body.opening === true
        ? (library: Library) => {
            res.json({
              current: 'preparing', role: v.role, revision: v.revision, expiry: v.expiry, csrf,
              live: mode === live, accountOrigin: localAccountOrigin, catalog: library.catalog('a'),
              checks: [], choices: [], event: [], openingState: library.state('a'),
            });
          }
        : undefined;
      const instance = await handle(v, show).catch((error) => {
        // A failed first boot must not consume a slot for the entire visit.
        if (req.path === '/demo/start' && secret !== raw) {
          try { slots.retire(v); } catch { /* Already reset or expired. */ }
          setImmediate(tick);
        }
        if (res.headersSent) return;
        throw error;
      });
      if (!instance || res.headersSent) return;
      const { owner, library, pairAlias, initial, prepared } = instance;
      slots.assert(v);
      const role = v.role;
      const progress = () => visibleChecks(owner, v, clock(), meter?.remaining(v.generation));
      const records = listOwnerRecordings(owner.cluster.stores[role].db, role);
      if (start || switchRole || (req.path === '/demo/session' && read)) {
        return res.json({
          ...progress(),
          live: mode === live,
          accountOrigin: localAccountOrigin,
          csrf,
          expiry: v.expiry,
          attribution: media.attribution,
          staging: media.staging,
          catalog: library.catalog(role),
          openingState: req.path === '/demo/session' && role === 'a' && v.revision === 1
            ? library.state(role) : undefined,
          prepared,
          initial: role === 'a' ? initial : undefined,
          pairAlias: role === 'a' ? pairAlias : undefined,
          event:
            role === 'a'
              ? records.map((rec) => ({
                  ...serializeRecording(rec),
                  cues: media.files.find((f) => f.sha256 === rec.sha256)?.cues ?? [],
                }))
              : [],
          choices:
            role === 'b' && !(mode === live && !boxes[v.slot]?.cleanup)
              ? media.choices.map(({ id, label }) => ({ id, label, preview: preview(id) }))
              : [],
        });
      }
      if (req.path === '/demo/status' && read) {
        return res.json(progress());
      }
      if (
        !read &&
        meter?.remaining(v.generation) === 0 &&
        (req.path === '/wishes' ||
          req.path === '/solo/search' ||
          (req.path === '/events' && req.body?.action === 'request'))
      )
        throw new ApiError(
          'rate_limited',
          'This visit has used its searches.',
          'You can still review and play saved moments.',
        );
      if (req.path === '/demo/add' && role === 'b' && req.method === 'POST') {
        if (mode === live && !boxes[v.slot]?.cleanup) throw forbidden();
        const { choice } = assertExactKeys(req.body, ['choice']);
        if (typeof choice !== 'string' || !media.choices.some((i) => i.id === choice)) throw forbidden();
        owner.queue.add(choice);
        setImmediate(tick);
        return res.status(202).json({ queued: true });
      }
      if (read && role === 'b' && req.path.startsWith('/demo/choice/')) {
        const choice = media.choices.find((c) => req.path === '/demo/choice/' + preview(c.id));
        if (!choice) throw forbidden();
        const file = media.files.find((f) => f.sha256 === choice.sha256)!;
        choice.bytes();
        return res.sendFile(file.privatePath, { cacheControl: false });
      }
      if (req.path.startsWith('/events/') || req.path === '/events') {
        const allowed = read
          ? /^\/events(?:\/[\w-]+\/(media|preview))?$/.test(req.path)
          : req.method === 'POST' &&
            (/^\/events\/[\w-]+\/playback$/.test(req.path) ||
              (req.path === '/events' &&
                [
                  'request',
                  'keep',
                  'cancel',
                  'retry',
                  'offer',
                  'prepare',
                  'approve',
                  'revoke',
                  'decline',
                ].includes(req.body?.action)));
        if (!allowed) throw forbidden();
        if (req.body?.action === 'request') limit(v.generation + '/event-search', 8);
        library.authenticate(req, role);
        library.events.bindVisit(req, () => slots.assert(v));
        return next();
      }
      if (req.path.startsWith('/solo/') || req.path === '/solo') {
        if (req.method === 'POST' && req.path === '/solo/search') limit(v.generation + '/search', 8);
        if (/^\/solo\/memory/i.test(req.path)) {
          if (req.path !== '/solo/memory/find' || req.method !== 'POST') throw forbidden();
          limit(v.generation + '/memory', 12);
        }
        if (req.path === '/solo/settings' && req.body?.enabled !== true) throw forbidden();
        library.authenticate(req, role);
        library.bindVisit(req, () => slots.assert(v));
        return next();
      }
      const mediaRequest = /^\/recordings\/([\w-]+)\/(media|captions)$/.exec(req.path);
      if (read && mediaRequest) {
        const id = mediaRequest[1]!;
        if (mediaRequest[2] === 'media' && library.serve(req, res, role, id)) return;
        const rec = records.find((r) => r.recordingId === id && r.versionId === req.query.version);
        if (!rec || !(await recordingIsIntact(rec))) throw forbidden();
        slots.assert(v);
        const file = media.files.find((f) => f.sha256 === rec.sha256);
        if (!file) throw forbidden();
        if (mediaRequest[2] === 'captions') return res.json({ cues: file.cues });
        return sendOriginal(
          req,
          res,
          rec,
          path.join(slots.directory(v.generation), role, role === 'b' ? 'imports' : 'media'),
        );
      }
      if (
        !(read
          ? get(req.path)
          : req.method === 'POST'
            ? post(req.path)
            : req.method === 'DELETE' && remove(req.path))
      )
        throw forbidden();
      if (req.path !== '/consent' && (role === 'a') !== req.path.startsWith('/wishes')) throw forbidden();
      if (req.method === 'POST' && req.path === '/wishes') {
        const body = assertExactKeys(req.body, [
          'pairAlias',
          'versionId',
          'startMs',
          'selectedMs',
          'endMs',
          'confirmedQuestion',
          'modelConsent',
        ]);
        if (body.pairAlias !== pairAlias || !records.some((r) => r.versionId === body.versionId))
          throw forbidden();
        limit(v.generation + '/search', 8);
      }
      const query = req.url.slice(req.path.length);
      if (query && !/^\?revision=\d+$/.test(query)) throw forbidden();
      if (req.method === 'POST' && req.path.endsWith('/save')) {
        const { deadlineAt } = assertExactKeys(req.body, ['deadlineAt']);
        if (deadlineAt === undefined) req.body = { deadlineAt: new Date(v.expiry).toISOString() };
        else if (typeof deadlineAt !== 'string' || !(Date.parse(deadlineAt) <= v.expiry)) throw forbidden();
      }
      const headers: Record<string, string> = {};
      for (const key of ['idempotency-key', 'if-match', 'range']) {
        const value = req.get(key);
        if (value && value.length <= 128) headers[key] = value;
      }
      const response = await owner[role](req.path + query, req.method, req.body, headers);
      try {
        slots.assert(v);
      } catch (e) {
        await response.body?.cancel();
        throw e;
      }
      for (const name of ['etag', 'content-type', 'accept-ranges', 'content-range', 'retry-after']) {
        const value = response.headers.get(name);
        if (value) res.set(name, value);
      }
      res.status(response.status);
      if (!response.body) return res.end();
      await pipeline(Readable.fromWeb(response.body), res);
    } finally {
      finished = true;
      release();
    }
  });
  app.use(['/api/solo', '/api/events'], (req, res, next) => {
    const raw =
      req.headers.cookie
        ?.split(';')
        .map((s) => s.trim())
        .find((s) => s.startsWith(cookie + '='))
        ?.slice(cookie.length + 1) ?? '';
    const visit = slots.get(raw);
    if (visit.role !== req.countershotSession?.role) throw denied();
    void handle(visit)
      .then(({ library }) => {
        slots.assert(visit);
        return (req.baseUrl === '/api/events' ? library.events.router : library.router)(req, res, next);
      })
      .catch(next);
  });
  app.use('/api', () => {
    throw forbidden();
  });
  const entryPhotos = new Map<string, string>();
  const entryAssetsDir = path.resolve('dist/web/assets');
  if (fs.existsSync(entryAssetsDir)) {
    const realEntryAssetsDir = fs.realpathSync(entryAssetsDir);
    for (const name of fs.readdirSync(entryAssetsDir)) {
      const match = /^(jump|reaction|parents|family|splash)-[\w-]+\.webp$/.exec(name);
      if (!match) continue;
      const key = match[1]!;
      if (entryPhotos.has(key)) continue;
      const candidate = path.join(entryAssetsDir, name);
      if (
        fs.lstatSync(candidate, { throwIfNoEntry: false })?.isFile() &&
        path.dirname(fs.realpathSync(candidate)) === realEntryAssetsDir
      ) {
        entryPhotos.set(key, candidate);
      }
    }
  }
  app.use((req, res, next) => {
    const photo = /^\/entry-media\/(jump|reaction|parents|family|splash)\.webp$/.exec(req.path);
    if (photo && ['GET', 'HEAD'].includes(req.method)) {
      const file = entryPhotos.get(photo[1]!);
      if (!file) return res.sendStatus(404);
      return res.type('image/webp').sendFile(file, { cacheControl: false });
    }
    if (!/^\/(?:index\.html|[a-zA-Z]+-OFL\.txt|assets\/[\w-]+\.(?:css|js|svg|woff2))?$/.test(req.path))
      return res.sendStatus(404);
    next();
  });
  // Compress only the two public build assets. Keep private JSON and all
  // media outside compression, including range responses and auth errors.
  const web = path.resolve('dist/web-demo');
  const compressed = new Map<string, Buffer>();
  app.use((req, res, next) => {
    if (!/^\/assets\/[\w-]+\.(?:js|css)$/.test(req.path) || !['GET', 'HEAD'].includes(req.method))
      return next();
    res.vary('Accept-Encoding');
    if (req.get('range') || !req.get('accept-encoding') || req.acceptsEncodings('br', 'identity') !== 'br')
      return next();
    let bytes = compressed.get(req.path);
    if (!bytes) {
      const file = path.join(web, req.path);
      if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) return next();
      bytes = brotliCompressSync(fs.readFileSync(file), { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } });
      compressed.set(req.path, bytes);
    }
    res.type(path.extname(req.path)).set('Content-Encoding', 'br').send(bytes);
  });
  app.use(express.static(web, { dotfiles: 'deny', cacheControl: false }));
  app.use(errorHandler);
  return {
    app,
    tick,
    reconcile,
    slots,
    async stop() {
      closing = true;
      clearInterval(timer);
      clearInterval(expiry);
      await pending;
      for (const promise of running.values()) {
        const instance = await promise.catch(() => null);
        if (instance) {
          await instance.library.stop();
          await instance.owner.cluster.stop();
        }
      }
      slots.close();
    },
  };
}
