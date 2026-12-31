import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { startTestCluster, type TestCluster } from '../support/cluster.js';
import { cachedSyntheticMp4 } from '../support/release.js';
import { startWishSearchOnA } from '../../server/agent/wishes.js';
import { DISCLOSURE_VERSION } from '../../server/store/pairs.js';

async function login(baseUrl: string, username: string, password: string) {
  const res = await fetch(`${baseUrl}/api/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: baseUrl },
    body: JSON.stringify({ username, password }),
  });
  return {
    cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '',
    csrf: ((await res.json()) as { csrfToken: string }).csrfToken,
  };
}

function makeRichToneExpr(shiftSec: number): string {
  // Multi-tone melodic pattern with clear distinct frequencies shifted by shiftSec.
  const notes: Array<[number, number]> = [
    [0.5, 420], [1.1, 780], [1.9, 1140], [2.7, 560], [3.5, 1420],
    [4.4, 880], [5.3, 620], [6.2, 1290], [7.1, 490], [8.0, 1020],
  ];
  return notes
    .map(([t, f]) => {
      const s = (t + shiftSec).toFixed(2);
      const e = (t + shiftSec + 0.35).toFixed(2);
      return `between(t\\,${s}\\,${e})*0.5*sin(2*PI*${f}*t)`;
    })
    .join('+');
}

function renderClip(outPath: string, expr: string, durationSec = 14): void {
  cachedSyntheticMp4({ kind: 'search-clip', expr, durationSec }, outPath, (out) => {
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', `testsrc=duration=${durationSec}:size=160x120:rate=15`,
      '-f', 'lavfi', '-i', `aevalsrc=${expr}:s=16000:d=${durationSec}`,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
      '-c:a', 'aac', '-ar', '48000', '-ac', '1',
      out,
    ]);
  });
}

describe('US1 end-to-end search flow across A, B and C (T056)', () => {
  let tmpBase: string;
  let cluster: TestCluster;
  let authA: { cookie: string; csrf: string };
  let authB: { cookie: string; csrf: string };
  let pairAlias: string;
  let clipAPath: string;
  let clipBPosPath: string;
  let clipBUnrelatedPath: string;

  before(async () => {
    tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'countershot-search-'));
    clipAPath = path.join(tmpBase, 'a.mp4');
    clipBPosPath = path.join(tmpBase, 'b-pos.mp4');
    clipBUnrelatedPath = path.join(tmpBase, 'b-unrelated.mp4');

    renderClip(clipAPath, makeRichToneExpr(1.0), 14);
    renderClip(clipBPosPath, makeRichToneExpr(3.5), 16); // lag B - A = +2500 ms
    renderClip(clipBUnrelatedPath, '0.4*sin(2*PI*260*t)+0.2*sin(2*PI*390*t)', 14);

    cluster = await startTestCluster({ dataRoot: tmpBase });
    authA = await login(cluster.aUrl, cluster.users.a.username, cluster.users.a.password);
    authB = await login(cluster.bUrl, cluster.users.b.username, cluster.users.b.password);

    const pA = await fetch(`${cluster.aUrl}/api/pairs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf, 'idempotency-key': 'sp-a' },
      body: JSON.stringify({ invitation: cluster.invitations.a, collectionAlias: 'alex-local', searchDisclosureVersion: DISCLOSURE_VERSION, featureProcessingConsent: true }),
    });
    pairAlias = ((await pA.json()) as { pairAlias: string }).pairAlias;
    await fetch(`${cluster.bUrl}/api/pairs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.bUrl, cookie: authB.cookie, 'x-csrf-token': authB.csrf, 'idempotency-key': 'sp-b' },
      body: JSON.stringify({ invitation: cluster.invitations.b, collectionAlias: 'jo-local', searchDisclosureVersion: DISCLOSURE_VERSION, featureProcessingConsent: true }),
    });
  });

  after(async () => {
    await cluster.stop();
    fs.rmSync(tmpBase, { recursive: true, force: true });
  });

  it('tries distinct bounded windows on weak evidence and keeps coordinates on the original request clock', async () => {
    const upload = await fetch(`${cluster.aUrl}/api/recordings`, {
      method: 'POST',
      headers: { 'content-type': 'video/mp4', origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf,
        'idempotency-key': 'bounded', 'x-collection-alias': 'alex-local' },
      body: new Uint8Array(fs.readFileSync(clipAPath)),
    });
    const { versionId } = await upload.json() as { versionId: string };
    const attempts: Record<string, unknown>[] = [];
    const wish = await startWishSearchOnA(cluster.stores.a.db, Date.now, {
      async putQueryOnC(_alias, payload) { attempts.push(payload); },
      async sendRequestToB() { return { state: 'weak' }; },
      async deleteQueryOnC() {},
    }, { pairAlias, versionId, startMs: 1000, endMs: 9000, selectedMs: 4500, confirmedQuestion: '' });
    assert.equal(wish.state, 'needs_input');
    assert.equal(wish.attemptsUsed, 3);
    assert.deepEqual(attempts.map(a => a.attempt), [1, 2, 3]);
    assert.equal(new Set(attempts.map(a => JSON.stringify(a.landmarks))).size, 3);
    for (const a of attempts) {
      assert.equal(a.lengthMs, 8000);
      assert.equal(a.instantMs, 3500);
      assert.ok(!('startMs' in a) && !('durationA' in a));
      assert.ok((a.landmarks as {tMs: number}[]).every(l => l.tMs >= 0 && l.tMs < 8000));
    }
  });

  it('produces one private review on B with generic waiting status on A, then misses honestly without the matching clip', async (t) => {
    // Upload unrelated clip to B first -> wish returns miss with no recurring work.
    const upUnrel = await fetch(`${cluster.bUrl}/api/recordings`, {
      method: 'POST',
      headers: { 'content-type': 'video/mp4', origin: cluster.bUrl, cookie: authB.cookie, 'x-csrf-token': authB.csrf, 'idempotency-key': 'b-unrel', 'x-collection-alias': 'jo-local', 'x-perspective-label': 'Wrong room' },
      body: new Uint8Array(fs.readFileSync(clipBUnrelatedPath)),
    });
    assert.equal(upUnrel.status, 201);

    const upA = await fetch(`${cluster.aUrl}/api/recordings`, {
      method: 'POST',
      headers: { 'content-type': 'video/mp4', origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf, 'idempotency-key': 'a-src', 'x-collection-alias': 'alex-local', 'x-perspective-label': 'Alex view' },
      body: new Uint8Array(fs.readFileSync(clipAPath)),
    });
    assert.equal(upA.status, 201);
    const recA = (await upA.json()) as { recordingId: string; versionId: string };

    const missRes = await fetch(`${cluster.aUrl}/api/wishes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf, 'idempotency-key': 'w-miss' },
      body: JSON.stringify({ pairAlias, versionId: recA.versionId, startMs: 1000, selectedMs: 4500, endMs: 9000, confirmedQuestion: 'Any match?' }),
    });
    assert.ok(missRes.status === 200 || missRes.status === 201);
    const missBody = (await missRes.json()) as { state: string; keepLooking: boolean };
    assert.ok(missBody.state === 'miss' || missBody.state === 'needs_input');
    assert.equal(missBody.keepLooking, false);

    // Upload matching clip to B -> new wish creates exactly one pending review on B; A sees waiting status only.
    const upMatch = await fetch(`${cluster.bUrl}/api/recordings`, {
      method: 'POST',
      headers: { 'content-type': 'video/mp4', origin: cluster.bUrl, cookie: authB.cookie, 'x-csrf-token': authB.csrf, 'idempotency-key': 'b-match', 'x-collection-alias': 'jo-local', 'x-perspective-label': 'Jo across room' },
      body: new Uint8Array(fs.readFileSync(clipBPosPath)),
    });
    assert.equal(upMatch.status, 201);

    // A failed review insert must roll back the corresponding candidate.
    const contributor = cluster.stores.b.db;
    contributor.exec(`CREATE TEMP TRIGGER reject_review BEFORE INSERT ON reviews
      BEGIN SELECT RAISE(ABORT, 'simulated write failure'); END`);
    try {
      const failed = await fetch(`${cluster.aUrl}/api/wishes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: cluster.aUrl, cookie: authA.cookie,
          'x-csrf-token': authA.csrf, 'idempotency-key': 'w-write-failure' },
        body: JSON.stringify({ pairAlias, versionId: recA.versionId, startMs: 1000, selectedMs: 4500, endMs: 9000 }),
      });
      assert.equal(((await failed.json()) as { state: string }).state, 'incomplete');
      assert.equal(contributor.prepare('SELECT COUNT(*) AS n FROM candidates').get()?.n, 0);
    } finally {
      contributor.exec('DROP TRIGGER reject_review');
    }

    // Lose the first response after each peer commits. The same alias and attempt
    // must be retried without creating another instruction, query or review.
    const originalFetch = globalThis.fetch;
    const lost = new Set<string>();
    const attempts: string[] = [];
    t.after(() => { globalThis.fetch = originalFetch; });
    globalThis.fetch = async (url, init) => {
      const response = await originalFetch(url, init);
      const route = new URL(String(url)).pathname;
      if (route === '/requests' || (init?.method === 'PUT' && route.startsWith('/queries/'))) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        assert.ok(!('startMs' in body) && !('durationA' in body));
        attempts.push(String(body.attempt));
        if (response.ok && !lost.has(route)) {
          lost.add(route);
          await response.arrayBuffer();
          throw new TypeError('Simulated lost acknowledgment');
        }
      }
      return response;
    };
    const hitRes = await originalFetch(`${cluster.aUrl}/api/wishes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.aUrl, cookie: authA.cookie, 'x-csrf-token': authA.csrf, 'idempotency-key': 'w-hit' },
      body: JSON.stringify({ pairAlias, versionId: recA.versionId, startMs: 1000, selectedMs: 4500, endMs: 9000, confirmedQuestion: 'Did you catch it?' }),
    });
    globalThis.fetch = originalFetch;
    assert.equal(lost.size, 2);
    assert.deepEqual(attempts, ['1', '1', '1', '1']);
    assert.ok(hitRes.status === 200 || hitRes.status === 201);
    const hitBody = (await hitRes.json()) as { wishId: string; state: string; statusMessage: string };
    assert.equal(hitBody.state, 'review');
    assert.equal(hitBody.statusMessage, 'Waiting for a reply');
    assert.equal('candidateId' in hitBody, false);

    const reviewsB = (await (await fetch(`${cluster.bUrl}/api/reviews`, { headers: { cookie: authB.cookie } })).json()) as {
      items: Array<{ reviewId: string; instantOnBMs: number; proposedStartMs: number; proposedEndMs: number; question: string }>;
    };
    assert.equal(reviewsB.items.length, 1);
    assert.equal(reviewsB.items[0]?.question, 'Did you catch it?');

    // Alex cannot fetch Jo's reviews.
    const aReviews = await fetch(`${cluster.aUrl}/api/reviews`, { headers: { cookie: authA.cookie } });
    assert.equal(aReviews.status, 404);
    const review = reviewsB.items[0]!;
    assert.ok(Math.abs(review.instantOnBMs - 7000) < 100);
    const detail = () => fetch(`${cluster.bUrl}/api/reviews/${review.reviewId}`, { headers: { cookie: authB.cookie } });
    assert.equal((await detail()).status, 200);

    // If A expires the request, even a still-pending B record must be hidden.
    const original = cluster.stores.a.db.prepare('SELECT deadline_at FROM wishes WHERE wish_id = ?').get(hitBody.wishId);
    cluster.stores.a.db.prepare('UPDATE wishes SET deadline_at = ? WHERE wish_id = ?').run(new Date(0).toISOString(), hitBody.wishId);
    assert.equal((await detail()).status, 404);
    cluster.stores.a.db.prepare('UPDATE wishes SET deadline_at = ? WHERE wish_id = ?').run(String(original?.deadline_at), hitBody.wishId);
    // A missing rival is an incomplete check, even with a strong cached winner.
    const rival = cluster.stores.b.db.prepare("SELECT version_id, private_path FROM recording_versions WHERE perspective_label = 'Wrong room'").get()!;
    fs.renameSync(String(rival.private_path), path.join(tmpBase, 'temporarily-offline.mp4'));
    const incomplete = await fetch(`${cluster.aUrl}/api/wishes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: cluster.aUrl, cookie: authA.cookie,
        'x-csrf-token': authA.csrf, 'idempotency-key': 'w-offline' },
      body: JSON.stringify({pairAlias, versionId: recA.versionId, startMs: 1000, selectedMs: 4500, endMs: 9000}),
    });
    assert.equal(((await incomplete.json()) as { state: string }).state, 'incomplete');
    fs.renameSync(path.join(tmpBase, 'temporarily-offline.mp4'), String(rival.private_path));

    const disconnect = await fetch(`${cluster.bUrl}/api/pairs/${pairAlias}`, {
      method: 'DELETE', headers: { origin: cluster.bUrl, cookie: authB.cookie, 'x-csrf-token': authB.csrf, 'if-match': '"1"' },
    });
    assert.equal(disconnect.status, 204);
    assert.equal((await detail()).status, 404);
    for (const [db, table] of [
      [cluster.stores.a.db, 'local_queries'], [cluster.stores.b.db, 'local_feature_index'],
      [cluster.stores.c.db, 'matcher_queries'],
    ] as const) {
      assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n, 0, table);
    }
    const wish = await fetch(`${cluster.aUrl}/api/wishes/${hitBody.wishId}`, { headers: { cookie: authA.cookie } });
    assert.equal(((await wish.json()) as {state: string}).state, 'closed');
    for (const {db} of [cluster.stores.a, cluster.stores.b]) {
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM outbox_events WHERE state = 'pending'").get()?.n, 0);
    }
  });
});
