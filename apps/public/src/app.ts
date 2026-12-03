// Public Worker request handling (spec 02/03). GET and HEAD only in this phase; every response carries the
// security headers; configuration or database trouble yields an honest 503 and never fake or stale data.
import { buildPublicCardsFromGroups } from '../../../packages/shared/src/aggregation.ts';
import type { LocationCard } from '../../../packages/shared/src/aggregation.ts';
import { parsePublicConfig, publicConfigView } from '../../../packages/shared/src/config.ts';
import type { PublicConfig } from '../../../packages/shared/src/config.ts';
import { localDateInZone } from '../../../packages/shared/src/dates.ts';
import { FRAMEWORK_VERSION, publicFramework } from '../../../packages/shared/src/framework.ts';
import { loadProfileData, loadPublicGroups } from '../../../packages/shared/src/db.ts';
import {
  ERRORS, asHead, canonicalPath, errorResponse, hstsEnabled, isUuid, jsonResponse, methodNotAllowedJson, newRequestId, redirect, securityHeaders,
  withBaselineHeaders,
} from '../../../packages/shared/src/http.ts';
import type { CspOptions } from '../../../packages/shared/src/http.ts';
import { buildProfile } from '../../../packages/shared/src/read-model.ts';
import type { SafeHtml } from '../../../packages/shared/src/html.ts';
import { sortCards } from '../../../packages/shared/src/filtering.ts';
import { toListCard } from '../../../packages/shared/src/list-model.ts';
import { TtlCache, cacheSeconds } from '../../../packages/shared/src/ttl-cache.ts';
import { addDays } from '../../../packages/shared/src/dates.ts';
import { WINDOW_DAYS } from '../../../packages/shared/src/aggregation.ts';
import { explorePage } from './templates/explore.ts';
import type { MapInfo } from './templates/explore.ts';
import { contributePage, contributePlacesPage } from './templates/contribute.ts';
import { handleContribution, handleCorrection, handleSuggestion } from './intake.ts';
import { correctionPage, suggestPage } from './templates/requests.ts';
import { layout } from './templates/layout.ts';
import type { PageWidth } from './templates/layout.ts';
import { accessibilityPage, aboutPage, contactPage, guidePage, notFoundPage, privacyPage, unavailablePage } from './templates/pages.ts';
import { profilePage } from './templates/profile.ts';

const PAGE_METHODS = ['GET', 'HEAD'] as const;

interface Ctx {
  requestId: string;
  config: PublicConfig;
  db: Env['DB'];
  url: URL;
  env: Record<string, unknown>;
}

/** Public list read model, kept for at most 60 seconds per isolate (see ttl-cache.ts for what it may hold). */
const LIST_CACHE = new TtlCache<LocationCard[]>();

function page(ctx: Ctx, status: number, title: string, path: string, main: SafeHtml, csp: CspOptions = {}, scripts: readonly string[] = [], width: PageWidth = 'narrow'): Response {
  const body = layout({ title, config: ctx.config, path, main, scripts, width });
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

async function listCards(ctx: Ctx): Promise<LocationCard[]> {
  const day = today(ctx.config);
  const ttl = cacheSeconds(ctx.env['LIST_CACHE_SECONDS']);
  let key = day;
  if (ttl > 0) {
    // Every public-visible change by staff (approving a contribution, publishing, archiving, editing a place) writes an audit
    // row in the same transaction, so the newest audit id is a version of the public data. One primary-key read per request
    // makes a moderation change show on the NEXT request, in every isolate; the 60 seconds only bounds what is not logged
    // (for example the date rolling over). The admin Worker never needs to reach into this Worker's memory.
    const v = await ctx.db.prepare('SELECT COALESCE(MAX(id), 0) AS v FROM moderation_log').first<{ v: number }>();
    key = `${day}:${v?.v ?? 0}`;
    const hit = LIST_CACHE.get(key, Date.now());
    if (hit) return hit;
  }
  // Counted inside the database: the Worker merges a few hundred small rows instead of looping over every observation, so
  // the processing cost no longer grows with the amount of history (G-26, measured by scripts/measure-cpu.ts).
  const snap = await loadPublicGroups(ctx.db, day);
  const cards = buildPublicCardsFromGroups(snap.locations, snap.facilities, snap.groups);
  if (ttl > 0) LIST_CACHE.set(key, cards, Date.now(), ttl); // only a successful read is ever cached
  return cards;
}

/** A real map needs a key; a clearly labelled placeholder map exists only in local and test; anywhere else there is no map. */
function mapInfo(ctx: Ctx): MapInfo | null {
  const c = ctx.config;
  const b = c.city.bounds;
  const bounds = [b.west, b.south, b.east, b.north] as const;
  // The renderer: Leaflet (raster tiles) or MapLibre GL (vector style, optional hills). MAP_ENGINE picks it; outside production
  // `?engine=gl` or `?engine=leaflet` overrides it so the two can be compared on the same page (docs/MAPPING.md).
  const asked = c.appEnv === 'production' ? null : ctx.url.searchParams.get('engine');
  const configured = ctx.env['MAP_ENGINE'] === 'leaflet' ? 'leaflet' : 'gl';
  const engine: 'leaflet' | 'gl' = asked === 'gl' || asked === 'leaflet' ? asked : configured;
  if (c.maptilerKey) return { mode: 'maptiler', key: c.maptilerKey, style: c.mapStyleId, bounds, engine };
  if (c.appEnv === 'local' || c.appEnv === 'test') return { mode: 'mock', key: '', style: c.mapStyleId, bounds, engine };
  return null;
}

async function handleApi(ctx: Ctx, path: string): Promise<Response> {
  if (path === '/api/v1/config') return api(ctx, publicConfigView(ctx.config, FRAMEWORK_VERSION));
  if (path === '/api/v1/framework') return api(ctx, publicFramework());
  if (path === '/api/v1/locations') {
    const cards = sortCards(await listCards(ctx), 'az').map(toListCard);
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
  if (path === '/') {
    const map = mapInfo(ctx);
    return page(ctx, 200, 'Explore places', path, explorePage(await listCards(ctx), { map, suggest: c.flags.suggestions, demo: c.demo }), { maptiler: map?.mode === 'maptiler', glMap: map?.engine === 'gl' }, ['/assets/js/explore.js'], 'workspace');
  }
  if (path === '/contribute') {
    if (!c.flags.contributions) return page(ctx, 404, 'Page not found', path, notFoundPage());
    return page(ctx, 200, 'Share your experience', path, contributePlacesPage(sortCards(await listCards(ctx), 'az').map((x) => ({ id: x.id, name: x.name })), c.flags.suggestions));
  }
  const share = /^\/contribute\/([^/]+)$/.exec(path);
  if (share) {
    const id = share[1] as string;
    if (!c.flags.contributions || !isUuid(id)) return page(ctx, 404, 'Page not found', path, notFoundPage());
    const place = (await listCards(ctx)).find((x) => x.id === id);
    if (!place) return page(ctx, 404, 'Page not found', path, notFoundPage());
    const day = today(c);
    const verification = c.turnstileSiteKey ? ({ mode: 'widget', siteKey: c.turnstileSiteKey } as const) : ({ mode: 'test' } as const);
    return page(ctx, 200, 'Share your experience', path, contributePage({ place: { id, name: place.name }, today: day, yesterday: addDays(day, -1), verification }), { turnstile: verification.mode === 'widget' }, ['/assets/js/contribute.js'], 'narrow');
  }
  if (path === '/suggest') {
    if (!c.flags.suggestions) return page(ctx, 404, 'Page not found', path, notFoundPage());
    const verification = c.turnstileSiteKey ? ({ mode: 'widget', siteKey: c.turnstileSiteKey } as const) : ({ mode: 'test' } as const);
    return page(ctx, 200, 'Suggest a place', path, suggestPage(verification), { turnstile: verification.mode === 'widget' }, ['/assets/js/request.js']);
  }
  const correct = /^\/correction\/([^/]+)$/.exec(path);
  if (correct) {
    const id = correct[1] as string;
    if (!c.flags.corrections || !isUuid(id)) return page(ctx, 404, 'Page not found', path, notFoundPage());
    const place = (await listCards(ctx)).find((x) => x.id === id);
    if (!place) return page(ctx, 404, 'Page not found', path, notFoundPage());
    const verification = c.turnstileSiteKey ? ({ mode: 'widget', siteKey: c.turnstileSiteKey } as const) : ({ mode: 'test' } as const);
    return page(ctx, 200, 'Report a problem', path, correctionPage({ id, name: place.name }, verification), { turnstile: verification.mode === 'widget' }, ['/assets/js/request.js']);
  }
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
    return page(ctx, 200, profile.name, path, profilePage(profile, { supportEmail: c.supportEmail, sharing: c.flags.contributions, corrections: c.flags.corrections, demo: c.demo }), {}, [], 'grid');
  }
  // Routes that arrive in later phases (map, forms, downloads) and anything unknown: neutral 404, no fake content.
  return page(ctx, 404, 'Page not found', path, notFoundPage());
}

async function route(request: Request, env: Env, requestId: string): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const isApi = path.startsWith('/api/');

  const contribution = /^\/api\/v1\/locations\/([^/]+)\/contributions$/.exec(path);
  const correction = /^\/api\/v1\/locations\/([^/]+)\/corrections$/.exec(path);
  const suggestion = path === '/api/v1/suggestions';
  if (contribution || correction || suggestion) {
    // The only write routes on the public Worker. Anything but POST is refused with an Allow header; no CORS is offered.
    if (request.method !== 'POST') return methodNotAllowedJson(['POST'], requestId);
  } else if (!(PAGE_METHODS as readonly string[]).includes(request.method)) {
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
  const ctx: Ctx = { requestId, config: parsed.config, db: env.DB, url, env: env as unknown as Record<string, unknown> };
  if (contribution || correction || suggestion) {
    try {
      const ictx = { requestId, config: parsed.config, db: env.DB, env: ctx.env, now: new Date() };
      if (suggestion) return await handleSuggestion(request, ictx);
      return contribution ? await handleContribution(request, ictx, contribution[1] as string) : await handleCorrection(request, ictx, (correction as RegExpExecArray)[1] as string);
    } catch {
      return errorResponse(503, ERRORS.unavailable, requestId, { 'Retry-After': '60' });
    }
  }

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
