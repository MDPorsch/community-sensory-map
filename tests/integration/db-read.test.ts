// Covers: A10 (public read layer exposes no private fields), A02 (draft/archived/unknown => null, no IDOR),
//         D03/D08 (SQL path equals the pure path), O02 prerequisite (bounded, explicit-column queries).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPublicCards, WINDOW_DAYS } from '../../packages/shared/src/aggregation.ts';
import { isInWindow } from '../../packages/shared/src/dates.ts';
import { loadProfileData, loadPublicSnapshot, MAX_PUBLISHED_LOCATIONS } from '../../packages/shared/src/db.ts';
import { buildProfile } from '../../packages/shared/src/read-model.ts';
import { buildFixtures, fixtureInserts, PRIVATE_MARKERS, TEST_TODAY } from '../fixtures/index.ts';
import { toDomain, profileDataFor } from '../fixtures/domain.ts';
import { applyMigrations, openTestDb } from './harness.ts';
import type { TestDb } from './harness.ts';

let t: TestDb;
const fx = buildFixtures();

beforeAll(async () => {
  t = await openTestDb();
  await applyMigrations(t.db);
  await t.db.batch(fixtureInserts(fx).map((i) => t.db.prepare(i.sql).bind(...i.params)));
});
afterAll(async () => {
  await t.dispose();
});

describe('public snapshot', () => {
  it('returns only published locations (draft and archived never appear)', async () => {
    const s = await loadPublicSnapshot(t.db, TEST_TODAY);
    expect(s.locations).toHaveLength(9);
    const ids = s.locations.map((l) => l.id);
    expect(ids).not.toContain(fx.names['draft']);
    expect(ids).not.toContain(fx.names['archived']);
    expect(s.locations.every((l) => l.status === 'published')).toBe(true);
  });
  it('returns only approved, current-framework observations of published locations INSIDE the 365-day window (SM-005)', async () => {
    const s = await loadPublicSnapshot(t.db, TEST_TODAY);
    expect(s.observations.every((o) => o.status === 'approved' && o.framework_version === '1.0')).toBe(true);
    const archivedObs = s.observations.filter((o) => o.location_id === fx.names['archived']);
    expect(archivedObs).toHaveLength(0);
    const eligible = fx.observations.filter((o) => o['status'] === 'approved' && o['framework_version'] === '1.0' && o['location_id'] !== fx.names['archived']);
    const inWindow = eligible.filter((o) => isInWindow(o['visit_date'] as string, TEST_TODAY, WINDOW_DAYS));
    expect(eligible.length).toBeGreaterThan(inWindow.length); // the fixtures really contain older history (e.g. the stale official park)
    expect(s.observations).toHaveLength(inWindow.length);
    expect(s.observations.every((o) => isInWindow(o.visit_date, TEST_TODAY, WINDOW_DAYS))).toBe(true);
  });
  it('never carries private columns or private text', async () => {
    const s = await loadPublicSnapshot(t.db, TEST_TODAY);
    const json = JSON.stringify(s);
    for (const marker of Object.values(PRIVATE_MARKERS)) expect(json).not.toContain(marker);
    for (const key of ['notes_json', 'facilities_json', 'general_note', 'assessor_id', 'reviewer_id', 'request_id', 'payload_hash', 'public_note', 'official_approval_by']) {
      expect(json).not.toContain(key);
    }
  });
  it('builds exactly the same cards as the pure in-memory path (SQL == domain)', async () => {
    const s = await loadPublicSnapshot(t.db, TEST_TODAY);
    const fromSql = buildPublicCards(s.locations, s.facilities, s.observations, TEST_TODAY);
    const d = toDomain(fx);
    const fromMemory = buildPublicCards(d.locations, d.facilities, d.observations.filter((o) => o.framework_version === '1.0'), TEST_TODAY);
    const norm = (cards: typeof fromSql) => JSON.stringify([...cards].sort((a, b) => (a.id < b.id ? -1 : 1)));
    expect(norm(fromSql)).toBe(norm(fromMemory));
  });
  it('is capped at the pilot maximum', () => {
    expect(MAX_PUBLISHED_LOCATIONS).toBe(250);
  });
});

describe('profile data', () => {
  it('returns null for draft, archived and unknown ids (no existence leak)', async () => {
    expect(await loadProfileData(t.db, fx.names['draft'] as string, TEST_TODAY)).toBeNull();
    expect(await loadProfileData(t.db, fx.names['archived'] as string, TEST_TODAY)).toBeNull();
    expect(await loadProfileData(t.db, crypto.randomUUID(), TEST_TODAY)).toBeNull();
    expect(await loadProfileData(t.db, "x'; DROP TABLE locations;--", TEST_TODAY)).toBeNull();
    const n = await t.db.prepare('SELECT count(*) AS n FROM locations').first<{ n: number }>();
    expect(n?.n).toBe(fx.locations.length); // the injection attempt did nothing
  });
  it('library profile from SQL equals the profile from the pure path and exposes only the approved public note', async () => {
    const data = await loadProfileData(t.db, fx.names['library'] as string, TEST_TODAY);
    expect(data).not.toBeNull();
    const fromSql = buildProfile(data!, TEST_TODAY)!;
    const fromMemory = buildProfile(profileDataFor(fx, 'library'), TEST_TODAY)!;
    expect(fromSql).toEqual(fromMemory);
    expect(fromSql.official_visits.map((v) => v.public_note)).toContain('Quiet reading room; busier near the entrance.');
    const json = JSON.stringify(fromSql);
    for (const marker of Object.values(PRIVATE_MARKERS)) expect(json).not.toContain(marker);
  });
  it('lists all nine facilities with maintained details', async () => {
    const data = await loadProfileData(t.db, fx.names['library'] as string, TEST_TODAY);
    expect(data!.facilityDetails).toHaveLength(9);
    expect(data!.facilityDetails.find((f) => f.facility === 'accessible_toilet')).toMatchObject({ status: 'present', verified_on: '2026-10-31' });
  });
});
