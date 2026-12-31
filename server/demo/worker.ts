import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function workerAddress(root: string) {
  // The Sprite uses a private Unix socket. Windows rehearsals use an isolated local pipe.
  return process.platform === 'win32'
    ? '\\\\.\\pipe\\countershot-' + createHash('sha256').update(root).digest('hex')
    : path.join(root, 'worker.sock');
}

export async function visitorWorker(root: string, visitEnd: number, reconcile: () => Promise<unknown>) {
  const socket = workerAddress(root);
  const worker = createServer(async (req, res) => {
    if (
      req.method !== 'POST' ||
      req.url !== '/wake' ||
      req.headers['content-length'] !== '0' ||
      req.headers['transfer-encoding'] ||
      fs.existsSync(path.join(root, 'STOP')) ||
      Date.now() >= visitEnd
    )
      return res.writeHead(403).end();
    try {
      const receipt = await reconcile();
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(receipt));
    } catch {
      res.writeHead(503).end();
    }
  });
  // The service must already own the exclusive public listener before recovering a stale socket.
  if (process.platform !== 'win32' && fs.lstatSync(socket, { throwIfNoEntry: false })?.isSocket())
    fs.unlinkSync(socket);
  await new Promise<void>((resolve, reject) => worker.once('error', reject).listen(socket, resolve));
  try {
    if (process.platform !== 'win32') fs.chmodSync(socket, 0o600);
    return worker;
  } catch (error) {
    worker.close();
    throw error;
  }
}
