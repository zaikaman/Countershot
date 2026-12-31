import { randomUUID } from 'node:crypto';
import type { RoleConfig } from '../config.js';
import { EXTRACTOR_VERSION } from '../media/features.js';
import { PROJECTION, validProjection, type Projection } from '../media/projection.js';
import { boundedJson, discover, gatewayRead, safeGateway, type Discovery, type RequestFn } from './discovery.js';

export type IndexMode = Pinecone | 'fixture' | undefined;
export interface WindowDocument {
  _id: string;
  scope: string;
  feature: string;
  dense: number[];
  sparse: Projection['sparse'];
}
type Connection = { base: string; index: string; discover: Discovery; request: RequestFn };
const demoOnly = Symbol('demo document host');
type DemoConnection = Connection & { [demoOnly]: string };

// A custom gateway fixes the upstream to the demo index. It has no control-plane
// path. Keep private role B on the original named-connector allowlist.
export function demoIndex(base: string, host: string, discovery: Discovery, request: RequestFn) {
  return new Pinecone({base, index: 'countershot-demo-windows', discover: discovery, request, [demoOnly]:host});
}
export class DiscoveryFailure extends Error {
  constructor(
    readonly reason: 'access' | 'throttle' | 'incomplete' = 'incomplete',
    readonly delay?: number,
  ) {
    super('Sound search unavailable');
  }
}
class IndexBehindWrite extends DiscoveryFailure {}
function ensure(test: unknown): asserts test {
  if (!test) throw new DiscoveryFailure();
}
const opaque = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
function sequence(value: string | null) {
  ensure(value && /^\d{1,24}$/.test(value));
  return value;
}
// The Sprites gateway can omit both sequence headers. Zero selects explicit
// verification of every opaque ID in this batch, never a fabricated watermark.
function writeSequence(r: Response) {
  const raw = r.headers.get('x-pinecone-request-lsn');
  return raw === null ? '0' : sequence(raw);
}
function validateIds(ids: string[]) {
  ensure(ids.length > 0 && ids.length <= 16 && ids.every(opaque) && new Set(ids).size === ids.length);
}
function assertScope(doc: WindowDocument, ns: string) {
  ensure(
    doc.scope === ns &&
      doc.feature === PROJECTION &&
      opaque(doc._id) &&
      validProjection({ ...doc, featureVersion: EXTRACTOR_VERSION, projectionVersion: PROJECTION }),
  );
}
const sparseField = (q: Projection) => ({ indices: q.sparse.indices, values: q.sparse.values });

export function configuredIndex(cfg: RoleConfig): IndexMode {
  if (cfg.role !== 'b') return;
  if (cfg.connectorMode === 'fixture' && !cfg.deployed) return 'fixture';
  if (cfg.connectorMode !== 'sprites_gateway') return;
  return new Pinecone({
    base: cfg.pineconeGateway!,
    index: cfg.pineconeIndex!,
    discover: discover('pinecone'),
    request: fetch,
  });
}
export class Pinecone {
  readonly binding: string;
  constructor(private readonly source: Connection | DemoConnection) {
    if (demoOnly in source) {
      if (!safeGateway(source.base) || !source.base.includes('/gateway/custom_api/') ||
        source.index !== 'countershot-demo-windows' ||
        !/^countershot-demo-windows-[a-z0-9-]+\.(?:[a-z0-9-]+\.)+pinecone\.io$/.test(source[demoOnly]))
        throw new DiscoveryFailure('access');
      this.binding = source.base + '#' + source[demoOnly];
      return;
    }
    if (
      !safeGateway(source.base) ||
      !source.base.includes('/gateway/pinecone/') ||
      source.index !== 'countershot-windows'
    )
      throw new DiscoveryFailure('access');
    this.binding = source.base + '/indexes/' + source.index;
  }
  private async send(
    ns: string,
    action: 'schema' | 'upsert' | 'fetch' | 'search' | 'delete' | 'list',
    payload?: object,
  ) {
    const schema = action === 'schema';
    ensure(schema || opaque(ns));
    const body = payload ? JSON.stringify(payload) : undefined;
    ensure(!body || Buffer.byteLength(body) <= 524288);
    const direct = demoOnly in this.source;
    if (direct) {
      ensure(!schema);
      const s = await this.source.discover();
      if (s.match !== 'connected' || s.connector?.gateway_base_url !== this.source.base)
        throw new DiscoveryFailure('access');
    }
    const url = (direct ? this.source.base : this.binding) + (schema ? '' : '/namespaces/' + ns + '/documents/' + action);
    const init: RequestInit = {
      method: schema ? 'GET' : 'POST',
      redirect: 'error',
      headers: { 'X-Pinecone-Api-Version': '2026-10', 'Content-Type': 'application/json' },
      ...(body ? { body } : {}),
    };
    const r = action === 'upsert' || action === 'delete'
      ? await this.source.request(url, { ...init, signal: AbortSignal.timeout(30000) })
      : await gatewayRead(this.source.request, url, init);
    if (!r.ok || r.redirected) {
      await r.body?.cancel();
      if (r.status === 429) {
        const delay = r.headers.get('retry-after') ?? '';
        const ms = /^\d+$/.test(delay) ? Number(delay) * 1000 : Date.parse(delay) - Date.now();
        throw new DiscoveryFailure('throttle', Number.isFinite(ms) ? Math.min(604800000, Math.max(0, ms)) : 0);
      }
      throw new DiscoveryFailure([401, 403].includes(r.status) ? 'access' : 'incomplete');
    }
    return r;
  }
  async verify() {
    if (demoOnly in this.source) {
      // Schema and metric are pinned by the provisioning check. Verify both
      // fields on the actual data plane without listing any existing tenant.
      const probe: Projection = {dense:[1,...Array<number>(127).fill(0)], sparse:{indices:[1],values:[1]},
        featureVersion:EXTRACTOR_VERSION,projectionVersion:PROJECTION};
      ensure((await this.search(randomUUID(),probe,1,'fused','0')).length === 0);
      return;
    }
    const s = await this.source.discover();
    if (
      s.match !== 'connected' ||
      s.connector?.gateway_base_url !== this.source.base ||
      !s.connector.usage_snippet?.includes('/indexes')
    )
      throw new DiscoveryFailure('access');
    const schema = (await boundedJson(await this.send('', 'schema'))) as {
      name: string;
      status: { ready: boolean };
      schema: { fields: { dense: { type: string; dimension: number; metric: string }; sparse: { type: string } } };
    };
    const fields = schema.schema?.fields;
    ensure(
      schema.name === this.source.index &&
        schema.status?.ready === true &&
        fields?.dense?.type === 'dense_vector' &&
        fields.dense.dimension === 128 &&
        fields.dense.metric === 'cosine' &&
        fields.sparse?.type === 'sparse_vector',
    );
  }
  async upsert(ns: string, docs: WindowDocument[]) {
    validateIds(docs.map((d) => d._id));
    const documents = docs.map((d) => {
      assertScope(d, ns);
      return {
        _id: d._id,
        window: d._id,
        scope: ns,
        feature: PROJECTION,
        dense: d.dense,
        sparse: { indices: d.sparse.indices, values: d.sparse.values },
      };
    });
    const r = await this.send(ns, 'upsert', { documents });
    await r.body?.cancel();
    return writeSequence(r);
  }
  async fetch(ns: string, ids: string[]) {
    validateIds(ids);
    const data = (await boundedJson(await this.send(ns, 'fetch', { ids }), 2097152)) as {
      documents: Record<string, WindowDocument>;
    };
    ensure(data.documents && typeof data.documents === 'object' && !Array.isArray(data.documents));
    const entries = Object.entries(data.documents);
    for (const [key, d] of entries) {
      ensure(ids.includes(key) && d._id === key);
      assertScope(d, ns);
    }
    return new Map(entries);
  }
  async search(ns: string, q: Projection, k: number, mode: 'sparse' | 'dense' | 'fused', lsn: string, batch?: string[]) {
    ensure(validProjection(q) && [1, 20, 80].includes(k));
    if (batch) validateIds(batch);
    const sparse = { type: 'sparse_vector', fields: ['sparse'], sparse_values: sparseField(q) };
    const dense = { type: 'dense_vector', fields: ['dense'], values: q.dense };
    const r = await this.send(ns, 'search', {
      score_by: mode === 'fused' ? [sparse, dense] : [mode === 'dense' ? dense : sparse],
      ...(mode === 'fused' ? { fusion: { type: 'rrf', rank_constant: 60 } } : {}),
      filter: { scope: { $eq: ns }, feature: { $eq: PROJECTION }, ...(batch ? { window: { $in: batch } } : {}) },
      include_fields: [],
      top_k: k,
    });
    const data = (await boundedJson(r)) as { matches: { _id: string }[] };
    const indexed = r.headers.get('x-pinecone-max-indexed-lsn');
    if ((lsn !== '0' || indexed !== null) && BigInt(sequence(indexed)) < BigInt(sequence(lsn)))
      throw new IndexBehindWrite();
    ensure(Array.isArray(data.matches) && data.matches.length <= k);
    const ids = data.matches.map((m) => m._id);
    ensure(ids.every(opaque) && new Set(ids).size === ids.length);
    if (batch) ensure(ids.every((id) => batch.includes(id)));
    return ids;
  }
  // Acknowledged writes can precede the search replica. Only retry a valid
  // but lagging sequence. An absent or malformed header still fails closed.
  private async afterWrite(ns: string, q: Projection, k: number, lsn: string, guard = () => {}) {
    for (const delay of [0, 250, 750, 1500]) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      guard();
      try {
        const hits = await this.search(ns, q, k, 'dense', lsn);
        guard();
        return hits;
      } catch (e) {
        if (!(e instanceof IndexBehindWrite)) throw e;
      }
    }
    throw new DiscoveryFailure();
  }
  async visible(ns: string, docs: WindowDocument[], lsn: string, guard = () => {}) {
    const q = { ...docs[0]!, featureVersion: EXTRACTOR_VERSION, projectionVersion: PROJECTION };
    if (lsn === '0') {
      const ids = docs.map((d) => d._id);
      for (const delay of [0, 500, 1500, 3000]) {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        guard();
        const hits = await this.search(ns, q, 20, 'dense', lsn, ids);
        guard();
        if (hits.length === ids.length) break;
        ensure(delay !== 3000);
      }
    } else ensure((await this.afterWrite(ns, q, 1, lsn, guard)).length === 1);
    guard();
    const found = await this.fetch(
      ns,
      docs.map((d) => d._id),
    );
    guard();
    ensure(
      docs.every((d) => {
        const got = found.get(d._id);
        return (
          got &&
          got.sparse.indices.length === d.sparse.indices.length &&
          got.sparse.indices.every(
            (v, i) => v === d.sparse.indices[i] && Math.abs(got.sparse.values[i]! - d.sparse.values[i]!) < 1e-5,
          ) &&
          got.dense.every((v, i) => Math.abs(v - d.dense[i]!) < 1e-5)
        );
      }),
    );
    if (lsn === '0') ensure((await this.search(ns, q, 1, 'dense', lsn)).length === 1);
  }
  async checkInventory(ns: string, expected: string[], guard = () => {}, absentOnly = false) {
    const remaining = new Set(expected);
    const tokens = new Set<string>();
    let token: string | undefined;
    do {
      guard();
      const page = (await boundedJson(
        await this.send(ns, 'list', { limit: 100, ...(token ? { pagination_token: token } : {}) }),
      )) as { documents: { _id: string }[]; pagination?: { next?: string } };
      guard();
      ensure(Array.isArray(page.documents) && page.documents.length <= 100);
      for (const doc of page.documents) {
        ensure(opaque(doc._id));
        ensure(absentOnly ? !remaining.has(doc._id) : remaining.delete(doc._id));
      }
      token = page.pagination?.next;
      if (token != null) {
        ensure(
          typeof token === 'string' &&
            token.length > 0 &&
            token.length <= 2048 &&
            !tokens.has(token) &&
            tokens.size <= (absentOnly ? 1000 : expected.length),
        );
        tokens.add(token);
      }
    } while (token);
    ensure(absentOnly || !remaining.size);
  }
  async remove(ns: string, ids: string[]) {
    validateIds(ids);
    const r = await this.send(ns, 'delete', { ids });
    await r.body?.cancel();
    const lsn = writeSequence(r);
    const probe: Projection = {
      dense: [1, ...Array<number>(127).fill(0)],
      sparse: { indices: [1], values: [1] },
      featureVersion: EXTRACTOR_VERSION,
      projectionVersion: PROJECTION,
    };
    if (lsn === '0') {
      for (const delay of [500, 1500, 3000]) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        const hits = await this.search(ns, probe, 20, 'dense', lsn, ids);
        if (!hits.length && !(await this.fetch(ns, ids)).size)
          return this.checkInventory(ns, ids, undefined, true);
      }
      throw new DiscoveryFailure();
    }
    const hits = await this.afterWrite(ns, probe, 20, lsn);
    ensure(!hits.some((id) => ids.includes(id)) && !(await this.fetch(ns, ids)).size);
  }
}
