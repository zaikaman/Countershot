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

export function validDemoWindow(settings: DemoSettings, now: number) {
  if (settings.manualShutdown !== undefined)
    return settings.manualShutdown === true &&
      settings.folders.length === 5 && settings.stopAt === Number.MAX_SAFE_INTEGER;
  return Number.isSafeInteger(settings.stopAt) && settings.stopAt > now &&
    settings.stopAt <= Date.parse('2027-02-02T08:00:00Z');
}

export function visitorWindow(settings: DemoSettings, now: number) {
  // Keep credentials valid for cleanup after the final visit expires.
  const end = settings.stopAt - 30 * 60000;
  if (
    ![2, 5].includes(settings.folders.length) ||
    new Set(settings.folders).size !== settings.folders.length ||
    !validDemoWindow(settings, now)
  )
    throw Error('Invalid demo window');
  return settings.manualShutdown ? settings.stopAt : end;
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
  return (await visitorAvailability(origin, release, request, 30000)) === 'available';
}

export async function visitorAvailability(origin: string, expected?: string, request = fetch, timeout = 5000) {
  const local = /^http:\/\/localhost:[1-9]\d{0,4}$/.test(origin);
  if (!local) demoOrigin(origin);
  const signal = AbortSignal.timeout(timeout);
  let release = expected;
  for (const route of ['health', 'ready']) {
    const response = await request(origin + '/' + route, { redirect: 'error', credentials: 'omit', signal });
    if (response.status !== 200 && response.status !== 503) {
      await response.body?.cancel();
      throw Error('Demo endpoint unreachable');
    }
    const status = (await boundedJson(response, 512)) as Record<string, unknown>;
    if (!local && route === 'health' && !release && typeof status.release === 'string' &&
        /^[a-f0-9]{64}$/.test(status.release)) release = status.release;
    if ((!local && !release) || status.release !== release || (route === 'health' && (status.demo !== true || !response.ok)))
      throw Error('Check demo health and build');
    if (route === 'ready') {
      const state = status.availability ?? (response.ok ? 'available' : 'unavailable');
      if (status.ready !== response.ok || (!local && (state === 'available') !== response.ok))
        throw Error('Inconsistent admission response');
      if (state === 'available' || state === 'full' || state === 'limited' ||
          state === 'cleaning' || state === 'unavailable') return state;
      throw Error('Unknown admission state');
    }
  }
  throw Error('Missing admission response');
}
