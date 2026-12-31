import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { ApiError } from '../http/errors.js';
import { atomic } from '../store/database.js';
import { INPUT_MAX_BYTES } from '../media/limits.js';
import type { BoxIdentity, OwnerBoxAuth } from './owner-box-auth.js';
import { boundedJson } from './discovery.js';
import { nextMarker } from './box.js';

export type BoxScope = { roots: string[]; exclude: string[] };
export type BoxVideo = {
  ancestors: string[];
  item: string;
  version: string;
  size: number;
  name: string;
  parent: string;
  sha1: string;
};
type Entry = {
  id: string;
  name: string;
  type: string;
  owned_by?: { id: string };
  parent?: { id: string };
  size: number;
  file_version?: { id: string };
  item_status: string;
  sha1: string;
  is_externally_owned: boolean;
};
type Job = {
  username: string;
  generation: string;
  revision: string;
  selection: string;
  scan: string;
  completed: number | null;
  phase: string;
};
type Page = { folder: string; parent: string | null; cursor: string };
const fields = 'id,name,type,parent,owned_by,item_status,is_externally_owned';
const videoFields = fields + ',file_version,size,sha1';
const id = (s: unknown): s is string => typeof s === 'string' && /^[1-9]\d{0,31}$/.test(s);
const changed = () =>
  new ApiError('conflict', 'Your Box collection changed.', 'Refresh the folders and try again.');
function check(value: unknown): asserts value {
  if (!value) throw changed();
}
function blocked(s: string) {
  return /^countershot-[a-f0-9-]{36}\.mp4$/i.test(s) || /^countershot (?:exports|saved clips)$/i.test(s);
}
function valid(e: Entry, b: BoxIdentity) {
  check(
    id(e.id) &&
      id(e.owned_by?.id) &&
      e.item_status === 'active' &&
      typeof e.name === 'string' &&
      e.name.length > 0 &&
      (id(e.parent?.id) || e.parent?.id === '0'),
  );
  return e.owned_by.id === b.account && e.is_externally_owned === false && !blocked(e.name);
}
function video(e: Entry, ancestors: string[]): BoxVideo {
  check(
    e.type === 'file' &&
      id(e.file_version?.id) &&
      typeof e.sha1 === 'string' &&
      /^[a-f0-9]{40}$/.test(e.sha1) &&
      Number.isSafeInteger(e.size) &&
      e.size >= 0,
  );
  return {
    ancestors,
    item: e.id,
    version: e.file_version.id,
    parent: e.parent!.id,
    name: e.name,
    size: e.size,
    sha1: e.sha1,
  };
}
export function ownerBoxCatalog(db: DatabaseSync, auth: OwnerBoxAuth, clock = Date.now) {
  db.exec(`CREATE TABLE IF NOT EXISTS box_scopes(
 username TEXT PRIMARY KEY REFERENCES accounts(username),generation TEXT NOT NULL,revision TEXT UNIQUE NOT NULL,
 selection TEXT NOT NULL,scan TEXT NOT NULL UNIQUE,completed INTEGER,phase TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS box_pages(
 scan TEXT NOT NULL,folder TEXT NOT NULL,parent TEXT,cursor TEXT NOT NULL DEFAULT '',done INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(scan,folder));
 CREATE TABLE IF NOT EXISTS box_cursors(scan TEXT NOT NULL,folder TEXT NOT NULL,cursor TEXT NOT NULL,PRIMARY KEY(scan,folder,cursor));
 CREATE TABLE IF NOT EXISTS box_candidates(scan TEXT NOT NULL,item TEXT NOT NULL,metadata TEXT NOT NULL,PRIMARY KEY(scan,item));
 CREATE TABLE IF NOT EXISTS box_catalog(username TEXT NOT NULL,item TEXT NOT NULL,metadata TEXT NOT NULL,PRIMARY KEY(username,item));`);
  const job = (user: string) =>
    db.prepare('SELECT * FROM box_scopes WHERE username=?').get(user) as Job | undefined;
  const data = async (b: BoxIdentity, route: string) => boundedJson(await auth.read(b, route), 1048576);
  async function owner(b: BoxIdentity) {
    check(((await data(b, 'users/me?fields=id')) as { id: string }).id === b.account);
    auth.assert(b);
  }
  async function chain(b: BoxIdentity, folder: string, scope?: BoxScope) {
    const path = new Set<string>();
    while (folder !== '0') {
      check(
        id(folder) && !path.has(folder) && path.size < 100 && !scope?.exclude.includes('folder:' + folder),
      );
      const f = (await data(b, 'folders/' + folder + '?fields=' + fields)) as Entry;
      check(f.type === 'folder' && f.id === folder && valid(f, b));
      path.add(folder);
      folder = f.parent!.id;
    }
    path.add('0');
    if (scope) check(scope.roots.some((r) => path.has(r)));
    auth.assert(b);
    return [...path];
  }
  async function page(b: BoxIdentity, folder: string, marker: string) {
    check(typeof marker === 'string' && marker.length <= 2048);
    const query = new URLSearchParams({
      usemarker: 'true',
      limit: '100',
      fields: videoFields,
      ...(marker ? { marker } : {}),
    });
    const result = (await data(b, 'folders/' + folder + '/items?' + query)) as Record<string, unknown>;
    const cursor = nextMarker(result, 100);
    check(
      Array.isArray(result.entries) &&
        result.entries.length <= 100 &&
        (cursor === null ||
          (typeof cursor === 'string' && cursor.length > 0 && cursor.length <= 2048 && cursor !== marker)),
    );
    const entries: Entry[] = [];
    for (const e of result.entries) {
      if (!['file', 'folder', 'web_link'].includes(e?.type)) throw changed();
      if (e.type === 'web_link') continue;
      check(e.parent?.id === folder);
      if (valid(e, b) && (e.type === 'folder' || /\.mp4$/i.test(e.name))) entries.push(e);
    }
    auth.assert(b);
    return { entries, cursor };
  }
  async function browse(user: string, folder: string, marker: string) {
    const b = auth.identity(user);
    await owner(b);
    await chain(b, folder);
    const { entries, cursor } = await page(b, folder, marker);
    return { items: entries.map((e) => ({ id: e.id, type: e.type, name: e.name })), cursor };
  }
  function clear(scan: string) {
    for (const table of ['box_pages', 'box_candidates', 'box_cursors'])
      db.prepare('DELETE FROM ' + table + ' WHERE scan=?').run(scan);
  }
  function forget(user: string) {
    const j = job(user);
    if (j) clear(j.scan);
    db.prepare('DELETE FROM box_scopes WHERE username=?').run(user);
    db.prepare('DELETE FROM box_catalog WHERE username=?').run(user);
  }
  function enqueue(scan: string, folder: string, parent: string | null) {
    db.prepare('INSERT OR IGNORE INTO box_pages(scan,folder,parent) VALUES(?,?,?)').run(scan, folder, parent);
  }
  async function choose(user: string, previous: string | null, selection: BoxScope, guard = () => {}) {
    const b = auth.identity(user);
    const { roots, exclude } = selection;
    check(
      Array.isArray(roots) &&
        roots.length > 0 &&
        roots.length <= 100 &&
        roots.every((r) => id(r) || (r === '0' && roots.length === 1)) &&
        Array.isArray(exclude) &&
        exclude.length <= 1000 &&
        exclude.every((s) => typeof s === 'string' && /^(folder|file):[1-9]\d{0,31}$/.test(s)) &&
        new Set(roots).size === roots.length &&
        new Set(exclude).size === exclude.length,
    );
    await owner(b);
    const paths = new Map<string, string[]>();
    for (const root of roots) paths.set(root, await chain(b, root, selection));
    const selected = roots.filter(
      (root) =>
        !paths
          .get(root)!
          .slice(1)
          .some((p) => roots.includes(p)),
    );
    auth.assert(b);
    guard();
    atomic(db, () => {
      const j = job(user);
      check((j?.revision ?? null) === previous);
      if (j) clear(j.scan);
      const scan = randomUUID();
      db.prepare("INSERT OR REPLACE INTO box_scopes VALUES(?,?,?,?,?,NULL,'scanning')").run(
        user,
        b.generation,
        randomUUID(),
        JSON.stringify({ roots: selected, exclude }),
        scan,
      );
      // A new scan may be interrupted. Retire metadata outside the new
      // permission immediately, including items with no import receipt.
      const forgetItem = db.prepare('DELETE FROM box_catalog WHERE username=? AND item=?');
      for (const row of db.prepare('SELECT item,metadata FROM box_catalog WHERE username=?').all(user)) {
        const v = JSON.parse(String(row.metadata)) as BoxVideo;
        if (exclude.includes('file:' + v.item) ||
            !v.ancestors?.some(id => selected.includes(id)) ||
            v.ancestors.some(id => exclude.includes('folder:' + id)))
          forgetItem.run(user, row.item!);
      }
      for (const root of selected) enqueue(scan, root, null);
    });
  }
  function restart(user: string) {
    const b = auth.identity(user),
      j = job(user);
    check(j);
    atomic(db, () => {
      clear(j.scan);
      const scan = randomUUID();
      db.prepare(`UPDATE box_scopes SET completed=CASE WHEN generation=? THEN completed END,
        generation=?,scan=?,phase='scanning' WHERE username=?`).run(
        b.generation,
        b.generation,
        scan,
        user,
      );
      for (const root of (JSON.parse(j.selection) as BoxScope).roots) enqueue(scan, root, null);
    });
  }
  function assert(b: BoxIdentity, j: Job) {
    auth.assert(b);
    const now = job(b.username);
    check(now && j.generation === b.generation && now.scan === j.scan && now.revision === j.revision);
  }
  async function step(user: string, held = () => {}) {
    const b = auth.identity(user),
      j = job(user);
    check(j && j.phase === 'scanning');
    assert(b, j);
    const scope = JSON.parse(j.selection) as BoxScope;
    const p = db
      .prepare('SELECT * FROM box_pages WHERE scan=? AND done=0 ORDER BY rowid LIMIT 1')
      .get(j.scan) as Page | undefined;
    check(p);
    await owner(b);
    assert(b, j);
    const path = await chain(b, p.folder, scope);
    assert(b, j);
    check(p.parent === null || path[1] === p.parent);
    const { entries, cursor } = await page(b, p.folder, p.cursor);
    assert(b, j);
    const after = await chain(b, p.folder, scope);
    held();
    check(after.join('/') === path.join('/'));
    return atomic(db, () => {
      assert(b, j);
      check(
        db
          .prepare('UPDATE box_pages SET cursor=?,done=? WHERE scan=? AND folder=? AND cursor=? AND done=0')
          .run(cursor ?? '', cursor ? 0 : 1, j.scan, p.folder, p.cursor).changes === 1,
      );
      if (cursor) db.prepare('INSERT INTO box_cursors VALUES(?,?,?)').run(j.scan, p.folder, cursor);
      for (const e of entries) {
        if (scope.exclude.includes(e.type + ':' + e.id)) continue;
        if (e.type === 'folder') {
          check(!path.includes(e.id));
          enqueue(j.scan, e.id, p.folder);
        } else
          db.prepare('INSERT INTO box_candidates VALUES(?,?,?)').run(
            j.scan,
            e.id,
            JSON.stringify(video(e, path)),
          );
      }
      if (db.prepare('SELECT 1 FROM box_pages WHERE scan=? AND done=0').get(j.scan)) return false;
      // Only the last completed page can publish or remove entries. A cursor failure preserves the previous snapshot.
      db.prepare('DELETE FROM box_catalog WHERE username=?').run(user);
      db.prepare('INSERT INTO box_catalog SELECT ?,item,metadata FROM box_candidates WHERE scan=?').run(
        user,
        j.scan,
      );
      db.prepare("UPDATE box_scopes SET completed=?,phase='ready' WHERE username=?").run(clock(), user);
      clear(j.scan);
      return true;
    });
  }
  function snapshot(user: string) {
    const b = auth.identity(user),
      j = job(user);
    check(j?.phase === 'ready');
    assert(b, j);
    const scope = JSON.parse(j.selection) as BoxScope;
    const videos = db
      .prepare('SELECT metadata FROM box_catalog WHERE username=? ORDER BY item')
      .all(user)
      .map((r) => JSON.parse(String(r.metadata)) as BoxVideo);
    const guard = () => assert(b, j);
    async function verify(v: BoxVideo) {
      guard();
      check(videos.includes(v) && !scope.exclude.includes('file:' + v.item));
      await owner(b);
      guard();
      const e = (await data(b, 'files/' + v.item + '?fields=' + videoFields)) as Entry;
      guard();
      check(valid(e, b));
      const ancestors = await chain(b, v.parent, scope);
      check(JSON.stringify(video(e, ancestors)) === JSON.stringify(v));
      guard();
    }
    async function download(v: BoxVideo) {
      check(v.size > 0 && v.size < INPUT_MAX_BYTES);
      await verify(v);
      const r = await auth.read(b, 'files/' + v.item + '/content?version=' + v.version, true);
      guard();
      return r;
    }
    return { videos, guard, verify, download, revision: j.revision };
  }
  return { browse, choose, step, job, snapshot, restart, forget };
}
