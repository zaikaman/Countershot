import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';

// Node built-ins only. The account, visitor, private state and credentials stay outside.
const files = [
  'dist/scripts/speech-adapter.js',
  'dist/server/integrations/speech-wire.js',
  'dist/shared/memory.js',
];
const manifest = files.map(path => {
  if (!lstatSync(path).isFile()) throw Error('Invalid speech input');
  return createHash('sha256').update(readFileSync(path)).digest('hex') + '  ' + path;
});
writeFileSync('dist/speech.sha256', manifest.join('\n') + '\n');
execFileSync('tar', ['-czf', 'dist/speech.tgz', ...files, 'dist/speech.sha256']);
console.log('Speech manifest', createHash('sha256').update(readFileSync('dist/speech.sha256')).digest('hex'));
