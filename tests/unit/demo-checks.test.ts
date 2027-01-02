import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrivalHeading, type DemoCheck } from '../../shared/demo-checks.js';

test('only the current wish can offer a review or shared view', () => {
  const check: DemoCheck = {
    queued: '2027-01-02T00:00:00.000Z', started: null, checked: null, retry: null,
    status: 'queued', attempt: 0, uncertain: 0, outcome: null,
  };
  assert.equal(arrivalHeading('waiting'), 'Waiting for another camera');
  assert.equal(arrivalHeading('waiting', check), 'Recording queued');
  assert.equal(arrivalHeading('waiting', { ...check, status: 'leased' }), 'Checking Alex’s wish');
  assert.equal(arrivalHeading('waiting', { ...check, attempt: 1 }), 'Waiting to retry');
  assert.equal(arrivalHeading('waiting', { ...check, status: 'paused' }), 'Check paused');
  assert.equal(arrivalHeading('waiting', { ...check, status: 'failed_permanent' }), 'Check failed');
  const review = { ...check, status: 'completed', outcome: 'review' } as const;
  assert.equal(arrivalHeading('review', review), 'Private review ready');
  assert.equal(arrivalHeading('shared', review), 'Shared with Alex');
  assert.equal(arrivalHeading('waiting', review), 'Waiting for another camera');
  assert.equal(arrivalHeading('closed', review), 'Search ended');
});
