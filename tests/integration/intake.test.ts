// Covers: P3 public intake (spec 03 contributions, 05 abuse controls) against the REAL Worker and a real local D1:
// flag off by default, Origin/MIME/size checks, validation without echoing input, Turnstile test double (local only),
// idempotency (same key + same payload = same receipt; changed payload = 409), caps, pause, pending-only storage, and
// that nothing pending ever reaches a public response. Fictional data; throw-away database.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFixtures } from '../fixtures/index.ts';
import { buildAssets, startServer } from './server.ts';
import type { Server } from './server.ts';

const fx = buildFixtures();
const lib = fx.names['library'] as string;
const cafe = fx.names['cafe'] as string;
const hub = fx.names['hub'] as string;
let open: Server;
let closed: Server;

beforeAll(async () => {
  buildAssets();
  closed = await startServer();
  try {
    open = await startServer({ sharing: true });
  } catch (e) {
    await closed.stop();
    throw e;
  }
}, 240_000);
afterAll(async () => {
  await Promise.all([open?.stop(), closed?.stop()]);
});

const today = () => new Date().toISOString().slice(0, 10);
const uuid = () => crypto.randomUUID();
const body = (over: Record<string, unknown> = {}) => ({
  request_id: uuid(), visit_date: today(), time_band: 'morning', framework_version: '1.0', mode: 'quick',
  ratings: { sound_level: 2, lighting_level: null, crowd_level: 1, exit_refuge: null }, notes: {}, facilities: {}, general_note: '', turnstile_token: 'test-pass', ...over,
});
const post = (s: Server, id: string, payload: unknown, headers: Record<string, string> = {}, raw?: string) =>
  fetch(`${s.base}/api/v1/locations/${id}/contributions`, { method: 'POST', headers: { 'content-type': 'application/json', origin: s.base, ...headers }, body: raw ?? JSON.stringify(payload) });
const rows = (s: Server, sql: string) => s.query(sql);
const pending = (s: Server) => Number(rows(s, "SELECT COUNT(*) AS n FROM observations WHERE status = 'pending' AND source = 'community'")[0]?.['n']);

describe('switched off by default (the committed configuration)', () => {
  it('refuses with 503 and stores nothing; the pages hide sharing', async () => {
    const before = pending(closed); // the fixtures already hold a pending contribution
    const res = await post(closed, lib, body());
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('SUBMISSIONS_CLOSED');
    expect(pending(closed)).toBe(before);
    expect((await fetch(`${closed.base}/contribute/${lib}`)).status).toBe(404);
    expect((await fetch(`${closed.base}/contribute`)).status).toBe(404);
    const profile = await (await fetch(`${closed.base}/locations/${lib}`)).text();
    expect(profile).not.toContain('Share your experience');
    expect(await (await fetch(`${closed.base}/`)).text()).not.toContain('Share an experience');
  });
});

describe('the sharing pages (preview server)', () => {
  it('shows the nav link, the profile action and the form with every question skippable', async () => {
    expect(await (await fetch(`${open.base}/`)).text()).toContain('Share an experience');
    expect(await (await fetch(`${open.base}/locations/${lib}`)).text()).toContain('/contribute/' + lib);
    const res = await fetch(`${open.base}/contribute/${lib}`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('How was the sound?');
    expect((html.match(/>Not sure</g) ?? []).length).toBeGreaterThanOrEqual(5); // every question has a way to skip
    expect(html).toContain('Add more details (optional)');
    expect(html).toContain('data-verify="test"');
    expect(res.headers.get('content-security-policy')).not.toContain('challenges.cloudflare.com'); // the widget is only allowed when a key exists
    expect((await fetch(`${open.base}/contribute/00000000-0000-4000-8000-0000000000ff`)).status).toBe(404);
    expect((await fetch(`${open.base}/contribute/${fx.names['draft']}`)).status).toBe(404);
  });
});

describe('POST /api/v1/locations/:id/contributions', () => {
  it('accepts a valid quick contribution as PENDING only, with a receipt that identifies nobody', async () => {
    const before = pending(open);
    const res = await post(open, lib, body());
    expect(res.status).toBe(202);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const { data } = (await res.json()) as { data: { status: string; receipt: string } };
    expect(data.status).toBe('pending');
    expect(data.receipt).toMatch(/^[0-9A-F]{8}$/);
    expect(pending(open)).toBe(before + 1);
    const row = rows(open, `SELECT status, source, mode, sound_level, lighting_level, crowd_level, request_id, payload_hash, assessor_id, reviewer_id FROM observations WHERE request_id IS NOT NULL ORDER BY created_at DESC LIMIT 1`)[0]!;
    expect(row).toMatchObject({ status: 'pending', source: 'community', mode: 'quick', sound_level: 2, lighting_level: null, crowd_level: 1, assessor_id: null, reviewer_id: null });
    expect(String(row['payload_hash'])).toMatch(/^[0-9a-f]{64}$/);
  });

  it('stores skipped questions as null (never zero) and accepts a detailed contribution with a weather note', async () => {
    const res = await post(open, cafe, body({ mode: 'detailed', ratings: { sound_level: 4, sound_predictability: null, lighting_level: null, lighting_quality: 5, crowd_level: null, smell: 4, visual_stimulation: null, exit_refuge: null }, weather: 'Dry', unusual_conditions: '' }));
    expect(res.status).toBe(202);
    const row = rows(open, `SELECT mode, weather, sound_predictability, lighting_quality, smell FROM observations WHERE location_id = '${cafe}' AND status = 'pending'`)[0]!;
    expect(row).toMatchObject({ mode: 'detailed', weather: 'Dry', sound_predictability: null, lighting_quality: 5, smell: 4 });
  });

  it('IDEMPOTENCY: the same key and payload gives the same receipt and exactly one row; a changed payload is 409', async () => {
    const payload = body({ ratings: { sound_level: 3, lighting_level: 3, crowd_level: 3, exit_refuge: 3 } });
    const a = await post(open, hub, payload);
    const b = await post(open, hub, payload);
    expect(a.status).toBe(202);
    expect(b.status).toBe(202);
    expect(((await b.json()) as { data: { receipt: string } }).data.receipt).toBe(((await a.json()) as { data: { receipt: string } }).data.receipt);
    expect(Number(rows(open, `SELECT COUNT(*) AS n FROM observations WHERE request_id = '${payload.request_id}'`)[0]?.['n'])).toBe(1);
    const changed = await post(open, hub, { ...payload, ratings: { ...payload.ratings, sound_level: 5 } });
    expect(changed.status).toBe(409);
    expect(((await changed.json()) as { error: { code: string } }).error.code).toBe('IDEMPOTENCY_MISMATCH');
  });

  it('validates without echoing what was sent', async () => {
    const secret = 'ZZ-PRIVATE-NOTE-ZZ';
    const res = await post(open, lib, body({ ratings: { sound_level: 9, lighting_level: null, crowd_level: null, exit_refuge: null }, general_note: secret, visit_date: '2999-01-01' }));
    expect(res.status).toBe(422);
    const text = await res.text();
    expect(text).not.toContain(secret);
    expect(text).not.toContain('2999-01-01');
    const parsed = JSON.parse(text) as { error: { code: string; fields: Record<string, string>; request_id: string } };
    expect(parsed.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(parsed.error.fields).length).toBeGreaterThan(0);
    expect(parsed.error.request_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('rejects: nothing rated, unknown keys, string ratings, a stale framework, a bad key', async () => {
    for (const bad of [
      body({ ratings: { sound_level: null, lighting_level: null, crowd_level: null, exit_refuge: null } }),
      body({ surprise: true }),
      body({ ratings: { sound_level: '3', lighting_level: null, crowd_level: null, exit_refuge: null } }),
      body({ framework_version: '0.9' }),
      body({ request_id: 'not-a-uuid' }),
    ]) expect((await post(open, lib, bad)).status).toBe(422);
  });

  it('fails closed: wrong or missing Origin 403, wrong MIME 415, oversize 413, malformed 400, unknown or unpublished place 404, GET 405', async () => {
    expect((await post(open, lib, body(), { origin: 'https://evil.example' })).status).toBe(403);
    const noOrigin = await fetch(`${open.base}/api/v1/locations/${lib}/contributions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body()) });
    expect(noOrigin.status).toBe(403);
    expect((await post(open, lib, body(), { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await post(open, lib, body({ general_note: 'x'.repeat(20_000) }))).status).toBe(413);
    expect((await post(open, lib, null, {}, '{not json')).status).toBe(400);
    expect((await post(open, '00000000-0000-4000-8000-0000000000ff', body())).status).toBe(404);
    expect((await post(open, fx.names['draft'] as string, body())).status).toBe(404);
    expect((await post(open, fx.names['archived'] as string, body())).status).toBe(404);
    const get = await fetch(`${open.base}/api/v1/locations/${lib}/contributions`);
    expect(get.status).toBe(405);
    expect(get.headers.get('allow')).toBe('POST');
    for (const res of [get, noOrigin]) expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('refuses a failed verification (the local test double accepts exactly one token)', async () => {
    const res = await post(open, lib, body({ turnstile_token: 'guess' }));
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('VERIFICATION_FAILED');
  });

  it('CAPS: at most 3 per person per place per day, then 429 with Retry-After', async () => {
    const place = fx.names['museum'] as string;
    const statuses: number[] = [];
    let last: Response | undefined;
    for (let i = 0; i < 4; i++) {
      last = await post(open, place, body({ ratings: { sound_level: 1 + i, lighting_level: null, crowd_level: null, exit_refuge: null } }));
      statuses.push(last.status);
    }
    expect(statuses).toEqual([202, 202, 202, 429]);
    expect(Number(last?.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(((await last!.json()) as { error: { code: string } }).error.code).toBe('RATE_LIMITED');
    // the counters are keyed by an HMAC: no address is ever stored
    const buckets = rows(open, 'SELECT bucket FROM rate_counters').map((r) => String(r['bucket']));
    expect(buckets.length).toBeGreaterThanOrEqual(3);
    for (const b of buckets) expect(b).not.toMatch(/127\.0\.0\.1|unknown/);
  });

  it('PAUSE: when intake is paused nothing is accepted, whatever else is valid', async () => {
    rows(open, "UPDATE intake_settings SET paused = 1 WHERE id = 1");
    const before = pending(open);
    const res = await post(open, fx.names['leisure'] as string, body());
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('INTAKE_PAUSED');
    expect(res.headers.get('retry-after')).not.toBeNull();
    expect(pending(open)).toBe(before);
    rows(open, "UPDATE intake_settings SET paused = 0 WHERE id = 1");
  });

  it('PRIVACY: pending contributions never reach any public response (list, profile, GeoJSON, pages)', async () => {
    const marker = 'ZZ-PENDING-NOTE-ZZ';
    const res = await post(open, fx.names['station'] as string, body({ general_note: marker, ratings: { sound_level: 1, lighting_level: null, crowd_level: null, exit_refuge: null } }));
    expect(res.status).toBe(202);
    for (const path of ['/api/v1/locations', `/api/v1/locations/${fx.names['station']}`, '/api/v1/locations.geojson', '/', `/locations/${fx.names['station']}`]) {
      expect(await (await fetch(`${open.base}${path}`)).text(), path).not.toContain(marker);
    }
    // and the station's community evidence is unchanged: a pending contribution is not evidence
    const station = (await (await fetch(`${open.base}/api/v1/locations/${fx.names['station']}`)).json()) as { data: { community: { total_observations: number } } };
    const approved = Number(rows(open, `SELECT COUNT(*) AS n FROM observations WHERE location_id = '${fx.names['station']}' AND status = 'approved' AND source = 'community' AND framework_version = '1.0'`)[0]?.['n']);
    expect(station.data.community.total_observations).toBeLessThanOrEqual(approved);
  });
});
