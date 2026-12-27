import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express, { type Request } from 'express';
import { ApiError, assertExactKeys } from '../../server/http/errors.js';
import {
  errorHandler,
  noStoreHeaders,
  requireIdempotency,
  requireIfMatch,
  strictJsonBody,
} from '../../server/http/middleware.js';
import { openRoleDatabase } from '../../server/store/database.js';

describe('server/http foundation middleware (T029)', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;
  let store: ReturnType<typeof openRoleDatabase>;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-http-'));
    store = openRoleDatabase({ dbPath: path.join(tmpDir, 'a.sqlite'), role: 'a' });

    const app = express();
    app.use(noStoreHeaders);
    app.use(strictJsonBody({ maxBytes: 1024 }));

    const state = { rev: 1 };

    app.get('/items/:id', (req, res) => {
      if (req.headers['x-auth'] !== 'owner-1') {
        throw new ApiError('unauthorized', 'Sign in first.', 'Authenticate and retry.');
      }
      if (req.params.id !== 'known') {
        throw new ApiError('not_found', 'Item not available.', 'Return to your list.');
      }
      res.setHeader('ETag', `"${state.rev}"`);
      res.json({ id: 'known', rev: state.rev });
    });

    app.post(
      '/items',
      requireIdempotency({
        db: store.db,
        actorOf: (req: Request) => String(req.headers['x-auth'] ?? ''),
      }),
      (req, res) => {
        if (req.headers['x-auth'] !== 'owner-1') {
          throw new ApiError('unauthorized', 'Sign in first.', 'Authenticate and retry.');
        }
        assertExactKeys(req.body, ['label']);
        state.rev += 1;
        res.setHeader('ETag', `"${state.rev}"`);
        res.status(201).json({ ok: true, rev: state.rev });
      },
    );

    app.patch('/items/known', (req, res) => {
      if (req.headers['x-auth'] !== 'owner-1') {
        throw new ApiError('unauthorized', 'Sign in first.', 'Authenticate and retry.');
      }
      requireIfMatch(req, String(state.rev));
      state.rev += 1;
      res.setHeader('ETag', `"${state.rev}"`);
      res.json({ rev: state.rev });
    });

    app.use(errorHandler);

    await new Promise<void>((resolve, reject) => {
      server = app.listen(0, '127.0.0.1', (err?: Error) => {
        if (err) reject(err);
        else resolve();
      });
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('bad addr');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    store.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('sets no-store, checks auth before metadata, rejects wrong content-type, oversize and unknown fields', async () => {
    const unauth = await fetch(`${baseUrl}/items/missing`);
    assert.equal(unauth.status, 401);
    assert.equal(unauth.headers.get('cache-control'), 'private, no-store');

    const badType = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain', 'x-auth': 'owner-1', 'idempotency-key': 'k-type' },
      body: 'hello',
    });
    assert.equal(badType.status, 400);

    const oversize = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-auth': 'owner-1', 'idempotency-key': 'k-big' },
      body: JSON.stringify({ label: 'x'.repeat(2048) }),
    });
    assert.equal(oversize.status, 413);

    const unknownKey = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-auth': 'owner-1', 'idempotency-key': 'k-unk' },
      body: JSON.stringify({ label: 'ok', extra: true }),
    });
    assert.equal(unknownKey.status, 400);
  });

  it('replays idempotent writes, conflicts on changed body and enforces If-Match ETags', async () => {
    const first = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-auth': 'owner-1', 'idempotency-key': 'idem-1' },
      body: JSON.stringify({ label: 'one' }),
    });
    assert.equal(first.status, 201);
    const firstJson = await first.json();

    const replay = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-auth': 'owner-1', 'idempotency-key': 'idem-1' },
      body: JSON.stringify({ label: 'one' }),
    });
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), firstJson);

    const conflict = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-auth': 'owner-1', 'idempotency-key': 'idem-1' },
      body: JSON.stringify({ label: 'two' }),
    });
    assert.equal(conflict.status, 409);

    const stale = await fetch(`${baseUrl}/items/known`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'x-auth': 'owner-1', 'if-match': '"1"' },
      body: JSON.stringify({}),
    });
    assert.equal(stale.status, 409);
  });
});
