// The owner-run live checks and the CPU summariser, against stubs that behave like a correct staging deployment and like
// several broken ones (a leaked preview sign-in, an active test double, a placeholder map, a forged token accepted).
import { describe, expect, it } from 'vitest';
import { checkStaging } from '../../scripts/lib/staging-check.ts';
import type { Fetch, Reply } from '../../scripts/lib/staging-check.ts';
import { summariseTail } from '../../scripts/lib/tail-summary.ts';

const PUB = 'https://sensory-map-staging.example.workers.dev';
const ADM = 'https://sensory-map-admin-staging.example.workers.dev';
const reply = (status: number, body = '', headers: Record<string, string> = {}): Reply => ({ status, text: async () => body, headers: { get: (n: string) => headers[n.toLowerCase()] ?? null } });
const good = { hsts: 'max-age=31536000', csp: "default-src 'self'; script-src 'self'" };

interface Break {
  noBanner?: boolean;
  mockMap?: boolean;
  noHsts?: boolean;
  testDouble?: boolean;
  openAdmin?: boolean;
  previewLogin?: boolean;
  forgedAccepted?: boolean;
  personas?: boolean;
  noKey?: boolean;
  secretInConfig?: boolean;
}
function deployment(b: Break = {}): Fetch {
  return async (url, init) => {
    const path = url.replace(PUB, '').replace(ADM, '');
    if (url.startsWith(PUB)) {
      if (path === '/' || path === '') return reply(200, `<meta name="robots" content="noindex">${b.noBanner ? '' : 'Test version'} ${b.mockMap ? 'data-mode="mock"' : ''} ${b.noKey ? '' : 'data-key="pk"'}`, { 'strict-transport-security': b.noHsts ? '' : good.hsts, 'content-security-policy': good.csp });
      if (path === '/api/v1/config') return reply(200, b.secretInConfig ? '{"HMAC":"x"}' : '{"data":{}}');
      if (path === '/api/v1/locations') return reply(200, JSON.stringify({ data: { locations: [{ id: 'place-1' }] } }));
      if (path.endsWith('/contributions')) return reply(b.testDouble ? 202 : 403, '{}');
    }
    if (url.startsWith(ADM)) {
      if (path === '/__test/login') return b.previewLogin ? reply(303, '', { 'set-cookie': 'sm_test_access=x' }) : reply(404);
      if (init?.headers?.['cf-access-jwt-assertion']) return b.forgedAccepted ? reply(200, '{}') : reply(401);
      if (b.openAdmin) return reply(200, b.personas ? 'Sign in as maya' : 'ok');
      return reply(302, b.personas ? 'Sign in as maya' : '');
    }
    return reply(404);
  };
}
const run = (b?: Break) => checkStaging({ publicUrl: PUB, adminUrl: `${ADM}/`, fetchImpl: deployment(b) });
/** A deployment whose PUBLIC address is behind Cloudflare Access for invited testers (signed out, everything is sent to sign in). */
const restricted = (open = false): Fetch => async (url, init) => (url.startsWith(PUB) && !open ? reply(302, '', { location: 'https://team.cloudflareaccess.com/cdn-cgi/access/login/x' }) : deployment()(url, init));
const failed = (probes: { ok: boolean; name: string }[]) => probes.filter((p) => !p.ok).map((p) => p.name);

describe('live staging checks', () => {
  it('pass for a correct deployment', async () => {
    const probes = await run();
    expect(failed(probes)).toEqual([]);
    expect(probes.length).toBeGreaterThanOrEqual(15);
  });
  it.each([
    ['no test banner', { noBanner: true }, 'It says it is a test version'],
    ['a placeholder map', { mockMap: true }, 'No placeholder map'],
    ['no HSTS', { noHsts: true }, 'HTTPS only (HSTS)'],
    ['no map key', { noKey: true }, 'A real map key is configured'],
    ['a secret in the public settings', { secretInConfig: true }, 'The public settings hold no secret'],
    ['an active test double', { testDouble: true }, 'The test token is refused'],
    ['a preview sign-in', { previewLogin: true }, 'There is no preview sign-in'],
    ['a forged token accepted', { forgedAccepted: true }, 'A forged staff token is turned away'],
    ['the team area open without signing in', { openAdmin: true }, 'Signed out, / is turned away'],
    ['made-up staff on the sign-in page', { personas: true }, 'No made-up staff on the sign-in page'],
  ] as const)('fails for %s, and says which check', async (_n, b, name) => {
    expect(failed(await run(b))).toContain(name);
  });
  it('says plainly when a site cannot be reached', async () => {
    const probes = await checkStaging({ publicUrl: PUB, adminUrl: ADM, fetchImpl: async () => { throw new Error('getaddrinfo ENOTFOUND'); } });
    expect(probes.find((p) => p.name === 'The public site answers')?.detail).toContain('Could not reach');
    expect(failed(probes).length).toBeGreaterThan(3);
  });
});

describe('live staging checks while the team area is not deployed yet', () => {
  it('check only the public site, and say nothing about the team area', async () => {
    const probes = await checkStaging({ publicUrl: PUB, adminUrl: null, fetchImpl: deployment() });
    expect(failed(probes)).toEqual([]);
    expect(probes.map((p) => p.name).some((n) => /Signed out, \/|forged|preview sign-in|made-up staff/.test(n))).toBe(false);
    expect(probes.length).toBeGreaterThanOrEqual(9);
  });
  it('still catches a broken public site', async () => {
    expect(failed(await checkStaging({ publicUrl: PUB, adminUrl: null, fetchImpl: deployment({ mockMap: true, testDouble: true }) }))).toEqual(expect.arrayContaining(['No placeholder map', 'The test token is refused']));
  });
});

describe('live staging checks, public address restricted to invited testers', () => {
  const runRestricted = (open = false) => checkStaging({ publicUrl: PUB, adminUrl: ADM, fetchImpl: restricted(open), publicRestricted: true });
  it('pass when signed-out visitors are sent to the Access sign-in', async () => {
    const probes = await runRestricted();
    expect(failed(probes)).toEqual([]);
    expect(probes.map((p) => p.name)).toContain('Signed out, visitors are sent to the Cloudflare Access sign-in');
    expect(probes.map((p) => p.name)).not.toContain('It says it is a test version'); // it cannot read pages it is not allowed to see
  });
  it('fail, saying which page, when the public site is open to anyone', async () => {
    expect(failed(await runRestricted(true))).toEqual(expect.arrayContaining(['Signed out, the public / is turned away', 'Signed out, the public /api/v1/locations is turned away']));
  });
  it('fail when a sign-in redirect goes anywhere but Cloudflare Access', async () => {
    const wrong: Fetch = async (url, init) => (url.startsWith(PUB) ? reply(302, '', { location: 'https://evil.example/login' }) : deployment()(url, init));
    expect(failed(await checkStaging({ publicUrl: PUB, adminUrl: ADM, fetchImpl: wrong, publicRestricted: true }))).toContain('Signed out, visitors are sent to the Cloudflare Access sign-in');
  });
});

describe('summarising wrangler tail output', () => {
  const ev = (cpu: number, outcome = 'ok') => JSON.stringify({ outcome, scriptName: 'x', eventTimestamp: 1, event: { request: { url: 'https://x/api/v1/locations' } }, cpuTime: cpu });
  it('gives the median, the 95th percentile and how many went over the limit', () => {
    const lines = [...[1, 2, 2, 3, 3, 3, 4, 4, 6, 12].map((n) => ev(n)), 'not json', '', '{broken'];
    const s = summariseTail(lines, 10);
    expect(s).toMatchObject({ events: 10, withCpu: 10, field: 'cpuTime', max: 12, overLimit: 1, errors: 0 });
    expect(s.p50).toBe(3);
    expect(s.p95).toBe(12);
  });
  it('finds a CPU field wherever it is and counts failed invocations', () => {
    const s = summariseTail([JSON.stringify({ outcome: 'exception', diagnostics: { CPUTimeMs: 7 } }), JSON.stringify({ outcome: 'ok', CPUTimeMs: 3 })], 10);
    expect(s).toMatchObject({ events: 2, withCpu: 2, field: 'CPUTimeMs', errors: 1 });
  });
  it('reads the pretty-printed objects wrangler tail really produces, and groups them by page with ids folded together', () => {
    const pretty = (cpu: number, path: string) => JSON.stringify({ wallTime: 50, cpuTime: cpu, outcome: 'ok', event: { request: { url: `https://x.example${path}`, method: 'GET', headers: { 'user-agent': 'a "quoted" { brace' } } } }, null, 4);
    const text = ['Successfully created tail, expires at later', pretty(3, '/api/v1/locations'), pretty(5, '/api/v1/locations'), pretty(2, '/locations/00000000-0000-4000-8000-000000000001'), pretty(4, '/locations/00000000-0000-4000-8000-000000000002'), 'Connected'].join('\n');
    const s = summariseTail(text.split('\n'), 10);
    expect(s).toMatchObject({ events: 4, withCpu: 4, field: 'cpuTime', max: 5 });
    expect(s.byPath['/api/v1/locations']).toEqual({ n: 2, p50: 5, p95: 5, max: 5 });
    expect(s.byPath['/locations/:id']?.n).toBe(2);
  });
  it('is honest when there is nothing to summarise', () => {
    expect(summariseTail([])).toMatchObject({ events: 0, withCpu: 0, p50: null });
    expect(summariseTail([JSON.stringify({ outcome: 'ok' })])).toMatchObject({ events: 1, withCpu: 0, field: null, max: null });
  });
});
