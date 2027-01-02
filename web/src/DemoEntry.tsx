import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './inbox.css';
import './styles.css';
import { Demo } from './Demo';
import { Landing, type VisitorAvailability } from './Entry';
import './entry.css';
import './dashboard.css';

const validStates = new Set<VisitorAvailability>(['available', 'full', 'cleaning', 'limited', 'unavailable']);
const safeLocalOrigin = (value: unknown) =>
  typeof value === 'string' && /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(value) ? value : null;

function resolveAccountOrigin(local?: string | null) {
  if (location.hostname.endsWith('.sprites.app')) return 'https://countershot.fly.dev';
  return safeLocalOrigin(local);
}

type ResumeReply = {
  active?: boolean;
  accountOrigin?: string;
};

type EntryState =
  | { mode: 'landing' }
  | { mode: 'visit'; resumeOnly: boolean; attempt: number };

async function readBoundedJson(response: Response): Promise<Record<string, unknown>> {
  const reader = response.body?.getReader();
  if (!reader) return (await response.json()) as Record<string, unknown>;
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 1024) throw Error('Unexpected status payload');
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(merged)) as Record<string, unknown>;
}

async function probeAvailability(signal: AbortSignal): Promise<{
  healthy: boolean;
  availability: VisitorAvailability;
}> {
  const hosted = location.hostname.endsWith('.sprites.app');
  const fetchOpts: RequestInit = {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
  };
  const healthRes = await fetch('/health', fetchOpts);
  if (!healthRes.ok) {
    await healthRes.body?.cancel();
    return { healthy: false, availability: 'unavailable' };
  }
  const health = await readBoundedJson(healthRes);
  const release = typeof health.release === 'string' && /^[a-f0-9]{64}$/.test(health.release)
    ? health.release
    : undefined;
  if (health.demo !== true || (hosted && !release)) return { healthy: false, availability: 'unavailable' };

  const readyRes = await fetch('/ready', fetchOpts);
  if (readyRes.status !== 200 && readyRes.status !== 503) {
    await readyRes.body?.cancel();
    return { healthy: true, availability: 'unavailable' };
  }
  const ready = await readBoundedJson(readyRes);
  if (hosted && (!release || ready.release !== release)) return { healthy: true, availability: 'unavailable' };
  if (!hosted && release && ready.release !== release) return { healthy: true, availability: 'unavailable' };

  const state = typeof ready.availability === 'string'
    ? ready.availability
    : readyRes.ok
      ? 'available'
      : 'unavailable';
  if (hosted && (ready.ready !== readyRes.ok || (state === 'available') !== readyRes.ok))
    return { healthy: true, availability: 'unavailable' };
  if (!validStates.has(state as VisitorAvailability)) return { healthy: true, availability: 'unavailable' };
  return { healthy: true, availability: state as VisitorAvailability };
}

export function EntryGate() {
  const [availability, setAvailability] = useState<VisitorAvailability>('checking');
  const [accountOrigin, setAccountOrigin] = useState<string | null>(() => resolveAccountOrigin());
  const [probeAttempt, setProbeAttempt] = useState(0);
  const [state, setState] = useState<EntryState>({ mode: 'landing' });

  useEffect(() => {
    if (state.mode !== 'landing') return;
    const controller = new AbortController();
    let retryTimer: number | undefined;
    let cancelled = false;

    async function check(first: boolean) {
      let nextAvailability: VisitorAvailability;
      let resume: ResumeReply | null = null;
      try {
        const probe = await probeAvailability(controller.signal);
        nextAvailability = probe.availability;
        if (probe.healthy && !cancelled && !controller.signal.aborted) {
          resume = await fetch('/api/demo/resume', {
            credentials: 'same-origin',
            redirect: 'error',
            cache: 'no-store',
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]),
          })
            .then(async (res) => (res.ok ? ((await readBoundedJson(res)) as ResumeReply) : null))
            .catch(() => null);
        }
      } catch {
        nextAvailability = 'unavailable';
      }
      if (cancelled || controller.signal.aborted) return;

      if (resume?.accountOrigin) {
        const resolved = resolveAccountOrigin(resume.accountOrigin);
        if (resolved) setAccountOrigin(resolved);
      }

      // Existing visits bypass capacity limits and enter directly without a second allocation.
      if (resume?.active === true) {
        setState({ mode: 'visit', resumeOnly: true, attempt: 0 });
        return;
      }

      // A suspended Sprite can briefly fail readiness on wake. Recheck only read-only endpoints once.
      if (first && nextAvailability === 'unavailable') {
        retryTimer = window.setTimeout(() => {
          if (!cancelled && !controller.signal.aborted) void check(false);
        }, 1500);
        return;
      }
      setAvailability(nextAvailability);
    }

    void check(true);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(retryTimer);
    };
  }, [probeAttempt, state.mode]);

  const startVisit = useCallback(() => {
    setState((current) => ({
      mode: 'visit',
      resumeOnly: false,
      attempt: current.mode === 'visit' ? current.attempt + 1 : 1,
    }));
  }, []);

  const retryProbe = useCallback(() => {
    setAvailability('checking');
    setProbeAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    document.title = state.mode === 'visit' ? 'Sample account | Countershot' : 'Countershot';
  }, [state.mode]);

  if (state.mode === 'visit') {
    return (
      <Demo
        key={state.attempt}
        resumeOnly={state.resumeOnly}
        initialAccountOrigin={accountOrigin}
        onRestart={startVisit}
      />
    );
  }
  return (
    <Landing signup restricted={false} setupOpen={false}
      visitor={{ availability, accountOrigin, onStart: startVisit, onRetry: retryProbe }} />
  );
}

document.title = 'Countershot';
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <EntryGate />
  </StrictMode>,
);
