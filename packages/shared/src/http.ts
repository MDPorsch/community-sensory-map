// HTTP conventions (spec 03 "HTTP conventions", 05 "Headers and browser protections").
// Success: {"data":...}. Error: {"error":{"code","message","fields?","request_id"}}. Errors are never cached
// and never contain stack traces, SQL or raw input.

export interface CspOptions {
  /** Cloudflare Turnstile script/frame/connect origins: only on routes that render the widget. */
  turnstile?: boolean;
  /** MapTiler tile origin: only on routes that show the map. */
  maptiler?: boolean;
  /** The vector map (MapLibre) also decodes tiles and sprites into blob images: allowed on the map route only, never for scripts. */
  glMap?: boolean;
}

/** The spec's CSP, narrowed per route. No wildcards, no unsafe-eval, no inline script. */
export function contentSecurityPolicy(opts: CspOptions = {}): string {
  const ts = 'https://challenges.cloudflare.com';
  const mt = 'https://api.maptiler.com';
  return [
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "default-src 'self'",
    `script-src 'self'${opts.turnstile ? ` ${ts}` : ''}`,
    "style-src 'self' 'unsafe-inline'", // Leaflet sets inline styles at runtime; scripts stay restricted
    `img-src 'self' data:${opts.maptiler ? ` ${mt}` : ''}${opts.glMap ? ' blob:' : ''}`,
    "font-src 'self'",
    `connect-src 'self'${opts.maptiler ? ` ${mt}` : ''}${opts.turnstile ? ` ${ts}` : ''}`,
    opts.turnstile ? `frame-src ${ts}` : "frame-src 'none'",
    "form-action 'self'",
  ].join('; ');
}

export type Cache = 'no-store' | 'revalidate';

export interface HeaderOptions extends CspOptions {
  cache?: Cache;
  /** Adds Strict-Transport-Security (HTTPS deployments only; never includeSubDomains/preload on a shared host). */
  hsts?: boolean;
  requestId?: string;
  contentType?: string;
}

export function securityHeaders(opts: HeaderOptions = {}): Headers {
  const h = new Headers();
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
  h.set('X-Frame-Options', 'DENY');
  h.set('Content-Security-Policy', contentSecurityPolicy(opts));
  h.set('Cache-Control', opts.cache === 'revalidate' ? 'public, max-age=0, must-revalidate' : 'no-store');
  if (opts.hsts) h.set('Strict-Transport-Security', 'max-age=31536000');
  if (opts.requestId) h.set('X-Request-Id', opts.requestId);
  if (opts.contentType) h.set('Content-Type', opts.contentType);
  return h;
}

/** HSTS is sent only by deployments that are served over HTTPS: staging and production. Anything else (local, unknown) never. */
export function hstsEnabled(appEnv: unknown): boolean {
  return appEnv === 'staging' || appEnv === 'production';
}

/**
 * The single place that guarantees every response the Worker produces carries the same baseline (review finding SM-004):
 * pages, JSON, GeoJSON, redirects, 405/404/503 errors, unconfigured responses. Individual builders still set their own
 * values (CSP narrowing, caching, content type); this only fills what is missing and adds HSTS where the deployment
 * calls for it, so a new response type cannot silently ship without the baseline or with a different HSTS policy.
 * It never overrides a header a builder already set.
 */
export function withBaselineHeaders(res: Response, opts: { requestId: string; hsts: boolean }): Response {
  const baseline = securityHeaders({ requestId: opts.requestId, hsts: opts.hsts });
  const headers = new Headers(res.headers);
  for (const [name, value] of baseline) if (!headers.has(name)) headers.set(name, value);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export function newRequestId(): string {
  return crypto.randomUUID();
}

export function jsonResponse(data: unknown, status: number, opts: HeaderOptions = {}): Response {
  return new Response(JSON.stringify({ data }), {
    status,
    headers: securityHeaders({ ...opts, contentType: 'application/json; charset=utf-8' }),
  });
}

export interface ErrorBody {
  code: string;
  message: string;
  fields?: Record<string, string>;
}

export function errorResponse(status: number, body: ErrorBody, requestId: string, extra: Record<string, string> = {}): Response {
  const headers = securityHeaders({ requestId, contentType: 'application/json; charset=utf-8', cache: 'no-store' });
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  const error: Record<string, unknown> = { code: body.code, message: body.message, request_id: requestId };
  if (body.fields) error['fields'] = body.fields;
  return new Response(JSON.stringify({ error }), { status, headers });
}

export const ERRORS = {
  notFound: { code: 'NOT_FOUND', message: 'Not found.' },
  methodNotAllowed: { code: 'METHOD_NOT_ALLOWED', message: 'This method is not allowed for this address.' },
  unavailable: { code: 'SERVICE_UNAVAILABLE', message: 'This service is temporarily unavailable. Please try again later.' },
  notConfigured: { code: 'NOT_CONFIGURED', message: 'This service is not configured yet.' },
  internal: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again later.' },
} as const;

/** Wrong method => 405 with an Allow header. */
export function methodNotAllowedJson(allow: readonly string[], requestId: string): Response {
  return errorResponse(405, ERRORS.methodNotAllowed, requestId, { Allow: allow.join(', ') });
}

export function redirect(location: string, status: 301 | 303 | 308 = 308, requestId?: string): Response {
  const h = securityHeaders(requestId ? { cache: 'no-store', requestId } : { cache: 'no-store' });
  h.set('Location', location);
  return new Response(null, { status, headers: h });
}

/** HEAD behaves like GET without a body. */
export function asHead(res: Response): Response {
  return new Response(null, { status: res.status, statusText: res.statusText, headers: res.headers });
}

/**
 * Normalise a trailing slash once (spec 02): returns the canonical path when a redirect is needed,
 * otherwise null. "/" itself is never redirected.
 */
export function canonicalPath(pathname: string): string | null {
  if (pathname.length > 1 && pathname.endsWith('/')) {
    const trimmed = pathname.replace(/\/+$/, '');
    return trimmed === '' ? '/' : trimmed;
  }
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function isUuid(s: string): boolean {
  return UUID.test(s);
}
