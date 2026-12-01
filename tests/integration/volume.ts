// Synthetic-volume support for the D1 cost tests and `npm run measure:d1` (review finding SM-005).
// Everything is generated INSIDE SQLite with recursive CTEs (no bound parameters: D1 allows only 100 per statement),
// is deterministic, uses obviously synthetic names, and runs against the ephemeral local emulator only.
import { windowStart } from '../../packages/shared/src/dates.ts';
import { WINDOW_DAYS } from '../../packages/shared/src/aggregation.ts';
import { loadProfileData, loadPublicSnapshot } from '../../packages/shared/src/db.ts';
import type { D1Like, D1Meta, D1StatementLike } from '../../packages/shared/src/db.ts';
import { buildPublicCards } from '../../packages/shared/src/aggregation.ts';
import { buildProfile } from '../../packages/shared/src/read-model.ts';

export interface VolumeShape {
  /** Published locations (the pilot cap is 250). */
  locations: number;
  /** Community observations per location, spread evenly over `years`. */
  communityPerLocation: number;
  /** Official locations (each with `officialPerLocation` assessed visits over the same years). */
  officialLocations: number;
  officialPerLocation: number;
  /** How far back history reaches. The summary window is one year of it. */
  years: number;
  /** The city-local "today" the data is generated relative to. */
  today: string;
}

const CATEGORY_SQL =
  "CASE i % 9 WHEN 0 THEN 'library' WHEN 1 THEN 'park_garden' WHEN 2 THEN 'museum_gallery' WHEN 3 THEN 'cafe_restaurant' WHEN 4 THEN 'shopping' WHEN 5 THEN 'community_centre' WHEN 6 THEN 'leisure' WHEN 7 THEN 'transport' ELSE 'other' END";
const BAND_SQL = "CASE s % 6 WHEN 0 THEN 'morning' WHEN 1 THEN 'midday' WHEN 2 THEN 'afternoon' WHEN 3 THEN 'evening' WHEN 4 THEN 'late' ELSE 'unknown' END";
const uuid = (kind: string, a: string, b: string) => `printf('%08x-0000-4000-${kind}-%012x', ${a}, ${b})`;

export function expectedRows(shape: VolumeShape): { community: number; official: number; total: number } {
  const community = shape.locations * shape.communityPerLocation;
  const official = shape.officialLocations * shape.officialPerLocation;
  return { community, official, total: community + official };
}

/** Inserts locations, then observations. Returns the number of observation rows inserted. */
export async function seedVolume(db: D1Database, shape: VolumeShape): Promise<number> {
  const ts = "'2026-01-01T00:00:00Z'";
  await db
    .prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${shape.locations})
       INSERT INTO locations (id, name, address, category, longitude, latitude, status, verification, operational_status, public_summary, refuge_status,
         official_approval_by, official_approval_at, official_obs_1, official_obs_2, created_at, updated_at)
       SELECT ${uuid('8000', 'i', 'i')}, 'Synthetic Place ' || i, i || ' Synthetic Street', ${CATEGORY_SQL}, -29.5, 10.5, 'published',
         CASE WHEN i <= ${shape.officialLocations} THEN 'official' ELSE 'community' END, 'open', '', 'unknown',
         CASE WHEN i <= ${shape.officialLocations} THEN 'synthetic-moderator' END, CASE WHEN i <= ${shape.officialLocations} THEN ${ts} END,
         CASE WHEN i <= ${shape.officialLocations} THEN ${uuid('9000', 'i', '1')} END, CASE WHEN i <= ${shape.officialLocations} THEN ${uuid('9000', 'i', '2')} END,
         ${ts}, ${ts}
       FROM n`,
    )
    .run();

  const span = shape.years * 365;
  // Community: ~1 in 10 is not approved and ~1 in 20 is an older framework version, as a real queue would have.
  await db
    .prepare(
      `WITH RECURSIVE n(k) AS (SELECT 0 UNION ALL SELECT k + 1 FROM n WHERE k < ${shape.locations * shape.communityPerLocation - 1}),
       q(i, s) AS (SELECT k / ${shape.communityPerLocation} + 1, k % ${shape.communityPerLocation} + 1 FROM n)
       INSERT INTO observations (id, location_id, source, framework_version, visit_date, time_band, sound_level, lighting_level, crowd_level, mode, status,
         reviewer_id, reviewed_at, created_at, updated_at)
       SELECT ${uuid('a000', 'i', 's')}, ${uuid('8000', 'i', 'i')}, 'community', CASE WHEN s % 20 = 0 THEN '0.9' ELSE '1.0' END,
         date('${shape.today}', '-' || ((s * ${span}) / ${shape.communityPerLocation}) || ' days'), ${BAND_SQL},
         1 + ((i + s) % 5), 1 + ((i * 3 + s) % 5), CASE WHEN s % 4 = 0 THEN NULL ELSE 1 + ((s * 3) % 5) END, 'quick',
         CASE WHEN s % 10 = 0 THEN 'pending' ELSE 'approved' END,
         CASE WHEN s % 10 = 0 THEN NULL ELSE 'synthetic-reviewer' END, CASE WHEN s % 10 = 0 THEN NULL ELSE ${ts} END, ${ts}, ${ts}
       FROM q`,
    )
    .run();

  if (shape.officialLocations > 0 && shape.officialPerLocation > 0) {
    await db
      .prepare(
        `WITH RECURSIVE n(k) AS (SELECT 0 UNION ALL SELECT k + 1 FROM n WHERE k < ${shape.officialLocations * shape.officialPerLocation - 1}),
         q(i, s) AS (SELECT k / ${shape.officialPerLocation} + 1, k % ${shape.officialPerLocation} + 1 FROM n)
         INSERT INTO observations (id, location_id, source, framework_version, visit_date, time_band, sound_level, lighting_level, crowd_level, mode, status,
           assessor_id, reviewer_id, reviewed_at, created_at, updated_at)
         SELECT ${uuid('9000', 'i', 's')}, ${uuid('8000', 'i', 'i')}, 'official', '1.0',
           date('${shape.today}', '-' || (((s - 1) * ${span}) / ${shape.officialPerLocation} + 10) || ' days'),
           CASE s % 5 WHEN 0 THEN 'morning' WHEN 1 THEN 'midday' WHEN 2 THEN 'afternoon' WHEN 3 THEN 'evening' ELSE 'late' END,
           1 + ((i + s) % 5), 1 + ((i + s * 2) % 5), 1 + ((s * 3) % 5), 'detailed', 'approved', 'synthetic-assessor', 'synthetic-reviewer', ${ts}, ${ts}, ${ts}
         FROM q`,
      )
      .run();
  }
  const row = await db.prepare('SELECT COUNT(*) AS n FROM observations').first<{ n: number }>();
  return row?.n ?? 0;
}

/**
 * Adds `perLocation` approved community observations per location dated between `fromDaysAgo` and `toDaysAgo`
 * (both older than the window for history). Used to prove list cost does not grow with old history.
 */
export async function seedHistory(db: D1Database, opts: { locations: number; perLocation: number; fromDaysAgo: number; toDaysAgo: number; today: string }): Promise<void> {
  const ts = "'2026-01-01T00:00:00Z'";
  const span = opts.toDaysAgo - opts.fromDaysAgo;
  await db
    .prepare(
      `WITH RECURSIVE n(k) AS (SELECT 0 UNION ALL SELECT k + 1 FROM n WHERE k < ${opts.locations * opts.perLocation - 1}),
       q(i, s) AS (SELECT k / ${opts.perLocation} + 1, k % ${opts.perLocation} + 1 FROM n)
       INSERT INTO observations (id, location_id, source, framework_version, visit_date, time_band, sound_level, lighting_level, crowd_level, mode, status,
         reviewer_id, reviewed_at, created_at, updated_at)
       SELECT ${uuid('b000', 'i', 's')}, ${uuid('8000', 'i', 'i')}, 'community', '1.0',
         date('${opts.today}', '-' || (${opts.fromDaysAgo} + (s * ${span}) / ${opts.perLocation}) || ' days'), ${BAND_SQL},
         1 + ((i + s) % 5), 1 + ((i * 3 + s) % 5), 1 + ((s * 3) % 5), 'quick', 'approved', 'synthetic-reviewer', ${ts}, ${ts}, ${ts}
       FROM q`,
    )
    .run();
}

/** Rows of approved current-framework history inside and outside the summary window, counted independently by SQL. */
export async function countWindow(db: D1Database, today: string): Promise<{ all: number; inWindow: number }> {
  const from = windowStart(today, WINDOW_DAYS);
  const r = await db
    .prepare(
      `SELECT COUNT(*) AS everything, SUM(CASE WHEN o.visit_date BETWEEN ? AND ? THEN 1 ELSE 0 END) AS inside
       FROM observations o JOIN locations l ON l.id = o.location_id
       WHERE l.status = 'published' AND o.status = 'approved' AND o.framework_version = '1.0'`,
    )
    .bind(from, today)
    .first<{ everything: number; inside: number }>();
  return { all: r?.everything ?? 0, inWindow: r?.inside ?? 0 };
}

export interface QueryCost {
  sql: string;
  params: unknown[];
  rowsRead: number;
  rowsWritten: number;
  /** Duration D1 reports for the statement, in milliseconds. */
  dbMs: number;
  rowsReturned: number;
  bytesReturned: number;
}

/** Wraps a D1 binding so every `all()` reports its cost; `first()` is run through `all()` so it is measured too. */
export function metered(db: D1Database): { db: D1Like; costs: QueryCost[]; reset: () => void } {
  const costs: QueryCost[] = [];
  const wrap = (sql: string, inner: D1PreparedStatement, params: unknown[] = []): D1StatementLike => ({
    bind: (...values: unknown[]) => wrap(sql, inner.bind(...(values as never[])), values),
    async all<T>() {
      const r = await inner.all<T>();
      const meta = (r.meta ?? {}) as D1Meta;
      costs.push({
        sql,
        params,
        rowsRead: meta.rows_read ?? 0,
        rowsWritten: meta.rows_written ?? 0,
        dbMs: meta.duration ?? 0,
        rowsReturned: r.results.length,
        bytesReturned: JSON.stringify(r.results).length,
      });
      return { results: r.results, meta };
    },
    async first<T>() {
      const r = await this.all<T>();
      return r.results[0] ?? null;
    },
  });
  return { db: { prepare: (sql: string) => wrap(sql, db.prepare(sql)) }, costs, reset: () => void (costs.length = 0) };
}

export const sum = (costs: readonly QueryCost[], key: 'rowsRead' | 'rowsReturned' | 'bytesReturned' | 'dbMs'): number => costs.reduce((a, c) => a + c[key], 0);

/** The list-page observation query as it was BEFORE the fix (all history), kept only to measure the improvement. */
export const LEGACY_OBSERVATIONS_SQL = `SELECT o.id, o.location_id, o.source, o.framework_version, o.status, o.visit_date, o.time_band, o.sound_level, o.sound_predictability, o.lighting_level, o.lighting_quality, o.crowd_level, o.smell, o.visual_stimulation, o.exit_refuge
  FROM observations o JOIN locations l ON l.id = o.location_id
  WHERE l.status = 'published' AND o.status = 'approved' AND o.framework_version = ?`;

// ---------------------------------------------------------------------------------------------------------------
// Measurements
// ---------------------------------------------------------------------------------------------------------------

export interface PathCost {
  rowsRead: number;
  rowsReturned: number;
  bytes: number;
  dbMs: number;
  /** JavaScript time to aggregate the rows into cards (buildPublicCards) or a profile, in milliseconds. */
  processMs: number;
  queries: number;
}

const round = (n: number): number => Math.round(n * 10) / 10;

function summarise(costs: readonly QueryCost[], processMs: number): PathCost {
  return {
    rowsRead: sum(costs, 'rowsRead'),
    rowsReturned: sum(costs, 'rowsReturned'),
    bytes: sum(costs, 'bytesReturned'),
    dbMs: round(sum(costs, 'dbMs')),
    processMs: round(processMs),
    queries: costs.length,
  };
}

const LEGACY_LOCATIONS_SQL =
  "SELECT l.id, l.name, l.address, l.category, l.longitude, l.latitude, l.status, l.verification, l.operational_status, l.refuge_status, l.official_approval_at FROM locations l WHERE l.status = 'published' ORDER BY l.name, l.id LIMIT ?";
const FACILITIES_SQL = "SELECT f.location_id, f.facility, f.status FROM facilities f JOIN locations l ON l.id = f.location_id WHERE l.status = 'published'";

/** The list read exactly as the application does it now (windowed). */
export async function measureListNow(db: D1Database, today: string): Promise<PathCost> {
  const m = metered(db);
  const snap = await loadPublicSnapshot(m.db, today);
  const t0 = performance.now();
  buildPublicCards(snap.locations, snap.facilities, snap.observations, today);
  return summarise(m.costs, performance.now() - t0);
}

/** The list read as it was before SM-005 (every approved current-framework observation, all history). */
export async function measureListLegacy(db: D1Database, today: string): Promise<PathCost> {
  const m = metered(db);
  const locations = (await m.db.prepare(LEGACY_LOCATIONS_SQL).bind(250).all()).results as never[];
  const facilities = (await m.db.prepare(FACILITIES_SQL).all()).results as never[];
  const rows = (await m.db.prepare(LEGACY_OBSERVATIONS_SQL).bind('1.0').all<Record<string, unknown>>()).results;
  const observations = rows.map((r) => ({
    id: r['id'] as string, location_id: r['location_id'] as string, source: r['source'] as 'community' | 'official', framework_version: r['framework_version'] as string,
    status: 'approved' as const, visit_date: r['visit_date'] as string, time_band: r['time_band'] as 'morning',
    ratings: { sound_level: r['sound_level'], sound_predictability: r['sound_predictability'], lighting_level: r['lighting_level'], lighting_quality: r['lighting_quality'], crowd_level: r['crowd_level'], smell: r['smell'], visual_stimulation: r['visual_stimulation'], exit_refuge: r['exit_refuge'] } as never,
  }));
  const t0 = performance.now();
  buildPublicCards(locations, facilities, observations, today);
  return summarise(m.costs, performance.now() - t0);
}

/** One profile page read (`first official location` by default). */
export async function measureProfile(db: D1Database, id: string, today: string): Promise<PathCost> {
  const m = metered(db);
  const data = await loadProfileData(m.db, id, today);
  const t0 = performance.now();
  if (data) buildProfile(data, today);
  return summarise(m.costs, performance.now() - t0);
}

/** EXPLAIN QUERY PLAN lines for the observation query the list read actually runs. */
export async function listObservationPlan(db: D1Database, today: string): Promise<string[]> {
  const m = metered(db);
  await loadPublicSnapshot(m.db, today);
  const q = m.costs.find((c) => /FROM locations l CROSS JOIN observations o/.test(c.sql));
  if (!q) throw new Error('the list read no longer runs the expected observation query');
  const plan = await db.prepare(`EXPLAIN QUERY PLAN ${q.sql}`).bind(...(q.params as never[])).all<{ detail: string }>();
  return plan.results.map((r) => r.detail);
}
