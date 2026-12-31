// Operator-only, one-off login through the admin tunnel. No credentials in argv or logs.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const origin = 'http://127.0.0.1:4398';
const callback = origin + '/box/callback';
const home = path.join(os.homedir(), '.countershot-demo');
const tokenPath = path.join(home, 'cleanup-oauth.json');
const stop = Date.now() + 600000;
const state = randomBytes(32).toString('hex');
const nonce = randomBytes(32).toString('hex');
let credentials;
let exchanged = false;
function check(ok) {
  if (!ok) throw Error('Authorization unavailable');
}
const configuration = JSON.parse(fs.readFileSync(path.join(home, 'providers.json'), 'utf8'));
const found = JSON.parse(execFileSync('sprite-env', ['connectors', 'find', 'box'], { encoding: 'utf8' }));
check(
  found.match === 'connected' &&
    found.connector.gateway_base_url === configuration.boxGateway &&
    /^http:\/\/sprite\.internal\/v1\/gateway\/box\/[\w-]+$/.test(configuration.boxGateway) &&
    configuration.stopAt > Date.now() &&
    configuration.stopAt <= Date.parse('2027-02-02T08:00:00Z') &&
    !fs.existsSync(tokenPath) &&
    fs.lstatSync(home).isDirectory(),
);
process.umask(0o077);
async function request(url, init = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20000), redirect: 'error' });
  if (!res.ok) {
    console.log('Box response', res.status);
    throw Error('Denied');
  }
  return res.json();
}
// Only an operator can pin additional empty folders retained from previous trials.
const expected = [...configuration.folders];
if (process.argv[2] === '--inventory') {
  const file = path.join(home, 'retained-folders.json');
  const stat = fs.lstatSync(file);
  check(stat.isFile() && stat.uid === process.getuid() && !(stat.mode & 0o077) && stat.nlink === 1);
  const retained = JSON.parse(fs.readFileSync(file, 'utf8'));
  check(
    retained.account === configuration.account &&
      Array.isArray(retained.folders) &&
      [2, 4].includes(retained.folders.length),
  );
  expected.push(...retained.folders);
}
check(expected.every((id) => typeof id === 'string' && /^[1-9]\d+$/.test(id)) && new Set(expected).size === expected.length);
async function verifyInventory(base, headers) {
  const listing = await request(base + '/2.0/folders/0/items?fields=id,type&limit=100', { headers });
  check(
    listing.total_count === expected.length &&
    listing.entries.length === expected.length &&
    expected.every((id) => listing.entries.some((entry) => entry.type === 'folder' && entry.id === id)),
  );
  for (const id of expected) {
    const items = await request(base + '/2.0/folders/' + id + '/items?fields=id&limit=1', { headers });
    check(items.total_count === 0 && items.entries.length === 0);
  }
}
check((await request(configuration.boxGateway + '/2.0/users/me?fields=id')).id === configuration.account);
await verifyInventory(configuration.boxGateway);
const server = createServer(async (req, res) => {
  let pendingAccess;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://account.box.com https://app.box.com",
  );
  try {
    check(req.headers.host === origin.slice(7) && Date.now() < stop);
    const url = new URL(req.url, origin);
    const redirect = (to) => res.writeHead(303, { Location: to }).end();
    if (req.method === 'GET' && req.url === '/' && !credentials && !exchanged) {
      // The form needs its Origin on same-origin POST. Never send it on to Box.
      res.setHeader('Referrer-Policy', 'same-origin');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(
        '<title>Private cleanup configuration</title><h1>Countershot Private Demo Cleanup</h1><p>One-time setup on countershot-demo. Use only the new app on the empty demo account.</p><form method="post" action="/begin" autocomplete="off"><input type="hidden" name="nonce" value="' +
          nonce +
          '"><label>Demo client ID <input required name="id" autocomplete="off"></label><label>Demo app secret <input required type="password" autocomplete="off" name="secret"></label><button>Continue to Box</button></form>',
      );
    }
    if (req.method === 'POST' && req.url === '/begin') {
      check(
        !credentials &&
          !exchanged &&
          req.headers.origin === origin &&
          req.headers['content-type'] === 'application/x-www-form-urlencoded',
      );
      let body = '';
      for await (const data of req) {
        body += data;
        check(body.length < 1024);
      }
      const form = new URLSearchParams(body);
      const client_id = form.get('id'),
        client_secret = form.get('secret');
      check(
        form.get('nonce') === nonce &&
          /^[\w-]{16,128}$/.test(client_id) &&
          /^[\w-]{16,128}$/.test(client_secret),
      );
      credentials = { client_id, client_secret };
      return redirect(
        'https://account.box.com/api/oauth2/authorize?' +
          new URLSearchParams({
            response_type: 'code',
            client_id,
            state,
            redirect_uri: callback,
            scope: 'root_readwrite',
          }),
      );
    }
    if (req.method === 'GET' && url.pathname === '/box/callback') {
      check(credentials && !exchanged && url.searchParams.get('state') === state);
      const code = url.searchParams.get('code');
      check(code && code.length <= 512);
      exchanged = true;
      const auth = await request('https://api.box.com/oauth2/token', {
        method: 'POST',
        body: new URLSearchParams({
          ...credentials,
          grant_type: 'authorization_code',
          code,
          redirect_uri: callback,
        }),
      });
      pendingAccess = auth.access_token;
      check(auth.access_token && auth.refresh_token && auth.expires_in > 0);
      const headers = { authorization: 'Bearer ' + auth.access_token };
      const [direct, gateway] = await Promise.all(
        ['https://api.box.com', configuration.boxGateway].map((base, i) =>
          request(base + '/2.0/users/me?fields=id', i ? {} : { headers }),
        ),
      );
      check(direct.id === gateway.id && direct.id === configuration.account);
      await verifyInventory('https://api.box.com', headers);
      check(Date.now() < stop);
      fs.writeFileSync(
        tokenPath,
        JSON.stringify({
          ...credentials,
          account: direct.id,
          access: auth.access_token,
          refresh: auth.refresh_token,
          expiry: Date.now() + auth.expires_in * 1000,
        }),
        { mode: 0o600, flag: 'wx', flush: true },
      );
      pendingAccess = undefined;
      credentials = undefined;
      console.log(
        'Verified identical account and demo-only inventory. Stored private cleanup authorization.',
      );
      return redirect('/ready');
    }
    if (req.url === '/ready' && exchanged && fs.existsSync(tokenPath)) {
      res.end('Demo Box connected. Verified the private folders. Close this tab.');
      server.close();
      return;
    }
    res.writeHead(404).end();
  } catch {
    if (pendingAccess && credentials) {
      const token = pendingAccess;
      pendingAccess = undefined;
      const revoked = await fetch('https://api.box.com/oauth2/revoke', {
        method: 'POST',
        body: new URLSearchParams({ ...credentials, token }),
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      }).catch(() => undefined);
      console.log(revoked?.ok ? 'Rejected grant revoked.' : 'Reconcile rejected grant in Box Security.');
      await revoked?.body?.cancel().catch(() => {});
    }
    res.writeHead(400).end('No authorization saved. Restart private setup.');
    if (exchanged) server.close();
  }
});
server.on('close', () => clearTimeout(timer));
const timer = setTimeout(() => server.close(), 600000);
server.listen(4398, '127.0.0.1', () => console.log('Waiting for private Box connection.'));
