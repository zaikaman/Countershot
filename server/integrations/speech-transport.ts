import type { SpeechProvider } from './partners.js';
import { listenPath, pcmType, signature, speechPath, validAudio } from './speech-wire.js';

export const adapterOrigin = 'https://countershot-account-adapter-2qpm.sprites.app';

export async function transcribe(config: SpeechProvider, pcm: Uint8Array, language: string,
  signal: AbortSignal, operation: string, deadline: number) {
  signal.throwIfAborted();
  if (!validAudio(language, pcm.byteLength)) throw Error('Invalid speech input');
  const send = config.send ?? fetch;
  const options = { method: 'POST', redirect: 'error', signal, body: new Uint8Array(pcm) } as const;
  if (config.transport === 'sprite') {
    const expires = Math.min(deadline - 5000, Date.now() + 80000);
    if (config.origin !== adapterOrigin || expires <= Date.now()) throw Error('Speech route unavailable');
    return send(adapterOrigin + speechPath, {
      ...options,
      headers: {
        authorization: 'Bearer ' + config.token, 'content-type': pcmType,
        'x-speech-operation': operation, 'x-speech-expires': String(expires),
        'x-speech-language': language,
        'x-speech-signature': signature(config.signingKey, operation, expires, language, pcm).toString('hex'),
      },
    });
  }
  return send('https://api.deepgram.com' + listenPath(language), {
    ...options, headers: { authorization: 'Token ' + config.key, 'content-type': pcmType },
  });
}
