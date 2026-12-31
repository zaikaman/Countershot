import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { speechLanguages, type SpeechStatus } from '../../shared/memory.js';
import { recordingIsIntact, type RecordingVersionRecord } from '../store/pairs.js';
import { runMediaCommand } from '../media/process.js';
import { speechCues, type CaptionCue } from '../media/captions.js';
import { phraseTimes } from '../memory-rank.js';
import { ApiError } from '../http/errors.js';
import type { Partners } from './partners.js';

const changed = () => new ApiError('conflict', 'Speech access changed.', 'Refresh your recordings.');
const unavailable = () =>
  new ApiError('service_unavailable', 'Deepgram is unavailable.', 'Retry later or choose local search.');
const invalid = () =>
  new ApiError(
    'unprocessable_entity',
    'No complete timed draft could be made.',
    'Check the language or try a shorter recording.',
  );

async function parse(response: Response, duration: number) {
  if (!response.ok || !response.body) throw unavailable();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const part of response.body) {
    if ((size += part.length) > 3_000_000) throw invalid();
    chunks.push(Buffer.from(part));
  }
  const channels = JSON.parse(Buffer.concat(chunks).toString()).results?.channels;
  const alt = channels?.[0]?.alternatives?.[0];
  if (
    channels?.length !== 1 ||
    !Array.isArray(alt?.words) ||
    !alt.words.length ||
    alt.words.length > 12000 ||
    typeof alt.transcript !== 'string'
  )
    throw invalid();
  const words = alt.words.map((w: Record<string, unknown>) => {
    const text = w.punctuated_word ?? w.word;
    if (
      typeof text !== 'string' ||
      typeof w.start !== 'number' ||
      typeof w.end !== 'number' ||
      w.start < 0 ||
      w.end <= w.start
    )
      throw invalid();
    return { text: text.trim(), startMs: Math.round(w.start * 1000), endMs: Math.round(w.end * 1000) };
  }) as CaptionCue[];
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (!plain(alt.transcript) || plain(alt.transcript) !== plain(words.map((w) => w.text).join(' ')))
    throw invalid();
  try {
    speechCues(words, duration);
  } catch {
    throw invalid();
  }
  return words;
}

export function speechDrafts(
  db: DatabaseSync,
  provider: Partners['speech'],
  permitted: (user: string) => boolean,
) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS private_speech(
      version_id TEXT PRIMARY KEY REFERENCES personal_videos(version_id) ON DELETE CASCADE,
      revision TEXT NOT NULL, language TEXT NOT NULL, state TEXT NOT NULL, words TEXT,
      model TEXT NOT NULL DEFAULT 'deepgram:nova-3', consent_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS speech_usage(id INTEGER PRIMARY KEY CHECK(id=1), seconds INTEGER NOT NULL);
    INSERT OR IGNORE INTO speech_usage VALUES(1,0);
    UPDATE private_speech SET state='failed' WHERE state='working';
    CREATE TRIGGER IF NOT EXISTS forget_speech AFTER UPDATE OF metadata,username ON personal_videos
      WHEN NEW.metadata<>OLD.metadata OR NEW.username<>OLD.username
      BEGIN DELETE FROM private_speech WHERE version_id=OLD.version_id; END;`);
  const jobs = new Map<string, { user: string; controller: AbortController; done: Promise<void> }>();
  function status(user: string): SpeechStatus {
    const items = db
      .prepare(
        `SELECT version_id versionId, private_speech.revision, language, state FROM private_speech
      JOIN personal_videos USING(version_id) WHERE username=?`,
      )
      .all(user) as SpeechStatus['items'];
    return { enabled: !!provider, items };
  }
  function source(user: string, id: unknown, revision: unknown) {
    if (typeof id !== 'string') throw changed();
    const row = db
      .prepare(
        `SELECT metadata,private_speech.revision,state,words FROM personal_videos
      LEFT JOIN private_speech USING(version_id) WHERE username=? AND version_id=?`,
      )
      .get(user, id);
    if (!row || (row.revision ?? '') !== revision) throw changed();
    const video = JSON.parse(String(row.metadata)) as RecordingVersionRecord;
    if (video.visualOnly || video.versionId !== id) throw changed();
    return { video, row };
  }
  function remove(user: string, id: unknown, revision: unknown) {
    const { video } = source(user, id, revision);
    db.prepare(
      "UPDATE private_speech SET state='off',words=NULL,language='',revision=? WHERE version_id=?",
    ).run(randomUUID(), video.versionId);
    jobs.get(video.versionId)?.controller.abort();
  }
  function read(user: string, id: unknown, revision: unknown, phrase: unknown) {
    const { video, row } = source(user, id, revision);
    if (!permitted(user) || row.state !== 'ready' || typeof phrase !== 'string' || phrase.length > 200)
      throw changed();
    const words = JSON.parse(String(row.words)) as CaptionCue[];
    return { cues: speechCues(words, video.durationMs), hits: phraseTimes(words, phrase) };
  }
  async function analyze(
    user: string,
    id: unknown,
    prior: unknown,
    language: unknown,
    authorize: () => void,
  ) {
    const { video: v, row } = source(user, id, prior);
    if (!provider || jobs.size >= 2) throw unavailable();
    if (
      !permitted(user) ||
      jobs.has(v.versionId) ||
      row.state === 'ready' ||
      typeof language !== 'string' ||
      !Object.hasOwn(speechLanguages, language)
    )
      throw changed();
    authorize();
    const revision = randomUUID();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90000)]);
    db.prepare(
      `INSERT OR REPLACE INTO private_speech(version_id,revision,language,state,consent_at)
      VALUES(?,?,?,'working',?)`,
    ).run(v.versionId, revision, language, Date.now());
    async function check() {
      if (!(await recordingIsIntact(v)) || controller.signal.aborted || !permitted(user)) throw changed();
      authorize();
      source(user, id, revision);
      signal.throwIfAborted();
    }
    async function processAudio(config: NonNullable<Partners['speech']>, lang: string) {
      try {
        await check();
        const { stdout } = await runMediaCommand({
          binary: 'ffmpeg',
          inputPaths: [v.privatePath],
          signal,
          maxStdoutBytes: 19_200_000,
          args: [
            '-nostdin',
            '-v',
            'error',
            '-xerror',
            '-protocol_whitelist',
            'file',
            '-i',
            v.privatePath,
            '-t',
            String(v.durationMs / 1000),
            '-map',
            '0:a:0',
            '-map_metadata',
            '-1',
            '-vn',
            '-ac',
            '1',
            '-ar',
            '16000',
            '-f',
            's16le',
            'pipe:1',
          ],
        });
        await check();
        const seconds = Math.ceil(stdout.length / 32000);
        if (
          !seconds ||
          !db
            .prepare('UPDATE speech_usage SET seconds=seconds+? WHERE seconds+?<=?')
            .run(seconds, seconds, config.seconds).changes
        )
          throw unavailable();
        const url = new URL('https://api.deepgram.com/v1/listen');
        url.search = new URLSearchParams({
          model: 'nova-3',
          language: lang,
          encoding: 'linear16',
          channels: '1',
          sample_rate: '16000',
          punctuate: 'true',
          utterances: 'true',
          mip_opt_out: 'true',
        }).toString();
        const response = await (config.send ?? fetch)(url, {
          method: 'POST',
          redirect: 'error',
          signal,
          headers: { Authorization: 'Token ' + config.key, 'Content-Type': 'application/octet-stream' },
          body: new Uint8Array(stdout),
        });
        const words = await parse(response, v.durationMs);
        await check();
        if (
          !db
            .prepare("UPDATE private_speech SET words=?,state='ready' WHERE version_id=? AND revision=?")
            .run(JSON.stringify(words), v.versionId, revision).changes
        )
          throw changed();
      } catch (err) {
        db.prepare("UPDATE private_speech SET state='failed' WHERE version_id=? AND revision=?").run(
          v.versionId,
          revision,
        );
        throw err instanceof ApiError ? err : unavailable();
      } finally {
        jobs.delete(v.versionId);
      }
    }
    const done = processAudio(provider, language);
    jobs.set(v.versionId, { controller, user, done });
    await done;
  }
  function sweep(stop = false) {
    for (const [id, job] of jobs)
      if (
        stop ||
        !permitted(job.user) ||
        !db.prepare("SELECT 1 FROM private_speech WHERE version_id=? AND state='working'").get(id)
      )
        job.controller.abort();
  }
  return {
    status,
    read,
    remove,
    analyze,
    sweep,
    async stop() {
      sweep(true);
      await Promise.allSettled([...jobs.values()].map((j) => j.done));
    },
  };
}
