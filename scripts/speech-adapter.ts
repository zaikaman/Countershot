import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { lstatSync, readFileSync } from 'node:fs';
import { listenPath, pcmType, readSpeechBody, signature, speechPath, validAudio } from '../server/integrations/speech-wire.js';

const gateway = 'http://sprite.internal/v1/gateway/deepgram/';
const inventory = 'http://sprite.internal/v1/gateway/list';

// Pin the operator-approved connection, including its policy, on every dispatch.
async function discover(id: string, send: typeof fetch, signal: AbortSignal) {
  const response = await send(inventory, {
    redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  });
  const { connections } = JSON.parse((await readSpeechBody(response, 262144)).toString());
  const entry = connections?.[0];
  const policy = entry?.access_policy;
  if (!Array.isArray(connections) || connections.length !== 1 ||
      entry?.provider !== 'deepgram' || entry.connection_type !== 'api_key' ||
      entry.upstream_host !== 'api.deepgram.com' || entry.id !== id ||
      entry.gateway_base_url !== gateway + id ||
      policy?.allow_all !== false || policy.name_prefix !== 'countershot-account-adapter' ||
      JSON.stringify(policy.sprite_labels) !== '["role:account-adapter"]' ||
      JSON.stringify(policy.allowed_endpoints) !== '["/v1/listen"]')
    throw Error('Speech grant unavailable');
  return gateway + id;
}

export function speechAdapter(db: DatabaseSync, key: string, connector: string, send = fetch,
  receipt = (status: number, elapsed: number, seconds: number) =>
    console.log(JSON.stringify({ status, elapsed, seconds }))) {
  if (!/^[a-f0-9]{64}$/.test(key) || !/^[\w-]{16,64}$/.test(connector)) throw Error('Invalid adapter setup');
  db.exec('CREATE TABLE IF NOT EXISTS used(id TEXT PRIMARY KEY, expires INTEGER NOT NULL)');
  const purge = db.prepare('DELETE FROM used WHERE expires<=?');
  const claim = db.prepare('INSERT OR IGNORE INTO used VALUES(?,?)');
  purge.run(Date.now());
  const cleanup = setInterval(() => purge.run(Date.now()), 10000).unref();
  let active = 0;
  const server = createServer({ requestTimeout: 15000, headersTimeout: 5000, maxHeaderSize: 8192 },
    async (req, res) => {
      const start = Date.now();
      const headers = req.headers;
      let seconds = 0;
      function reply(status: number, body?: Buffer) {
        if (!res.destroyed) {
          res.writeHead(status, { 'cache-control': 'no-store', 'content-type': 'application/json',
            connection: 'close' });
          res.end(body);
        }
        receipt(status, Date.now() - start, seconds);
      }
      if (req.method !== 'POST' || req.url !== speechPath) return reply(404);
      const id = String(headers['x-speech-operation']);
      const expires = Number(headers['x-speech-expires']);
      const lang = String(headers['x-speech-language']);
      const mac = String(headers['x-speech-signature']);
      const length = Number(headers['content-length']);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) ||
          !/^[0-9a-f]{64}$/.test(mac) || !Number.isSafeInteger(expires) ||
          expires <= start || expires > start + 85000) return reply(403);
      if (headers['content-type'] !== pcmType || headers['content-encoding'] || headers['transfer-encoding'] ||
          !validAudio(lang, length)) return reply(400);
      if (active >= 2) return reply(429);
      active++;
      const controller = new AbortController();
      const cancel = () => controller.abort();
      res.once('close', cancel);
      const timer = setTimeout(() => {
        cancel();
        if (!req.complete) req.destroy();
      }, Math.min(80000, expires - start));
      const { signal } = controller;
      try {
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const part of req) {
          if ((size += part.length) > length) return reply(413);
          chunks.push(part);
        }
        if (size !== length) return reply(400);
        const pcm = Buffer.concat(chunks, size);
        if (!timingSafeEqual(signature(key, id, expires, lang, pcm), Buffer.from(mac, 'hex')) ||
            Date.now() >= expires) return reply(403);
        signal.throwIfAborted();
        // Commit before I/O. Cancellation and uncertain outcomes never release an ID.
        if (!claim.run(id, expires).changes) return reply(409);
        const base = await discover(connector, send, signal);
        signal.throwIfAborted();
        if (Date.now() >= expires) return reply(408);
        seconds = Math.ceil(size / 32000);
        const response = await send(base + listenPath(lang), {
          method: 'POST', redirect: 'error', signal, headers: { 'content-type': pcmType },
          body: new Uint8Array(pcm),
        });
        if ([403, 429].includes(response.status)) {
          await response.body?.cancel();
          return reply(response.status);
        }
        const body = await readSpeechBody(response);
        signal.throwIfAborted();
        if (!Array.isArray(JSON.parse(body.toString())?.results?.channels)) return reply(502);
        reply(200, body);
      } catch {
        reply(signal.aborted ? 504 : 502);
      } finally {
        clearTimeout(timer);
        res.off('close', cancel);
        active--;
      }
    });
  server.on('close', () => clearInterval(cleanup));
  return server;
}

if (import.meta.main) {
  process.umask(0o077);
  const file = '/home/sprite/speech/private/signing.key';
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.uid !== process.getuid!() || (stat.mode & 0o077) || stat.size > 128)
    throw Error('Invalid signing key file');
  const db = new DatabaseSync('/home/sprite/speech/private/replay.sqlite');
  const server = speechAdapter(db, readFileSync(file, 'utf8').trim(), process.env.SPEECH_CONNECTOR_ID ?? '');
  server.listen(8080, '0.0.0.0');
  process.once('SIGTERM', () => server.close(() => db.close()));
}
