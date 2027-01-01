import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { NextFunction, Request, Response } from 'express';
import { ApiError, assertExactKeys } from './errors.js';
import { isNonEmptyString, type SessionInfo } from '../../shared/contracts.js';

export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
export const ABSOLUTE_TIMEOUT_MS = 8 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 60_000;
const LOGIN_MAX_FAILURES = 5;

export interface AuthenticatedSession {
  tokenHash: string;
  ownerId: string;
  role: 'a' | 'b';
  username: string;
  displayLabel: string;
  csrfToken: string;
  origin: string;
  idleExpiresAt: string;
  absoluteExpiresAt: string;
}

export interface SessionServiceOptions {
  db: DatabaseSync;
  role: 'a' | 'b';
  allowedOrigin: string;
  cookieName?: string;
  tokenPrefix?: string;
  clock?: () => number;
}

/* eslint-disable @typescript-eslint/no-namespace */
declare global {
  namespace Express {
    interface Request {
      countershotSession?: AuthenticatedSession;
    }
  }
}
/* eslint-enable @typescript-eslint/no-namespace */

export function cookieNameForRole(role: 'a' | 'b'): string {
  return `cs_sid_${role}`;
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    try {
      if (key) out[key] = decodeURIComponent(val);
    } catch {
      // Ignore malformed cookies rather than failing the entire session lookup.
    }
  }
  return out;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyPassword(
  password: string,
  storedHashHex: string,
  storedSaltHex: string,
  kdfParamsJson: string,
): boolean {
  const params = JSON.parse(kdfParamsJson) as { N: number; r: number; p: number; keyLen: number };
  const derived = crypto.scryptSync(password, Buffer.from(storedSaltHex, 'hex'), params.keyLen, {
    N: params.N,
    r: params.r,
    p: params.p,
    maxmem: 192 * 1024 * 1024,
  });
  const expected = Buffer.from(storedHashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function createSessionHandlers(options: SessionServiceOptions) {
  const clock = options.clock ?? (() => Date.now());
  const cookieName = options.cookieName ?? cookieNameForRole(options.role);
  const isSecure = options.allowedOrigin.startsWith('https://');
  const loginFailures = new Map<string, { count: number; resetAtMs: number }>();

  function formatSetCookie(token: string, maxAgeSeconds: number): string {
    const parts = [
      `${cookieName}=${encodeURIComponent(token)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    ];
    if (isSecure) {
      parts.push('Secure');
    }
    return parts.join('; ');
  }

  function assertOrigin(req: Request): void {
    const origin = req.headers.origin;
    if (typeof origin !== 'string' || origin !== options.allowedOrigin) {
      throw new ApiError(
        'forbidden',
        'Request origin is not permitted.',
        'Use this application from its own address.',
      );
    }
  }

  function lookupSession(req: Request, renew = true): AuthenticatedSession | null {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[cookieName];
    if (!rawToken) return null;

    const tokenHash = hashToken(rawToken);
    const row = options.db
      .prepare(
        `SELECT s.token_hash, s.owner_id, s.origin, s.csrf_token, s.idle_expires_at,
                s.absolute_expires_at, s.credential_version, s.revoked_at,
                o.role, o.username, o.display_label, o.credential_version AS current_cred_version
         FROM sessions s
         JOIN owners o ON o.id = s.owner_id
         WHERE s.token_hash = ?`,
      )
      .get(tokenHash) as
      | {
          token_hash: string;
          owner_id: string;
          origin: string;
          csrf_token: string;
          idle_expires_at: string;
          absolute_expires_at: string;
          credential_version: number;
          revoked_at: string | null;
          role: 'a' | 'b';
          username: string;
          display_label: string;
          current_cred_version: number;
        }
      | undefined;

    if (!row) return null;
    if (row.role !== options.role || row.origin !== options.allowedOrigin) return null;
    if (row.revoked_at !== null) return null;
    if (row.credential_version !== row.current_cred_version) return null;

    const nowMs = clock();
    if (Date.parse(row.idle_expires_at) <= nowMs || Date.parse(row.absolute_expires_at) <= nowMs) {
      return null;
    }

    // A paused player still renews its two-second media permission. That
    // heartbeat must not count as activity on the owner's sign-in session.
    const background =
      (req.method === 'GET' && req.headers['x-countershot-poll'] === '1') ||
      (req.method === 'POST' && /^\/api\/moments\/[^/]+\/\d+\/playback$/.test(req.path)) ||
      // At the workspace boundary the playback request is still unparsed.
      (req.method === 'POST' && /^\/api\/wishes\/[^/]+\/playback\/?$/i.test(req.path)) ||
      (req.method === 'POST' &&
        ['/wishes/:id/playback', '/saves/:id/authorize'].includes(req.route?.path) &&
        req.body?.action === 'renew');
    const nextIdleIso = background || !renew
      ? row.idle_expires_at
      : new Date(Math.min(nowMs + IDLE_TIMEOUT_MS, Date.parse(row.absolute_expires_at))).toISOString();
    if (!background && renew)
      options.db
        .prepare('UPDATE sessions SET last_seen_at = ?, idle_expires_at = ? WHERE token_hash = ?')
        .run(new Date(nowMs).toISOString(), nextIdleIso, tokenHash);

    return {
      tokenHash: row.token_hash,
      ownerId: row.owner_id,
      role: row.role,
      username: row.username,
      displayLabel: row.display_label,
      csrfToken: row.csrf_token,
      origin: row.origin,
      idleExpiresAt: nextIdleIso,
      absoluteExpiresAt: row.absolute_expires_at,
    };
  }

  function requireSession(req: Request, _res: Response, next: NextFunction): void {
    const sess = lookupSession(req);
    if (!sess) {
      next(
        new ApiError('unauthorized', 'Your session is missing or has expired.', 'Sign in again to continue.'),
      );
      return;
    }
    req.countershotSession = sess;
    next();
  }

  function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
    try {
      assertOrigin(req);
      const sess = req.countershotSession;
      if (!sess) {
        throw new ApiError('unauthorized', 'Sign in first.', 'Sign in again to continue.');
      }
      const header = req.headers['x-csrf-token'];
      if (typeof header !== 'string' || !timingSafeStringEqual(header, sess.csrfToken)) {
        throw new ApiError(
          'forbidden',
          'Missing or invalid request confirmation token.',
          'Reload the page and retry.',
        );
      }
      next();
    } catch (err) {
      next(err);
    }
  }

  function loginHandler(req: Request, res: Response, next: NextFunction): void {
    try {
      assertOrigin(req);
      const body = assertExactKeys(req.body, ['username', 'password']);
      const username = body.username;
      const password = body.password;
      if (!isNonEmptyString(username, 64) || !isNonEmptyString(password, 256)) {
        throw new ApiError(
          'bad_request',
          'Username and password are required.',
          'Enter both fields and try again.',
        );
      }

      const nowMs = clock();
      const bucketKey = `${req.socket.remoteAddress ?? 'local'}:${username.toLowerCase()}`;
      const bucket = loginFailures.get(bucketKey);
      if (bucket && bucket.resetAtMs > nowMs && bucket.count >= LOGIN_MAX_FAILURES) {
        throw new ApiError(
          'rate_limited',
          'Too many failed sign-in attempts.',
          'Wait a minute before trying again.',
          new Date(bucket.resetAtMs).toISOString(),
        );
      }

      const owner = options.db
        .prepare(
          'SELECT id, role, username, display_label, password_hash, password_salt, kdf_params, credential_version FROM owners WHERE username = ? AND role = ?',
        )
        .get(username, options.role) as
        | {
            id: string;
            role: 'a' | 'b';
            username: string;
            display_label: string;
            password_hash: string;
            password_salt: string;
            kdf_params: string;
            credential_version: number;
          }
        | undefined;

      const valid =
        owner && verifyPassword(password, owner.password_hash, owner.password_salt, owner.kdf_params);
      if (!owner || !valid) {
        const nextCount = bucket && bucket.resetAtMs > nowMs ? bucket.count + 1 : 1;
        const resetAtMs = bucket && bucket.resetAtMs > nowMs ? bucket.resetAtMs : nowMs + LOGIN_WINDOW_MS;
        loginFailures.set(bucketKey, { count: nextCount, resetAtMs });
        if (nextCount >= LOGIN_MAX_FAILURES) {
          throw new ApiError(
            'rate_limited',
            'Too many failed sign-in attempts.',
            'Wait a minute before trying again.',
            new Date(resetAtMs).toISOString(),
          );
        }
        throw new ApiError(
          'unauthorized',
          'Invalid username or password.',
          'Check your credentials and try again.',
        );
      }

      loginFailures.delete(bucketKey);

      res.status(200).json(issueSession(req, res, owner).info);
    } catch (err) {
      next(err);
    }
  }

  // The workspace router has already authenticated the account before switching friends.
  function issueSession(
    req: Request,
    res: Response,
    owner: {
      id: string;
      role: 'a' | 'b';
      username: string;
      display_label: string;
      credential_version: number;
    },
    until = Infinity,
  ) {
    const nowMs = clock();
    // Rotate any existing session token.
    const prevCookies = parseCookies(req.headers.cookie);
    const prevRaw = prevCookies[cookieName];
    if (prevRaw) {
      options.db
        .prepare('UPDATE sessions SET revoked_at = COALESCE(revoked_at, ?) WHERE token_hash = ?')
        .run(new Date(nowMs).toISOString(), hashToken(prevRaw));
    }

    const newToken = (options.tokenPrefix ?? '') + crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(newToken);
    const csrfToken = crypto.randomBytes(24).toString('base64url');
    const issuedAt = new Date(nowMs).toISOString();
    const idleExpiresAt = new Date(Math.min(until, nowMs + IDLE_TIMEOUT_MS)).toISOString();
    const absoluteExpiresAt = new Date(Math.min(until, nowMs + ABSOLUTE_TIMEOUT_MS)).toISOString();

    options.db
      .prepare(
        `INSERT INTO sessions (token_hash, owner_id, origin, csrf_token, issued_at, last_seen_at, idle_expires_at, absolute_expires_at, credential_version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        tokenHash,
        owner.id,
        options.allowedOrigin,
        csrfToken,
        issuedAt,
        issuedAt,
        idleExpiresAt,
        absoluteExpiresAt,
        owner.credential_version,
      );

    res.setHeader('Set-Cookie', formatSetCookie(newToken, ABSOLUTE_TIMEOUT_MS / 1000));
    const info: SessionInfo = {
      role: owner.role,
      username: owner.username,
      displayLabel: owner.display_label,
      csrfToken,
      idleExpiresAt,
      absoluteExpiresAt,
    };
    return { info, tokenHash };
  }

  function getSessionHandler(req: Request, res: Response): void {
    const sess = req.countershotSession!;
    const info: SessionInfo = {
      role: sess.role,
      username: sess.username,
      displayLabel: sess.displayLabel,
      csrfToken: sess.csrfToken,
      idleExpiresAt: sess.idleExpiresAt,
      absoluteExpiresAt: sess.absoluteExpiresAt,
    };
    res.status(200).json(info);
  }

  function logoutHandler(req: Request, res: Response): void {
    const sess = req.countershotSession!;
    options.db
      .prepare('UPDATE sessions SET revoked_at = COALESCE(revoked_at, ?) WHERE token_hash = ?')
      .run(new Date(clock()).toISOString(), sess.tokenHash);
    res.setHeader('Set-Cookie', formatSetCookie('', 0));
    res.status(204).end();
  }

  return {
    lookupSession,
    requireSession,
    requireCsrf,
    loginHandler,
    issueSession,
    getSessionHandler,
    logoutHandler,
  };
}
