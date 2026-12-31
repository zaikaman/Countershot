import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { configuredBox, json, nextMarker, pinnedBytes, verifyBox, type BoxSource } from '../server/integrations/box.js';
import { destination, uploadOnce, verifyOutput } from '../server/integrations/box-upload.js';
import { discover, safeGateway } from '../server/integrations/discovery.js';
import { configuredIndex, type Pinecone } from '../server/integrations/pinecone.js';
import { loadRoleConfig, type RoleConfig } from '../server/config.js';
import { getSave } from '../server/store/saves.js';
import { project, PROJECTION } from '../server/media/projection.js';
import { digest, fingerprint, inventory } from './release.js';
import { inspectBenchmark, type Check } from './benchmark-proof.js';
import { requesterPlanner } from '../server/agent/hosted.js';

function requireProof(condition: unknown): asserts condition {
  if (!condition) throw Error('Missing evidence');
}
type Pin = { item: string; version: string; sha256: string };
export async function checkBox(box: BoxSource, pin: Pin, write: boolean) {
  requireProof(
    /^\d{1,32}$/.test(pin.item) && /^\d{1,32}$/.test(pin.version) && /^[a-f0-9]{64}$/.test(pin.sha256),
  );
  await verifyBox(box);
  const fields = 'id,type,name,parent,file_version,size';
  const validate = (value: unknown) => {
    const f = value as {
      id: string;
      type: string;
      parent: { id: string };
      file_version: { id: string };
      size: number;
    };
    requireProof(
      f?.id === pin.item &&
        f.type === 'file' &&
        f.parent?.id === box.folder &&
        f.file_version?.id === pin.version &&
        Number.isSafeInteger(f.size) &&
        f.size > 0 &&
        f.size < 30 * 1024 * 1024,
    );
    return f.size;
  };
  // Finish the listing before accessing any bytes, even if the pin is on page one.
  const markers = new Set<string>();
  const params = new URLSearchParams({ usemarker: 'true', limit: '100', fields });
  let n: number | undefined;
  for (;;) {
    const page = await json(box, 'folders/' + box.folder + '/items?' + params);
    requireProof(Array.isArray(page?.entries) && page.entries.length <= 100);
    for (const entry of page.entries) {
      if (entry?.id !== pin.item) continue;
      requireProof(n === undefined);
      n = validate(entry);
    }
    const next = nextMarker(page, 100);
    if (next === null) break;
    requireProof(typeof next === 'string' && next.trim() && next.length <= 2048 && !markers.has(next));
    markers.add(next);
    params.set('marker', next);
  }
  requireProof(n !== undefined);
  const metadata = async () =>
    requireProof(n === validate(await json(box, 'files/' + pin.item + '?fields=' + fields)));
  await metadata();
  const stream = await pinnedBytes(box, pin);
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const r = await stream.read();
      if (r.done) break;
      length += r.value.length;
      requireProof(length <= n);
      chunks.push(r.value);
    }
  } finally {
    await stream.cancel();
  }
  const bytes = Buffer.concat(chunks);
  requireProof(length === n && digest(bytes) === pin.sha256);
  await metadata();
  if (write) {
    const dest = await destination(box, box.outputAlias!);
    const output = { destination: dest, bytes: n, digest: pin.sha256, id: randomUUID() };
    await uploadOnce(box, output, bytes, AbortSignal.timeout(60000));
    await verifyOutput(box, output);
  }
}
export async function checkIndex(index: Pinecone) {
  await index.verify();
  // The exact match belongs to a different scope. Both permitted windows
  // share the first landmark, with decreasing sparse and dense similarity.
  const window = (hashes: number[]) =>
    project(hashes.map((hash, i) => ({ hash, tMs: 50 + 200 * i })), 0, 8000)!;
  const q = window([1048577, 1048580, 1048582]);
  const scope = randomUUID();
  const doc = (scope: string, v: typeof q) => ({
    _id: randomUUID(),
    scope,
    feature: PROJECTION,
    dense: v.dense,
    sparse: v.sparse,
  });
  const windows = [
    doc(scope, window([1048577, 1048580, 2097154])),
    doc(scope, window([1048577, 2097154, 2097156])),
  ];
  const groups = [windows, [doc(randomUUID(), q)]];
  const attempted: { scope: string; ids: string[] }[] = [];
  try {
    let sequence = '';
    for (const docs of groups) {
      const ns = docs[0]!.scope;
      const ids = docs.map((d) => d._id);
      attempted.push({ scope: ns, ids });
      const lsn = await index.upsert(ns, docs);
      if (ns === scope) sequence = lsn;
      await index.visible(ns, docs, lsn);
      await index.checkInventory(ns, ids);
    }
    for (const mode of ['sparse', 'dense', 'fused'] as const) {
      const hits = await index.search(scope, q, 20, mode, sequence);
      requireProof(hits.length === windows.length && windows.every((d, i) => hits[i] === d._id));
    }
  } finally {
    const removed = await Promise.allSettled(
      attempted.map(async (d) => {
        await index.remove(d.scope, d.ids);
        await index.checkInventory(d.scope, []);
      }),
    );
    requireProof(removed.every((r) => r.status === 'fulfilled'));
  }
}

const get = (url: string, secret?: string) =>
  fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    ...(secret ? { headers: { authorization: 'Bearer ' + secret } } : {}),
  });
async function ready(url: string, role: string, buildId: string, listener?: string) {
  const r = await get(url + '/ready');
  requireProof(r.ok && r.headers.get('cache-control')?.includes('no-store') && !Number(r.headers.get('age')));
  const info = (await r.json()) as Record<string, unknown>;
  requireProof(
    info.status === 'ok' && info.role === role && info.buildId === buildId && info.listener === listener,
  );
}
async function release(cfg: RoleConfig) {
  const { descriptor, content, runtime } = JSON.parse(fs.readFileSync('descriptor.json', 'utf8'));
  const role = cfg.role;
  const actual = inventory('.', Object.keys(content));
  requireProof(
    descriptor.role === role &&
      descriptor.buildId === cfg.buildId &&
      descriptor.fingerprint === fingerprint(process.env) &&
      descriptor.artifact === digest(JSON.stringify({ role, content: actual, runtime })),
  );
  requireProof(process.version === 'v24.11.1');
  requireProof(digest(fs.readFileSync('runtime.sha256')) === runtime);
  execFileSync('sha256sum', ['-c', 'runtime.sha256'], { stdio: 'ignore' });
  for (const tool of ['ffmpeg', 'ffprobe']) {
    requireProof(
      execFileSync('bin/' + tool, ['-version'], { encoding: 'utf8' }).startsWith(tool + ' version 8.'),
    );
  }
  const db = new DatabaseSync(cfg.dbPath, { readOnly: true });
  try {
    requireProof(
      Number(db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.value) ===
        descriptor.schema,
    );
  } finally {
    db.close();
  }
  if (cfg.webPort) await ready('http://127.0.0.1:' + cfg.webPort, role, cfg.buildId);
  for (const [name, port] of Object.entries(cfg.peerPorts))
    if (port) await ready('http://127.0.0.1:' + port, role, cfg.buildId, name);
  return { descriptor, status: 'ok', cached: false };
}
export function checkGrants(role: string, discovered: { service_grants_truncated: boolean; service_grants: {id: string; target_ref: string; source_ref: string; service_name: string}[] }) {
  const expected = role === 'a' ? ['b/exchange', 'c/query'] : role === 'b' ? ['a/status', 'c/compare'] : [];
  const grants = discovered.service_grants;
  requireProof(discovered.service_grants_truncated === false && Array.isArray(grants) && grants.length === expected.length);
  for (const path of expected) {
    const [to, service] = path.split('/');
    requireProof(grants.some(g => g.id === role + '-to-' + to + '-' + service &&
      g.source_ref === 'default/countershot-' + role && g.service_name === service &&
      g.target_ref === 'default/countershot-' + path));
  }
}
async function peers(cfg: RoleConfig) {
  // A denied internal connection can be reset before HTTP. Check the complete
  // effective grant inventory independently before accepting a transport denial.
  checkGrants(cfg.role, JSON.parse(execFileSync('sprite-env', ['discover'], {encoding: 'utf8',timeout: 5000})));
  const { aToB, aToC, bToA, bToC } = cfg.svcSecrets;
  const { aStatus, bExchange, cCompare, cQuery } = cfg.peerUrls;
  const routes =
    cfg.role === 'a'
      ? [
          [bExchange, aToB, 'b', 'exchange'],
          [cQuery, aToC, 'c', 'query'],
        ]
      : cfg.role === 'b'
        ? [
            [aStatus, bToA, 'a', 'status'],
            [cCompare, bToC, 'c', 'compare'],
          ]
        : [];
  for (const [url, secret, role, listener] of routes) {
    requireProof(
      url &&
        secret &&
        role &&
        listener &&
        url === 'http://' + listener + '--countershot-' + role + '.sprite.internal',
    );
    await ready(url, role, cfg.buildId, listener);
    const id = randomUUID();
    const ok = await get(url + '/receipts/' + id, secret);
    const receipt = (await ok.json()) as { status: string; eventId: string };
    requireProof(ok.status === 200 && receipt.status === 'unknown' && receipt.eventId === id);
    const bad = await get(url + '/api/recordings', secret);
    requireProof(bad.status === 404 && bad.headers.get('content-type')?.includes('json'));
    await bad.body?.cancel();
  }
  for (const role of ['a', 'b']) {
    if (role === cfg.role) continue;
    const names = cfg.role === 'c' ? ['http', role === 'a' ? 'status' : 'exchange'] : ['http'];
    for (const name of names) {
      try {
        const res = await get('http://' + name + '--countershot-' + role + '.sprite.internal/api/recordings');
        await res.body?.cancel();
        requireProof(res.status === 403);
      } catch (err) {
        const code = (err as { cause?: { code: string } }).cause?.code;
        requireProof(code === 'ENOTFOUND' || code === 'ECONNRESET');
      }
    }
  }
  return { peers: true };
}

export async function trace(db: DatabaseSync, wish: string, box?: BoxSource) {
  const rows = db.prepare('SELECT * FROM reviews WHERE wish_alias=?').all(wish);
  requireProof(rows.length === 1 && ['approved', 'pending'].includes(String(rows[0]!.state)));
  const r = rows[0]!;
  const row = db
    .prepare(
      "SELECT s.due,s.started,s.finished,a.evidence,a.ranking,a.at FROM scans s JOIN scan_results t ON t.scan=s.id JOIN retrieval_attempts a ON a.wish=t.wish AND a.corpus=t.corpus JOIN observations o ON o.pair=s.pair JOIN retrieval_evaluation e ON e.id=a.id AND e.version=o.local_version WHERE t.wish=? AND o.local_version=? AND o.outcome='indexed' AND s.trigger='scheduled' AND s.finished IS NOT NULL AND a.outcome='matched' AND a.at BETWEEN s.started AND s.finished AND e.start_ms<=? AND e.end_ms>? ORDER BY a.id LIMIT 1",
    )
    .get(wish, r.version_id!, r.instant_on_b_ms!, r.instant_on_b_ms!);
  requireProof(row && row.ranking === 'pinecone-rrf60-' + PROJECTION);
  const proof = JSON.parse(String(row.evidence));
  requireProof(proof.complete === true && proof.winner === r.version_id && proof.score > proof.competitor);
  if (box) {
    const saves = db.prepare('SELECT id FROM saves WHERE wish=? AND dispatch_at IS NOT NULL').all(wish);
    requireProof(saves.length === 1);
    const s = getSave(db, String(saves[0]!.id));
    requireProof(
      s.terms.format === 'combined' &&
        s.transfer_id &&
        s.terms.renderGrantId &&
        s.state === 'verified' &&
        s.decision === 'authorize_upload' &&
        s.receipt,
    );
    const hit = await verifyOutput(box, s);
    const receipt = JSON.parse(s.receipt);
    requireProof(
      receipt.item === hit.item &&
        receipt.version === hit.version &&
        !db.prepare('SELECT 1 FROM observations WHERE item=?').get(hit.item),
    );
  }
  return { review: true, combined: !!box, due: row.due, start: row.started, finish: row.finished };
}
async function run() {
  const op = process.argv[2];
  process.chdir(path.resolve(import.meta.dirname, '../..'));
  const cfg = loadRoleConfig(process.env);
  if (op === 'listen' && cfg.role === 'b') {
    // Temporary listener contains no archive routes and cannot start owner work.
    const service = http.createServer((req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'application/json');
      if (req.url !== '/ready') res.writeHead(404);
      res.end(JSON.stringify({ status: 'ok', role: 'b', listener: 'exchange', buildId: cfg.buildId }));
    });
    service.listen(cfg.peerPorts.exchange!, cfg.host);
    setTimeout(() => service.close(), 180000).unref();
    return { listening: true };
  }
  if (op === 'allow' && cfg.role === 'a') {
    await ready('http://exchange--countershot-b.sprite.internal', 'b', cfg.buildId, 'exchange');
    return { allow: true };
  }
  if (op === 'deny' && cfg.role === 'c') return peers(cfg);
  if (op === 'release') return release(cfg);
  if (op === 'peers') return peers(cfg);
  if (op === 'planner') {
    requireProof(cfg.deployed && cfg.role === 'a' && cfg.plannerOrigin);
    await requesterPlanner(cfg.plannerOrigin).verify();
    return { planner: true };
  }
  if (op === 'benchmark') {
    requireProof(cfg.deployed && cfg.role === 'b' && cfg.connectorMode === 'sprites_gateway');
    const request = JSON.parse(fs.readFileSync(0, 'utf8')) as Check;
    requireProof(request.buildId === cfg.buildId && configuredBox(cfg) && configuredIndex(cfg));
    const db = new DatabaseSync(cfg.dbPath, { readOnly: true });
    try {
      db.exec('BEGIN');
      return inspectBenchmark(db, request);
    } finally {
      db.close();
    }
  }
  const caseProbe = ['trace', 'combined', 'excerpt', 'track', 'retired'].includes(op ?? '');
  const settings = JSON.parse(fs.readFileSync('/home/sprite/private/' + (caseProbe ? 'case' : 'probe') + '.json', 'utf8'));
  if (cfg.role !== 'b') {
    requireProof(op === 'denials');
    for (const name of ['box', 'pinecone']) {
      const base = settings[name];
      requireProof(
        safeGateway(base) &&
          base.includes('/gateway/' + name + '/') &&
          (await discover(name)()).match === 'restricted',
      );
      const response = await get(
        base + (name === 'box' ? '/2.0/users/me?fields=id' : '/indexes/countershot-windows'),
      );
      await response.body?.cancel();
      requireProof(response.status === 403);
    }
    return { denials: true };
  }
  const box = configuredBox(cfg),
    index = configuredIndex(cfg);
  requireProof(box && index && index !== 'fixture');
  if (op === 'probe' || op === 'read') {
    await checkBox(box, settings.pin, op === 'probe');
    if (op === 'probe') await checkIndex(index);
    return { pinned: true, output: op === 'probe', index: op === 'probe' };
  }
  const db = new DatabaseSync(cfg.dbPath, { readOnly: true });
  try {
    if (op === 'trace' || op === 'combined')
      return await trace(db, settings.wish, op === 'combined' ? box : undefined);
    if (op === 'excerpt') {
      requireProof(typeof settings.wish === 'string' && settings.wish && settings.excerpt);
      const s = getSave(db, settings.excerpt);
      requireProof(
        s.terms.format === 'excerpt' &&
          s.wish !== settings.wish &&
          s.state === 'verified' &&
          s.receipt &&
          s.decision === 'authorize_upload',
      );
      const hit = await verifyOutput(box, s);
      const receipt = JSON.parse(s.receipt);
      requireProof(
        receipt.item === hit.item &&
          receipt.version === hit.version &&
          !db.prepare('SELECT 1 FROM observations WHERE item=?').get(hit.item),
      );
      return { excerpt: true };
    }
    if (op === 'track') {
      const w = db
        .prepare("SELECT generation FROM search_windows WHERE id=? AND state='visible'")
        .get(settings.retired);
      requireProof(w);
      await index.verify();
      requireProof((await index.fetch(String(w.generation), [settings.retired])).has(settings.retired));
      fs.writeFileSync(
        '/home/sprite/private/retirement.json',
        JSON.stringify({ scope: w.generation, id: settings.retired }),
        { flag: 'wx', mode: 0o600 },
      );
      return { tracked: true };
    }
    if (op === 'retired') {
      const w = JSON.parse(fs.readFileSync('/home/sprite/private/retirement.json', 'utf8'));
      requireProof(
        w.id === settings.retired && !db.prepare('SELECT 1 FROM search_windows WHERE id=?').get(w.id),
      );
      await index.verify();
      requireProof(!(await index.fetch(w.scope, [w.id])).size);
      return { retired: true };
    }
    if (op === 'cleanup') {
      return {
        cleanup: db
          .prepare(
            "SELECT status,count(*) total,max(round(86400000*(julianday(coalesce(verified_at,'now'))-julianday(trigger_at)))) elapsedMs FROM cleanup_obligations GROUP BY status",
          )
          .all(),
      };
    }
    throw Error('Unknown inspection');
  } finally {
    db.close();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(await run()));
  } catch {
    console.error('Inspection failed. No proof recorded.');
    process.exitCode = 1;
  }
}
