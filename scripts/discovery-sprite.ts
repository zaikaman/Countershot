import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { compareLandmarksBatch, loadThresholds } from '../server/media/compare.js';
import { check, exact, integer, limits, sha, validatePage } from '../server/personal-agent/protocol.js';

process.umask(0o077);
const {key,expires} = JSON.parse(readFileSync('identity.json','utf8'));
check(sha(key) && integer(expires,1,Date.UTC(2027,0,17)));
const sign = (value: string) => createHmac('sha256',key).update(value).digest('hex');
const active = () => Date.now()<expires;

if (process.argv[2]==='tick') {
  if (active()) {
    const response = await fetch('https://countershot.fly.dev/internal/discovery/tick',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),
      headers:{authorization:'Bearer '+sign('wake')},
    }).catch(()=>undefined);
    if (response?.status!==204) process.exitCode=1;
  }
} else {
  const thresholds = loadThresholds();
  const journal = JSON.parse(readFileSync('journal.json','utf8'));
  exact(journal,'count last');
  check(integer(journal.count,0) && integer(journal.last,0));
  const server = createServer(async (req,res)=>{
    res.setHeader('cache-control','no-store');
    try {
      const proof = req.headers['x-cs-auth'];
      check(active() && req.method==='POST' && req.url==='/compare' && sha(proof)
        && req.headers['content-type']==='application/json');
      const chunks: Buffer[]=[];
      let length=0;
      for await (const chunk of req) {
        length+=chunk.length;
        check(length<=limits.pageBytes);
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks).toString('utf8');
      check(active() && timingSafeEqual(Buffer.from(proof),Buffer.from(sign(body))));
      const page = JSON.parse(body);
      validatePage(page);
      const result = compareLandmarksBatch({...page,thresholds});
      check(active());
      journal.count++;
      journal.last=Date.now();
      writeFileSync('journal.tmp',JSON.stringify(journal),{flush:true,mode:0o600});
      renameSync('journal.tmp','journal.json');
      res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(result));
    } catch { res.writeHead(403).end(); }
  });
  server.requestTimeout=15000;
  server.headersTimeout=10000;
  server.listen(8080,'0.0.0.0');
}
