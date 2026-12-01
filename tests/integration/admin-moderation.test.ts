// Covers: A07 (two moderators race => one succeeds, one 409, one audit; no orphan drafts; atomic facility update; rollback
// after an injected failure), A08 (official verification rules and withdrawal), A09 (community places and the flags/pause that
// cannot be bypassed), A10 (the sanitised export), the audit trail, and that approving a contribution correctly updates the
// PUBLIC profile immediately while keeping official and community evidence apart (cache invalidation across the two Workers).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFixtures } from '../fixtures/index.ts';
import { STAFF, buildAssets, startStack } from './server.ts';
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

type Json = Record<string, any>;
async function call(as: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; json: Json }> {
  const headers: Record<string, string> = { 'cf-access-jwt-assertion': await s.signer.token(as) };
  if (init.method && init.method !== 'GET') {
    headers['origin'] = s.admin.base;
    headers['content-type'] = 'application/json';
  }
  const res = await fetch(`${s.admin.base}${path}`, { method: init.method ?? 'GET', headers, ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) });
  const text = await res.text();
  let json: Json = {};
  try {
    json = JSON.parse(text) as Json;
  } catch {
    /* not JSON (export) */
  }
  return { status: res.status, json: Object.assign(json, { _text: text }) };
}
const mod = (p: string, init?: { method?: string; body?: unknown }) => call(STAFF.moderator, p, init);
const mod2 = (p: string, init?: { method?: string; body?: unknown }) => call(STAFF.moderator2, p, init);
const asr = (p: string, init?: { method?: string; body?: unknown }) => call(STAFF.assessor, p, init);
const both = (p: string, init?: { method?: string; body?: unknown }) => call(STAFF.both, p, init);
const rows = (sql: string) => s.query(sql);
const count = (sql: string) => Number(rows(sql)[0]?.['n']);
const audit = (entity: string, id: string) => rows(`SELECT action, actor_id, reason_code, entity_version, operation_id FROM moderation_log WHERE entity_type = '${entity}' AND entity_id = '${id}' ORDER BY id`);
const pubList = async () => ((await (await fetch(`${s.pub.base}/api/v1/locations`)).json()) as { data: { locations: Json[] } }).data.locations;

const daysAgo = (n: number): string => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const today = daysAgo(0);

/** A visitor contribution through the REAL public endpoint (pending). */
let rate = 0;
async function contribute(place: string, over: Json = {}): Promise<string> {
  rate += 1;
  const body = { request_id: crypto.randomUUID(), visit_date: today, time_band: 'morning', framework_version: '1.0', mode: 'quick', ratings: { sound_level: 2, lighting_level: null, crowd_level: 1, exit_refuge: null }, notes: {}, facilities: {}, general_note: `Private note ${rate}`, turnstile_token: 'test-pass', ...over };
  const res = await fetch(`${s.pub.base}/api/v1/locations/${place}/contributions`, { method: 'POST', headers: { 'content-type': 'application/json', origin: s.pub.base, 'cf-connecting-ip': `203.0.113.${rate}` }, body: JSON.stringify(body) });
  expect(res.status, 'contribution').toBe(202);
  return String(rows(`SELECT id FROM observations WHERE request_id = '${body.request_id}'`)[0]?.['id']);
}

const officialBody = (date: string, band: string, over: Json = {}): Json => ({
  mode: 'detailed', visit_date: date, time_band: band, framework_version: '1.0', environment: 'indoor',
  ratings: { sound_level: 2, sound_predictability: 1, lighting_level: 3, lighting_quality: 2, crowd_level: 2, smell: 1, visual_stimulation: 2, exit_refuge: 1 },
  notes: { smell: 'No noticeable smell.', exit_refuge: 'Quiet room signposted by the desk.' },
  facilities: { accessible_toilet: 'present', standard_toilet: 'present', baby_change: 'unknown', seating: 'present', step_free: 'present', quiet_hours: 'unknown', staff_awareness: 'unknown', assistance_dogs: 'unknown', headphones_ok: 'unknown' },
  unusual_conditions: 'None', general_note: '', ...over,
});

async function newPlace(name: string, coordinates: { longitude: number; latitude: number } | null = { longitude: -29.5, latitude: 10.5 }) {
  const r = await mod('/api/v1/locations', { method: 'POST', body: { name, address: '1 Test Road, Example City', category: 'library', coordinates } });
  expect(r.status).toBe(201);
  return { id: String(r.json['data'].id), version: Number(r.json['data'].version) };
}

describe('the queue and the review screen data', () => {
  it('lists pending contributions for moderators, pages with a stable cursor, and rejects a tampered cursor', async () => {
    const a = await contribute(lib);
    const b = await contribute(lib);
    const c = await contribute(lib);
    const first = await mod('/api/v1/queue?kind=observation&status=pending&limit=2');
    expect(first.status).toBe(200);
    expect(first.json['data'].items).toHaveLength(2);
    expect(first.json['data'].next).toBeTruthy();
    const second = await mod(`/api/v1/queue?kind=observation&status=pending&limit=2&cursor=${first.json['data'].next}`);
    const seen = [...first.json['data'].items, ...second.json['data'].items].map((i: Json) => i['id']);
    expect(new Set(seen).size).toBe(seen.length); // no repeats across pages
    for (const id of [a, b, c]) expect(seen).toContain(id);
    expect((await mod('/api/v1/queue?kind=observation&cursor=%7B%22x%22%3A1%7D')).status).toBe(400);
    expect((await mod('/api/v1/queue?kind=observation&cursor=!!!')).status).toBe(400);
    expect((await mod('/api/v1/queue?kind=nope')).status).toBe(400);
  });
  it('shows the raw private record to a moderator (never to an assessor) and says what the place already has', async () => {
    const id = await contribute(lib, { general_note: 'ZZ-RAW-PRIVATE-NOTE' });
    const detail = await mod(`/api/v1/queue/observation/${id}`);
    expect(detail.status).toBe(200);
    expect(detail.json['data'].observation.general_note).toBe('ZZ-RAW-PRIVATE-NOTE');
    expect(detail.json['data'].observation.ratings).toMatchObject({ sound_level: 2, crowd_level: 1, lighting_level: null });
    expect(detail.json['data'].context.approvedOfficial).toBeGreaterThanOrEqual(2);
    expect(detail.json['data'].location.name).toBe('Fictional Riverside Library');
    expect((await asr(`/api/v1/queue/observation/${id}`)).status).toBe(403);
    expect(JSON.stringify((await asr('/api/v1/queue?kind=observation')).json['data'])).not.toContain(id); // not in an assessor's own list
  });
});

describe('approving a contribution updates the PUBLIC profile, keeps official and community apart, and is audited', () => {
  it('approve: the public list and profile change on the very next request (cache invalidated by the audit id); official evidence is untouched', async () => {
    const before = (await pubList()).find((l) => l['id'] === lib) as Json;
    await pubList(); // warm the public cache
    const id = await contribute(lib, { time_band: 'late', ratings: { sound_level: 5, lighting_level: null, crowd_level: null, exit_refuge: null }, general_note: 'ZZ-APPROVED-PRIVATE' });
    const stillCached = (await pubList()).find((l) => l['id'] === lib) as Json;
    expect(stillCached.community.n).toBe(before.community.n); // a PENDING contribution is not evidence
    const d = await mod(`/api/v1/queue/observation/${id}`);
    const res = await mod(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body: { expected_version: d.json['data'].observation.version, decision: 'approve', reason_code: 'valid_observation' } });
    expect(res.status).toBe(200);
    expect(res.json['data']).toMatchObject({ id, status: 'approved', version: d.json['data'].observation.version + 1 });
    const after = (await pubList()).find((l) => l['id'] === lib) as Json;
    expect(after.community.n).toBe(before.community.n + 1);
    expect(after.official).toEqual(before.official); // the distinction is preserved
    const profile = (await (await fetch(`${s.pub.base}/api/v1/locations/${lib}`)).json()) as { data: { community: { total_observations: number }; official: { total_observations: number }; community_by_band: Record<string, { total: number }> } };
    expect(profile.data.community.total_observations).toBe(before.community.n + 1);
    expect(profile.data.community_by_band['late']?.total).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(profile)).not.toContain('ZZ-APPROVED-PRIVATE'); // raw text never goes public
    const log = audit('observation', id);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ action: 'approve', actor_id: 'sub-maya', reason_code: 'valid_observation', entity_version: d.json['data'].observation.version + 1 });
    expect(String(log[0]?.['operation_id'])).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reject: it never counts, and the reason is a code, not free text', async () => {
    const before = (await pubList()).find((l) => l['id'] === lib) as Json;
    const id = await contribute(lib);
    const d = await mod(`/api/v1/queue/observation/${id}`);
    const res = await mod(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body: { expected_version: d.json['data'].observation.version, decision: 'reject', reason_code: 'spam' } });
    expect(res.status).toBe(200);
    expect(((await pubList()).find((l) => l['id'] === lib) as Json).community.n).toBe(before.community.n);
    expect(audit('observation', id)[0]).toMatchObject({ action: 'reject', reason_code: 'spam' });
    expect((await mod(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body: { expected_version: 99, decision: 'approve', reason_code: 'valid_observation' } })).status).toBe(409); // already decided
    expect((await mod(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body: { expected_version: 1, decision: 'approve', reason_code: 'free text reason' } })).status).toBe(422);
  });

  it('a contribution to a place that has since been taken off the public side cannot be approved (a plain message), but can be rejected', async () => {
    const place = await newPlace('Fictional Pulled-down Garden');
    const pub = await mod(`/api/v1/locations/${place.id}/publication`, { method: 'POST', body: { expected_version: place.version, action: 'publish_community', reason_code: 'verified_location', confirm_verified: true } });
    expect(pub.status).toBe(200);
    const id = await contribute(place.id);
    await mod(`/api/v1/locations/${place.id}/publication`, { method: 'POST', body: { expected_version: place.version + 1, action: 'unpublish', reason_code: 'maintenance' } });
    const v = (await mod(`/api/v1/queue/observation/${id}`)).json['data'].observation.version;
    const refused = await mod(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body: { expected_version: v, decision: 'approve', reason_code: 'valid_observation' } });
    expect(refused.status).toBe(409);
    expect(refused.json['error'].code).toBe('NOT_PUBLISHED');
    expect(audit('observation', id)).toHaveLength(0);
    const rejected = await mod(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body: { expected_version: v, decision: 'reject', reason_code: 'out_of_scope' } });
    expect(rejected.status).toBe(200);
  });
});

describe('A07: concurrent moderators', () => {
  it('two moderators approve the same contribution at once: exactly one succeeds, one gets 409, ONE audit row', async () => {
    const id = await contribute(lib);
    const d = await mod(`/api/v1/queue/observation/${id}`);
    const v = d.json['data'].observation.version;
    const body = { expected_version: v, decision: 'approve', reason_code: 'valid_observation' };
    const [a, b] = await Promise.all([mod(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body }), mod2(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(audit('observation', id)).toHaveLength(1);
    expect(count(`SELECT COUNT(*) AS n FROM observations WHERE id = '${id}' AND status = 'approved' AND version = ${v + 1}`)).toBe(1);
  });

  it('a stale version is refused with 409 and writes NO audit row; approve versus reject racing leaves one winner', async () => {
    const id = await contribute(lib);
    const stale = await mod(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body: { expected_version: 7, decision: 'approve', reason_code: 'valid_observation' } });
    expect(stale.status).toBe(409);
    expect(audit('observation', id)).toHaveLength(0);
    const v = (await mod(`/api/v1/queue/observation/${id}`)).json['data'].observation.version;
    const [a, r] = await Promise.all([
      mod(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body: { expected_version: v, decision: 'approve', reason_code: 'valid_observation' } }),
      mod2(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body: { expected_version: v, decision: 'reject', reason_code: 'duplicate' } }),
    ]);
    expect([a.status, r.status].sort()).toEqual([200, 409]);
    expect(audit('observation', id)).toHaveLength(1);
  });

  it('two location edits at once: one wins, one 409, one audit row, version +1 exactly', async () => {
    const place = await newPlace('Fictional Contested Hall');
    const [a, b] = await Promise.all([
      mod(`/api/v1/locations/${place.id}`, { method: 'PATCH', body: { expected_version: place.version, public_summary: 'Edited by Maya.' } }),
      mod2(`/api/v1/locations/${place.id}`, { method: 'PATCH', body: { expected_version: place.version, public_summary: 'Edited by Riley.' } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(audit('location', place.id).filter((x) => x['action'] === 'update')).toHaveLength(1);
    expect(rows(`SELECT version FROM locations WHERE id = '${place.id}'`)[0]?.['version']).toBe(place.version + 1);
  });

  it('suggestion approved twice at once: one draft place, no orphan, one audit row; an existing-place resolution creates nothing', async () => {
    const sid = crypto.randomUUID();
    rows(`INSERT INTO suggestions (id, name, address, category, longitude, latitude, note, status, request_id, payload_hash, created_at, updated_at, version) VALUES ('${sid}', 'Fictional Brand New Gallery', '9 New Street, Example City', 'museum_gallery', -29.4, 10.6, 'ZZ-SUGGESTION-NOTE', 'pending', '${crypto.randomUUID()}', 'h', '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z', 1)`);
    const body = { expected_version: 1, decision: 'approve', reason_code: 'verified_location' };
    const [a, b] = await Promise.all([mod(`/api/v1/queue/suggestion/${sid}/decision`, { method: 'POST', body }), mod2(`/api/v1/queue/suggestion/${sid}/decision`, { method: 'POST', body })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(count(`SELECT COUNT(*) AS n FROM locations WHERE name = 'Fictional Brand New Gallery'`)).toBe(1); // no orphan draft
    const loc = rows(`SELECT id, status, verification FROM locations WHERE name = 'Fictional Brand New Gallery'`)[0] as Json;
    expect(loc).toMatchObject({ status: 'draft', verification: 'community' });
    expect(rows(`SELECT resulting_location_id FROM suggestions WHERE id = '${sid}'`)[0]?.['resulting_location_id']).toBe(loc['id']);
    expect(count(`SELECT COUNT(*) AS n FROM facilities WHERE location_id = '${loc['id']}'`)).toBe(9);
    expect(audit('suggestion', sid)).toHaveLength(1);
    expect((await pubList()).some((l) => l['name'] === 'Fictional Brand New Gallery')).toBe(false); // a draft is never public

    const sid2 = crypto.randomUUID();
    rows(`INSERT INTO suggestions (id, name, address, category, note, status, request_id, payload_hash, created_at, updated_at, version) VALUES ('${sid2}', 'Fictional Riverside Library', 'x road, Example City', 'library', '', 'pending', '${crypto.randomUUID()}', 'h', '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z', 1)`);
    const detail = await mod(`/api/v1/queue/suggestion/${sid2}`);
    expect(detail.json['data'].duplicates.some((d: Json) => d['place'].id === lib && d['reason'] === 'same_name')).toBe(true);
    const before = count('SELECT COUNT(*) AS n FROM locations');
    const resolved = await mod(`/api/v1/queue/suggestion/${sid2}/decision`, { method: 'POST', body: { expected_version: 1, decision: 'approve', reason_code: 'duplicate', existing_location_id: lib } });
    expect(resolved.status).toBe(200);
    expect(count('SELECT COUNT(*) AS n FROM locations')).toBe(before);
    expect(rows(`SELECT resulting_location_id FROM suggestions WHERE id = '${sid2}'`)[0]?.['resulting_location_id']).toBe(lib);
  });

  it('facilities are one atomic update with one audit row; a stale version changes nothing', async () => {
    const place = await newPlace('Fictional Atomic Centre');
    const all = (status: string) => Object.fromEntries(['accessible_toilet', 'standard_toilet', 'baby_change', 'seating', 'step_free', 'quiet_hours', 'staff_awareness', 'assistance_dogs', 'headphones_ok'].map((f) => [f, { status, detail: status === 'present' ? 'Checked on site.' : '', verified_on: today, source_note: null }]));
    const ok = await mod(`/api/v1/locations/${place.id}/facilities`, { method: 'PUT', body: { expected_version: place.version, facilities: all('present'), refuge: { status: 'present', note: 'A quiet room on the first floor.', verified_on: today } } });
    expect(ok.status).toBe(200);
    expect(count(`SELECT COUNT(*) AS n FROM facilities WHERE location_id = '${place.id}' AND status = 'present' AND verified_on = '${today}'`)).toBe(9);
    expect(rows(`SELECT refuge_status, version FROM locations WHERE id = '${place.id}'`)[0]).toMatchObject({ refuge_status: 'present', version: place.version + 1 });
    expect(audit('facility', place.id)).toHaveLength(1);
    const stale = await mod(`/api/v1/locations/${place.id}/facilities`, { method: 'PUT', body: { expected_version: place.version, facilities: all('absent') } });
    expect(stale.status).toBe(409);
    expect(count(`SELECT COUNT(*) AS n FROM facilities WHERE location_id = '${place.id}' AND status = 'present'`)).toBe(9);
    expect(audit('facility', place.id)).toHaveLength(1);
    expect((await mod(`/api/v1/locations/${place.id}/facilities`, { method: 'PUT', body: { expected_version: place.version + 1, facilities: { ...all('present'), seating: { status: 'maybe' } } } })).status).toBe(422);
  });

  it('ROLLBACK: a failure part-way through the facility batch leaves the place, its facilities and the audit log exactly as they were', async () => {
    const place = await newPlace('Fictional Rollback Library');
    const all = Object.fromEntries(['accessible_toilet', 'standard_toilet', 'baby_change', 'seating', 'step_free', 'quiet_hours', 'staff_awareness', 'assistance_dogs', 'headphones_ok'].map((f) => [f, { status: 'present', detail: f === 'step_free' ? 'BOOM' : 'fine', verified_on: today, source_note: null }]));
    rows(`CREATE TRIGGER inject_failure BEFORE UPDATE ON facilities WHEN NEW.detail = 'BOOM' BEGIN SELECT RAISE(ABORT, 'injected failure'); END`);
    try {
      const res = await mod(`/api/v1/locations/${place.id}/facilities`, { method: 'PUT', body: { expected_version: place.version, facilities: all } });
      expect(res.status).toBeGreaterThanOrEqual(500);
      expect(rows(`SELECT version, refuge_status FROM locations WHERE id = '${place.id}'`)[0]).toMatchObject({ version: place.version, refuge_status: 'unknown' });
      expect(count(`SELECT COUNT(*) AS n FROM facilities WHERE location_id = '${place.id}' AND status = 'unknown'`)).toBe(9);
      expect(audit('facility', place.id)).toHaveLength(0);
    } finally {
      rows('DROP TRIGGER inject_failure');
    }
  });
});

describe('A08: official verification', () => {
  let place: { id: string; version: number };
  let o1 = '';
  let o2 = '';
  let o3 = '';

  it('an assessor records assessments as PENDING under their own verified identity; the body cannot name another actor', async () => {
    place = await newPlace('Fictional Newly Assessed Library');
    const r1 = await asr(`/api/v1/locations/${place.id}/official-observations`, { method: 'POST', body: officialBody(daysAgo(10), 'morning') });
    expect(r1.status).toBe(201);
    o1 = String(r1.json['data'].id);
    expect(r1.json['data'].status).toBe('pending');
    expect(rows(`SELECT assessor_id, source, mode, status FROM observations WHERE id = '${o1}'`)[0]).toMatchObject({ assessor_id: 'sub-alex', source: 'official', mode: 'detailed', status: 'pending' });
    expect((await asr(`/api/v1/locations/${place.id}/official-observations`, { method: 'POST', body: officialBody(daysAgo(9), 'midday', { assessor_id: 'sub-maya' }) })).status).toBe(422);
    const bad = await asr(`/api/v1/locations/${place.id}/official-observations`, { method: 'POST', body: officialBody(daysAgo(9), 'midday', { notes: {}, environment: 'outdoor' }) });
    expect(bad.status).toBe(422);
    expect(Object.keys(bad.json['error'].fields)).toEqual(expect.arrayContaining(['notes.smell', 'notes.exit_refuge', 'weather']));
    expect((await asr(`/api/v1/locations/${place.id}/official-observations`, { method: 'POST', body: officialBody(daysAgo(9), 'unknown') })).status).toBe(422); // a time band is required
    expect(rows(`SELECT COUNT(*) AS n FROM observations WHERE location_id = '${place.id}'`)[0]?.['n']).toBe(1);
    expect((await asr(`/api/v1/queue?kind=observation`)).json['data'].items.map((i: Json) => i['id'])).toContain(o1); // their own pending record
    const r2 = await asr(`/api/v1/locations/${place.id}/official-observations`, { method: 'POST', body: officialBody(daysAgo(8), 'evening') });
    o2 = String(r2.json['data'].id);
    const r3 = await asr(`/api/v1/locations/${place.id}/official-observations`, { method: 'POST', body: officialBody(daysAgo(7), 'morning') });
    o3 = String(r3.json['data'].id); // same time of day as o1
  });

  it('nobody approves their own assessment; a different moderator can, with a neutral public note', async () => {
    const mine = await both(`/api/v1/locations/${place.id}/official-observations`, { method: 'POST', body: officialBody(daysAgo(6), 'afternoon') });
    const selfId = String(mine.json['data'].id);
    const self = await both(`/api/v1/queue/observation/${selfId}/decision`, { method: 'POST', body: { expected_version: 1, decision: 'approve', reason_code: 'valid_observation' } });
    expect(self.status).toBe(403);
    expect(rows(`SELECT status FROM observations WHERE id = '${selfId}'`)[0]?.['status']).toBe('pending');
    expect(audit('observation', selfId).filter((x) => x['action'] === 'approve')).toHaveLength(0);
    for (const id of [o1, o2, o3]) {
      const res = await mod(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body: { expected_version: 1, decision: 'approve', reason_code: 'valid_observation', public_note: 'Quiet reading room; busier near the entrance.' } });
      expect(res.status).toBe(200);
    }
    expect(rows(`SELECT public_note, reviewer_id FROM observations WHERE id = '${o1}'`)[0]).toMatchObject({ public_note: 'Quiet reading room; busier near the entrance.', reviewer_id: 'sub-maya' });
    // approved OFFICIAL evidence does not make a place official or public by itself
    expect((await pubList()).some((l) => l['name'] === 'Fictional Newly Assessed Library')).toBe(false);
  });

  const publish = (as: typeof mod, ids: string[], over: Json = {}, version?: number) =>
    as(`/api/v1/locations/${place.id}/publication`, { method: 'POST', body: { expected_version: version ?? Number(rows(`SELECT version FROM locations WHERE id = '${place.id}'`)[0]?.['version']), action: 'publish_official', reason_code: 'partner_approved', observation_ids: ids, partner_approval_confirmed: true, partner_reference: 'FIXTURE-REF-900', ...over } });

  it('REFUSES each way a pair can be wrong, with a plain message, and publishes nothing', async () => {
    const before = count(`SELECT COUNT(*) AS n FROM moderation_log WHERE entity_type = 'location' AND entity_id = '${place.id}'`);
    const community = crypto.randomUUID(); // a community report FOR THIS PLACE (inserted directly: a draft place takes no public reports)
    rows(`INSERT INTO observations (id, location_id, source, framework_version, visit_date, time_band, sound_level, mode, status, created_at, updated_at) VALUES ('${community}', '${place.id}', 'community', '1.0', '${today}', 'late', 2, 'quick', 'pending', '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z')`);
    const cases: [string, Promise<{ status: number; json: Json }>, number, string][] = [
      ['same time of day', publish(mod, [o1, o3]), 422, 'SAME_TIME_BAND'],
      ['the same observation twice', publish(mod, [o1, o1]), 422, 'SAME_OBSERVATION'],
      ['a community report', publish(mod, [o1, community]), 422, 'NOT_OFFICIAL'],
      ['an assessment of another place', publish(mod, [o1, String(rows(`SELECT id FROM observations WHERE location_id = '${lib}' AND source = 'official' LIMIT 1`)[0]?.['id'])]), 422, 'WRONG_LOCATION'],
      ['no partner approval', publish(mod, [o1, o2], { partner_approval_confirmed: false }), 422, 'PARTNER_APPROVAL_REQUIRED'],
      ['no partner reference', publish(mod, [o1, o2], { partner_reference: undefined }), 422, 'PARTNER_APPROVAL_REQUIRED'],
      ['a stale version', publish(mod, [o1, o2], {}, 99), 409, 'STALE'],
    ];
    for (const [name, p, status, code] of cases) {
      const res = await p;
      expect(res.status, name).toBe(status);
      expect(res.json['error'].code, name).toBe(code);
    }
    expect(rows(`SELECT status, verification FROM locations WHERE id = '${place.id}'`)[0]).toMatchObject({ status: 'draft', verification: 'community' });
    expect(count(`SELECT COUNT(*) AS n FROM moderation_log WHERE entity_type = 'location' AND entity_id = '${place.id}'`)).toBe(before); // failures leave no audit rows
  });

  it('a pair needs two DIFFERENT days: the same-day pair is refused', async () => {
    const r = await asr(`/api/v1/locations/${place.id}/official-observations`, { method: 'POST', body: officialBody(daysAgo(10), 'late') });
    const sameDay = String(r.json['data'].id);
    await mod(`/api/v1/queue/observation/${sameDay}/decision`, { method: 'POST', body: { expected_version: 1, decision: 'approve', reason_code: 'valid_observation' } });
    const res = await publish(mod, [o1, sameDay]);
    expect(res.status).toBe(422);
    expect(res.json['error'].code).toBe('SAME_DATE');
  });

  it('the person who carried out an assessment cannot be the one to make the place official', async () => {
    const res = await publish(both, [o1, String(rows(`SELECT id FROM observations WHERE location_id = '${place.id}' AND assessor_id = 'sub-sam' LIMIT 1`)[0]?.['id'] ?? o2)]);
    expect([403, 422]).toContain(res.status);
    expect(rows(`SELECT status FROM locations WHERE id = '${place.id}'`)[0]?.['status']).toBe('draft');
  });

  it('a valid pair publishes the place as OFFICIAL, shows in the public list with its own evidence, and is audited', async () => {
    const res = await publish(mod, [o1, o2]);
    expect(res.status).toBe(200);
    expect(res.json['data']).toMatchObject({ status: 'published' });
    const row = rows(`SELECT status, verification, official_obs_1, official_obs_2, official_approval_by, official_approval_note FROM locations WHERE id = '${place.id}'`)[0] as Json;
    expect(row).toMatchObject({ status: 'published', verification: 'official', official_obs_1: o1, official_obs_2: o2, official_approval_by: 'sub-maya' });
    expect(JSON.parse(String(row['official_approval_note']))).toMatchObject({ v: 1, partner_reference: 'FIXTURE-REF-900', exception_reason: null });
    const card = (await pubList()).find((l) => l['id'] === place.id) as Json;
    expect(card).toMatchObject({ verification: 'official' });
    expect(card.official.n).toBe(4); // four approved official assessments for this place (the same-day one included)
    expect(card.community.n).toBe(0); // and none of it is community evidence
    expect(audit('location', place.id).map((x) => x['action'])).toContain('publish_official');
  });

  it('WITHDRAWING one of the two qualifying assessments demotes the place to draft in the same transaction, with both audited', async () => {
    const v = Number(rows(`SELECT version FROM observations WHERE id = '${o2}'`)[0]?.['version']);
    const res = await mod(`/api/v1/queue/observation/${o2}/withdraw`, { method: 'POST', body: { expected_version: v, reason_code: 'withdrawn' } });
    expect(res.status).toBe(200);
    expect(rows(`SELECT status, verification, official_obs_1, official_obs_2, official_approval_by FROM locations WHERE id = '${place.id}'`)[0]).toMatchObject({ status: 'draft', verification: 'community', official_obs_1: null, official_obs_2: null, official_approval_by: null });
    expect((await pubList()).some((l) => l['id'] === place.id)).toBe(false); // gone from the public list at once (not silently community)
    expect((await fetch(`${s.pub.base}/api/v1/locations/${place.id}`)).status).toBe(404);
    expect(audit('observation', o2).map((x) => x['action'])).toContain('withdraw');
    expect(audit('location', place.id).map((x) => x['action'])).toContain('demote');
    expect(count(`SELECT COUNT(*) AS n FROM observations WHERE id = '${o2}' AND status = 'withdrawn'`)).toBe(1);
  });

  it('moving an OFFICIAL place (or changing its type) invalidates its official approval in the same update', async () => {
    const lib2 = await newPlace('Fictional Relocated Library');
    const [a, b] = [await asr(`/api/v1/locations/${lib2.id}/official-observations`, { method: 'POST', body: officialBody(daysAgo(20), 'morning') }), await asr(`/api/v1/locations/${lib2.id}/official-observations`, { method: 'POST', body: officialBody(daysAgo(19), 'evening') })];
    const ids = [String(a.json['data'].id), String(b.json['data'].id)];
    for (const id of ids) await mod(`/api/v1/queue/observation/${id}/decision`, { method: 'POST', body: { expected_version: 1, decision: 'approve', reason_code: 'valid_observation' } });
    const pub = await mod(`/api/v1/locations/${lib2.id}/publication`, { method: 'POST', body: { expected_version: lib2.version, action: 'publish_official', reason_code: 'partner_approved', observation_ids: ids, partner_approval_confirmed: true, partner_reference: 'FIXTURE-REF-901' } });
    expect(pub.status).toBe(200);
    const edit = await mod(`/api/v1/locations/${lib2.id}`, { method: 'PATCH', body: { expected_version: lib2.version + 1, coordinates: { longitude: -29.45, latitude: 10.55 } } });
    expect(edit.status).toBe(200);
    expect(edit.json['data'].official_invalidated).toBe(true);
    expect(rows(`SELECT status, verification, official_obs_1 FROM locations WHERE id = '${lib2.id}'`)[0]).toMatchObject({ status: 'draft', verification: 'community', official_obs_1: null });
    expect(audit('location', lib2.id).map((x) => x['action'])).toContain('invalidate_official');
    // a status or verification field can never be set by an edit
    expect((await mod(`/api/v1/locations/${lib2.id}`, { method: 'PATCH', body: { expected_version: lib2.version + 2, verification: 'official' } })).status).toBe(422);
  });

  it('an unrated characteristic across the whole pair needs a recorded exception', async () => {
    const p2 = await newPlace('Fictional Partly Rated Library');
    const partial = (date: string, band: string) => officialBody(date, band, { ratings: { sound_level: 2, sound_predictability: null, lighting_level: 3, lighting_quality: 2, crowd_level: 2, smell: 1, visual_stimulation: 2, exit_refuge: 1 } });
    const ids: string[] = [];
    for (const [d, b] of [[daysAgo(30), 'morning'], [daysAgo(29), 'evening']] as const) {
      const r = await asr(`/api/v1/locations/${p2.id}/official-observations`, { method: 'POST', body: partial(d, b) });
      ids.push(String(r.json['data'].id));
      await mod(`/api/v1/queue/observation/${r.json['data'].id}/decision`, { method: 'POST', body: { expected_version: 1, decision: 'approve', reason_code: 'valid_observation' } });
    }
    const base = { expected_version: p2.version, action: 'publish_official', reason_code: 'partner_approved', observation_ids: ids, partner_approval_confirmed: true, partner_reference: 'FIXTURE-REF-902' };
    const no = await mod(`/api/v1/locations/${p2.id}/publication`, { method: 'POST', body: base });
    expect(no.status).toBe(422);
    expect(no.json['error'].code).toBe('EXCEPTION_REQUIRED');
    const yes = await mod(`/api/v1/locations/${p2.id}/publication`, { method: 'POST', body: { ...base, exception_reason: 'The venue has no scheduled sound events.' } });
    expect(yes.status).toBe(200);
    expect(JSON.parse(String(rows(`SELECT official_approval_note FROM locations WHERE id = '${p2.id}'`)[0]?.['official_approval_note']))).toMatchObject({ exception_reason: 'The venue has no scheduled sound events.' });
  });
});

describe('A09: places proposed by the community, the flags, and the pause', () => {
  it('a draft place becomes public only with a position, confirmation and nine facility rows; archive removes it from the public side at once', async () => {
    const noCoords = await newPlace('Fictional Needs A Pin', null);
    const refused = await mod(`/api/v1/locations/${noCoords.id}/publication`, { method: 'POST', body: { expected_version: noCoords.version, action: 'publish_community', reason_code: 'verified_location', confirm_verified: true } });
    expect(refused.status).toBe(422);
    expect(refused.json['error'].code).toBe('NEEDS_COORDINATES');
    const place = await newPlace('Fictional Community Garden Cafe');
    const unconfirmed = await mod(`/api/v1/locations/${place.id}/publication`, { method: 'POST', body: { expected_version: place.version, action: 'publish_community', reason_code: 'verified_location' } });
    expect(unconfirmed.status).toBe(422);
    expect((await pubList()).some((l) => l['id'] === place.id)).toBe(false);
    const pub = await mod(`/api/v1/locations/${place.id}/publication`, { method: 'POST', body: { expected_version: place.version, action: 'publish_community', reason_code: 'verified_location', confirm_verified: true } });
    expect(pub.status).toBe(200);
    const card = (await pubList()).find((l) => l['id'] === place.id) as Json;
    expect(card).toMatchObject({ verification: 'community' });
    expect(card.official.n + card.community.n).toBe(0); // no invented score: honestly "no information yet"
    const html = await (await fetch(`${s.pub.base}/locations/${place.id}`)).text();
    expect(html).toContain('There is not enough information about this place yet.');
    const arch = await mod(`/api/v1/locations/${place.id}/publication`, { method: 'POST', body: { expected_version: place.version + 1, action: 'archive', reason_code: 'privacy' } });
    expect(arch.status).toBe(200);
    expect((await pubList()).some((l) => l['id'] === place.id)).toBe(false);
    expect((await fetch(`${s.pub.base}/locations/${place.id}`)).status).toBe(404);
    expect((await mod(`/api/v1/locations/${place.id}`, { method: 'PATCH', body: { expected_version: place.version + 2, name: 'Fictional Revived' } })).status).toBe(409); // archived places are not edited
    expect(count(`SELECT COUNT(*) AS n FROM observations WHERE location_id = '${lib}'`)).toBeGreaterThan(0); // archive never deletes records
  });

  it('unpublish takes a place off the public side immediately; the published-places cap is enforced in SQL', async () => {
    const place = await newPlace('Fictional Temporarily Hidden Park');
    await mod(`/api/v1/locations/${place.id}/publication`, { method: 'POST', body: { expected_version: place.version, action: 'publish_community', reason_code: 'verified_location', confirm_verified: true } });
    expect((await pubList()).some((l) => l['id'] === place.id)).toBe(true);
    await mod(`/api/v1/locations/${place.id}/publication`, { method: 'POST', body: { expected_version: place.version + 1, action: 'unpublish', reason_code: 'privacy' } });
    expect((await pubList()).some((l) => l['id'] === place.id)).toBe(false);
    expect(rows(`SELECT status FROM locations WHERE id = '${place.id}'`)[0]?.['status']).toBe('draft');
  });

  it('PAUSE: a moderator can pause public sharing at once, and the public endpoint obeys it; resuming works; both are audited', async () => {
    const st = await mod('/api/v1/settings');
    expect(st.json['data'].flags).toMatchObject({ contributions: true, suggestions: true, corrections: true, community_locations: true });
    const paused = await mod('/api/v1/settings', { method: 'PATCH', body: { expected_version: st.json['data'].version, paused: true, reason_code: 'maintenance' } });
    expect(paused.status).toBe(200);
    const res = await fetch(`${s.pub.base}/api/v1/locations/${lib}/contributions`, { method: 'POST', headers: { 'content-type': 'application/json', origin: s.pub.base }, body: JSON.stringify({ request_id: crypto.randomUUID(), visit_date: today, time_band: 'morning', framework_version: '1.0', mode: 'quick', ratings: { sound_level: 2, lighting_level: null, crowd_level: null, exit_refuge: null }, notes: {}, facilities: {}, general_note: '', turnstile_token: 'test-pass' }) });
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('INTAKE_PAUSED');
    const stale = await mod('/api/v1/settings', { method: 'PATCH', body: { expected_version: st.json['data'].version, paused: false, reason_code: 'maintenance' } });
    expect(stale.status).toBe(409);
    const resumed = await mod('/api/v1/settings', { method: 'PATCH', body: { expected_version: st.json['data'].version + 1, paused: false, reason_code: 'maintenance' } });
    expect(resumed.status).toBe(200);
    expect(audit('settings', '1').map((x) => x['action'])).toEqual(expect.arrayContaining(['pause', 'resume']));
  });
});

describe('corrections, the audit trail and the export', () => {
  it('a correction is resolved or declined by a moderator; nothing is edited automatically; assessors cannot see it', async () => {
    const kid = crypto.randomUUID();
    rows(`INSERT INTO corrections (id, location_id, field, note, status, request_id, payload_hash, created_at, updated_at, version) VALUES ('${kid}', '${lib}', 'closure', 'ZZ-CORRECTION-TEXT', 'pending', '${crypto.randomUUID()}', 'h', '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z', 1)`);
    expect((await asr(`/api/v1/queue/correction/${kid}`)).status).toBe(403);
    const detail = await mod(`/api/v1/queue/correction/${kid}`);
    expect(detail.json['data'].correction).toMatchObject({ field: 'closure', location_name: 'Fictional Riverside Library' });
    const before = rows(`SELECT version, operational_status FROM locations WHERE id = '${lib}'`)[0];
    const res = await mod(`/api/v1/queue/correction/${kid}/decision`, { method: 'POST', body: { expected_version: 1, decision: 'approve', reason_code: 'correction_resolved' } });
    expect(res.status).toBe(200);
    expect(rows(`SELECT version, operational_status FROM locations WHERE id = '${lib}'`)[0]).toEqual(before); // the place itself was not touched
    expect(audit('correction', kid)[0]).toMatchObject({ action: 'approve', reason_code: 'correction_resolved' });
  });

  it('the audit log lists newest first, pages by cursor, shows the opaque actor, never raw private text, and cannot be changed through the API', async () => {
    const first = await mod('/api/v1/audit?limit=5');
    expect(first.status).toBe(200);
    expect(first.json['data'].items).toHaveLength(5);
    const ids = first.json['data'].items.map((i: Json) => i['id'] as number);
    expect([...ids].sort((a, b) => b - a)).toEqual(ids);
    const next = await mod(`/api/v1/audit?limit=5&cursor=${first.json['data'].next}`);
    expect(Math.max(...next.json['data'].items.map((i: Json) => i['id'] as number))).toBeLessThan(Math.min(...ids));
    const everything = JSON.stringify((await mod('/api/v1/audit?limit=100')).json['data']);
    expect(everything).toContain('sub-maya');
    expect(everything).not.toMatch(/ZZ-|@example\.test|Private note/);
    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) expect((await call(STAFF.moderator, '/api/v1/audit', { method, body: {} })).status, method).toBeGreaterThanOrEqual(400);
    expect((await asr('/api/v1/audit')).status).toBe(403);
  });

  it('A10: the public export contains only what the public already sees: no notes, staff ids, hashes or audit; three formats; moderators only', async () => {
    for (const [format, type] of [['json', 'application/json'], ['geojson', 'application/geo+json'], ['csv', 'text/csv']] as const) {
      const res = await fetch(`${s.admin.base}/api/v1/export/public?format=${format}`, { headers: { 'cf-access-jwt-assertion': await s.signer.token(STAFF.moderator) } });
      expect(res.status, format).toBe(200);
      expect(res.headers.get('content-type')).toContain(type);
      expect(res.headers.get('content-disposition')).toMatch(/attachment; filename="sensory-map-\d{4}-\d{2}-\d{2}\.(json|geojson|csv)"/);
      const body = await res.text();
      for (const forbidden of ['ZZ-', 'Private note', 'payload_hash', 'request_id', 'sub-maya', 'sub-alex', 'notes_json', 'assessor', 'reviewer', '@example.test', 'moderation_log']) expect(body, `${format} ${forbidden}`).not.toContain(forbidden);
      expect(body).toContain('Fictional Riverside Library');
      expect(body).not.toContain('Fictional Archived Hall');
      if (format !== 'csv') expect(JSON.parse(body).data.attribution).toContain('framework version 1.0');
      else expect(body.split('\r\n')[0]).toContain('"official_sound_level_range"');
    }
    expect((await fetch(`${s.admin.base}/api/v1/export/public`, { headers: { 'cf-access-jwt-assertion': await s.signer.token(STAFF.assessor) } })).status).toBe(403);
    expect((await mod('/api/v1/export/public?format=xml')).status).toBe(400);
  });
});
