// Covers: production isolation (owner brief: nothing from preview or test can reach staging or production). The REAL Workers are
// started the way staging and production run them: APP_ENV set, real-looking https addresses, NO test sign-in, NO Turnstile
// secret, NO map key, and checked for every way a preview or test facility could still be reachable: the preview sign-in,
// forged and test-key tokens, the test-only cookie, the Turnstile test double, the placeholder map, and a form with no person
// check behind it. Also: the committed staging/production configuration carries no test settings and no secrets.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseJsonc } from '../../scripts/lib/config-rules.ts';
import type { Json } from '../../scripts/lib/config-rules.ts';
import { buildFixtures } from '../fixtures/index.ts';
import { buildAssets, makeSigner, root, startServer } from './server.ts';
import type { Server, Signer } from './server.ts';

const lib = buildFixtures().names['library'] as string;
const PUBLIC = 'https://map.example.org';
const STAFF = 'https://staff.example.org';

const common = { CITY_NAME: 'Exampletown', CITY_COUNTRY: 'Exampleland', CITY_TIME_ZONE: 'Europe/London', CITY_BOUNDS_JSON: '[-30,10,-29,11]', PUBLIC_ORIGIN: PUBLIC, ADMIN_ORIGIN: STAFF };
const publicVars = (over: Record<string, string>) => ({ ...common, PARTNER_NAME: 'Example Partner', SUPPORT_EMAIL: 'support@example.org', PRIVACY_EMAIL: 'privacy@example.org', TURNSTILE_SITE_KEY: '', MAPTILER_KEY: '', ...over });
const adminVars = (over: Record<string, string> = {}) => ({ ...common, APP_ENV: 'production', ACCESS_ISSUER: 'https://team.invalid', ACCESS_AUD: 'real-audience-tag', STAFF_ALLOWLIST_JSON: '{"real.person@example.org":["moderator"]}', ...over });

let signer: Signer;
let stagingPublic: Server; // sharing flags ON but no Turnstile site key
let productionPublic: Server; // a site key but no secret
let productionAdmin: Server;
let adminWithTestKey: Server; // production with a test sign-in setting smuggled in
let adminAwaitingAccess: Server; // staging deployed before its Access values exist
const servers: Server[] = [];

beforeAll(async () => {
  buildAssets();
  signer = await makeSigner();
  const on = { ENABLE_CONTRIBUTIONS: 'true', ENABLE_SUGGESTIONS: 'true', ENABLE_CORRECTIONS: 'true', ENABLE_COMMUNITY_LOCATIONS: 'false' };
  [stagingPublic, productionPublic, productionAdmin, adminWithTestKey, adminAwaitingAccess] = await Promise.all([
    startServer({ vars: publicVars({ APP_ENV: 'staging', ...on }) }),
    startServer({ vars: publicVars({ APP_ENV: 'production', TURNSTILE_SITE_KEY: 'real-looking-site-key', ...on }) }),
    startServer({ config: 'apps/admin/wrangler.jsonc', seed: false, vars: adminVars() }),
    startServer({ config: 'apps/admin/wrangler.jsonc', seed: false, vars: adminVars({ ACCESS_TEST_JWKS: signer.jwks, ACCESS_TEST_PRIVATE_JWK: signer.privateJwk }) }),
    startServer({ config: 'apps/admin/wrangler.jsonc', seed: false, vars: { ...common, APP_ENV: 'staging', ACCESS_ISSUER: '', ACCESS_AUD: '' } }), // no Access values, no staff list
  ]);
  servers.push(stagingPublic, productionPublic, productionAdmin, adminWithTestKey, adminAwaitingAccess);
}, 300_000);
afterAll(async () => {
  await Promise.all(servers.map((s) => s.stop()));
});

const post = (s: Server, path: string, origin: string, body: unknown) => fetch(`${s.base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(body) });
const contribution = (token: string) => ({ request_id: crypto.randomUUID(), visit_date: new Date().toISOString().slice(0, 10), time_band: 'morning', framework_version: '1.0', mode: 'quick', ratings: { sound_level: 2, lighting_level: null, crowd_level: null, exit_refuge: null }, notes: {}, facilities: {}, general_note: '', turnstile_token: token });

describe('the team area, run as production', () => {
  it('has no preview sign-in: the login route does not exist and sets no cookie, and the page names no one', async () => {
    const login = await fetch(`${productionAdmin.base}/__test/login`, { method: 'POST', headers: { origin: STAFF, 'content-type': 'application/x-www-form-urlencoded' }, body: 'who=real.person%40example.org' });
    expect(login.status).toBe(404);
    expect(login.headers.get('set-cookie')).toBeNull();
    const page = await fetch(`${productionAdmin.base}/`);
    expect(page.status).toBe(401);
    const text = await page.text();
    expect(text).toContain('Sign in with your organisation account');
    for (const leak of ['Sign in as', 'preview', 'example.test', 'real.person', '/__test']) expect(text).not.toContain(leak);
  });
  it('a token from the test key is not accepted, by header or by the test cookie, and nothing is served', async () => {
    const token = await signer.token('real.person@example.org', { iss: 'https://team.invalid', aud: 'real-audience-tag' });
    for (const headers of [{ 'cf-access-jwt-assertion': token }, { cookie: `sm_test_access=${token}` }]) {
      for (const path of ['/', '/api/v1/me', '/api/v1/queue', '/assets/css/admin.css']) {
        const res = await fetch(`${productionAdmin.base}${path}`, { headers });
        expect([401, 503], `${path} ${Object.keys(headers)[0]}`).toContain(res.status); // never 200: the real keys cannot be fetched here, and the test key is not trusted
      }
    }
  });
  it('the logout route is not a way to set cookies either', async () => {
    const res = await fetch(`${productionAdmin.base}/__test/logout`, { method: 'POST', headers: { origin: STAFF }, redirect: 'manual' });
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toBeNull();
  });
  it('sends HSTS, is never cached and never indexed', async () => {
    const res = await fetch(`${productionAdmin.base}/`);
    expect(res.headers.get('strict-transport-security')).toMatch(/max-age=\d+/);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
  });
  it('refuses to start at all if a test sign-in setting is present in production', async () => {
    for (const path of ['/', '/api/v1/me', '/__test/login']) {
      const res = await fetch(`${adminWithTestKey.base}${path}`, { method: path === '/__test/login' ? 'POST' : 'GET' });
      expect(res.status, path).toBe(503);
    }
    expect(await (await fetch(`${adminWithTestKey.base}/`)).text()).not.toContain('Sign in as');
  });
});

describe('the team area deployed before its Access values exist (staging, no issuer, no audience, no staff list)', () => {
  it('refuses every page, asset and API call, so nothing is exposed while it waits', async () => {
    for (const path of ['/', '/review/contributions', '/places', '/data', '/assets/css/admin.css', '/assets/js/admin.js', '/api/v1/me', '/api/v1/queue', '/api/v1/locations', '/api/v1/export/public', '/api/v1/settings', '/no-such-page']) {
      const res = await fetch(`${adminAwaitingAccess.base}${path}`);
      expect(res.status, path).toBe(503);
      expect(res.headers.get('cache-control'), path).toBe('no-store');
    }
    expect(await (await fetch(`${adminAwaitingAccess.base}/`)).text()).toContain('not configured');
  });
  it('accepts no token, no cookie, no preview sign-in and no change of any kind', async () => {
    const token = await signer.token('real.person@example.org', { iss: 'https://team.invalid', aud: 'real-audience-tag' });
    for (const headers of [{ 'cf-access-jwt-assertion': token }, { cookie: `sm_test_access=${token}` }, { 'cf-access-jwt-assertion': 'junk' }]) {
      for (const path of ['/', '/api/v1/me']) expect((await fetch(`${adminAwaitingAccess.base}${path}`, { headers })).status, path).toBe(503);
    }
    const login = await fetch(`${adminAwaitingAccess.base}/__test/login`, { method: 'POST', headers: { origin: STAFF, 'content-type': 'application/x-www-form-urlencoded' }, body: 'who=anyone%40example.test' });
    expect([404, 503]).toContain(login.status);
    expect(login.headers.get('set-cookie')).toBeNull();
    for (const method of ['POST', 'PATCH', 'PUT']) {
      const res = await fetch(`${adminAwaitingAccess.base}/api/v1/locations`, { method, headers: { origin: STAFF, 'content-type': 'application/json' }, body: '{}' });
      expect(res.status, method).toBe(503);
    }
  });
});

describe('the public site, run as staging with sharing switched on but no Turnstile site key', () => {
  it('offers no form at all (no person check, no form), but keeps browsing', async () => {
    for (const path of ['/contribute', `/contribute/${lib}`, '/suggest', `/correction/${lib}`]) expect((await fetch(`${stagingPublic.base}${path}`)).status, path).toBe(404);
    expect((await fetch(`${stagingPublic.base}/`)).status).toBe(200);
    expect((await fetch(`${stagingPublic.base}/locations/${lib}`)).status).toBe(200);
    const html = await (await fetch(`${stagingPublic.base}/locations/${lib}`)).text();
    expect(html).not.toContain('Share your experience');
    expect(html).not.toContain('/correction/');
    const config = (await (await fetch(`${stagingPublic.base}/api/v1/config`)).json()) as { data: { features: Record<string, boolean> } };
    expect(config.data.features).toEqual({ contributions: false, suggestions: false, corrections: false, community_locations: false });
  });
  it('the test double does not work: a send with the test token is refused and stores nothing', async () => {
    const before = stagingPublic.query('SELECT COUNT(*) AS n FROM observations')[0]?.['n'];
    const res = await post(stagingPublic, `/api/v1/locations/${lib}/contributions`, PUBLIC, contribution('test-pass'));
    expect(res.status).toBe(503);
    expect(stagingPublic.query('SELECT COUNT(*) AS n FROM observations')[0]?.['n']).toBe(before);
    const s = await post(stagingPublic, '/api/v1/suggestions', PUBLIC, { request_id: crypto.randomUUID(), name: 'Fictional Cafe', address: '1 Road', category: 'other', note: '', turnstile_token: 'test-pass' });
    expect(s.status).toBe(503);
  });
  it('shows no placeholder map, says it is a test version, is not indexable and sends HSTS', async () => {
    const res = await fetch(`${stagingPublic.base}/`);
    const html = await res.text();
    expect(html).not.toContain('data-mode="mock"');
    expect(html).not.toContain('Placeholder map');
    expect(html).not.toContain('map-pane');
    expect(html).toContain('Test version: this site is still being tested.');
    expect(html).not.toContain('made up'); // the staging places are real venues: the banner must not call them made up
    expect(html).toContain('noindex');
    expect(res.headers.get('strict-transport-security')).toMatch(/max-age=\d+/);
    expect(res.headers.get('content-security-policy')).not.toContain('maptiler');
  });
});

describe('the public site, run as production with a site key but no Turnstile secret', () => {
  it('never accepts the test token: nothing can be stored without a real person check', async () => {
    const before = productionPublic.query('SELECT COUNT(*) AS n FROM observations')[0]?.['n'];
    const res = await post(productionPublic, `/api/v1/locations/${lib}/contributions`, PUBLIC, contribution('test-pass'));
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { code: string } }).error.code).not.toBe('VERIFICATION_FAILED');
    for (const token of ['', 'anything', 'XXXX.DUMMY.TOKEN.XXXX']) expect((await post(productionPublic, `/api/v1/locations/${lib}/contributions`, PUBLIC, contribution(token))).status).toBeGreaterThanOrEqual(400);
    expect(productionPublic.query('SELECT COUNT(*) AS n FROM observations')[0]?.['n']).toBe(before);
  });
  it('the form is the real widget (the site key), with the widget host allowed only on form pages, and no test double in the page', async () => {
    const form = await fetch(`${productionPublic.base}/suggest`);
    const html = await form.text();
    expect(html).toContain('data-verify="widget"');
    expect(html).not.toContain('data-verify="test"');
    expect(form.headers.get('content-security-policy')).toContain('challenges.cloudflare.com');
    expect((await fetch(`${productionPublic.base}/guide`)).headers.get('content-security-policy')).not.toContain('challenges.cloudflare.com');
  });
  it('has no staging banner, no placeholder map, and sends HSTS', async () => {
    const res = await fetch(`${productionPublic.base}/`);
    const html = await res.text();
    expect(html).not.toContain('Test version');
    expect(html).not.toContain('data-mode="mock"');
    expect(res.headers.get('strict-transport-security')).toMatch(/max-age=\d+/);
  });
});

describe('the committed staging and production configuration', () => {
  const read = (rel: string) => parseJsonc(readFileSync(resolve(root, rel), 'utf8')) as Record<string, Json>;
  for (const file of ['apps/public/wrangler.jsonc', 'apps/admin/wrangler.jsonc']) {
    for (const env of ['staging', 'production']) {
      it(`${file} (${env}): no test settings, no secrets, every visitor flag off, no remote-bound resources`, () => {
        const block = (read(file)['env'] as Record<string, Record<string, Json>>)[env] as Record<string, Json>;
        const vars = block['vars'] as Record<string, string>;
        for (const key of Object.keys(vars)) {
          expect(key, key).not.toMatch(/^ACCESS_TEST_/);
          expect(key, key).not.toMatch(/SECRET|PRIVATE|ALLOWLIST|HMAC|TOKEN|PASSWORD/i);
        }
        for (const flag of ['ENABLE_CONTRIBUTIONS', 'ENABLE_SUGGESTIONS', 'ENABLE_CORRECTIONS', 'ENABLE_COMMUNITY_LOCATIONS']) expect(vars[flag], flag).toBe('false');
        expect(vars['APP_ENV']).toBe(env);
        expect(JSON.stringify(block)).not.toMatch(/"remote"\s*:\s*true/);
        expect(JSON.stringify(block)).not.toContain('example.test');
      });
    }
  }
  it('the local-only top-level block is the only place a preview or test setting could live', () => {
    for (const file of ['apps/public/wrangler.jsonc', 'apps/admin/wrangler.jsonc']) expect((read(file)['vars'] as Record<string, string>)['APP_ENV']).toBe('local');
  });
});
