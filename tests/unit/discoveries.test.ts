import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coalesceDiscoveries } from '../../server/personal-match.js';
import { editStart } from '../../server/owner-edits.js';
import type { SoloMatch } from '../../shared/solo.js';

test('only whole, uniquely placed edits with matching movement and timed sound leave the rival pool', () => {
  const samples = (frames: number) => ({
    video: { durationMs: frames * 500 },
    pictures: Uint8Array.from({ length: frames * 144 }, (_, i) => (i % 144) + 10 * Math.floor(i / 144)),
    landmarks: Array.from({ length: frames * 5 }, (_, i) => ({ hash: i, tMs: i * 100 })),
  });
  const full = samples(12);
  const trim = {
    video: { durationMs: 4000 },
    pictures: full.pictures.slice(144, 144 * 9),
    landmarks: full.landmarks.slice(5, 45).map(l => ({...l, tMs: l.tMs - 500})),
  };
  assert.equal(editStart(trim, full), 500);
  assert.equal(editStart(trim, {...trim, pictures: trim.pictures.map(v => v + 1)}), 0);
  assert.equal(editStart(trim, {...full, landmarks: []}), undefined);
  assert.equal(editStart({...trim, landmarks: trim.landmarks.slice(0, 20)}, full), undefined);
  assert.equal(editStart({...trim, landmarks: trim.landmarks.map(l => ({...l, tMs: l.tMs+10}))}, full), undefined);
  const altered = trim.pictures.slice();
  altered[altered.length-1] = 0;
  assert.equal(editStart({...trim, pictures: altered}, full), undefined);
  const slide = {...trim, pictures: trim.pictures.map(() => 40)};
  assert.equal(editStart(slide, slide), undefined);
  const repeat = {...trim, video: {durationMs: 8000}, pictures: new Uint8Array([...trim.pictures, ...trim.pictures])};
  assert.equal(editStart(trim, repeat), undefined);
});

function windowAt(startMs: number, offsetMs = 2000, reverse = false): SoloMatch {
  return {
    sourceId: reverse ? 'seat' : 'room',
    targetId: reverse ? 'room' : 'seat',
    sourceVersionId: reverse ? 'seat-1' : 'room-1',
    targetVersionId: reverse ? 'room-1' : 'seat-1',
    instantMs: startMs + 4000,
    startMs,
    endMs: startMs + 8000,
    offsetMs,
    supportCount: 7,
    weightedScore: 7,
    competingScore: 2,
    foundAt: '2026-12-30T00:00:00.000Z',
  };
}

test('a reverse discovery can bridge two runs without inflating support or moving the chosen frame', () => {
  const first = windowAt(0);
  const bridge = { ...windowAt(8000, -2000, true), weightedScore: 11, supportCount: 11 };
  const last = windowAt(12000);
  assert.deepEqual(coalesceDiscoveries([first, last, bridge]), [
    { ...first, joined: true, instantMs: 10000, endMs: 20000, weightedScore: 11, supportCount: 11 },
  ]);
  assert.equal(bridge.instantMs, 12000);
  assert.equal(first.endMs, 8000);
});

test('discoveries need continuous evidence on both clocks and the same versions', () => {
  const first = windowAt(0);
  assert.equal(coalesceDiscoveries([first, windowAt(8000)]).length, 1);
  for (const second of [
    windowAt(8001, 1990),
    windowAt(8000, 2010),
    { ...first, targetVersionId: 'seat-2' },
    { ...first, sourceVersionId: 'room-2' },
    windowAt(4000, 2060),
  ]) assert.equal(coalesceDiscoveries([first, second]).length, 2);
});

test('small steps cannot accumulate drift or extend playback beyond either verified range', () => {
  const first = windowAt(0);
  const middle = { ...windowAt(4000, 1970), weightedScore: 10 };
  const last = windowAt(8000, 1940);
  const merged = coalesceDiscoveries([first, middle, last]);
  assert.deepEqual(merged, [{ ...middle, joined: true, startMs: 30 }, last]);
  assert.deepEqual(coalesceDiscoveries([first, windowAt(4000, 1970)]), [{ ...first, joined: true, endMs: 11970 }]);
});
