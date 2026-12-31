import { createHash, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import type { OwnerBoxConfig } from '../../server/integrations/owner-box-auth.js';
export function exportBox() {
  const files = new Map<string, Buffer>();
  const flags = {
    shared: false,
    wrong: false,
    dropped: false,
    corrupt: false,
    uploads: 0,
    revoked: 0,
    revokeFailure: false,
    moved: false,
    movedDownloads: 0,
  };
  const config: OwnerBoxConfig = {
    id: 'read-client-fixture',
    secret: 'read-secret-fixture',
    key: randomBytes(32),
    exports: { id: 'write-client-fixture', secret: 'write-secret-fixture' },
    request: async (input, init) => {
      const url = new URL(String(input));
      const h = new Headers(init?.headers);
      if (url.pathname.startsWith('/oauth2/')) {
        assert.equal(url.origin, 'https://api.box.com');
        const body = init?.body as URLSearchParams;
        const purpose = body.get('client_id')!.split('-')[0]!;
        assert.equal(body.get('client_secret'), purpose + '-secret-fixture');
        if (url.pathname.endsWith('/revoke')) {
          if (purpose === 'write') flags.revoked++;
          return new Response(null, { status: flags.revokeFailure ? 503 : 200 });
        }
        return Response.json({
          access_token: purpose + '-access-grant',
          refresh_token: purpose + '-refresh-grant',
          expires_in: 3600,
        });
      }
      const auth = h.get('authorization');
      const write = auth === 'Bearer write-access-grant';
      assert.ok(write || auth === 'Bearer read-access-grant');
      if (url.origin === 'https://upload.box.com') {
        assert.ok(write);
        assert.equal(url.pathname, '/api/2.0/files/content');
        flags.uploads++;
        const data = await new Response(init!.body!, { headers: h }).formData();
        const file = data.get('file') as File;
        assert.deepEqual(JSON.parse(String(data.get('attributes'))), {
          name: file.name,
          parent: { id: '11' },
        });
        assert.match(file.name, /^countershot-[a-f0-9-]{36}\.mp4$/);
        assert.ok(!files.has(file.name));
        files.set(file.name, Buffer.from(await file.arrayBuffer()));
        if (flags.dropped) throw Error('Lost response');
        return new Response(null, { status: 201 });
      }
      assert.equal(url.origin, 'https://api.box.com');
      const owner = write && flags.wrong ? '202' : '101';
      const base = {
        owned_by: { id: owner },
        item_status: 'active',
        is_externally_owned: false,
        has_collaborations: flags.shared,
        shared_link: null,
        is_accessible_via_shared_link: false,
        permissions: { can_upload: write },
      };
      const folder = { ...base, id: '11', type: 'folder', parent: { id: '0' }, name: 'Countershot exports' };
      const entries = [...files].map(([name, bytes], i) => ({
        ...base,
        id: String(i + 17),
        type: 'file',
        name,
        file_version: { id: String(i + 80) },
        size: bytes.length,
        sha1: createHash('sha1').update(bytes).digest('hex'),
        parent: { id: '11' },
      }));
      const p = url.pathname;
      if (p === '/2.0/users/me') return Response.json({ id: owner });
      if (p === '/2.0/folders/11') return Response.json(folder);
      assert.ok(!write);
      if (flags.moved) {
        const renamed = entries.map((e, i) => ({
          ...e,
          id: i === 0 ? e.id : '707',
          parent: { id: '0' },
          name: 'Remember ' + i + '.mp4',
        }));
        if (p === '/2.0/folders/0/items')
          return Response.json({ entries: [folder, ...renamed], next_marker: null });
        const i = renamed.findIndex((e) => e.id === p.split('/')[3]);
        if (i >= 0) {
          if (p.endsWith('/content')) {
            flags.movedDownloads++;
            return new Response(Buffer.from([...files.values()][i]!));
          }
          return Response.json(renamed[i]);
        }
      }
      if (p === '/2.0/folders/0/items') return Response.json({ entries: [folder], next_marker: null });
      if (p === '/2.0/folders/11/items') return Response.json({ entries, next_marker: null });
      const f = entries.find((e) => p.split('/')[3] === e.id);
      assert.ok(f);
      if (p.endsWith('/content')) {
        assert.equal(url.searchParams.get('version'), f.file_version.id);
        const bytes = Buffer.from(files.get(f.name)!);
        if (flags.corrupt) bytes[7] = bytes[7]! ^ 1;
        return new Response(bytes);
      }
      return Response.json(f);
    },
  };
  return { config, flags, files };
}
