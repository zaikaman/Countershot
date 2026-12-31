import path from 'node:path';
import type { Response } from 'express';
import { startLocalCluster, type LocalCluster } from './local-cluster.js';
import { ApiError } from './http/errors.js';
import type { ModelSetup } from './agent/model.js';

type Entry = {
  cluster: Promise<LocalCluster>;
  count: number;
  touched: number;
  stopping?: Promise<void>;
};

// Each friendship has three SQLite stores and private loopback peers. Do not leave
// every peer online for the lifetime of a public installation.
export function workspacePool(root: string, origin: string, cookieName: string, model?:ModelSetup) {
  const entries = new Map<string, Entry>();
  const close = (id: string, entry: Entry) => {
    entry.stopping ??= entry.cluster.then((c) => c.stop()).finally(() => entries.delete(id));
    return entry.stopping;
  };
  const sweep = setInterval(() => {
    for (const [id, e] of entries)
      if (!e.count && Date.now() - e.touched > 120000)
        void close(id, e).catch(() => console.error('Failed to close an idle workspace.'));
  }, 30000);
  sweep.unref();
  async function acquire(id: string): Promise<{ cluster: LocalCluster; release: () => void }> {
    let e = entries.get(id);
    if (e?.stopping) {
      await e.stopping;
      return acquire(id);
    }
    if (!e) {
      if (entries.size >= 32) {
        const idle = [...entries]
          .filter(([, item]) => !item.count)
          .sort((a, b) => a[1].touched - b[1].touched)[0];
        if (!idle)
          throw new ApiError('service_unavailable', 'All video workers are busy.', 'Try again shortly.');
        await close(...idle);
        return acquire(id);
      }
      const cluster = startLocalCluster({
        dataRoot: path.join(root, id),
        origin,
        workspace: id,
        cookieName,
        ...(model ? {model} : {}),
      }).catch((err) => {
        entries.delete(id);
        throw err;
      });
      e = { cluster, count: 0, touched: Date.now() };
      entries.set(id, e);
    }
    const entry = e;
    entry.count++;
    return {
      cluster: await entry.cluster,
      release() {
        entry.count--;
        entry.touched = Date.now();
      },
    };
  }
  return {
    acquire,
    async open(id: string, res: Response) {
      const { cluster, release } = await acquire(id);
      if (res.destroyed) {
        release();
        throw new Error('Connection closed');
      }
      res.once('close', release);
      return cluster;
    },
    async stop() {
      clearInterval(sweep);
      await Promise.all([...entries].map(([id, entry]) => close(id, entry)));
    },
  };
}
