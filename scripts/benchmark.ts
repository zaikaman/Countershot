import { startClock } from './benchmark-clock.mjs';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import { sha, valid, validateCollection, type Target, type Check } from './benchmark-proof.js';

type Trial = { source: string; startMs: number; selectedMs: number; endMs: number; expected: Target };
type Workload = {
  buildId: string;
  collection: string[];
  warmup: Trial;
  trials: Trial[];
  provider: string;
  origin: string;
  org: string;
};
type Timing = {
  elapsedMs: number;
  planningMs: number;
  renderMs: number;
  retrievalMs: number;
  comparisonMs: number;
  reviewMs: number | null;
};
type Result = Timing & { correct: boolean; observed: 'miss' | 'review' | 'failed' };
type Proof = {
  scope: string;
  correct?: boolean;
  retrievalMs: number;
  comparisonMs: number;
  reviewMs: number | null;
};
const finite = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const ownerHeaders = (token?: string): Record<string, string> =>
  token ? { authorization: 'Bearer ' + token } : {};

export function validateWorkload(input: Workload) {
  const { buildId, collection, origin, org, provider, trials, warmup } = input;
  validateCollection(collection);
  const url = new URL(origin);
  valid(
    url.origin === origin &&
      /^https:\/\/countershot-a-[a-z0-9]+\.sprites\.app$/.test(origin) &&
      /^[\w.-]{1,100}$/.test(provider) &&
      /^[\w.-]{1,100}$/.test(buildId) &&
      /^[a-z0-9-]{1,100}$/.test(org),
  );
  valid(Array.isArray(trials) && trials.length === 100);
  for (const [i, t] of [...trials, warmup].entries()) {
    valid(
      t &&
        /^[0-9a-f]{64}$/.test(t.source) &&
        !collection.includes(t.source) &&
        [t.startMs, t.endMs, t.selectedMs].every(Number.isSafeInteger) &&
        t.startMs >= 0 &&
        t.endMs - t.startMs === 8000 &&
        t.startMs <= t.selectedMs &&
        t.selectedMs < t.endMs,
    );
    valid(i === 100 || (t.expected === null) === (i % 2 === 1));
    if (t.expected !== null)
      valid(
        collection.includes(t.expected.sha256) &&
          Number.isSafeInteger(t.expected.instantMs) &&
          t.expected.instantMs >= 0 &&
          t.expected.instantMs < 40000,
      );
  }
  return input;
}

export function score(results: Result[]) {
  valid(results.length <= 100);
  const raw = Array.from({ length: 100 }, (_, i) => {
    const r = results[i],
      expected = i % 2 === 0 ? 'review' : 'miss';
    const success =
      !!r &&
      r.correct === true &&
      r.observed === expected &&
      finite(r.elapsedMs) &&
      r.elapsedMs > 0 &&
      finite(r.planningMs) &&
      finite(r.renderMs) &&
      finite(r.retrievalMs) &&
      r.retrievalMs > 0 &&
      finite(r.comparisonMs) &&
      (expected === 'review' ? finite(r.reviewMs) : r.reviewMs === null);
    return { trial: i + 1, expected, ...r, latencyMs: success ? r!.elapsedMs : 'infinite' };
  });
  const sorted = raw.map((r) => Number(r.latencyMs) || Infinity).sort((a, b) => a - b);
  const under3000 = sorted.filter((t) => t < 3000).length;
  return {
    passed: results.length === 100 && under3000 >= 95,
    under3000,
    completed: results.length,
    p50Ms: sorted[49] === Infinity ? 'infinite' : sorted[49],
    p95Ms: sorted[94] === Infinity ? 'infinite' : sorted[94],
    raw,
  };
}

type Paint = { elapsedMs: number; renderMs: number; observed: Result['observed'] };

export async function clickToResult(page: Page, marker: string) {
  const button = page.getByRole('button', { name: 'Find another view', exact: true });
  await button.evaluate(startClock, marker);
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/wishes',
      { timeout: 61000 },
    ),
    button.click(),
  ]);
  valid(response.status() === 201);
  const op = await response.request().headerValue('idempotency-key');
  const ms = (await response.headerValue('server-timing'))?.match(/planning;dur=([\d.]+)/)?.[1];
  const wish = await response.json();
  valid(op && wish.confirmedQuestion === marker && /^wish-[a-f0-9-]{36}$/.test(wish.wishId));
  const paint = (await (
    await page.waitForFunction('window.measurement', undefined, { timeout: 61000 })
  ).jsonValue()) as Paint;
  valid(paint);
  return { op, wish, paint, planningMs: Number(ms) };
}

function audit(w: Workload, trial?: Check['trial']): Proof {
  const root = '/home/sprite/countershot/';
  const output = execFileSync(
    'flyctl',
    [
      'sprites',
      'exec',
      '--no-port-forward',
      '--stdin',
      '-o',
      w.org,
      '-s',
      'countershot-b',
      '--',
      root + 'bin/node',
      '--env-file=/home/sprite/private/role.env',
      root + 'dist/scripts/inspect.js',
      'benchmark',
    ],
    {
      input: JSON.stringify({ buildId: w.buildId, collection: w.collection, trial }),
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      env: Object.fromEntries(
        Object.entries(process.env).filter(([key]) => !/^(COUNTERSHOT_|AI_|BOX_|PINECONE_)/i.test(key)),
      ),
      timeout: 30000,
      windowsHide: true,
    },
  );
  const proof = JSON.parse(output);
  valid(/^[a-f0-9]{64}$/.test(proof.scope));
  return proof;
}

export async function submitTrial(
  page: Page,
  w: Pick<Workload, 'origin' | 'buildId' | 'provider'>,
  t: Trial,
  token?: string,
) {
  const read = async (route: string) => {
    const r = await page.request.get(w.origin + route, { maxRedirects: 0, headers: ownerHeaders(token) });
    valid(r.ok());
    return r.json();
  };
  const health = await read('/health');
  valid(health.role === 'a' && health.status === 'ok' && health.buildId === w.buildId);
  valid((await read('/api/wishes')).items.every((v: { state: string }) => v.state === 'closed'));
  const recordings: { versionId: string; sha256: string; perspectiveLabel: string }[] = (
    await read('/api/recordings')
  ).items;
  const source = recordings.find((r) => r.sha256 === t.source);
  valid(source && recordings.filter((r) => r.perspectiveLabel === source.perspectiveLabel).length === 1);
  const marker = 'Trial ' + randomUUID();
  const select = page.locator('.cs-recording-select').filter({
    has: page.locator('.cs-recording-title > span').filter({
      hasText: new RegExp(
        '^' + source.perspectiveLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=\\d+[.]\\d s)',
      ),
    }),
  });
  if ((await select.getAttribute('aria-pressed')) !== 'true') await select.click();
  for (const [name, value] of [
    ['start', t.startMs],
    ['end', t.endMs],
    ['instant', t.selectedMs],
  ] as const)
    await page.locator('#cs-req-' + name).fill(String(value / 1000));
  await page.locator('#cs-req-question').fill(marker);
  const consent = page.getByLabel(/Allow a third-party AI service to choose where to start\./);
  valid(!(await consent.isChecked()));
  await consent.check();
  const { op, wish, paint, planningMs } = await clickToResult(page, marker);
  const item = page.locator('.cs-wish-item').filter({ hasText: marker });
  const retire = async () => {
    await item.getByRole('button', { name: /^(Cancel request|Finish here)$/ }).click();
    await item
      .locator('.cs-wish-state')
      .filter({ hasText: /^Closed$/ })
      .waitFor();
  };
  return { op, wish, paint, planningMs, source, retire };
}

async function runTrial(page: Page, w: Workload, t: Trial, ids: Set<string>, scope: string, token: string) {
  const { op, wish, paint, planningMs, source, retire } = await submitTrial(page, w, t, token);
  try {
    valid(
      !ids.has(op) &&
        !ids.has(wish.wishId) &&
        wish.sourceVersionId === source.versionId &&
        wish.startMs === t.startMs &&
        wish.endMs === t.endMs &&
        wish.selectedMs === t.selectedMs &&
        !wish.billingUnknown &&
        ['lead', 'whole', 'follow'].includes(wish.strategy) &&
        finite(planningMs),
    );
    ids.add(op);
    ids.add(wish.wishId);
    if (paint.observed === 'failed')
      return {
        ...paint,
        operation: sha(op),
        planningMs,
        correct: false,
        retrievalMs: 0,
        comparisonMs: 0,
        reviewMs: null,
      };
    const proof = audit(w, { wish: wish.wishId, attempts: wish.attemptsUsed, expected: t.expected });
    valid(scope === proof.scope);
    return {
      ...paint,
      operation: sha(op),
      planningMs,
      retrievalMs: proof.retrievalMs,
      comparisonMs: proof.comparisonMs,
      reviewMs: proof.reviewMs,
      correct:
        proof.correct === true &&
        wish.state === paint.observed &&
        wish.canSave === (paint.observed === 'miss'),
    };
  } finally {
    await retire();
    valid(audit(w).scope === scope);
  }
}

export async function useOwnerProxy(page: Page, origin: string, token: string) {
  // The proxy grant stays in the operator process. Never forward it to a redirect.
  await page.route('**/*', async (route) => {
    if (new URL(route.request().url()).origin !== origin) {
      await route.abort().catch(() => {});
      return;
    }
    const response = await route.fetch({
      headers: { ...route.request().headers(), ...ownerHeaders(token) },
      maxRedirects: 0,
      timeout: 60000,
    });
    try {
      await route.fulfill({ response });
    } catch {
      // Page/context closed while request was in flight.
    } finally {
      await response.dispose().catch(() => {});
    }
  });
}

export async function drainOwnerProxy(page: Page) {
  // Keep blocking any fresh traffic while pending response disposals finish.
  await page.context().route('**/*', (route) => route.abort().catch(() => {}));
  await page.unrouteAll({ behavior: 'wait' }).catch(() => {});
  await page.context().unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {});
}

async function main() {
  const [mode, file, freeze, ...extra] = process.argv.slice(2);
  valid(file && path.isAbsolute(file) && !extra.length && (mode === '--check' || mode === '--run'));
  const raw = fs.readFileSync(fs.realpathSync(file));
  const relative = path.relative(fs.realpathSync(process.cwd()), fs.realpathSync(file));
  valid((relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) && freeze === sha(raw));
  const w = validateWorkload(JSON.parse(raw.toString('utf8')));
  if (mode === '--check') return console.log('Workload verified offline. No provider calls.');
  const env = process.env;
  const token = env.COUNTERSHOT_BENCHMARK_OWNER_PROXY;
  const cents = Number(env.COUNTERSHOT_BENCHMARK_REMAINING_CENTS);
  valid(
    token &&
      /^fm2_[a-zA-Z0-9_+./=-]{30,}$/.test(token) &&
      env.COUNTERSHOT_BENCHMARK_APPROVAL === freeze &&
      env.COUNTERSHOT_BENCHMARK_ORIGIN === w.origin &&
      Number.isSafeInteger(cents) &&
      cents >= 101 &&
      env.COUNTERSHOT_BENCHMARK_USERNAME &&
      env.COUNTERSHOT_BENCHMARK_PASSWORD,
  );
  const dir = path.resolve('dist', 'benchmark', randomUUID());
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  console.log('Recording redacted results in ' + dir);
  const results: Result[] = [];
  const ids = new Set<string>();
  const cold: { healthMs?: number; signInMs?: number; scopeMs?: number } = {};
  let warmup: Result | undefined;
  let complete = false;
  const record = () => {
    const report = score(results);
    fs.writeFileSync(
      path.join(dir, 'results.json'),
      JSON.stringify(
        { buildId: w.buildId, freeze, cold, warmup, ...report, passed: complete && report.passed },
        null,
        2,
      ),
      { mode: 0o600 },
    );
  };
  record();
  const cleanEnv = Object.fromEntries(
    Object.entries(env).filter(
      ([name]) => !/^(COUNTERSHOT_|FLY_|SPRITE|AI_|BOX_|PINECONE_)|TOKEN|PASSWORD|SECRET|API_KEY/i.test(name),
    ),
  );
  const browser = await chromium.launch({ channel: 'chrome', env: cleanEnv });
  let page: Page | undefined;
  try {
    page = await browser.newPage({ serviceWorkers: 'block' });
    page.setDefaultTimeout(15000);
    await useOwnerProxy(page, w.origin, token);
    const start = performance.now();
    const health = await page.request.get(w.origin + '/health', {
      maxRedirects: 0,
      timeout: 60000,
      headers: ownerHeaders(token),
    });
    const info = await health.json();
    valid(health.ok() && info.status === 'ok' && info.role === 'a' && info.buildId === w.buildId);
    cold.healthMs = performance.now() - start;
    const signIn = performance.now();
    await page.goto(w.origin);
    await page.getByLabel(/username/i).fill(env.COUNTERSHOT_BENCHMARK_USERNAME);
    await page.getByLabel(/password/i).fill(env.COUNTERSHOT_BENCHMARK_PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.locator('.cs-recording-select').first().waitFor();
    cold.signInMs = performance.now() - signIn;
    const verify = performance.now();
    const { scope } = audit(w);
    cold.scopeMs = performance.now() - verify;
    warmup = await runTrial(page, w, w.warmup, ids, scope, token);
    valid(warmup.correct);
    record();
    for (const t of w.trials) {
      results.push(await runTrial(page, w, t, ids, scope, token));
      record();
    }
    complete = ids.size === 202;
    valid(complete && score(results).passed);
  } finally {
    try {
      record();
      if (page && !page.isClosed()) await drainOwnerProxy(page);
    } finally {
      await browser.close();
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch {
    console.error(
      'Benchmark failed. Check the private workload, authorization, environment and latest redacted results.',
    );
    process.exitCode = 1;
  }
}
