import assert from 'node:assert/strict';
import { Pinecone, type WindowDocument } from '../../server/integrations/pinecone.js';

export function fakeIndex() {
  const base = 'http://sprite.internal/v1/gateway/pinecone/selected';
  const docs = new Map<string, WindowDocument>();
  const calls: { name: string; ns: string; body: Record<string, unknown> }[] = [];
  const state = {
    mode: 'connected',
    fail: '',
    stale: false,
    behind: 0,
    noSequence: false,
    partial: false,
    wrongSchema: false,
    decoy: false,
    omit: 0,
    lsn: 0,
    beforeWrite: async () => {},
    docs,
    calls,
  };
  const index = new Pinecone({
    base,
    index: 'countershot-windows',
    discover: async () => ({ match: state.mode, connector: { gateway_base_url: base, usage_snippet: 'GET /indexes' } }),
    request: async (url, init) => {
      const headers = new Headers(init.headers);
      assert.equal(headers.get('x-pinecone-api-version'), '2026-10');
      assert.equal(headers.has('authorization') || headers.has('api-key'), false);
      assert.equal(init.redirect, 'error');
      assert.ok(url.startsWith(base + '/indexes/countershot-windows'));
      const ns = url.split('/namespaces/')[1]?.split('/')[0] ?? '';
      const name = ns ? url.split('/').at(-1)! : 'schema';
      const body = JSON.parse(String(init.body ?? '{}'));
      calls.push({ name, ns, body });
      if (state.fail === name) return new Response('private', { status: 429, headers: { 'Retry-After': '120' } });
      if (name === 'schema')
        return Response.json({
          name: 'countershot-windows',
          status: { ready: true },
          schema: {
            fields: {
              dense: { type: 'dense_vector', dimension: state.wrongSchema ? 16 : 128, metric: 'cosine' },
              sparse: { type: 'sparse_vector' },
            },
          },
        });
      assert.equal(init.method, 'POST');
      const existing = [...docs.values()].filter((d) => docs.get(ns + '/' + d._id) === d);
      if (name === 'upsert' || name === 'delete') {
        if (name === 'upsert') {
          await state.beforeWrite();
          for (const d of body.documents.slice(0, state.partial ? 1 : undefined)) docs.set(ns + '/' + d._id, d);
        } else for (const id of body.ids) docs.delete(ns + '/' + id);
        return new Response(null, { status: 202, headers: state.noSequence ? {} : { 'x-pinecone-request-lsn': String(++state.lsn) } });
      }
      if (name === 'fetch')
        return Response.json({
          documents: Object.fromEntries(existing.filter((d) => body.ids.includes(d._id)).map((d) => [d._id, d])),
        });
      if (name === 'list') {
        if (body.pagination_token && state.fail === 'page') return new Response(null, { status: 503 });
        return Response.json({
          documents: (body.pagination_token ? existing.slice(1) : existing.slice(0, 1)).map((d) => ({ _id: d._id })),
          pagination: !body.pagination_token && existing.length > 1 ? { next: 'tail' } : {},
        });
      }
      assert.equal(name, 'search');
      const hits = existing.filter((d) => d.scope === body.filter.scope.$eq && d.feature === body.filter.feature.$eq &&
        (!body.filter.window || body.filter.window.$in.includes(d._id)));
      const ranked = body.score_by.length === 2;
      const matches =
        ranked && state.decoy
          ? [{ _id: '11111111-1111-4111-8111-111111111111' }]
          : ranked && body.top_k <= state.omit
            ? []
            : hits.slice(0, body.top_k).map((d) => ({ _id: d._id }));
      const behind = state.behind > 0;
      if (behind) state.behind--;
      return Response.json(
        { matches },
        { headers: state.noSequence ? {} : { 'x-pinecone-max-indexed-lsn': String(state.stale || behind ? 0 : state.lsn) } },
      );
    },
  });
  return { index, state };
}
