// The admin JSON API (spec 03 "Admin routes"). Every handler: the router has already verified the staff member and the
// exact Origin; here the role is checked again per endpoint, the body is validated (strict, never echoing input) and the
// store performs the guarded batch. The actor is the verified subject, never a field in a body.
import { buildPublicCardsFromGroups } from '../../../packages/shared/src/aggregation.ts';
import type { LocationCard } from '../../../packages/shared/src/aggregation.ts';
import {
  QUEUE_KINDS, facilitiesPutSchema, makeDecisionSchema, makeLocationCreateSchema, makeLocationPatchSchema, publicationSchema, settingsPatchSchema, withdrawSchema,
} from '../../../packages/shared/src/admin-validation.ts';
import type { QueueKind } from '../../../packages/shared/src/admin-validation.ts';
import { loadPublicGroups } from '../../../packages/shared/src/db.ts';
import { localDateInZone } from '../../../packages/shared/src/dates.ts';
import { CATEGORY_IDS, FRAMEWORK_VERSION } from '../../../packages/shared/src/framework.ts';
import type { Ratings } from '../../../packages/shared/src/framework.ts';
import { ERRORS, errorResponse, isUuid, jsonResponse } from '../../../packages/shared/src/http.ts';
import { hasRole } from '../../../packages/shared/src/staff.ts';
import { validate } from '../../../packages/shared/src/validation.ts';
import { WINDOW_DAYS } from '../../../packages/shared/src/aggregation.ts';
import * as store from './store.ts';
import type { Ctx, Failure, Outcome } from './store.ts';

const MAX_BODY = 64 * 1024;

const respond = (requestId: string, o: Outcome | Failure, successStatus = 200): Response =>
  o.ok ? jsonResponse(o.data, successStatus, { requestId }) : errorResponse(o.status, { code: o.code, message: o.message, ...(o.fields ? { fields: o.fields } : {}) }, requestId);

const forbidden = (requestId: string): Response => errorResponse(403, { code: 'FORBIDDEN', message: 'You do not have permission to do that.' }, requestId);
const notFound = (requestId: string): Response => errorResponse(404, ERRORS.notFound, requestId);
const invalid = (requestId: string, fields: Record<string, string>): Response => errorResponse(422, { code: 'VALIDATION_ERROR', message: 'Check the highlighted fields.', fields }, requestId);

async function readJson(request: Request, requestId: string): Promise<{ ok: true; body: unknown } | { ok: false; res: Response }> {
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return { ok: false, res: errorResponse(415, { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Send JSON.' }, requestId) };
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > MAX_BODY) return { ok: false, res: errorResponse(413, { code: 'PAYLOAD_TOO_LARGE', message: 'That is too much to send at once.' }, requestId) };
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_BODY) return { ok: false, res: errorResponse(413, { code: 'PAYLOAD_TOO_LARGE', message: 'That is too much to send at once.' }, requestId) };
  try {
    return { ok: true, body: JSON.parse(new TextDecoder().decode(buf)) };
  } catch {
    return { ok: false, res: errorResponse(400, { code: 'MALFORMED', message: 'Could not read that.' }, requestId) };
  }
}

const parseJson = (s: string): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(s);
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

export function observationView(o: store.ObservationRow & Ratings) {
  const notes = parseJson(o.notes_json);
  const environment = typeof notes['_environment'] === 'string' ? notes['_environment'] : null;
  delete notes['_environment'];
  return {
    id: o.id, location_id: o.location_id, source: o.source, status: o.status, version: o.version, mode: o.mode, framework_version: o.framework_version,
    visit_date: o.visit_date, time_band: o.time_band, weather: o.weather, unusual_conditions: o.unusual_conditions, environment,
    ratings: Object.fromEntries(CATEGORY_IDS.map((k) => [k, o[k] ?? null])), notes, facilities: parseJson(o.facilities_json),
    general_note: o.general_note, public_note: o.public_note, assessor_is_me: undefined as boolean | undefined, created_at: o.created_at, reviewed_at: o.reviewed_at,
  };
}

// ---------------------------------------------------------------------------------------------
// Export (sanitised: the same facts the public already sees, versioned and dated; no notes, ids of staff, hashes or audit)
// ---------------------------------------------------------------------------------------------

const ATTRIBUTION = (date: string): string =>
  `Tyne & Sense data, framework version ${FRAMEWORK_VERSION}, exported ${date}. Descriptions come from recorded visits, not guarantees. Official assessments and community reports are separate evidence sets and must not be combined. If you reuse this data, say where it came from and the date above.`;

/** A CSV cell that cannot be read as a spreadsheet formula and is always quoted. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
}

const range = (e: LocationCard['official'], id: (typeof CATEGORY_IDS)[number]): string => {
  const d = e.overall[id];
  return d.min === null || d.max === null ? '' : d.min === d.max ? String(d.min) : `${d.min}-${d.max}`;
};

export function exportPublic(cards: readonly LocationCard[], format: 'json' | 'geojson' | 'csv', date: string, generatedAt: string): { body: string; type: string; filename: string } {
  const file = `sensory-map-${date}`;
  if (format === 'csv') {
    const head = ['id', 'name', 'address', 'category', 'latitude', 'longitude', 'verification', 'operational_status', 'last_observed', 'refuge_status', 'official_observations', 'community_observations', ...CATEGORY_IDS.flatMap((k) => [`official_${k}_range`, `community_${k}_range`]), 'framework_version', 'window_days', 'exported_at'];
    const rows = cards.map((c) => [c.id, c.name, c.address, c.category, c.latitude, c.longitude, c.verification, c.operational_status, c.last_observed, c.refuge_status, c.official.total_observations, c.community.total_observations, ...CATEGORY_IDS.flatMap((k) => [range(c.official, k), range(c.community, k)]), FRAMEWORK_VERSION, WINDOW_DAYS, generatedAt]);
    return { body: `${[head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`, type: 'text/csv; charset=utf-8', filename: `${file}.csv` };
  }
  const meta = { exported_at: generatedAt, framework_version: FRAMEWORK_VERSION, window_days: WINDOW_DAYS, attribution: ATTRIBUTION(date) };
  if (format === 'geojson') {
    return {
      body: JSON.stringify({ data: { type: 'FeatureCollection', ...meta, features: cards.map((c) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [c.longitude, c.latitude] }, properties: { id: c.id, name: c.name, address: c.address, category: c.category, verification: c.verification, operational_status: c.operational_status, last_observed: c.last_observed, refuge_status: c.refuge_status, facilities: c.facilities, official: c.official, community: c.community } })) } }),
      type: 'application/geo+json; charset=utf-8',
      filename: `${file}.geojson`,
    };
  }
  return { body: JSON.stringify({ data: { ...meta, locations: cards } }), type: 'application/json; charset=utf-8', filename: `${file}.json` };
}

// ---------------------------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------------------------

export async function handleApi(request: Request, c: Ctx, path: string, url: URL, requestId: string): Promise<Response> {
  const m = request.method;
  const bounds = c.config.city.bounds;
  const moderator = hasRole(c.staff, 'moderator');

  if (path === '/api/v1/me' && m === 'GET') return jsonResponse({ id: c.staff.id, email: c.staff.email, roles: c.staff.roles }, 200, { requestId });

  // ---- settings / audit / export -------------------------------------------------------------------------------
  if (path === '/api/v1/settings') {
    if (!moderator) return forbidden(requestId);
    if (m === 'GET') {
      const s = await store.getSettings(c);
      return jsonResponse({ ...s, flags: { contributions: c.config.flags.contributions, suggestions: c.config.flags.suggestions, corrections: c.config.flags.corrections, community_locations: c.config.flags.communityLocations }, queue: await store.queueCounts(c) }, 200, { requestId });
    }
    if (m === 'PATCH') {
      const j = await readJson(request, requestId);
      if (!j.ok) return j.res;
      const v = validate(settingsPatchSchema, j.body);
      return v.ok ? respond(requestId, await store.setPaused(c, v.data)) : invalid(requestId, v.fields);
    }
  }
  if (path === '/api/v1/audit' && m === 'GET') {
    if (!moderator) return forbidden(requestId);
    const r = await store.listAudit(c, url.searchParams.get('cursor'), Number(url.searchParams.get('limit') ?? '50'));
    return r.ok ? jsonResponse({ items: r.items, next: r.next }, 200, { requestId }) : respond(requestId, r);
  }
  if (path === '/api/v1/export/public' && m === 'GET') {
    if (!moderator) return forbidden(requestId);
    const format = url.searchParams.get('format') ?? 'json';
    if (format !== 'json' && format !== 'geojson' && format !== 'csv') return errorResponse(400, { code: 'BAD_REQUEST', message: 'Choose json, geojson or csv.' }, requestId);
    const day = localDateInZone(c.now, c.config.city.timeZone);
    const snap = await loadPublicGroups(c.db, day);
    const out = exportPublic(buildPublicCardsFromGroups(snap.locations, snap.facilities, snap.groups), format, day, c.now.toISOString());
    return new Response(out.body, { status: 200, headers: { 'content-type': out.type, 'content-disposition': `attachment; filename="${out.filename}"`, 'x-request-id': requestId } });
  }

  // ---- queue ---------------------------------------------------------------------------------------------------
  if (path === '/api/v1/queue' && m === 'GET') {
    const kind = url.searchParams.get('kind') ?? 'observation';
    if (!(QUEUE_KINDS as readonly string[]).includes(kind)) return errorResponse(400, { code: 'BAD_REQUEST', message: 'Choose observation, suggestion or correction.' }, requestId);
    const r = await store.listQueue(c, kind as QueueKind, url.searchParams.get('status') ?? 'pending', url.searchParams.get('cursor'), Number(url.searchParams.get('limit') ?? '25'));
    return r.ok ? jsonResponse({ items: r.items, next: r.next, total: r.total }, 200, { requestId }) : respond(requestId, r);
  }
  const q = /^\/api\/v1\/queue\/(observation|suggestion|correction)\/([^/]+)(?:\/(decision|withdraw))?$/.exec(path);
  if (q) {
    const kind = q[1] as QueueKind;
    const id = q[2] as string;
    const action = q[3];
    if (!isUuid(id)) return notFound(requestId);
    if (!action && m === 'GET') {
      if (kind === 'observation') {
        const o = await store.getObservation(c, id);
        if (!o || !store.canSeeObservation(c, o)) return o ? forbidden(requestId) : notFound(requestId);
        const location = await store.getLocation(c, o.location_id);
        const view = observationView(o);
        return jsonResponse({ observation: { ...view, assessor_is_me: o.assessor_id === c.staff.id }, location: location && { id: location.id, name: location.name, status: location.status, verification: location.verification, version: location.version }, context: await store.observationContext(c, o) }, 200, { requestId });
      }
      if (!moderator) return forbidden(requestId);
      if (kind === 'suggestion') {
        const s = await store.getSuggestion(c, id);
        return s ? jsonResponse({ suggestion: s, duplicates: await store.suggestionDuplicates(c, s) }, 200, { requestId }) : notFound(requestId);
      }
      const k = await store.getCorrection(c, id);
      return k ? jsonResponse({ correction: k }, 200, { requestId }) : notFound(requestId);
    }
    if (action === 'decision' && m === 'POST') {
      if (!moderator) return forbidden(requestId);
      const j = await readJson(request, requestId);
      if (!j.ok) return j.res;
      const v = validate(makeDecisionSchema(bounds), j.body);
      if (!v.ok) return invalid(requestId, v.fields);
      const d = v.data;
      if (kind === 'observation') return respond(requestId, await store.decideObservation(c, id, d));
      if (kind === 'suggestion') return respond(requestId, await store.decideSuggestion(c, id, d));
      return respond(requestId, await store.decideCorrection(c, id, d));
    }
    if (action === 'withdraw' && m === 'POST' && kind === 'observation') {
      if (!moderator) return forbidden(requestId);
      const j = await readJson(request, requestId);
      if (!j.ok) return j.res;
      const v = validate(withdrawSchema, j.body);
      return v.ok ? respond(requestId, await store.withdrawObservation(c, id, v.data)) : invalid(requestId, v.fields);
    }
  }

  // ---- locations -----------------------------------------------------------------------------------------------
  if (path === '/api/v1/locations') {
    if (m === 'GET') {
      const status = url.searchParams.get('status');
      return jsonResponse({ locations: await store.listLocations(c, status && ['draft', 'published', 'archived'].includes(status) ? status : null) }, 200, { requestId });
    }
    if (m === 'POST') {
      if (!moderator) return forbidden(requestId);
      const j = await readJson(request, requestId);
      if (!j.ok) return j.res;
      const v = validate(makeLocationCreateSchema(bounds), j.body);
      return v.ok ? respond(requestId, await store.createLocation(c, v.data), 201) : invalid(requestId, v.fields);
    }
  }
  const l = /^\/api\/v1\/locations\/([^/]+)(?:\/(facilities|official-observations|publication))?$/.exec(path);
  if (l) {
    const id = l[1] as string;
    const sub = l[2];
    if (!isUuid(id)) return notFound(requestId);
    if (!sub && m === 'GET') {
      const loc = await store.getLocation(c, id);
      if (!loc) return notFound(requestId);
      const official = hasRole(c.staff, 'assessor') || moderator ? (await store.listOfficialForLocation(c, id)).filter((o) => moderator || o.assessor_id === c.staff.id).map((o) => observationView(o)) : [];
      return jsonResponse({ location: loc, facilities: await store.getFacilities(c, id), official_observations: official }, 200, { requestId });
    }
    if (!sub && m === 'PATCH') {
      if (!moderator) return forbidden(requestId);
      const j = await readJson(request, requestId);
      if (!j.ok) return j.res;
      const v = validate(makeLocationPatchSchema(bounds), j.body);
      return v.ok ? respond(requestId, await store.patchLocation(c, id, v.data as store.LocationPatch)) : invalid(requestId, v.fields);
    }
    if (sub === 'facilities' && m === 'PUT') {
      if (!moderator) return forbidden(requestId);
      const j = await readJson(request, requestId);
      if (!j.ok) return j.res;
      const v = validate(facilitiesPutSchema, j.body);
      return v.ok ? respond(requestId, await store.putFacilities(c, id, v.data)) : invalid(requestId, v.fields);
    }
    if (sub === 'official-observations' && m === 'POST') {
      if (!hasRole(c.staff, 'assessor')) return forbidden(requestId);
      const j = await readJson(request, requestId);
      if (!j.ok) return j.res;
      return respond(requestId, await store.createOfficialObservation(c, id, j.body), 201);
    }
    if (sub === 'publication' && m === 'POST') {
      if (!moderator) return forbidden(requestId);
      const j = await readJson(request, requestId);
      if (!j.ok) return j.res;
      const v = validate(publicationSchema, j.body);
      return v.ok ? respond(requestId, await store.changePublication(c, id, v.data)) : invalid(requestId, v.fields);
    }
  }
  return notFound(requestId);
}
