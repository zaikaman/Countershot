import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { compareLandmarksBatch, loadThresholds } from '../media/compare.js';
import { check, exact, integer, limits, sha, validatePage } from './protocol.js';
import { assignment, equal, quarter, shutdown, sign, type Assignment } from './dedicated-protocol.js';

type Journal = {
  binding: Assignment;
  state: 'ready'|'paused'|'removed';
  count: number;
  last: number;
  sequence: number;
  receipt: string;
};
type Callback = (path: 'claim'|'tick', proof: string) => Promise<void>;
export function personalWorker(dir: string, callback: Callback, clock = Date.now) {
  const identity = JSON.parse(readFileSync(join(dir, 'identity.json'), 'utf8'));
  exact(identity, 'operation key expires release');
  const { operation, key, expires, release } = identity;
  check(sha(key) && sha(release) && integer(expires, 1, shutdown));
  const file = join(dir, 'journal.json');
  function load(): Journal|null {
    const j = JSON.parse(readFileSync(file, 'utf8'));
    if (j === null) return null;
    exact(j, 'binding state count last sequence receipt');
    assignment(j.binding);
    check(j.binding.operation === operation && j.binding.expires === expires && j.binding.release === release &&
      ['ready','paused','removed'].includes(j.state) && integer(j.count, 0) && integer(j.last, 0) &&
      integer(j.sequence, 0) && (j.receipt === '' || sha(j.receipt)));
    return j;
  }
  function save(j: Journal) {
    writeFileSync(file + '.tmp', JSON.stringify(j), {flush:true, mode:0o600});
    renameSync(file + '.tmp', file);
  }
  async function tick() {
    if (clock() >= expires) return;
    const j = load();
    if (j?.state === 'ready')
      await callback('tick', sign(key, 'tick', [j.binding, quarter(clock())]));
  }
  function service() {
    const thresholds = loadThresholds();
    let busy = false;
    const server = createServer(async (req, res) => {
      res.setHeader('cache-control', 'no-store');
      try {
        const route = req.url;
        check(req.method === 'POST' && (route === '/control' || route === '/compare') &&
          req.headers['content-type'] === 'application/json' && clock() < expires);
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          check(size <= limits.pageBytes);
          chunks.push(chunk);
        }
        const msg = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const proof = sign(key, route, msg);
        check(equal(req.headers['x-cs-auth'], proof));
        const {binding, until} = msg;
        assignment(binding);
        check(binding.operation === operation && binding.release === release && binding.expires === expires &&
          integer(until, clock()+1, Math.min(expires, clock()+30000)));
        const previous = load();
        check(!previous || (previous.binding.agent === binding.agent &&
          previous.binding.generation <= binding.generation));
        let result;
        if (route === '/control') {
          exact(msg, 'binding until state');
          check(['ready','paused','removed'].includes(msg.state));
          const repeat = previous?.binding.generation === binding.generation;
          if (repeat) check(previous?.state === msg.state);
          else {
            check(previous?.state !== 'removed');
            save({binding, state:msg.state, count:previous?.count ?? 0, last:previous?.last ?? 0,
              sequence:0, receipt:''});
          }
          result = msg.state;
        } else {
          exact(msg, 'binding until sequence page');
          check(!busy && previous?.state === 'ready' && previous.binding.generation === binding.generation &&
            integer(msg.sequence, previous.sequence + 1));
          validatePage(msg.page);
          busy = true;
          try {
            // A delayed signed page alone is insufficient. The current writer must
            // still hold this exact dispatch and its live library/wish guard.
            await callback('claim', sign(key,'claim',proof));
            const j = load();
            check(clock() < until && j?.state === 'ready' && j.binding.generation === binding.generation);
            result = compareLandmarksBatch({...msg.page, thresholds});
            check(clock() < until);
            save({...j, sequence:msg.sequence, count:j.count+1, last:clock(), receipt:sign(key,'receipt',[proof,result])});
          } finally { busy = false; }
        }
        res.writeHead(200, {'content-type':'application/json'}).end(JSON.stringify({
          result, receipt:sign(key,'receipt',[proof,result]),
        }));
      } catch { res.writeHead(403).end(); }
    });
    server.requestTimeout = 15000;
    server.headersTimeout = 10000;
    return server;
  }
  return {tick,service};
}
