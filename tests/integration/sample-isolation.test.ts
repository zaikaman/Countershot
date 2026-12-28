import { channel } from 'node:diagnostics_channel';
import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sample } from '../support/sample.js';

test('T154 reset interrupts a render, idle expiry and restart remove only disposable generations', async (t) => {
  const snapshot = () =>
    fs.readdirSync('fixtures/cleared').map((file) =>
      createHash('sha256')
        .update(fs.readFileSync('fixtures/cleared/' + file))
        .digest('hex'),
    );
  const before = snapshot();
  const outbound: string[] = [];
  const requests = channel('undici:request:create');
  const observe = (data: unknown) => {
    const { request } = data as { request: { origin: string } };
    if (!request.origin.startsWith('http://127.0.0.1:')) outbound.push(request.origin);
  };
  requests.subscribe(observe);
  t.after(() => {
    requests.unsubscribe(observe);
    assert.deepEqual(outbound, []);
    assert.deepEqual(snapshot(), before);
  });
  const f = await sample(t),
    files = () => fs.readdirSync(f.root, { recursive: true }).map(String);
  const [a, b] = await Promise.all([f.visitor(), f.visitor()]);
  const wa = await a.request(),
    wb = await b.request();
  assert.equal(wa.state, 'review');
  assert.equal(wb.state, 'review');
  assert.notEqual(wa.wishId, wb.wishId);
  await a.role('jo');
  const i = (
    (await (await a.call('reviews')).json()) as { items: import('../../shared/contracts.js').ReviewSummary[] }
  ).items[0]!;
  const preview = a
    .call(
      'reviews/' + i.reviewId + '/preview',
      'POST',
      { startMs: i.startMs, endMs: i.endMs, label: 'Side', expiry: i.expiry },
      { 'if-match': '"1"' },
    )
    .catch(() => null);
  for (let j = 0; j < 200 && !files().some((x) => x.endsWith('renders')); j++)
    await new Promise((r) => setTimeout(r, 10));
  assert.ok(files().some((x) => x.endsWith('renders')));
  await a.change('reset');
  assert.ok(!(await preview)?.ok);
  assert.equal((await b.call('wishes/' + wb.wishId)).status, 200);
  assert.ok(!files().some((x) => x.endsWith('.mp4')));
  await f.advance(1800000);
  assert.equal((await b.call('fixtures')).status, 401);
  const c = await f.visitor();
  await f.restart();
  assert.equal((await c.call('fixtures')).status, 401);
  assert.ok(!files().some((x) => x.endsWith('visitor.sqlite')));
});
