// Independent clock, no reference to account code, browser state or volume.
import process from 'node:process';
import console from 'node:console';
import { setTimeout as delay } from 'node:timers/promises';
import { wake } from '../../infra/workspace-schedule.mjs';
const [origin, wait] = process.argv.slice(2);
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error();
await delay(Number(wait));
console.log(JSON.stringify(await wake(origin)));
