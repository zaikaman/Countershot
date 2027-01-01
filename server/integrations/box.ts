import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { RoleConfig } from '../config.js';
import { EXTRACTOR_VERSION } from '../media/features.js';
import { atomic } from '../store/database.js';
import { getPairByAlias } from '../store/pairs.js';
import { type Observation, type Scan } from '../store/scans.js';
import { retireImport } from '../store/cleanup.js';
import { boundedJson, discover, gatewayRead, safeGateway, type Discovery, type RequestFn } from './discovery.js';

export interface BoxSource {
  base: string;
  ownerStorageMiB?: number;
  account: string;
  folder: string;
  output?: string | undefined;
  outputAlias?: string | undefined;
  simulated?: boolean;
  /** Restricted installations must reject unregistered inputs before observation or processing. */
  authorizeInput?: (item: string, version: string, hash?: string) => void;
  discover: Discovery;
  request: RequestFn;
}
export function configuredBox(config: RoleConfig): BoxSource | undefined {
  if (config.role !== 'b' || config.connectorMode !== 'sprites_gateway') return;
  return {
    account: config.boxAccount ?? '',
    ownerStorageMiB: config.limits.ownerStorageMiB,
    output: config.boxOutputFolder,
    outputAlias: config.boxOutputAlias ?? undefined,
    folder: config.boxFolder ?? '',
    base: config.boxGateway ?? '',
    discover: discover('box'),
    request: fetch,
  };
}
export class BoxFailure extends Error {
  constructor(
    readonly reason: 'restricted' | 'setup' | 'account' | 'transient' | 'throttle' | 'changed' | 'invalid' | 'storage',
    readonly delay?: number,
  ) {
    super(reason);
  }
}
const numeric = (s: unknown): s is string => typeof s === 'string' && /^\d{1,32}$/.test(s);
const fields = 'id,type,name,parent,file_version,size';
function reserved(value:unknown){
 if(typeof value!=='string'||!value.trim())throw new BoxFailure('invalid');
 return /^countershot-[a-f0-9-]{36}\.mp4$/i.test(value);
}
async function read(source: BoxSource, path: string, download = false) {
  const url = source.base + '/2.0/' + path;
  const response = download
    ? await source.request(url, { redirect: 'error', signal: AbortSignal.timeout(60000) })
    : await gatewayRead(source.request, url, { redirect: 'error' });
  if (response.status !== 200 || response.redirected) {
    await response.body?.cancel();
    if (response.status === 404 && path.startsWith('files/') && !download) return null;
    if ([401, 403].includes(response.status)) throw new BoxFailure('restricted');
    if (response.status === 429) {
      const h = response.headers.get('retry-after') ?? '';
      const delay = /^\d+$/.test(h) ? Number(h) * 1000 : Date.parse(h) - Date.now();
      throw new BoxFailure('throttle', Number.isFinite(delay) ? Math.max(0, Math.min(delay, 604800000)) : 0);
    }
    throw new BoxFailure('transient');
  }
  return response;
}
export async function json(source: BoxSource, path: string) {
  const response = await read(source, path);
  return response ? ((await boundedJson(response)) as Record<string, unknown>) : null;
}
// Box may omit the final marker. Only accept that shape on a marker page
// with the requested limit and no offset pagination.
export function nextMarker(page: Record<string, unknown>, limit: number) {
  if (page.next_marker === undefined && page.limit === limit && !('offset' in page)) return null;
  return page.next_marker;
}
export const boxPrivacyFields =
  'owned_by,item_status,shared_link,has_collaborations,is_externally_owned,is_accessible_via_shared_link';
export async function verifyBox(source: BoxSource, privateInput = false) {
  const found = await source.discover().catch(() => {
    throw new BoxFailure('setup');
  });
  if (found.match !== 'connected') throw new BoxFailure(found.match === 'restricted' ? 'restricted' : 'setup');
  if (
    !numeric(source.account) ||
    !numeric(source.folder) ||
    source.folder === '0' ||
    !safeGateway(source.base) ||
    !source.base.includes('/gateway/box/') ||
    found.connector?.gateway_base_url !== source.base ||
    !found.connector.usage_snippet?.includes('/2.0/')
  )
    throw new BoxFailure('account');
  const [account, folder] = await Promise.all([
    json(source, 'users/me?fields=id'),
    json(source, 'folders/' + source.folder + '?fields=id,type' + (privateInput
      ? ',parent,permissions,' + boxPrivacyFields
      : '')),
  ]);
  if (account?.id !== source.account) throw new BoxFailure('account');
  if (folder?.id !== source.folder || folder.type !== 'folder') throw new BoxFailure('restricted');
  return folder;
}
export function binding(db: DatabaseSync, pair: string, source?: BoxSource) {
  const b = db.prepare('SELECT * FROM box_bindings WHERE pair=?').get(pair);
  if (!b) return;
  if (!source || source.base !== b.gateway || source.account !== b.account || source.folder !== b.folder)
    throw new BoxFailure('account');
  return source;
}
export function checkPair(db: DatabaseSync, clock: () => number, pair: string, source: BoxSource) {
  const p = getPairByAlias(db, pair);
  if (
    !p ||
    p.status !== 'active' ||
    !p.featureProcessingConsent ||
    Date.parse(p.expiresAt) <= clock() ||
    !binding(db, pair, source)
  )
    throw new BoxFailure('restricted');
}
function fileEntry(value: unknown) {
  const f = value as { type: string; id: string; size: number; parent: { id: string }; file_version: { id: string } };
  if (
    f?.type !== 'file' ||
    !numeric(f.id) ||
    !numeric(f.parent?.id) ||
    !numeric(f.file_version?.id) ||
    !Number.isSafeInteger(f.size) ||
    f.size < 0
  )
    throw new BoxFailure('invalid');
  return { item: f.id, version: f.file_version.id, size: f.size, folder: f.parent.id };
}
function observe(db: DatabaseSync, source: BoxSource, pair: string, scan: string, file: ReturnType<typeof fileEntry>) {
  db.prepare(
    `INSERT INTO observations(id,pair,account,folder,item,version,extractor,size,seen,outcome) VALUES(?,?,?,?,?,?,?,?,?,'pending')
  ON CONFLICT(pair,account,folder,item,version,extractor) DO UPDATE SET seen=excluded.seen,
  outcome=CASE WHEN outcome IN ('removed','superseded') THEN 'pending' ELSE outcome END`,
  ).run(randomUUID(), pair, source.account, source.folder, file.item, file.version, EXTRACTOR_VERSION, file.size, scan);
}
export async function listPage(
  db: DatabaseSync,
  clock: () => number,
  source: BoxSource,
  scan: Scan,
  limit: number,
  guard: () => void,
) {
  await verifyBox(source);
  guard();
  const params = new URLSearchParams({ usemarker: 'true', limit: String(limit), fields });
  if (scan.marker) params.set('marker', scan.marker);
  const page = await json(source, 'folders/' + source.folder + '/items?' + params);
  const next = page && nextMarker(page, limit);
  if (
    !Array.isArray(page?.entries) ||
    page.entries.length > limit ||
    (next !== null && (typeof next !== 'string' || !next.trim() || next.length > 2048))
  )
    throw new BoxFailure('invalid');
  const entries = page.entries;
  atomic(db, () => {
    guard();
    if (next) {
      if (!db.prepare('INSERT OR IGNORE INTO scan_markers VALUES(?,?)').run(scan.id, next).changes)
        throw new BoxFailure('invalid');
    }
    for (const entry of entries) {
      if (entry?.type === 'folder' || entry?.type === 'web_link') continue;
      if(entry?.type==='file'&&reserved(entry.name))continue;
      const file = fileEntry(entry);
      source.authorizeInput?.(file.item,file.version);
      if (file.folder !== source.folder) throw new BoxFailure('changed');
      observe(db, source, scan.pair, scan.id, file);
    }
    db.prepare('UPDATE scans SET marker=?,listed=? WHERE id=?').run(next, +(next === null), scan.id);
    if (next === null) {
      for (const o of inventory(db, scan.pair)) {
        if (o.seen !== scan.id)
          retireImport(
            db,
            clock,
            o,
            db.prepare('SELECT 1 FROM observations WHERE seen=? AND item=?').get(scan.id, o.item)
              ? 'superseded'
              : 'removed',
          );
      }
    }
  });
  return entries.length;
}
export function inventory(db: DatabaseSync, pair: string) {
  return db
    .prepare(
      "SELECT * FROM observations WHERE pair=? AND outcome NOT IN ('removed','superseded') ORDER BY item,version",
    )
    .all(pair) as unknown as Observation[];
}
export async function verifyVersion(db: DatabaseSync, clock: () => number, source: BoxSource, o: Observation) {
  source.authorizeInput?.(o.item,o.version);
  checkPair(db, clock, o.pair, source);
  await verifyBox(source);
  const data = await json(source, 'files/' + o.item + '?fields=' + fields);
  const file = data && !reserved(data.name) ? fileEntry(data) : null;
  checkPair(db, clock, o.pair, source);
  if (file && file.item !== o.item) throw new BoxFailure('invalid');
  if (!file || file.folder !== o.folder || file.version !== o.version) {
    atomic(db, () => {
      const replacement = file && file.folder === o.folder;
      retireImport(db, clock, o, replacement ? 'superseded' : 'removed');
      if (replacement) observe(db, source, o.pair, o.seen, file);
    });
    throw new BoxFailure('changed');
  }
  if (file.size !== o.size) throw new BoxFailure('invalid');
}
export async function verifyCached(
  db: DatabaseSync,
  clock: () => number,
  source: BoxSource | undefined,
  version: string,
) {
  const o = db.prepare('SELECT * FROM observations WHERE local_version=?').get(version) as unknown as
    | Observation
    | undefined;
  if (!o) return;
  if (!source || o.outcome !== 'indexed') throw new BoxFailure('restricted');
  await verifyVersion(db, clock, source, o);
}
export async function pinnedBytes(source: BoxSource, o: Pick<Observation,'item'|'version'>) {
  const response = await read(source, 'files/' + o.item + '/content?version=' + o.version, true);
  if (!response?.body) throw new BoxFailure('transient');
  return response.body.getReader();
}
