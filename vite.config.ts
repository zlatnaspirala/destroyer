import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';

function resolveDynamicCacheVersion(): { appVersion: string; cacheId: string; cacheSeq: number } {
  const g = globalThis as typeof globalThis & {
    __destroyerCacheMeta?: { appVersion: string; cacheId: string; cacheSeq: number };
  };
  if (g.__destroyerCacheMeta) {
    return g.__destroyerCacheMeta;
  }

  let baseVersion = '1.0.0';
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const pkgRaw = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
    if (typeof pkgRaw?.version === 'string' && pkgRaw.version.trim()) {
      baseVersion = pkgRaw.version.trim();
    }
  } catch {
    // keep default
  }

  const versionFile = path.resolve(process.cwd(), 'cache-version.json');
  const workerFile = path.resolve(process.cwd(), 'public', 'cache-worker.js');
  let maxPrevSeq = 0;

  try {
    if (fs.existsSync(versionFile)) {
      const parsed = JSON.parse(fs.readFileSync(versionFile, 'utf-8'));
      const prevSeq = Number(parsed?.cacheSeq);
      if (Number.isFinite(prevSeq) && prevSeq >= 1) {
        maxPrevSeq = Math.max(maxPrevSeq, Math.floor(prevSeq));
      }
    }
  } catch {
    // ignore malformed json
  }

  let workerContent = '';
  try {
    if (fs.existsSync(workerFile)) {
      workerContent = fs.readFileSync(workerFile, 'utf-8');
      const m = workerContent.match(/var\s+cacheVersion\s*=\s*(\d+)\s*;/);
      if (m) {
        const wSeq = Number(m[1]);
        if (Number.isFinite(wSeq) && wSeq >= 1) {
          maxPrevSeq = Math.max(maxPrevSeq, Math.floor(wSeq));
        }
      }
    }
  } catch {
    // ignore read error
  }

  const nextSeq = maxPrevSeq + 1;

  try {
    fs.writeFileSync(
      versionFile,
      JSON.stringify({ version: baseVersion, cacheSeq: nextSeq }, null, 2) + '\n',
      'utf-8'
    );
  } catch {
    // ignore write error
  }

  try {
    if (workerContent && /var\s+cacheVersion\s*=\s*\d+\s*;/.test(workerContent)) {
      const updatedWorker = workerContent.replace(
        /var\s+cacheVersion\s*=\s*\d+\s*;/,
        `var cacheVersion = ${nextSeq};`
      );
      if (updatedWorker !== workerContent) {
        fs.writeFileSync(workerFile, updatedWorker, 'utf-8');
      }
    }
  } catch {
    // ignore worker sync error
  }

  const appVersion = `${baseVersion}.${nextSeq}`;
  const cacheId = `destroyer-engine-cache-v${nextSeq}`;
  g.__destroyerCacheMeta = { appVersion, cacheId, cacheSeq: nextSeq };
  return g.__destroyerCacheMeta;
}

const { appVersion: APP_VERSION, cacheId: CACHE_ID } = resolveDynamicCacheVersion();

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __CACHE_ID__: JSON.stringify(CACHE_ID),
  },
  plugins: [react(), tailwindcss()],
  assetsInclude: ['**/*.glb', '**/*.gltf', '**/*.fbx', '**/*.bvh'],
  server: {
    port: 3000,
    host: '0.0.0.0',
    strictPort: true,
    allowedHosts: true,
    watch: {
      ignored: ['**/cache-version.json', '**/public/cache-worker.js', '**/data/**'],
    },
  },
});
