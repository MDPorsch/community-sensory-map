// POST /api/v1/locations/:id/contributions (spec 03). Public, untrusted input: every check fails closed, errors never echo
// input, nothing is stored until validation, verification, idempotency and the caps have all passed, and a stored
// contribution is only ever `pending` (a person must approve it before it can appear anywhere).
import type { PublicConfig } from '../../../packages/shared/src/config.ts';
import { payloadHash } from '../../../packages/shared/src/canonical.ts';
import { ERRORS, errorResponse, isUuid, jsonResponse } from '../../../packages/shared/src/http.ts';
import { INTAKE_CAPS, checkCaps, originAllowed, rateKey, receiptFor, secondsUntilUtcMidnight, utcDay, utcYesterday } from '../../../packages/shared/src/intake.ts';
import { localDateInZone } from '../../../packages/shared/src/dates.ts';
import { CATEGORY_IDS, FRAMEWORK_VERSION } from '../../../packages/shared/src/framework.ts';
import { fullRatings, makeContributionSchema, validate } from '../../../packages/shared/src/validation.ts';
import { verifyTurnstile } from './turnstile.ts';

export interface IntakeContext {
  requestId: string;
  config: PublicConfig;
  db: D1Database;
  env: Record<string, unknown>;
  now: Date;
}

const closed = { code: 'SUBMISSIONS_CLOSED', message: 'Sharing experiences is not open yet.' };

async function readBody(request: Request): Promise<{ ok: true; text: string } | { ok: false; status: 413 | 400 }> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > INTAKE_CAPS.maxBodyBytes) return { ok: false, status: 413 };
  const buf = await request.arrayBuffer();
  if (buf.byteLength > INTAKE_CAPS.maxBodyBytes) return { ok: false, status: 413 };
  return { ok: true, text: new TextDecoder().decode(buf) };
}

export async function handleContribution(request: Request, ctx: IntakeContext, locationId: string): Promise<Response> {
  const { requestId, config, db } = ctx;
  if (!config.flags.contributions) return errorResponse(503, closed, requestId);
  if (!originAllowed(request.headers.get('origin'), config.publicOrigin)) return errorResponse(403, { code: 'FORBIDDEN_ORIGIN', message: 'This request is not allowed from this address.' }, requestId);
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return errorResponse(415, { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Send JSON.' }, requestId);
  if (!isUuid(locationId)) return errorResponse(404, ERRORS.notFound, requestId);

  const body = await readBody(request);
  if (!body.ok) return errorResponse(body.status, body.status === 413 ? { code: 'PAYLOAD_TOO_LARGE', message: 'That is too much to send at once.' } : { code: 'MALFORMED', message: 'Could not read that.' }, requestId);
  let json: unknown;
  try {
    json = JSON.parse(body.text);
  } catch {
    return errorResponse(400, { code: 'MALFORMED', message: 'Could not read that.' }, requestId);
  }

  const place = await db.prepare("SELECT id FROM locations WHERE id = ? AND status = 'published'").bind(locationId).first<{ id: string }>();
  if (!place) return errorResponse(404, ERRORS.notFound, requestId);

  const today = localDateInZone(ctx.now, config.city.timeZone);
  const parsed = validate(makeContributionSchema({ today, bounds: config.city.bounds }), json);
  if (!parsed.ok) return errorResponse(422, { code: 'VALIDATION_ERROR', message: 'Check the highlighted fields.', fields: parsed.fields }, requestId);
  const input = parsed.data;

  const settings = await db.prepare('SELECT paused FROM intake_settings WHERE id = 1').first<{ paused: number }>();
  if (!settings || settings.paused !== 0) return errorResponse(503, { code: 'INTAKE_PAUSED', message: 'Sharing is paused for now. Please try again later.' }, requestId, { 'Retry-After': '3600' });

  const forwarded = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const verdict = await verifyTurnstile(input.turnstile_token, forwarded, ctx.env, config.appEnv);
  if (verdict === 'failed') return errorResponse(403, { code: 'VERIFICATION_FAILED', message: 'We could not confirm this is a person. Please try again.' }, requestId);
  if (verdict === 'unavailable') return errorResponse(503, ERRORS.notConfigured, requestId);

  const hash = await payloadHash('contribution', locationId, input as unknown as Record<string, unknown>);
  const existing = await db.prepare('SELECT id, payload_hash FROM observations WHERE request_id = ?').bind(input.request_id).first<{ id: string; payload_hash: string }>();
  if (existing) {
    if (existing.payload_hash === hash) return jsonResponse({ status: 'pending', receipt: receiptFor(existing.id) }, 202, { requestId });
    return errorResponse(409, { code: 'IDEMPOTENCY_MISMATCH', message: 'That request id was already used for something different.' }, requestId);
  }

  const secretRaw = ctx.env['RATE_HMAC_SECRET'];
  const local = config.appEnv === 'local' || config.appEnv === 'test';
  const secret = typeof secretRaw === 'string' && secretRaw !== '' && secretRaw !== 'OWNER_SUPPLIED' ? secretRaw : local ? 'local-development-only' : '';
  if (secret === '') return errorResponse(503, ERRORS.notConfigured, requestId);

  const day = utcDay(ctx.now);
  const keyIp = `ip:${await rateKey(secret, 'ip', forwarded)}`;
  const keyIpLoc = `ipl:${await rateKey(secret, 'ip-location', `${forwarded}|${locationId}`)}`;
  const rows = await db
    .prepare('SELECT bucket, count FROM rate_counters WHERE day = ? AND bucket IN (?, ?, ?)')
    .bind(day, 'all', keyIp, keyIpLoc)
    .all<{ bucket: string; count: number }>();
  const count = (b: string): number => rows.results.find((r) => r.bucket === b)?.count ?? 0;
  const caps = checkCaps({ site: count('all'), key: count(keyIp), keyLocation: count(keyIpLoc) });
  if (!caps.ok) return errorResponse(429, { code: 'RATE_LIMITED', message: 'You have shared a lot today. Please try again tomorrow.' }, requestId, { 'Retry-After': String(secondsUntilUtcMidnight(ctx.now)) });
  const pending = await db.prepare("SELECT COUNT(*) AS n FROM observations WHERE status = 'pending' AND source = 'community'").first<{ n: number }>();
  if ((pending?.n ?? 0) >= INTAKE_CAPS.maxPending) return errorResponse(503, { code: 'QUEUE_FULL', message: 'We have a lot waiting to be checked. Please try again later.' }, requestId, { 'Retry-After': '3600' });

  const id = crypto.randomUUID();
  const stamp = ctx.now.toISOString();
  const ratings = fullRatings(input.ratings);
  const upsert = (bucket: string) => db.prepare('INSERT INTO rate_counters (bucket, day, count) VALUES (?, ?, 1) ON CONFLICT(bucket, day) DO UPDATE SET count = count + 1').bind(bucket, day);
  const weather = 'weather' in input ? input.weather : '';
  const unusual = 'unusual_conditions' in input ? input.unusual_conditions : '';
  try {
    await db.batch([
      db.prepare('DELETE FROM rate_counters WHERE day < ?').bind(utcYesterday(ctx.now)),
      upsert('all'),
      upsert(keyIp),
      upsert(keyIpLoc),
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
  } catch {
    // A concurrent retry with the same request id loses the unique constraint: answer as the idempotent retry it is.
    const again = await db.prepare('SELECT id, payload_hash FROM observations WHERE request_id = ?').bind(input.request_id).first<{ id: string; payload_hash: string }>();
    if (again && again.payload_hash === hash) return jsonResponse({ status: 'pending', receipt: receiptFor(again.id) }, 202, { requestId });
    return errorResponse(503, ERRORS.unavailable, requestId, { 'Retry-After': '60' });
  }
  return jsonResponse({ status: 'pending', receipt: receiptFor(id) }, 202, { requestId });
}
