#!/usr/bin/env node
// Deterministic build: copies static assets and bundles browser TypeScript with esbuild into dist/.
// dist/ is generated and git-ignored. The Workers themselves are bundled by Wrangler at dev/deploy time.
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => resolve(root, ...p);

for (const dir of ['dist/public', 'dist/admin']) {
  rmSync(at(dir), { recursive: true, force: true });
  mkdirSync(at(dir), { recursive: true });
}

// Public site: assets (css, fonts, icons, theme-init.js, licences) and root files (robots.txt, _headers).
cpSync(at('apps/public/assets'), at('dist/public/assets'), { recursive: true });
cpSync(at('apps/public/static'), at('dist/public'), { recursive: true });
// Leaflet's stylesheet and images, self-hosted and loaded only when the map is opened (no third-party request).
mkdirSync(at('dist/public/assets/vendor/leaflet'), { recursive: true });
cpSync(at('node_modules/leaflet/dist/leaflet.css'), at('dist/public/assets/vendor/leaflet/leaflet.css'));
cpSync(at('node_modules/leaflet/dist/images'), at('dist/public/assets/vendor/leaflet/images'), { recursive: true });

await build({
  entryPoints: {
    theme: at('apps/public/src/client/theme.ts'),
    menu: at('apps/public/src/client/menu.ts'),
    explore: at('apps/public/src/client/explore.ts'),
    map: at('apps/public/src/client/map.ts'),
    contribute: at('apps/public/src/client/contribute.ts'),
  },
  outdir: at('dist/public/assets/js'),
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'warning',
  tsconfig: at('apps/public/tsconfig.client.json'),
});

console.log('build: dist/public ready (admin assets arrive in phase P4).');
