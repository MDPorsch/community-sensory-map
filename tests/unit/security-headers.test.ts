// Covers: SM-004 (one header policy for every response the Worker can produce, and for static assets), SC-15 (HSTS only
// where safe), spec 05 "Headers and browser protections". Runs the REAL request handler in-process with a stub database
// for local, staging and production configurations, so every response class is checked in every environment.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { handle } from '../../apps/public/src/app.ts';
import { hstsEnabled, securityHeaders, withBaselineHeaders } from '../../packages/shared/src/http.ts';
import { parseJsonc } from '../../scripts/lib/config-rules.ts';
import type { Json } from '../../scripts/lib/config-rules.ts';

const root = resolve(import.meta.dirname, '../..');
const wrangler = parseJsonc(readFileSync(resolve(root, 'apps/public/wrangler.jsonc'), 'utf8')) as Record<string, Json>;
const asObj = (v: Json | undefined) => v as Record<string, Json>;
const localVars = asObj(wrangler['vars']) as Record<string, string>;

/** A deployable-looking environment (no placeholders). The values are examples, never real. */
function envFor(appEnv: 'local' | 'staging' | 'production' | string, over: Record<string, unknown> = {}, db: unknown = emptyDb()): Env {
  const https = appEnv === 'staging' || appEnv === 'production';
  return {
    ...localVars,
    APP_ENV: appEnv,
    LIST_CACHE_SECONDS: '0', // no list cache here: the database-down probes must reach the database
    ...(https ? { PUBLIC_ORIGIN: 'https://sensory-map.example.test', ADMIN_ORIGIN: 'https://admin.example.test' } : {}),
    DB: db,
    ...over,
  } as unknown as Env;
}

function emptyDb() {
  const stmt = { bind: () => stmt, all: async () => ({ results: [] }), first: async () => null };
  return { prepare: () => stmt };
}
const brokenDb = { prepare: () => { throw new Error('database unavailable'); } };

interface Probe {
  name: string;
  method?: string;
  path: string;
  status: number;
  type: RegExp;
  env?: (appEnv: string) => Env;
}
const UUID = '00000000-0000-4000-8000-000000000001';
const PROBES: Probe[] = [
  { name: 'HTML page (needs the database)', path: '/', status: 200, type: /^text\/html/ },
  { name: 'HTML page (static content)', path: '/guide', status: 200, type: /^text\/html/ },
  { name: 'HTML 404', path: '/nowhere', status: 404, type: /^text\/html/ },
  { name: 'HTML profile 404', path: `/locations/${UUID}`, status: 404, type: /^text\/html/ },
  { name: 'HTML 503 (database down)', path: '/', status: 503, type: /^text\/html/, env: (e) => envFor(e, {}, brokenDb) },
  { name: 'JSON config', path: '/api/v1/config', status: 200, type: /^application\/json/ },
  { name: 'JSON framework', path: '/api/v1/framework', status: 200, type: /^application\/json/ },
  { name: 'JSON locations', path: '/api/v1/locations', status: 200, type: /^application\/json/ },
  { name: 'GeoJSON', path: '/api/v1/locations.geojson', status: 200, type: /^application\/geo\+json/ },
  { name: 'JSON profile 404', path: `/api/v1/locations/${UUID}`, status: 404, type: /^application\/json/ },
  { name: 'JSON unknown API 404', path: '/api/v1/nothing', status: 404, type: /^application\/json/ },
  { name: 'JSON 503 (database down)', path: '/api/v1/locations', status: 503, type: /^application\/json/, env: (e) => envFor(e, {}, brokenDb) },
  { name: '405 on a write method', method: 'POST', path: '/', status: 405, type: /^application\/json/ },
  { name: 'contribution endpoint, sharing switched off (503)', method: 'POST', path: `/api/v1/locations/${UUID}/contributions`, status: 503, type: /^application\/json/ },
  { name: 'contribution endpoint, wrong method (405)', method: 'GET', path: `/api/v1/locations/${UUID}/contributions`, status: 405, type: /^application\/json/ },
  { name: 'share page, sharing switched off (404)', path: '/contribute', status: 404, type: /^text\/html/ },
  { name: '405 on DELETE of an API path', method: 'DELETE', path: '/api/v1/locations', status: 405, type: /^application\/json/ },
  { name: 'trailing-slash redirect', path: '/about/', status: 308, type: /^$/ },
  { name: 'HEAD of a page', method: 'HEAD', path: '/guide', status: 200, type: /^text\/html/ },
  { name: 'HEAD of the API', method: 'HEAD', path: '/api/v1/config', status: 200, type: /^application\/json/ },
  { name: 'unconfigured page (text 503)', path: '/', status: 503, type: /^text\/plain/, env: (e) => envFor(e, { CITY_TIME_ZONE: 'Mars/Base' }) },
  { name: 'unconfigured API (JSON 503)', path: '/api/v1/locations', status: 503, type: /^application\/json/, env: (e) => envFor(e, { CITY_TIME_ZONE: 'Mars/Base' }) },
  {
    name: 'last-resort 500 (an unexpected exception)',
    path: '/',
    status: 500,
    type: /^application\/json/,
    env: (e) => {
      const env = envFor(e);
      Object.defineProperty(env, 'CITY_NAME', { get: () => { throw new Error('boom'); } });
      return env;
    },
  },
];

const HSTS = 'max-age=31536000';
const BASELINE = ['x-content-type-options', 'referrer-policy', 'permissions-policy', 'x-frame-options', 'content-security-policy', 'cache-control', 'x-request-id'] as const;

describe('SM-004: every response class carries the same baseline in every environment', () => {
  for (const appEnv of ['local', 'staging', 'production'] as const) {
    describe(`APP_ENV=${appEnv}`, () => {
      for (const probe of PROBES) {
        it(`${probe.name}`, async () => {
          const env = probe.env ? probe.env(appEnv) : envFor(appEnv);
          const res = await handle(new Request(`https://example.test${probe.path}`, { method: probe.method ?? 'GET' }), env);
          expect(res.status).toBe(probe.status);
          expect(res.headers.get('content-type') ?? '').toMatch(probe.type);
          for (const h of BASELINE) expect(res.headers.get(h), `${h} on ${probe.name}`).not.toBeNull();
          expect(res.headers.get('x-content-type-options')).toBe('nosniff');
          expect(res.headers.get('x-frame-options')).toBe('DENY');
          expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
          expect(res.headers.get('permissions-policy')).toBe('geolocation=(), camera=(), microphone=()');
          const csp = res.headers.get('content-security-policy') as string;
          expect(csp).toContain("default-src 'self'");
          expect(csp).toContain("frame-ancestors 'none'");
          // Staging and production send HSTS on EVERY response; local never does; the value is identical everywhere.
          const hsts = res.headers.get('strict-transport-security');
          if (appEnv === 'local') expect(hsts).toBeNull();
          else {
            expect(hsts).toBe(HSTS);
            expect(hsts).not.toMatch(/includeSubDomains|preload/i);
          }
          // Errors and redirects are never cached.
          if (probe.status >= 300) expect(res.headers.get('cache-control')).toBe('no-store');
        });
      }
    });
  }

  it('an unrecognised or missing APP_ENV never sends HSTS (fail safe)', async () => {
    for (const appEnv of ['', 'prod', 'Production', 'test', 'development']) {
      const res = await handle(new Request('https://example.test/guide'), envFor(appEnv));
      expect(res.headers.get('strict-transport-security'), appEnv).toBeNull();
      for (const h of BASELINE) expect(res.headers.get(h), `${h} for APP_ENV=${appEnv}`).not.toBeNull();
    }
    const missing = { ...envFor('local') } as unknown as Record<string, unknown>;
    delete missing['APP_ENV'];
    const res = await handle(new Request('https://example.test/'), missing as unknown as Env);
    expect(res.status).toBe(503);
    expect(res.headers.get('strict-transport-security')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('every response gets its own request id, and the id is echoed in error bodies', async () => {
    const a = await handle(new Request('https://example.test/api/v1/nothing'), envFor('staging'));
    const b = await handle(new Request('https://example.test/api/v1/nothing'), envFor('staging'));
    expect(a.headers.get('x-request-id')).not.toBe(b.headers.get('x-request-id'));
    expect(((await a.json()) as { error: { request_id: string } }).error.request_id).toBe(a.headers.get('x-request-id'));
  });

  it('the page and the JSON cache policies are preserved (revalidate for 200s, no-store for the rest)', async () => {
    const page = await handle(new Request('https://example.test/guide'), envFor('production'));
    expect(page.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
    const api = await handle(new Request('https://example.test/api/v1/framework'), envFor('production'));
    expect(api.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
  });
});

describe('withBaselineHeaders and hstsEnabled', () => {
  it('only staging and production enable HSTS', () => {
    expect(['local', 'staging', 'production', 'test', '', undefined, null, 'Production'].map(hstsEnabled)).toEqual([false, true, true, false, false, false, false, false]);
  });
  it('fills what is missing, adds HSTS when asked, and never overrides a value a builder chose', () => {
    const custom = new Response('x', { status: 201, headers: { 'Cache-Control': 'public, max-age=60', 'Content-Security-Policy': "default-src 'none'" } });
    const out = withBaselineHeaders(custom, { requestId: 'r-1', hsts: true });
    expect(out.status).toBe(201);
    expect(out.headers.get('cache-control')).toBe('public, max-age=60');
    expect(out.headers.get('content-security-policy')).toBe("default-src 'none'");
    expect(out.headers.get('x-content-type-options')).toBe('nosniff');
    expect(out.headers.get('x-request-id')).toBe('r-1');
    expect(out.headers.get('strict-transport-security')).toBe(HSTS);
    expect(withBaselineHeaders(new Response('x'), { requestId: 'r', hsts: false }).headers.get('strict-transport-security')).toBeNull();
  });
  it('keeps the body of a response it wraps', async () => {
    const out = withBaselineHeaders(new Response('hello', { status: 404 }), { requestId: 'r', hsts: false });
    expect(await out.text()).toBe('hello');
    expect(out.status).toBe(404);
  });
});

describe('SM-004: HSTS in the staging and production CONFIGURATION', () => {
  const blocks = asObj(wrangler['env']);
  it('the committed config maps each block to the APP_ENV that decides HSTS', () => {
    expect(hstsEnabled(localVars['APP_ENV'])).toBe(false);
    expect(localVars['APP_ENV']).toBe('local');
    const staging = asObj(asObj(blocks['staging'])['vars']);
    const production = asObj(asObj(blocks['production'])['vars']);
    expect(staging['APP_ENV']).toBe('staging');
    expect(production['APP_ENV']).toBe('production');
    expect(hstsEnabled(staging['APP_ENV'])).toBe(true);
    expect(hstsEnabled(production['APP_ENV'])).toBe(true);
  });
  it('staging and production origins are https-only by config validation (so HSTS is never promised over http)', async () => {
    const res = await handle(new Request('https://example.test/'), envFor('production', { PUBLIC_ORIGIN: 'http://insecure.example.test' }));
    expect(res.status).toBe(503); // a non-https production origin is refused, not served
  });
  it('the header value is the same constant for dynamic and static responses', () => {
    expect(securityHeaders({ hsts: true }).get('Strict-Transport-Security')).toBe(HSTS);
  });
});

describe('SM-004: static assets (_headers)', () => {
  const file = readFileSync(resolve(root, 'apps/public/static/_headers'), 'utf8');
  const rules = new Map<string, string[]>();
  let current = '';
  for (const raw of file.split('\n')) {
    if (raw.trim() === '' || raw.trim().startsWith('#')) continue;
    if (!raw.startsWith(' ')) rules.set((current = raw.trim()), []);
    else rules.get(current)?.push(raw.trim());
  }
  it('every static response carries the baseline set and the same HSTS value as the Worker', () => {
    const all = rules.get('/*') ?? [];
    expect(all).toContain('X-Content-Type-Options: nosniff');
    expect(all).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(all).toContain('Permissions-Policy: geolocation=(), camera=(), microphone=()');
    expect(all).toContain('X-Frame-Options: DENY');
    expect(all).toContain(`Strict-Transport-Security: ${HSTS}`);
    expect(all.join('\n')).not.toMatch(/includeSubDomains|preload/i);
  });
  it('is short-cached because files are not content-hashed', () => {
    expect(rules.get('/assets/*')).toEqual(['Cache-Control: public, max-age=300']);
    expect(rules.get('/assets/fonts/*')).toEqual(['Cache-Control: public, max-age=86400']);
  });
  it('no static HTML document exists, so every HTML response comes from the Worker and carries its CSP', () => {
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = resolve(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(html?|xhtml|svg)$/i.test(name) && !p.includes('/licen')) found.push(p.replace(`${root}/`, ''));
      }
    };
    walk(resolve(root, 'apps/public/assets'));
    walk(resolve(root, 'apps/public/static'));
    expect(found.filter((f) => /\.html?$/i.test(f))).toEqual([]);
  });
  it('the Worker, not a static rule, serves every dynamic path (run_worker_first covers pages and the API)', () => {
    const rwf = asObj(wrangler['assets'])['run_worker_first'] as string[];
    for (const p of ['/', '/locations/*', '/api/*', '/guide', '/about', '/privacy', '/accessibility', '/contact']) expect(rwf).toContain(p);
  });
});
