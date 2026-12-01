// Covers: SM-005 (the 365-day summary window is applied in the database query, official history is preserved
// separately, and the cost of a read is bounded by the window rather than by all history), A10 (no private columns),
// O02 prerequisite (bounded, index-driven queries). Synthetic data only; local emulator only.
// The numbers asserted here are budgets with headroom over what scripts/measure-d1.ts reports (docs/reports/P2-review-remediation.md).
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WINDOW_DAYS, buildPublicCards } from '../../packages/shared/src/aggregation.ts';
import { addDays, windowStart } from '../../packages/shared/src/dates.ts';
import { loadProfileData, loadPublicSnapshot, OFFICIAL_VISIT_DISPLAY_LIMIT } from '../../packages/shared/src/db.ts';
import type { ProfileData } from '../../packages/shared/src/db.ts';
import { CATEGORY_IDS } from '../../packages/shared/src/framework.ts';
import type { Ratings } from '../../packages/shared/src/framework.ts';
import { toListCard } from '../../packages/shared/src/list-model.ts';
import { buildProfile } from '../../packages/shared/src/read-model.ts';
import { applyMigrations, openTestDb } from './harness.ts';
import type { TestDb } from './harness.ts';
import { countWindow, expectedRows, listObservationPlan, measureListLegacy, measureListNow, measureProfile, metered, seedHistory, seedVolume } from './volume.ts';
import type { VolumeShape } from './volume.ts';

const TODAY = '2026-11-30';
const SHAPE: VolumeShape = { locations: 250, communityPerLocation: 120, officialLocations: 15, officialPerLocation: 6, years: 3, today: TODAY };
const FROM = windowStart(TODAY, WINDOW_DAYS);
const loc = (i: number) => `${i.toString(16).padStart(8, '0')}-0000-4000-8000-${i.toString(16).padStart(12, '0')}`;

let t: TestDb;
let totalRows = 0;
let inWindow = 0;

beforeAll(async () => {
  t = await openTestDb();
  await applyMigrations(t.db);
  totalRows = await seedVolume(t.db, SHAPE);
  inWindow = (await countWindow(t.db, TODAY)).inWindow;
}, 120_000);
afterAll(async () => {
  await t.dispose();
});

describe('SM-005: realistic synthetic volume (pilot cap: 250 places, 3 years of history)', () => {
  it('generated the intended volume, with history well beyond the window', () => {
    expect(totalRows).toBe(expectedRows(SHAPE).total);
    expect(totalRows).toBeGreaterThan(30_000);
    expect(inWindow).toBeGreaterThan(5_000);
    expect(inWindow).toBeLessThan(totalRows / 2); // most rows are older than the window
  });

  it('the list read returns exactly the observations inside the window and nothing older or in the future', async () => {
    const snap = await loadPublicSnapshot(t.db, TODAY);
    expect(snap.locations).toHaveLength(SHAPE.locations);
    expect(snap.observations).toHaveLength(inWindow);
    expect(snap.observations.every((o) => o.visit_date >= FROM && o.visit_date <= TODAY)).toBe(true);
    expect(snap.observations.every((o) => o.status === 'approved' && o.framework_version === '1.0')).toBe(true);
  });

  it('"last observed" stays all-time even though old rows are no longer read', async () => {
    const snap = await loadPublicSnapshot(t.db, TODAY);
    const cards = buildPublicCards(snap.locations, snap.facilities, snap.observations, TODAY);
    // Independent all-time answer from SQL, per place.
    const truth = (await t.db
      .prepare("SELECT location_id, MAX(visit_date) AS latest FROM observations WHERE status = 'approved' AND framework_version = '1.0' GROUP BY location_id")
      .all<{ location_id: string; latest: string }>()).results;
    const byId = new Map(cards.map((c) => [c.id, c.last_observed]));
    expect(truth).toHaveLength(SHAPE.locations);
    for (const row of truth) expect(byId.get(row.location_id), row.location_id).toBe(row.latest);
    // A place whose only recent visit is older than the window still reports it (not null).
    await t.db.prepare(`INSERT INTO locations (id, name, address, category, longitude, latitude, status, verification, created_at, updated_at) VALUES (?, 'Synthetic Old Place', '1 Old Street', 'other', -29.5, 10.5, 'published', 'community', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`).bind(loc(9001)).run();
    await t.db.prepare(`INSERT INTO observations (id, location_id, source, framework_version, visit_date, time_band, sound_level, mode, status, reviewer_id, reviewed_at, created_at, updated_at) VALUES ('old-only-1', ?, 'community', '1.0', '2024-02-02', 'midday', 3, 'quick', 'approved', 'r', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`).bind(loc(9001)).run();
    const again = await loadPublicSnapshot(t.db, TODAY);
    const old = buildPublicCards(again.locations, again.facilities, again.observations, TODAY).find((c) => c.id === loc(9001))!;
    expect(old.last_observed).toBe('2024-02-02');
    expect(old.community.total_observations).toBe(0); // out of the summary window...
    expect(old.official.total_observations).toBe(0);
    await t.db.prepare("DELETE FROM observations WHERE id = 'old-only-1'").run();
    await t.db.prepare('DELETE FROM locations WHERE id = ?').bind(loc(9001)).run();
  });

  it('PLAN: the observation query seeks the obs_read index by place, source and date range (no scan of observations)', async () => {
    const plan = await listObservationPlan(t.db, TODAY);
    const text = plan.join(' | ');
    expect(text).toMatch(/SEARCH l USING (COVERING )?INDEX locations_discovery \(status=\?\)/);
    expect(text).toMatch(/SEARCH o USING (COVERING )?INDEX obs_read \(location_id=\? AND status=\? AND source=\? AND framework_version=\? AND visit_date>\? AND visit_date<\?\)/);
    expect(text).not.toMatch(/SCAN o\b|SCAN observations/);
    expect(text).not.toMatch(/obs_queue/);
  });

  it('COST: rows read are proportional to the window, and several times lower than reading all history', async () => {
    const now = await measureListNow(t.db, TODAY);
    const legacy = await measureListLegacy(t.db, TODAY);
    // About one row read per row returned plus a handful per place (measured: ~1.25 per in-window row).
    expect(now.rowsRead).toBeLessThanOrEqual(inWindow * 1.5 + SHAPE.locations * 6);
    expect(now.rowsReturned).toBeLessThanOrEqual(inWindow + SHAPE.locations * 3);
    expect(legacy.rowsRead / now.rowsRead).toBeGreaterThan(3);
    expect(legacy.bytes / now.bytes).toBeGreaterThan(2);
    expect(now.queries).toBe(3); // locations, facilities, observations: still no N+1
  });

  it('COST IS INDEPENDENT OF OLD HISTORY: doubling the history changes the windowed read by almost nothing', async () => {
    const before = await measureListNow(t.db, TODAY);
    const legacyBefore = await measureListLegacy(t.db, TODAY);
    await seedHistory(t.db, { locations: SHAPE.locations, perLocation: 120, fromDaysAgo: 1200, toDaysAgo: 2900, today: TODAY });
    const after = await measureListNow(t.db, TODAY);
    const legacyAfter = await measureListLegacy(t.db, TODAY);
    expect(after.rowsRead).toBeLessThanOrEqual(before.rowsRead * 1.02);
    expect(after.rowsReturned).toBe(before.rowsReturned);
    expect(legacyAfter.rowsRead).toBeGreaterThan(legacyBefore.rowsRead * 1.4); // the old query paid for every added year
    const snap = await loadPublicSnapshot(t.db, TODAY);
    expect(snap.observations).toHaveLength(inWindow);
  }, 120_000);

  it('PROCESSING: aggregating the windowed rows stays far below the all-history cost', async () => {
    const now = await measureListNow(t.db, TODAY);
    const legacy = await measureListLegacy(t.db, TODAY);
    expect(now.processMs).toBeLessThan(legacy.processMs);
    expect(now.rowsReturned).toBeLessThan(legacy.rowsReturned / 3);
  });
});

describe('the lightweight list payload at the pilot ceiling (250 places, 30,090 observations)', () => {
  it('stays inside the list payload budget: well under 100 KB transferred, about half a kilobyte a place raw', async () => {
    const snap = await loadPublicSnapshot(t.db, TODAY);
    const cards = buildPublicCards(snap.locations, snap.facilities, snap.observations, TODAY);
    expect(cards).toHaveLength(SHAPE.locations);
    const body = JSON.stringify({ data: { locations: cards.map(toListCard) } });
    const raw = body.length;
    const gz = gzipSync(body).length;
    const full = JSON.stringify({ data: { locations: cards } }).length;
    expect(gz).toBeLessThan(100 * 1024); // AR-24 / T-O04: the transferred list payload
    expect(raw / SHAPE.locations).toBeLessThan(1200);
    expect(raw).toBeLessThan(full / 4); // against the previous full-card list model
    process.stdout.write(`list payload at 250 places: ${raw} B raw (${Math.round(raw / SHAPE.locations)} B a place), ${gz} B gzip; the previous model was ${full} B raw\n`);
  });
});

describe('SM-005: official history is preserved separately from the current window', () => {
  const id = loc(1); // an official place with a long history
  beforeAll(async () => {
    // 40 official visits across 8 years, then point the qualifying pair at the two OLDEST visits.
    await t.db
      .prepare(
        `WITH RECURSIVE n(s) AS (SELECT 100 UNION ALL SELECT s + 1 FROM n WHERE s < 139)
         INSERT INTO observations (id, location_id, source, framework_version, visit_date, time_band, sound_level, lighting_level, crowd_level, mode, status, assessor_id, reviewer_id, reviewed_at, public_note, created_at, updated_at)
         SELECT printf('%08x-0000-4000-9000-%012x', 1, s), ?, 'official', '1.0', date('${TODAY}', '-' || (20 + (s - 100) * 72) || ' days'),
           CASE s % 5 WHEN 0 THEN 'morning' WHEN 1 THEN 'midday' WHEN 2 THEN 'afternoon' WHEN 3 THEN 'evening' ELSE 'late' END,
           1 + (s % 5), 1 + ((s * 2) % 5), 1 + ((s * 3) % 5), 'detailed', 'approved', 'a', 'r', '2026-01-01T00:00:00Z', 'Visit ' || s, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'
         FROM n`,
      )
      .bind(id)
      .run();
    const oldest = (await t.db.prepare("SELECT id FROM observations WHERE location_id = ? AND source = 'official' ORDER BY visit_date ASC LIMIT 2").bind(id).all<{ id: string }>()).results;
    await t.db.prepare('UPDATE locations SET official_obs_1 = ?, official_obs_2 = ? WHERE id = ?').bind(oldest[0]!.id, oldest[1]!.id, id).run();
  }, 120_000);

  it('shows the newest visits plus the two qualifying visits however old, and counts all of them', async () => {
    const data = (await loadProfileData(t.db, id, TODAY)) as ProfileData;
    expect(data.officialVisitsTotal).toBe(46); // 6 seeded + 40 added
    expect(data.officialVisits).toHaveLength(OFFICIAL_VISIT_DISPLAY_LIMIT + 2);
    const dates = data.officialVisits.map((v) => v.visit_date);
    expect(dates.slice().sort().at(0)! < addDays(TODAY, -WINDOW_DAYS)).toBe(true); // history older than the window is present
    const profile = buildProfile(data, TODAY)!;
    expect(profile.official_visits_total).toBe(46);
    expect(profile.official_visits).toHaveLength(OFFICIAL_VISIT_DISPLAY_LIMIT + 2);
    expect(profile.official_visits.filter((v) => v.qualifying)).toHaveLength(2);
    expect(profile.official_visits.filter((v) => v.historical).length).toBeGreaterThan(5);
    expect(profile.official_visits.every((v) => v.historical === (v.visit_date < FROM))).toBe(true);
  });

  it('review-due follows the newest official visit of ANY age, not the window', async () => {
    const data = (await loadProfileData(t.db, id, TODAY)) as ProfileData;
    expect(data.latestOfficialVisit).toBe(addDays(TODAY, -10)); // seeded visit s=1 is the newest
    expect(buildProfile(data, TODAY)!.review_due).toBe(false);
    // Pretend today is far in the future: every official visit is now older than a year, so review is due.
    const later = addDays(TODAY, 800);
    const dataLater = (await loadProfileData(t.db, id, later)) as ProfileData;
    expect(dataLater.officialVisits).toHaveLength(OFFICIAL_VISIT_DISPLAY_LIMIT + 2); // history is still shown
    expect(dataLater.observations).toHaveLength(0); // but nothing is current evidence any more
    const p = buildProfile(dataLater, later)!;
    expect(p.review_due).toBe(true);
    expect(p.review_due_reason).toBe('older_than_365_days');
    expect(p.official.total_observations).toBe(0);
  });

  it('is identical to the profile the old unbounded read would have produced (same page, fewer rows)', async () => {
    const bounded = buildProfile((await loadProfileData(t.db, id, TODAY)) as ProfileData, TODAY)!;
    // The old behaviour, reconstructed with plain unbounded SQL.
    const cols = CATEGORY_IDS.join(', ');
    type Row = { id: string; visit_date: string; time_band: string; framework_version: string; public_note: string; location_id: string; source: string; status: string } & Record<string, number | null>;
    const all = (await t.db.prepare(`SELECT id, location_id, source, framework_version, status, visit_date, time_band, public_note, ${cols} FROM observations WHERE location_id = ? AND status = 'approved' AND framework_version = '1.0'`).bind(id).all<Row>()).results;
    const ratings = (r: Row): Ratings => Object.fromEntries(CATEGORY_IDS.map((c) => [c, r[c]])) as Ratings;
    const base = (await loadProfileData(t.db, id, TODAY)) as ProfileData;
    const official = all.filter((r) => r.source === 'official');
    const legacyData: ProfileData = {
      ...base,
      observations: all.map((r) => ({ id: r.id, location_id: r.location_id, source: r.source as 'official', framework_version: r.framework_version, status: 'approved' as const, visit_date: r.visit_date, time_band: r.time_band as 'morning', ratings: ratings(r) })),
      officialVisits: official.map((r) => ({ id: r.id, visit_date: r.visit_date, time_band: r.time_band as 'morning', framework_version: r.framework_version, public_note: r.public_note, ratings: ratings(r) })),
      officialVisitsTotal: official.length,
      latestOfficialVisit: official.reduce((a, r) => (r.visit_date > a ? r.visit_date : a), ''),
    };
    const legacy = buildProfile(legacyData, TODAY)!;
    expect(JSON.stringify(bounded)).toBe(JSON.stringify(legacy));
  });

  it('COST: a profile read is small and independent of how much community history the place has', async () => {
    const cost = await measureProfile(t.db, id, TODAY);
    expect(cost.queries).toBeLessThanOrEqual(8);
    expect(cost.rowsRead).toBeLessThan(400);
    const community = await measureProfile(t.db, loc(200), TODAY); // a community place with ~120 observations over 3 years
    expect(community.rowsRead).toBeLessThan(400);
  });
});

describe('SM-005: the window boundary, exactly', () => {
  it('includes today and the window start, excludes the day before the start and the future', async () => {
    const b = await openTestDb();
    try {
      await applyMigrations(b.db);
      await b.db.prepare(`INSERT INTO locations (id, name, address, category, longitude, latitude, status, verification, created_at, updated_at) VALUES (?, 'Synthetic Boundary', '1 Edge Street', 'other', -29.5, 10.5, 'published', 'community', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`).bind(loc(1)).run();
      const days: [string, number][] = [['today', 0], ['start', -WINDOW_DAYS], ['before', -(WINDOW_DAYS + 1)], ['future', 1], ['yesterday', -1]];
      for (const [name, offset] of days) {
        await b.db
          .prepare(`INSERT INTO observations (id, location_id, source, framework_version, visit_date, time_band, sound_level, mode, status, reviewer_id, reviewed_at, created_at, updated_at) VALUES (?, ?, 'community', '1.0', ?, 'midday', 3, 'quick', 'approved', 'r', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`)
          .bind(name, loc(1), addDays(TODAY, offset))
          .run();
      }
      const snap = await loadPublicSnapshot(b.db, TODAY);
      expect(snap.observations.map((o) => o.id).sort()).toEqual(['start', 'today', 'yesterday']);
      const card = buildPublicCards(snap.locations, snap.facilities, snap.observations, TODAY)[0]!;
      expect(card.community.total_observations).toBe(3);
      expect(card.last_observed).toBe(addDays(TODAY, 1)); // all-time (the future-dated row is rejected by validation in real use)
      const profile = (await loadProfileData(b.db, loc(1), TODAY)) as ProfileData;
      expect(profile.observations.map((o) => o.id).sort()).toEqual(['start', 'today', 'yesterday']);
    } finally {
      await b.dispose();
    }
  });

  it('the metering wrapper really counts rows (so the cost assertions above are not vacuous)', async () => {
    const m = metered(t.db);
    await m.db.prepare("SELECT id FROM observations WHERE status = 'approved' LIMIT 50").all();
    expect(m.costs[0]!.rowsReturned).toBe(50);
    expect(m.costs[0]!.rowsRead).toBeGreaterThanOrEqual(50);
  });
});
