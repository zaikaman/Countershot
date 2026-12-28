import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { approved, review, type Save } from '../support/output.js';
import { ok, signIn } from '../support/release.js';
import { startTestCluster } from '../support/cluster.js';

test('T208 independently decode both delivered artifacts, including VFR, rotation and AAC padding', async (t) => {
  const f = await approved(t, true);
  let excerptPower = 0;
  for (const combined of [false, true]) {
    let s = await ok<Save>(f.offer(combined));
    let approvedBytes;
    if (combined) {
      const a = review(f.a, await ok<Save>(f.a('saves/' + s.saveId)));
      approvedBytes = await a.watch();
      await ok(a.decide('allow_transfer'));
      s = await ok<Save>(f.b(a.url));
    } else assert.equal(s.digest, f.cut.previewDigest);
    const b = review(f.b, s),
      bytes = await b.watch();
    if (approvedBytes) assert.deepEqual(bytes, approvedBytes);
    const responses = await Promise.all([b.decide('authorize_upload'), b.decide('authorize_upload')]);
    assert.ok(responses.some((r) => r.ok));
    assert.equal((await ok<Save>(f.b(b.url))).state, 'verified');
    const output = [...f.box.files.values()].at(-1)!;
    assert.deepEqual(output, bytes);
    const probe = execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_streams', '-show_chapters', '-show_format', '-of', 'json', 'pipe:0'],
      { input: output },
    ).toString();
    assert.doesNotMatch(probe, /Secret|"location|Confidential|rotation|marker\.mp4|Alex|Jo/);
    const info = JSON.parse(probe);
    assert.equal(info.streams.length, 2);
    assert.deepEqual(info.chapters, []);
    assert.equal(Number(info.format.duration), 6);
    const decode = (args: string[]) =>
      execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', ...args, 'pipe:1'], { input: output });
    const frames = decode([
      '-an',
      '-vf',
      'format=rgb24,scale=2:1:flags=area',
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
    ]);
    assert.equal(frames.length, 150 * 6);
    for (let i = 0; i < frames.length; i += 3) {
      assert.ok(frames[i]! < 30 && frames[i + 2]! > 150);
      assert.ok(
        combined && i % 6 === 0 ? frames[i + 1]! < 40 : frames[i + 1]! > 140,
        frames.subarray(0, 6).join(),
      );
    }
    const pcm = decode(['-vn', '-ac', '1', '-ar', '48000', '-f', 's16le']);
    const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
    assert.ok(samples.length >= 288000 && samples.length < 289024);
    const power = samples.reduce((sum, x) => sum + x * x, 0);
    if (!combined) {
      excerptPower = power;
      assert.ok(power > 0);
    } else assert.ok(power / excerptPower > 3.5 && power / excerptPower < 4.5);
    for (const edge of [samples.slice(0, 4800), samples.slice(-4800)])
      assert.ok(edge.every((x) => Math.abs(x) < 500));
    t.diagnostic(
      JSON.stringify({ combined, bytes: bytes.length, samples: samples.length, frames: frames.length / 6 }),
    );
  }
  assert.equal(f.box.writes, 2);
  assert.equal(f.box.files.size, 2);
  for (const role of ['a', 'b'] as const) {
    const dir = f.root + '/' + role + '/keepsakes';
    if (fs.existsSync(dir)) assert.deepEqual(fs.readdirSync(dir), []);
  }
});
test('T208 lost reply after commit survives restart and read-only reconciliation', async (t) => {
  const f = await approved(t),
    s = await ok<Save>(f.offer()),
    b = review(f.b, s);
  await b.watch();
  f.box.lost = true;
  f.box.blocked = true;
  assert.equal((await ok<Save>(b.decide('authorize_upload'))).state, 'checking');
  await f.cluster.stop();
  f.box.blocked = false;
  const restarted = await startTestCluster({ dataRoot: f.root, clock: f.clock, box: f.box });
  try {
    const owner = await signIn(restarted, 'b');
    assert.equal((await ok<Save>(owner(b.url))).state, 'verified');
    await review(owner, s).decide('authorize_upload');
    assert.equal(f.box.writes, 1);
  } finally {
    await restarted.stop();
  }
});
test('T208 mismatched readback and name conflict never overwrite or report success', async (t) => {
  const f = await approved(t);
  for (const conflict of [false, true]) {
    f.box.conflict = conflict;
    f.box.corrupt = !conflict;
    const s = await ok<Save>(f.offer()),
      b = review(f.b, s);
    await b.watch();
    assert.equal((await ok<Save>(b.decide('authorize_upload'))).state, 'checking');
    assert.equal((await ok<Save>(f.b(b.url))).state, 'checking');
  }
  assert.equal(f.box.writes, 2);
  assert.equal(f.box.files.size, 2);
});

test('T214 altered preview, changed source and cancellation never permit a write', async (t) => {
  const f = await approved(t);
  for (const cause of ['alter', 'cancel', 'source']) {
    const s = await ok<Save>(f.offer(true)),
      url = 'saves/' + s.saveId;
    const a = review(f.a, await ok<Save>(f.a(url)));
    await a.watch();
    if (cause === 'alter') {
      const file = f.root + '/a/keepsakes/' + s.saveId + '.mp4',
        bytes = fs.readFileSync(file);
      bytes[5] = 255;
      fs.writeFileSync(file, bytes);
      assert.equal((await a.decide('allow_transfer')).ok, false);
    } else if (cause === 'cancel') {
      const request = f.box.request;
      let cancel: Promise<Response> | undefined,
        checks = 0;
      f.box.request = async (path, init) => {
        if (path.includes('/folders/7654?') && ++checks === 4) {
          assert.ok(fs.existsSync(f.root + '/b/keepsakes/' + s.saveId + '.mp4'));
          cancel = f.b(url, 'DELETE', undefined, 1);
          await cancel;
        }
        return request(path, init);
      };
      await a.decide('allow_transfer');
      assert.ok((await cancel)?.ok);
      f.box.request = request;
    } else {
      await ok(a.decide('allow_transfer'));
      const b = review(f.b, await ok<Save>(f.b(url)));
      await b.watch();
      const original = f.cluster.stores.a.db.prepare('SELECT private_path FROM recording_versions').get();
      fs.appendFileSync(String(original!.private_path), 'changed');
      assert.equal((await b.decide('authorize_upload')).ok, false);
    }
    assert.equal(f.box.writes, 0);
    for (const { db, role } of [f.cluster.stores.a, f.cluster.stores.b]) {
      // Cancellation may resolve on A before the interrupted inspector on B exits.
      const deadline = performance.now() + 3000;
      while (
        performance.now() < deadline &&
        db
          .prepare("SELECT 1 FROM cleanup_obligations WHERE scope_key=? AND status!='verified'")
          .get('save:' + s.saveId)
      )
        await new Promise((resolve) => setTimeout(resolve, 25));
      const rows = db
        .prepare('SELECT status,target_ref,trigger_at,verified_at FROM cleanup_obligations WHERE scope_key=?')
        .all('save:' + s.saveId);
      assert.ok(rows.length);
      for (const row of rows) {
        assert.equal(row.status, 'verified', cause + ' ' + role);
        assert.ok(Date.parse(String(row.verified_at)) - Date.parse(String(row.trigger_at)) < 900000);
        assert.equal(fs.existsSync(String(row.target_ref).slice(5)), false);
      }
    }
  }
});
