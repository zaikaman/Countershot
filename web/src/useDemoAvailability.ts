import { useEffect, useState } from 'react';

export function useDemoAvailability(demoOrigin: string | undefined) {
  const [accountAvailability, setAvailability] = useState(demoOrigin ? 'checking' : 'offline');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!demoOrigin) return;
    const controller = new AbortController();
    let wake: number | undefined;
    async function probe(first: boolean) {
      try {
        const res = await fetch('/demo-status', {
          credentials: 'omit', redirect: 'error',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]),
        });
        if (!res.ok) throw Error();
        const data = await res.json();
        if (controller.signal.aborted) return;
        // A suspended visitor can briefly fail readiness. Recheck only the
        // public probe, never an admission, upload or planning request.
        if (first && data.availability === 'unavailable') {
          wake = window.setTimeout(() => void probe(false), 1500);
        } else setAvailability(data.availability);
      } catch {
        if (!controller.signal.aborted) setAvailability('unavailable');
      }
    }
    void probe(true);
    return () => {
      controller.abort();
      window.clearTimeout(wake);
    };
  }, [attempt, demoOrigin]);
  function checkAgain() {
    setAvailability('checking');
    retry(attempt + 1);
  }
  return { accountAvailability, checkAgain };
}
