import { randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { ApiError, assertExactKeys } from './http/errors.js';
import { digest, type Seat } from './workspace-accounts.js';
import { atomic } from './store/database.js';

export type GuestMailer = (letter: { to: string; subject: string; text: string }) => Promise<void>;
const expired = () =>
  new ApiError(
    'gone',
    'This link is invalid or has expired.',
    'Check your email address or request a new link.',
  );
const offline = () =>
  new ApiError('service_unavailable', 'Email sign-in is unavailable.', 'Try again later.');
export function mailbox(input: unknown) {
  if (typeof input === 'string' && input.trim().length <= 254) {
    const value = input.trim();
    const [local, domain, ...other] = value.split('@');
    if (
      !other.length &&
      domain &&
      local &&
      local.length <= 64 &&
      !local.includes('..') &&
      !local.startsWith('.') &&
      !local.endsWith('.') &&
      /^[A-Za-z0-9._+'%-]+$/.test(local) &&
      domain.includes('.') &&
      domain.split('.').every((s) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(s))
    )
      return local + '@' + domain.toLowerCase();
  }
  throw new ApiError('bad_request', 'Check your email address.', 'Use an address you can open now.');
}

export function guestAccess(
  db: DatabaseSync,
  origin: string,
  mail: GuestMailer | undefined,
  clock = Date.now,
) {
  atomic(db, () => db.exec(`
    CREATE TABLE IF NOT EXISTS guest_links(email TEXT PRIMARY KEY,hash TEXT UNIQUE NOT NULL,name TEXT NOT NULL,invite TEXT NOT NULL,expiry INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS guest_notices(username TEXT NOT NULL REFERENCES guests(username) ON DELETE CASCADE,clip TEXT NOT NULL REFERENCES event_clips(id) ON DELETE CASCADE,
      attempts INTEGER NOT NULL DEFAULT 0,due INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(username,clip));
    CREATE TEMP VIEW eligible_notice AS
      SELECT g.username,g.email,c.id AS clip FROM guests g JOIN event_members m ON m.username=g.username
      JOIN event_clips c ON c.member=m.id JOIN event_wishes w ON w.id=c.wish
      WHERE g.notices=1 AND c.state='pending' AND (w.member IS NULL OR c.member<>w.member) AND w.expiry>unixepoch()*1000
      UNION
      SELECT g.username,g.email,c.id FROM guests g JOIN event_members m ON m.username=g.username
      JOIN event_audience a ON a.member=m.id JOIN event_clips c ON c.id=a.clip JOIN event_wishes w ON w.id=c.wish
      WHERE g.notices=1 AND c.state='approved' AND w.expiry>unixepoch()*1000;
  `));
  const profile = (user: string) =>
    db.prepare('SELECT email,notices FROM guests WHERE username=?').get(user) as
      | { email: string; notices: number }
      | undefined;
  function validInvite(invite: unknown) {
    if (invite === '' || invite === undefined) return '';
    if (
      typeof invite !== 'string' ||
      !/^[a-zA-Z0-9_-]{32}$/.test(invite) ||
      !db.prepare('SELECT 1 FROM events WHERE invite=? AND until>?').get(digest(invite), clock())
    )
      throw new ApiError('gone', 'This invitation has expired.', 'Ask the host for a new invitation.');
    return invite;
  }
  const deliveries = new Set<Promise<void>>();
  async function request(input: unknown, checkName: (name: unknown) => string, throttle: (hash: string) => void) {
    if (!mail || stopped || deliveries.size >= 8) throw offline();
    const body = assertExactKeys(input, ['email', 'invite', 'name']);
    const to = mailbox(body.email);
    throttle(digest(to.toLowerCase()));
    const invite = validInvite(body.invite);
    const name = invite ? checkName(body.name) : '';
    if (!invite && !db.prepare('SELECT 1 FROM guests WHERE email=?').get(to)) return;
    const code = randomBytes(32).toString('base64url');
    const hash = digest(code);
    db.prepare('INSERT OR REPLACE INTO guest_links VALUES(?,?,?,?,?)').run(
      to,
      hash,
      name,
      digest(invite),
      clock() + 600000,
    );
    const link = origin + '/guest#verify=' + code + (invite ? '&event=' + invite : '');
    let accepted = false;
    const job = Promise.resolve()
      .then(() =>
        mail({
          to,
          subject: 'Your private Countershot sign-in link',
          text:
            'Open this link and enter your email address to sign in. It works once for 10 minutes. Only use the newest link.\n\n' +
            link +
            '\n\nIf you didn’t request this, ignore this message. Never forward this link.',
        }),
      )
      .then(() => {
        accepted = true;
      })
      .catch(() => {
        db.prepare('DELETE FROM guest_links WHERE hash=?').run(hash);
        console.error('Guest sign-in mail could not be delivered.');
      })
      .finally(() => deliveries.delete(job));
    deliveries.add(job);
    // Returning guests get the same response even for an unknown address.
    // Invitations send to every valid address, so we can report a mail failure.
    if (!invite) return;
    await job;
    if (!accepted)
      throw new ApiError(
        'service_unavailable',
        'We couldn’t send your sign-in link.',
        'Check the address and try again.',
      );
    validInvite(invite);
    if (!db.prepare('SELECT 1 FROM guest_links WHERE hash=? AND expiry>?').get(hash, clock()))
      throw new ApiError(
        'conflict',
        'This link is no longer active.',
        'Open your newest email or request a fresh link.',
      );
  }
  function claim(input: unknown): Seat {
    if (!mail || stopped) throw offline();
    const body = assertExactKeys(input, ['email', 'code', 'invite']);
    const email = mailbox(body.email);
    if (typeof body.code !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(body.code)) throw expired();
    const hash = digest(body.code);
    return atomic(db, () => {
      const invite = validInvite(body.invite);
      const issued = db
        .prepare('DELETE FROM guest_links WHERE email=? AND hash=? AND invite=? AND expiry>? RETURNING name')
        .get(email, hash, digest(invite), clock());
      if (!issued) throw expired();
      const existing = db
        .prepare(
          'SELECT a.username,a.name,a.role,a.workspace FROM guests g JOIN accounts a USING(username) WHERE g.email=?',
        )
        .get(email) as Seat | undefined;
      if (existing) return existing;
      if (!invite) throw expired();
      return createGuest(email,String(issued.name));
    });
  }
  function createGuest(email: string, name: string): Seat {
    const username = 'guest-' + randomBytes(5).toString('hex'),
      workspace = randomUUID();
    db.prepare("INSERT INTO accounts(username,name,workspace,role,welcomed) VALUES(?,?,?,'a',1)").run(
      username,
      name,
      workspace,
    );
    db.prepare("INSERT INTO members(workspace,role,username) VALUES(?,'a',?)").run(workspace, username);
    db.prepare('INSERT INTO guests(username,email) VALUES(?,?)').run(username, email);
    return { username, name, workspace, role: 'a' };
  }
  function setNotices(user: string, enabled: unknown) {
    if (typeof enabled !== 'boolean' || (enabled && !mail)) throw offline();
    atomic(db, () => {
      const changed = db
        .prepare('UPDATE guests SET notices=? WHERE username=? AND notices<>?')
        .run(+enabled, user, +enabled);
      // Never deliver earlier discoveries when someone subscribes or re-enables.
      if (changed.changes && enabled)
        db.prepare(
          'INSERT OR REPLACE INTO guest_notices SELECT username,clip,3,0 FROM eligible_notice WHERE username=?',
        ).run(user);
    });
  }
  let stopped = false;
  async function drain() {
    db.prepare('DELETE FROM guest_links WHERE expiry<=?').run(clock());
    if (!mail || stopped) return;
    db.exec('INSERT OR IGNORE INTO guest_notices(username,clip) SELECT username,clip FROM eligible_notice');
    for (let count = 0; count < 8 && !stopped; count++) {
      const next = atomic(db, () => {
        const now = clock();
        const row = db
          .prepare(
            `SELECT n.username,e.email,n.clip FROM guest_notices n JOIN eligible_notice e USING(username,clip)
            JOIN event_clips c ON c.id=n.clip JOIN event_wishes w ON w.id=c.wish
            WHERE n.attempts<3 AND n.due<=? AND w.expiry>? ORDER BY n.due,n.rowid LIMIT 1`,
          )
          .get(now, now);
        if (!row) return;
        db.prepare('UPDATE guest_notices SET attempts=attempts+1,due=? WHERE username=? AND clip=?').run(
          now + 300000,
          row.username!,
          row.clip!,
        );
        return { user: String(row.username), to: String(row.email), clip: String(row.clip) };
      });
      if (!next) break;
      try {
        await mail({
          to: next.to,
          subject: 'An update in Countershot',
          text:
            'Sign in to see your private update.\n\n' +
            origin +
            '/guest\n\nYou can turn off these emails in Account.',
        });
        db.prepare('UPDATE guest_notices SET attempts=3 WHERE username=? AND clip=?').run(
          next.user,
          next.clip,
        );
      } catch {
        console.error('A guest notice could not be delivered.');
      }
    }
  }
  let pending: Promise<void> | undefined;
  function tick() {
    return (pending ??= drain()
      .catch(() => console.error('Guest notice check interrupted.'))
      .finally(() => {
        pending = undefined;
      }));
  }
  const timer = setInterval(tick, 60000);
  timer.unref();
  void tick();
  return {
    profile,
    validInvite,
    createGuest,
    request,
    claim,
    setNotices,
    tick,
    async stop() {
      stopped = true;
      clearInterval(timer);
      await pending;
      await Promise.allSettled(deliveries);
    },
  };
}
