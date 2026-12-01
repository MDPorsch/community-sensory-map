// Public Worker request handling (spec 02/03). GET and HEAD only in this phase; every response carries the
// security headers; configuration or database trouble yields an honest 503 and never fake or stale data.
import { buildPublicCards } from '../../../packages/shared/src/aggregation.ts';
import { parsePublicConfig, publicConfigView } from '../../../packages/shared/src/config.ts';
import type { PublicConfig } from '../../../packages/shared/src/config.ts';
import { localDateInZone } from '../../../packages/shared/src/dates.ts';
import { FRAMEWORK_VERSION, publicFramework } from '../../../packages/shared/src/framework.ts';
import { loadProfileData, loadPublicSnapshot } from '../../../packages/shared/src/db.ts';
import {
  ERRORS, asHead, canonicalPath, errorResponse, hstsEnabled, isUuid, jsonResponse, methodNotAllowedJson, newRequestId, redirect, securityHeaders,
  withBaselineHeaders,
} from '../../../packages/shared/src/http.ts';
import type { CspOptions } from '../../../packages/shared/src/http.ts';
import { buildProfile } from '../../../packages/shared/src/read-model.ts';
import type { SafeHtml } from '../../../packages/shared/src/html.ts';
import { sortCards } from '../../../packages/shared/src/filtering.ts';
import { WINDOW_DAYS } from '../../../packages/shared/src/aggregation.ts';
import { explorePage } from './templates/explore.ts';
import { layout } from './templates/layout.ts';
import { accessibilityPage, aboutPage, contactPage, guidePage, notFoundPage, privacyPage, unavailablePage } from './templates/pages.ts';
import { profilePage } from './templates/profile.ts';

const PAGE_METHODS = ['GET', 'HEAD'] as const;

interface Ctx {
  requestId: string;
  config: PublicConfig;
  db: Env['DB'];
  url: URL;
}

function page(ctx: Ctx, status: number, title: string, path: string, main: SafeHtml, csp: CspOptions = {}, scripts: readonly string[] = []): Response {
  const body = layout({ title, config: ctx.config, path, main, scripts });
  const headers = securityHeaders({
    ...csp,
    requestId: ctx.requestId,
    contentType: 'text/html; charset=utf-8',
    cache: status === 200 ? 'revalidate' : 'no-store',
  });
  return new Response(body, { status, headers });
}

function today(config: PublicConfig): string {
  return localDateInZone(new Date(), config.city.timeZone);
}

function api(ctx: Ctx, data: unknown): Response {
  return jsonResponse(data, 200, { requestId: ctx.requestId, cache: 'revalidate' });
}

async function listCards(ctx: Ctx) {
  const snap = await loadPublicSnapshot(ctx.db, today(ctx.config));
  return buildPublicCards(snap.locations, snap.facilities, snap.observations, today(ctx.config));
}

async function handleApi(ctx: Ctx, path: string): Promise<Response> {
  if (path === '/api/v1/config') return api(ctx, publicConfigView(ctx.config, FRAMEWORK_VERSION));
  if (path === '/api/v1/framework') return api(ctx, publicFramework());
  if (path === '/api/v1/locations') {
    const cards = sortCards(await listCards(ctx), 'az');
    return api(ctx, { locations: cards, framework_version: FRAMEWORK_VERSION, generated_at: new Date().toISOString(), window_days: WINDOW_DAYS });
  }
  if (path === '/api/v1/locations.geojson') {
    const cards = sortCards(await listCards(ctx), 'az');
    return new Response(
      JSON.stringify({
        data: {
          type: 'FeatureCollection',
          features: cards.map((c) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [c.longitude, c.latitude] },
            properties: { id: c.id, name: c.name, category: c.category, status: 'published', verification: c.verification },
          })),
        },
      }),
      { status: 200, headers: securityHeaders({ requestId: ctx.requestId, cache: 'revalidate', contentType: 'application/geo+json; charset=utf-8' }) },
    );
  }
  const m = /^\/api\/v1\/locations\/([^/]+)$/.exec(path);
  if (m) {
    const id = m[1] as string;
    if (!isUuid(id)) return errorResponse(404, ERRORS.notFound, ctx.requestId);
    const data = await loadProfileData(ctx.db, id, today(ctx.config));
    const profile = data ? buildProfile(data, today(ctx.config)) : null;
    return profile ? api(ctx, profile) : errorResponse(404, ERRORS.notFound, ctx.requestId);
  }
  return errorResponse(404, ERRORS.notFound, ctx.requestId);
}

async function handlePage(ctx: Ctx, path: string): Promise<Response> {
  const c = ctx.config;
  if (path === '/') return page(ctx, 200, 'Explore places', path, explorePage(await listCards(ctx), c.city.name), {}, ['/assets/js/explore.js']);
  if (path === '/guide') return page(ctx, 200, 'How ratings work', path, guidePage());
  if (path === '/about') return page(ctx, 200, 'About', path, aboutPage(c));
  if (path === '/privacy') return page(ctx, 200, 'Privacy', path, privacyPage(c));
  if (path === '/accessibility') return page(ctx, 200, 'Accessibility', path, accessibilityPage(c));
  if (path === '/contact') return page(ctx, 200, 'Contact', path, contactPage(c));
  const m = /^\/locations\/([^/]+)$/.exec(path);
  if (m) {
    const id = m[1] as string;
    const data = isUuid(id) ? await loadProfileData(ctx.db, id, today(c)) : null;
    const profile = data ? buildProfile(data, today(c)) : null;
    if (!profile) return page(ctx, 404, 'Page not found', path, notFoundPage());
    return page(ctx, 200, profile.name, path, profilePage(profile, c.supportEmail));
  }
  // Routes that arrive in later phases (map, forms, downloads) and anything unknown: neutral 404, no fake content.
  return page(ctx, 404, 'Page not found', path, notFoundPage());
}

async function route(request: Request, env: Env, requestId: string): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const isApi = path.startsWith('/api/');

  if (!(PAGE_METHODS as readonly string[]).includes(request.method)) {
    return methodNotAllowedJson(PAGE_METHODS, requestId);
  }

  const canon = canonicalPath(path);
  if (canon !== null) return redirect(`${canon}${url.search}`, 308, requestId);

  const parsed = parsePublicConfig(env as unknown as Record<string, unknown>);
  if (!parsed.ok) {
    // Never echo which values are wrong to the public; the verifier and logs-free design keep this private.
    return isApi
      ? errorResponse(503, ERRORS.notConfigured, requestId)
      : new Response('This service is not configured yet.\n', { status: 503, headers: securityHeaders({ requestId, contentType: 'text/plain; charset=utf-8' }) });
  }
  const ctx: Ctx = { requestId, config: parsed.config, db: env.DB, url };

  let res: Response;
  try {
    res = isApi ? await handleApi(ctx, path) : await handlePage(ctx, path);
  } catch {
    // Database or rendering failure: honest 503, no stack, no SQL, no stale or fake data.
    res = isApi
      ? errorResponse(503, ERRORS.unavailable, requestId, { 'Retry-After': '60' })
      : page(ctx, 503, 'Temporarily unavailable', path, unavailablePage(parsed.config.supportEmail));
    if (!isApi) res.headers.set('Retry-After', '60');
  }
  return res;
}

/**
 * Entry point. Every response, including the ones produced before configuration is read (405, trailing-slash redirect)
 * and the last-resort 500, leaves through withBaselineHeaders, so HSTS and the baseline are uniform (SM-004). HSTS
 * follows APP_ENV exactly: staging and production only, never local or an unrecognised value.
 */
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
  return request.method === 'HEAD' ? asHead(res) : res;
}
