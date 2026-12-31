import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { validateCaptionCues } from '../media/captions.js';
import { probeMediaFile } from '../media/probe.js';
import type { MediaLimits } from '../media/limits.js';

export interface ClearedFixture {
  alias: string;
  label: string;
  ownerRole: 'a' | 'b';
  selectedMs: number;
  permissionClass: 'publication';
  clearanceRef: string;
  orientation: 'landscape' | 'portrait';
  durationMs: number;
  sha256: string;
  captionFile: string;
  captionSha256: string;
}
export const digest = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

const verifiedProbeCache = new Map<string, Awaited<ReturnType<typeof probeMediaFile>>>();

function fixtureProbeCacheKey(sha256: string, limits: MediaLimits): string {
  return [
    sha256,
    limits.inputMaxBytes,
    limits.mediaMemoryMiB,
    limits.probeTimeoutMs,
    limits.stderrMaxBytes,
  ].join(':');
}

export async function readFixtures(root: string, limits: MediaLimits, collection: 'meeting' | 'visitor' = 'meeting') {
  const { schemaVersion, status, items, staging, attribution } = JSON.parse(
    fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'),
  );
  if (schemaVersion !== 1 || status !== 'ready' || !Array.isArray(items) || !staging || !attribution)
    throw Error('Cleared sample required');
  const files = [];
  const aliases = new Set<string>();
  for (const item of items as ClearedFixture[]) {
    const { alias, ownerRole, selectedMs, captionFile, sha256, captionSha256, durationMs } = item;
    if (
      !/^[a-z0-9_-]{1,64}$/.test(alias) ||
      aliases.has(alias) ||
      !['a', 'b'].includes(ownerRole) ||
      item.permissionClass !== 'publication' ||
      !item.clearanceRef ||
      !item.label ||
      captionFile !== alias + '.json' ||
      !Number.isSafeInteger(selectedMs) ||
      selectedMs < 4000 ||
      selectedMs + 4000 > durationMs
    )
      throw Error('Invalid sample metadata');
    aliases.add(alias);
    const privatePath = path.join(root, alias + '.mp4'),
      track = path.join(root, captionFile);
    for (const [file, hash] of [
      [privatePath, sha256],
      [track, captionSha256],
    ] as const) {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.size >= limits.inputMaxBytes || digest(fs.readFileSync(file)) !== hash)
        throw Error('Changed sample');
    }
    const cacheKey = fixtureProbeCacheKey(sha256, limits);
    let probe = verifiedProbeCache.get(cacheKey);
    if (!probe) {
      probe = await probeMediaFile(privatePath, limits);
      verifiedProbeCache.set(cacheKey, probe);
    }
    const captions = validateCaptionCues(JSON.parse(fs.readFileSync(track, 'utf8')), durationMs);
    if (
      !captions.ok ||
      !captions.cues.length ||
      probe.durationMs !== durationMs ||
      !probe.hasAudio ||
      (probe.displayHeight > probe.displayWidth ? 'portrait' : 'landscape') !== item.orientation
    )
      throw Error('Invalid sample tracks');
    files.push({
      ...probe,
      privatePath,
      ownerRole,
      selectedMs,
      sha256,
      cues: captions.cues,
      perspectiveLabel: item.label,
    });
  }
  if (
    collection === 'visitor'
      ? files.length !== 3 || files.some(f => f.ownerRole !== 'a')
      : files.filter((f) => f.ownerRole === 'a').length < 3 ||
        files.filter((f) => f.ownerRole === 'b').length < 2
  )
    throw Error('Incomplete sample');
  return { files, staging: String(staging), attribution: String(attribution) };
}
export type FixtureSet = Awaited<ReturnType<typeof readFixtures>>;
