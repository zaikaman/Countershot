import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DISCLOSURE_VERSION } from '../../server/store/pairs.js';
import { startTestCluster, type TestCluster } from './cluster.js';

export const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

const TEST_MEDIA_CACHE_DIR = path.join(os.tmpdir(), 'countershot-test-media-cache');
let cachedFfmpegVersion: string | undefined;

function getFfmpegVersionSignature(): string {
  if (!cachedFfmpegVersion) {
    try {
      cachedFfmpegVersion = execFileSync('ffmpeg', ['-version'], {
        encoding: 'utf8',
        windowsHide: true,
      })
        .split(/\r?\n/, 1)[0]
        ?.trim() ?? 'unknown';
    } catch {
      cachedFfmpegVersion = 'unknown';
    }
  }
  return cachedFfmpegVersion;
}

export function cachedSyntheticMp4(keyInput: unknown, outPath: string, generate: (targetPath: string) => void): string {
  if (process.env.COUNTERSHOT_NO_TEST_CACHE === '1') {
    generate(outPath);
    return outPath;
  }
  const key = createHash('sha256')
    .update(JSON.stringify({ platform: process.platform, ffmpeg: getFfmpegVersionSignature(), keyInput }))
    .digest('hex')
    .slice(0, 24);
  fs.mkdirSync(TEST_MEDIA_CACHE_DIR, { recursive: true });
  const cachedFile = path.join(TEST_MEDIA_CACHE_DIR, `${key}.mp4`);
  const cachedShaFile = path.join(TEST_MEDIA_CACHE_DIR, `${key}.sha256`);

  if (fs.existsSync(cachedFile) && fs.existsSync(cachedShaFile)) {
    try {
      const expectedSha = fs.readFileSync(cachedShaFile, 'utf8').trim();
      if (/^[0-9a-f]{64}$/.test(expectedSha) && digest(fs.readFileSync(cachedFile)) === expectedSha) {
        fs.copyFileSync(cachedFile, outPath);
        return outPath;
      }
    } catch {
      // Corrupt or mid-write cache entry; fall through to rebuild.
    }
  }

  const tmpTag = `${key}.${process.pid}.${randomUUID()}`;
  const tmpFile = path.join(TEST_MEDIA_CACHE_DIR, `${tmpTag}.mp4`);
  const tmpShaFile = path.join(TEST_MEDIA_CACHE_DIR, `${tmpTag}.sha256`);
  try {
    generate(tmpFile);
    const actualSha = digest(fs.readFileSync(tmpFile));
    fs.writeFileSync(tmpShaFile, actualSha, 'utf8');
    fs.copyFileSync(tmpFile, outPath);
    try {
      fs.renameSync(tmpFile, cachedFile);
      fs.renameSync(tmpShaFile, cachedShaFile);
    } catch {
      // Parallel worker already committed this key or destination locked; local outPath is already valid.
    }
  } finally {
    fs.rmSync(tmpFile, { force: true });
    fs.rmSync(tmpShaFile, { force: true });
  }
  return outPath;
}

const MARKERS_IMPL_HASH = createHash('sha256').update(markers.toString()).digest('hex');

// White and a high-frequency marker outside [4,10), blue and a nonperiodic test signal inside.
// Add spoken markers using the offline system voice on the Windows verification host.
export function markers(root: string, complex = false, rate = '25', secondView = false) {
  const file = path.join(root, complex ? 'delayed.mp4' : 'marker.mp4');
  return cachedSyntheticMp4(
    { kind: 'markers', impl: MARKERS_IMPL_HASH, complex, rate, secondView },
    file,
    (targetPath) => {
      const buildDir = fs.mkdtempSync(path.join(TEST_MEDIA_CACHE_DIR, 'build-'));
      try {
        const innerFile = path.join(buildDir, 'marker.mp4');
        const speech = complex && process.platform === 'win32';
        if (speech)
          execFileSync(
            'powershell.exe',
            [
              '-NoProfile',
              '-Command',
              "Add-Type -AssemblyName System.Speech; $voice=New-Object System.Speech.Synthesis.SpeechSynthesizer; $voice.SetOutputToWaveFile($env:MARKER_PATH); $voice.Speak('outside'); $voice.Dispose()",
            ],
            {
              windowsHide: true,
              env: { ...process.env, MARKER_PATH: path.join(buildDir, 'outside.wav') },
            },
          );
        fs.writeFileSync(path.join(buildDir, 'hidden.srt'), '1\n00:00:04,000 --> 00:00:06,000\nConfidential\n');
        fs.writeFileSync(
          path.join(buildDir, 'tags.txt'),
          ';FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=4000\nEND=5000\ntitle=Secret\n',
        );
        const pattern = [420, 780, 1140, 560, 1420, 880, 620, 1290, 490, 1020]
          .map(
            (f, i) =>
              'between(t,' +
              (4.2 + i * 0.56) +
              ',' +
              (4.5 + i * 0.56) +
              ')*' +
              (secondView ? 0.25 : 0.5) +
              '*sin(2*PI*' +
              f +
              '*t)',
          )
          .join('+');
        execFileSync(
          'ffmpeg',
          [
            '-v',
            'error',
            '-f',
            'lavfi',
            '-i',
            `color=${secondView ? 'cyan' : 'blue'}:s=160x120:r=${rate}:d=12,drawbox=color=white:t=fill:enable='lt(t,4)+gte(t,10)'`,
            '-f',
            'lavfi',
            '-i',
            "aevalsrc='" +
              pattern +
              '+0.6*(lt(t,' +
              (complex ? 3.87 : 3.99) +
              ')+gte(t,' +
              (complex ? 9.89 : 10.01) +
              "))*sin(2*PI*6300*t)':s=48000:d=12",
            '-i',
            'hidden.srt',
            '-i',
            'tags.txt',
            ...(speech
              ? [
                  '-i',
                  'outside.wav',
                  '-filter_complex',
                  '[4:a]asplit[l][r];[l]adelay=2980:all=1[left];[r]adelay=10050:all=1[right];[1:a][left][right]amix=inputs=3:normalize=0[markers]',
                ]
              : []),
            '-map',
            '0:v',
            '-map',
            speech ? '[markers]' : '1:a',
            '-map',
            '1:a',
            '-map',
            '2:s',
            '-map_chapters',
            '3',
            '-metadata',
            'title=Secret',
            '-metadata',
            'location=+27.0000+085.0000/',
            ...(complex ? ['-vf', "select='if(between(t,5,7),mod(n,2),1)'", '-fps_mode:v', 'vfr'] : []),
            '-c:v',
            'libx264',
            '-g',
            '300',
            '-sc_threshold',
            '0',
            '-c:s',
            'mov_text',
            '-c:a',
            'aac',
            innerFile,
          ],
          { cwd: buildDir, windowsHide: true },
        );
        if (!complex) {
          fs.copyFileSync(innerFile, targetPath);
          return;
        }
        execFileSync(
          'ffmpeg',
          [
            '-v',
            'error',
            '-display_rotation:v:0',
            '90',
            '-i',
            innerFile,
            '-itsoffset',
            '0.12',
            '-i',
            innerFile,
            '-map',
            '0:v',
            '-map',
            '1:a',
            '-map',
            '0:s',
            '-c',
            'copy',
            targetPath,
          ],
          { windowsHide: true },
        );
      } finally {
        fs.rmSync(buildDir, { recursive: true, force: true, maxRetries: 3 });
      }
    },
  );
}

export async function signIn(cluster: TestCluster, role: 'a' | 'b') {
  const origin = role === 'a' ? cluster.aUrl : cluster.bUrl;
  const { username, password } = cluster.users[role];
  const login = await fetch(origin + '/api/session', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const cookie = login.headers.get('set-cookie')!.split(';')[0]!;
  const { csrfToken } = (await login.json()) as { csrfToken: string };
  return (
    url: string,
    method = 'GET',
    body?: unknown,
    tag?: number | string,
    extra: Record<string, string> = {},
  ) =>
    fetch(origin + '/api/' + url, {
      method,
      headers: {
        origin,
        cookie,
        'x-csrf-token': csrfToken,
        'idempotency-key': randomUUID(),
        'content-type': body instanceof Buffer ? 'video/mp4' : 'application/json',
        ...(tag ? { 'if-match': '"' + tag + '"' } : {}),
        ...extra,
      },
      ...(body !== undefined
        ? { body: body instanceof Buffer ? new Uint8Array(body) : JSON.stringify(body) }
        : {}),
    });
}

export async function ok<T>(response: Promise<Response>): Promise<T> {
  const r = await response;
  if (!r.ok) assert.fail(r.status + ' ' + (await r.text()));
  return (await r.json()) as T;
}

export type Preview = {
  revision: number;
  previewDigest: string;
  durationMs: number;
  startMs: number;
  endMs: number;
  previewedAt: string | null;
};
export type Release = {
  grantAlias: string;
  grantRevision: number;
  startA: number;
  sourceLagMs: number;
  durationMs: number;
  label: string;
};
export async function fixture(
  t: { after(cleanup: () => Promise<void>): void },
  complex = false,
  rate = '25',
  box?: import('../../server/integrations/box.js').BoxSource,
  distinctViews = false,
) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'us2-'));
  let stop: TestCluster['stop'] | undefined = undefined;
  t.after(async () => {
    try {
      await stop?.();
    } finally {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    }
  });
  const file = markers(root, complex, rate);
  const bytes = fs.readFileSync(file);
  let now = Date.now();
  const clock = () => now;
  const cluster = await startTestCluster({ dataRoot: root, clock, ...(box && { box }) });
  stop = cluster.stop;
  const a = await signIn(cluster, 'a'),
    b = await signIn(cluster, 'b');
  for (const role of ['a', 'b'] as const) {
    await ok(
      (role === 'a' ? a : b)('pairs', 'POST', {
        invitation: cluster.invitations[role],
        collectionAlias: role === 'a' ? 'alex-local' : 'jo-local',
        searchDisclosureVersion: DISCLOSURE_VERSION,
        featureProcessingConsent: true,
      }),
    );
  }
  const { pairAlias } = await ok<{ pairAlias: string }>(a('pairs/current'));
  const { versionId } = await ok<{ versionId: string }>(
    a('recordings', 'POST', bytes, undefined, { 'x-collection-alias': 'alex-local' }),
  );
  const other = path.join(root, 'other');
  if (distinctViews) fs.mkdirSync(other);
  const jo = distinctViews ? fs.readFileSync(markers(other, complex, rate, true)) : bytes;
  const source = await ok<{ versionId: string; recordingId: string }>(
    b('recordings', 'POST', jo, undefined, { 'x-collection-alias': 'jo-local' }),
  );
  const request = async () => {
    const w = await ok<{ wishId: string; state: string }>(
      a('wishes', 'POST', {
        pairAlias,
        versionId,
        startMs: 3000,
        selectedMs: 7000,
        endMs: 11000,
        confirmedQuestion: 'See the cue?',
      }),
    );
    assert.equal(w.state, 'review');
    const { items } = await ok<{ items: { reviewId: string; wishAlias: string; deadlineAt: string }[] }>(
      b('reviews'),
    );
    const item = items.find((i) => i.wishAlias === w.wishId)!;
    const review = 'reviews/' + item.reviewId,
      wish = 'wishes/' + w.wishId;
    const trim = { startMs: 4000, endMs: 10000, expiry: item.deadlineAt, label: 'Side view' };
    const preview = (edits = {}, revision = 1) =>
      ok<Preview>(b(review + '/preview', 'POST', { ...trim, ...edits }, revision));
    const ack = (p: Preview) =>
      b(
        review + '/acknowledge',
        'POST',
        { reviewRevision: p.revision, previewDigest: p.previewDigest },
        p.revision,
      );
    const approval = (p: Preview) => ({
      decision: 'approve',
      reviewRevision: p.revision,
      previewDigest: p.previewDigest,
      recipientLabel: 'Alex',
      rights: 'playback',
      subjectConfirmed: true,
      previewConfirmed: true,
    });
    const prepare = async (edits = {}) => {
      const p = await preview(edits);
      assert.equal((await b(review + '/media?revision=' + p.revision)).status, 200);
      await ok(ack(p));
      return p;
    };
    const approve = async (p: Preview) => ok(b(review + '/decision', 'POST', approval(p), p.revision));
    const ready = async () => {
      const r = await a(wish);
      const { state, release } = (await r.json()) as { state: string; release: Release };
      assert.equal(state, 'ready');
      const playId = randomUUID(),
        tag = r.headers.get('etag')!.replaceAll('"', '');
      const action = (sequence = 1, overrides = {}) =>
        a(
          wish + '/playback',
          'POST',
          {
            action: sequence === 1 ? 'start' : 'renew',
            grantAlias: release.grantAlias,
            grantRevision: release.grantRevision,
            playId,
            sequence,
            ...overrides,
          },
          tag,
        );
      const media = (method = 'GET', range?: string) =>
        a(wish + '/media', method, undefined, undefined, range ? { range } : {});
      return { release, action, media, playId, tag };
    };
    return { review, wish, preview, trim, ack, approval, prepare, approve, ready };
  };
  return {
    a,
    b,
    source,
    cluster,
    root,
    bytes,
    clock,
    advance: (ms: number) => {
      now += ms;
    },
    pairAlias,
    request,
    ...(await request()),
  };
}
