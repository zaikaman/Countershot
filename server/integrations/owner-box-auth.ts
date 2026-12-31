import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { digest } from '../workspace-accounts.js';
import { atomic } from '../store/database.js';
import { boundedJson } from './discovery.js';
import { ApiError } from '../http/errors.js';

export type OwnerBoxConfig = {
  id: string; secret: string; key: Buffer; request: typeof fetch;
  exports?: { id: string; secret: string };
  downloadGrant?: boolean;
};
export function ownerBoxConfig(env: NodeJS.ProcessEnv): OwnerBoxConfig | undefined {
  if (env.COUNTERSHOT_BOX_DISCOVERY !== 'enabled') return;
  const id = env.COUNTERSHOT_BOX_CLIENT_ID,
    secret = env.COUNTERSHOT_BOX_CLIENT_SECRET,
    key = env.COUNTERSHOT_BOX_ENCRYPTION_KEY;
  if (
    !id ||
    !secret ||
    !key ||
    ![id, secret].every((s) => /^[a-zA-Z0-9_-]{16,128}$/.test(s)) ||
    !/^[a-f0-9]{64}$/.test(key)
  )
    throw Error('Configure dedicated Box discovery credentials and a private 32-byte key.');
  const writer = env.COUNTERSHOT_BOX_EXPORT_CLIENT_ID;
  const writerSecret = env.COUNTERSHOT_BOX_EXPORT_CLIENT_SECRET;
  const config: OwnerBoxConfig = { id, secret, key: Buffer.from(key, 'hex'), request: fetch };
  if (env.COUNTERSHOT_BOX_DOWNLOAD_GRANT === 'readwrite') config.downloadGrant = true;
  if (writer !== undefined || writerSecret !== undefined) {
    if (!writer || !writerSecret || writer === id || writerSecret === secret ||
      ![writer, writerSecret].every((s) => /^[a-zA-Z0-9_-]{16,128}$/.test(s)))
      throw Error('Use a separate Box app for export approvals.');
    config.exports = { id: writer, secret: writerSecret };
  }
  return config;
}

export class BoxDownloadDenied extends Error {}

const host = 'https://api.box.com';
const secret = () => randomBytes(32).toString('base64url');
const failure = () =>
  new ApiError('service_unavailable', 'Box couldn’t complete the connection.', 'Try again or reconnect Box.');
function requireBox(ok: unknown): asserts ok {
  if (!ok) throw failure();
}

// Follow one Box-signed redirect without forwarding any account headers.
export async function signedDownload(response: Response, request: typeof fetch, guard: () => void) {
  if (response.status !== 302) return response;
  await response.body?.cancel();
  const url = new URL(response.headers.get('location') ?? '');
  requireBox(
    url.protocol === 'https:' && !url.port && !url.username && !url.password &&
    /^(?:public|dl(?:[2-9]|1[0-9]|20)?)\.boxcloud\.com$/.test(url.hostname),
  );
  guard();
  return request(url, { redirect: 'error', signal: AbortSignal.timeout(60000) });
}
type Tokens = { access: string; refresh: string; expires: number };
type Binding = { username: string; account: string; generation: string; sealed: string; status: string };
export type BoxIdentity = Pick<Binding, 'username' | 'account' | 'generation'>;

export function ownerBoxAuth(db: DatabaseSync, origin: string, config: OwnerBoxConfig, clock = Date.now) {
  const redirect = origin + '/api/box/callback';
  const { key, id, secret: clientSecret, request } = config;
  db.exec(`CREATE TABLE IF NOT EXISTS box_login(
 username TEXT PRIMARY KEY REFERENCES accounts(username),session TEXT NOT NULL,state TEXT UNIQUE NOT NULL,
 expires INTEGER NOT NULL,generation TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS owner_box(
 username TEXT PRIMARY KEY REFERENCES accounts(username), account TEXT NOT NULL UNIQUE,generation TEXT NOT NULL UNIQUE,
 sealed TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('ready','reconnect','revoking')));`);
  const row = (user: string) =>
    db.prepare('SELECT * FROM owner_box WHERE username=?').get(user) as Binding | undefined;
  const aad = (b: BoxIdentity) =>
    Buffer.from(JSON.stringify(['box-read-v1', origin, id, b.username, b.account, b.generation]));
  function seal(b: BoxIdentity, t: Tokens) {
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(aad(b));
    const data = Buffer.concat([cipher.update(JSON.stringify(t), 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
  }
  function open(b: Binding): Tokens {
    const bytes = Buffer.from(b.sealed, 'base64');
    const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    cipher.setAAD(aad(b));
    cipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8'));
  }
  async function oauth(action: 'token' | 'revoke', params: Record<string, string>) {
    return request(host + '/oauth2/' + action, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      body: new URLSearchParams({ client_id: id, client_secret: clientSecret, ...params }),
    });
  }
  async function exchange(params: Record<string, string>): Promise<Tokens> {
    const r = await oauth('token', params);
    requireBox(r.ok && !r.redirected);
    const t = (await boundedJson(r, 32768)) as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
    };
    requireBox(
      [t.access_token, t.refresh_token].every(
        (s) => typeof s === 'string' && /^[\x21-\x7e]{12,4096}$/.test(s),
      ) &&
        Number.isSafeInteger(t.expires_in) &&
        t.expires_in > 90,
    );
    return { access: t.access_token, refresh: t.refresh_token, expires: clock() + 1000 * t.expires_in };
  }
  async function revoke(t: Tokens) {
    const r = await oauth('revoke', { token: t.refresh });
    await r.body?.cancel();
    requireBox(r.ok && !r.redirected);
  }
  const api = (access: string, route: string, download = false) =>
    request(host + '/2.0/' + route, {
      method: 'GET',
      headers: { authorization: 'Bearer ' + access },
      redirect: download ? 'manual' : 'error',
      signal: AbortSignal.timeout(20000),
    });
  async function identify(t: Tokens) {
    const r = await api(t.access, 'users/me?fields=id');
    requireBox(r.ok && !r.redirected);
    const me = (await boundedJson(r, 16384)) as { id: string };
    requireBox(typeof me.id === 'string' && /^[1-9]\d{0,31}$/.test(me.id));
    return me.id;
  }
  function scope() {
    return config.downloadGrant ? 'root_readwrite' : 'root_readonly';
  }
  function begin(user: string, session: string) {
    const old = row(user);
    requireBox(!old || old.status === 'reconnect');
    const state = secret();
    db.prepare('DELETE FROM box_login WHERE expires<=?').run(clock());
    db.prepare('INSERT OR REPLACE INTO box_login VALUES(?,?,?,?,?)').run(
      user,
      session,
      digest(state),
      clock() + 600000,
      old?.generation ?? '',
    );
    return (
      'https://account.box.com/api/oauth2/authorize?' +
      new URLSearchParams({
        response_type: 'code',
        client_id: id,
        state,
        scope: scope(),
        redirect_uri: redirect,
      })
    );
  }
  // Single-use state is tied to the same signed-in owner, browser session and prior grant.
  async function finish(user: string, session: string, state: unknown, code: unknown, guard: () => void) {
    requireBox(typeof state === 'string' && state.length === 43);
    const pending = db
      .prepare('SELECT * FROM box_login WHERE username=? AND session=? AND state=? AND expires>?')
      .get(user, session, digest(state), clock());
    requireBox(pending && typeof code === 'string' && code.length > 0 && code.length <= 1024);
    guard();
    const t = await exchange({ grant_type: 'authorization_code', code, redirect_uri: redirect });
    try {
      const account = await identify(t);
      guard();
      const old = row(user);
      requireBox(
        (old?.generation ?? '') === pending.generation &&
          (!old || (old.status === 'reconnect' && old.account === account)),
      );
      const binding = { username: user, account, generation: randomUUID() };
      atomic(db, () => {
        requireBox(
          db
            .prepare('DELETE FROM box_login WHERE username=? AND session=? AND state=? AND expires>?')
            .run(user, session, digest(state), clock()).changes === 1,
        );
        db.prepare(
          "INSERT INTO owner_box VALUES(?,?,?,?,'ready') ON CONFLICT(username) DO UPDATE SET generation=excluded.generation,sealed=excluded.sealed,status='ready'",
        ).run(user, account, binding.generation, seal(binding, t));
      });
    } catch {
      await revoke(t).catch(() => {});
      throw failure();
    }
  }
  function assert(b: BoxIdentity) {
    const current = row(b.username);
    requireBox(
      current?.generation === b.generation && current.account === b.account && current.status === 'ready',
    );
    return current;
  }
  const refreshing = new Map<string, Promise<Tokens>>();
  async function renew(b: Binding, t: Tokens) {
    let next: Tokens | undefined;
    try {
      next = await exchange({ grant_type: 'refresh_token', refresh_token: t.refresh });
      requireBox((await identify(next)) === b.account);
      requireBox(
        db
          .prepare("UPDATE owner_box SET sealed=? WHERE generation=? AND sealed=? AND status='ready'")
          .run(seal(b, next), b.generation, b.sealed).changes === 1,
      );
      return next;
    } catch {
      db.prepare(
        "UPDATE owner_box SET status='reconnect' WHERE generation=? AND sealed=? AND status='ready'",
      ).run(b.generation, b.sealed);
      if (next) await revoke(next).catch(() => {});
      throw failure();
    }
  }
  async function tokens(b: BoxIdentity) {
    const current = assert(b);
    const t = open(current);
    if (t.expires > clock() + 90000) return t;
    let pending = refreshing.get(b.generation);
    if (!pending) {
      pending = renew(current, t).finally(() => refreshing.delete(b.generation));
      refreshing.set(b.generation, pending);
    }
    return pending;
  }
  function identity(user: string) {
    const b = row(user);
    if (!b || b.status !== 'ready') throw failure();
    return { username: user, account: b.account, generation: b.generation };
  }
  async function read(b: BoxIdentity, route: string, download = false) {
    requireBox(
      /^(?:users\/me|(?:folders|files)\/\d+(?:\/(?:items|content))?)\?/.test(route) && !/[#\r\n]/.test(route),
    );
    const t = await tokens(b);
    assert(b);
    const r = await api(t.access, route, download);
    try {
      assert(b);
      if (download && r.status === 403) throw new BoxDownloadDenied();
      if (r.status === 401)
        db.prepare("UPDATE owner_box SET status='reconnect' WHERE generation=? AND status='ready'").run(
          b.generation,
        );
      requireBox(!r.redirected && (r.status === 200 || (download && r.status === 302)));
      return r;
    } catch (e) {
      await r.body?.cancel();
      throw e;
    }
  }
  async function disconnect(user: string) {
    const b = atomic(db, () => {
      db.prepare('DELETE FROM box_login WHERE username=?').run(user);
      return db.prepare("UPDATE owner_box SET status='revoking' WHERE username=? RETURNING *").get(user) as
        | Binding
        | undefined;
    });
    if (!b) return;
    await refreshing.get(b.generation)?.catch(() => {});
    await revoke(open(b));
    db.prepare("DELETE FROM owner_box WHERE generation=? AND status='revoking'").run(b.generation);
  }
  return {
    scope,
    begin,
    finish,
    read,
    identity,
    assert,
    disconnect,
    status: (user: string) => row(user)?.status ?? 'off',
  };
}
export type OwnerBoxAuth = ReturnType<typeof ownerBoxAuth>;
