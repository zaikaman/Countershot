import { authKit } from './integrations/workos.js';
import { speechDrafts } from './integrations/deepgram.js';
import type { Partners } from './integrations/partners.js';
import fs from 'node:fs';
import { visitorAvailability } from './demo/host.js';
import path from 'node:path';
import { auditHistory, reconciliation, type Lease } from './reconciliation.js';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { assertSafeBootstrapRoot, renewInvitations, type BootstrapMaterial } from '../scripts/bootstrap.js';
import { createSessionHandlers } from './http/session.js';
import { ApiError, assertExactKeys } from './http/errors.js';
import { strictJsonBody, errorHandler, noStoreHeaders } from './http/middleware.js';
import { groupSharing } from './group-sharing.js';
import { readInbox } from './inbox.js';
import { personalLibrary } from './personal-library.js';
import { dedicated, type Inventory } from './personal-agent/dedicated.js';
import { enrollment, type Enrollment, type Pool } from './personal-agent/enrollment.js';
import { soloService } from './solo.js';
import { eventService } from './events.js';
import type { Pilot } from './personal-agent/bindings.js';
import { guestAccess, type GuestMailer } from './guest-access.js';
import { ownerBox } from './owner-box.js';
import { eventFilms, retireDisabledFilms } from './event-films.js';
import { ownerExport } from './integrations/owner-export.js';
import type { OwnerBoxConfig } from './integrations/owner-box-auth.js';
import { bindSession, mutualScope } from './reciprocal.js';
import { allowBothWays, getCurrentPair, DEFAULT_PAIR_LIFETIME_MS } from './store/pairs.js';
import { atomic } from './store/database.js';
import {
  accountDirectory,
  passwordService,
  digest,
  unauth,
  invalidInvite,
  type Seat,
} from './workspace-accounts.js';
import { workspacePool } from './workspace-pool.js';
import type { LocalCluster } from './local-cluster.js';
import type { ModelSetup } from './agent/model.js';

function checkPassword(password: unknown): string {
  if (typeof password !== 'string' || password.trim().length < 15 || password.length > 256)
    throw new ApiError('bad_request', 'Use 15 to 256 characters.', 'Try a few words together.');
  return password;
}
function checkName(name: unknown): string {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 40 || /[\p{C}]/u.test(name))
    throw new ApiError('bad_request', 'Enter your name.', 'Use up to 40 characters.');
  return name.trim();
}

// Single-host installation. Each pair gets fresh owner databases, comparison store,
// media directories and service credentials. No access to operator-provisioned stores.
export function createWorkspaces(
  root: string,
  origin: string,
  access?: string | { publicRegistration: true },
  mail?: GuestMailer,
  boxConfig?: OwnerBoxConfig,
  model?:ModelSetup,
  demoOrigin?: string,
  demoRelease?: string,
  wakeToken?: string,
  partners: Partners = {},
  ownerPilot?: Pilot,
  discoveryPool?: Pool | Inventory,
  discoveryRequest?: import('./integrations/discovery.js').RequestFn,
  discoveryClock = Date.now,
) {
  if (wakeToken !== undefined && !/^[a-zA-Z0-9_-]{43,128}$/.test(wakeToken))
    throw Error('Invalid scheduler credential');
  const address = new URL(origin);
  if (
    address.origin !== origin ||
    !(address.protocol === 'https:' || (address.hostname === '127.0.0.1' && address.protocol === 'http:'))
  )
    throw Error('Use a single HTTPS origin or the local loopback address.');
  const hosted = address.protocol === 'https:';
  // The sample is an independent origin. Never forward the account session or proxy a visitor's request.
  if (demoOrigin !== undefined && (
    demoOrigin === origin ||
    new URL(demoOrigin).origin !== demoOrigin ||
    !(hosted ? /^https:\/\/countershot-demo-[a-z0-9]+\.sprites\.app$/.test(demoOrigin)
             : /^http:\/\/localhost:[1-9]\d{0,4}$/.test(demoOrigin))
  )) throw Error('Configure a separate Countershot sample origin.');
  if (demoRelease !== undefined && !/^[a-f0-9]{64}$/.test(demoRelease))
    throw Error('Invalid Countershot sample fingerprint.');
  const setupHash = typeof access === 'string' ? access : undefined;
  if (
    (hosted || setupHash !== undefined) &&
    (typeof access !== 'object' || !access.publicRegistration) &&
    !/^[0-9a-f]{64}$/.test(setupHash ?? '')
  )
    throw Error('Set COUNTERSHOT_SETUP_SHA256 before starting a hosted workspace.');
  if (!model?.relay || !model.model || !model.provider || model.mode!=='relay')
    throw Error('A managed search agent is required for all accounts.');
  root = assertSafeBootstrapRoot(root);
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });

  const { db, account, seat, spaces, sender, join, credential, save } = accountDirectory(root);
  const passwords = passwordService();
  const cookieName = hosted ? '__Host-cs_workspace' : 'cs_workspace_' + address.port;
  const pool = workspacePool(root, origin, cookieName,model);
  function paused(user: string): Set<string> {
    return box ? box.pausedVersions(user) : library.boxVersions(user);
  }
  const library = personalLibrary(root, db, async (key) => {
    try {
      const handle = await pool.acquire(key);
      try {
        await handle.cluster.maintain(false);
      } finally {
        handle.release();
      }
    } catch {
      console.error('Recording cleanup will retry on the next pass.');
    }
  }, paused);
  const box = boxConfig ? ownerBox(db, origin, boxConfig, library, room, (immediate = true, username) => {
    if (immediate) solo.queue();
    else solo.memory.queue();
    events.changed(immediate,username);
  }, !!wakeToken) : undefined;
  // A missing Box configuration must not turn a previously connected collection into a complete one.
  const savedBox = !box && db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='box_sync'").get()
    ? db.prepare('SELECT 1 FROM box_sync WHERE username=?')
    : undefined;
  const complete = (user: string) => box ? box.complete(user) : !savedBox?.get(user);
  let discovery: Enrollment | ReturnType<typeof dedicated> | undefined;
  let personal: ReturnType<typeof dedicated> | undefined;
  const solo = soloService(db, Date.now, undefined, complete, model, paused, undefined, !!wakeToken,
    speechDrafts(db, partners.speech, complete), user => discovery?.delegate(user), user => personal?.mode(user) ?? 'standard');
  const migrated = !!db.prepare("SELECT 1 FROM sqlite_schema WHERE name='personal_sprites'").get();
  if (discoveryPool && 'slots' in discoveryPool) {
    if (migrated) throw Error('Dedicated assignments cannot use shared discovery.');
    discovery = enrollment(db, discoveryPool, discoveryRequest);
  } else if (discoveryPool || migrated) {
    personal = dedicated(db, discoveryPool, solo.queue, discoveryRequest, discoveryClock);
    discovery = personal;
    void personal.reconcile();
  }
  const history = auditHistory(db, partners.audit);
  const events = eventService(root, db, room, Date.now, undefined, model, complete, !!wakeToken,history,ownerPilot,paused);
  const films = box && boxConfig?.exports
    ? eventFilms(root, db, events, ownerExport(origin, boxConfig, box.auth), room)
    : undefined;
  if (!films) retireDisabledFilms(root, db);
  const guests = guestAccess(db, origin, mail);
  const groups = groupSharing(root, db, spaces, room);
  const reverseExists = (id: string) =>
    fs.existsSync(path.join(root, id, 'reverse', 'private', 'bootstrap.json'));
  const claimed = () => !!db.prepare("SELECT 1 FROM accounts WHERE role='a' AND username NOT IN (SELECT username FROM guests) LIMIT 1").get();
  const limits = new Map<string, number>();
  let closing = false;
  let pending: Promise<void> | undefined;
  const scheduler = reconciliation(
    db,
    `
    ${box || savedBox ? "SELECT 'box' kind, username subject, due FROM box_sync UNION ALL" : ''}
    SELECT 'event' kind, id subject, due FROM event_wishes
    UNION ALL SELECT 'event_scan', event, due FROM event_scans
    UNION ALL SELECT 'solo', username, CASE WHEN failures<3 AND (done=0 OR EXISTS(
      SELECT 1 FROM solo_wishes w WHERE w.username=solo_jobs.username AND json_extract(value,'$.deadlineAt')>strftime('%Y-%m-%dT%H:%M:%fZ','now')
      AND json_extract(value,'$.status')='waiting')) THEN due END FROM solo_jobs
      ${personal ? 'WHERE NOT EXISTS(SELECT 1 FROM personal_sprites p WHERE p.username=solo_jobs.username AND p.standard=0)' : ''}
    UNION ALL SELECT 'pair',workspace,0 FROM members WHERE role='b'`,
  );
  async function scheduled(lease: Lease) {
    if (closing) return;
    switch (lease.kind) {
      case 'box':
        return box?.reconcile(lease);
      case 'event':
      case 'event_scan':
        return events.reconcile(lease);
      case 'solo':
        return solo.reconcile(lease);
      case 'pair':
        await maintainPair(lease.subject, true, lease);
        lease.commit('complete');
    }
  }
  async function maintainPair(workspace: string, scan: boolean, lease?: Lease) {
    const handle = await pool.acquire(workspace);
    try {
      lease?.check();
      library.sync(workspace, handle.cluster);
      await handle.cluster.maintain(scan, lease?.check);
      if (reverseExists(workspace)) {
        const other = await pool.acquire(path.join(workspace, 'reverse'));
        try {
          lease?.check();
          const enabled = library.sync(workspace, handle.cluster, other.cluster);
          await other.cluster.maintain(enabled && scan, lease?.check);
        } finally {
          other.release();
        }
      }
    } finally {
      handle.release();
    }
  }
  async function maintain(allowScan = true) {
    void personal?.reconcile();
    db.prepare('DELETE FROM access_tokens WHERE expiry<=?').run(Date.now());
    groups.sweep();
    const scan = allowScan && !wakeToken && Math.floor(Date.now() / 300000) % 3 === 0;
    for (const pair of db.prepare("SELECT workspace FROM members WHERE role='b'").all()) {
      if (closing) return;
      try {
        await maintainPair(String(pair.workspace), scan);
      } catch {
        console.error('Workspace maintenance interrupted. Will retry on the next pass.');
      }
    }
  }
  const tick = (allowScan = true) => {
    pending ??= maintain(allowScan).finally(() => {
      pending = undefined;
    });
  };
  if (!wakeToken) tick(false);
  const timer = setInterval(tick, 300000);
  const kit = partners.auth && authKit(partners.auth,token,cookieName+'_workos');
  const reset = setInterval(() => { limits.clear(); kit?.clear(); }, 60000);
  timer.unref();
  reset.unref();
  function limit(key: string, count: number) {
    const value = (limits.get(key) ?? 0) + 1;
    if (value > count || limits.size > 10000)
      throw new ApiError('rate_limited', 'Too many attempts.', 'Try again in one minute.');
    limits.set(key, value);
  }
  function room() {
    const disk = fs.statfsSync(root);
    if (disk.bavail * disk.bsize < 512 * 1024 * 1024)
      throw new ApiError('service_unavailable', 'Storage is almost full.', 'Try again later.');
  }
  function clientIp(req: Request) {
    return (
      (hosted && process.env.FLY_APP_NAME && req.get('fly-client-ip')) || req.socket.remoteAddress || 'local'
    );
  }
  function token(req: Request) {
    const raw = req.headers.cookie
      ?.split(';')
      .map((x) => x.trim())
      .find((v) => v.startsWith(cookieName + '='))
      ?.slice(cookieName.length + 1);
    return digest(raw ?? '');
  }
  const app = express();
  app.enable('case sensitive routing');
  app.enable('strict routing');
  app.disable('x-powered-by');
  app.use(noStoreHeaders);
  if (discovery) app.post(['/internal/discovery/tick','/internal/discovery/claim'], async (req,res) => {
    if (closing || req.headers.host !== address.host || req.originalUrl !== req.path ||
        ['origin','cookie','sec-fetch-site','referer','transfer-encoding'].some(k=>k in req.headers) ||
        req.get('content-length') !== '0')
      throw new ApiError('forbidden','Access denied.','Check service authorization.');
    if (req.path === '/internal/discovery/claim') {
      if (!personal) throw new ApiError('forbidden','Access denied.','Check service authorization.');
      personal.claim(req.get('authorization') ?? '');
      return res.sendStatus(204);
    }
    const user = discovery!.wake(req.get('authorization') ?? '');
    if (user) {
      limit('discovery:'+user, 2);
      if (personal) await solo.scheduledOwner(user);
      else await solo.checkOwner(user);
    }
    res.sendStatus(204);
  });
  if (events.agent) app.use('/internal/owner-agent', events.agent.router(address.host,limit));
  app.post(
    '/internal/reconcile',
    (req, _res, next) => {
      if (
        closing ||
        !wakeToken ||
        req.headers.host !== address.host ||
        req.originalUrl !== '/internal/reconcile' ||
        ['origin', 'cookie', 'sec-fetch-site', 'referer'].some((key) => key in req.headers) ||
        !timingSafeEqual(
          Buffer.from(digest(req.get('authorization') ?? '')),
          Buffer.from(digest('Bearer ' + wakeToken)),
        )
      )
        throw new ApiError('forbidden', 'Scheduler access denied.', 'Check the service identity.');
      next();
    },
    strictJsonBody({ maxBytes: 256 }),
    async (req, res) => {
      const { runId, limit } = assertExactKeys(req.body, ['runId', 'limit']);
      if (
        typeof runId !== 'string' ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(runId) ||
        typeof limit !== 'number' ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 12
      )
        throw new ApiError('bad_request', 'Invalid wake.', 'Check the run ID and batch size.');
      void personal?.reconcile();
      const receipt = await scheduler.run({ runId, limit }, scheduled);
      await history.tick();
      res.json(receipt);
    },
  );
  app.use((req, res, next) => {
    if (hosted) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    }
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    if (
      req.headers.host !== address.host ||
      (!['HEAD', 'GET'].includes(req.method) && req.headers.origin !== origin)
    )
      throw new ApiError('forbidden', 'Open Countershot at its own address.', origin);
    next();
  });
  app.get('/health', (_req, res) => {
    db.prepare('SELECT 1 FROM accounts LIMIT 1').get();
    res.json({
      status: 'ok',
      registration: true,
      ...(partners.auth && { authKit: true }),
      ...(partners.speech && { deepgram: true }),
      ...(partners.audit && { auditLogs: true }),
      ...(demoOrigin && { demoOrigin }),
      ...(mail && { guestAccess: true }),
      ...(box && { boxDiscovery: true }),
      ...(films && { boxFilms: true }),
      privateSetup: !!setupHash,
      setupOpen: !!setupHash && !claimed(),
    });
  });

  // A slow visitor host must never block account boot, registration or sign-in.
  let probing: ReturnType<typeof visitorAvailability> | undefined;
  app.get('/demo-status', async (_req, res) => {
    if (!demoOrigin) return res.json({ availability: 'unavailable' });
    probing ??= visitorAvailability(demoOrigin, demoRelease)
      .catch(() => 'unavailable' as const)
      .finally(() => { probing = undefined; });
    res.json({ availability: await probing });
  });

  const sessionFor = (cluster: LocalCluster, a: Seat) =>
    createSessionHandlers({
      db: cluster.stores[a.role].db,
      allowedOrigin: origin,
      role: a.role,
      cookieName,
      tokenPrefix: a.workspace + '.' + a.role + '.',
    });
  function enter(req: Request, res: Response, cluster: LocalCluster, a: Seat, expires?: number, redirect?:string) {
    kit?.forget(req);
    const store = cluster.stores[a.role].db;
    const owner = store
      .prepare(
        'UPDATE owners SET username=?, display_label=? WHERE role=? RETURNING id,role,username,display_label,credential_version',
      )
      .get(a.username, a.name, a.role) as {
      id: string;
      role: 'a' | 'b';
      username: string;
      display_label: string;
      credential_version: number;
    };
    const { info, tokenHash } = sessionFor(cluster, a).issueSession(req, res, owner, expires);
    atomic(db, () => {
      db.prepare('DELETE FROM access_tokens WHERE token=?').run(token(req));
      db.prepare('INSERT INTO access_tokens VALUES(?,?,?,?)').run(
        tokenHash,
        a.username,
        a.workspace,
        Date.parse(info.absoluteExpiresAt),
      );
      db.prepare('INSERT OR REPLACE INTO last_open VALUES(?,?)').run(a.username, a.workspace);
    });
    if (redirect) return res.redirect(303,redirect);
    res.json(info);
  }
  const existingSession = (req: Request) =>
    db.prepare('SELECT username FROM access_tokens WHERE token=? AND expiry>?').get(token(req), Date.now())
      ?.username;
  // The directory tracks absolute expiry. Only the home session knows about
  // inactivity and revocation. A rejected sign-in must not extend its lifetime.
  async function hasLiveSession(req: Request, res: Response) {
    const current = token(req);
    const entry = db.prepare('SELECT username, workspace FROM access_tokens WHERE token=? AND expiry>?')
      .get(current, Date.now());
    if (!entry) return false;
    const owner = seat(String(entry.username), String(entry.workspace));
    if (!owner) throw unauth();
    const home = await pool.open(owner.workspace, res);
    if (existingSession(req) !== owner.username) return false;
    if (sessionFor(home, owner).lookupSession(req, false)) return true;
    db.prepare('DELETE FROM access_tokens WHERE token=?').run(current);
    return false;
  }
  function verifiedSubject(req: Request, id: unknown) {
    if (!kit || existingSession(req)) throw unauth();
    const proof = kit.proof(req);
    if (proof.id !== id) throw kit.denied();
    return proof.subject;
  }
  function bindVerified(req: Request, id: unknown, user: string) {
    const subject = verifiedSubject(req, id);
    const result = db.prepare('INSERT OR IGNORE INTO workos_identities VALUES(?,?)').run(subject, user);
    if (!result.changes)
      throw new ApiError('conflict', 'WorkOS is already connected.', 'Use the original sign-in for that account.');
    kit?.forget(req);
  }
  app.post(
    ['/api/session', '/api/register', '/api/recover'],
    strictJsonBody({ maxBytes: 4096 }),
    async (req, res) => {
      const register = req.path === '/api/register',
        recover = req.path === '/api/recover';
      const ip = clientIp(req);
      limit('auth:' + ip, 30);
      const body = assertExactKeys(req.body, [
        'username',
        'password',
        ...(kit && !recover ? ['workos'] : []),
        ...(register ? ['name', 'invite', 'setup'] : recover ? ['key'] : []),
      ]);
      const user = typeof body.username === 'string' ? body.username.toLowerCase().trim() : '';
      const password = body.password;
      const invite = typeof body.invite === 'string' ? body.invite : '';
      const workos = body.workos !== undefined;
      if (workos) {
        verifiedSubject(req, body.workos);
        if (register && (setupHash || invite || password !== undefined))
          throw new ApiError('forbidden', 'WorkOS sign-in could not finish.', 'Start again from sign in.');
      }
      if (register) {
        limit('register:' + ip, 8);
        room();
        const name = checkName(body.name);
        const secret = workos ? undefined : checkPassword(password);
        if (!/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(user))
          throw new ApiError(
            'bad_request',
            'Choose a username of 3–32 characters.',
            'Use letters, numbers, dots, underscores or hyphens.',
          );
        function validate() {
          if (
            setupHash &&
            !invite &&
            (claimed() || typeof body.setup !== 'string' || digest(body.setup.trim()) !== setupHash)
          )
            throw new ApiError(
              'forbidden',
              'Owner setup code invalid or already used.',
              'Use your invitation link or sign in.',
            );
          if (invite) sender(invite, user);
          if (account(user))
            throw new ApiError('conflict', 'That username is taken.', 'Try a different one or sign in.');
        }
        validate();
        const value = secret === undefined ? undefined : await passwords.hash(secret);
        const id = invite ? sender(invite, user).workspace : randomUUID();
        const cluster = await pool.open(id, res);
        atomic(db, () => {
          validate();
          db.prepare('INSERT INTO accounts(username,name,workspace,role) VALUES(?,?,?,?)').run(
            user,
            name,
            id,
            invite ? 'b' : 'a',
          );
          if (invite) {
            if (join(user, invite) !== id) throw invalidInvite();
          } else db.prepare("INSERT INTO members(workspace,role,username) VALUES(?,'a',?)").run(id, user);
          if (value) save(user, value);
          else bindVerified(req, body.workos, user);
        });
        return enter(req, res, cluster, seat(user, id)!);
      }
      const last = db.prepare('SELECT workspace FROM last_open WHERE username=?').get(user);
      const a = last ? seat(user, String(last.workspace)) : account(user);
      const value = credential(user);
      if (recover) {
        const secret = checkPassword(password);
        const valid = () =>
          typeof body.key === 'string' && account(user)?.recovery === digest(body.key.trim());
        const invalid = () =>
          new ApiError('bad_request', 'Check your username and recovery code.', 'Each code works once.');
        if (!a || !valid()) throw invalid();
        const updated = await passwords.hash(secret);
        const cluster = await pool.open(a.workspace, res);
        if (!valid()) throw invalid();
        atomic(db, () => save(user, updated));
        return enter(req, res, cluster, a);
      }
      limit('login:' + ip + ':' + user, 8);
      if (!(await passwords.matches(password, value)) || !a)
        throw new ApiError(
          'unauthorized',
          'Invalid username or password.',
          'Check your credentials and try again.',
        );
      const cluster = await pool.open(a.workspace, res);
      if (credential(user)?.hash !== value?.hash) throw unauth();
      if (workos) bindVerified(req, body.workos, user);
      return enter(req, res, cluster, a);
    },
  );
  app.post(['/api/guest/link', '/api/guest/verify'], strictJsonBody({ maxBytes: 2048 }), async (req, res) => {
    const ip = clientIp(req);
    limit('guest:' + ip, 15);
    if (await hasLiveSession(req, res))
      throw new ApiError('conflict', 'You’re already signed in.', 'Sign out first to use another account.');
    room();
    if (req.path === '/api/guest/link') {
      limit('guest-mail', 60);
      await guests.request(req.body, checkName, (email) => limit('mail:' + email, 3));
      return res.status(202).json({ accepted: true });
    }
    const guest = guests.claim(req.body);
    const home = await pool.open(guest.workspace, res);
    return enter(req, res, home, guest);
  });
  if (kit) {
    app.post('/api/authkit/verified', strictJsonBody({ maxBytes: 128 }), (req, res) => {
      if (existingSession(req)) throw kit.denied();
      const { id, email } = kit.proof(req);
      res.json({ id, email });
    });
    app.post('/api/authkit', strictJsonBody({ maxBytes: 1024 }), async (req, res) => {
      limit('authkit:' + clientIp(req), 15);
      if (await hasLiveSession(req, res))
        throw new ApiError('forbidden', 'You’re already signed in.', 'Refresh the page or sign out to switch accounts.');
      const body = assertExactKeys(req.body, ['invite', 'name', 'signup', 'guest']);
      const invite = guests.validInvite(body.invite);
      kit.start(req, res, {
        invite, name: body.name ? checkName(body.name) : '',
        guest: body.guest === true,
        signup: !setupHash && !invite && body.signup === true,
      });
    });
    app.get('/auth/workos/callback', async (req, res) => {
      limit('callback:' + clientIp(req), 30);
      try {
        const result = await kit.finish(req);
        const { intent, subject, email } = result;
        const { invite, name, link } = intent;
        if (existingSession(req) !== link) throw kit.denied();
        guests.validInvite(invite);
        const bound = db.prepare('SELECT username FROM workos_identities WHERE subject=?').get(subject);
        if (link && bound) throw kit.denied();
        if (!link && !bound && !invite) {
          if (intent.guest) return res.redirect(303, '/guest?workos=unlinked');
          kit.stage(result);
          return res.redirect(303, (setupHash ? '/login' : '/signup') + '?workos=finish');
        }
        const user = link ?? bound?.username;
        // A returning owner may have switched workspaces since registration.
        const active = link && db.prepare('SELECT workspace FROM access_tokens WHERE token=?').get(token(req));
        const last = user && db.prepare('SELECT workspace FROM last_open WHERE username=?').get(String(user));
        const workspace = active ? active.workspace : last ? last.workspace : undefined;
        const a = user
          ? workspace
            ? seat(String(user), String(workspace))
            : account(String(user))
          : undefined;
        if (!a && (user || !invite || !name)) throw kit.denied();
        room();
        const identity =
          a ??
          atomic(db, () => {
            // A matching mailbox alone never authorizes linking an existing guest.
            const fresh = guests.createGuest(email, name);
            db.prepare('INSERT INTO workos_identities VALUES(?,?)').run(subject, fresh.username);
            return fresh;
          });
        const home = await pool.open(identity.workspace, res);
        if (existingSession(req) !== link || intent.expires <= Date.now()) throw kit.denied();
        guests.validInvite(invite);
        if (link) {
          const guest = guests.profile(link);
          if (!sessionFor(home, identity).lookupSession(req) || (guest && guest.email !== email))
            throw kit.denied();
          db.prepare('INSERT INTO workos_identities VALUES(?,?)').run(subject, link);
        }
        enter(
          req,
          res,
          home,
          identity,
          undefined,
          link
            ? '/app#account'
            : invite
              ? '/app#event=' + invite
              : guests.profile(identity.username)
                ? '/app#events'
                : '/app',
        );
      } catch {
        res
          .status(403)
          .type('html')
          .send(
            '<title>Sign in again</title><p>WorkOS sign-in could not finish. Try again or use your usual sign-in.</p><a href="/login">Back to sign in</a>',
          );
      }
    });
  }
  const uploads = new Map<string, Promise<void>>();
  app.use(async (req, res, next) => {
    if (!req.path.startsWith('/api/')) return next();
    const current = token(req);
    const lookup = () =>
      db
        .prepare('SELECT username, workspace FROM access_tokens WHERE token=? AND expiry>?')
        .get(current, Date.now()) as { username: string; workspace: string } | undefined;
    const identity = lookup();
    if (!identity) throw unauth();
    const { username: user, workspace: homeId } = identity;
    const guest = guests.profile(user);
    if (guest && !/^\/api\/(?:(?:events|solo|recordings)(?:\/|$)|account$|session$)/.test(req.path))
      throw new ApiError('forbidden', 'This is a guest account.', 'Open Events to see shared clips.');
    const homeSeat = seat(user, homeId);
    if (!homeSeat) throw unauth();
    const home = await pool.open(homeId, res);
    if (!lookup()) throw unauth();
    const homeSession = sessionFor(home, homeSeat);
    if (box && /^\/api\/box(?:\/|$)/.test(req.path)) {
      const read = req.method === 'GET';
      limit((read ? 'box-read:' : 'box-write:') + user, read ? 120 : 15);
      return homeSession.requireSession(req, res, (error) => {
        if (error) return next(error);
        if (read) return next();
        return homeSession.requireCsrf(req, res, next);
      });
    }
    if (/^\/api\/events(?:\/|$)/.test(req.path)) {
      const read = req.method === 'GET' || req.method === 'HEAD';
      if (read) limit('event-read:' + user, 300);
      else if (req.path.endsWith('/playback')) limit('event-play:' + user, 1200);
      else limit('event-write:' + user, 45);
      return homeSession.requireSession(req, res, (error) => {
        if (error) return next(error);
        if (read) return next();
        return homeSession.requireCsrf(req, res, next);
      });
    }
    if (/^\/api\/solo(?:\/|$)/.test(req.path)) {
      if (req.method === 'GET' || req.method === 'HEAD') limit('solo-read:' + user, 180);
      else if (req.path === '/api/solo/playback') limit('solo-play:' + user, 150);
      else limit('solo-write:' + user, 30);
      return homeSession.requireSession(req, res, (error) => {
        if (error) return next(error);
        if (req.method === 'GET' || req.method === 'HEAD') return next();
        return homeSession.requireCsrf(req, res, next);
      });
    }
    if (req.path === '/api/inbox' && req.method === 'GET') {
      return homeSession.requireSession(req, res, (error) => {
        if (error) return next(error);
        return res.json({ ...readInbox(root, db, spaces(user)), moments: groups.list(user) });
      });
    }
    if (/^\/api\/moments(?:\/|$)/.test(req.path)) {
      const auth = () => {
        if (!lookup() || !homeSession.lookupSession(req)) throw unauth();
      };
      return homeSession.requireSession(req, res, (error) => {
        if (error) return next(error);
        const run = () => {
          void groups.run(req, res, user, auth).catch(next);
        };
        if (req.method !== 'POST') return run();
        if (req.path === '/api/moments' || req.path.endsWith('/prepare')) limit('preview:' + user, 15);
        else if (req.path.endsWith('/playback')) limit('group-play:' + user, 1200);
        else limit('group:' + user, 60);
        homeSession.requireCsrf(req, res, (err) => {
          if (err) return next(err);
          strictJsonBody({ maxBytes: 16384 })(req, res, (failure) => (failure ? next(failure) : run()));
        });
      });
    }
    // A friend URL identifies an exchange, never the user or their role.
    // Authenticate the login workspace first and bind only this user's seat.
    const scope =
      /^\/api\/friends\/([a-f0-9-]{36})\/(wishes|reviews|grants|pairs|consent|account)(?:\/|$)/.exec(
        req.path,
      );
    const id = scope?.[1] ?? homeId;
    const a = seat(user, id);
    if (!a) throw new ApiError('not_found', 'Connection unavailable.', 'Refresh your friends.');
    if (scope) req.url = req.url.replace('/api/friends/' + id + '/', '/api/');
    const cluster = id === homeId ? home : await pool.open(id, res);
    if (!lookup()) throw unauth();
    if (id !== homeId) {
      const verified = homeSession.lookupSession(req);
      if (!verified) throw unauth();
      bindSession(cluster.stores[a.role].db, verified, a.role);
    }
    const session = sessionFor(cluster, a);
    const store = cluster.stores[a.role].db;
    if (req.path !== '/api/account') {
      if (req.method === 'POST') {
        // Each approved angle renews its own two-second playback lease.
        // Bound playback per membership so a group doesn't exhaust writes.
        if (/^\/api\/wishes\/[^/]+\/playback\/?$/i.test(req.path)) limit('play:' + user + ':' + id, 150);
        else limit('write:' + user, 240);
        if (req.path.toLowerCase().replace(/\/$/, '') === '/api/recordings') {
          if (req.get('x-recording-id'))
            throw new ApiError(
              'bad_request',
              'Replace recordings from your library.',
              'Delete the original before adding a new file.',
            );
          limit('upload:' + user, 12);
          // A canceled request can still be closing when the next file
          // arrives. Wait only for this owner's slot, with a hard deadline.
          const prior = uploads.get(user);
          if (prior) {
            await Promise.race([prior, new Promise<void>((resolve) => setTimeout(resolve, 850))]);
            if (res.destroyed || req.destroyed) return;
            if (!lookup()) throw unauth();
          }
          room();
          if (uploads.has(user) || uploads.size >= 4)
            throw new ApiError('rate_limited', 'Another upload is running.', 'Try again shortly.');
          const retry = req.get('idempotency-key');
          if (
            !retry ||
            !db.prepare('SELECT 1 FROM personal_videos WHERE username=? AND upload_key=?').get(user, retry)
          )
            library.checkSize(user, Number(req.get('content-length') ?? 0));
          uploads.set(
            user,
            new Promise<void>((resolve) =>
              res.once('close', () => {
                uploads.delete(user);
                resolve();
              }),
            ),
          );
        }
      }
      if (/^\/api\/recordings(?:\/|$)/i.test(req.path)) {
        if (req.method === 'PUT' || req.method === 'POST' || req.method === 'DELETE')
          res.once('finish', () => {
            if (res.statusCode < 300) {
              solo.queue();
              if(req.method!=='PUT')events.changed(true,user);
            }
          });
        if (req.method === 'PUT' || req.method === 'DELETE') limit('write:' + user, 240);
        return session.requireSession(req, res, (error) => {
          if (error) return next(error);
          if (['HEAD', 'GET'].includes(req.method)) return next();
          session.requireCsrf(req, res, next);
        });
      }
      if (req.path === '/api/session' && req.method === 'DELETE')
        res.once('finish', () => {
          if (res.statusCode === 204) db.prepare('DELETE FROM access_tokens WHERE token=?').run(current);
        });
      // Only these routes have a direction. Never accept a role or another
      // workspace from the client to choose who can review or watch a clip.
      const reverseId = path.join(id, 'reverse');
      const reversed = a.role === 'b' ? /^\/api\/wishes(?:\/|$)/i : /^\/api\/(reviews|grants)(?:\/|$)/i;
      if (reversed.test(req.path)) {
        const reverse = mutualScope(cluster) ? await pool.open(reverseId, res) : null;
        if (!lookup()) throw unauth();
        return session.requireSession(req, res, (error) => {
          if (error) return next(error);
          if (!reverse || !library.sync(id, cluster, reverse)) {
            if (req.method === 'GET' && /^\/api\/(wishes|reviews|grants)$/.test(req.path))
              return res.json({ items: [] });
            return next(
              new ApiError(
                'forbidden',
                'Requests both ways need permission.',
                'Open Partners to review your connection.',
              ),
            );
          }
          const role = a.role === 'a' ? 'b' : 'a';
          bindSession(reverse.stores[role].db, req.countershotSession!);
          return reverse.apps[role](req, res, next);
        });
      }
      if (req.method === 'DELETE' && /^\/api\/pairs\//i.test(req.path) && reverseExists(id)) {
        const reverse = await pool.open(reverseId, res);
        if (!lookup()) throw unauth();
        res.once('finish', () => {
          if (res.statusCode !== 204) return;
          try {
            library.sync(id, cluster, reverse);
          } catch {
            console.error('Reciprocal cleanup will retry on the next pass.');
          }
        });
      }
      if (/^\/api\/(wishes|reviews|grants|collection|saves)(?:\/|$)/i.test(req.path))
        library.sync(id, cluster);
      return cluster.apps[a.role](req, res, next);
    }
    const profile = () => {
      const list = spaces(user);
      const me = account(user)!;
      return {
        partner: list.find((m) => m.id === id)?.partner ?? null,
        welcomed: !!me.welcomed,
        hasRecovery: !!me.recovery,
        ...(discovery && !guest && !scope && {sprite: discovery.status(user)}),
        ...(!guest && !credential(user) && { passwordless: true }),
        ...(kit && {authKit:db.prepare('SELECT 1 FROM workos_identities WHERE username=?').get(user) ? 'linked' : 'available'}),
        ...(guest && { guest: { email: guest.email, notices: !!guests.profile(user)?.notices, mail: !!mail } }),
        current: id,
        spaces: list,
        multiple: !setupHash && !guest,
      };
    };
    const change = async () => {
      if (!lookup()) throw unauth();
      limit('account:' + user, 40);
      const body = assertExactKeys(req.body, [
        'action',
        'name',
        'current',
        'password',
        'space',
        'invite',
        'pairAlias',
        'enabled',
      ]);
      const action = body.action;
      if (kit && action === 'authkit' && !scope)
        return kit.start(req,res,{link:user,invite:'',name:''});
      if (guest && action === 'notices') {
        guests.setNotices(user, body.enabled);
        return res.json(profile());
      }
      if (guest && action !== 'rename')
        throw new ApiError('forbidden', 'This is a guest account.', 'Use your email link to sign in.');
      if (scope && !['consent', 'mutual', 'invite', 'cancel'].includes(String(action)))
        throw new ApiError('forbidden', 'This action requires your account.', 'Open account settings.');
      if (action === 'sprite' && discovery) {
        if (!credential(user) && !db.prepare('SELECT 1 FROM workos_identities WHERE username=?').get(user))
          throw new ApiError('forbidden','A registered account is required.','Sign in again.');
        const {current, enabled} = assertExactKeys(body,['action','current','enabled']);
        limit('sprite-settings:'+user, 8);
        if (hosted && !personal && current==='activate' && discovery.status(user).state==='available')
          throw new ApiError('service_unavailable','New Sprite setup is unavailable.','Try again later.');
        discovery.change(user,current,enabled);
        if (!personal) solo.queue();
        return res.json(profile());
      }
      if (action === 'welcome') db.prepare('UPDATE accounts SET welcomed=1 WHERE username=?').run(user);
      else if (!setupHash && action === 'preview') {
        const from = sender(body.invite, user);
        return res.json({ name: from.name, username: from.username });
      } else if (!setupHash && (action === 'switch' || action === 'new' || action === 'join')) {
        const creating = action === 'new';
        const joining = action === 'join';
        if (creating) {
          room();
          limit('new:' + user, 5);
        }
        const target = creating
          ? randomUUID()
          : joining
            ? sender(body.invite, user).workspace
            : String(body.space);
        if (!creating && !joining && !seat(user, target))
          throw new ApiError('not_found', 'Friend unavailable.', 'Refresh the page.');
        function checkNew() {
          if (creating && spaces(user).some((s) => !s.partner && !s.pending))
            throw new ApiError(
              'conflict',
              'You have an unused invitation space.',
              'Select it to invite a friend.',
            );
        }
        checkNew();
        const dest = await pool.open(target, res);
        if (!lookup()) throw unauth();
        atomic(db, () => {
          checkNew();
          if (creating)
            db.prepare("INSERT INTO members(workspace,role,username) VALUES(?,'a',?)").run(target, user);
          if (joining && join(user, body.invite) !== target) throw invalidInvite();
        });
        const active = req.countershotSession!;
        store
          .prepare('UPDATE sessions SET revoked_at=? WHERE token_hash=?')
          .run(new Date().toISOString(), current);
        return enter(req, res, dest, seat(user, target)!, Date.parse(active.absoluteExpiresAt));
      } else if (action === 'invite' && a.role === 'a' && !profile().partner) {
        const invite = randomBytes(24).toString('base64url');
        db.prepare("UPDATE members SET invite=?,expires=? WHERE username=? AND workspace=? AND role='a'").run(
          digest(invite),
          Date.now() + DEFAULT_PAIR_LIFETIME_MS,
          user,
          id,
        );
        return res.json({ invite });
      } else if (action === 'cancel' && a.role === 'a') {
        db.prepare('UPDATE members SET invite=NULL,expires=NULL WHERE username=? AND workspace=?').run(
          user,
          id,
        );
      } else if (action === 'mutual') {
        const pair = getCurrentPair(store, Date.now());
        if (!pair?.featureProcessingConsent || pair.status !== 'active' || pair.pairAlias !== body.pairAlias)
          throw new ApiError('conflict', 'Your connection has changed.', 'Refresh the partner page.');
        allowBothWays(store, pair.pairAlias);
      } else if (action === 'consent' && profile().partner) {
        if (
          !store
            .prepare('SELECT 1 FROM invitations WHERE consumed_at IS NULL AND expires_at>?')
            .get(new Date().toISOString())
        ) {
          try {
            renewInvitations(cluster.dataRoot);
          } catch {
            throw new ApiError('conflict', 'Your connection has changed.', 'Refresh the partner page.');
          }
        }
        const material = JSON.parse(
          fs.readFileSync(path.join(cluster.dataRoot, 'private', 'bootstrap.json'), 'utf8'),
        ) as BootstrapMaterial;
        return res.json({ invitation: material.invitations[a.role] });
      } else if (action === 'rename') {
        const name = checkName(body.name);
        store.prepare('UPDATE owners SET display_label=? WHERE role=?').run(name, a.role);
        db.prepare('UPDATE accounts SET name=? WHERE username=?').run(name, user);
      } else if (action === 'password' || action === 'recovery') {
        limit('sensitive:' + user, 8);
        if (!(await passwords.matches(body.current, credential(user))) || !lookup())
          throw new ApiError('bad_request', 'Incorrect current password.', 'Try again.');
        if (action === 'recovery') {
          const key = randomBytes(24).toString('base64url');
          db.prepare('UPDATE accounts SET recovery=? WHERE username=?').run(digest(key), user);
          return res.json({ key });
        }
        const updated = await passwords.hash(checkPassword(body.password));
        if (!lookup()) throw unauth();
        atomic(db, () => save(user, updated));
      } else throw new ApiError('bad_request', 'This action is unavailable.', 'Refresh your account.');
      return res.json(profile());
    };
    session.requireSession(req, res, (error) => {
      if (error) return next(error);
      if (req.method === 'GET') return res.json(profile());
      if (req.method !== 'POST')
        return next(new ApiError('bad_request', 'Unsupported request.', 'Reload the page.'));
      session.requireCsrf(req, res, (err) => {
        if (err) return next(err);
        strictJsonBody({ maxBytes: 4096 })(req, res, (failure) => {
          if (failure) return next(failure);
          void change().catch(next);
        });
      });
    });
  });
  app.use('/api/events', strictJsonBody({ maxBytes: 8192 }), (req, _res, next) => {
    if (req.method === 'POST' && ['create','invite','revokeInvite'].includes(req.body?.action)
        && guests.profile(req.countershotSession!.username))
      throw new ApiError('forbidden','Only hosts can manage invitations.', 'Use an event link to join.');
    next();
  }, events.router);
  app.use('/api/solo', strictJsonBody({ maxBytes: 4096 }), solo.router);
  if (films) app.use('/api/box/films', strictJsonBody({ maxBytes: 4096 }), films.router);
  if (box) app.use('/api/box', strictJsonBody({ maxBytes: 65536 }), box.router);
  app.use('/api', library.router);
  if (origin === 'https://countershot.fly.dev') {
    const homepage = demoOrigin ?? 'https://countershot-demo-2qpm.sprites.app';
    app.get(/^\/+(?:(?:about|index\.html)\/*)?$/i, (_req, res) => {
      // An explicit empty fragment prevents browsers from carrying account links across origins.
      res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer');
      res.redirect(302, homepage + '/#');
    });
  }
  app.use(express.static(path.resolve('dist/web'), { dotfiles: 'deny' }));
  app.get(/^\/(?!api\/|assets\/)[^.]*$/, (_req, res) => res.sendFile(path.resolve('dist/web/index.html')));
  app.use(errorHandler);
  return {
    app,
    async stop() {
      closing = true;
      clearInterval(timer);
      clearInterval(reset);
      await pending;
      await history.stop();
      await guests.stop();
      films?.stop();
      await box?.stop();
      await personal?.stop();
      await solo.stop();
      await events.stop();
      await groups.stop();
      await pool.stop();
      db.close();
    },
  };
}
