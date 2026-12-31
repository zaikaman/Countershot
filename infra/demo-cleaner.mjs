// Operator-only Box cleanup. This module never accepts a URL, token or path from a visitor.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const host = 'https://api.box.com';
const dir = path.join(os.homedir(), '.countershot-demo');
const key = path.join(dir, 'cleanup-oauth.json');
function check(ok) {
  if (!ok) throw Error('Private cleanup unavailable');
}
const numeric = (s) => typeof s === 'string' && /^[1-9]\d{0,31}$/.test(s);
const fields = 'id,type,name,parent,size,etag,file_version,owned_by,item_status,sha1';
const privacy =
  ',has_collaborations,is_externally_owned,is_accessible_via_shared_link,shared_link,permissions';
async function request(route, options) {
  const r = await fetch(host + route, { ...options, redirect: 'error', signal: AbortSignal.timeout(15000) });
  check(!r.redirected);
  return r;
}
async function access(account) {
  const folder = fs.lstatSync(dir),
    f = fs.lstatSync(key);
  check(
    folder.isDirectory() &&
      f.isFile() &&
      f.nlink === 1 &&
      [folder, f].every((s) => s.uid === process.getuid() && !(s.mode & 0o077)),
  );
  const a = JSON.parse(fs.readFileSync(key, 'utf8'));
  check(a.account === account && a.access && Number.isSafeInteger(a.expiry));
  if (a.expiry > Date.now() + 120000) return a.access;
  const lock = key + '.refresh';
  const fd = fs.openSync(lock, 'wx', 0o600);
  fs.closeSync(fd);
  try {
    check(fs.statSync(key).ino === f.ino);
    const r = await request('/oauth2/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: a.client_id,
        client_secret: a.client_secret,
        refresh_token: a.refresh,
      }),
    });
    check(r.ok);
    const next = await r.json();
    check(next.access_token && next.refresh_token && next.expires_in > 120);
    const tmp = key + '.' + randomUUID();
    fs.writeFileSync(
      tmp,
      JSON.stringify({
        ...a,
        access: next.access_token,
        refresh: next.refresh_token,
        expiry: Date.now() + next.expires_in * 1000,
      }),
      { flag: 'wx', mode: 0o600, flush: true },
    );
    fs.renameSync(tmp, key);
    return next.access_token;
  } finally {
    fs.unlinkSync(lock);
  }
}

export function privateCleanup(config, kind = 'arrival') {
  const { account, folders, stopAt } = config;
  const pattern =
    kind === 'marker' ? /^Countershot cleanup check ([0-9a-f-]{36})\.txt$/ : /^arrival-([0-9a-f-]{36})\.mp4$/;
  function active() {
    check(
      numeric(account) &&
        Array.isArray(folders) &&
        [2, 5].includes(folders.length) &&
        folders.every(numeric) &&
        new Set(folders).size === folders.length &&
        Number.isSafeInteger(stopAt) &&
        stopAt > Date.now() &&
        (config.manualShutdown === undefined
          ? stopAt <= Date.parse('2027-02-02T08:00:00Z')
          : config.manualShutdown === true && folders.length === 5 && stopAt === Number.MAX_SAFE_INTEGER),
    );
  }
  async function connect() {
    active();
    const authorization = 'Bearer ' + (await access(account));
    const call = async (route, method = 'GET', etag = undefined) => {
      active();
      const r = await request('/2.0/' + route, {
        method,
        headers: { authorization, ...(etag !== undefined ? { 'If-Match': etag } : {}) },
      });
      if (kind === 'marker')
        console.log(
          'Direct',
          method,
          route.includes('/trash') ? 'trash' : route.startsWith('users/') ? 'account' : 'item',
          r.status,
        );
      if (method === 'DELETE') {
        check(r.status === 204);
        return;
      }
      if (r.status === 404) return null;
      check(r.status === 200);
      return r.json();
    };
    check((await call('users/me?fields=id'))?.id === account);
    return call;
  }
  return {
    verify: async () => {
      await connect();
    },
    async remove(pin, guard) {
      const { folder, item, version, etag, name, size, sha1 } = pin;
      const match = pattern.exec(name);
      check(
        pin.account === account &&
          folders.includes(folder) &&
          numeric(item) &&
          numeric(version) &&
          match &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(match[1]) &&
          Number.isSafeInteger(size) &&
          size > 0 &&
          /^[a-f0-9]{40}$/.test(sha1) &&
          ((typeof etag === 'string' && /^\d+$/.test(etag)) || etag === null),
      );
      guard();
      const call = await connect();
      const route = 'files/' + item,
        trash = route + '/trash';
      const matches = (f) =>
        f.id === item &&
        f.type === 'file' &&
        f.name === name &&
        f.parent?.id === folder &&
        f.owned_by?.id === account &&
        f.file_version?.id === version &&
        f.size === size &&
        f.sha1 === sha1;
      const current = await call(route + '?fields=' + fields + privacy);
      if (current) {
        check(
          matches(current) &&
            current.item_status === 'active' &&
            etag !== null &&
            current.etag === etag &&
            current.permissions?.can_delete === true &&
            current.shared_link === null &&
            current.has_collaborations === false &&
            current.is_externally_owned === false &&
            current.is_accessible_via_shared_link === false,
        );
        guard();
        await call(route, 'DELETE', etag);
        check((await call(route + '?fields=id')) === null);
      } else check(pin.recover === true);
      const removed = await call(trash + '?fields=' + fields);
      if (removed) {
        check(matches(removed) && removed.item_status === 'trashed');
        guard();
        await call(trash, 'DELETE');
      }
      guard();
      check((await call(trash)) === null && (await call(route + '?fields=id')) === null);
    },
  };
}
