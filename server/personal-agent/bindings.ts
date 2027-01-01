import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { atomic } from '../store/database.js';
import { check, exact, integer, sha, uuid, type Role } from './protocol.js';

export const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export type State =
  'reserved' | 'provisioning' | 'active' | 'paused' | 'quarantined' | 'retiring' | 'removed';
export interface Installation {
  role: Role;
  owner: string;
  sprite: string;
  operation: string;
  verifier: string;
  generation: number;
  consent: string;
  revision: number;
  recordings: string[];
  state: State;
  sequence: number;
}
export interface Pilot {
  purpose: 'adult-event-landmarks-v1';
  event: string;
  eventRevision: number;
  expires: number;
  reservedCents: number;
  otherCents: number;
  installations: Installation[];
}
export function readPilot(value?: string): Pilot | undefined {
  if (value === undefined) return;
  try {
    const pilot = JSON.parse(value);
    check(pilot && typeof pilot === 'object');
    return pilot as Pilot;
  } catch {
    throw Error('Invalid owner pilot');
  }
}

function registered(db: DatabaseSync, owner: string) {
  return db
    .prepare(
      `SELECT 1 FROM accounts WHERE username=? AND username NOT IN (SELECT username FROM guests)
    AND username IN (SELECT username FROM credentials UNION SELECT username FROM workos_identities)`,
    )
    .get(owner);
}
const transitions: Record<State, State[]> = {
  reserved: ['provisioning', 'retiring', 'quarantined'],
  provisioning: ['active', 'retiring', 'quarantined'],
  active: ['paused', 'retiring', 'quarantined'],
  paused: ['active', 'retiring', 'quarantined'],
  quarantined: ['retiring'],
  retiring: ['removed'],
  removed: [],
};

// Only the trusted operator config enters here. A missing config on a later boot
// disables dispatch. The permanent routing fence also survives an older binary.
export function bindPilot(db: DatabaseSync, p: Pilot, now = Date.now()) {
  exact(p, 'purpose event eventRevision expires reservedCents otherCents installations');
  check(
    p.purpose === 'adult-event-landmarks-v1' &&
      uuid(p.event) &&
      integer(p.eventRevision) &&
      integer(p.otherCents, 0, 1000) &&
      integer(p.reservedCents, 1, 1000 - p.otherCents) &&
      integer(p.expires, 1, now + 86400000) &&
      Array.isArray(p.installations) &&
      p.installations.length === 2,
  );
  const installs = p.installations.map((i) => {
    exact(i, 'role owner sprite operation verifier generation consent revision recordings state sequence');
    check(
      typeof i.owner === 'string' &&
        typeof i.sprite === 'string' &&
        /^cs-owner-[0-9a-f]{16}$/.test(i.sprite) &&
        uuid(i.operation) &&
        sha(i.verifier) &&
        integer(i.generation) &&
        sha(i.consent) &&
        integer(i.revision) &&
        Array.isArray(i.recordings) &&
        integer(i.recordings.length, 1, 8) &&
        i.recordings.every(sha) &&
        Object.hasOwn(transitions, i.state) &&
        integer(i.sequence),
    );
    const { state, sequence, ...identity } = i;
    return { state, sequence, identity };
  });
  check(['requester', 'contributor'].every((r) => installs.some((i) => i.identity.role === r)));
  const scope = hash(JSON.stringify({ ...p, installations: installs.map((i) => i.identity) }));
  atomic(db, () => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS owner_scope(event TEXT PRIMARY KEY, scope TEXT UNIQUE, reserved INTEGER, expiry INTEGER,
        planned_wish TEXT);
      CREATE TABLE IF NOT EXISTS owner_binding(owner TEXT PRIMARY KEY, sprite TEXT UNIQUE, role TEXT UNIQUE,
        operation TEXT UNIQUE, verifier TEXT UNIQUE, generation INTEGER, consent TEXT UNIQUE, revision INTEGER,
        state TEXT, sequence INTEGER);
      CREATE TABLE IF NOT EXISTS owner_delegation(wish TEXT PRIMARY KEY REFERENCES event_wishes(id) ON DELETE CASCADE,
        scope TEXT, stage TEXT, corpus TEXT DEFAULT '', plan TEXT, next INTEGER, attempts INTEGER DEFAULT 0,
        step INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS owner_work(id TEXT PRIMARY KEY, wish TEXT REFERENCES owner_delegation(wish) ON DELETE CASCADE,
        role TEXT, scope TEXT, request TEXT, claim TEXT, effect TEXT UNIQUE, result TEXT, receipt TEXT,
        UNIQUE(wish,scope,role), UNIQUE(role,request));
      CREATE TABLE IF NOT EXISTS owner_proposal(wish TEXT PRIMARY KEY REFERENCES owner_delegation(wish) ON DELETE CASCADE);
      CREATE TRIGGER IF NOT EXISTS owner_skip_scan AFTER INSERT ON event_scans
        WHEN NEW.event IN (SELECT event FROM owner_scope)
        BEGIN DELETE FROM event_scans WHERE event=NEW.event; END;
      CREATE TRIGGER IF NOT EXISTS owner_skip_retry AFTER UPDATE OF due ON event_wishes
        WHEN NEW.due IS NOT NULL AND NEW.id IN (SELECT wish FROM owner_delegation)
        BEGIN UPDATE event_wishes SET due=NULL WHERE id=NEW.id; END;
      CREATE TRIGGER IF NOT EXISTS owner_no_fallback BEFORE INSERT ON event_wishes
        WHEN NEW.event IN (SELECT event FROM owner_scope) AND (NEW.origin='auto' OR NEW.due IS NOT NULL)
        BEGIN SELECT RAISE(ABORT,'Reserved event'); END;
    `);
    const prior = db.prepare('SELECT scope FROM owner_scope').get();
    if (!prior) {
      check(
        p.expires > now &&
          db.prepare('SELECT 1 FROM events WHERE id=? AND revision=?').get(p.event, p.eventRevision) &&
          db.prepare('SELECT count(*) n FROM event_members WHERE event=?').get(p.event)?.n === 2 &&
          !db.prepare('SELECT 1 FROM event_wishes WHERE event=?').get(p.event),
      );
      db.prepare('INSERT INTO owner_scope VALUES(?,?,?,?,NULL)').run(
        p.event,
        scope,
        p.reservedCents,
        p.expires,
      );
      db.prepare('DELETE FROM event_scans WHERE event=?').run(p.event);
    } else check(prior.scope === scope);
    for (const { identity: i, state, sequence } of installs) {
      const old = db.prepare('SELECT * FROM owner_binding WHERE operation=?').get(i.operation);
      if (!prior) {
        check(
          !old &&
            registered(db, i.owner) &&
            db.prepare('SELECT 1 FROM event_members WHERE event=? AND username=?').get(p.event, i.owner) &&
            sequence === 1 &&
            state === 'reserved',
        );
        db.prepare('INSERT INTO owner_binding VALUES(?,?,?,?,?,?,?,?,?,?)').run(
          i.owner,
          i.sprite,
          i.role,
          i.operation,
          i.verifier,
          i.generation,
          i.consent,
          i.revision,
          state,
          sequence,
        );
      } else {
        check(old);
        if (sequence === old.sequence && state === old.state) continue;
        check(sequence === Number(old.sequence) + 1 && transitions[old.state as State].includes(state));
        if (state === 'active') check(registered(db, i.owner) && p.expires > now);
        db.prepare(
          'UPDATE owner_binding SET state=?,sequence=?,generation=generation+? WHERE operation=?',
        ).run(state, sequence, Number(state === 'retiring'), i.operation);
        db.exec('DELETE FROM owner_work WHERE receipt IS NULL');
      }
    }
  });
  const identity = (role: Role) => p.installations.find((i) => i.role === role)!;
  function active(role: Role) {
    const i = identity(role);
    return !!(
      registered(db, i.owner) &&
      db
        .prepare(
          `SELECT 1 FROM owner_binding WHERE role=? AND owner=? AND
      state='active' AND generation=? AND sequence=? AND consent=? AND revision=? AND verifier=?`,
        )
        .get(role, i.owner, i.generation, i.sequence, i.consent, i.revision, i.verifier)
    );
  }
  return { p, scope, identity, active };
}
export type PilotBinding = ReturnType<typeof bindPilot>;
