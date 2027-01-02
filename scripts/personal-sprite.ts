import { personalWorker } from '../server/personal-agent/dedicated-worker.js';

process.umask(0o077);
try {
  const worker = personalWorker('.', async (path, proof) => {
    const res = await fetch('https://countershot.fly.dev/internal/discovery/' + path, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(path === 'claim' ? 8000 : 90000),
      headers:{authorization:'Bearer ' + proof},
    });
    if (res.status !== 204) throw Error();
  });
  if (process.argv[2] === 'tick') await worker.tick();
  else worker.service().listen(8080,'0.0.0.0');
} catch {
  console.error('Personal check deferred.');
  process.exitCode = 1;
}
