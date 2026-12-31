import process from 'node:process';
import { rolldown } from 'rolldown';
import { createHash } from 'node:crypto';
import fs from 'node:fs';

// The public image only receives this closed module graph. Guard even accidental
// attempts to invoke a provider from a shared search or consent path.
const bundle = await rolldown({
  input: 'dist/server/sample-main.js',
  platform: 'node',
  external: ['express', 'fft.js'],
  plugins: [
    {
      name: 'fixture-only',
      load(id) {
        const name = id.replaceAll('\\', '/');
        if (name.endsWith('/agent/model.js'))
          return 'export function planWindows(){throw Error("Local ranking only")}';
        if (name.endsWith('/agent/planner.js'))
          return `export const plannerVersion='isolated',strategies=[];
            export function planSearch(){throw Error("Agent unavailable in the isolated exercise")}`;
        if (name.endsWith('/integrations/box-download.js'))
          return "export function downloadVersion(){throw Error('Local recordings only')}";
        if (name.endsWith('/integrations/box.js'))
          return `
     export function verifyVersion(){throw Error('Local recordings only')}
     export async function verifyCached(db,_clock,source,id){
       if(source||db.prepare('SELECT 1 FROM observations WHERE local_version=?').get(id))throw Error('Local recordings only')
     }`;
      },
      generateBundle(_options, output) {
        for (const entry of Object.values(output)) {
          if (entry.type !== 'chunk') continue;
          if (/(?<!\.)\bfetch\s*\(|node:https|peer-client|api\.box\.com|api\.pinecone\.io/.test(entry.code))
            throw Error('Private dependency in sample');
        }
      },
    },
  ],
});
await bundle.write({ file: 'dist/sample/server.mjs', format: 'esm' });
await bundle.close();
fs.copyFileSync('dist/server/media/thresholds.json', 'dist/sample/thresholds.json');
fs.copyFileSync('dist/server/store/schema.sql', 'dist/sample/schema.sql');
const version = 'dist/web-sample/version.json';
const client = JSON.parse(fs.readFileSync(version, 'utf8'));
const inputs = createHash('sha256').update(client.artifact);
for (const name of [
  'dist/sample/server.mjs',
  'dist/sample/schema.sql',
  'dist/sample/thresholds.json',
  'fixtures/cleared/manifest.json',
  'package-lock.json',
  'infra/sample.Dockerfile',
  'infra/sample.Dockerfile.dockerignore',
  'fly.sample.toml',
]) {
  inputs.update(name).update(fs.readFileSync(name));
}
client.buildId = process.env.COUNTERSHOT_BUILD_ID ?? 'local-' + inputs.digest('hex').slice(0, 16);
fs.writeFileSync(version, JSON.stringify(client));
fs.writeFileSync('dist/sample/release.json', JSON.stringify(client));
