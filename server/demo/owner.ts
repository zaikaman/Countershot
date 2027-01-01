import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import type { BoxSource } from '../integrations/box.js';
import { Pinecone } from '../integrations/pinecone.js';
import { startLocalCluster, type LocalCluster } from '../local-cluster.js';
import { DISCLOSURE_VERSION, getCurrentPair, listOwnerRecordings } from '../store/pairs.js';
import path from 'node:path';
import { atomic } from '../store/database.js';
import { purgeWindows, retireWindows } from '../store/windows.js';
import { digest } from '../store/fixtures.js';
import { DemoInputs, fromLiveAccount, type clearedMedia } from './inputs.js';
import { arrivalQueue } from './queue.js';
import type { ModelSetup } from '../agent/model.js';
import { plannerConsentId } from '../agent/planner.js';

type Media = Awaited<ReturnType<typeof clearedMedia>>;
type Role = 'a' | 'b';
const need = (ok: unknown) => {
  if (!ok) throw Error('Private sample preparation interrupted');
};
async function json<T>(reply: Promise<Response>) {
  const r = await reply;
  if (!r.ok) {
    await r.body?.cancel();
    throw Error('Sample owner action failed ' + r.status);
  }
  return (await r.json()) as T;
}

// The outer service never exposes these loopback origins, service secrets, or role credentials.
export async function ownerSession(cluster: LocalCluster, role: Role) {
  const origin = role === 'a' ? cluster.aUrl : cluster.bUrl;
  const { username, password } = cluster.users[role];
  const response = await fetch(origin + '/api/session', {
    method: 'POST',
    redirect: 'error',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const cookie = response.headers.get('set-cookie')?.split(';')[0];
  if (!response.ok || !cookie) throw Error('Private role unavailable');
  const { csrfToken } = (await response.json()) as { csrfToken: string };
  return (route: string, method = 'GET', body?: object, headers: Record<string, string> = {}) => {
    if (!/^\/[a-zA-Z0-9/_?=&-]+$/.test(route)) throw Error('Invalid demo route');
    const bytes = Buffer.isBuffer(body);
    return fetch(origin + '/api' + route, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(90000),
      headers: {
        'idempotency-key': randomUUID(),
        ...headers,
        origin,
        cookie,
        'x-csrf-token': csrfToken,
        'content-type': bytes ? 'video/mp4' : 'application/json',
      },
      ...(body ? { body: bytes ? new Uint8Array(body) : JSON.stringify(body) } : {}),
    });
  };
}

export async function openOwners(
  root: string,
  box: BoxSource,
  index: Pinecone,
  media: Media,
  live: () => void,
  clock = Date.now,
  model?: ModelSetup,
) {
  need(index instanceof Pinecone && !box.simulated);
  let inputs!: DemoInputs;
  const cluster = await startLocalCluster({
    ...(model ? { model } : fromLiveAccount(box) ? {model:{mode:'unavailable' as const}} : {}),
    dataRoot: root,
    clock,
    index,
    box: ({ db }) => {
      inputs = new DemoInputs(db, box, media);
      return inputs.source(live);
    },
  });
  try {
    const queue = arrivalQueue(cluster, inputs, live, clock);
    const db = cluster.stores.b.db;
    const [a, b] = await Promise.all([ownerSession(cluster, 'a'), ownerSession(cluster, 'b')]);
    async function prepare() {
      live();
      for (const role of ['a', 'b'] as const) {
        const existing = getCurrentPair(cluster.stores[role].db, clock());
        if (
          !existing ||
          (existing.status === 'pending' && !(role === 'a' ? existing.aConsentedAt : existing.bConsentedAt))
        ) {
          await json(
            (role === 'a' ? a : b)('/pairs', 'POST', {
              invitation: cluster.invitations[role],
              collectionAlias: role === 'a' ? 'alex-local' : 'countershot-input',
              searchDisclosureVersion: DISCLOSURE_VERSION,
              featureProcessingConsent: true,
            }),
          );
        }
        live();
      }
      const pair = await json<{ status: string; pairAlias: string }>(a('/pairs/current'));
      need(pair.status === 'active');
      const list = await json<{ items: { sha256: string }[] }>(a('/recordings'));
      for (const file of media.files.filter((f) => f.ownerRole === 'a')) {
        if (list.items.some((i) => i.sha256 === file.sha256)) continue;
        const bytes = fs.readFileSync(file.privatePath);
        need(digest(bytes) === file.sha256);
        live();
        await json(
          a('/recordings', 'POST', bytes, {
            'x-collection-alias': 'alex-local',
            'x-perspective-label': file.perspectiveLabel,
          }),
        );
      }
      live();
      return pair.pairAlias;
    }
    async function prepareWish(pairAlias: string, expiry: number) {
      const store = cluster.stores.a.db;
      store.exec(
        'CREATE TABLE IF NOT EXISTS demo_initial_wish(id INTEGER PRIMARY KEY CHECK(id=1),request TEXT NOT NULL,wish TEXT,at INTEGER)',
      );
      store.prepare('INSERT OR IGNORE INTO demo_initial_wish(id,request) VALUES(1,?)').run(randomUUID());
      const record = store.prepare('SELECT * FROM demo_initial_wish').get()!;
      if (record.wish) return { id: String(record.wish), at: Number(record.at) };
      const asset = media.files.find((f) => path.basename(f.privatePath, '.mp4') === 'room-01')!;
      const video = listOwnerRecordings(store, 'a').find((r) => r.sha256 === asset.sha256)!;
      live();
      type State = {
        wishId: string;
        scopeRevision: number;
        progressRevision: number;
        state: string;
        keepLooking: boolean;
      };
      // Only the first look is the prepared arrival source. Jo’s inputs must arrive via the queue.
      const initial = await json<State>(
        a(
          '/wishes',
          'POST',
          {
            pairAlias,
            versionId: video.versionId,
            startMs: 1200,
            selectedMs: 5200,
            endMs: 9200,
            confirmedQuestion: 'How did he react when he turned around?',
            ...(model ? {modelConsent:plannerConsentId(model.provider)} : {}),
          },
          { 'idempotency-key': String(record.request) },
        ),
      );
      live();
      const saved =
        initial.state === 'miss'
          ? await json<State>(
              a(
                '/wishes/' + initial.wishId + '/save',
                'POST',
                { deadlineAt: new Date(expiry).toISOString() },
                { 'if-match': '"' + initial.scopeRevision + ':' + initial.progressRevision + '"' },
              ),
            )
          : initial;
      need(saved.wishId === initial.wishId && saved.keepLooking && saved.state === 'waiting');
      live();
      const at = clock();
      store.prepare('UPDATE demo_initial_wish SET wish=?,at=? WHERE id=1').run(saved.wishId, at);
      return { id: saved.wishId, at };
    }
    async function clear() {
      // All client and worker admission for this generation must already be closed.
      const scopes = db.prepare('SELECT id,pair,retired_at FROM search_generations').all();
      for (const gen of scopes) {
        if (!gen.retired_at) atomic(db, () => retireWindows(db, clock, String(gen.pair)));
        const batches = db
          .prepare("SELECT DISTINCT removal FROM search_windows WHERE generation=? AND state='retired'")
          .all(gen.id!);
        for (const row of batches) need(row.removal && (await purgeWindows(db, String(row.removal))));
        await index.checkInventory(String(gen.id), []);
      }
      await inputs.clean(() => {});
    }
    // Private operators can stage an arrival for an independent scheduled scan.
    // This path is never routed from the visitor API or counted as a queued check.
    async function stageForSchedule(choice: string) {
      const current = () => {
        live();
        const p = getCurrentPair(db, clock());
        need(p?.featureProcessingConsent && p.status === 'active' && Date.parse(p.expiresAt) > clock());
        return p!;
      };
      const before = current();
      const guard = () => {
        const p = current();
        need(p.scopeRevision === before.scopeRevision && p.pairAlias === before.pairAlias);
      };
      need(
        db
          .prepare(
            "SELECT 1 FROM wish_instructions WHERE saved=1 AND state NOT IN ('closed','review') AND pair_alias=?",
          )
          .get(before.pairAlias),
      );
      need(!db.prepare("SELECT 1 FROM jobs WHERE kind='arrival'").get());
      await inputs.deliver(inputs.reserve(choice, clock()), guard);
      need((await inputs.authorized(guard)).length === 1);
    }
    return { cluster, queue, a, b, prepare, prepareWish, stageForSchedule, clear };
  } catch (e) {
    await cluster.stop();
    throw e;
  }
}
