import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import type { IncomingHttpHeaders } from 'node:http';
import { INPUT_MAX_BYTES, MediaError } from './limits.js';
import { probeMediaFile, type MediaProbeInfo } from './probe.js';

export interface StreamImportResult {
  finalPath: string;
  byteSize: number;
  sha256: string;
  probe: MediaProbeInfo;
}

/**
 * Streams a raw video/mp4 body directly to an exclusive temporary file while counting exact bytes
 * and hashing in flight. Refuses files >= 30 MiB (31,457,280 bytes), verifies with ffprobe, and
 * atomically publishes into `<mediaDir>` only after probe passes. Cleans up temp files on every failure.
 */
export async function streamImportMp4(
  req: Readable & { headers: IncomingHttpHeaders },
  options: { mediaDir: string; maxBytes?: number; allowSilentLibraryVideo?: boolean },
): Promise<StreamImportResult> {
  const maxBytes = options.maxBytes ?? INPUT_MAX_BYTES;
  const contentType = String(req.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (contentType !== 'video/mp4') {
    throw new MediaError(
      'unsupported_media',
      `Unsupported Content-Type "${contentType || 'missing'}". Upload raw video/mp4 bytes.`,
      'Select a normal-speed MP4 (H.264/AAC) recording under 30 MiB.',
    );
  }

  const declaredLength = req.headers['content-length'];
  if (declaredLength !== undefined) {
    const parsed = Number(declaredLength);
    if (Number.isFinite(parsed) && parsed >= maxBytes) {
      throw new MediaError(
        'oversized_media',
        `File is ${parsed} bytes; recordings must be strictly below ${maxBytes} bytes (30 MiB).`,
        'Trim or re-export the recording under 30 MiB and try again.',
      );
    }
  }

  fs.mkdirSync(options.mediaDir, { recursive: true });
  const tempPath = path.join(options.mediaDir, `.upload-${crypto.randomUUID()}.tmp`);
  const hash = crypto.createHash('sha256');
  let byteSize = 0;

  let writeStream: fs.WriteStream | null = null;
  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        req.unpipe();
        req.resume();
        if (writeStream) {
          writeStream.destroy();
        }
        reject(err);
      };

      writeStream = fs.createWriteStream(tempPath, { flags: 'wx', mode: 0o600 });
      writeStream.on('error', (err) => fail(err));
      req.on('error', (err) => fail(err));
      req.on('aborted', () => fail(new MediaError('unreadable_media', 'Upload was interrupted.', 'Retry the upload.')));

      req.on('data', (chunk: Buffer) => {
        if (settled) return;
        byteSize += chunk.length;
        if (byteSize >= maxBytes) {
          fail(
            new MediaError(
              'oversized_media',
              `Upload reached ${maxBytes} bytes (30 MiB exclusive limit).`,
              'Trim or re-export the recording strictly under 30 MiB and try again.',
            ),
          );
          return;
        }
        hash.update(chunk);
        const ok = writeStream!.write(chunk);
        if (!ok) {
          req.pause();
          writeStream!.once('drain', () => {
            if (!settled) req.resume();
          });
        }
      });

      req.on('end', () => {
        if (settled) return;
        writeStream!.end(() => {
          if (settled) return;
          settled = true;
          resolve();
        });
      });
    });

    if (byteSize < 16) {
      throw new MediaError(
        'unreadable_media',
        'Uploaded recording is empty or truncated.',
        'Choose a complete MP4 (H.264/AAC) file.',
      );
    }

    const probe = await probeMediaFile(tempPath, { inputMaxBytes: maxBytes }, {
      allowSilentLibraryVideo: options.allowSilentLibraryVideo === true,
    });
    const sha256 = hash.digest('hex');
    const finalPath = path.join(options.mediaDir, `rec-${crypto.randomUUID()}.mp4`);
    fs.renameSync(tempPath, finalPath);

    return { finalPath, byteSize, sha256, probe };
  } catch (err) {
    try {
      if (fs.existsSync(tempPath)) {
        fs.rmSync(tempPath, { force: true });
      }
    } catch {
      // Best-effort temp cleanup.
    }
    throw err;
  }
}
