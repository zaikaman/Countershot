// Install on the independent scheduler host. Never run inside the account Machine.
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const target = 'https://countershot.fly.dev';
export async function wake(origin = target) {
  const token = process.env.COUNTERSHOT_WAKE_TOKEN;
  const stop = Number(process.env.COUNTERSHOT_WAKE_STOP);
  if (
    !/^[a-zA-Z0-9_-]{43,128}$/.test(token ?? '') ||
    !Number.isSafeInteger(stop) ||
    (origin !== target && !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(origin))
  )
    throw Error('Invalid wake configuration');
  const started = Date.now();
  const deadline = Math.min(started + 165000, stop);
  const body = JSON.stringify({ runId: randomUUID(), limit: 12 });
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await delay(2000 * attempt);
    if (Date.now() + 125000 >= deadline) break;
    let response;
    try {
      response = await fetch(origin + '/internal/reconcile', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(deadline - Date.now()),
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body,
      });
      if (response.ok) {
        const r = await response.json();
        const keys = ['started', 'finished', 'completed', 'deferred', 'retired', 'recovered'];
        if (
          r.trigger !== 'scheduled' ||
          !keys.every((k) => Number.isSafeInteger(r[k]) && r[k] >= 0) ||
          (r.nextDue !== null && !Number.isSafeInteger(r.nextDue)) ||
          r.finished < r.started ||
          r.completed + r.deferred + r.retired > 12
        )
          throw Error('Invalid receipt');
        return {
          trigger: r.trigger,
          ...Object.fromEntries(keys.map((k) => [k, r[k]])),
          nextDue: r.nextDue,
          elapsedMs: Date.now() - started,
          attempts: attempt + 1,
        };
      }
      await response.body?.cancel();
    } catch {
      continue;
    }
    if (![429, 502, 503, 504].includes(response.status)) break;
  }
  throw Error('Wake not confirmed');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 2) throw Error();
    const receipt = await wake();
    console.log(JSON.stringify(receipt));
    if (receipt.deferred) process.exitCode = 2;
  } catch {
    console.error('Account wake unconfirmed. Check schedule, service and grants.');
    process.exitCode = 1;
  }
}
