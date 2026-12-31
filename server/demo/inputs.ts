import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { BoxFailure, json, nextMarker, pinnedBytes, verifyBox, type BoxSource } from '../integrations/box.js';
import { sendMultipart } from '../integrations/box-upload.js';
import { safeGateway } from '../integrations/discovery.js';
import { demoGateways, inventory, type DemoBindings } from './gateway.js';
import { validDemoWindow } from './host.js';
import { DEFAULT_MEDIA_LIMITS } from '../media/limits.js';
import { digest, readFixtures } from '../store/fixtures.js';

const manifest = 'ebc1bbc091329495cc60b302d48a5a25bafbf208a46550bbab01a41185b5ba94';
const numeric = (s: unknown): s is string => typeof s === 'string' && /^[1-9][0-9]{0,31}$/.test(s);
function requireSafe(ok: unknown): asserts ok {
  if (!ok) throw new BoxFailure('restricted');
}

export async function clearedMedia() {
  const root = path.resolve('fixtures/cleared');
  requireSafe(digest(fs.readFileSync(path.join(root, 'manifest.json'))) === manifest);
  const visitRoot = path.resolve('fixtures/visitor');
  const receipt = path.join(visitRoot, 'manifest.json');
  requireSafe(fs.lstatSync(receipt).isFile() &&
    digest(fs.readFileSync(receipt)) === '58ce9e559d30a3169bbf89fb697ef9e1ba338eba7d3cafcccd864a0eeca9732e');
  const visitor = await readFixtures(visitRoot, DEFAULT_MEDIA_LIMITS, 'visitor');
  // Keep the existing owner, Box and event catalogs strictly AMI-only.
  const data = await readFixtures(root, DEFAULT_MEDIA_LIMITS);
  return {
    ...data,
    visitor,
    choices: data.files
      .filter((f) => f.ownerRole === 'b')
      .map((file) => ({
        id: path.basename(file.privatePath, '.mp4'),
        label: file.perspectiveLabel,
        sha256: file.sha256,
        bytes() {
          const bytes = fs.readFileSync(file.privatePath);
          requireSafe(digest(bytes) === file.sha256);
          return bytes;
        },
      })),
  };
}

export interface DemoSettings extends DemoBindings {
  account: string;
  folders: string[];
  stopAt: number;
  manualShutdown?: true;
}

export interface DemoBox extends BoxSource {
  cleanup?: {
    verify(): Promise<void>;
    remove(
      pin: {
        account: string;
        folder: string;
        item: string;
        version: string;
        name: string;
        size: number;
        sha1: string;
        etag: string | null;
        recover: boolean;
      },
      check: () => void,
    ): Promise<void>;
  };
}
const connected = new WeakSet<BoxSource>();
export function fromLiveAccount(box:BoxSource){return connected.has(box);}
export async function liveProviders(settings: DemoSettings, cleanup?: DemoBox['cleanup']) {
  const { account, folders, boxGateway, pineconeGateway } = settings;
  requireSafe(validDemoWindow(settings, Date.now()));
  requireSafe(
    numeric(account) &&
      Array.isArray(folders) &&
      folders.length >= 1 &&
      folders.length <= 5 &&
      folders.every(numeric) &&
      new Set(folders).size === folders.length,
  );
  requireSafe(safeGateway(boxGateway) && safeGateway(pineconeGateway));
  const { plannerGateway } = (await inventory()).bindings;
  requireSafe(!settings.plannerGateway || settings.plannerGateway === plannerGateway);
  const { index, box: discoverBox } = demoGateways({ ...settings, ...(plannerGateway && { plannerGateway }) });
  await index.verify();
  await cleanup?.verify();
  const boxes: DemoBox[] = [];
  for (const folder of folders) {
    const box: BoxSource = { account, folder, base: boxGateway, discover: discoverBox, request: fetch };
    await checkFolder(box);
    const source=cleanup ? { ...box, cleanup } : box;
    connected.add(source);
    boxes.push(source);
  }
  return { boxes, index };
}

const privacy =
  'owned_by,item_status,shared_link,has_collaborations,is_externally_owned,is_accessible_via_shared_link';
function privateTo(box: BoxSource, row: Record<string, unknown>) {
  return (
    (row.owned_by as { id?: string })?.id === box.account &&
    row.item_status === 'active' &&
    row.shared_link === null &&
    row.has_collaborations === false &&
    row.is_externally_owned === false &&
    row.is_accessible_via_shared_link === false
  );
}
async function checkFolder(box: BoxSource) {
  requireSafe(!box.simulated && !box.output);
  await verifyBox(box);
  const f = await json(box, 'folders/' + box.folder + '?fields=id,type,parent,permissions,' + privacy);
  requireSafe(
    f &&
      f.id === box.folder &&
      f.type === 'folder' &&
      privateTo(box, f) &&
      (f.parent as { id?: string })?.id === '0' &&
      (f.permissions as { can_upload?: boolean })?.can_upload === true,
  );
}

export async function requireEmptyInput(box: BoxSource) {
  await checkFolder(box);
  const listing = await json(box, 'folders/' + box.folder + '/items?usemarker=true&limit=100&fields=id');
  requireSafe(
    listing && Array.isArray(listing.entries) && !listing.entries.length && nextMarker(listing, 100) === null,
  );
}

interface Intent {
  id: string;
  choice: string;
  hash: string;
  binding: string;
  item: string | null;
  version: string | null;
  state: string;
}
const filename = (i: Intent) => 'arrival-' + i.id + '.mp4';
type Media = Awaited<ReturnType<typeof clearedMedia>>;
type Check = () => void;
const columns = 'id,type,parent,name,file_version,size,etag,permissions,' + privacy;

// The database and Box folder are dedicated to one visitor generation. A write is
// never retried blindly. A lost acknowledgement is reconciled against its unique name.
export class DemoInputs {
  private binding: string;
  constructor(
    private db: DatabaseSync,
    private box: DemoBox,
    private media: Media,
  ) {
    this.binding = digest(JSON.stringify([box.base, box.account, box.folder]));
    db.exec(`CREATE TABLE IF NOT EXISTS arrivals(
      id TEXT PRIMARY KEY, choice TEXT UNIQUE NOT NULL, hash TEXT NOT NULL, binding TEXT NOT NULL,
      item TEXT UNIQUE, version TEXT, state TEXT NOT NULL, created INTEGER NOT NULL, confirmed INTEGER)`);
  }

  private all() {
    const rows = this.db.prepare('SELECT * FROM arrivals ORDER BY rowid').all() as unknown as Intent[];
    requireSafe(rows.every((r) => r.binding === this.binding));
    return rows;
  }
  reserve(choice: string, now: number) {
    const file = this.media.choices.find((c) => c.id === choice);
    requireSafe(file);
    this.db
      .prepare(
        "INSERT OR IGNORE INTO arrivals(id,choice,hash,binding,state,created) VALUES(?,?,?,?,'queued',?)",
      )
      .run(randomUUID(), choice, file.sha256, this.binding, now);
    const current = this.all().find((i) => i.choice === choice);
    requireSafe(current && current.hash === file.sha256);
    return current.id;
  }

  private async inventory(check: Check) {
    check();
    const box = this.box;
    await checkFolder(box);
    check();
    const page = await json(
      box,
      'folders/' + box.folder + '/items?usemarker=true&limit=100&fields=' + columns,
    );
    requireSafe(
      page &&
        Array.isArray(page.entries) &&
        nextMarker(page, 100) === null &&
        page.entries.length <= this.media.choices.length,
    );
    check();
    const known = this.all();
    const seen = new Map<string, { item: string; version: string; etag: string }>();
    for (const f of page.entries) {
      const intent = known.find((i) => filename(i) === f?.name);
      requireSafe(
        intent &&
          intent.state !== 'queued' &&
          !seen.has(intent.id) &&
          privateTo(box, f) &&
          f.type === 'file' &&
          numeric(f.id) &&
          numeric(f.file_version?.id) &&
          f.parent?.id === box.folder &&
          typeof f.etag === 'string' &&
          /^\d+$/.test(f.etag) &&
          f.permissions?.can_delete === true &&
          (!intent.item || (intent.item === f.id && intent.version === f.file_version.id)),
      );
      const bytes = this.media.choices.find((c) => c.id === intent.choice)?.bytes();
      requireSafe(bytes && f.size === bytes.length && digest(bytes) === intent.hash);
      seen.set(intent.id, { item: String(f.id), version: String(f.file_version.id), etag: String(f.etag) });
    }
    for (const i of known) if (i.state === 'confirmed') requireSafe(seen.has(i.id));
    return seen;
  }
  async deliver(id: string, check: Check) {
    let seen = await this.inventory(check);
    const intent = this.all().find((i) => i.id === id);
    requireSafe(intent);
    const bytes = this.media.choices.find((c) => c.id === intent.choice)?.bytes();
    requireSafe(bytes && intent.hash === digest(bytes));
    check();
    if (!seen.has(id) && intent.state === 'queued') {
      requireSafe(
        this.db.prepare("UPDATE arrivals SET state='sending' WHERE id=? AND state='queued'").run(id)
          .changes === 1,
      );
      try {
        await sendMultipart(this.box, this.box.folder, filename(intent), bytes, AbortSignal.timeout(30000));
      } catch {
        // Reconcile even after a timeout or conflict. An unresolved write holds the slot.
      }
      seen = await this.inventory(check);
    }
    const hit = seen.get(id);
    if (!hit) throw new BoxFailure('transient');
    check();
    const reader = await pinnedBytes(this.box, hit);
    let offset = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        check();
        requireSafe(bytes.subarray(offset, offset + value.length).equals(value));
        offset += value.length;
      }
    } finally {
      await reader.cancel();
    }
    requireSafe(offset === bytes.length);
    const latest = (await this.inventory(check)).get(id);
    check();
    requireSafe(
      latest &&
        latest.item === hit.item &&
        latest.version === hit.version &&
        this.db
          .prepare(
            "UPDATE arrivals SET state='confirmed',item=?,version=?,confirmed=COALESCE(confirmed,?) WHERE id=? AND state IN ('sending','confirmed')",
          )
          .run(hit.item, hit.version, Date.now(), id).changes,
    );
  }
  source(check: Check): BoxSource {
    const { cleanup: _cleanup, ...readSource } = this.box;
    return {
      ...readSource,
      authorizeInput: (item, version, hash) => {
        check();
        requireSafe(
          this.all().some(
            (i) =>
              i.state === 'confirmed' &&
              i.item === item &&
              i.version === version &&
              (hash === undefined || hash === i.hash),
          ),
        );
      },
    };
  }
  async authorized(check: Check) {
    const inventory = await this.inventory(check);
    check();
    const current = this.all().filter((i) => i.state === 'confirmed');
    requireSafe(current.length === inventory.size);
    for (const pin of current) {
      const hit = inventory.get(pin.id);
      const file = this.media.choices.find(c => c.id === pin.choice);
      requireSafe(hit && file && hit.version === pin.version && hit.item === pin.item && file.sha256 === pin.hash);
    }
    return current.map((i) => ({ item: i.item!, version: i.version!, hash: i.hash }));
  }
  async clean(check: Check) {
    for (const i of this.all()) {
      check();
      if (i.state === 'queued') continue;
      if (i.state === 'sending') await this.deliver(i.id, check);
      const hit = (await this.inventory(check)).get(i.id);
      check();
      if (this.box.cleanup) {
        const current = this.all().find((entry) => entry.id === i.id);
        requireSafe(current?.item && current.version && (hit || current.state === 'deleting'));
        const bytes = this.media.choices.find((c) => c.id === current.choice)?.bytes();
        requireSafe(bytes && digest(bytes) === current.hash);
        this.db.prepare("UPDATE arrivals SET state='deleting' WHERE id=?").run(i.id);
        await this.box.cleanup.remove(
          {
            account: this.box.account,
            folder: this.box.folder,
            item: current.item,
            version: current.version,
            name: filename(current),
            size: bytes.length,
            sha1: createHash('sha1').update(bytes).digest('hex'),
            etag: hit?.etag ?? null,
            recover: current.state === 'deleting',
          },
          check,
        );
        continue;
      }
      if (!hit && i.state === 'deleting') continue;
      requireSafe(hit);
      this.db.prepare("UPDATE arrivals SET state='deleting' WHERE id=?").run(i.id);
      const response = await this.box.request(this.box.base + '/2.0/files/' + hit.item, {
        method: 'DELETE',
        headers: { 'If-Match': hit.etag },
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      await response.body?.cancel();
      requireSafe(response.status === 204 && !response.redirected);
    }
    requireSafe((await this.inventory(check)).size === 0);
    for (const row of this.all())
      if (row.item) {
        check();
        requireSafe((await json(this.box, 'files/' + row.item + '?fields=id')) === null);
        if (this.box.cleanup) continue;
        // Depending on the account, DELETE can move the file to trash. An inaccessible
        // recycle bin is not proof of erasure. Restrict the final removal to our exact pin.
        const route = 'files/' + row.item + '/trash';
        const trash = await json(this.box, route);
        if (trash) {
          requireSafe(
            trash.id === row.item &&
              trash.name === filename(row) &&
              (trash.file_version as { id?: string })?.id === row.version &&
              (trash.owned_by as { id?: string })?.id === this.box.account,
          );
          check();
          const result = await this.box.request(this.box.base + '/2.0/' + route, {
            method: 'DELETE',
            redirect: 'error',
            signal: AbortSignal.timeout(15000),
          });
          await result.body?.cancel();
          requireSafe(result.status === 204 && !result.redirected && (await json(this.box, route)) === null);
        }
      }
    check();
    this.db.exec('DELETE FROM arrivals');
  }
}
