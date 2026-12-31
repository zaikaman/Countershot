import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:https';
import { startPrivateDemo } from '../dist/server/demo/service.js';
import { closeDefaultAnalysisWorkerPool } from '../dist/server/media/analysis-worker.js';
import { createWorkspaces } from '../dist/server/workspaces.js';

export async function session(settings, planner, log, accounts = false) {
  const host = '127.0.0.1:4397';
  const home = path.join(os.homedir(), '.countershot-demo');
  const root = path.join(home, 'agent-visit');
  const stop = path.join(home, 'stop-agent-visit');
  if (fs.existsSync(stop)) throw Error('Stopped');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'planner-tls-'));
  let tls;
  try {
    execFileSync(
      'openssl',
      [
        'req',
        '-newkey',
        'rsa:2048',
        '-x509',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
        '-addext',
        'subjectAltName=IP:127.0.0.1',
        '-keyout',
        'key',
        '-out',
        'cert',
      ],
      { cwd: tmp, stdio: 'ignore' },
    );
    tls = { key: fs.readFileSync(path.join(tmp, 'key')), cert: fs.readFileSync(path.join(tmp, 'cert')) };
  } finally {
    fs.rmSync(tmp, { recursive: true });
  }
  const trial = accounts ? fs.mkdtempSync(path.join(home, 'account-trial-')) : undefined;
  const service = trial
    ? createWorkspaces(trial, 'https://' + host, { publicRegistration: true }, undefined, undefined, planner.setup)
    : await startPrivateDemo(root, 'https://' + host, settings, undefined, planner);
  const server = createServer(tls, (req, res) => {
    if (req.headers.host !== host) return res.writeHead(403).end();
    service.app(req, res);
  });
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(4397, '127.0.0.1', resolve));
    log('ready');
    await new Promise((resolve) => {
      const end = Date.now() + 540000;
      const timer = setInterval(() => {
        if (Date.now() >= end || fs.existsSync(stop)) {
          clearInterval(timer);
          resolve();
        }
      }, 1000);
    });
    await new Promise((resolve) => server.close(resolve));
    if (!trial) {
      for (const visit of service.slots.active()) service.slots.retire(visit);
      await service.tick();
      if (service.slots.counts().some((r) => r.status !== 'free')) throw Error('Visit cleanup incomplete');
    }
  } finally {
    await service.stop().finally(closeDefaultAnalysisWorkerPool);
    if (
      trial &&
      path.dirname(trial) === home &&
      fs.realpathSync(trial) === trial &&
      path.basename(trial).startsWith('account-trial-')
    )
      fs.rmSync(trial, { recursive: true });
  }
  log('retired');
}
