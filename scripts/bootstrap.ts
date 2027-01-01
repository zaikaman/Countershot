import { keepBootstrap } from '../server/store/cloud.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalizePath, isInsideOrEqual, type OwnerRole } from '../server/config.js';
import { openRoleDatabase } from '../server/store/database.js';
import { DEFAULT_PAIR_LIFETIME_MS, seedInvitation } from '../server/store/pairs.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
function findRepoRoot(startDir: string): string {
  let cur = path.resolve(startDir);
  while (true) {
    if (fs.existsSync(path.join(cur, 'package.json'))) return cur;
    const parent = path.dirname(cur);
    if (parent === cur) return path.resolve(startDir);
    cur = parent;
  }
}
const repoRoot = findRepoRoot(scriptDir);

const SCRYPT_PARAMS = { N: 16_384, r: 8, p: 1, keyLen: 64 } as const;

export interface BootstrapMaterial {
  schemaVersion: 1;
  createdAt: string;
  rotatedAt?: string;
  users: Record<'a' | 'b', { id: string; username: string; displayLabel: string; password: string }>;
  invitations: { a: string; b: string };
  serviceSecrets: {
    aToB: string;
    aToC: string;
    bToA: string;
    bToC: string;
  };
}

export function hashPassword(password: string, cost = SCRYPT_PARAMS.N as number): { hash: string; salt: string; kdfParams: string } {
  const saltBuf = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, saltBuf, SCRYPT_PARAMS.keyLen, {
    N: cost,
    maxmem:192*1024*1024,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p,
  });
  return {
    hash: derived.toString('hex'),
    salt: saltBuf.toString('hex'),
    kdfParams: JSON.stringify({...SCRYPT_PARAMS,N:cost}),
  };
}

function randomSecret(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function assertSafeBootstrapRoot(rawRoot: string): string {
  if (!rawRoot || !rawRoot.trim()) {
    throw new Error('COUNTERSHOT_DATA_ROOT (or --root) is required for bootstrap.');
  }
  const resolved = canonicalizePath(rawRoot);
  const realRepo = fs.realpathSync(repoRoot);
  if (isInsideOrEqual(resolved, realRepo) || isInsideOrEqual(realRepo, resolved)) {
    throw new Error(`Refusing bootstrap root inside repository checkout: ${resolved}`);
  }
  for (const sub of ['a', 'b', 'c', 'private']) {
    const child = path.join(resolved, sub);
    if (canonicalizePath(child) !== child) throw new Error('Bootstrap subdirectories must be separate local directories.');
  }
  return resolved;
}

export function bootstrapLocalStores(options: {
  dataRoot: string;
  includeMatcher?: boolean;
}): { created: boolean; preserved: boolean; dataRoot: string; bootstrapFile: string } {
  const dataRoot = assertSafeBootstrapRoot(options.dataRoot);
  const dbPathA = path.join(dataRoot, 'a', 'store.sqlite');
  const dbPathB = path.join(dataRoot, 'b', 'store.sqlite');
  const dbPathC = path.join(dataRoot, 'c', 'store.sqlite');
  const bootstrapFile = path.join(dataRoot, 'private', 'bootstrap.json');

  const existsA = fs.existsSync(dbPathA);
  const existsB = fs.existsSync(dbPathB);
  const existsFile = fs.existsSync(bootstrapFile);

  if (existsA && existsB && existsFile) {
    // Upgrade pre-pairing stores without replacing credentials or resetting used invitations.
    const material = JSON.parse(fs.readFileSync(bootstrapFile, 'utf8')) as BootstrapMaterial;
    if (!material.invitations?.a || !material.invitations.b || material.invitations.a === material.invitations.b) {
      throw new Error('Missing or invalid private invitation material.');
    }
    const stores = [openRoleDatabase({ dbPath: dbPathA, role: 'a' })];
    try {
      stores.push(openRoleDatabase({ dbPath: dbPathB, role: 'b' }));
      const rows = stores.map(({db}) => db.prepare('SELECT pair_alias, expires_at FROM invitations LIMIT 1').get());
      const existing = rows.find(Boolean);
      const pairAlias = existing ? String(existing.pair_alias) : `pair-${randomSecret(8)}`;
      const expiresAtIso = existing ? String(existing.expires_at) : new Date(Date.now() + DEFAULT_PAIR_LIFETIME_MS).toISOString();
      for (const [i, role] of (['a', 'b'] as const).entries()) {
        if (!rows[i]) seedInvitation(stores[i]!.db, {
          rawInvitation: material.invitations[role], intendedRole: role, pairAlias, expiresAtIso,
        });
      }
      if (options.includeMatcher) openRoleDatabase({ dbPath: dbPathC, role: 'c' }).close();
    } finally {
      for (const store of stores) store.close();
    }
    return { created: false, preserved: true, dataRoot, bootstrapFile };
  }
  if (existsA || existsB || existsFile) {
    throw new Error(
      'Data root is partially initialized. Choose a fresh COUNTERSHOT_DATA_ROOT or remove the incomplete directory.',
    );
  }

  const nowIso = new Date().toISOString();
  const material: BootstrapMaterial = {
    schemaVersion: 1,
    createdAt: nowIso,
    users: {
      a: {
        id: 'owner-a-local',
        username: 'alex',
        displayLabel: 'Alex',
        password: randomSecret(18),
      },
      b: {
        id: 'owner-b-local',
        username: 'jo',
        displayLabel: 'Jo',
        password: randomSecret(18),
      },
    },
    invitations: {
      a: `inv-a-${randomSecret(16)}`,
      b: `inv-b-${randomSecret(16)}`,
    },
    serviceSecrets: {
      aToB: randomSecret(32),
      aToC: randomSecret(32),
      bToA: randomSecret(32),
      bToC: randomSecret(32),
    },
  };

  const defaultPairAlias = `pair-${randomSecret(8)}`;
  const inviteExpiresIso = new Date(Date.now() + DEFAULT_PAIR_LIFETIME_MS).toISOString();

  for (const role of ['a', 'b'] as OwnerRole[]) {
    const handle = openRoleDatabase({ dbPath: role === 'a' ? dbPathA : dbPathB, role });
    try {
      const user = material.users[role];
      const hashed = hashPassword(user.password);
      handle.db
        .prepare(
          `INSERT INTO owners (id, role, username, display_label, password_hash, password_salt, kdf_params, credential_version, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        )
        .run(user.id, role, user.username, user.displayLabel, hashed.hash, hashed.salt, hashed.kdfParams, nowIso);
      seedInvitation(handle.db, {
        rawInvitation: material.invitations[role],
        intendedRole: role,
        pairAlias: defaultPairAlias,
        expiresAtIso: inviteExpiresIso,
      });
    } finally {
      handle.close();
    }
  }

  if (options.includeMatcher) {
    const handleC = openRoleDatabase({ dbPath: dbPathC, role: 'c' });
    handleC.close();
  }

  fs.mkdirSync(path.dirname(bootstrapFile), { recursive: true });
  fs.writeFileSync(bootstrapFile, `${JSON.stringify(material, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });

  keepBootstrap(bootstrapFile);
  return { created: true, preserved: false, dataRoot, bootstrapFile };
}

export function renewInvitations(rawRoot: string): void {
  const dataRoot = assertSafeBootstrapRoot(rawRoot);
  const privateFile = path.join(dataRoot, 'private', 'bootstrap.json');
  const material = JSON.parse(fs.readFileSync(privateFile, 'utf8')) as BootstrapMaterial;
  const pairAlias = `pair-${randomSecret(8)}`;
  const now = new Date();
  const expiresAtIso = new Date(now.getTime() + DEFAULT_PAIR_LIFETIME_MS).toISOString();
  const stores: ReturnType<typeof openRoleDatabase>[] = [];
  try {
    for (const role of ['a', 'b'] as const) {
      const dbPath = path.join(dataRoot, role, 'store.sqlite');
      if (!fs.existsSync(dbPath)) throw new Error('Both owner stores are required.');
      const store = openRoleDatabase({ role, dbPath });
      stores.push(store);
      store.db.exec('BEGIN IMMEDIATE');
      if (store.db.prepare("SELECT 1 FROM pairs WHERE status IN ('pending','active') AND expires_at > ?").get(now.toISOString())) {
        throw new Error('Disconnect the current pairing before issuing new invitations.');
      }
      material.invitations[role] = `inv-${role}-${randomSecret(16)}`;
      store.db.prepare('UPDATE invitations SET consumed_at = ? WHERE consumed_at IS NULL').run(now.toISOString());
      seedInvitation(store.db, { rawInvitation: material.invitations[role], intendedRole: role, pairAlias, expiresAtIso });
    }
    const temp = `${privateFile}.${randomSecret(8)}.tmp`;
    try {
      fs.writeFileSync(temp, `${JSON.stringify(material, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
      for (const store of stores) store.db.exec('COMMIT');
      fs.renameSync(temp, privateFile);
      keepBootstrap(privateFile);
    } finally {
      fs.rmSync(temp, { force: true });
    }
  } finally {
    for (const store of stores) store.close();
  }
}

export function rotateCredentials(options: {
  dataRoot: string;
  roles?: OwnerRole[];
}): { rotatedRoles: OwnerRole[]; rotatedAt: string } {
  const dataRoot = assertSafeBootstrapRoot(options.dataRoot);
  const bootstrapFile = path.join(dataRoot, 'private', 'bootstrap.json');
  if (!fs.existsSync(bootstrapFile)) {
    throw new Error('Cannot rotate credentials: bootstrap material not found.');
  }

  const roles: OwnerRole[] = options.roles ?? ['a', 'b'];
  const existing = JSON.parse(fs.readFileSync(bootstrapFile, 'utf8')) as BootstrapMaterial;
  const nowIso = new Date().toISOString();

  for (const role of roles) {
    const dbPath = path.join(dataRoot, role, 'store.sqlite');
    if (!fs.existsSync(dbPath)) {
      throw new Error(`Missing store for role "${role}" at ${dbPath}.`);
    }
    const nextPassword = randomSecret(18);
    const hashed = hashPassword(nextPassword);
    const handle = openRoleDatabase({ dbPath, role });
    try {
      handle.transaction(() => {
        handle.db
          .prepare(
            `UPDATE owners
             SET password_hash = ?, password_salt = ?, kdf_params = ?,
                 credential_version = credential_version + 1, rotated_at = ?
             WHERE role = ?`,
          )
          .run(hashed.hash, hashed.salt, hashed.kdfParams, nowIso, role);
        handle.db
          .prepare('UPDATE sessions SET revoked_at = COALESCE(revoked_at, ?) WHERE owner_id IN (SELECT id FROM owners WHERE role = ?)')
          .run(nowIso, role);
      });
    } finally {
      handle.close();
    }
    existing.users[role].password = nextPassword;
  }

  existing.serviceSecrets = {
    aToB: randomSecret(32),
    aToC: randomSecret(32),
    bToA: randomSecret(32),
    bToC: randomSecret(32),
  };
  existing.rotatedAt = nowIso;
  fs.writeFileSync(bootstrapFile, `${JSON.stringify(existing, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  keepBootstrap(bootstrapFile);

  return { rotatedRoles: roles, rotatedAt: nowIso };
}

function isDirectCli(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (isDirectCli()) {
  const args = process.argv.slice(2);
  const rootIdx = args.indexOf('--root');
  const dataRoot = (rootIdx >= 0 ? args[rootIdx + 1] : undefined) ?? process.env.COUNTERSHOT_DATA_ROOT ?? '';
  if (args.includes('--renew-invitations')) {
    renewInvitations(dataRoot);
    console.log(JSON.stringify({ ok: true, action: 'renew-invitations' }));
  } else if (args.includes('--rotate')) {
    const res = rotateCredentials({ dataRoot });
    // Never print secret values.
    console.log(JSON.stringify({ ok: true, action: 'rotate', rotatedRoles: res.rotatedRoles, rotatedAt: res.rotatedAt }));
  } else {
    const res = bootstrapLocalStores({ dataRoot, includeMatcher: args.includes('--include-matcher') });
    console.log(JSON.stringify({ ok: true, action: 'bootstrap', created: res.created, preserved: res.preserved }));
  }
}
