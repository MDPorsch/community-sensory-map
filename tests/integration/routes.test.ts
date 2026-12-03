// Route-level tests against the real Worker (wrangler dev). Covers: A10 (no private data in JSON/SSR/GeoJSON),
// A02 (draft/archived/IDOR => 404), A03 (XSS/SQLi escaped; traversal), G-15 (asset vs Worker routing),
// O02 (bad config and database failure degrade honestly), U01 (no-JS list/profile are real HTML), spec 02/03 conventions.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFixtures, PRIVATE_MARKERS } from '../fixtures/index.ts';
import { HOSTILE_ID, HOSTILE_SQL } from '../fixtures/hostile.ts';
import { buildAssets, startServer } from './server.ts';
import type { Server } from './server.ts';

const fx = buildFixtures();
const id = (k: string) => fx.names[k] as string;
let main: Server;
let noDb: Server;
let badConfig: Server;
const started: Server[] = [];

beforeAll(async () => {
  buildAssets();
  // Sequential on purpose: if one fails to start, everything already running is stopped (no leaked servers).
  try {
    for (const opts of [{ extraSql: HOSTILE_SQL }, { migrate: false }, { vars: { CITY_TIME_ZONE: 'Mars/Base' } }]) {
      started.push(await startServer(opts));
    }
  } catch (e) {
    await Promise.all(started.map((s) => s.stop()));
    throw e;
  }
  [main, noDb, badConfig] = started as [Server, Server, Server];
}, 240_000);
afterAll(async () => {
  await Promise.all(started.map((s) => s.stop()));
});

const get = (s: Server, path: string, init?: RequestInit) => fetch(`${s.base}${path}`, { redirect: 'manual', ...init });
const text = async (s: Server, path: string) => (await get(s, path)).text();
const json = async (s: Server, path: string) => (await get(s, path)).json() as Promise<{ data?: Record<string, unknown>; error?: Record<string, unknown> }>;

function expectBaselineHeaders(res: Response) {
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  expect(res.headers.get('x-frame-options')).toBe('DENY');
  expect(res.headers.get('permissions-policy')).toContain('geolocation=()');
  expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
  expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
}

describe('public JSON API', () => {
  it('serves config without secrets and reports writes unavailable', async () => {
    const res = await get(main, '/api/v1/config');
    expect(res.status).toBe(200);
    expectBaselineHeaders(res);
    expect(res.headers.get('content-type')).toContain('application/json');
    const body = await res.text();
    for (const forbidden of ['SECRET', 'HMAC', 'localhost:8788', 'STAFF', 'database_id']) expect(body).not.toContain(forbidden);
    const data = (JSON.parse(body) as { data: { features: Record<string, boolean>; map: { enabled: boolean } } }).data;
    expect(data.features).toEqual({ contributions: false, suggestions: false, corrections: false, community_locations: false });
    expect(data.map.enabled).toBe(false);
  });
  it('serves the framework', async () => {
    const { data } = await json(main, '/api/v1/framework');
    expect((data as { version: string }).version).toBe('1.0');
    expect((data as { categories: unknown[] }).categories).toHaveLength(8);
  });
  it('lists only published places, sorted, with no private data', async () => {
    const res = await get(main, '/api/v1/locations');
    expect(res.status).toBe(200);
    const raw = await res.text();
    for (const marker of Object.values(PRIVATE_MARKERS)) expect(raw).not.toContain(marker);
    for (const key of ['notes_json', 'facilities_json', 'general_note', 'assessor_id', 'reviewer_id', 'request_id', 'payload_hash', 'official_approval_by']) expect(raw).not.toContain(key);
    const { data } = JSON.parse(raw) as { data: { locations: { id: string; name: string }[]; window_days: number; framework_version: string } };
    expect(data.window_days).toBe(365);
    expect(data.framework_version).toBe('1.0');
    expect(data.locations).toHaveLength(10); // nine fixtures + the hostile-name place
    expect(raw.length / data.locations.length).toBeLessThan(900); // the lightweight list model: about 0.5 KB a place
    expect(raw).not.toMatch(/distribution|median|total_observations/);
    const ids = data.locations.map((l) => l.id);
    expect(ids).not.toContain(id('draft'));
    expect(ids).not.toContain(id('archived'));
  });
  it('returns a profile for a published place and 404 JSON for draft, archived, unknown and malformed ids', async () => {
    const ok = await json(main, `/api/v1/locations/${id('library')}`);
    expect((ok.data as { name: string }).name).toBe('Fictional Riverside Library');
    for (const bad of [id('draft'), id('archived'), '00000000-0000-4000-8000-0000000000ff', 'not-a-uuid', "x'; DROP TABLE locations;--", '..%2f..%2fetc%2fpasswd']) {
      const res = await get(main, `/api/v1/locations/${bad}`);
      expect(res.status, bad).toBe(404);
      expect(res.headers.get('cache-control')).toBe('no-store');
      const body = (await res.json()) as { error: { code: string; request_id: string } };
      expect(body.error.code).toBe('NOT_FOUND');
      expect(body.error.request_id).toMatch(/^[0-9a-f-]{36}$/);
    }
  });
  it('does not leak private text in a profile', async () => {
    const raw = await text(main, `/api/v1/locations/${id('library')}`);
    for (const marker of Object.values(PRIVATE_MARKERS)) expect(raw).not.toContain(marker);
  });
  it('serves GeoJSON with [lng,lat] points and only whitelisted properties', async () => {
    const res = await get(main, '/api/v1/locations.geojson');
    expect(res.headers.get('content-type')).toContain('geo+json');
    const { data } = (await res.json()) as { data: { type: string; features: { geometry: { coordinates: number[] }; properties: Record<string, unknown> }[] } };
    expect(data.type).toBe('FeatureCollection');
    expect(data.features).toHaveLength(10);
    for (const f of data.features) {
      expect(Object.keys(f.properties).sort()).toEqual(['category', 'id', 'name', 'status', 'verification']);
      const [lng, lat] = f.geometry.coordinates as [number, number];
      expect(lng).toBeLessThan(0);
      expect(lat).toBeGreaterThan(10);
    }
  });
  it('returns JSON 404 for unknown API paths and 405 with Allow for other methods', async () => {
    const nf = await get(main, '/api/v1/nope');
    expect(nf.status).toBe(404);
    expect(nf.headers.get('content-type')).toContain('application/json');
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const res = await get(main, '/api/v1/locations', { method, headers: { 'content-type': 'application/json' }, body: method === 'DELETE' ? null : '{}' });
      expect(res.status, method).toBe(405);
      expect(res.headers.get('allow')).toBe('GET, HEAD');
    }
  });
});

describe('server-rendered pages (U01: readable without JavaScript)', () => {
  it('renders the list as real HTML with every published place and a safe baseline', async () => {
    const res = await get(main, '/');
    expect(res.status).toBe(200);
    expectBaselineHeaders(res);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
    const html = await res.text();
    expect(html).toContain('<html lang="en-GB"');
    expect(html).toContain('<title>Explore places | Tyne &amp; Sense</title>');
    expect(html).toContain('<h1>Explore the city, your way</h1>');
    expect(html).toContain('href="#main"');
    expect((html.match(/<li class="place"/g) ?? []).length).toBe(10);
    expect(html).toContain('Fictional Riverside Library');
    expect(html).toContain('Temporarily closed');
    expect(html).toContain('Based on 2 visits by our team');
    expect(html).toContain('Recorded as loud'); // the market hall: our team's visits, in plain words
    expect(html).toContain('No sound information yet'); // a place nobody has assessed: unknown, never absence (kept in the markup, folded away on the card)
    expect(html).toContain('data-assessed="false"');
    expect(html).toContain('Not yet assessed');
    expect(html).not.toMatch(/\d of 5/); // no numbers on a card
    expect(html).toContain('id="prefs"'); // preferences exist, collapsed (the template marks the panel hidden)
    expect(html).toMatch(/<section class="prefs" id="prefs"[^>]*hidden/);
    expect(html).toContain('noindex'); // local/staging are never indexed
    for (const marker of Object.values(PRIVATE_MARKERS)) expect(html).not.toContain(marker);
  });
  it('uses no inline script or inline event handlers (CSP-safe)', async () => {
    for (const path of ['/', `/locations/${id('library')}`, '/guide', '/about', '/privacy', '/accessibility', '/contact']) {
      const html = await text(main, path);
      expect(/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), `${path} inline script`).toBe(false);
      // A handler is only live inside a real tag; escaped text such as "&lt;img onerror=...&gt;" is inert content.
      expect(/<[a-z][^<>]*\son[a-z]+\s*=/i.test(html), `${path} inline handler`).toBe(false);
    }
  });
  it('escapes hostile place names, addresses and summaries (XSS)', async () => {
    for (const path of ['/', `/locations/${HOSTILE_ID}`]) {
      const html = await text(main, path);
      expect(html, path).not.toContain('<img src=x');
      expect(html, path).not.toContain('<script>alert');
      expect(html, path).not.toContain('" onmouseover="');
      expect(html, path).toContain('&lt;img src=x onerror=alert(1)&gt;');
    }
  });
  it('renders a profile with sections, tables, anchors, facilities and the disclaimer', async () => {
    const html = await text(main, `/locations/${id('library')}`);
    expect(html).toContain('<h1>Fictional Riverside Library</h1>');
    expect(html).toContain('Based on 2 visits by our team');
    expect(html).toContain('What to expect');
    expect(html).toContain('Visits and assessments');
    expect(html).toContain('Quiet reading room; busier near the entrance.');
    expect(html).toContain('Visitor reports');
    expect(html).toContain('Facilities and quiet space');
    expect(html).toContain('Not confirmed'); // quiet hours unknown
    expect(html).toContain('It is not a promise about what you will find');
    // G-22 (owner decision): time-of-day bands with a single contribution are shown, not hidden
    expect(html).toContain('Morning (before 11:00): 1 report');
    expect(html).toContain('Not sure: 1 report');
    expect((html.match(/<li class="row/g) ?? []).length).toBe(8); // all eight characteristics, in words (three main rows and five more)
    expect(html).toContain('Quiet space available');
    expect((html.match(/<h3 id="dim-/g) ?? []).length).toBe(8);
    expect(html).toContain('aria-current="page"');
    expect(html).not.toMatch(/\d\.\d+ of 5/); // never a decimal score
    for (const marker of Object.values(PRIVATE_MARKERS)) expect(html).not.toContain(marker);
  });
  it('shows closure, stale-review and no-data states honestly', async () => {
    expect(await text(main, `/locations/${id('hall')}`)).toContain('Temporarily closed');
    const park = await text(main, `/locations/${id('park')}`);
    expect(park).toContain('Review due');
    expect(park).toContain('Earlier visits (history, not current evidence)');
    const none = await text(main, `/locations/${id('leisure')}`);
    expect(none).toContain('There is not enough information about this place yet.');
    expect(none).toContain('No ratings are shown because nothing has been recorded for this place.');
    expect(none).toContain('Not yet assessed');
    expect(none).not.toContain('No sound information yet'); // the eight "No ... information yet" tiles are not drawn for a place with nothing recorded
    expect(none).not.toContain('Review due');
  });
  it('answers draft, archived and unknown profiles with the same neutral 404 page', async () => {
    const bodies = new Set<string>();
    for (const p of [id('draft'), id('archived'), '00000000-0000-4000-8000-0000000000ff', 'garbage']) {
      const res = await get(main, `/locations/${p}`);
      expect(res.status, p).toBe(404);
      const html = await res.text();
      expect(html).toContain('Page not found');
      expect(html).toContain('href="/"');
      bodies.add(html.replace(/\s+/g, ' '));
    }
    expect(bodies.size).toBe(1); // no existence leak: identical responses
  });
  it('serves the supporting pages with honest placeholders and no invented contact details', async () => {
    const contact = await text(main, '/contact');
    expect(contact).toContain('has not yet provided');
    expect(contact).not.toMatch(/mailto:/);
    expect(await text(main, '/privacy')).toContain('not a final privacy notice');
    const a11y = await text(main, '/accessibility');
    expect(a11y).toContain('we do not claim conformance');
    expect(a11y).toContain('has <strong>not been done yet</strong>');
    expect(await text(main, '/guide')).toContain('Near-silent: whispered conversation audible across the room.');
  });
  it('supports HEAD without a body, rejects other methods and normalises trailing slashes', async () => {
    const head = await get(main, '/guide', { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    const post = await get(main, '/guide', { method: 'POST', body: 'x' });
    expect(post.status).toBe(405);
    expect(post.headers.get('allow')).toBe('GET, HEAD');
    const slash = await get(main, '/guide/');
    expect(slash.status).toBe(308);
    expect(slash.headers.get('location')).toBe('/guide');
  });
  it('returns a real 404 status (no SPA fallback) for unknown and not-yet-built routes', async () => {
    for (const p of ['/nope', '/map', '/suggest', `/contribute/${id('library')}`, '/downloads/anything.pdf', '/locations/', '/admin', '/.env', '/%2e%2e/%2e%2e/etc/passwd']) {
      const res = await get(main, p);
      expect([404, 308], p).toContain(res.status);
      if (res.status === 404) expect(await res.text(), p).not.toContain('Explore places</h1>');
    }
  });
  it('has no admin routes on the public Worker', async () => {
    for (const p of ['/api/v1/me', '/api/v1/queue', '/api/v1/settings', '/api/v1/audit', '/api/v1/export/public']) {
      expect((await get(main, p)).status, p).toBe(404);
    }
  });
});

describe('SM-004: the same baseline on every kind of Worker response (real Worker)', () => {
  it('pages, JSON, GeoJSON, redirects, 404s and 405s all carry it, with a request id', async () => {
    const probes: [string, string, number][] = [
      ['GET', '/', 200],
      ['GET', '/api/v1/locations', 200],
      ['GET', '/api/v1/locations.geojson', 200],
      ['GET', '/about/', 308],
      ['GET', '/nowhere', 404],
      ['GET', '/api/v1/nowhere', 404],
      ['POST', '/api/v1/locations', 405],
    ];
    for (const [method, path, status] of probes) {
      const res = await get(main, path, { method });
      expect(res.status, `${method} ${path}`).toBe(status);
      expectBaselineHeaders(res);
      expect(res.headers.get('x-request-id'), path).not.toBeNull();
      expect(res.headers.get('cache-control'), path).not.toBeNull();
      expect(res.headers.get('strict-transport-security'), `${path}: local never sends HSTS`).toBeNull();
    }
  });
});

describe('G-15: which requests reach the Worker and which are static assets', () => {
  it('serves hashed-free static files straight from assets with the _headers policy (Worker not involved)', async () => {
    const css = await get(main, '/assets/css/styles.css');
    expect(css.status).toBe(200);
    expect(css.headers.get('content-type')).toContain('text/css');
    expect(css.headers.get('x-request-id')).toBeNull(); // only the Worker adds a request id
    expect(css.headers.get('x-content-type-options')).toBe('nosniff');
    expect(css.headers.get('cache-control')).toContain('max-age=300');
    // SM-004: static assets carry the baseline and the same HSTS value as the Worker's staging/production policy
    // (browsers ignore it over this plain-HTTP local server; the local Worker itself, APP_ENV=local, does not send it).
    expect(css.headers.get('strict-transport-security')).toBe('max-age=31536000');
    expect(css.headers.get('x-frame-options')).toBe('DENY');
    expect(css.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect((await get(main, '/guide')).headers.get('strict-transport-security')).toBeNull();
    const font = await get(main, '/assets/fonts/atkinson-hyperlegible-latin-400-normal.woff2');
    expect(font.status).toBe(200);
    expect(font.headers.get('cache-control')).toContain('max-age=86400');
    expect((await get(main, '/robots.txt')).status).toBe(200);
    expect((await get(main, '/assets/js/theme.js')).status).toBe(200);
  });
  it('routes every listed dynamic path through the Worker', async () => {
    for (const p of ['/', '/guide', '/about', '/privacy', '/accessibility', '/contact', '/api/v1/config', `/locations/${id('library')}`]) {
      expect((await get(main, p)).headers.get('x-request-id'), p).not.toBeNull();
    }
  });
});

describe('O02: degraded states are honest', () => {
  it('bad configuration => 503 everywhere, JSON for the API, and no detail is leaked', async () => {
    for (const p of ['/', '/guide', `/locations/${id('library')}`]) {
      const res = await get(badConfig, p);
      expect(res.status, p).toBe(503);
      const body = await res.text();
      expect(body).not.toContain('Mars');
      expect(body).not.toContain('CITY_TIME_ZONE');
    }
    const api = await get(badConfig, '/api/v1/locations');
    expect(api.status).toBe(503);
    expect(((await api.json()) as { error: { code: string } }).error.code).toBe('NOT_CONFIGURED');
  });
  it('database unavailable => 503 with Retry-After, no SQL, no fake or stale data', async () => {
    const page = await get(noDb, '/');
    expect(page.status).toBe(503);
    expect(page.headers.get('retry-after')).toBe('60');
    const html = await page.text();
    expect(html).toContain('Temporarily unavailable');
    expect(html).not.toMatch(/SQLITE|no such table|locations|D1_ERROR/i);
    expect(html).not.toContain('class="card"');
    const api = await get(noDb, '/api/v1/locations');
    expect(api.status).toBe(503);
    expect(api.headers.get('cache-control')).toBe('no-store');
    expect(JSON.stringify(await api.json())).not.toMatch(/SQLITE|no such table|D1_ERROR/i);
    // static pages that need no data keep working when the database is down
    expect((await get(noDb, '/guide')).status).toBe(200);
  });
});
