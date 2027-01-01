import type { DatabaseSync } from 'node:sqlite';
import { extractPcmWindow } from '../media/audio.js';
import { getDefaultAnalysisWorkerPool } from '../media/analysis-worker.js';
import { EXTRACTOR_VERSION } from '../media/features.js';
import { MediaError } from '../media/limits.js';
import { keepMedia, stageMedia } from '../store/cloud.js';
import { downloadVersion } from '../integrations/box-download.js';
import { verifyVersion, type BoxSource } from '../integrations/box.js';
import { getLocalIndexOnB, upsertLocalIndexOnB } from '../store/features.js';
import {
  registerRecordingVersion,
  getRecordingVersion,
  recordingIsIntact,
  type RecordingVersionRecord,
} from '../store/pairs.js';
import { atomic } from '../store/database.js';
import type { Observation } from '../store/scans.js';
import { prepareWindows } from '../store/windows.js';
import { corpusRevision } from '../store/scans.js';

export async function prepareCollection(
  db: DatabaseSync,
  clock: () => number,
  pair: string,
  versions: string[],
  guard: () => void,
) {
  for (const id of versions) {
    guard();
    const rec = getRecordingVersion(db, id);
    if (!rec?.isCurrent || !(await recordingIsIntact(rec))) throw Error('Changed collection');
    guard();
    await indexRecording(db, clock, rec, guard);
  }
  guard();
  const corpus = atomic(db, () => corpusRevision(db, pair, versions));
  return prepareWindows(db, clock, pair, versions, corpus, guard);
}

export async function indexRecording(
  db: DatabaseSync,
  clock: () => number,
  rec: RecordingVersionRecord,
  guard: () => void,
) {
  const cached = getLocalIndexOnB(db, rec.versionId, EXTRACTOR_VERSION);
  if (cached) return cached;
  const landmarks = await recordingLandmarks(rec, guard);
  const entry = { versionId: rec.versionId, durationMs: rec.durationMs, landmarks };
  atomic(db, () => {
    guard();
    upsertLocalIndexOnB(db, clock(), {
      ...entry,
      collectionAlias: rec.collectionAlias,
      extractorVersion: EXTRACTOR_VERSION,
    });
  });
  return entry;
}

export async function recordingLandmarks(
  rec: Pick<RecordingVersionRecord, 'durationMs' | 'privatePath'>,
  guard: () => void,
) {
  const landmarks: { hash: number; tMs: number }[] = [];
  for (let start = 0; start < rec.durationMs; start += 28000) {
    guard();
    const end = Math.min(start + 30000, rec.durationMs);
    const pcm = await extractPcmWindow(rec.privatePath, start, end, undefined, { silenceRmsThreshold: 0 });
    const block = await getDefaultAnalysisWorkerPool().runExtract({
      kind: 'extract',
      samples: pcm.samples,
      sampleRateHz: pcm.sampleRateHz,
      windowStartMs: 0,
      windowEndMs: end - start,
    });
    for (const lm of block.landmarks) {
      if (end === rec.durationMs || lm.tMs < 28000) landmarks.push({ hash: lm.hash, tMs: start + lm.tMs });
    }
    if (end === rec.durationMs) break;
  }
  return landmarks;
}

export async function indexObserved(
  db: DatabaseSync,
  clock: () => number,
  source: BoxSource,
  o: Observation,
  collectionAlias: string,
  guard: () => void,
) {
  const live = () => {
    guard();
    if (!db.prepare("SELECT 1 FROM observations WHERE id=? AND outcome IN ('pending','failed','downloaded')").get(o.id))
      throw Error('Observation changed');
  };
  try {
    let rec = o.local_version ? getRecordingVersion(db, o.local_version) : null;
    if (!rec) {
      const copy = await downloadVersion(db, clock, source, o, live);
      await stageMedia(copy.privatePath);
      rec = atomic(db, () => {
        live();
        keepMedia(db, copy.privatePath);
        const row = registerRecordingVersion(db, clock(), {
          ...copy,
          recordingId: 'import-' + o.id,
          collectionAlias,
          ownerRole: 'b',
          perspectiveLabel: 'Jo’s camera',
        });
        db.prepare("UPDATE observations SET local_version=?,outcome='downloaded' WHERE id=?").run(row.versionId, o.id);
        return row;
      });
    }
    await verifyVersion(db, clock, source, o);
    live();
    const entry = await indexRecording(db, clock, rec, live);
    if (!entry.landmarks.length) throw new MediaError('quiet_interval', 'Quiet', 'Choose another file');
    await verifyVersion(db, clock, source, o);
    atomic(db, () => {
      live();
      db.prepare("UPDATE observations SET outcome='indexed',failure=NULL WHERE id=?").run(o.id);
    });
  } catch (err) {
    const unsupported =
      err instanceof MediaError &&
      [
        'unsupported_media',
        'oversized_media',
        'unreadable_media',
        'missing_audio',
        'missing_video',
        'quiet_interval',
      ].includes(err.code);
    db.prepare(
      "UPDATE observations SET outcome=?,failure=? WHERE id=? AND outcome IN ('pending','failed','downloaded')",
    ).run(unsupported ? 'unsupported' : 'failed', unsupported ? err.code : 'incomplete', o.id);
    if (!unsupported) throw err;
    db.prepare(
      'UPDATE recording_versions SET is_current=0 WHERE version_id=(SELECT local_version FROM observations WHERE id=?)',
    ).run(o.id);
    db.prepare(
      'DELETE FROM local_feature_index WHERE version_id=(SELECT local_version FROM observations WHERE id=?)',
    ).run(o.id);
  }
}
