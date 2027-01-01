import { atomic } from './store/database.js';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { writableStore } from './store/cloud.js';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { ApiError } from './http/errors.js';

export type Seat = { workspace: string; role: 'a' | 'b'; username: string; name: string };
export type Account = Seat & { welcomed: number; recovery: string | null };
export type Credential = { hash: string; salt: string; params: string };
export const digest = (key: string) => createHash('sha256').update(key).digest('hex');
export const unauth = () => new ApiError('unauthorized', 'Sign in to continue.', 'Your session has ended.');
export const invalidInvite = () =>
  new ApiError(
    'gone',
    'This invitation has expired or was already used.',
    'Ask your friend for a fresh link.',
  );

export function accountDirectory(root: string) {
  const db = writableStore(path.join(root, 'accounts.sqlite'));
  try {
    db.exec('PRAGMA foreign_keys=ON');
    atomic(db, () => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS accounts(
          username TEXT PRIMARY KEY, name TEXT NOT NULL, workspace TEXT NOT NULL, role TEXT NOT NULL,
          welcomed INTEGER DEFAULT 0, invite TEXT UNIQUE, expires INTEGER, recovery TEXT, UNIQUE(workspace,role));
        CREATE TABLE IF NOT EXISTS workos_identities(
          subject TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE REFERENCES accounts(username) ON DELETE CASCADE);
        CREATE TABLE IF NOT EXISTS guests(
          username TEXT PRIMARY KEY REFERENCES accounts(username), email TEXT NOT NULL UNIQUE,
          notices INTEGER NOT NULL DEFAULT 0 CHECK(notices IN (0,1)));
        CREATE TABLE IF NOT EXISTS credentials(
          username TEXT PRIMARY KEY REFERENCES accounts(username), hash TEXT NOT NULL, salt TEXT NOT NULL, params TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS members(
          workspace TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('a','b')), username TEXT NOT NULL REFERENCES accounts(username),
          invite TEXT UNIQUE, expires INTEGER, PRIMARY KEY(workspace,role), UNIQUE(workspace,username));
        CREATE INDEX IF NOT EXISTS member_lookup ON members(username);
        CREATE TABLE IF NOT EXISTS last_open(
          username TEXT PRIMARY KEY, workspace TEXT NOT NULL,
          FOREIGN KEY(workspace,username) REFERENCES members(workspace,username));
        CREATE TABLE IF NOT EXISTS access_tokens(
          token TEXT PRIMARY KEY, username TEXT NOT NULL, workspace TEXT NOT NULL, expiry INTEGER NOT NULL,
          FOREIGN KEY(workspace,username) REFERENCES members(workspace,username));
        CREATE INDEX IF NOT EXISTS token_expiry ON access_tokens(expiry);
        INSERT OR IGNORE INTO members SELECT workspace,role,username,invite,expires FROM accounts;`);
      // Existing personal installations kept credentials in the user's first role database.
      for (const row of db
        .prepare(`SELECT * FROM accounts WHERE username NOT IN
          (SELECT username FROM credentials UNION SELECT username FROM guests UNION SELECT username FROM workos_identities)`)
        .all()) {
        const previous = new DatabaseSync(
          path.join(root, String(row.workspace), String(row.role), 'store.sqlite'),
          { readOnly: true },
        );
        try {
          const old = previous
            .prepare('SELECT password_hash,password_salt,kdf_params FROM owners WHERE username=?')
            .get(row.username!);
          if (!old) throw Error('Cannot locate previous account credentials.');
          db.prepare('INSERT INTO credentials VALUES(?,?,?,?)').run(
            row.username!,
            old.password_hash!,
            old.password_salt!,
            old.kdf_params!,
          );
        } finally {
          previous.close();
        }
      }
    });
  } catch (error) {
    db.close();
    throw error;
  }
  const account = (user: string) =>
    db.prepare('SELECT * FROM accounts WHERE username=?').get(user) as Account | undefined;
  const seat = (user: string, space: string) =>
    db
      .prepare(
        'SELECT m.workspace,m.role,m.username,a.name FROM members m JOIN accounts a USING(username) WHERE m.username=? AND m.workspace=?',
      )
      .get(user, space) as Seat | undefined;
  function spaces(user: string) {
    return db
      .prepare(
        `SELECT m.workspace AS id, m.role, a.name AS partner, a.username AS handle,
      CASE WHEN m.expires > ? THEN m.expires END AS pending
      FROM members m LEFT JOIN members other ON other.workspace=m.workspace AND other.role<>m.role
      LEFT JOIN accounts a ON other.username=a.username WHERE m.username=? ORDER BY m.rowid`,
      )
      .all(Date.now(), user) as {
      id: string;
      role: 'a' | 'b';
      partner: string | null;
      handle: string | null;
      pending: number | null;
    }[];
  }
  function sender(key: unknown, user: string) {
    if (typeof key !== 'string' || key.length !== 32) throw invalidInvite();
    const from = db
      .prepare(
        `SELECT m.workspace,m.username,a.name FROM members m JOIN accounts a USING(username)
      WHERE m.role='a' AND m.invite=? AND m.expires>?`,
      )
      .get(digest(String(key)), Date.now()) as
      { workspace: string; username: string; name: string } | undefined;
    if (!from) throw invalidInvite();
    if (from.username === user)
      throw new ApiError('conflict', 'This is your own invitation.', 'Send it to a friend.');
    if (spaces(user).some((s) => s.handle === from.username))
      throw new ApiError(
        'conflict',
        'You’re already friends. You can both request clips.',
        'Open your inbox or check Partners.',
      );
    return from;
  }
  function join(user: string, key: unknown) {
    const { workspace } = sender(key, user);
    db.prepare("INSERT INTO members(workspace,role,username) VALUES(?,'b',?)").run(workspace, user);
    db.prepare("UPDATE members SET invite=NULL,expires=NULL WHERE workspace=? AND role='a'").run(workspace);
    return workspace;
  }
  function save(user: string, value: Credential) {
    db.prepare('INSERT OR REPLACE INTO credentials VALUES(?,?,?,?)').run(
      user,
      value.hash,
      value.salt,
      value.params,
    );
    db.prepare('DELETE FROM access_tokens WHERE username=?').run(user);
    db.prepare('UPDATE accounts SET recovery=NULL WHERE username=?').run(user);
  }
  const credential = (user: string) =>
    db.prepare('SELECT * FROM credentials WHERE username=?').get(user) as Credential | undefined;
  return { db, account, credential, save, seat, spaces, sender, join };
}

const defaults = { N: 131072, r: 8, p: 1, keyLen: 64 };
export function passwordService() {
  let busy = 0;
  async function derive(password: string, salt: string, params: typeof defaults) {
    if (busy >= 2) throw new ApiError('rate_limited', 'Sign-in is busy.', 'Try again in a few seconds.');
    busy++;
    try {
      return await new Promise<Buffer>((resolve, reject) =>
        scrypt(
          password,
          Buffer.from(salt, 'hex'),
          params.keyLen,
          { N: params.N, r: params.r, p: params.p, maxmem: 192 * 1024 * 1024 },
          (err, result) => (err ? reject(err) : resolve(result)),
        ),
      );
    } finally {
      busy--;
    }
  }
  return {
    async hash(password: string) {
      const salt = randomBytes(16).toString('hex');
      return {
        salt,
        hash: (await derive(password, salt, defaults)).toString('hex'),
        params: JSON.stringify(defaults),
      };
    },
    async matches(password: unknown, row?: Credential) {
      if (typeof password !== 'string' || !password || password.length > 256) return false;
      const input = await derive(
        password,
        row?.salt ?? '00'.repeat(16),
        row ? JSON.parse(row.params) : defaults,
      );
      return !!row && timingSafeEqual(input, Buffer.from(row.hash, 'hex'));
    },
  };
}
