import assert from 'node:assert/strict';
import type { BoxSource } from '../../server/integrations/box.js';

export function testFolder(folder = '321') {
  const base = 'http://sprite.internal/v1/gateway/box/demo';
  const data = new Map<string, { name: string; bytes: Uint8Array; version: string }>();
  const flags = { shared: false, lost: false, deletion: false, uploads: 0, corrupt: false };
  const box: BoxSource = {
    account: '123',
    folder,
    base,
    discover: async () => ({
      match: 'connected',
      connector: { gateway_base_url: base, usage_snippet: '/2.0/' },
    }),
    request: async (url, init) => {
      assert.equal(init.redirect, 'error');
      assert.ok(url.startsWith(base + '/'));
      const u = new URL(url);
      const info = {
        owned_by: { id: box.account },
        item_status: 'active',
        shared_link: null,
        has_collaborations: flags.shared,
        is_externally_owned: false,
        is_accessible_via_shared_link: false,
        permissions: { can_upload: true, can_delete: true },
      };
      function file(id: string) {
        const f = data.get(id)!;
        return {
          ...info,
          type: 'file',
          name: f.name,
          id,
          parent: { id: box.folder },
          file_version: { id: f.version },
          size: f.bytes.length,
          etag: '4',
        };
      }
      if (u.pathname.endsWith('/users/me')) return Response.json({ id: box.account });
      if (u.pathname.endsWith('/folders/' + folder))
        return Response.json({ ...info, id: folder, type: 'folder', parent: { id: '0' } });
      if (u.pathname.endsWith('/folders/' + folder + '/items'))
        return Response.json({ entries: [...data.keys()].map(file), next_marker: null });
      if (u.pathname.endsWith('/upload/files/content')) {
        flags.uploads++;
        const form = await new Response(init.body, { headers: init.headers! }).formData();
        const metadata = JSON.parse(String(form.get('attributes')));
        assert.equal(metadata.parent.id, box.folder);
        const upload = form.get('file') as File;
        assert.equal(metadata.name, upload.name);
        data.set(String(flags.uploads), {
          name: upload.name,
          bytes: new Uint8Array(await upload.arrayBuffer()),
          version: '21',
        });
        if (flags.lost) throw new Error('lost reply');
        return new Response(null, { status: 201 });
      }
      const id = u.pathname.match(/files\/(\d+)/)?.[1];
      assert.ok(id);
      const f = data.get(id);
      if (!f) return new Response(null, { status: 404 });
      if (init.method === 'DELETE') {
        assert.equal(new Headers(init.headers).get('if-match'), '4');
        if (!flags.deletion) return new Response(null, { status: 403 });
        data.delete(id);
        return new Response(null, { status: 204 });
      }
      if (u.pathname.endsWith('/content')) {
        assert.equal(u.searchParams.get('version'), f.version);
        return new Response(flags.corrupt ? new Uint8Array(f.bytes.length) : new Uint8Array(f.bytes));
      }
      return Response.json(file(id));
    },
  };
  return { box, data, flags };
}
