// Sprites 2 HTTP API 2026-12-01. Run from a reviewed checkout with npm ci.
// No credentials or external requests in dry run. Operator inputs and state live outside the checkout.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { rolldown } from 'rolldown';

const sha = value => createHash('sha256').update(value).digest('hex');
function requireSafe(ok) { if (!ok) throw Error('Owner operation refused'); }

export async function artifact() {
  const build = await rolldown({input:'scripts/owner-agent.ts',platform:'node'});
  try {
    const {output}=await build.generate({format:'esm',sourcemap:false});
    const [chunk]=output;
    const allowed=['scripts/owner-agent.ts','server/personal-agent/worker.ts','server/personal-agent/protocol.ts',
      'server/media/compare.ts','server/media/features.ts','node_modules/fft.js/lib/fft.js'].map(f=>path.resolve(f));
    requireSafe(output.length===1 && chunk.type==='chunk' &&
      chunk.moduleIds.every(id=>id==='\0rolldown/runtime.js'||allowed.includes(id)) &&
      !chunk.dynamicImports.length && chunk.imports.every(id=>id.startsWith('node:')));
    const files={'owner.mjs':Buffer.from(chunk.code.replaceAll('\r\n','\n')),
      'thresholds.json':Buffer.from(fs.readFileSync('server/media/thresholds.json','utf8').replaceAll('\r\n','\n'))};
    const sums=Object.entries(files).map(([name,bytes])=>sha(bytes)+'  '+name).join('\n')+'\n';
    return {files,sums,digest:sha(sums)};
  } finally { await build.close(); }
}
