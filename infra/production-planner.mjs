// Fly's authenticated HTTP service receives only a bounded categorical request.
// The upstream credential is injected by the custom connector outside the Sprite.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { meteredPlanner } from '../dist/server/agent/budget.js';
import { hostedModel as model, hostedProvider as provider } from '../dist/server/agent/hosted.js';
import { safeSignals } from '../dist/server/agent/planner.js';
import { boundedJson, safeGateway } from '../dist/server/integrations/discovery.js';

process.umask(0o077);
if (process.env.AI_API_KEY) throw Error('Unexpected provider credential');
const state = path.join(os.homedir(), '.countershot-planning');
fs.mkdirSync(state, { mode: 0o700, recursive: true });
async function discover() {
  const list = await fetch('http://sprite.internal/v1/gateway/list', {
    redirect: 'error',
    signal: AbortSignal.timeout(3500),
  });
  if (!list.ok) throw Error('Connector list unavailable');
  const { connections } = await boundedJson(list);
  const c = connections[0],
    policy = c?.access_policy;
  if (
    connections.length !== 1 ||
    c?.provider !== 'custom_api' ||
    c.provider_account_id !== 'countershot-production-planning' ||
    c.upstream_host !== 'cheapkeyai.shop' ||
    c.base_api_url !== 'https://cheapkeyai.shop' ||
    c.provider_info?.base_api_url !== c.base_api_url ||
    c.provider_info.auth_method !== 'header' ||
    c.provider_info.auth_header_prefix !== 'Bearer' ||
    !safeGateway(c.gateway_base_url) ||
    !c.gateway_base_url.includes('/gateway/custom_api/') ||
    !policy ||
    policy.allow_all ||
    policy.name_prefix !== 'countershot-planner' ||
    policy.sprite_labels?.length !== 2 ||
    !policy.sprite_labels.includes('role:planning') ||
    !policy.sprite_labels.includes('planner:countershot-planner')
  )
    throw Error('Planning connection mismatch');
  return c.gateway_base_url;
}
const base = await discover();
async function endpoint() {
  if ((await discover()) !== base) throw Error('Connection changed');
  return base + '/v1/chat/completions';
}
// USD 1 lifetime allowance. Charge a full cent against it for every attempt,
// including failed requests, with no automatic reset on restart or month change.
const planner = meteredPlanner(
  path.join(state, 'usage.sqlite'),
  { mode: 'gateway', provider, model, endpoint },
  100,
  undefined,
  4,
);
let busy = 0;
const server = createServer({ maxHeaderSize: 8192, requestTimeout: 5000 }, async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  const send = (status, extra = {}) =>
    res.writeHead(status).end(JSON.stringify(status === 200 ? { provider, model, ...extra } : {}));
  if (req.method === 'GET' && req.url === '/ready') {
    try {
      await endpoint();
      const { free, uncertain } = planner.capacity();
      if (!free || uncertain) return send(503);
      return send(200);
    } catch {
      return send(503);
    }
  }
  if (req.method !== 'POST' || req.url !== '/plan' || req.headers['content-type'] !== 'application/json')
    return send(400);
  if (busy >= 4) return send(429);
  busy++;
  try {
    let data;
    try {
      let size = 0;
      const parts = [];
      for await (const part of req) {
        size += part.length;
        if (size > 256) return send(413);
        parts.push(part);
      }
      data = safeSignals(JSON.parse(Buffer.concat(parts).toString('utf8')));
    } catch {
      return send(400);
    }
    const action = await planner.setup.relay(data, AbortSignal.timeout(10500));
    send(200, { action });
  } catch {
    send(503);
  } finally {
    busy--;
  }
});
server.listen(8080, '0.0.0.0');
process.once('SIGTERM', () => server.close(() => void planner.close()));
