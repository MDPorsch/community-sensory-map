// Admin Worker (spec 02, 05): a separate trust boundary. EVERY request, including static assets, is verified here (Access JWT +
// server-side allowlist) before anything is served; every mutation needs the exact admin Origin and JSON; nothing is cached.
import { SignJWT, importJWK } from 'jose';
import type { JWK } from 'jose';
import { parseAdminConfig } from '../../../packages/shared/src/config.ts';
import type { AdminConfig } from '../../../packages/shared/src/config.ts';
import { ERRORS, asHead, errorResponse, hstsEnabled, methodNotAllowedJson, newRequestId, redirect, securityHeaders, withBaselineHeaders } from '../../../packages/shared/src/http.ts';
import { originAllowed } from '../../../packages/shared/src/intake.ts';
import { parseAllowlist } from '../../../packages/shared/src/staff.ts';
import { handleApi } from './api.ts';
import { TEST_COOKIE, verifyStaff } from './auth.ts';
import { handlePage, signInPage } from './pages.ts';
import type { Ctx } from './store.ts';

const METHODS = ['GET', 'HEAD', 'POST', 'PATCH', 'PUT'] as const;

const text = (status: number, body: string, requestId: string): Response =>
  new Response(body, { status, headers: securityHeaders({ requestId, contentType: 'text/plain; charset=utf-8' }) });

/** TEST-ONLY: sign a fictional staff member in with the locally generated key. Exists only when test sign-in is configured. */
async function testLogin(request: Request, config: AdminConfig, env: Record<string, unknown>, requestId: string): Promise<Response> {
  const t = config.testAccess;
  if (!t?.privateJwk) return errorResponse(404, ERRORS.notFound, requestId);
  if (!originAllowed(request.headers.get('origin'), config.adminOrigin)) return errorResponse(403, { code: 'FORBIDDEN_ORIGIN', message: 'This request is not allowed from this address.' }, requestId);
  const form = await request.formData().catch(() => null);
  const email = String(form?.get('who') ?? '').trim().toLowerCase();
  const allow = parseAllowlist(env['STAFF_ALLOWLIST_JSON']);
  if (!allow.ok || !allow.list.has(email)) return errorResponse(403, { code: 'FORBIDDEN', message: 'That person is not on the staff list.' }, requestId);
  const jwk = JSON.parse(t.privateJwk) as JWK;
  const key = await importJWK(jwk, 'RS256');
  const sub = `preview-${[...email].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7).toString(16)}`;
  const token = await new SignJWT({ email }).setProtectedHeader({ alg: 'RS256', ...(jwk.kid ? { kid: jwk.kid } : {}) }).setIssuer(config.access.issuer).setAudience(config.access.audience).setSubject(sub).setIssuedAt().setExpirationTime('8h').sign(key);
  const res = redirect('/', 303, requestId);
  res.headers.set('set-cookie', `${TEST_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800`);
  return res;
}

async function route(request: Request, env: Env, requestId: string): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const isApi = path.startsWith('/api/');
  const raw = env as unknown as Record<string, unknown>;

  const parsed = parseAdminConfig(raw);
  if (!parsed.ok) return isApi ? errorResponse(503, ERRORS.notConfigured, requestId) : text(503, 'This service is not configured yet.\n', requestId);
  const config = parsed.config;

  if (!(METHODS as readonly string[]).includes(request.method)) return methodNotAllowedJson(METHODS, requestId);

  if (path === '/__test/login' && request.method === 'POST') return testLogin(request, config, raw, requestId);
  if (path === '/__test/logout' && request.method === 'POST' && config.testAccess) {
    const res = redirect('/', 303, requestId);
    res.headers.set('set-cookie', `${TEST_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
    return res;
  }

  const auth = await verifyStaff(request, config, raw);
  if (!auth.ok) {
    if (auth.status === 401) {
      if (isApi) return errorResponse(401, { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' }, requestId);
      if (config.testAccess?.privateJwk && request.method === 'GET') return signInPage(raw, requestId);
      return text(401, 'Sign in with your organisation account to continue.\n', requestId);
    }
    if (auth.status === 403) return isApi ? errorResponse(403, { code: 'FORBIDDEN', message: 'You do not have permission to do that.' }, requestId) : text(403, 'You do not have permission to use this service.\n', requestId);
    return isApi ? errorResponse(503, ERRORS.notConfigured, requestId) : text(503, 'This service is not configured yet.\n', requestId);
  }

  // Exact Origin on every mutation; there is no CORS and no state change on GET.
  if (request.method !== 'GET' && request.method !== 'HEAD' && !originAllowed(request.headers.get('origin'), config.adminOrigin)) {
    return errorResponse(403, { code: 'FORBIDDEN_ORIGIN', message: 'This request is not allowed from this address.' }, requestId);
  }

  const ctx: Ctx = { db: env.DB, staff: auth.staff, config, now: new Date() };
  try {
    if (isApi) return await handleApi(request, ctx, path, url, requestId);
    if (path.startsWith('/assets/')) return request.method === 'GET' || request.method === 'HEAD' ? await env.ASSETS.fetch(request) : methodNotAllowedJson(['GET', 'HEAD'], requestId);
    const page = await handlePage(request, ctx, path, url, requestId);
    return page ?? errorResponse(404, ERRORS.notFound, requestId);
  } catch {
    return isApi ? errorResponse(503, ERRORS.unavailable, requestId, { 'Retry-After': '60' }) : text(503, 'Temporarily unavailable. Please try again.\n', requestId);
  }
}

export async function handle(request: Request, env: Env): Promise<Response> {
  const requestId = newRequestId();
  const hsts = hstsEnabled((env as unknown as Record<string, unknown>)['APP_ENV']);
  let res: Response;
  try {
    res = await route(request, env, requestId);
  } catch {
    res = errorResponse(500, ERRORS.internal, requestId);
  }
  res = withBaselineHeaders(res, { requestId, hsts });
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  res.headers.set('Cache-Control', 'no-store'); // admin responses are never cached, whatever a builder said
  return request.method === 'HEAD' ? asHead(res) : res;
}
