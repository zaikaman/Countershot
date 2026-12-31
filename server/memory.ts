import type { speechDrafts } from './integrations/deepgram.js';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { memoryModes, type MemoryMode, type MemoryStatus } from '../shared/memory.js';
import { rankMemories, type Evidence, type Query } from './memory-rank.js';
import { atomic } from './store/database.js';
import { recordingIsIntact, type RecordingVersionRecord } from './store/pairs.js';
import { ApiError } from './http/errors.js';
import { visitQueries } from './demo/query-worker.js';
import { ownerInference } from './owner-inference.js';

export const memoryFormat = 'local-en-v3';
const format = memoryFormat;
export type PreparedLookup = (digest: string, cues: string) => Evidence[] | undefined;
const unavailable = () =>
  new ApiError(
    'service_unavailable',
    'Word search is unavailable.',
    'Try again shortly or mark the moment by hand.',
  );
const changed = () =>
  new ApiError('conflict', 'The search settings or recordings changed.', 'Check your library and try again.');
const invalid = () =>
  new ApiError('bad_request', 'Check your search.', 'Describe a moment in up to 200 characters.');
type Run = (payload: unknown, signal: AbortSignal) => Promise<unknown>;
function validVector(encoded: unknown, dimension: number) {
  if (typeof encoded !== 'string' || encoded.length !== Math.ceil(dimension / 3) * 4) return false;
  const bytes = Buffer.from(encoded, 'base64');
  return bytes.length === dimension && bytes.toString('base64') === encoded && bytes.some(x => x !== 0);
}

export function validateMemoryQuery(raw: unknown, question: string, visual: boolean): Query {
  const q = raw as Query | undefined;
  const direction = /\s+(after|before)\s+/i.exec(question.trim())?.[1]?.toLowerCase();
  if (!q || !validVector(q.words, 384) ||
      (visual ? !validVector(q.visual, 512) : q.visual !== null) ||
      (direction
        ? q.reference?.direction !== direction || !validVector(q.reference.words, 384)
        : q.reference !== undefined)) throw unavailable();
  return q;
}

let running = 0;
function pythonEnvironment() {
  return {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    TEMP: process.env.TEMP,
    TMP: process.env.TMP,
    HOME: process.env.HOME,
    USERPROFILE: process.env.USERPROFILE,
  };
}

function processor(python: string, script: string, dir: string): Run {
  return async (payload, signal) => {
    if (signal.aborted || running >= 2) throw unavailable();
    running++;
    try {
      return await new Promise((resolve, reject) => {
        const { duration, modes } = payload as { duration?: unknown; modes?: string[] };
        const env: NodeJS.ProcessEnv = pythonEnvironment();
        // Return large temporary ONNX allocations to Linux between model load
        // and frame inference. Only the isolated glibc worker runs this pass.
        if (script === 'scripts/owner-worker.py' && modes?.includes('visual'))
          env.MALLOC_MMAP_THRESHOLD_ = '524288';
        // A ten-minute upload can take longer than a query on the one-CPU host.
        const timeout = typeof duration === 'number' && Number.isSafeInteger(duration)
          ? Math.min(600000, Math.max(120000, duration + 30000))
          : 120000;
        const child = spawn(
          python,
          ['-I', '-B', path.resolve(script), dir],
          {
            windowsHide: true,
            stdio: ['pipe', 'pipe', 'ignore'],
            timeout,
            killSignal: 'SIGKILL',
            env,
          },
        );
        const output: Buffer[] = [];
        let bytes = 0;
        // Keep the slot until close, including after cancellation. Releasing
        // it on the abort event can overlap two large native model heaps.
        const cancel = () => { child.kill('SIGKILL'); };
        signal.addEventListener('abort', cancel, { once: true });
        let failed = false;
        child.once('error', () => { failed = true; });
        child.stdin.on('error', cancel);
        child.stdout.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > 2500000) cancel();
          else output.push(chunk);
        });
        child.once('close', (code) => {
          signal.removeEventListener('abort', cancel);
          try {
            if (failed || signal.aborted || code !== 0 || bytes > 2500000) throw unavailable();
            resolve(JSON.parse(Buffer.concat(output).toString('utf8')));
          } catch {
            reject(unavailable());
          }
        });
        child.stdin.end(JSON.stringify(payload));
      });
    } finally {
      running--;
    }
  };
}

let accountModels: Run | undefined;
export function localModels(): Run | undefined {
  const dir = process.env.COUNTERSHOT_MEMORY_MODELS;
  if (!dir || !path.isAbsolute(dir) || !fs.existsSync(path.join(dir, 'sentence-model_quantized.onnx')))
    return;
  const python = process.env.COUNTERSHOT_MEMORY_PYTHON || 'python';
  if (process.env.COUNTERSHOT_OWNER_SEARCH === 'isolated') {
    if (process.platform !== 'linux' || !path.isAbsolute(python)) return;
    return accountModels ??= ownerInference(processor(python, 'scripts/owner-worker.py', dir));
  }
  return processor(python, 'scripts/memory-models.py', dir);
}

export function memorySearch(
  db: DatabaseSync,
  clock = Date.now,
  run = localModels(),
  prepared?: PreparedLookup,
  permitted = (_user: string) => true,
  speech?: ReturnType<typeof speechDrafts>,
) {
  const dir = process.env.COUNTERSHOT_MEMORY_MODELS;
  const python = process.env.COUNTERSHOT_MEMORY_PYTHON;
  // Only the read-only, precomputed visitor catalog has a bounded lifetime
  // and size. Keep one-shot processes for all personal media and queries.
  const visitor = prepared && run && dir && python && process.platform === 'linux' &&
    python === path.resolve('query/python/bin/python3.12') && dir === path.resolve('query/models')
    ? visitQueries(() => spawn(python, ['-I', '-B', path.resolve('scripts/memory-models.py'), dir, '--queries'],
        { stdio: ['pipe', 'pipe', 'ignore'], env: pythonEnvironment() }))
    : undefined;
  db.exec(`
 CREATE TABLE IF NOT EXISTS memory_options(username TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE,
 generation TEXT UNIQUE NOT NULL,modes TEXT NOT NULL,failures INTEGER NOT NULL DEFAULT 0,due INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS memory_evidence(version_id TEXT PRIMARY KEY REFERENCES personal_videos(version_id) ON DELETE CASCADE,
 username TEXT NOT NULL REFERENCES memory_options(username) ON DELETE CASCADE,format TEXT NOT NULL,rows TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS memory_user ON memory_evidence(username);
 `);
  const captions = !!db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='caption_tracks'")
    .get();
  if (captions)
    for (const op of ['INSERT', 'UPDATE', 'DELETE']) {
      const ref = op === 'DELETE' ? 'OLD' : 'NEW';
      db.exec(`CREATE TRIGGER IF NOT EXISTS memory_caption_${op} AFTER ${op} ON caption_tracks BEGIN
 DELETE FROM memory_evidence WHERE version_id=${ref}.version_id;
 END;`);
    }
  // Only the sound detector changed in v3. Keep existing caption, speech
  // and picture indexes intact for owners who never enabled sound tags.
  atomic(db, () => {
    db.prepare(`UPDATE memory_evidence SET format='local-en-v3'
      WHERE format='local-en-v2' AND username IN (
        SELECT username FROM memory_options WHERE instr(modes, '"sound"')=0
      )`).run();
    db.prepare('DELETE FROM memory_evidence WHERE format<>?').run(format);
  });
  type Settings = { username: string; generation: string; modes: string; failures: number };
  const settings = (user: string) =>
    db.prepare('SELECT * FROM memory_options WHERE username=?').get(user) as Settings | undefined;
  const list = (user: string) =>
    db
      .prepare('SELECT version_id FROM personal_videos WHERE username=? ORDER BY rowid')
      .all(user)
      .map((r) => String(r.version_id));
  const ready = (user: string) =>
    Number(db.prepare('SELECT count(*) AS n FROM memory_evidence WHERE username=?').get(user)!.n);
  function status(user: string): MemoryStatus {
    const s = settings(user);
    return {
      available: !!run,
      ...(speech && { speech:speech.status(user) }),
      ...(!permitted(user) ? { paused: true } : {}),
      modes: s ? JSON.parse(s.modes) : [],
      total: list(user).length,
      ready: ready(user),
      failed: !!s?.failures,
    };
  }
  let indexing: { user: string; controller: AbortController; current: () => boolean } | undefined;
  const searches = new Map<string, AbortController>();
  let stopped = false;
  let work: Promise<void> | undefined;
  let requested = false;
  let lastOwner = 0;
  const track = (id: string) =>
    captions
      ? db.prepare('SELECT cues_json FROM caption_tracks WHERE version_id=?').get(id)?.cues_json
      : undefined;
  function nextRecording() {
    const rows = db.prepare(`
      SELECT o.rowid AS turn,o.*,p.metadata FROM memory_options o JOIN personal_videos p USING(username)
      LEFT JOIN memory_evidence e ON e.version_id=p.version_id
      WHERE e.version_id IS NULL AND o.due<=? AND o.failures<3
      ORDER BY (o.rowid <= ?),o.rowid,p.rowid
    `).iterate(clock(), lastOwner);
    let skipped: string | undefined;
    for (const row of rows) {
      const user = String(row.username);
      if (user === skipped) continue;
      if (permitted(user)) return row as Settings & { metadata: string; turn: number };
      skipped = user;
    }
  }
  async function build() {
    if (!run) return;
    while (!stopped) {
      const s = nextRecording();
      if (!s) return;
      // One recording per turn, including failures. A large earlier library
      // cannot monopolize the processor while other owners wait.
      lastOwner = s.turn;
      const user = s.username;
      const v = JSON.parse(s.metadata) as RecordingVersionRecord;
      const modes = (JSON.parse(s.modes) as MemoryMode[]).filter(
        (mode) => !v.visualOnly || mode === 'captions' || mode === 'visual',
      );
      const cues = modes.includes('captions') ? track(v.versionId) : undefined;
      const controller = new AbortController();
      function current() {
        return (
          !stopped &&
          !controller.signal.aborted &&
          permitted(user) &&
          settings(user)?.generation === s!.generation &&
          !!db
            .prepare('SELECT 1 FROM personal_videos WHERE version_id=? AND username=? AND metadata=?')
            .get(v.versionId, user, s!.metadata) &&
          (!modes.includes('captions') || track(v.versionId) === cues)
        );
      }
      indexing = { user, controller, current };
      try {
        if (!(await recordingIsIntact(v))) throw changed();
        if (!current()) continue;
        const rows = !modes.length ? [] :
          (prepared && !v.visualOnly && s.modes === '["captions","sound","visual"]' && cues !== undefined
            ? prepared(v.sha256, String(cues))
            : undefined) ??
          ((await run(
            {
              file: v.privatePath,
              duration: v.durationMs,
              modes,
              captions: cues ? JSON.parse(String(cues)) : [],
            },
            controller.signal,
          )) as Evidence[]);
        if (!current()) continue;
        if (!(await recordingIsIntact(v))) throw changed();
        if (!current()) continue;
        if (
          !Array.isArray(rows) ||
          rows.length > 1900 ||
          (modes.includes('visual') && !rows.some(r => r.kind === 'visual')) ||
          rows.some(
            (r) =>
              !Number.isSafeInteger(r.at) ||
              r.at < 0 ||
              r.at >= v.durationMs ||
              !modes.includes(r.kind === 'caption' ? 'captions' : r.kind) ||
              !['caption', 'speech', 'visual', 'sound'].includes(r.kind) ||
              (r.kind === 'sound' && !(typeof r.confidence === 'number' && r.confidence >= 0 && r.confidence <= 1)) ||
              typeof r.text !== 'string' ||
              r.text.length > 240 ||
              !validVector(r.embedding, r.kind === 'visual' ? 512 : 384),
          )
        )
          throw unavailable();
        atomic(db, () => {
          db.prepare('INSERT OR REPLACE INTO memory_evidence VALUES(?,?,?,?)').run(
            v.versionId,
            user,
            format,
            JSON.stringify(rows),
          );
          db.prepare('UPDATE memory_options SET failures=0,due=0 WHERE username=?').run(user);
        });
      } catch {
        if (current())
          db.prepare('UPDATE memory_options SET failures=failures+1,due=? WHERE username=?').run(
            clock() + 30000,
            user,
          );
      } finally {
        indexing = undefined;
      }
    }
  }
  function queue() {
    speech?.sweep();
    if (stopped || !run) return;
    // A collection change can withdraw a version while Python still has it open.
    if (indexing && !indexing.current()) indexing.controller.abort();
    for (const [user, controller] of searches) {
      if (!permitted(user)) controller.abort();
    }
    if (work) {
      requested = true;
      return;
    }
    // A new selection can arrive after the last empty read but before finally.
    requested=false;
    work = build()
      .catch(() => console.error('Private word indexing interrupted.'))
      .finally(() => {
        work = undefined;
        if(requested)queue();
      });
  }
  function configure(user: string, input: unknown) {
    if (!Array.isArray(input) || input.some((m) => !memoryModes.includes(m)) || input.length > 4)
      throw invalid();
    if (!run && input.length) throw unavailable();
    const modes = memoryModes.filter((m) => input.includes(m));
    if (indexing?.user === user) indexing.controller.abort();
    searches.get(user)?.abort();
    atomic(db, () => {
      if (modes.length && settings(user)?.modes === JSON.stringify(modes)) {
        db.prepare('UPDATE memory_options SET failures=0,due=0 WHERE username=?').run(user);
        return;
      }
      db.prepare('DELETE FROM memory_options WHERE username=?').run(user);
      if (modes.length)
        db.prepare('INSERT INTO memory_options(username,generation,modes) VALUES(?,?,?)').run(
          user,
          randomUUID(),
          JSON.stringify(modes),
        );
    });
    queue();
    return status(user);
  }
  async function find(user: string, raw: unknown, authorize: () => void) {
    if (!run || stopped || searches.has(user)) throw unavailable();
    const s = settings(user);
    if (!s || !permitted(user)) throw changed();
    if (typeof raw !== 'string' || !raw.trim() || raw.length > 200) throw invalid();
    const ids = list(user);
    if (!ids.length || ready(user) !== ids.length) throw changed();
    const controller = new AbortController();
    searches.set(user, controller);
    try {
      authorize();
      const visual = JSON.parse(s.modes).includes('visual');
      const request = { question: raw.trim(), visual };
      const reply = visitor
        ? await visitor.ask(request, controller.signal).catch(() => { throw unavailable(); })
        : await run(request, controller.signal);
      if (stopped || controller.signal.aborted || !permitted(user)) throw changed();
      authorize();
      if (
        settings(user)?.generation !== s.generation ||
        list(user).join() !== ids.join() ||
        ready(user) !== ids.length
      )
        throw changed();
      // Invalid inference must never turn into a keyword-only result or a false miss.
      const query = validateMemoryQuery(reply, raw, visual);
      const entries = db
        .prepare(
          'SELECT e.version_id,e.rows FROM memory_evidence e JOIN personal_videos p USING(version_id,username) WHERE e.username=? ORDER BY p.rowid',
        )
        .all(user);
      return rankMemories(
        raw,
        query,
        entries.map((e) => ({ versionId: String(e.version_id), rows: JSON.parse(String(e.rows)) })),
      );
    } finally {
      searches.delete(user);
    }
  }
  return {
    status,
    configure,
    find,
    queue,
    async stop() {
      stopped = true;
      indexing?.controller.abort();
      for (const c of searches.values()) c.abort();
      await speech?.stop();
      await visitor?.stop();
      await work;
    },
  };
}
