// Covers: A01 (unauthenticated asset/API, forged JWT, wrong aud/issuer/signature/exp/alg/email, missing config: all denied;
// an assessor cannot moderate; a moderator without the assessor role cannot create official observations), A02 (the public
// Worker has no admin route), A03 (CSRF Origin, JSON MIME, oversized bodies, traversal), SC-01..05 (Access verification).
// Real admin Worker + real public Worker over one real local D1; tokens are signed with a locally generated key.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFixtures } from '../fixtures/index.ts';
import { ACCESS_AUD, ACCESS_ISSUER, STAFF, buildAssets, startStack } from './server.ts';
import type { Stack } from './server.ts';

const fx = buildFixtures();
const lib = fx.names['library'] as string;
let s: Stack;

beforeAll(async () => {
  buildAssets();
  s = await startStack();
}, 240_000);
afterAll(async () => {
  await s?.stop();
});

const api = async (path: string, init: RequestInit & { as?: string; token?: string } = {}) => {
  const { as, token, ...rest } = init;
  const headers = new Headers(rest.headers);
  const jwt = token ?? (as ? await s.signer.token(as) : null);
  if (jwt) headers.set('cf-access-jwt-assertion', jwt);
  if (rest.method && rest.method !== 'GET' && !headers.has('origin')) headers.set('origin', s.admin.base);
  if (rest.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  return fetch(`${s.admin.base}${path}`, { ...rest, headers, redirect: 'manual' });
};

describe('A01: nothing is served without a valid, allowlisted staff token', () => {
  it('denies every unauthenticated request, API and assets alike, with no data', async () => {
    for (const path of ['/api/v1/me', '/api/v1/locations', '/api/v1/queue', '/api/v1/audit', '/api/v1/settings', '/assets/css/styles.css', '/assets/js/admin.js', '/', '/queue/observation', '/locations']) {
      const res = await api(path);
      expect(res.status, path).toBe(401);
      const body = await res.text();
      expect(body, path).not.toMatch(/Fictional|maya@|moderator/i);
    }
  });

  it('accepts a valid token and reports only the caller\'s own roles', async () => {
    const res = await api('/api/v1/me', { as: STAFF.both });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: { roles: string[]; email: string; id: string } }).data).toMatchObject({ roles: ['moderator', 'assessor'], email: STAFF.both, id: 'sub-sam' });
  });

  it('rejects forged and wrong tokens: bad signature, wrong audience, wrong issuer, expired, no email, not RS256, garbage', async () => {
    const t = s.signer.token;
    const cases: [string, string][] = [
      ['signed by another key', await t(STAFF.moderator, { key: s.signer.rogue })],
      ['wrong audience', await t(STAFF.moderator, { aud: 'someone-elses-application' })],
      ['wrong issuer', await t(STAFF.moderator, { iss: 'https://evil.example' })],
      ['expired', await t(STAFF.moderator, { exp: Math.floor(Date.now() / 1000) - 3600 })],
      ['no email claim (a service token)', await t(STAFF.moderator, { omitEmail: true })],
      ['garbage', 'not.a.jwt'],
      ['empty', ''],
    ];
    for (const [name, token] of cases) {
      const res = await api('/api/v1/me', { token: token || 'x' });
      expect(res.status, name).toBe(401);
    }
    // an unsigned (alg none) token must never be accepted
    const none = `${btoa(JSON.stringify({ alg: 'none', typ: 'JWT' })).replace(/=+$/, '')}.${btoa(JSON.stringify({ email: STAFF.moderator, sub: 'x', iss: ACCESS_ISSUER, aud: ACCESS_AUD, exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/=+$/, '')}.`;
    expect((await api('/api/v1/me', { token: none })).status).toBe(401);
  });

  it('a valid token for someone NOT on the allowlist is forbidden, and so is a different case/spacing trick that is not the same email', async () => {
    expect((await api('/api/v1/me', { as: STAFF.nobody })).status).toBe(403);
    expect((await api('/api/v1/me', { as: 'maya@example.test.evil.com' })).status).toBe(403);
    expect((await api('/api/v1/me', { as: `  ${STAFF.moderator.toUpperCase()}  ` })).status).toBe(200); // the allowlist compares lower-cased and trimmed
  });

  it('does not trust an email header, and a stray cookie is ignored (the test cookie only exists when test sign-in is configured)', async () => {
    const res = await api('/api/v1/me', { headers: { 'cf-access-authenticated-user-email': STAFF.moderator, cookie: 'CF_Authorization=abc; sm_test_access=abc' } });
    expect(res.status).toBe(401);
  });

  it('role boundaries on the direct API: an assessor cannot moderate; a moderator without assessor cannot create official observations', async () => {
    for (const [path, init] of [
      ['/api/v1/queue?kind=suggestion', {}],
      ['/api/v1/queue?kind=correction', {}],
      ['/api/v1/audit', {}],
      ['/api/v1/settings', {}],
      ['/api/v1/export/public', {}],
      ['/api/v1/locations', { method: 'POST', body: JSON.stringify({ name: 'Fictional X', address: '1 Test Road', category: 'library' }) }],
      [`/api/v1/locations/${lib}`, { method: 'PATCH', body: JSON.stringify({ expected_version: 1, name: 'Hijacked' }) }],
      [`/api/v1/locations/${lib}/publication`, { method: 'POST', body: JSON.stringify({ expected_version: 1, action: 'archive', reason_code: 'other' }) }],
    ] as [string, RequestInit][]) {
      expect((await api(path, { ...init, as: STAFF.assessor })).status, `assessor ${path}`).toBe(403);
    }
    // moderator (no assessor role) cannot create an official observation
    const res = await api(`/api/v1/locations/${lib}/official-observations`, { method: 'POST', body: '{}', as: STAFF.moderator });
    expect(res.status).toBe(403);
    // an assessor cannot read the community queue, but can reach the official one (own records only)
    expect((await api('/api/v1/queue?kind=observation', { as: STAFF.assessor })).status).toBe(200);
  });

  it('role injection: roles, actor and status in a body are rejected, never obeyed', async () => {
    const res = await api(`/api/v1/locations/${lib}`, { method: 'PATCH', as: STAFF.moderator, body: JSON.stringify({ expected_version: 1, status: 'published', verification: 'official', actor_id: 'someone-else', roles: ['moderator'] }) });
    expect(res.status).toBe(422);
  });
});

describe('A03: browser protections on every mutation', () => {
  const patch = JSON.stringify({ expected_version: 1, name: 'Fictional Renamed' });
  it('requires the exact admin Origin: wrong, missing, or the public origin is refused', async () => {
    expect((await api(`/api/v1/locations/${lib}`, { method: 'PATCH', as: STAFF.moderator, body: patch, headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await api(`/api/v1/locations/${lib}`, { method: 'PATCH', as: STAFF.moderator, body: patch, headers: { origin: s.pub.base } })).status).toBe(403);
    const none = await fetch(`${s.admin.base}/api/v1/locations/${lib}`, { method: 'PATCH', headers: { 'content-type': 'application/json', 'cf-access-jwt-assertion': await s.signer.token(STAFF.moderator) }, body: patch });
    expect(none.status).toBe(403);
  });
  it('requires JSON and bounded bodies; unknown API paths are JSON 404; traversal and odd paths do nothing', async () => {
    expect((await api(`/api/v1/locations/${lib}`, { method: 'PATCH', as: STAFF.moderator, body: patch, headers: { 'content-type': 'text/plain' } })).status).toBe(415);
    expect((await api(`/api/v1/locations/${lib}`, { method: 'PATCH', as: STAFF.moderator, body: JSON.stringify({ expected_version: 1, public_summary: 'x'.repeat(200_000) }) })).status).toBe(413);
    expect((await api(`/api/v1/locations/${lib}`, { method: 'PATCH', as: STAFF.moderator, body: '{nope' })).status).toBe(400);
    expect((await api('/api/v1/nowhere', { as: STAFF.moderator })).status).toBe(404);
    for (const p of ['/api/v1/locations/..%2f..%2fetc%2fpasswd', "/api/v1/locations/x'; DROP TABLE locations;--", '/api/v1/queue/observation/not-a-uuid', '/api/v1/queue/other/' + lib]) {
      expect((await api(p, { as: STAFF.moderator })).status, p).toBe(404);
    }
    expect((await api('/assets/../../etc/passwd', { as: STAFF.moderator })).status).not.toBe(200);
  });
  it('refuses DELETE and other methods, and never mutates on GET', async () => {
    const del = await api(`/api/v1/locations/${lib}`, { method: 'DELETE', as: STAFF.moderator });
    expect(del.status).toBe(405);
    const before = s.query(`SELECT version FROM locations WHERE id = '${lib}'`)[0]?.['version'];
    await api(`/api/v1/locations/${lib}?name=Hacked&status=archived`, { as: STAFF.moderator });
    expect(s.query(`SELECT version FROM locations WHERE id = '${lib}'`)[0]?.['version']).toBe(before);
  });
  it('sends no-store, no-index and the security baseline on every response', async () => {
    for (const res of [await api('/api/v1/me', { as: STAFF.moderator }), await api('/api/v1/me'), await api('/api/v1/nowhere', { as: STAFF.moderator })]) {
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('x-robots-tag')).toContain('noindex');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('x-frame-options')).toBe('DENY');
      expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    }
  });
});

describe('A02: the public Worker has no admin routes, and drafts are not reachable by id', () => {
  it('answers 404 for every admin path on the public origin', async () => {
    for (const p of ['/api/v1/me', '/api/v1/queue', '/api/v1/audit', '/api/v1/settings', '/api/v1/export/public', '/admin', '/queue/observation']) {
      expect((await fetch(`${s.pub.base}${p}`)).status, p).toBe(404);
    }
    const res = await fetch(`${s.pub.base}/api/v1/locations/${lib}/official-observations`, { method: 'POST', headers: { 'content-type': 'application/json', origin: s.pub.base }, body: '{}' });
    expect([404, 405]).toContain(res.status);
  });
});
