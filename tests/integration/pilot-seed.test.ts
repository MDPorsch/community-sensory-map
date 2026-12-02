// The real pilot places against the real schema: what the staging database holds after `seed`, what `reseed` replaces and what
// it refuses to touch, and what a profile reads back (the venue's own page, never a rating).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPublicCardsFromGroups } from '../../packages/shared/src/aggregation.ts';
import { loadProfileData, loadPublicGroups } from '../../packages/shared/src/db.ts';
import { buildProfile } from '../../packages/shared/src/read-model.ts';
import { fictionalFixtures, fictionalSeedSql, pilotReseedSql, pilotSeedSql, RESEED_GUARD_SQL, reseedBlockers } from '../../scripts/lib/staging-seed.ts';
import { PILOT_CHECKED_ON, PILOT_PLACES, pilotFixtures } from '../../scripts/lib/pilot-places.ts';
import { applyMigrations, failure, insertRow, openTestDb, splitStatements } from './harness.ts';
import type { TestDb } from './harness.ts';

const BOUNDS = [-1.69, 54.935, -1.55, 55.015] as const;
const TODAY = new Date().toISOString().slice(0, 10);

async function run(t: TestDb, sql: string): Promise<void> {
  const statements = splitStatements(sql);
  for (let i = 0; i < statements.length; i += 40) await t.db.batch(statements.slice(i, i + 40).map((s) => t.db.prepare(s)));
}
const n = async (t: TestDb, sql: string): Promise<number> => Number((await t.db.prepare(sql).first<{ n: number }>())?.n);
const guard = async (t: TestDb) => reseedBlockers((await t.db.prepare(RESEED_GUARD_SQL).first<Record<string, unknown>>()) ?? undefined);

let pilot: TestDb;
let rehearsal: TestDb;
beforeAll(async () => {
  pilot = await openTestDb();
  await applyMigrations(pilot.db);
  await run(pilot, pilotSeedSql(BOUNDS, TODAY));
  rehearsal = await openTestDb();
  await applyMigrations(rehearsal.db);
  await run(rehearsal, fictionalSeedSql(BOUNDS, TODAY));
}, 180_000);
afterAll(async () => {
  await pilot.dispose();
  await rehearsal.dispose();
});

describe('the venue-source columns (migration 0002)', () => {
  const base = { ...pilotFixtures('2026-12-01').locations[0] } as Record<string, string | number | null>;
  let seq = 0;
  const row = (over: Record<string, string | number | null>) => ({ ...base, id: `99999999-0000-4000-8000-${(++seq).toString(16).padStart(12, '0')}`, ...over });
  it('accept an https address with a real date, or nothing, and refuse anything else', async () => {
    try {
      await insertRow(pilot.db, 'locations', row({ venue_url: 'https://example.org/visit?x=1', venue_checked_on: '2026-12-01' }));
      await insertRow(pilot.db, 'locations', row({ venue_url: null, venue_checked_on: null }));
      await insertRow(pilot.db, 'locations', row({ venue_url: 'https://example.org/visit', venue_checked_on: null })); // a link we could not read
      for (const bad of ['http://example.org', 'javascript:alert(1)', 'https://exa mple.org', 'https://example.org/"x', 'https://example.org/<x>', "https://example.org/'x", `https://example.org/${'a'.repeat(300)}`]) {
        expect(await failure(insertRow(pilot.db, 'locations', row({ venue_url: bad }))), bad).toMatch(/CHECK constraint failed/);
      }
      // An impossible date makes date() NULL, and a CHECK that is NULL passes: the migration compares with IS so it cannot slip through.
      for (const bad of ['2026-13-01', '2026-02-30', '2026-2-1', 'yesterday', '2026-12-01T10:00:00Z', 'abcdefghij']) {
        expect(await failure(insertRow(pilot.db, 'locations', row({ venue_checked_on: bad }))), bad).toMatch(/CHECK constraint failed/);
      }
    } finally {
      await pilot.db.prepare("DELETE FROM locations WHERE id LIKE '99999999-%'").run();
    }
  });
});

describe('the pilot seed against the real schema', () => {
  it('gives the fifteen real places as published community places inside the boundary, with nothing assessed', async () => {
    const g = await loadPublicGroups(pilot.db, TODAY);
    const cards = buildPublicCardsFromGroups(g.locations, g.facilities, g.groups);
    expect(cards).toHaveLength(15);
    expect(new Set(cards.map((c) => c.name))).toEqual(new Set(PILOT_PLACES.map((p) => p.name)));
    for (const c of cards) {
      expect(c.verification).toBe('community'); // none is marked officially verified
      expect(c.official.total_observations + c.community.total_observations).toBe(0); // no ratings, no visits, no reports
      expect(c.longitude).toBeGreaterThan(BOUNDS[0]);
      expect(c.longitude).toBeLessThan(BOUNDS[2]);
      expect(c.latitude).toBeGreaterThan(BOUNDS[1]);
      expect(c.latitude).toBeLessThan(BOUNDS[3]);
      expect(c.operational_status).toBe('unknown'); // no closure is invented, and "open" is not claimed either
    }
  });
  it('holds no observations, suggestions, corrections, audit history or staff identity, and leaves sharing paused', async () => {
    for (const table of ['observations', 'suggestions', 'corrections', 'moderation_log']) expect(await n(pilot, `SELECT COUNT(*) AS n FROM ${table}`), table).toBe(0);
    expect(await n(pilot, 'SELECT paused AS n FROM intake_settings WHERE id = 1')).toBe(1);
    expect(await n(pilot, "SELECT COUNT(*) AS n FROM locations WHERE verification <> 'community' OR official_approval_by IS NOT NULL OR official_obs_1 IS NOT NULL")).toBe(0);
  });
  it('gives every place nine facility rows, confirmed only where the venue said so, each with its date', async () => {
    expect(await n(pilot, 'SELECT COUNT(*) AS n FROM facilities')).toBe(15 * 9);
    expect(await n(pilot, "SELECT COUNT(*) AS n FROM facilities WHERE status <> 'unknown' AND (verified_on IS NULL OR source_note IS NULL)")).toBe(0);
    expect(await n(pilot, "SELECT COUNT(*) AS n FROM facilities WHERE status = 'unknown' AND (verified_on IS NOT NULL OR source_note IS NOT NULL)")).toBe(0);
    expect(await n(pilot, `SELECT COUNT(*) AS n FROM facilities WHERE verified_on IS NOT NULL AND verified_on <> '${PILOT_CHECKED_ON}'`)).toBe(0);
  });
  it('reads back as a profile with the venue link and the day it was read, and no ratings', async () => {
    const g = await loadPublicGroups(pilot.db, TODAY);
    const baltic = g.locations.find((l) => l.name.startsWith('Baltic'))!;
    const p = buildProfile((await loadProfileData(pilot.db, baltic.id, TODAY))!, TODAY)!;
    expect(p.venue_source).toEqual({ url: 'https://baltic.art/plan-your-visit/supporting-your-access-needs/', checked_on: PILOT_CHECKED_ON });
    expect(p.refuge_status).toBe('present');
    expect(p.community.total_observations + p.official.total_observations).toBe(0);
    // A venue whose page could not be read keeps the link but claims no date.
    const life = g.locations.find((l) => l.name === 'Life Science Centre')!;
    const q = buildProfile((await loadProfileData(pilot.db, life.id, TODAY))!, TODAY)!;
    expect(q.venue_source).toEqual({ url: 'https://www.life.org.uk/visit/accessibility/', checked_on: null });
    // And Saltwell Park, whose council page was unreadable, has no link at all.
    const salt = g.locations.find((l) => l.name === 'Saltwell Park')!;
    expect((buildProfile((await loadProfileData(pilot.db, salt.id, TODAY))!, TODAY)!).venue_source).toBeNull();
  });
});

describe('re-seeding', () => {
  it('may replace the made-up places while no visitor or staff work exists', async () => {
    expect(await guard(rehearsal)).toEqual([]);
    await run(rehearsal, pilotReseedSql(BOUNDS, TODAY));
    const g = await loadPublicGroups(rehearsal.db, TODAY);
    const cards = buildPublicCardsFromGroups(g.locations, g.facilities, g.groups);
    expect(cards.map((c) => c.name).sort()).toEqual(PILOT_PLACES.map((p) => p.name).sort());
    expect(cards.some((c) => /Fictional/.test(c.name))).toBe(false); // no made-up place or evidence remains beside the real ones
    for (const table of ['observations', 'suggestions', 'corrections']) expect(await n(rehearsal, `SELECT COUNT(*) AS n FROM ${table}`), table).toBe(0);
    expect(await n(rehearsal, 'SELECT paused AS n FROM intake_settings WHERE id = 1')).toBe(1);
    expect(await guard(rehearsal)).toEqual([]); // and it can be repeated
  });
  it('refuses once a visitor has sent anything, staff have acted, or a place was made by hand', async () => {
    const t = await openTestDb();
    try {
      await applyMigrations(t.db);
      await run(t, fictionalSeedSql(BOUNDS, TODAY));
      expect(await guard(t)).toEqual([]);
      const suggestion = { ...fictionalFixtures(BOUNDS).suggestions[0] } as Record<string, string | number | null>;
      await insertRow(t.db, 'suggestions', { ...suggestion, id: '99999999-0000-4000-8000-000000000001', request_id: 'visitor-request-1' });
      expect(await guard(t)).toEqual(['there are visitor suggestions']);
      await t.db.prepare("DELETE FROM suggestions WHERE request_id = 'visitor-request-1'").run();
      const loc = { ...fictionalFixtures(BOUNDS).locations[0] } as Record<string, string | number | null>;
      await insertRow(t.db, 'locations', { ...loc, id: '99999999-0000-4000-8000-000000000002', name: 'Made in the team area' });
      expect(await guard(t)).toEqual(['there are places that neither seed wrote']);
      expect(reseedBlockers(undefined)).toEqual(['the database could not be read']);
    } finally {
      await t.dispose();
    }
  });
});
