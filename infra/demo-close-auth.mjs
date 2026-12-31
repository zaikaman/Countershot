// End this trial only. No access to other connectors or personal authorizations.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const home = path.join(os.homedir(), '.countershot-demo');
const read = (name) => JSON.parse(fs.readFileSync(path.join(home, name), 'utf8'));
function check(ok) {
  if (!ok) throw Error('Trial authorization needs attention');
}
async function close() {
  const key = path.join(home, 'cleanup-oauth.json');
  const f = fs.lstatSync(key);
  check(
    fs.lstatSync(home).isDirectory() &&
      f.isFile() &&
      f.uid === process.getuid() &&
      f.nlink === 1 &&
      !(f.mode & 0o077),
  );
  const settings = read('providers.json'),
    proof = read('schedule-proof.json'),
    marker = read('oauth-marker.json');
  check(proof.retired && marker.verified && !fs.existsSync(path.join(home, 'trial-2')));
  const auth = read('cleanup-oauth.json');
  check(auth.account === settings.account && marker.account === auth.account);
  const request = (url, opts) =>
    fetch('https://api.box.com/' + url, { ...opts, redirect: 'error', signal: AbortSignal.timeout(15000) });
  const identity = () =>
    request('2.0/users/me?fields=id', { headers: { authorization: 'Bearer ' + auth.access } });
  const me = await identity();
  check(me.ok && (await me.json()).id === auth.account);
  const result = await request('oauth2/revoke', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: auth.client_id,
      client_secret: auth.client_secret,
      token: auth.access,
    }),
  });
  check(result.ok);
  await result.body?.cancel();
  check((await identity()).status === 401);
  check(fs.lstatSync(key).ino === f.ino);
  fs.unlinkSync(key);
  console.log('Trial authorization revoked, rejected on read-back and removed from active storage.');
}
close().catch(() => {
  console.error('Check the trial authorization.');
  process.exitCode = 1;
});
