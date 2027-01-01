import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { parseRequest, sameClaim, type Claim } from '../../server/personal-agent/protocol.js';

test('distinct installations cannot exchange leases or supply an owner', () => {
  const alex: Claim = { work: randomUUID(), generation: 1, role: 'requester', revision: 1,
    lease: randomUUID(), expires: Date.now()+30000, scope: 'a'.repeat(64) };
  const jo: Claim = { ...alex, work: randomUUID(), lease: randomUUID(), role: 'contributor' };
  assert.equal(sameClaim(alex, jo), false);
  const claim = { version: 1, generation: 1, request: randomUUID() };
  assert.deepEqual(parseRequest('claim', claim), claim);
  assert.throws(() => parseRequest('claim', { ...claim, owner: 'jo' }));
  assert.throws(() => parseRequest('page', { ...alex, index: 0 }));
  assert.throws(() => parseRequest('advance', { ...jo, action: 'plan' }));
  assert.throws(() => parseRequest('advance', { ...alex, action: 'plan', provider: 'other' }));
  assert.throws(() => parseRequest('complete', { ...jo, effect: randomUUID(), batches: [] }));
  for (const field of ['generation','revision','expires','lease','scope','role','work'])
    assert.equal(sameClaim(alex, { ...alex, [field]: null }), false);
});
