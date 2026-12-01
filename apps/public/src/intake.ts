// The three public write routes (spec 03): POST /api/v1/locations/:id/contributions, POST /api/v1/suggestions and
// POST /api/v1/locations/:id/corrections. Public, untrusted input: every check fails closed, errors never echo input,
// nothing is stored until validation, verification, idempotency and the caps have all passed, and what is stored is only
// ever `pending` (a person must approve it before it can appear anywhere). All three share one set of guards.
import type { PublicConfig } from '../../../packages/shared/src/config.ts';
import { payloadHash } from '../../../packages/shared/src/canonical.ts';
import { ERRORS, errorResponse, isUuid, jsonResponse } from '../../../packages/shared/src/http.ts';
import { INTAKE_CAPS, checkCaps, originAllowed, rateKey, receiptFor, secondsUntilUtcMidnight, utcDay, utcYesterday } from '../../../packages/shared/src/intake.ts';
import { localDateInZone } from '../../../packages/shared/src/dates.ts';
import { CATEGORY_IDS, FRAMEWORK_VERSION } from '../../../packages/shared/src/framework.ts';
import { retryBusy } from '../../../packages/shared/src/db.ts';
import { fullRatings, makeContributionSchema, makeCorrectionSchema, makeSuggestionSchema, validate } from '../../../packages/shared/src/validation.ts';
import { verifyTurnstile } from './turnstile.ts';

export interface IntakeContext {
  requestId: string;
  config: PublicConfig;
  db: D1Database;
  env: Record<string, unknown>;
  now: Date;
}

type Table = 'observations' | 'suggestions' | 'corrections';

/** What each route needs to be admitted: its table, its Turnstile action, how its "per person per thing" cap is scoped. */
interface Admission {
  table: Table;
  action: string;
  token: string;
  /** Third rate bucket: per person and place for contributions and corrections, per person for suggestions. */
  scope: { name: string; value: string };
  pendingWhere: string;
  requestId: string;
  hash: string;
}

const clientAddress = (request: Request): string => request.headers.get('cf-connecting-ip') ?? 'unknown';

async function readBody(request: Request): Promise<{ ok: true; text: string } | { ok: false; status: 413 | 400 }> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > INTAKE_CAPS.maxBodyBytes) return { ok: false, status: 413 };
  const buf = await request.arrayBuffer();
  if (buf.byteLength > INTAKE_CAPS.maxBodyBytes) return { ok: false, status: 413 };
  return { ok: true, text: new TextDecoder().decode(buf) };
}

/** Flag, exact Origin and JSON content type: the checks that need nothing from the body. */
function precheck(request: Request, ctx: IntakeContext, open: boolean, closed: { code: string; message: string }): Response | null {
  if (!open) return errorResponse(503, closed, ctx.requestId);
  if (!originAllowed(request.headers.get('origin'), ctx.config.publicOrigin)) return errorResponse(403, { code: 'FORBIDDEN_ORIGIN', message: 'This request is not allowed from this address.' }, ctx.requestId);
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return errorResponse(415, { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Send JSON.' }, ctx.requestId);
  return null;
}

async function jsonBody(request: Request, requestId: string): Promise<{ ok: true; json: unknown } | { ok: false; res: Response }> {
  const body = await readBody(request);
  if (!body.ok) return { ok: false, res: errorResponse(body.status, body.status === 413 ? { code: 'PAYLOAD_TOO_LARGE', message: 'That is too much to send at once.' } : { code: 'MALFORMED', message: 'Could not read that.' }, requestId) };
  try {
    return { ok: true, json: JSON.parse(body.text) };
  } catch {
    return { ok: false, res: errorResponse(400, { code: 'MALFORMED', message: 'Could not read that.' }, requestId) };
  }
}

async function replayOf(ctx: IntakeContext, a: Admission): Promise<Response | null> {
  const existing = await ctx.db.prepare(`SELECT id, payload_hash FROM ${a.table} WHERE request_id = ?`).bind(a.requestId).first<{ id: string; payload_hash: string }>();
  if (!existing) return null;
  if (existing.payload_hash === a.hash) return jsonResponse({ status: 'pending', receipt: receiptFor(existing.id) }, 202, { requestId: ctx.requestId });
  return errorResponse(409, { code: 'IDEMPOTENCY_MISMATCH', message: 'That request id was already used for something different.' }, ctx.requestId);
}

/**
 * Paused? A person? Already seen (idempotent retry)? Within the daily caps and the pending limit? Only then may something be
 * stored. Returns a response to send instead, or the counters to increase in the same batch as the insert.
 */
async function admit(request: Request, ctx: IntakeContext, a: Admission): Promise<{ res: Response } | { day: string; buckets: string[] }> {
  const { requestId, config, db } = ctx;
  const settings = await db.prepare('SELECT paused FROM intake_settings WHERE id = 1').first<{ paused: number }>();
  if (!settings || settings.paused !== 0) return { res: errorResponse(503, { code: 'INTAKE_PAUSED', message: 'Sharing is paused for now. Please try again later.' }, requestId, { 'Retry-After': '3600' }) };

  const verdict = await verifyTurnstile(a.token, ctx.env, config.appEnv, { hostname: new URL(config.publicOrigin).hostname, action: a.action });
  if (verdict === 'failed') return { res: errorResponse(403, { code: 'VERIFICATION_FAILED', message: 'We could not confirm this is a person. Please try again.' }, requestId) };
  if (verdict === 'unavailable') return { res: errorResponse(503, ERRORS.notConfigured, requestId) };

  const replay = await replayOf(ctx, a);
  if (replay) return { res: replay };

  const secretRaw = ctx.env['RATE_HMAC_SECRET'];
  const local = config.appEnv === 'local' || config.appEnv === 'test';
  const secret = typeof secretRaw === 'string' && secretRaw !== '' && secretRaw !== 'OWNER_SUPPLIED' ? secretRaw : local ? 'local-development-only' : '';
  if (secret === '') return { res: errorResponse(503, ERRORS.notConfigured, requestId) };

  const address = clientAddress(request);
  const day = utcDay(ctx.now);
  const keyIp = `ip:${await rateKey(secret, 'ip', address)}`;
  const keyScope = `${a.scope.name}:${await rateKey(secret, `ip-${a.scope.name}`, `${address}|${a.scope.value}`)}`;
  const rows = await db.prepare('SELECT bucket, count FROM rate_counters WHERE day = ? AND bucket IN (?, ?, ?)').bind(day, 'all', keyIp, keyScope).all<{ bucket: string; count: number }>();
  const count = (b: string): number => rows.results.find((r) => r.bucket === b)?.count ?? 0;
  const caps = checkCaps({ site: count('all'), key: count(keyIp), keyLocation: count(keyScope) });
  if (!caps.ok) return { res: errorResponse(429, { code: 'RATE_LIMITED', message: 'You have shared a lot today. Please try again tomorrow.' }, requestId, { 'Retry-After': String(secondsUntilUtcMidnight(ctx.now)) }) };
  const pending = await db.prepare(`SELECT COUNT(*) AS n FROM ${a.table} WHERE ${a.pendingWhere}`).first<{ n: number }>();
  if ((pending?.n ?? 0) >= INTAKE_CAPS.maxPending) return { res: errorResponse(503, { code: 'QUEUE_FULL', message: 'We have a lot waiting to be checked. Please try again later.' }, requestId, { 'Retry-After': '3600' }) };
  return { day, buckets: ['all', keyIp, keyScope] };
}

/** Counter updates that go in the same batch as the insert (and clear counters from before yesterday). */
function counters(ctx: IntakeContext, day: string, buckets: readonly string[]): D1PreparedStatement[] {
  const upsert = (bucket: string) => ctx.db.prepare('INSERT INTO rate_counters (bucket, day, count) VALUES (?, ?, 1) ON CONFLICT(bucket, day) DO UPDATE SET count = count + 1').bind(bucket, day);
  return [ctx.db.prepare('DELETE FROM rate_counters WHERE day < ?').bind(utcYesterday(ctx.now)), ...buckets.map(upsert)];
}

/** Insert in one batch; a concurrent retry with the same request id loses the unique constraint and is answered as the idempotent retry it is. */
async function store(ctx: IntakeContext, a: Admission, id: string, statements: D1PreparedStatement[]): Promise<Response> {
  try {
    await retryBusy(() => ctx.db.batch(statements));
  } catch {
    const again = await replayOf(ctx, a);
    return again ?? errorResponse(503, ERRORS.unavailable, ctx.requestId, { 'Retry-After': '60' });
  }
  return jsonResponse({ status: 'pending', receipt: receiptFor(id) }, 202, { requestId: ctx.requestId });
}

const invalid = (ctx: IntakeContext, fields: Record<string, string>): Response => errorResponse(422, { code: 'VALIDATION_ERROR', message: 'Check the highlighted fields.', fields }, ctx.requestId);

// ---------------------------------------------------------------------------------------------
// POST /api/v1/locations/:id/contributions
// ---------------------------------------------------------------------------------------------

export async function handleContribution(request: Request, ctx: IntakeContext, locationId: string): Promise<Response> {
  const { requestId, config, db } = ctx;
  const early = precheck(request, ctx, config.flags.contributions, { code: 'SUBMISSIONS_CLOSED', message: 'Sharing experiences is not open yet.' });
  if (early) return early;
  if (!isUuid(locationId)) return errorResponse(404, ERRORS.notFound, requestId);
  const body = await jsonBody(request, requestId);
  if (!body.ok) return body.res;

  const place = await db.prepare("SELECT id FROM locations WHERE id = ? AND status = 'published'").bind(locationId).first<{ id: string }>();
  if (!place) return errorResponse(404, ERRORS.notFound, requestId);

  const today = localDateInZone(ctx.now, config.city.timeZone);
  const parsed = validate(makeContributionSchema({ today, bounds: config.city.bounds }), body.json);
  if (!parsed.ok) return invalid(ctx, parsed.fields);
  const input = parsed.data;

  const hash = await payloadHash('contribution', locationId, input as unknown as Record<string, unknown>);
  const a: Admission = { table: 'observations', action: 'contribute', token: input.turnstile_token, scope: { name: 'ipl', value: locationId }, pendingWhere: "status = 'pending' AND source = 'community'", requestId: input.request_id, hash };
  const admitted = await admit(request, ctx, a);
  if ('res' in admitted) return admitted.res;

  const id = crypto.randomUUID();
  const stamp = ctx.now.toISOString();
  const ratings = fullRatings(input.ratings);
  const weather = 'weather' in input ? input.weather : '';
  const unusual = 'unusual_conditions' in input ? input.unusual_conditions : '';
  return store(ctx, a, id, [
    ...counters(ctx, admitted.day, admitted.buckets),
    db
      .prepare(
        `INSERT INTO observations (id, location_id, source, framework_version, visit_date, time_band, weather, unusual_conditions, ${CATEGORY_IDS.join(', ')},
           notes_json, facilities_json, general_note, mode, status, request_id, payload_hash, created_at, updated_at)
         VALUES (?, ?, 'community', ?, ?, ?, ?, ?, ${CATEGORY_IDS.map(() => '?').join(', ')}, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
      )
      .bind(
        id, locationId, FRAMEWORK_VERSION, input.visit_date, input.time_band, weather, unusual, ...CATEGORY_IDS.map((c) => ratings[c]),
        JSON.stringify(input.notes), JSON.stringify(input.facilities), input.general_note, input.mode, input.request_id, hash, stamp, stamp,
      ),
  ]);
}

// ---------------------------------------------------------------------------------------------
// POST /api/v1/suggestions: "this place is missing". Never creates a place: a person decides.
// ---------------------------------------------------------------------------------------------

export async function handleSuggestion(request: Request, ctx: IntakeContext): Promise<Response> {
  const { requestId, config, db } = ctx;
  const early = precheck(request, ctx, config.flags.suggestions, { code: 'SUBMISSIONS_CLOSED', message: 'Suggesting places is not open yet.' });
  if (early) return early;
  const body = await jsonBody(request, requestId);
  if (!body.ok) return body.res;
  const parsed = validate(makeSuggestionSchema({ today: localDateInZone(ctx.now, config.city.timeZone), bounds: config.city.bounds }), body.json);
  if (!parsed.ok) return invalid(ctx, parsed.fields);
  const input = parsed.data;

  const hash = await payloadHash('suggestion', '', input as unknown as Record<string, unknown>);
  // Three suggestions per person per day (the per-person cap is shared with the other two kinds).
  const a: Admission = { table: 'suggestions', action: 'suggest', token: input.turnstile_token, scope: { name: 'ips', value: 'suggestion' }, pendingWhere: "status = 'pending'", requestId: input.request_id, hash };
  const admitted = await admit(request, ctx, a);
  if ('res' in admitted) return admitted.res;

  const id = crypto.randomUUID();
  const stamp = ctx.now.toISOString();
  return store(ctx, a, id, [
    ...counters(ctx, admitted.day, admitted.buckets),
    db
      .prepare("INSERT INTO suggestions (id, name, address, category, longitude, latitude, note, status, request_id, payload_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)")
      .bind(id, input.name, input.address, input.category, input.longitude, input.latitude, input.note, input.request_id, hash, stamp, stamp),
  ]);
}

// ---------------------------------------------------------------------------------------------
// POST /api/v1/locations/:id/corrections: "something here is wrong". Never edits anything: a person decides.
// ---------------------------------------------------------------------------------------------

export async function handleCorrection(request: Request, ctx: IntakeContext, locationId: string): Promise<Response> {
  const { requestId, config, db } = ctx;
  const early = precheck(request, ctx, config.flags.corrections, { code: 'SUBMISSIONS_CLOSED', message: 'Sending corrections is not open yet.' });
  if (early) return early;
  if (!isUuid(locationId)) return errorResponse(404, ERRORS.notFound, requestId);
  const body = await jsonBody(request, requestId);
  if (!body.ok) return body.res;
  const place = await db.prepare("SELECT id FROM locations WHERE id = ? AND status = 'published'").bind(locationId).first<{ id: string }>();
  if (!place) return errorResponse(404, ERRORS.notFound, requestId);
  const parsed = validate(makeCorrectionSchema(), body.json);
  if (!parsed.ok) return invalid(ctx, parsed.fields);
  const input = parsed.data;

  const hash = await payloadHash('correction', locationId, input as unknown as Record<string, unknown>);
  const a: Admission = { table: 'corrections', action: 'correct', token: input.turnstile_token, scope: { name: 'ipc', value: locationId }, pendingWhere: "status = 'pending'", requestId: input.request_id, hash };
  const admitted = await admit(request, ctx, a);
  if ('res' in admitted) return admitted.res;

  const id = crypto.randomUUID();
  const stamp = ctx.now.toISOString();
  return store(ctx, a, id, [
    ...counters(ctx, admitted.day, admitted.buckets),
    db
      .prepare("INSERT INTO corrections (id, location_id, field, note, status, request_id, payload_hash, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?)")
      .bind(id, locationId, input.field, input.note, input.request_id, hash, stamp, stamp),
  ]);
}
