import { randomUUID, createHash } from 'node:crypto';
import type { Destination, Save } from '../store/saves.js';
import { exactBytes } from '../media/keepsake.js';
import { SAVE_MAX_MULTIPART_BYTES } from '../media/limits.js';
import { BoxFailure, json, nextMarker, pinnedBytes, verifyBox, type BoxSource } from './box.js';

type Output = Pick<Save, 'destination' | 'bytes' | 'digest' | 'id'>;
const numeric = (s: unknown): s is string => typeof s === 'string' && /^[1-9]\d{0,31}$/.test(s);
const privacy = 'has_collaborations,is_externally_owned,is_accessible_via_shared_link,shared_link';
export function privateItem(f: Record<string, unknown>) {
  return (
    f.shared_link === null &&
    f.has_collaborations === false &&
    f.is_externally_owned === false &&
    f.is_accessible_via_shared_link === false
  );
}
export async function destination(box: BoxSource, alias: string): Promise<Destination> {
  const folder = box.output;
  if (!numeric(folder) || folder === box.folder || !alias || alias !== box.outputAlias)
    throw new BoxFailure('setup');
  await verifyBox(box);
  const parents: string[] = [];
  let name = '',
    id = folder;
  while (id !== '0') {
    if (!numeric(id) || parents.includes(id) || id === box.folder || parents.length >= 12)
      throw new BoxFailure('restricted');
    parents.push(id);
    const f = await json(
      box,
      'folders/' + id + '?fields=id,type,name,item_status,owned_by,parent,permissions,' + privacy,
    );
    if (
      !f ||
      f.type !== 'folder' ||
      f.id !== id ||
      f.item_status !== 'active' ||
      !privateItem(f) ||
      (f.owned_by as { id?: string })?.id !== box.account
    )
      throw new BoxFailure('restricted');
    if (id === folder) {
      if (
        typeof f.name !== 'string' ||
        !f.name.trim() ||
        (f.permissions as { can_upload?: boolean })?.can_upload !== true
      )
        throw new BoxFailure('restricted');
      name = f.name;
    }
    id = (f.parent as { id: string })?.id;
  }
  return { account: box.account, folder, name, alias, gateway: box.base, parents };
}
export async function checkDestination(box: BoxSource, s: Output) {
  if (!s.destination) throw new BoxFailure('changed');
  const { source: _source, ...pinned } = s.destination;
  if (JSON.stringify(await destination(box, pinned.alias)) !== JSON.stringify(pinned))
    throw new BoxFailure('changed');
}
const reserved = (s: Output) => 'countershot-' + s.id + '.mp4';
export function uploadOnce(box: BoxSource, s: Output, bytes: Buffer, signal: AbortSignal) {
  exactBytes(bytes, s.digest, s.bytes);
  return sendMultipart(box, s.destination!.folder, reserved(s), bytes, signal);
}

/** Input and keepsake destinations have separate authorization and reconciliation. */
export function multipart(folder: string, name: string, bytes: Buffer) {
  if (!numeric(folder) || !/^(?:arrival|countershot)-[a-f0-9-]{36}\.mp4$/.test(name))
    throw new BoxFailure('invalid');
  const boundary = randomUUID();
  const attributes = JSON.stringify({ name, parent: { id: folder } });
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="attributes"\r\n\r\n${attributes}\r\n--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: video/mp4\r\n\r\n`,
    ),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  if (body.length > SAVE_MAX_MULTIPART_BYTES) throw new BoxFailure('invalid');
  return { body, boundary };
}
export function sendMultipart(box: BoxSource, folder: string, name: string, bytes: Buffer, signal: AbortSignal) {
  const { body, boundary } = multipart(folder, name, bytes);
  return box
    .request(box.base + '/upload/files/content', {
      method: 'POST',
      body: new Uint8Array(body),
      redirect: 'error',
      signal,
      headers: {
        'content-type': 'multipart/form-data; boundary=' + boundary,
        'content-length': String(body.length),
      },
    })
    .then(async (response) => {
      await response.body?.cancel();
      if (response.status !== 201 || response.redirected) throw new BoxFailure('transient');
    });
}
async function find(box: BoxSource, s: Output) {
  const folder = s.destination!.folder,
    name = reserved(s);
  let marker = '',
    found;
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({
      fields: 'id,type,name,parent,size,file_version,' + privacy,
      usemarker: 'true',
      limit: '100',
    });
    if (marker) params.set('marker', marker);
    const data = await json(box, 'folders/' + folder + '/items?' + params);
    if (!Array.isArray(data?.entries) || data.entries.length > 100) throw new BoxFailure('invalid');
    for (const entry of data.entries) {
      if (entry?.name !== name) continue;
      if (
        found ||
        entry.type !== 'file' ||
        !numeric(entry.id) ||
        !numeric(entry.file_version?.id) ||
        entry.parent?.id !== folder ||
        entry.size !== s.bytes ||
        !privateItem(entry)
      )
        throw new BoxFailure('changed');
      found = { item: String(entry.id), version: String(entry.file_version.id) };
    }
    const next = nextMarker(data, 100);
    if (next === null && found) return found;
    if (typeof next !== 'string' || !next.trim() || next.length > 2048) break;
    marker = next;
  }
  throw new BoxFailure('transient');
}
export async function verifyOutput(box: BoxSource, s: Output) {
  await checkDestination(box, s);
  const hit = await find(box, s);
  const reader = await pinnedBytes(box, hit);
  const digest = createHash('sha256');
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > s.bytes!) {
      await reader.cancel();
      throw new BoxFailure('invalid');
    }
    digest.update(value);
  }
  if (length !== s.bytes || digest.digest('hex') !== s.digest) throw new BoxFailure('changed');
  await checkDestination(box, s);
  const latest = await find(box, s);
  if (latest.item !== hit.item || latest.version !== hit.version) throw new BoxFailure('changed');
  return hit;
}
