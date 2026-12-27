import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const webRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(webRoot, '..');

export default defineConfig(({ mode }) => {
  const isSample = mode === 'sample';

  return {
    root: webRoot,
    base: isSample ? '/sample/' : '/',
    envPrefix: 'VITE_',
    plugins: [react()],
    resolve: {
      alias: {
        '@shared': path.resolve(repoRoot, 'shared'),
      },
    },
    build: {
      outDir: path.resolve(repoRoot, isSample ? 'dist/web-sample' : 'dist/web'),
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
