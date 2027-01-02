import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const webRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(webRoot, '..');

export default defineConfig(({ mode }) => {
  const isSample = mode === 'sample';
  const isDemo = mode === 'demo';

  return {
    root: webRoot,
    base: isSample ? '/sample/' : '/',
    envPrefix: 'VITE_',
    plugins: [
      react(),
      !isSample && !isDemo && {
        name: 'opening-frame',
        transformIndexHtml: {
          order: 'pre',
          handler: (html) => html
            .replace('</head>', '<link rel="stylesheet" href="/src/opening.css" /></head>')
            .replace('<!-- opening -->', readFileSync(path.join(webRoot, 'opening.html'), 'utf8')),
        },
      },
      (isSample || isDemo) && {
        name: 'isolated-entry',
        transformIndexHtml: {
          order: 'pre',
          handler: (html) => html.replace('/src/main.tsx', isDemo ? '/src/DemoEntry.tsx' : '/src/Sample.tsx'),
        },
      },
      (isSample || isDemo) && {
        name: 'isolated-release',
        generateBundle(_options, bundle) {
          const hash = createHash('sha256');
          for (const name of Object.keys(bundle).sort()) {
            if (isDemo && !/\.(html|css|js|woff2|svg)$/.test(name))
              throw Error('Unexpected static demo asset');
            const file = bundle[name]!;
            hash.update(name).update(file.type === 'chunk' ? file.code : file.source);
          }
          const artifact = hash.digest('hex');
          const buildId = process.env.COUNTERSHOT_BUILD_ID ?? 'local-' + artifact.slice(0, 12);
          if (!/^[a-zA-Z0-9_.-]{1,100}$/.test(buildId)) throw Error('Invalid build ID');
          this.emitFile({
            type: 'asset',
            fileName: 'version.json',
            source: JSON.stringify({ role: isDemo ? 'demo' : 'sample', buildId, artifact }),
          });
        },
      },
    ],
    resolve: {
      alias: {
        '@shared': path.resolve(repoRoot, 'shared'),
        // The visitor package serves only verified public media from the account build.
        ...(isDemo && { './landingMedia': path.resolve(repoRoot, 'shared/landing-media.ts') }),
      },
    },
    build: {
      // Ship the notice with the bundled tours, within the visitor asset allowlist.
      ...(!isSample && {
        rolldownOptions: {
          output: {
            postBanner: '/*! Driver.js\n' + readFileSync(path.join(repoRoot, 'node_modules/driver.js/license'), 'utf8') + '\n*/',
          },
        },
      }),
      outDir: path.resolve(repoRoot, isDemo ? 'dist/web-demo' : isSample ? 'dist/web-sample' : 'dist/web'),
      ...(isDemo ? { assetsInlineLimit: 0 } : {}),
      emptyOutDir: true,
      sourcemap: false,
      assetsDir: 'assets',
    },
    server: {
      port: isSample ? 4104 : 5173,
      strictPort: true,
      fs: {
        strict: true,
        allow: [webRoot, path.resolve(repoRoot, 'shared')],
      },
    },
  };
});
