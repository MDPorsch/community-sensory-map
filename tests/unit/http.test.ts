// Covers: A03/A10 header baseline (CSP narrowing, no-store errors), spec 02 routing helpers.
import { describe, expect, it } from 'vitest';
import {
  asHead, canonicalPath, contentSecurityPolicy, errorResponse, isUuid, jsonResponse, methodNotAllowedJson, redirect, securityHeaders,
} from '../../packages/shared/src/http.ts';

describe('content security policy', () => {
  it('is restrictive by default: no provider origins, no frames, no inline script', () => {
    const csp = contentSecurityPolicy();
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("frame-src 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).not.toContain('challenges.cloudflare.com');
    expect(csp).not.toContain('maptiler');
    expect(csp).not.toMatch(/unsafe-eval|unsafe-inline.*script|\*/);
    expect(csp.match(/script-src[^;]*/)?.[0]).not.toContain('unsafe-inline');
  });
  it('adds Turnstile and MapTiler only when asked, never with wildcards', () => {
    const ts = contentSecurityPolicy({ turnstile: true });
    expect(ts).toMatch(/script-src 'self' https:\/\/challenges\.cloudflare\.com/);
    expect(ts).toContain('frame-src https://challenges.cloudflare.com');
    expect(ts).not.toContain('maptiler');
    const map = contentSecurityPolicy({ maptiler: true });
    expect(map).toContain('img-src \'self\' data: https://api.maptiler.com');
    expect(map).toContain("connect-src 'self' https://api.maptiler.com");
    expect(map).not.toContain('challenges');
    expect(contentSecurityPolicy({ turnstile: true, maptiler: true })).not.toContain('*');
  });
});

describe('security headers', () => {
  it('sets the baseline on every response', () => {
    const h = securityHeaders({ requestId: 'r1' });
    expect(h.get('X-Content-Type-Options')).toBe('nosniff');
    expect(h.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(h.get('Permissions-Policy')).toBe('geolocation=(), camera=(), microphone=()');
    expect(h.get('X-Frame-Options')).toBe('DENY');
    expect(h.get('X-Request-Id')).toBe('r1');
    expect(h.get('Cache-Control')).toBe('no-store');
    expect(h.get('Strict-Transport-Security')).toBeNull();
    expect(securityHeaders({ hsts: true }).get('Strict-Transport-Security')).toBe('max-age=31536000');
    expect(securityHeaders({ cache: 'revalidate' }).get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
  });
});

describe('response envelopes', () => {
  it('wraps successes in {data}', async () => {
    const res = jsonResponse({ a: 1 }, 200);
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(await res.json()).toEqual({ data: { a: 1 } });
  });
  it('wraps errors with a request id, never caches them and never leaks internals', async () => {
    const res = errorResponse(422, { code: 'VALIDATION_ERROR', message: 'Check the highlighted fields.', fields: { x: 'bad' } }, 'req-1');
    expect(res.status).toBe(422);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Request-Id')).toBe('req-1');
    expect(await res.json()).toEqual({ error: { code: 'VALIDATION_ERROR', message: 'Check the highlighted fields.', fields: { x: 'bad' }, request_id: 'req-1' } });
  });
  it('answers wrong methods with 405 and an Allow header', async () => {
    const res = methodNotAllowedJson(['GET', 'HEAD'], 'r');
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('GET, HEAD');
  });
  it('redirects with 308 by default and keeps security headers', () => {
    const res = redirect('/guide');
    expect(res.status).toBe(308);
    expect(res.headers.get('Location')).toBe('/guide');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });
  it('HEAD keeps status and headers but drops the body', async () => {
    const res = asHead(jsonResponse({ big: 'x'.repeat(100) }, 200));
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('json');
    expect(await res.text()).toBe('');
  });
});

describe('path helpers', () => {
  it('normalises trailing slashes once and never the root', () => {
    expect(canonicalPath('/guide/')).toBe('/guide');
    expect(canonicalPath('/locations/abc//')).toBe('/locations/abc');
    expect(canonicalPath('/')).toBeNull();
    expect(canonicalPath('/guide')).toBeNull();
  });
  it('validates UUID shape', () => {
    expect(isUuid('00000000-0000-4000-8000-000000000001')).toBe(true);
    for (const bad of ['', 'abc', '../etc/passwd', '00000000-0000-4000-8000-00000000000G', '00000000-0000-4000-8000-0000000000011', "x'; DROP TABLE locations;--"]) {
      expect(isUuid(bad)).toBe(false);
    }
  });
});
