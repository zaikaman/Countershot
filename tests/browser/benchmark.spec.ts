import { test, expect } from '@playwright/test';
import { drainOwnerProxy, submitTrial, useOwnerProxy } from '../../scripts/benchmark.js';
import { DISCLOSURE_VERSION } from '../../server/store/pairs.js';
import { loadRoleConfig } from '../../server/config.js';
import { runWorker } from '../../server/worker.js';
import { fakeIndex } from '../support/pinecone.js';
import { setupFollow } from '../support/follow.js';
import { ok, signIn } from '../support/release.js';

test('T177 measures rendered requests and restores independent state with fixture providers', async ({
  page,
}) => {
  test.setTimeout(80000);
  const cleanup: (() => Promise<void>)[] = [];
  const { index } = fakeIndex();
  const {
    cluster: c,
    box,
    root,
    clock,
  } = await setupFollow(
    { after: (fn) => cleanup.push(fn) },
    undefined,
    { mode: 'relay', provider: 'Test', model: 'fixture', relay: async () => 'whole' },
    index,
  );
  try {
    const a = await signIn(c, 'a'),
      b = await signIn(c, 'b');
    for (const role of ['a', 'b'] as const)
      await ok(
        (role === 'a' ? a : b)('pairs', 'POST', {
          invitation: c.invitations[role],
          collectionAlias: role === 'a' ? 'alex-local' : 'countershot-input',
          searchDisclosureVersion: DISCLOSURE_VERSION,
          featureProcessingConsent: true,
        }),
      );
    const { sha256 } = await ok<{ sha256: string }>(
      a('recordings', 'POST', box.bytes, undefined, {
        'x-collection-alias': 'alex-local',
        'x-perspective-label': 'Camera (1)',
      }),
    );
    await useOwnerProxy(page, c.aUrl, 'fixture');
    await page.goto(c.aUrl);
    await page.getByLabel(/username/i).fill(c.users.a.username);
    await page.getByLabel(/password/i).fill(c.users.a.password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.locator('.cs-recording-select').first().waitFor();
    const w = { origin: c.aUrl, buildId: 'local-cluster', provider: 'Test' };
    const t = { source: sha256, startMs: 3000, selectedMs: 7000, endMs: 11000, expected: null };
    const miss = await submitTrial(page, w, t);
    expect(miss.paint.observed).toBe('miss');
    await miss.retire();
    box.version = '4';
    const config = loadRoleConfig({
      COUNTERSHOT_ROLE: 'b',
      COUNTERSHOT_CONNECTOR_MODE: 'fixture',
      COUNTERSHOT_DATA_ROOT: root,
      COUNTERSHOT_PEER_A_STATUS_URL: c.peerUrls.aStatus,
      COUNTERSHOT_SVC_B_TO_A_SECRET: c.peerSecrets.bToA,
      COUNTERSHOT_PEER_C_COMPARE_URL: c.peerUrls.cCompare,
      COUNTERSHOT_SVC_B_TO_C_SECRET: c.peerSecrets.bToC,
    });
    expect((await runWorker(config, 'scan', clock, box, index)).complete).toBe(true);
    const match = await submitTrial(page, w, { ...t, expected: { sha256, instantMs: 7000 } });
    expect(match.paint.observed).toBe('review');
    expect(match.op).not.toBe(miss.op);
    expect(match.wish.wishId).not.toBe(miss.wish.wishId);
    expect(match.wish.strategy).toBe('whole');
    expect(match.paint.elapsedMs).toBeGreaterThan(match.planningMs);
    const db = c.stores.b.db;
    const pending = () => db.prepare("SELECT 1 FROM reviews WHERE state='pending'").all();
    expect(pending()).toHaveLength(1);
    await match.retire();
    expect(pending()).toHaveLength(0);
    expect(db.prepare("SELECT 1 FROM wish_instructions WHERE state!='closed'").all()).toHaveLength(0);
  } finally {
    try {
      await drainOwnerProxy(page);
    } finally {
      await page.context().close();
      for (const fn of cleanup.reverse()) await fn();
    }
  }
});
