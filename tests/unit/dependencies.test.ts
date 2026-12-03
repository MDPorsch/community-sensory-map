// Covers AGENTS "use the specified simple stack, no unnecessary dependencies" and spec 02 "optional libraries only":
// every direct dependency must be on the approved list (spec 02 + ADR-0005), pinned exactly, with no framework/ORM/analytics.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string) => JSON.parse(readFileSync(resolve(import.meta.dirname, '../..', p), 'utf8')) as {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  engines?: { node?: string };
};

/** Spec 02 runtime libraries (leaflet and jose are added when the map and admin auth are built). */
// maplibre-gl: the vector map and the optional hills view (docs/MAPPING.md measures it against Leaflet; ADR-0008 records the decision).
const RUNTIME_ALLOWED = new Set(['zod', 'leaflet', 'jose', 'maplibre-gl']);
/** Spec 02 dev tools plus ADR-0005 additions (coverage, Node types) and spec 06's Playwright/axe. */
const DEV_ALLOWED = new Set(['typescript', 'esbuild', 'wrangler', 'vitest', '@vitest/coverage-v8', '@types/node', '@types/leaflet', '@playwright/test', '@axe-core/playwright']);
const FORBIDDEN = ['react', 'react-dom', 'next', 'vue', 'svelte', 'angular', '@angular/core', 'django', 'prisma', '@prisma/client', 'typeorm', 'sequelize', 'drizzle-orm', 'redis', 'ioredis', 'express', 'axios', 'google-analytics', '@vercel/analytics', 'posthog-js', 'stripe'];

const manifests = ['package.json', 'apps/public/package.json', 'apps/admin/package.json', 'packages/shared/package.json'];

describe('dependency allowlist', () => {
  const all = manifests.map((m) => ({ m, pkg: read(m) }));
  it('uses only approved runtime dependencies', () => {
    for (const { m, pkg } of all) for (const name of Object.keys(pkg.dependencies ?? {})) expect(RUNTIME_ALLOWED.has(name), `${m} depends on ${name}`).toBe(true);
  });
  it('uses only approved dev dependencies', () => {
    for (const { m, pkg } of all) for (const name of Object.keys(pkg.devDependencies ?? {})) expect(DEV_ALLOWED.has(name), `${m} devDepends on ${name}`).toBe(true);
  });
  it('never includes a framework, ORM, cache, payment or analytics package', () => {
    for (const { pkg } of all) {
      const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
      for (const bad of FORBIDDEN) expect(names).not.toContain(bad);
    }
  });
  it('pins every direct version exactly', () => {
    for (const { m, pkg } of all) {
      for (const [name, v] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) expect(v, `${m} ${name}`).toMatch(/^\d+\.\d+\.\d+(-[\w.]+)?$/);
    }
  });
  it('declares the pinned Node 24 runtime', () => {
    expect(read('package.json').engines?.node).toContain('24.23.0');
  });
});

describe('required npm commands (spec 02 "Commands and operability")', () => {
  const scripts = read('package.json').scripts ?? {};
  it.each(['dev:public', 'dev:admin', 'build', 'lint', 'typecheck', 'test', 'test:integration', 'test:e2e', 'test:a11y', 'db:migrate:local', 'db:seed:local', 'check'])('has "%s"', (name) => {
    expect(scripts[name], name).toBeTruthy();
  });
  it('has no deploy command yet (production deployment is owner-gated)', () => {
    expect(Object.keys(scripts).filter((s) => s.startsWith('deploy'))).toEqual([]);
  });
});
