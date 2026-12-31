import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { DEFAULT_RESOURCE_LIMITS, INPUT_MAX_BYTES, MediaError } from '../media/limits.js';
import { probeMediaFile } from '../media/probe.js';
import type { Observation } from '../store/scans.js';
import { discardTransfer } from '../store/cleanup.js';
import { BoxFailure, pinnedBytes, verifyVersion, type BoxSource } from './box.js';

function checkCapacity(root: string, source: BoxSource, bytes: number) {
  const disk = fs.statfsSync(root);
  if (disk.bavail * disk.bsize < bytes) throw new BoxFailure('storage');
  let remaining = (source.ownerStorageMiB ?? DEFAULT_RESOURCE_LIMITS.ownerStorageMiB) * 1024 * 1024 - bytes;
  for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) remaining -= fs.statSync(path.join(entry.parentPath, entry.name)).size;
    if (remaining < 0) throw new BoxFailure('storage');
  }
}

export async function downloadVersion(
  db: DatabaseSync,
  clock: () => number,
  source: BoxSource,
  o: Observation,
  guard: () => void,
) {
  const dir = path.join(path.dirname(db.location()!), 'imports');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, o.id + '.mp4');
  const temp = file + '.part';
  discardTransfer(temp);
  await verifyVersion(db, clock, source, o);
  guard();
  if (o.size >= INPUT_MAX_BYTES) throw new MediaError('oversized_media', 'Too large', 'Choose a shorter recording.');
  const hash = createHash('sha256');
  let size = 0;
  try {
    if (!fs.existsSync(file)) {
      checkCapacity(path.dirname(dir), source, o.size);
      const reader = await pinnedBytes(source, o);
      const fd = fs.openSync(temp, 'wx', 0o600);
      try {
        while (true) {
          const { value, done } = await reader.read();
          guard();
          if (done) break;
          size += value.byteLength;
          if (size >= INPUT_MAX_BYTES || size > o.size || fs.writeSync(fd, value) !== value.byteLength)
            throw new BoxFailure('invalid');
          hash.update(value);
        }
        if (size !== o.size) throw new BoxFailure('transient');
      } finally {
        fs.closeSync(fd);
        await reader.cancel().catch(() => {});
      }
    } else {
      if (fs.statSync(file).size !== o.size) throw new BoxFailure('invalid');
      hash.update(fs.readFileSync(file));
    }
    const sha256=hash.digest('hex');
    source.authorizeInput?.(o.item,o.version,sha256);
    const probe = await probeMediaFile(fs.existsSync(file) ? file : temp);
    await verifyVersion(db, clock, source, o);
    guard();
    if (fs.existsSync(temp)) fs.renameSync(temp, file);
    return { ...probe, privatePath: file, sha256 };
  } finally {
    discardTransfer(temp);
  }
}
