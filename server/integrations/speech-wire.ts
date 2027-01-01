import { createHmac } from 'node:crypto';
import { speechLanguages } from '../../shared/memory.js';

export const maxPcm = 19_200_000;
export const speechPath = '/speech';
export const pcmType = 'application/octet-stream';

export function validAudio(language: string, length: number) {
  return Object.hasOwn(speechLanguages, language) && Number.isSafeInteger(length) &&
    length > 0 && length <= maxPcm && length % 2 === 0;
}

// The same fixed operation is used with either credential boundary.
export function listenPath(language: string) {
  return '/v1/listen?' + new URLSearchParams({
    model: 'nova-3', language, encoding: 'linear16', channels: '1', sample_rate: '16000',
    punctuate: 'true', utterances: 'true', mip_opt_out: 'true',
  });
}

export function signature(key: string, id: string, expires: number, language: string, pcm: Uint8Array) {
  return createHmac('sha256', Buffer.from(key, 'hex'))
    .update(['countershot-account-v1', 'POST', speechPath, id, expires, language, pcm.byteLength, ''].join('\n'))
    .update(pcm).digest();
}

export async function readSpeechBody(response: Response, limit = 3_000_000) {
  if (response.status !== 200 || response.redirected || !response.body ||
      !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '') ||
      Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw Error('Invalid speech response');
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    if ((size += chunk.byteLength) > limit) throw Error('Speech response limit');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}
