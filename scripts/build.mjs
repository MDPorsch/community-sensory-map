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

// MapLibre's stylesheet and its worker (a separate file: the policy allows scripts and workers from this site only, never blobs),
// self-hosted and loaded only when the vector map is opened.
mkdirSync(at('dist/public/assets/vendor/maplibre'), { recursive: true });
cpSync(at('node_modules/maplibre-gl/dist/maplibre-gl.css'), at('dist/public/assets/vendor/maplibre/maplibre-gl.css'));
cpSync(at('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'), at('dist/public/assets/vendor/maplibre/maplibre-gl-worker.mjs'));

await build({
  entryPoints: {
    theme: at('apps/public/src/client/theme.ts'),
    menu: at('apps/public/src/client/menu.ts'),
    explore: at('apps/public/src/client/explore.ts'),
    map: at('apps/public/src/client/map.ts'),
    'map-gl': at('apps/public/src/client/map-gl.ts'),
    contribute: at('apps/public/src/client/contribute.ts'),
    request: at('apps/public/src/client/request.ts'),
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

// Staff area: the same design system (stylesheet, fonts, favicon, appearance scripts) plus its own additions. Served only after
// the admin Worker has verified the person (assets are Worker-first), never publicly.
cpSync(at('apps/public/assets/css'), at('dist/admin/assets/css'), { recursive: true });
cpSync(at('apps/admin/assets/css/admin.css'), at('dist/admin/assets/css/admin.css'));
cpSync(at('apps/public/assets/fonts'), at('dist/admin/assets/fonts'), { recursive: true });
cpSync(at('apps/public/assets/favicon.svg'), at('dist/admin/assets/favicon.svg'));
cpSync(at('apps/public/assets/js/theme-init.js'), at('dist/admin/assets/js/theme-init.js'));
cpSync(at('apps/public/assets/LICENSE-lucide-ISC.txt'), at('dist/admin/assets/LICENSE-lucide-ISC.txt'));
await build({
  entryPoints: { theme: at('apps/public/src/client/theme.ts'), menu: at('apps/public/src/client/menu.ts') },
  outdir: at('dist/admin/assets/js'),
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
  tsconfig: at('apps/public/tsconfig.client.json'),
});
await build({
  entryPoints: { admin: at('apps/admin/src/client/admin.ts') },
  outdir: at('dist/admin/assets/js'),
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
  tsconfig: at('apps/admin/tsconfig.client.json'),
});

console.log('build: dist/public and dist/admin ready.');
