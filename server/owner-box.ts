import { nextWake, type Lease } from './reconciliation.js';
import { createHash } from 'node:crypto';
import { stageMedia, eraseMedia } from './store/cloud.js';
import { Readable } from 'node:stream';
import type { DatabaseSync } from 'node:sqlite';
import express, { type Request } from 'express';
import { ApiError, assertExactKeys } from './http/errors.js';
import { atomic } from './store/database.js';
import { digest, unauth } from './workspace-accounts.js';
import { BoxDownloadDenied, ownerBoxAuth, signedDownload, type OwnerBoxConfig } from './integrations/owner-box-auth.js';
import { ownerBoxCatalog, type BoxScope, type BoxVideo } from './integrations/owner-box-catalog.js';
import { streamImportMp4 } from './media/import.js';
import { INPUT_MAX_BYTES, MediaError } from './media/limits.js';
import type { personalLibrary } from './personal-library.js';

const failed = () =>
  new ApiError('service_unavailable', 'The Box check is incomplete.', 'Check your connection and try again.');
function ensure(value: unknown): asserts value {
  if (!value) throw failed();
}
type Library = ReturnType<typeof personalLibrary>;
type Snapshot = ReturnType<ReturnType<typeof ownerBoxCatalog>['snapshot']>;
type Receipt = { item: string; version: string; local: string | null; outcome: string };

function importCounts(rows: Receipt[]) {
  const counts = { imported: 0, duplicates: 0, removed: 0, unsupported: 0, size: 0, exports: 0, unknown: 0 };
  for (const row of rows) {
    if (row.local !== null) counts.imported++;
    else if (row.outcome === 'duplicate') counts.duplicates++;
    else if (row.outcome === 'imported') counts.removed++;
    else if (row.outcome === 'format') counts.unsupported++;
    else if (row.outcome === 'size') counts.size++;
    else if (row.outcome === 'export') counts.exports++;
    else counts.unknown++;
  }
  return { ...counts, skipped: rows.length - counts.imported };
}

export function ownerBox(
  db: DatabaseSync,
  origin: string,
  config: OwnerBoxConfig,
  library: Library,
  room: () => void,
  changed: (immediate?:boolean, user?:string) => void,
  externalWake = false,
) {
  const auth = ownerBoxAuth(db, origin, config);
  const catalog = ownerBoxCatalog(db, auth);
  db.exec(`CREATE TABLE IF NOT EXISTS box_imports(username TEXT NOT NULL,item TEXT NOT NULL,version TEXT NOT NULL,
 local TEXT REFERENCES personal_videos(version_id) ON DELETE SET NULL,outcome TEXT NOT NULL,PRIMARY KEY(username,item));
 CREATE TABLE IF NOT EXISTS box_sync(username TEXT PRIMARY KEY,phase TEXT NOT NULL,due INTEGER NOT NULL,failures INTEGER NOT NULL);`);
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='box_duplicates'").get()) {
    // Upgrade previously deduplicated imports. The last complete listing can
    // identify candidates for rechecking only. No permissions or bytes transfer.
    // Never infer a source from a title or revive a manually deleted primary.
    atomic(db, () => db.exec(`
      CREATE TABLE box_duplicates(
        username TEXT NOT NULL,item TEXT NOT NULL,source TEXT NOT NULL REFERENCES personal_videos(version_id) ON DELETE CASCADE,
        PRIMARY KEY(username,item),FOREIGN KEY(username,item) REFERENCES box_imports(username,item) ON DELETE CASCADE);
      CREATE INDEX box_duplicate_source ON box_duplicates(source);
      WITH listed AS (
        SELECT i.username,i.item,i.local,i.outcome,
          json_extract(c.metadata,'$.sha1') AS checksum,json_extract(c.metadata,'$.size') AS size
        FROM box_imports i JOIN box_catalog c USING(username,item)
        WHERE i.version=json_extract(c.metadata,'$.version')
      )
      INSERT INTO box_duplicates(username,item,source)
        SELECT d.username,d.item,min(p.local) FROM listed d
        JOIN listed p USING(username,checksum,size)
        JOIN personal_videos v ON v.version_id=p.local AND v.username=p.username
        WHERE d.outcome='duplicate' AND p.outcome='imported'
        GROUP BY d.username,d.item HAVING count(*)=1;
    `));
  }
  // A process may have stopped between pruning and physical erasure.
  db.exec("UPDATE box_sync SET phase='retry',due=0 WHERE phase='withdrawing'");
  let closing = false;
  const pending = new Map<string, Promise<void>>();
  const disconnecting = new Map<string, Promise<void>>();
  const receipts = (user: string) =>
    db.prepare('SELECT * FROM box_imports WHERE username=?').all(user) as Receipt[];
  const sync = (user: string) => db.prepare('SELECT * FROM box_sync WHERE username=?').get(user);
  const set = (user: string, phase: string, due = 0, failures = 0) =>
    db.prepare('INSERT OR REPLACE INTO box_sync VALUES(?,?,?,?)').run(user, phase, due, failures);
  function complete(user: string) {
    const state = sync(user);
    return (
      !state || (state.phase === 'current' && auth.status(user) === 'ready' && Number(state.due) > Date.now())
    );
  }
  // A routine refresh can still use the previous inventory. A new OAuth
  // generation has to finish its own listing before any old result can play.
  function pausedVersions(user: string) {
    const scope = catalog.job(user);
    if (!scope?.completed || auth.status(user) !== 'ready' || scope.generation !== auth.identity(user).generation)
      return library.boxVersions(user);
    const absent = db.prepare(`SELECT i.local FROM box_imports i
      LEFT JOIN box_catalog c ON c.username=i.username AND c.item=i.item
        AND json_extract(c.metadata,'$.version')=i.version
      WHERE i.username=? AND i.local IS NOT NULL AND c.item IS NULL`).all(user);
    return new Set(absent.map(r => String(r.local)));
  }
  // Even before the first selection, a draft belongs to just one OAuth connection.
  function revisionOf(user: string) {
    const binding = db.prepare('SELECT generation FROM owner_box WHERE username=?').get(user);
    return binding ? digest(JSON.stringify([binding.generation, catalog.job(user)?.revision ?? null])) : null;
  }
  function requireCurrent(user: string, revision: unknown) {
    if (!revision || revision !== revisionOf(user))
      throw new ApiError('conflict', 'Your Box settings changed.', 'Review the latest settings before continuing.');
  }
  function status(user: string) {
    const current = catalog.job(user);
    const rows = receipts(user);
    const phase = sync(user)?.phase ?? 'choose';
    return {
      status: auth.status(user),
      grant: auth.scope(),
      phase,
      selection: current ? JSON.parse(current.selection) : null,
      revision: revisionOf(user),
      checked: current?.completed ?? null,
      ...importCounts(rows),
      total:
        !current || current.phase === 'scanning'
          ? null
          : db.prepare('SELECT count(*) n FROM box_catalog WHERE username=?').get(user)!.n,
    };
  }
  async function remove(user: string, r: Receipt, immediate = true) {
    if (r.local) await library.removeBox(user, r.local, () => {
      // A scope change or a source removal must recheck any other eligible copy.
      // Manual Library deletion skips this step and keeps the receipts suppressed.
      db.prepare(`DELETE FROM box_imports WHERE username=? AND outcome='duplicate' AND item IN
        (SELECT item FROM box_duplicates WHERE username=? AND source=?)`).run(user, user, r.local);
    });
    db.prepare('DELETE FROM box_imports WHERE username=? AND item=? AND version=?').run(
      user,
      r.item,
      r.version,
    );
    changed(immediate,user);
  }
  // A smaller selection is an explicit withdrawal. Do not defer it until a
  // possibly interrupted future inventory. Revoke all local versions before yielding.
  async function withdraw(user: string, scope?: BoxScope) {
    // choose() pruned the old listing synchronously. Only retained items
    // may survive while the replacement scan waits for Box.
    // Stop analysis before erasing a file that a worker may still have open.
    changed(false, user);
    const kept = db.prepare('SELECT 1 FROM box_catalog WHERE username=? AND item=?');
    const removed = receipts(user).filter(r => !scope || !kept.get(user, r.item));
    await Promise.all(removed.map((r) => remove(user, r)));
  }
  function receipt(user: string, v: BoxVideo, local: string | null, outcome: string) {
    db.prepare('INSERT INTO box_imports VALUES(?,?,?,?,?)').run(user, v.item, v.version, local, outcome);
  }
  async function ingest(user: string, v: BoxVideo, s: Snapshot, lease?: Lease) {
    const guard = () => {
      lease?.check();
      ensure(!closing);
      s.guard();
    };
    guard();
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='event_films'").get() &&
        db.prepare("SELECT 1 FROM event_films WHERE recipient=? AND item=?").get(user,v.item)) {
      receipt(user,v,null,'export');
      return;
    }
    if (v.size >= INPUT_MAX_BYTES || v.size < 16) {
      receipt(user, v, null, 'size');
      return;
    }
    room();
    library.checkSize(user, v.size);
    const response = await signedDownload(await s.download(v), config.request, guard);
    if (response.status === 403) {
      await response.body?.cancel();
      throw new BoxDownloadDenied();
    }
    ensure(response.status === 200 && !response.redirected && response.body);
    const reader = response.body.getReader(),
      hash = createHash('sha1');
    async function* read() {
      let total = 0;
      try {
        for (;;) {
          const chunk = await reader.read();
          guard();
          if (chunk.done) break;
          total += chunk.value.length;
          ensure(total <= v.size);
          hash.update(chunk.value);
          yield Buffer.from(chunk.value);
        }
        ensure(total === v.size && hash.digest('hex') === v.sha1);
      } finally {
        await reader.cancel().catch(() => {});
      }
    }
    const stream = Object.assign(Readable.from(read(), { objectMode: false }), {
      headers: { 'content-type': 'video/mp4', 'content-length': String(v.size) },
    });
    let uploaded,
      keep = false;
    try {
      try {
        uploaded = await streamImportMp4(stream, { mediaDir: library.media(user), allowSilentLibraryVideo: true });
      } catch (e) {
        guard();
        if (e instanceof MediaError && ['unsupported_media', 'unreadable_media'].includes(e.code)) {
          receipt(user, v, null, 'format');
          return;
        }
        throw e;
      }
      await stageMedia(uploaded.finalPath);
      await s.verify(v);
      guard();
      const file = uploaded;
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='event_films'").get() &&
          db.prepare("SELECT 1 FROM event_films WHERE recipient=? AND state IN ('checking','verified') AND digest=?").get(user,file.sha256)) {
        receipt(user,v,null,'export');
        return;
      }
      const local = atomic(db, () => {
        const stored = library.addBox(
          user,
          file,
          v.name
            .replace(/\.mp4$/i, '')
            .replace(/[\p{C}]/gu, '')
            .trim()
            .slice(0, 80) || 'Box video',
        );
        receipt(user, v, stored.duplicate ? null : stored.id, stored.duplicate ? 'duplicate' : 'imported');
        if (stored.duplicate)
          db.prepare('INSERT INTO box_duplicates VALUES(?,?,?)').run(user, v.item, stored.id);
        return !stored.duplicate;
      });
      keep = !!local;
      if (local) changed(!lease,user);
    } finally {
      stream.destroy();
      if (uploaded && !keep) eraseMedia(db, uploaded.finalPath);
    }
  }
  async function run(user: string, lease?: Lease) {
    const current = sync(user);
    if (
      !current ||
      closing ||
      ['removing', 'withdrawing'].includes(String(current.phase)) ||
      Date.now() < Number(current.due) ||
      auth.status(user) !== 'ready'
    )
      return;
    const original = catalog.job(user);
    if (!original) return;
    try {
      if (
        current.phase === 'current' ||
        current.phase === 'skipped' ||
        current.phase === 'download_denied' ||
        (current.phase === 'retry' && Number(current.failures) >= 3)
      )
        catalog.restart(user);
      set(user, 'checking', 0, Number(current.failures));
      if (catalog.job(user)?.phase === 'scanning') {
        for (let i = 0; i < 10; i++) {
          ensure(!closing);
          const done = await catalog.step(user, lease?.check);
          if (catalog.job(user)?.revision !== original.revision || closing) return;
          if (done) break;
        }
        if (catalog.job(user)?.phase === 'scanning') return;
      }
      const s = catalog.snapshot(user);
      const videos = new Map(s.videos.map((v) => [v.item, v]));
      for (const r of receipts(user)) {
        lease?.check();
        s.guard();
        if (videos.get(r.item)?.version !== r.version) await remove(user, r, !lease);
      }
      // Removing one primary can invalidate another receipt, in either item order.
      for (const r of receipts(user)) videos.delete(r.item);
      let batch = 0;
      for (const v of videos.values()) {
        if (++batch > 4) return;
        await ingest(user, v, s, lease);
      }
      s.guard();
      const skipped = receipts(user).some((r) => r.outcome === 'size' || r.outcome === 'format');
      const finish = () => {
        set(user, skipped ? 'skipped' : 'current', externalWake ? nextWake(Date.now()) : Date.now() + 900000);
        changed(!lease,user);
      };
      if (lease) lease.commit(skipped ? 'deferred' : 'complete', finish);
      else finish();
    } catch (err) {
      lease?.check();
      if (closing || catalog.job(user)?.revision !== original.revision || sync(user)?.phase === 'removing')
        return;
      if (err instanceof BoxDownloadDenied) {
        set(user, 'download_denied', externalWake ? nextWake(Date.now()) : Date.now() + 900000);
        return;
      }
      const n = Number(current.failures) + 1;
      const quota = err instanceof ApiError && err.code === 'payload_too_large';
      set(user, quota ? 'quota' : 'retry', Date.now() + Math.min(900000, 15000 * 2 ** Math.min(n, 6)), n);
    }
  }
  async function reconcile(lease: Lease) {
    const user = lease.subject;
    if (closing || pending.has(user) || disconnecting.has(user)) return;
    if (sync(user)?.phase === 'removing') {
      await disconnect(user);
      lease.commit('retired');
      return;
    }
    const work = run(user,lease).finally(() => pending.delete(user));
    pending.set(user,work);
    await work;
  }
  function queue(user: string) {
    if (closing || pending.has(user) || disconnecting.has(user)) return;
    const work = run(user)
      .catch(() => console.error('Private Box check paused.'))
      .finally(() => {
        pending.delete(user);
        if (externalWake && !closing && sync(user)?.phase === 'checking' && auth.status(user)==='ready')
          setTimeout(() => queue(user),15000).unref();
      });
    pending.set(user, work);
  }
  function disconnect(user: string) {
    const existing = disconnecting.get(user);
    if (existing) return existing;
    set(user, 'removing');
    const work = (async () => {
      const revoked = auth.disconnect(user).then(
        () => true,
        () => false,
      );
      await withdraw(user);
      await pending.get(user);
      await withdraw(user);
      catalog.forget(user);
      if (!(await revoked)) throw failed();
      db.prepare('DELETE FROM box_sync WHERE username=?').run(user);
      changed(true,user);
    })()
      .catch((err) => {
        set(user, 'removing', Date.now() + 300000);
        throw err;
      })
      .finally(() => disconnecting.delete(user));
    disconnecting.set(user, work);
    return work;
  }
  function tick() {
    for (const r of db
      .prepare("SELECT username FROM box_sync WHERE phase='removing' AND due<=?")
      .all(Date.now())) {
      void disconnect(String(r.username)).catch(() => console.error('Box disconnection pending.'));
    }
    for (const r of db
      .prepare("SELECT username FROM box_sync WHERE phase<>'removing' AND due<=? ORDER BY due")
      .all(Date.now()))
      queue(String(r.username));
  }
  const timer = setInterval(() => { if (!externalWake) tick(); }, 15000);
  timer.unref();
  setImmediate(() => {
    if (!closing && !externalWake) tick();
  });
  function userOf(req: Request) {
    const session = req.countershotSession;
    if (
      !session ||
      !db
        .prepare('SELECT 1 FROM access_tokens WHERE token=? AND username=? AND expiry>?')
        .get(session.tokenHash, session.username, Date.now()) ||
      Date.parse(session.idleExpiresAt) <= Date.now() ||
      db.prepare('SELECT 1 FROM guests WHERE username=?').get(session.username)
    )
      throw unauth();
    return session.username;
  }
  const router = express.Router();
  router.get('/', (req, res) => res.json(status(userOf(req))));
  router.post('/connect', (req, res) => {
    const user = userOf(req);
    assertExactKeys(req.body, ['grant']);
    if (req.body.grant !== auth.scope())
      throw new ApiError('conflict', 'Box access has changed.', 'Reload to review the requested permissions.');
    ensure(sync(user)?.phase !== 'removing');
    res.json({ url: auth.begin(user, req.countershotSession!.tokenHash) });
  });
  router.get('/callback', async (req, res) => {
    try {
      const user = userOf(req);
      await auth.finish(user, req.countershotSession!.tokenHash, req.query.state, req.query.code, () => {
        userOf(req);
      });
      if (catalog.job(user)) {
        catalog.restart(user);
        set(user, 'checking');
        queue(user);
      }
      res.redirect(303, '/app?box=connected#recordings');
    } catch {
      res.redirect(303, '/app?box=retry#recordings');
    }
  });
  router.get('/folders', async (req, res) => {
    const user = userOf(req);
    const result = await catalog.browse(
      user,
      String(req.query.folder ?? '0'),
      String(req.query.cursor ?? ''),
    );
    userOf(req);
    res.json(result);
  });
  router.post('/scope', async (req, res) => {
    const user = userOf(req);
    const { roots, exclude, revision } = assertExactKeys(req.body, ['roots', 'exclude', 'revision']);
    requireCurrent(user, revision);
    ensure(sync(user)?.phase !== 'withdrawing');
    await catalog.choose(user, catalog.job(user)?.revision ?? null, { roots, exclude } as BoxScope, () => {
      userOf(req);
      requireCurrent(user, revision);
      ensure(sync(user)?.phase !== 'withdrawing');
    });
    set(user, 'withdrawing');
    try {
      await withdraw(user, { roots, exclude } as BoxScope);
    } catch (error) {
      if (sync(user)?.phase === 'withdrawing') set(user, 'retry', Date.now() + 15000);
      throw error;
    }
    ensure(sync(user)?.phase === 'withdrawing');
    set(user, 'checking');
    // Let a superseded read release the per-owner slot. Its snapshot can
    // no longer publish, and revocation never waits for the network.
    const prior = pending.get(user);
    if (prior) void prior.then(() => queue(user), () => queue(user));
    else queue(user);
    res.json(status(user));
  });
  router.post('/check', (req, res) => {
    const user = userOf(req);
    const { revision } = assertExactKeys(req.body, ['revision']);
    requireCurrent(user, revision);
    ensure(!pending.has(user) && catalog.job(user));
    catalog.restart(user);
    set(user, 'checking');
    queue(user);
    res.json(status(user));
  });
  router.post('/disconnect', async (req, res) => {
    const user = userOf(req);
    const { revision } = assertExactKeys(req.body, ['revision']);
    requireCurrent(user, revision);
    await disconnect(user);
    res.json(status(user));
  });
  return {
    router,
    auth,
    complete,
    reconcile,
    pausedVersions,
    async stop() {
      closing = true;
      clearInterval(timer);
      await Promise.allSettled([...pending.values(), ...disconnecting.values()]);
    },
  };
}
