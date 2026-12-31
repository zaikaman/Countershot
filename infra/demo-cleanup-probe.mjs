// Only a newly created, uniquely named disposable text marker can be removed here.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const dir = path.join(os.homedir(), '.countershot-demo');
const oauth = process.argv[2] === '--oauth';
const marker = path.join(dir, oauth ? 'oauth-marker.json' : 'cleanup-probe.json');
function verify(ok) {
  if (!ok) throw Error('Unexpected response');
}
async function run() {
  const {
    boxGateway: base,
    account,
    folders,
    stopAt,
  } = JSON.parse(fs.readFileSync(path.join(dir, 'providers.json'), 'utf8'));
  const found = JSON.parse(execFileSync('sprite-env', ['connectors', 'find', 'box'], { encoding: 'utf8' }));
  verify(
    Date.now() < stopAt &&
      found.match === 'connected' &&
      found.connector.gateway_base_url === base &&
      /^http:\/\/sprite\.internal\/v1\/gateway\/box\/[\w-]+$/.test(base),
  );
  const folder = folders[0];
  const cleanup = oauth
    ? (await import('./demo-cleaner.mjs')).privateCleanup({ account, folders, stopAt }, 'marker')
    : null;
  await cleanup?.verify();
  async function call(route, options = {}, allowed = [200]) {
    const response = await fetch(base + route, {
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      ...options,
    });
    console.log(
      options.method ?? 'GET',
      route.includes('/trash')
        ? 'trash'
        : route.includes('/content')
          ? 'content'
          : route.includes('/files/')
            ? 'file'
            : route.includes('items')
              ? 'inventory'
              : route.includes('folders')
                ? 'folder'
                : 'account',
      response.status,
    );
    if (response.status === 403) {
      const message = await response.text();
      console.log(
        'Denial category',
        message
          .match(
            /(?:not_allowed|forbidden|unsupported|denied|policy|insufficient_scope|access_denied|method|gateway|endpoint|path|permission|scope|blocked|disabled|read.only)/gi,
          )
          ?.slice(0, 10),
      );
    }
    verify(allowed.includes(response.status) && !response.redirected);
    return response;
  }
  const who = await (await call('/2.0/users/me?fields=id')).json();
  verify(who.id === account);
  const f = await (
    await call(
      '/2.0/folders/' +
        folder +
        '?fields=id,parent,permissions,owned_by,has_collaborations,is_externally_owned,is_accessible_via_shared_link,shared_link',
    )
  ).json();
  verify(
    f.id === folder &&
      f.parent.id === '0' &&
      f.owned_by.id === account &&
      f.permissions.can_upload &&
      f.has_collaborations === false &&
      f.is_externally_owned === false &&
      f.is_accessible_via_shared_link === false &&
      f.shared_link === null,
  );
  async function list() {
    const listing = await (
      await call(
        '/2.0/folders/' +
          folder +
          '/items?usemarker=true&limit=100&fields=id,name,etag,parent,file_version,permissions,owned_by,size',
      )
    ).json();
    verify(!listing.next_marker && listing.entries.length <= 1);
    return listing.entries;
  }
  let files = await list();
  if (!fs.existsSync(marker)) {
    verify(!files.length);
    const name = 'Countershot cleanup check ' + randomUUID() + '.txt';
    fs.writeFileSync(marker, JSON.stringify({ name, folder, account }), {
      mode: 0o600,
      flag: 'wx',
      flush: true,
    });
    const form = new FormData();
    form.append('attributes', JSON.stringify({ name, parent: { id: folder } }));
    form.append('file', new Blob([name], { type: 'text/plain' }), name);
    await call('/upload/files/content', { method: 'POST', body: form }, [201]);
    files = await list();
  }
  const record = JSON.parse(fs.readFileSync(marker, 'utf8'));
  verify(record.folder === folder && /^Countershot cleanup check [a-f0-9-]{36}\.txt$/.test(record.name));
  if (files.length) {
    const file = files[0];
    verify(
      file.name === record.name &&
        file.parent.id === folder &&
        file.owned_by.id === account &&
        file.permissions.can_delete &&
        /^\d+$/.test(file.id) &&
        /^\d+$/.test(file.file_version.id) &&
        /^\d+$/.test(file.etag) &&
        file.size === record.name.length,
    );
    const bytes = await (
      await call('/2.0/files/' + file.id + '/content?version=' + file.file_version.id)
    ).text();
    verify(bytes === record.name);
    if (record.id) verify(record.id === file.id && record.version === file.file_version.id);
    record.id = file.id;
    record.version = file.file_version.id;
    record.etag = file.etag;
    fs.writeFileSync(marker, JSON.stringify(record), { flush: true });
    if (!cleanup)
      await call('/2.0/files/' + file.id, { method: 'DELETE', headers: { 'If-Match': file.etag } }, [204]);
  }
  if (cleanup) {
    verify(record.account === account && record.id && record.version);
    const pin = {
      ...record,
      item: record.id,
      size: record.name.length,
      sha1: createHash('sha1').update(record.name).digest('hex'),
      recover: !files.length,
    };
    await cleanup.remove(pin, () => verify(Date.now() < stopAt));
    verify(!(await list()).length);
    await call('/2.0/files/' + record.id + '?fields=id', {}, [404]);
    record.verified = true;
    fs.writeFileSync(marker, JSON.stringify(record), { flush: true });
    console.log('Verified active and trash removal with demo authorization.');
    return;
  }
  verify(record.id && !(await list()).length);
  await call('/2.0/files/' + record.id + '?fields=id', {}, [404]);
  const route = '/2.0/files/' + record.id + '/trash';
  const trash = await call(route, {}, [200, 404]);
  if (trash.ok) {
    const item = await trash.json();
    verify(item.id === record.id && item.name === record.name && item.file_version?.id === record.version);
    await call(route, { method: 'DELETE' }, [204]);
    await call(route, {}, [404]);
  }
  console.log('Disposable marker absent from active folder and trash.');
}
run().catch(() => {
  console.error('Cleanup unverified. Keep slot isolated.');
  process.exitCode = 1;
});
