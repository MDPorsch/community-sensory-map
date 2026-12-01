// Covers: G-26 (Worker CPU on a cold request). The list read model is now counted INSIDE the database
// (loadPublicGroups) instead of looping over every observation in the Worker. This proves the two paths give EXACTLY the
// same cards, card for card and field for field, on the fictional fixtures (pending, rejected, withdrawn, old framework,
// outside the window, partial ratings, every time of day) and on synthetic volume; that the query still reads the same
// rows through the same index; and that the Worker now receives a small fraction of the rows.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPublicCards, buildPublicCardsFromGroups } from '../../packages/shared/src/aggregation.ts';
import { loadPublicGroups, loadPublicSnapshot } from '../../packages/shared/src/db.ts';
import { toListCard } from '../../packages/shared/src/list-model.ts';
import { buildFixtures, fixtureInserts, TEST_TODAY } from '../fixtures/index.ts';
import { applyMigrations, openTestDb } from './harness.ts';
import type { TestDb } from './harness.ts';
import { expectedRows, listObservationPlan, metered, seedVolume } from './volume.ts';
import type { VolumeShape } from './volume.ts';

const TODAY = '2026-11-30';
let fixtures: TestDb;
let volume: TestDb;
const SHAPE: VolumeShape = { locations: 250, communityPerLocation: 120, officialLocations: 15, officialPerLocation: 6, years: 3, today: TODAY };

beforeAll(async () => {
  fixtures = await openTestDb();
  await applyMigrations(fixtures.db);
  const fx = buildFixtures();
  await fixtures.db.batch(fixtureInserts(fx).map((i) => fixtures.db.prepare(i.sql).bind(...i.params)));
  volume = await openTestDb();
  await applyMigrations(volume.db);
  await seedVolume(volume.db, SHAPE);
}, 180_000);
afterAll(async () => {
  await Promise.all([fixtures?.dispose(), volume?.dispose()]);
});

async function both(t: TestDb, today: string) {
  const snap = await loadPublicSnapshot(t.db, today);
  const grouped = await loadPublicGroups(t.db, today);
  return { rows: buildPublicCards(snap.locations, snap.facilities, snap.observations, today), counted: buildPublicCardsFromGroups(grouped.locations, grouped.facilities, grouped.groups), grouped };
}

describe('the database-side count gives the same cards as counting every observation', () => {
  it('on the fixtures: every place, every field', async () => {
    const { rows, counted } = await both(fixtures, TEST_TODAY);
    expect(rows.length).toBeGreaterThanOrEqual(9);
    expect(counted).toEqual(rows);
    expect(counted.some((c) => c.official.total_observations > 0)).toBe(true);
    expect(counted.some((c) => c.community.total_observations > 0)).toBe(true);
    expect(counted.some((c) => c.community.total_observations === 0 && c.official.total_observations === 0)).toBe(true); // a place with no evidence stays empty, not invented
  });
  it('on the fixtures, on other days (the window moves: evidence ages out the same way in both)', async () => {
    for (const day of ['2026-06-01', '2027-03-15', '2027-12-31', '2025-01-01']) {
      const { rows, counted } = await both(fixtures, day);
      expect(counted, day).toEqual(rows);
    }
  });
  it('the list payload (what visitors actually receive) is byte-identical', async () => {
    const { rows, counted } = await both(fixtures, TEST_TODAY);
    expect(JSON.stringify(counted.map(toListCard))).toBe(JSON.stringify(rows.map(toListCard)));
  });
  it('at the 250-place ceiling with three years of history', async () => {
    const { rows, counted, grouped } = await both(volume, TODAY);
    expect(rows).toHaveLength(250);
    expect(counted).toEqual(rows);
    expect(JSON.stringify(counted.map(toListCard))).toBe(JSON.stringify(rows.map(toListCard)));
    expect(grouped.groups.length).toBeLessThan(250 * 2 * 6);
  });
});

describe('what it costs', () => {
  it('reads the same rows through the same index, and returns a small fraction of them to the Worker', async () => {
    const before = metered(volume.db);
    await loadPublicSnapshot(before.db, TODAY);
    const after = metered(volume.db);
    await loadPublicGroups(after.db, TODAY);
    const obsBefore = before.costs.find((c) => c.sql.includes('FROM locations l CROSS JOIN observations o') && !c.sql.includes('GROUP BY'));
    const obsAfter = after.costs.find((c) => c.sql.includes('GROUP BY'));
    expect(obsBefore && obsAfter).toBeTruthy();
    // The database still reads the rows in the window, and its grouping step re-reads them once: about twice the rows read
    // (measured 19,310 against 10,280). Rows read is what the free tier meters (5,000,000 a day), so this trade is pinned here and
    // reported to the owner (docs/plan/GAP_LOG.md G-26): the Worker CPU saved is the harder limit (10 ms per request).
    expect(obsAfter!.rowsRead).toBeLessThanOrEqual(obsBefore!.rowsRead * 2);
    // ... but the Worker no longer receives them.
    expect(obsAfter!.rowsReturned).toBeLessThan(obsBefore!.rowsReturned / 5); // measured 1,530 against 9,030 (and flat as history grows)
    expect(obsBefore!.rowsReturned).toBeGreaterThan(expectedRows(SHAPE).total / 10);
  });
  it('the grouped read is still driven by the observations index (no scan of all history)', async () => {
    const plan = await listObservationPlan(volume.db, TODAY);
    expect(plan.join(' ')).toMatch(/obs_read/);
  });
});
