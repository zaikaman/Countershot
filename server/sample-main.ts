import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { createServer } from 'node:http';
import { closeDefaultAnalysisWorkerPool } from './media/analysis-worker.js';
import express from 'express';
import { validateSampleConfig, isInsideOrEqual } from './config.js';
import { Visitors } from './store/sample.js';
import { readFixtures } from './store/fixtures.js';
import { errorHandler, noStoreHeaders } from './http/middleware.js';
import { mountSample } from './http/sample.js';

export async function startSample(env: NodeJS.ProcessEnv, clock = Date.now, testPort?: number) {
  const config = validateSampleConfig(env);
  if (
    Object.keys(env).some(
      (key) =>
        env[key] &&
        /^(?:COUNTERSHOT_(?:PEER_|BOX_|PINECONE_|SVC_|AI_)|BOX_|PINECONE_|OPENAI_API_KEY)/i.test(key),
    )
  )
    throw Error('Private settings in sample environment');
  const web = path.resolve('dist/web-sample'),
    root = config.workRoot ?? path.join(os.tmpdir(), 'countershot-sample');
  if (isInsideOrEqual(root, process.cwd()) || isInsideOrEqual(process.cwd(), root))
    throw Error('Separate sample work root required');
  const descriptor = JSON.parse(fs.readFileSync(path.join(web, 'version.json'), 'utf8'));
  const bundled = path.join(path.dirname(fileURLToPath(import.meta.url)), 'release.json');
  if (fs.existsSync(bundled) && JSON.stringify(descriptor) !== fs.readFileSync(bundled, 'utf8'))
    throw Error('Rebuild the sample client and server together');
  if (
    !descriptor.buildId ||
    !descriptor.artifact ||
    (env.COUNTERSHOT_BUILD_ID && descriptor.buildId !== env.COUNTERSHOT_BUILD_ID)
  )
    throw Error('Sample release mismatch');
  const external = config.allowedOrigin?.startsWith('https://');
  if (
    config.allowedOrigin &&
    !external &&
    !['localhost', '127.0.0.1'].includes(new URL(config.allowedOrigin).hostname)
  )
    throw Error('HTTPS required');
  const fixtures = await readFixtures(path.resolve('fixtures/cleared'), config.limits);
  const visitors = new Visitors(root, fixtures, config.limits, clock);
  await visitors.sweep();
  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');
  const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, app);
  server.maxConnections = 64;
  let origin = '';
  app.use(noStoreHeaders);
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    if (req.path === '/sample/api/health' && req.method === 'GET') {
      res.json({ role: 'sample', status: 'ok', buildId: descriptor.buildId });
      return;
    }
    if (
      !origin ||
      req.headers.host !== new URL(origin).host ||
      (req.headers.origin && req.headers.origin !== origin) ||
      (req.headers['sec-fetch-site'] === 'cross-site' && req.path.startsWith('/sample/api/')) ||
      (!['GET', 'HEAD'].includes(req.method) && req.headers.origin !== origin)
    ) {
      res.status(403).end();
      return;
    }
    next();
  });
  app.get('/', (_req, res) => res.redirect('/sample/'));
  mountSample(app, visitors, config.limits, !!external);
  app.use(
    '/sample',
    express.static(web, {
      cacheControl: false,
      etag: false,
      lastModified: false,
      index: false,
      redirect: false,
    }),
  );
  app.get(/^\/sample(?:\/[a-z0-9_-]*)*$/i, (_req, res) =>
    res.sendFile(path.join(web, 'index.html'), { cacheControl: false, lastModified: false }),
  );
  app.use((_req, res) => res.status(404).end());
  app.use(errorHandler);
  await new Promise<void>((resolve, reject) =>
    server
      .once('error', reject)
      .listen(
        testPort ?? config.port,
        external || env.COUNTERSHOT_SAMPLE_BIND === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1',
        resolve,
      ),
  );
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw Error('Sample did not bind');
  origin = config.allowedOrigin ?? 'http://127.0.0.1:' + addr.port;
  const sweep = () => visitors.sweep();
  const timer = setInterval(() => void sweep().catch(() => console.error('Sample cleanup pending')), 30000);
  return {
    origin,
    sweep,
    async close() {
      clearInterval(timer);
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await visitors.close();
    },
  };
}
if (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = await startSample(process.env);
  console.log('Sample ready at ' + app.origin + '/sample/');
  const shutdown = () => void app.close().finally(closeDefaultAnalysisWorkerPool);
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
