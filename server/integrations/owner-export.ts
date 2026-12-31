import { createHash } from 'node:crypto';
import { ApiError } from '../http/errors.js';
import { boundedJson } from './discovery.js';
import { nextMarker } from './box.js';
import { multipart, privateItem } from './box-upload.js';
import { signedDownload, type OwnerBoxAuth, type OwnerBoxConfig, type BoxIdentity } from './owner-box-auth.js';
import { exactBytes } from '../media/keepsake.js';

const folderName = 'Countershot exports';
const id = (s: unknown): s is string => typeof s === 'string' && /^[1-9]\d{0,31}$/.test(s);
function ensure(ok: unknown): asserts ok {
  if (!ok)
    throw new ApiError(
      'conflict',
      'Couldn’t verify a private Box destination.',
      'Check your connection and the Countershot exports folder under All Files.',
    );
}
type Entry = Record<string, unknown> & {
  parent?: { id: string };
  owned_by?: { id: string };
  file_version?: { id: string };
  permissions?: { can_upload: boolean };
};
const fields =
  'id,type,name,item_status,owned_by,parent,shared_link,has_collaborations,is_externally_owned,is_accessible_via_shared_link,permissions,file_version,size';
export type ExportTarget = BoxIdentity & { folder: string };
export type CopyReceipt = { id: string; digest: string; bytes: number };
const name = (r: CopyReceipt) => 'countershot-' + r.id + '.mp4';

export function ownerExport(origin: string, config: OwnerBoxConfig, auth: OwnerBoxAuth) {
  const writer = config.exports;
  if (!writer || writer.id === config.id || writer.secret === config.secret)
    throw Error('Separate export application required');
  const redirect = origin + '/api/box/films/callback';
  const read = async (b: BoxIdentity, path: string) => boundedJson(await auth.read(b, path));
  async function one(b: BoxIdentity, folder: string, title: string) {
    let marker = '',
      hit: Entry | undefined;
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const q = new URLSearchParams({
        fields: 'id,type,name',
        usemarker: 'true',
        limit: '100',
        ...(marker ? { marker } : {}),
      });
      const page = (await read(b, 'folders/' + folder + '/items?' + q)) as Record<string, unknown>;
      ensure(Array.isArray(page.entries) && page.entries.length <= 100);
      for (const e of page.entries) {
        ensure(e && typeof e.name === 'string');
        if (e.name !== title) continue;
        ensure(!hit && id(e.id));
        hit = e;
      }
      const next = nextMarker(page, 100);
      if (next === null) return hit;
      ensure(typeof next === 'string' && next.length > 0 && next.length <= 2048 && !seen.has(next));
      seen.add(next);
      marker = next;
    }
    throw new Error('Incomplete Box listing');
  }
  function check(e: Entry, b: BoxIdentity, parent: string, title: string) {
    ensure(
      e.name === title &&
        e.parent?.id === parent &&
        e.owned_by?.id === b.account &&
        e.item_status === 'active' &&
        privateItem(e),
    );
  }
  async function folder(b: BoxIdentity) {
    const found = await one(b, '0', folderName);
    ensure(found?.type === 'folder' && id(found.id));
    const f = (await read(
      b,
      'folders/' + found.id + '?fields=' + fields.replace(',file_version,size', ''),
    )) as Entry;
    check(f, b, '0', folderName);
    ensure(f.id === found.id && f.type === 'folder');
    return found.id;
  }
  async function destination(user: string) {
    const b = auth.identity(user);
    const target = { ...b, folder: await folder(b) };
    auth.assert(b);
    return target;
  }
  async function verify(t: ExportTarget) {
    ensure((await folder(t)) === t.folder);
    auth.assert(t);
  }
  async function locate(t: ExportTarget, r: CopyReceipt) {
    const f = await one(t, t.folder, name(r));
    ensure(f?.type === 'file' && id(f.id));
    const file = (await read(t, 'files/' + f.id + '?fields=' + fields)) as Entry;
    check(file, t, t.folder, name(r));
    ensure(file.type === 'file' && file.id === f.id && file.size === r.bytes && id(file.file_version?.id));
    return { item: f.id, version: file.file_version.id };
  }
  async function confirm(t: ExportTarget, r: CopyReceipt) {
    await verify(t);
    const hit = await locate(t, r);
    const response = await signedDownload(
      await auth.read(t, 'files/' + hit.item + '/content?version=' + hit.version, true),
      config.request,
      () => auth.assert(t),
    );
    ensure(response.status === 200 && !response.redirected && response.body);
    const reader = response.body.getReader(),
      hash = createHash('sha256');
    let length = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        auth.assert(t);
        if (done) break;
        length += value.byteLength;
        ensure(length <= r.bytes);
        hash.update(value);
      }
      ensure(length === r.bytes && hash.digest('hex') === r.digest);
    } finally {
      await reader.cancel().catch(() => {});
    }
    const latest = await locate(t, r);
    ensure(latest.item === hit.item && latest.version === hit.version);
    await verify(t);
    return hit;
  }
  function authorize(state: string) {
    return (
      'https://account.box.com/api/oauth2/authorize?' +
      new URLSearchParams({
        client_id: writer!.id,
        redirect_uri: redirect,
        response_type: 'code',
        scope: 'root_readwrite',
        state,
      })
    );
  }
  async function oauth(route: 'token' | 'revoke', fields: Record<string, string>) {
    return config.request('https://api.box.com/oauth2/' + route, {
      method: 'POST',
      body: new URLSearchParams({ client_id: writer!.id, client_secret: writer!.secret, ...fields }),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
  }
  // The export grant is independent from discovery. Its token never enters
  // persistent storage. Never replay an upload on an uncertain response.
  async function send(
    t: ExportTarget,
    r: CopyReceipt,
    code: string,
    bytes: Buffer,
    commit: () => void,
    revocationFailed: () => void,
  ) {
    exactBytes(bytes, r.digest, r.bytes);
    const { boundary, body } = multipart(t.folder, name(r), bytes);
    const token = await oauth('token', { code, grant_type: 'authorization_code', redirect_uri: redirect });
    ensure(token.ok && !token.redirected);
    const grant = (await boundedJson(token, 32768)) as { access_token: string; refresh_token: string };
    const valid = (s: string) => typeof s === 'string' && /^[\x21-\x7e]{12,4096}$/.test(s);
    try {
      ensure(valid(grant.access_token) && valid(grant.refresh_token));
      const authorization = 'Bearer ' + grant.access_token;
      const get = async (path: string) => {
        const res = await config.request('https://api.box.com/2.0/' + path, {
          headers: { authorization },
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
        });
        ensure(res.status === 200 && !res.redirected);
        return (await boundedJson(res)) as Entry;
      };
      ensure((await get('users/me?fields=id')).id === t.account);
      await verify(t);
      ensure(!(await one(t, t.folder, name(r))));
      const dir = await get('folders/' + t.folder + '?fields=' + fields.replace(',file_version,size', ''));
      check(dir, t, '0', folderName);
      ensure(dir.id === t.folder && dir.type === 'folder' && dir.permissions?.can_upload === true);
      auth.assert(t);
      commit();
      const result = await config.request('https://upload.box.com/api/2.0/files/content', {
        method: 'POST',
        headers: { authorization, 'content-type': 'multipart/form-data; boundary=' + boundary },
        body: new Uint8Array(body),
        redirect: 'error',
        signal: AbortSignal.timeout(60000),
      });
      await result.body?.cancel();
      ensure(result.status === 201 && !result.redirected);
    } finally {
      try {
        ensure(valid(grant.refresh_token));
        const revoked = await oauth('revoke', { token: grant.refresh_token });
        await revoked.body?.cancel();
        ensure(revoked.ok && !revoked.redirected);
      } catch {
        revocationFailed();
      }
    }
  }
  return {
    destination,
    verify,
    authorize,
    confirm,
    send,
    assert: (t: ExportTarget) => {
      auth.assert(t);
    },
  };
}
