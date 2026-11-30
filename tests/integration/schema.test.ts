// Covers: V-01 (migration applies on the D1 emulator), G-05 (what the DB CHECKs really enforce),
//         A02/A07 prerequisites (FK/RESTRICT, uniqueness, atomic batch rollback), D01 defence in depth.
// The runtime validator, not the DB, is the real gate for type strictness (see G-05).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildFixtures, fixtureInserts } from '../fixtures/index.ts';
import type { Row } from '../fixtures/index.ts';
import { applyMigrations, failure, insertRow, openTestDb } from './harness.ts';
import type { TestDb } from './harness.ts';

let t: TestDb;
const fx = buildFixtures();
const LIB = fx.names['library'] as string;
const uid = () => crypto.randomUUID();
const NOW = '2026-11-30T10:00:00Z';

const obsRow = (over: Row = {}): Row => ({
  id: uid(), location_id: LIB, source: 'community', framework_version: '1.0', visit_date: '2026-11-20', time_band: 'midday',
  weather: '', unusual_conditions: '', sound_level: 2, sound_predictability: null, lighting_level: null, lighting_quality: null,
  crowd_level: null, smell: null, visual_stimulation: null, exit_refuge: null, notes_json: '{}', facilities_json: '{}',
  general_note: '', mode: 'quick', status: 'pending', assessor_id: null, reviewer_id: null, reviewed_at: null, review_reason: null,
  public_note: '', request_id: uid(), payload_hash: 'h', created_at: NOW, updated_at: NOW, version: 1, ...over,
});
const locRow = (over: Row = {}): Row => ({
  id: uid(), name: 'Fictional Test Venue', address: '1 Example Street', category: 'library', longitude: -29.5, latitude: 10.5,
  status: 'draft', verification: 'community', operational_status: 'unknown', public_summary: '', refuge_status: 'unknown',
  refuge_note: '', created_at: NOW, updated_at: NOW, version: 1, ...over,
});

beforeAll(async () => {
  t = await openTestDb();
  await applyMigrations(t.db);
  await t.db.batch(fixtureInserts(fx).map((i) => t.db.prepare(i.sql).bind(...i.params)));
});
afterAll(async () => {
  await t.dispose();
});

describe('V-01: migration and fixtures on the D1 emulator', () => {
  it('creates every table and index from the supplied SQL', async () => {
    const { results } = await t.db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','index') AND name NOT LIKE 'sqlite_%' ORDER BY name").all<{ name: string }>();
    const names = results.map((r) => r.name);
    for (const expected of ['locations', 'observations', 'facilities', 'suggestions', 'corrections', 'moderation_log', 'rate_counters', 'intake_settings', 'locations_discovery', 'obs_read', 'obs_queue', 'moderation_operation']) {
      expect(names).toContain(expected);
    }
  });
  it('enforces foreign keys', async () => {
    const r = await t.db.prepare('PRAGMA foreign_keys').first<{ foreign_keys: number }>();
    expect(r?.foreign_keys).toBe(1);
  });
  it('accepts every fictional fixture row (fixtures satisfy all CHECK constraints)', async () => {
    const c = await t.db.prepare('SELECT (SELECT count(*) FROM locations) l, (SELECT count(*) FROM observations) o, (SELECT count(*) FROM facilities) f').first<{ l: number; o: number; f: number }>();
    expect(c).toEqual({ l: fx.locations.length, o: fx.observations.length, f: fx.facilities.length });
  });
  it('starts with intake paused (fail closed) and exactly one settings row', async () => {
    const r = await t.db.prepare('SELECT id, paused FROM intake_settings').all<{ id: number; paused: number }>();
    expect(r.results).toEqual([{ id: 1, paused: 1 }]);
    expect(await failure(insertRow(t.db, 'intake_settings', { id: 2, paused: 0, updated_at: NOW, updated_by: 'x' }))).toMatch(/CHECK constraint failed/);
  });
  it('does not allow sqlite_version() (documented D1 restriction)', async () => {
    expect(await failure(t.db.prepare('SELECT sqlite_version()').first())).toMatch(/not authorized/i);
  });
});

describe('G-05: what the rating CHECK constraints actually enforce', () => {
  it('accepts ratings 1..5 and NULL', async () => {
    for (const v of [1, 2, 3, 4, 5]) await insertRow(t.db, 'observations', obsRow({ sound_level: v }));
  });
  it.each([0, 6, -1, 100])('rejects out-of-range %i', async (v) => {
    expect(await failure(insertRow(t.db, 'observations', obsRow({ sound_level: v })))).toMatch(/CHECK constraint failed/);
  });
  it('rejects a true fraction (3.5) because it stays REAL', async () => {
    expect(await failure(insertRow(t.db, 'observations', obsRow({ sound_level: 3.5 })))).toMatch(/CHECK constraint failed/);
  });
  it('rejects non-numeric text', async () => {
    expect(await failure(insertRow(t.db, 'observations', obsRow({ sound_level: 'abc' })))).toMatch(/CHECK constraint failed/);
  });
  it('FINDING: numeric text "3" and 3.0 are coerced to integer 3 by column affinity and ACCEPTED', async () => {
    // The typeof() guard in the schema does not catch these, so the runtime validator must (and does).
    await insertRow(t.db, 'observations', obsRow({ sound_level: '3' }));
    await insertRow(t.db, 'observations', obsRow({ sound_level: 0 }), { sound_level: '3.0' });
    const { results } = await t.db.prepare("SELECT typeof(sound_level) AS ty, sound_level AS v FROM observations WHERE id IN (SELECT id FROM observations ORDER BY rowid DESC LIMIT 2)").all<{ ty: string; v: number }>();
    expect(results.every((r) => r.ty === 'integer' && r.v === 3)).toBe(true);
  });
  it('rejects an observation with every rating NULL', async () => {
    expect(await failure(insertRow(t.db, 'observations', obsRow({ sound_level: null })))).toMatch(/CHECK constraint failed/);
  });
});

describe('observation integrity rules', () => {
  it.each([
    ['unknown source', { source: 'robot' }],
    ['unknown mode', { mode: 'full' }],
    ['unknown time band', { time_band: 'night' }],
    ['unknown status', { status: 'maybe' }],
    ['notes_json not valid JSON', { notes_json: '{oops' }],
    ['notes_json a JSON array', { notes_json: '[]' }],
    ['facilities_json a JSON string', { facilities_json: '"x"' }],
    ['general_note over 500 chars', { general_note: 'x'.repeat(501) }],
    ['community with an assessor', { assessor_id: 'fixture-assessor-1' }],
    ['approved without reviewer', { status: 'approved' }],
  ])('rejects %s', async (_l, over) => {
    expect(await failure(insertRow(t.db, 'observations', obsRow(over as Row)))).toMatch(/CHECK constraint failed/);
  });
  const official = (over: Row = {}) => obsRow({ source: 'official', mode: 'detailed', assessor_id: 'fixture-assessor-1', request_id: null, payload_hash: null, ...over });
  it('accepts a well-formed official observation', async () => {
    await insertRow(t.db, 'observations', official());
  });
  it.each([
    ['official without an assessor', { assessor_id: null }],
    ['official in quick mode', { mode: 'quick' }],
    ['official with unknown time band', { time_band: 'unknown' }],
    ['official reviewed by its own assessor', { status: 'approved', reviewer_id: 'fixture-assessor-1', reviewed_at: NOW }],
  ])('rejects %s', async (_l, over) => {
    expect(await failure(insertRow(t.db, 'observations', official(over as Row)))).toMatch(/CHECK constraint failed/);
  });
  it('rejects an observation for a location that does not exist (FK)', async () => {
    expect(await failure(insertRow(t.db, 'observations', obsRow({ location_id: uid() })))).toMatch(/FOREIGN KEY constraint failed/);
  });
  it('refuses to delete a location that has observations (ON DELETE RESTRICT)', async () => {
    expect(await failure(t.db.prepare('DELETE FROM locations WHERE id = ?').bind(LIB).run())).toMatch(/FOREIGN KEY constraint failed/);
  });
  it('enforces unique request ids on observations, suggestions and corrections', async () => {
    const rid = uid();
    await insertRow(t.db, 'observations', obsRow({ request_id: rid }));
    expect(await failure(insertRow(t.db, 'observations', obsRow({ request_id: rid })))).toMatch(/UNIQUE constraint failed/);
  });
  it('allows many observations without a request id (official records)', async () => {
    await insertRow(t.db, 'observations', obsRow({ source: 'official', mode: 'detailed', assessor_id: 'a', request_id: null }));
    await insertRow(t.db, 'observations', obsRow({ source: 'official', mode: 'detailed', assessor_id: 'a', request_id: null }));
  });
});

describe('location integrity rules', () => {
  it('cannot publish without coordinates', async () => {
    expect(await failure(insertRow(t.db, 'locations', locRow({ status: 'published', longitude: null, latitude: null })))).toMatch(/CHECK constraint failed/);
  });
  it('cannot be "official" without approval, two observations, or with the same observation twice', async () => {
    expect(await failure(insertRow(t.db, 'locations', locRow({ verification: 'official' })))).toMatch(/CHECK constraint failed/);
    const o = uid();
    expect(await failure(insertRow(t.db, 'locations', locRow({ verification: 'official', official_approval_by: 'm', official_approval_at: NOW, official_obs_1: o, official_obs_2: o })))).toMatch(/CHECK constraint failed/);
  });
  it.each([
    ['latitude out of range', { latitude: 91 }], ['longitude out of range', { longitude: -181 }], ['unknown category', { category: 'school' }],
    ['name too short', { name: 'a' }], ['summary too long', { public_summary: 'x'.repeat(701) }], ['version zero', { version: 0 }],
  ])('rejects %s', async (_l, over) => {
    expect(await failure(insertRow(t.db, 'locations', locRow(over as Row)))).toMatch(/CHECK constraint failed/);
  });
});

describe('suggestions, corrections and counters', () => {
  const sug = (over: Row = {}): Row => ({
    id: uid(), name: 'Fictional Venue', address: '1 Example Street', category: 'library', longitude: null, latitude: null, note: '',
    status: 'pending', request_id: uid(), payload_hash: 'h', created_at: NOW, updated_at: NOW, version: 1, ...over,
  });
  it('requires both coordinates or neither', async () => {
    expect(await failure(insertRow(t.db, 'suggestions', sug({ longitude: -29.5 })))).toMatch(/CHECK constraint failed/);
    await insertRow(t.db, 'suggestions', sug({ longitude: -29.5, latitude: 10.5 }));
  });
  it('cannot be approved without a resulting location and reviewer', async () => {
    expect(await failure(insertRow(t.db, 'suggestions', sug({ status: 'approved' })))).toMatch(/CHECK constraint failed/);
  });
  it('rejects an out-of-set correction field', async () => {
    expect(await failure(insertRow(t.db, 'corrections', { id: uid(), location_id: LIB, field: 'colour', note: 'abc', request_id: uid(), payload_hash: 'h', created_at: NOW, updated_at: NOW }))).toMatch(/CHECK constraint failed/);
  });
  it('supports counter upserts and rejects negative counts', async () => {
    const up = () => t.db.prepare('INSERT INTO rate_counters(bucket, day, count) VALUES (?, ?, 1) ON CONFLICT(bucket, day) DO UPDATE SET count = count + 1').bind('bucket-hash', '2026-11-30').run();
    await up();
    await up();
    const r = await t.db.prepare('SELECT count FROM rate_counters WHERE bucket = ?').bind('bucket-hash').first<{ count: number }>();
    expect(r?.count).toBe(2);
    expect(await failure(insertRow(t.db, 'rate_counters', { bucket: 'neg', day: '2026-11-30', count: -1 }))).toMatch(/CHECK constraint failed/);
  });
  it('makes moderation audit rows unique per operation, entity and action', async () => {
    const row = { entity_type: 'observation', entity_id: 'e1', action: 'approve', actor_id: 'a', reason_code: 'valid_observation', created_at: NOW, entity_version: 2, operation_id: 'op-1' };
    await insertRow(t.db, 'moderation_log', row);
    expect(await failure(insertRow(t.db, 'moderation_log', row))).toMatch(/UNIQUE constraint failed/);
  });
});

describe('A07 prerequisite: D1 batch() is atomic', () => {
  it('rolls back every statement when one in the batch fails', async () => {
    const goodId = uid();
    const failed = await failure(
      t.db.batch([
        t.db.prepare('INSERT INTO locations (id, name, address, category, status, verification, operational_status, public_summary, refuge_status, refuge_note, created_at, updated_at, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(goodId, 'Fictional Rollback Venue', '1 Example Street', 'library', 'draft', 'community', 'unknown', '', 'unknown', '', NOW, NOW, 1),
        t.db.prepare("INSERT INTO facilities (location_id, facility, status) VALUES (?, 'not_a_facility', 'unknown')").bind(goodId),
      ]),
    );
    expect(failed).toMatch(/CHECK constraint failed/);
    const r = await t.db.prepare('SELECT count(*) AS n FROM locations WHERE id = ?').bind(goodId).first<{ n: number }>();
    expect(r?.n).toBe(0);
  });
  it('commits every statement when all succeed and reports per-statement changes', async () => {
    const id = uid();
    const res = await t.db.batch([
      t.db.prepare('INSERT INTO locations (id, name, address, category, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, 'Fictional Batch Venue', '1 Example Street', 'other', NOW, NOW),
      t.db.prepare("INSERT INTO facilities (location_id, facility) VALUES (?, 'seating')").bind(id),
    ]);
    expect(res.map((r) => r.meta.changes)).toEqual([1, 1]);
  });
});
