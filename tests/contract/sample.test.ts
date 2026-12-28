import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sample } from '../support/sample.js';

test('T153 only visitor routes, origin, role, generation and playback authorization', async (t) => {
  const { visitor } = await sample(t);
  const a = await visitor(),
    b = await visitor();
  assert.equal(a.info.role, 'alex');
  for (const [route, method] of [
    ['pairs/current', 'GET'],
    ['recordings', 'GET'],
    ['wishes', 'GET'],
    ['recordings', 'POST'],
    ['recordings/a/captions', 'PUT'],
    ['consent', 'GET'],
    ['collection/resume', 'POST'],
    ['collection', 'GET'],
    ['saves', 'GET'],
    ['grants/x/saves', 'POST'],
    ['login', 'POST'],
    ['box', 'GET'],
    ['pinecone', 'GET'],
    ['scheduler', 'POST'],
    ['operator', 'GET'],
    ['peers', 'GET'],
  ] as const)
    assert.equal((await a.call(route, method, method === 'GET' ? undefined : {})).status, 404, route);
  for (const headers of [{ origin: 'https://other.invalid' }, { 'x-csrf-token': '' }])
    assert.equal((await a.call('reset', 'POST', {}, headers)).status, 403);
  assert.equal((await a.call('reviews')).status, 403);
  const w = await a.request(),
    url = 'wishes/' + w.wishId;
  assert.equal(w.state, 'review');
  for (const v of [a, b])
    for (const method of ['HEAD', 'GET'])
      assert.equal((await v.call(url + '/media', method, undefined, { range: 'bytes=0-15' })).status, 404);
  await a.role('jo');
  assert.equal((await a.call(url)).status, 403);
  const item = (
      (await (await a.call('reviews')).json()) as {
        items: import('../../shared/contracts.js').ReviewSummary[];
      }
    ).items[0]!,
    review = 'reviews/' + item.reviewId;
  const tag = (revision: number) => ({ 'if-match': '"' + revision + '"' });
  const p = (await (
    await a.call(
      review + '/preview',
      'POST',
      { startMs: item.startMs + 300, endMs: item.endMs - 300, label: 'Reaction', expiry: item.expiry },
      tag(1),
    )
  ).json()) as import('../../shared/contracts.js').ReviewSummary;
  const terms = { previewDigest: p.previewDigest, reviewRevision: p.revision };
  await (await a.call(review + '/media')).arrayBuffer();
  assert.equal((await a.call(review + '/acknowledge', 'POST', terms, tag(p.revision))).status, 200);
  assert.equal(
    (
      await a.call(
        review + '/decision',
        'POST',
        {
          ...terms,
          decision: 'approve',
          recipientLabel: 'Alex',
          rights: 'playback',
          previewConfirmed: true,
          subjectConfirmed: true,
        },
        tag(p.revision),
      )
    ).status,
    200,
  );
  await a.role('alex');
  const res = await a.call(url),
    { release } = (await res.json()) as { release: { grantAlias: string } };
  const action = {
    action: 'start',
    sequence: 1,
    playId: randomUUID(),
    grantAlias: release.grantAlias,
    grantRevision: 1,
  };
  assert.equal((await a.call(url + '/media')).status, 404);
  assert.equal(
    (await a.call(url + '/playback', 'POST', action, { 'if-match': res.headers.get('etag')! })).status,
    200,
  );
  assert.equal((await a.call(url + '/media', 'GET', undefined, { range: 'bytes=0-10' })).status, 206);
  assert.equal((await b.call(url + '/media')).status, 404);
  await a.role('jo');
  await a.role('alex');
  assert.equal((await a.call(url + '/media')).status, 404);
  await a.role('jo');
  const grant = 'grants/' + release.grantAlias;
  assert.equal((await a.call(grant, 'DELETE', undefined, tag(1))).status, 204);
  await a.role('alex');
  assert.equal((await a.call(url + '/media', 'HEAD')).status, 404);
  const revoked = (await (await a.call(url)).json()) as { state: string };
  assert.equal(revoked.state, 'closed');
  await a.change('reset');
  assert.equal((await a.call(url)).status, 404);
  assert.equal((await a.call('reset', 'POST', {}, { 'x-csrf-token': a.info.csrfToken })).status, 403);
});
