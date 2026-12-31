import { createServer, type RequestListener } from 'node:http';
import type { DemoSettings } from './inputs.js';
import { boundedJson } from '../integrations/discovery.js';

export function demoOrigin(url: string | undefined) {
  if (
    !url ||
    !/^https:\/\/countershot-demo-[a-z0-9]+\.sprites\.app$/.test(url) ||
    new URL(url).origin !== url
  )
    throw Error('Expected the dedicated demo Sprite origin');
  return url;
}

export function visitorWindow(settings: DemoSettings, now: number) {
  // Keep credentials valid for cleanup after the final visit expires.
  const end = settings.stopAt - 30 * 60000;
  if (
    settings.folders.length !== 2 ||
    new Set(settings.folders).size !== 2 ||
    !Number.isSafeInteger(end) ||
    settings.stopAt > Date.parse('2027-02-02T08:00:00Z') ||
    settings.stopAt <= now
  )
    throw Error('Invalid demo window');
  return end;
}

export function demoListener(origin: string, app: RequestListener) {
  const host = new URL(demoOrigin(origin)).host;
  return createServer({ headersTimeout: 10000, requestTimeout: 30000 }, (req, res) => {
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (
      req.headers.host !== host ||
      req.headers.authorization ||
      !req.url?.startsWith('/') ||
      req.url.startsWith('//')
    ) {
      res.writeHead(403).end();
      return;
    }
    app(req, res);
  });
}

// No visitor cookie, registration, uploads, searches or credentials. Never follow a redirect.
export async function probeDemo(origin: string, release: string, request = fetch) {
  demoOrigin(origin);
  if (!/^[a-f0-9]{64}$/.test(release)) throw Error('Expected the independent package fingerprint');
  const signal = AbortSignal.timeout(30000);
  for (const route of ['health', 'ready']) {
    const response = await request(origin + '/' + route, { redirect: 'error', credentials: 'omit', signal });
    if (response.status !== 200 && response.status !== 503) {
      await response.body?.cancel();
      throw Error('Demo endpoint unreachable');
    }
    const status = (await boundedJson(response, 512)) as Record<string, unknown>;
    if (status.release !== release || (route === 'health' && (status.demo !== true || !response.ok)))
      throw Error('Check demo health and build');
    if (route === 'ready') {
      if (status.ready !== response.ok) throw Error('Inconsistent admission response');
      return status.ready;
    }
  }
  throw Error('Missing admission response');
}
