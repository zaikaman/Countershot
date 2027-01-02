import { personalClock } from './personal-inventory.js';
import { personalWorker } from '../../server/personal-agent/dedicated-worker.js';

const origin = process.argv[2]!;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error();
const worker=personalWorker('.',async(path,proof)=>{
  const response=await fetch(origin+'/internal/discovery/'+path,{method:'POST',headers:{authorization:'Bearer '+proof}});
  if(response.status!==204) throw Error();
},personalClock);
const service=worker.service();
service.listen(0,'127.0.0.1',()=>{
  const address=service.address();
  if (address && typeof address!=='string') process.send!(address.port);
});
process.on('message',()=>void worker.tick().then(()=>process.send!('ok'),()=>process.send!('denied')));
process.once('disconnect',()=>service.close());
