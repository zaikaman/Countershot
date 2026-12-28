import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { gateway } from './follow.js';
import { fixture, ok, type signIn, digest } from './release.js';

export function outputBox() {
  const source = gateway(),
    read = source.request;
  const result = Object.assign(source, {
    simulated: true,
    outputAlias: 'countershot-output-private',
    output: '7654',
    shared: false,
    blocked: false,
    lost: false,
    corrupt: false,
    conflict: false,
    writes: 0,
    files: new Map<string, Buffer>(),
  });
  result.request = async (url, init) => {
    assert.equal(init.redirect, 'error');
    assert.ok(!new Headers(init.headers).has('authorization'));
    const path = url.slice(source.base.length).split('?')[0]!;
    if (init.method === 'POST') {
      assert.equal(path, '/upload/files/content');
      result.writes++;
      const r = new Request(url, init);
      const form = await r.formData();
      assert.deepEqual([...form.keys()], ['attributes', 'file']);
      const file = form.get('file') as File;
      assert.deepEqual(JSON.parse(String(form.get('attributes'))), {
        name: file.name,
        parent: { id: result.output },
      });
      assert.match(file.name, /^countershot-[a-f0-9-]{36}\.mp4$/);
      if (result.conflict) result.files.set(file.name, Buffer.from('other'));
      if (result.files.has(file.name)) return new Response(null, { status: 409 });
      result.files.set(file.name, Buffer.from(await file.arrayBuffer()));
      if (result.lost) throw Error('lost reply');
      return Response.json({ total_count: 1 }, { status: 201 });
    }
    assert.equal(init.method ?? 'GET', 'GET');
    if (path === '/2.0/folders/' + result.output)
      return Response.json({
        type: 'folder',
        id: result.output,
        name: 'Personal films',
        parent: { id: '0' },
        owned_by: { id: source.account },
        is_accessible_via_shared_link: false,
        is_externally_owned: false,
        shared_link: null,
        has_collaborations: result.shared,
        permissions: { can_upload: true },
        item_status: 'active',
      });
    if (path === '/2.0/folders/' + result.output + '/items') {
      if (result.blocked) return new Response(null, { status: 503 });
      return Response.json({
        entries: [...result.files].map(([name, b], i) => ({
          type: 'file',
          name,
          id: String(900 + i),
          parent: { id: result.output },
          file_version: { id: '10' },
          size: b.length,
          is_accessible_via_shared_link: false,
          is_externally_owned: false,
          shared_link: null,
          has_collaborations: false,
        })),
        next_marker: null,
      });
    }
    if (path.match(/^\/2.0\/files\/9\d\d\/content$/)) {
      assert.equal(new URL(url).searchParams.get('version'), '10');
      const bytes = Buffer.from([...result.files.values()][Number(path.split('/')[3]) - 900]!);
      if (result.corrupt) bytes[2] = 0xff;
      return new Response(new Uint8Array(bytes));
    }
    return read(url, init);
  };
  return result;
}
type Client = Awaited<ReturnType<typeof signIn>>;
export type Save = {
  saveId: string;
  saveRevision: number;
  state: string;
  digest: string;
  durationMs: number;
  grantAlias: string;
  grantRevision: number;
};
export async function approved(t: Parameters<typeof fixture>[0], complex = false) {
  const box = outputBox(),
    f = await fixture(t, complex, '25', box, true);
  const cut = await f.prepare();
  await f.approve(cut);
  const { release, action } = await f.ready();
  const start = 'grants/' + release.grantAlias + '/saves';
  const offer = (combined = false, extras = {}) =>
    f.b(
      start,
      'POST',
      {
        releaseRevision: 1,
        outputAlias: 'countershot-output-private',
        ...(combined ? { format: 'combined', renderPermission: true } : { format: 'excerpt' }),
        ...extras,
      },
      1,
    );
  return { ...f, box, cut, action, start, offer };
}
export function review(client: Client, s: Save) {
  const url = 'saves/' + s.saveId;
  const terms = { saveRevision: s.saveRevision, digest: s.digest };
  const auth = (extras = {}) =>
    client(
      url + '/authorize',
      'POST',
      {
        grantAlias: s.grantAlias,
        grantRevision: s.grantRevision,
        saveRevision: s.saveRevision,
        action: 'start',
        playId: randomUUID(),
        sequence: 1,
        ...extras,
      },
      1,
    );
  const ack = (extras = {}) => client(url + '/acknowledge', 'POST', { ...terms, ...extras }, 1);
  const decide = (decision: string, extras = {}) =>
    client(url + '/decision', 'POST', { ...terms, decision, ...extras }, 1);
  const watch = async () => {
    await ok(auth());
    const r = await client(url + '/preview');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('cache-control')!, /no-store/);
    const bytes = Buffer.from(await r.arrayBuffer());
    assert.equal(digest(bytes), s.digest);
    await ok(ack());
    return bytes;
  };
  return { auth, ack, decide, watch, url };
}
