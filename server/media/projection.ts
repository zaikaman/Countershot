import { EXTRACTOR_VERSION } from './features.js';
import type { StoredLandmark } from '../store/features.js';

export const PROJECTION = 'spec-v3-pair20-h16x8-8000x4000-v1';
export interface Projection {
  featureVersion: string;
  projectionVersion: string;
  sparse: { indices: number[]; values: number[] };
  dense: number[];
}
export function ranges(duration: number): [number, number][] {
  if (!Number.isSafeInteger(duration) || duration < 0) throw Error('Invalid duration');
  const out: [number, number][] = [];
  if (!duration) return out;
  const tail = Math.max(0, duration - 8000);
  for (let t = 0; t < tail; t += 4000) out.push([t, t + 8000]);
  out.push([tail, duration]);
  return out;
}

function unit(values: number[]) {
  const norm = Math.hypot(...values);
  if (!Number.isFinite(norm) || !norm) throw Error('No sound evidence');
  return values.map((x) => x / norm);
}

// spec-v3 stores two 31.25 Hz bins and a rounded 20 ms gap. The latter is
// an upper bound because the extractor advances in 10 ms frames.
export function project(points: StoredLandmark[], start: number, end: number): Projection | null {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start)
    throw Error('Invalid bounds');
  const counts = new Map<number, number>();
  const bins = Array<number>(128).fill(0);
  let pairs = 0;
  for (const { hash, tMs } of points) {
    if (!Number.isSafeInteger(hash) || hash < 0 || hash > 0xffffff || !Number.isSafeInteger(tMs) || tMs < 0)
      throw Error('Invalid sound pair');
    const gap = hash & 255;
    if (tMs < start || tMs + gap * 20 >= end) continue;
    const band = Math.min(15, Math.max(0, Math.floor(((hash >>> 16) - 8) / 9)));
    const bin = 8 * band + Math.min(7, Math.floor(gap / 8));
    bins[bin] = bins[bin]! + 1;
    counts.set(hash, 1 + (counts.get(hash) ?? 0));
    pairs++;
  }
  if (pairs < 2) return null;
  const indices = [...counts.keys()].sort((a, b) => a - b);
  return {
    featureVersion: EXTRACTOR_VERSION,
    projectionVersion: PROJECTION,
    sparse: { indices, values: unit(indices.map((i) => Math.log1p(counts.get(i)!))) },
    dense: unit(bins),
  };
}
export function validProjection(value: unknown): value is Projection {
  const p = value as Projection;
  const normalized = (v: number[]) =>
    Array.isArray(v) &&
    v.length > 0 &&
    v.length <= 4096 &&
    v.every((x) => Number.isFinite(x) && x >= 0) &&
    Math.abs(Math.hypot(...v) - 1) < 1e-5;
  return (
    p?.featureVersion === EXTRACTOR_VERSION &&
    p.projectionVersion === PROJECTION &&
    p.dense?.length === 128 &&
    normalized(p.dense) &&
    normalized(p.sparse?.values) &&
    Array.isArray(p.sparse.indices) &&
    p.sparse.indices.length === p.sparse.values.length &&
    p.sparse.indices.every((x, i, a) => Number.isSafeInteger(x) && x >= 0 && x <= 0xffffff && (!i || a[i - 1]! < x))
  );
}
