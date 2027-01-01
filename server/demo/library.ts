import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import type { RecordingVersionRecord } from '../store/pairs.js';
import { serializeRecording, sendOriginal } from '../http/recordings.js';
import { extractPcmWindow } from '../media/audio.js';
import { soloService } from '../solo.js';
import { memoryFormat } from '../memory.js';
import { eventService } from '../events.js';
import { atomic } from '../store/database.js';
import { digest } from '../store/fixtures.js';
import type { clearedMedia } from './inputs.js';

// A small owner catalog for the sample. Use the same index, jobs, decisions and player as personal uploads.
export async function preparedLibrary(
  root: string,
  media: Awaited<ReturnType<typeof clearedMedia>>,
  expiry: number,
  clock = Date.now,
  model?: import('../agent/model.js').ModelSetup,
) {
  const board = media.files.find((f) => path.basename(f.privatePath) === 'seat-02.mp4')!;
  const catalogFiles = [...media.files, ...media.visitor.files];
  const clue = media.visitor.files.find(f => path.basename(f.privatePath) === 'clue.mp4')!;
  const later = media.visitor.files.find(f => path.basename(f.privatePath) === 'balloon.mp4')!;
  const { samples } = await extractPcmWindow(clue.privatePath, 0, clue.durationMs);
  const peaks = Array.from({ length: 120 }, (_, i) => {
    let high = 0;
    for (const sample of samples.subarray(i * samples.length / 120, (i + 1) * samples.length / 120))
      high = Math.max(high, Math.abs(sample));
    return Math.round(100 * Math.sqrt(high));
  });
  const dir = path.join(root, 'library');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dir, 'personal.sqlite'));
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
   CREATE TABLE IF NOT EXISTS accounts(username TEXT PRIMARY KEY);
   CREATE TABLE IF NOT EXISTS personal_videos(version_id TEXT PRIMARY KEY,username TEXT NOT NULL,metadata TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS caption_tracks(version_id TEXT PRIMARY KEY REFERENCES personal_videos(version_id) ON DELETE CASCADE,cues_json TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS access_tokens(token TEXT PRIMARY KEY,username TEXT NOT NULL,expiry INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS prepared(at TEXT NOT NULL);`);
  const window = { startMs: 2000, instantMs: 7100, endMs: 10000 };
  const service = soloService(db, clock, (sha,cues)=>{
    if(!catalogFiles.some(f=>f.sha256===sha))return;
    const file=path.resolve('dist/prepared-memory',sha+'.json');
    if(!fs.existsSync(file))return;
    const stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.size>2500000)throw Error('Invalid prepared evidence');
    const saved=JSON.parse(fs.readFileSync(file,'utf8'));
    if(saved.format===memoryFormat&&saved.sha256===sha&&JSON.stringify(saved.captions)===cues)return saved.rows;
  }, undefined, model, undefined, { sourceDigest: board.sha256, window });
  if (!db.prepare("SELECT 1 FROM pragma_table_info('accounts') WHERE name='name'").get())
    db.exec("ALTER TABLE accounts ADD COLUMN name TEXT NOT NULL DEFAULT ''");
  db.exec('CREATE TABLE IF NOT EXISTS prepared_event(id TEXT PRIMARY KEY,created INTEGER NOT NULL)');
  const events = eventService(
    dir,
    db,
    () => {
      const disk = fs.statfsSync(dir);
      if (disk.bavail * disk.bsize < 512 * 1024 * 1024) throw Error('Storage full');
    },
    clock,
    expiry,
    model,
  );
  try {
    const token = randomUUID();
    atomic(db, () => {
      db.exec('DELETE FROM access_tokens');
      for (const user of ['a', 'b']) {
        db.prepare('INSERT OR IGNORE INTO accounts(username) VALUES(?)').run(user);
        db.prepare('UPDATE accounts SET name=? WHERE username=?').run(user === 'a' ? 'Alex' : 'Jo', user);
        db.prepare('INSERT INTO access_tokens VALUES(?,?,?)').run(token + user, user, expiry);
      }
      const returning = !!db.prepare('SELECT 1 FROM prepared').get();
      if (returning && db.prepare("SELECT 1 FROM personal_videos WHERE username='a' AND json_extract(metadata,'$.sha256')=?").get(clue.sha256)) return;
      const createdAt = new Date(clock()).toISOString();
      for (const user of ['a', 'b']) {
        if (returning && user === 'b') continue;
        const names = user === 'a'
          ? ['clue', 'guess', 'balloon', ...(returning ? [] : ['seat-02', 'room-02', 'room-01'])]
          : ['room-02', 'room-03'];
        for (const name of names) {
          const file = catalogFiles.find((f) => path.basename(f.privatePath, '.mp4') === name)!;
          const bytes = fs.readFileSync(file.privatePath);
          if (digest(bytes) !== file.sha256) throw Error('Sample changed');
          const versionId = randomUUID(),
            privatePath = path.join(dir, versionId + '.mp4');
          fs.writeFileSync(privatePath, bytes, { flag: 'wx', mode: 0o600 });
          const rec: RecordingVersionRecord = {
            ...file,
            versionId,
            recordingId: randomUUID(),
            ownerRole: user === 'a' ? 'a' : 'b',
            collectionAlias: 'private',
            privatePath,
            isCurrent: true,
            supersededAt: null,
            createdAt,
          };
          db.prepare('INSERT INTO personal_videos VALUES(?,?,?)').run(versionId, user, JSON.stringify(rec));
        }
        // Inserts invalidate the existing scan via solo's trigger. Preserve its wishes on upgrade.
        db.prepare('INSERT OR IGNORE INTO solo_jobs(username,generation) VALUES(?,?)').run(user, randomUUID());
      }
      if (!returning) db.prepare('INSERT INTO prepared VALUES(?)').run(createdAt);
    });
    for (const record of db.prepare('SELECT version_id,metadata FROM personal_videos').all()) {
      const video=JSON.parse(String(record.metadata)) as RecordingVersionRecord;
      const cues=catalogFiles.find(f=>f.sha256===video.sha256)?.cues??[];
      db.prepare('INSERT OR IGNORE INTO caption_tracks VALUES(?,?)').run(video.versionId,JSON.stringify(cues));
    }
    for(const user of ['a','b']){
      const memory=service.memory.status(user);
      if(memory.available&&!memory.modes.length)service.memory.configure(user,['captions','sound','visual']);
    }
    service.queue();
    const list = (user: string) =>
      db
        .prepare('SELECT metadata FROM personal_videos WHERE username=? ORDER BY rowid')
        .all(user)
        .map((r) => JSON.parse(String(r.metadata)) as RecordingVersionRecord);
    function prepareEvent() {
      atomic(db, () => {
        if (db.prepare('SELECT 1 FROM prepared_event').get()) return;
        const video = list('a').find((v) => v.sha256 === board.sha256)!;
        const id = events.prepareExample('a', 'b', {
          recordingId: video.recordingId,
          instantMs: 14400,
          question: 'Who started counting too early?',
        });
        db.prepare('INSERT INTO prepared_event VALUES(?,?)').run(id, clock());
      });
      return db.prepare('SELECT id,created FROM prepared_event').get()!;
    }
    return {
      prepareEvent,
      state: service.state,
      events,
      router: service.router,
      bindVisit:service.bindVisit,
      authenticate(req: Request, user: 'a' | 'b') {
        req.countershotSession = {
          tokenHash: token + user,
          username: user,
          role: user,
          displayLabel: user === 'a' ? 'Alex' : 'Jo',
          ownerId: user,
          origin: '',
          csrfToken: '',
          idleExpiresAt: new Date(expiry).toISOString(),
          absoluteExpiresAt: new Date(expiry).toISOString(),
        };
      },
      catalog(user: string) {
        const all = list(user);
        const challenge = user === 'a' && all.find(v => v.sha256 === later.sha256);
        return {
          challenge: challenge ? { versionId: challenge.versionId, instantMs: later.selectedMs } : undefined,
          feature: user === 'a' ? {
            versionId: all.find((v) => v.sha256 === clue.sha256)!.versionId,
            question: 'Who jumped at the pop?',
            peaks,
            startMs: 1000, instantMs: clue.selectedMs, endMs: 9000,
          } : undefined,
          recordings: all.map(serializeRecording),
          tracks: Object.fromEntries(
            all.map((r) => [r.versionId, catalogFiles.find((f) => f.sha256 === r.sha256)!.cues]),
          ),
        };
      },
      serve(req: Request, res: Response, user: string, id: string, countdownOnly = false) {
        const record = list(user).find((f) => f.recordingId === id && f.versionId === req.query.version);
        if (!record || (countdownOnly && record.sha256 !== clue.sha256)) return false;
        sendOriginal(req, res, record, dir);
        return true;
      },
      async stop() {
        await events.stop();
        await service.stop();
        db.close();
      },
    };
  } catch (e) {
    void Promise.allSettled([service.stop(), events.stop()]).finally(() => db.close());
    throw e;
  }
}
