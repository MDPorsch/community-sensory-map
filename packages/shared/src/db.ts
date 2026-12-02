// Public read queries (spec 02 "Public reads and data flow"). Explicit column lists only - no SELECT * -
// and none of the private columns (notes_json, facilities_json, general_note, reviewer/assessor ids,
// request ids, hashes) are ever selected on public paths. All values are bound parameters.
import { WINDOW_DAYS } from './aggregation.ts';
import { windowStart } from './dates.ts';
import { CATEGORY_IDS, FRAMEWORK_VERSION } from './framework.ts';
import type { CategoryId, FacilityId, FacilityStatus, Ratings, RatingOrNull, Source, TimeBand } from './framework.ts';
import type { EligibleObservation, FacilityRow, LocationRow } from './aggregation.ts';

/** The subset of D1Database used here (structurally satisfied by the real binding; keeps shared free of Workers types). */
export interface D1Like {
  prepare(sql: string): D1StatementLike;
}
/** The cost figures D1 reports for a query (the real binding and the local emulator both provide them). */
export interface D1Meta {
  rows_read?: number;
  rows_written?: number;
  duration?: number;
}
export interface D1StatementLike {
  bind(...values: unknown[]): D1StatementLike;
  all<T = Record<string, unknown>>(): Promise<{ results: T[]; meta?: D1Meta }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}

/** Pilot cap (spec 02): never read or publish more than this many locations. */
export const MAX_PUBLISHED_LOCATIONS = 250;

/** Newest official visits shown on a profile. The two visits that qualified the place are always shown as well. */
export const OFFICIAL_VISIT_DISPLAY_LIMIT = 20;

const RATING_COLUMNS = CATEGORY_IDS.map((c) => `o.${c}`).join(', ');

/**
 * Review finding SM-005. The summary window (spec 03: 365 days, inclusive of today) is applied IN THE QUERY, not after
 * reading every historical row. `source IN (...)` is redundant for correctness (the schema allows only these two) but
 * lets SQLite seek the obs_read index (location_id, status, source, framework_version, visit_date, ...) as a range on
 * visit_date instead of reading every older entry; tests/integration/db-volume.test.ts pins the query plan.
 *
 * The list read also drives the join from `locations` (CROSS JOIN: SQLite keeps the written order). Left to itself the
 * planner starts from observations through obs_queue(status) and reads EVERY approved row before filtering, which
 * measured only 1.5x better than no window at all; driven from the at-most-250 published places it seeks obs_read once
 * per place and source and reads about one row per row returned (measured in docs/reports/P2-review-remediation.md).
 */
const IN_WINDOW =
  "o.status = 'approved' AND o.source IN ('official', 'community') AND o.framework_version = ? AND o.visit_date BETWEEN ? AND ?";

/**
 * The all-time latest approved visit per source, for "last observed" (spec 03: staleness is visit-based and must not
 * shrink when old evidence leaves the summary window). One index seek per source per place, never a scan.
 */
const LAST_VISIT_COLUMNS = `
  (SELECT MAX(x.visit_date) FROM observations x WHERE x.location_id = l.id AND x.status = 'approved' AND x.source = 'official' AND x.framework_version = ?) AS last_official_visit,
  (SELECT MAX(x.visit_date) FROM observations x WHERE x.location_id = l.id AND x.status = 'approved' AND x.source = 'community' AND x.framework_version = ?) AS last_community_visit`;

const BAND_ORDER_SQL =
  "CASE o.time_band WHEN 'morning' THEN 0 WHEN 'midday' THEN 1 WHEN 'afternoon' THEN 2 WHEN 'evening' THEN 3 WHEN 'late' THEN 4 ELSE 5 END";
const LOCATION_COLUMNS =
  'l.id, l.name, l.address, l.category, l.longitude, l.latitude, l.status, l.verification, l.operational_status, l.refuge_status, l.official_approval_at';

type ObsDbRow = {
  id: string;
  location_id: string;
  source: Source;
  framework_version: string;
  status: EligibleObservation['status'];
  visit_date: string;
  time_band: TimeBand;
} & Record<CategoryId, RatingOrNull>;

function toObservation(r: ObsDbRow): EligibleObservation {
  const ratings = {} as Ratings;
  for (const c of CATEGORY_IDS) ratings[c] = r[c];
  return {
    id: r.id,
    location_id: r.location_id,
    source: r.source,
    framework_version: r.framework_version,
    status: r.status,
    visit_date: r.visit_date,
    time_band: r.time_band,
    ratings,
  };
}

export interface PublicSnapshot {
  locations: LocationRow[];
  facilities: FacilityRow[];
  observations: EligibleObservation[];
}

/**
 * Everything needed for the list read model: published locations, their facilities, and the approved current-framework
 * observations INSIDE the summary window. `today` is the city-local date (injectable clock).
 */
export async function loadPublicSnapshot(db: D1Like, today: string): Promise<PublicSnapshot> {
  const from = windowStart(today, WINDOW_DAYS);
  const locations = (
    await db
      .prepare(
        `SELECT ${LOCATION_COLUMNS}, ${LAST_VISIT_COLUMNS} FROM locations l WHERE l.status = 'published' ORDER BY l.name, l.id LIMIT ?`,
      )
      .bind(FRAMEWORK_VERSION, FRAMEWORK_VERSION, MAX_PUBLISHED_LOCATIONS)
      .all<LocationRow>()
  ).results;
  const facilities = (
    await db
      .prepare(
        `SELECT f.location_id, f.facility, f.status FROM facilities f JOIN locations l ON l.id = f.location_id WHERE l.status = 'published'`,
      )
      .all<FacilityRow>()
  ).results;
  const observations = (
    await db
      .prepare(
        `SELECT o.id, o.location_id, o.source, o.framework_version, o.status, o.visit_date, o.time_band, ${RATING_COLUMNS}
         FROM locations l CROSS JOIN observations o ON o.location_id = l.id
         WHERE l.status = 'published' AND ${IN_WINDOW}`,
      )
      .bind(FRAMEWORK_VERSION, from, today)
      .all<ObsDbRow>()
  ).results.map(toObservation);
  return { locations, facilities, observations };
}

// ---------------------------------------------------------------------------------------------
// The list read model, aggregated INSIDE the database (G-26: Worker CPU on a cold request)
// ---------------------------------------------------------------------------------------------

/**
 * One row per (place, evidence source, time of day) holding only counts, instead of one row per observation. D1 does the
 * counting; the Worker merges a few hundred small rows instead of looping over ten to twenty thousand. The counts carry
 * everything the list needs (how many, the newest visit, how often each answer 1 to 5 was given per characteristic), so the
 * result is exactly what summing the individual observations would give (tests/integration/aggregate-sql.test.ts proves it,
 * card for card, on fixtures and on synthetic volume). Unknown answers are n minus the five counts.
 */
const GROUP_COLUMNS = CATEGORY_IDS.flatMap((c) => [1, 2, 3, 4, 5].map((r) => `COUNT(CASE WHEN o.${c} = ${r} THEN 1 END) AS ${c}_${r}`)).join(', ');

export interface EvidenceGroup {
  location_id: string;
  source: Source;
  time_band: TimeBand;
  /** Approved current-framework observations in the window, for this place, source and time of day. */
  n: number;
  /** Newest visit date among them. */
  max_date: string;
  /** For each characteristic, how many gave 1, 2, 3, 4 and 5 (index 0 is answer 1). */
  counts: Record<CategoryId, [number, number, number, number, number]>;
}

export interface PublicGroupSnapshot {
  locations: LocationRow[];
  facilities: FacilityRow[];
  groups: EvidenceGroup[];
}

type GroupDbRow = { location_id: string; source: Source; time_band: TimeBand; n: number; max_date: string } & Record<string, number>;

export async function loadPublicGroups(db: D1Like, today: string): Promise<PublicGroupSnapshot> {
  const from = windowStart(today, WINDOW_DAYS);
  const locations = (
    await db
      .prepare(`SELECT ${LOCATION_COLUMNS}, ${LAST_VISIT_COLUMNS} FROM locations l WHERE l.status = 'published' ORDER BY l.name, l.id LIMIT ?`)
      .bind(FRAMEWORK_VERSION, FRAMEWORK_VERSION, MAX_PUBLISHED_LOCATIONS)
      .all<LocationRow>()
  ).results;
  const facilities = (
    await db.prepare(`SELECT f.location_id, f.facility, f.status FROM facilities f JOIN locations l ON l.id = f.location_id WHERE l.status = 'published'`).all<FacilityRow>()
  ).results;
  const rows = (
    await db
      .prepare(
        `SELECT o.location_id, o.source, o.time_band, COUNT(*) AS n, MAX(o.visit_date) AS max_date, ${GROUP_COLUMNS}
         FROM locations l CROSS JOIN observations o ON o.location_id = l.id
         WHERE l.status = 'published' AND ${IN_WINDOW}
         GROUP BY o.location_id, o.source, o.time_band`,
      )
      .bind(FRAMEWORK_VERSION, from, today)
      .all<GroupDbRow>()
  ).results;
  const groups = rows.map((r): EvidenceGroup => {
    const counts = {} as EvidenceGroup['counts'];
    for (const c of CATEGORY_IDS) counts[c] = [r[`${c}_1`] as number, r[`${c}_2`] as number, r[`${c}_3`] as number, r[`${c}_4`] as number, r[`${c}_5`] as number];
    return { location_id: r.location_id, source: r.source, time_band: r.time_band, n: r.n, max_date: r.max_date, counts };
  });
  return { locations, facilities, groups };
}

export interface LocationExtras {
  public_summary: string;
  refuge_note: string;
  refuge_verified_on: string | null;
  updated_at: string;
  official_obs_1: string | null;
  official_obs_2: string | null;
  /** The venue's own page and the day its published information was read (both NULL when the place has none). */
  venue_url: string | null;
  venue_checked_on: string | null;
}

export interface FacilityDetailRow {
  facility: FacilityId;
  status: FacilityStatus;
  detail: string;
  verified_on: string | null;
}

export interface OfficialVisitRow {
  id: string;
  visit_date: string;
  time_band: TimeBand;
  framework_version: string;
  public_note: string;
  ratings: Ratings;
}

export interface ProfileData {
  location: LocationRow;
  extras: LocationExtras;
  facilities: FacilityRow[];
  facilityDetails: FacilityDetailRow[];
  /** Approved current-framework observations INSIDE the summary window only (current evidence). */
  observations: EligibleObservation[];
  /**
   * Official visits of ANY age that the profile shows: the newest OFFICIAL_VISIT_DISPLAY_LIMIT plus the two visits that
   * qualified the place. Historical visits are history, never current evidence, so they are read separately.
   */
  officialVisits: OfficialVisitRow[];
  /** Every approved current-framework official visit, counted (not read) so the page can say "showing 20 of N". */
  officialVisitsTotal: number;
  /** The newest official visit of any age: drives the "review due" banner. */
  latestOfficialVisit: string | null;
}

/** One PUBLISHED location (draft/archived/unknown => null, so callers answer 404 without revealing existence). */
export async function loadProfileData(db: D1Like, id: string, today: string): Promise<ProfileData | null> {
  const from = windowStart(today, WINDOW_DAYS);
  const location = await db
    .prepare(`SELECT ${LOCATION_COLUMNS}, ${LAST_VISIT_COLUMNS} FROM locations l WHERE l.id = ? AND l.status = 'published'`)
    .bind(FRAMEWORK_VERSION, FRAMEWORK_VERSION, id)
    .first<LocationRow>();
  if (!location) return null;

  const extras = await db
    .prepare(
      `SELECT l.public_summary, l.refuge_note, l.refuge_verified_on, l.updated_at, l.official_obs_1, l.official_obs_2, l.venue_url, l.venue_checked_on FROM locations l WHERE l.id = ?`,
    )
    .bind(id)
    .first<LocationExtras>();
  if (!extras) return null;

  const facilityDetails = (
    await db
      .prepare(`SELECT f.facility, f.status, f.detail, f.verified_on FROM facilities f WHERE f.location_id = ? ORDER BY f.facility`)
      .bind(id)
      .all<FacilityDetailRow>()
  ).results;

  // Current evidence: the summary window only.
  const observations = (
    await db
      .prepare(
        `SELECT o.id, o.location_id, o.source, o.framework_version, o.status, o.visit_date, o.time_band, ${RATING_COLUMNS}
         FROM observations o WHERE o.location_id = ? AND ${IN_WINDOW}`,
      )
      .bind(id, FRAMEWORK_VERSION, from, today)
      .all<ObsDbRow>()
  ).results.map(toObservation);

  // Official visits keep their own history requirements (spec 04 "Assessment history"): the full count and the newest
  // date for the review-due banner, then only the rows the page can show. Only the moderator-approved neutral
  // public_note leaves the database for official visits.
  const totals = await db
    .prepare(
      `SELECT COUNT(*) AS n, MAX(o.visit_date) AS latest FROM observations o
       WHERE o.location_id = ? AND o.source = 'official' AND o.status = 'approved' AND o.framework_version = ?`,
    )
    .bind(id, FRAMEWORK_VERSION)
    .first<{ n: number; latest: string | null }>();
  const visitColumns = `o.id, o.visit_date, o.time_band, o.framework_version, o.public_note, ${RATING_COLUMNS}`;
  const visitBase = `FROM observations o WHERE o.location_id = ? AND o.source = 'official' AND o.status = 'approved' AND o.framework_version = ?`;
  type VisitDbRow = Omit<ObsDbRow, 'location_id' | 'source' | 'status'> & { public_note: string };
  const newest = (
    await db
      .prepare(`SELECT ${visitColumns} ${visitBase} ORDER BY o.visit_date DESC, ${BAND_ORDER_SQL}, o.id LIMIT ?`)
      .bind(id, FRAMEWORK_VERSION, OFFICIAL_VISIT_DISPLAY_LIMIT)
      .all<VisitDbRow>()
  ).results;
  // The visits that qualified the place are always shown, however old.
  const pair = [extras.official_obs_1, extras.official_obs_2].filter((x): x is string => x !== null);
  const qualifying =
    pair.length === 0
      ? []
      : (
          await db
            .prepare(`SELECT ${visitColumns} ${visitBase} AND o.id IN (${pair.map(() => '?').join(', ')})`)
            .bind(id, FRAMEWORK_VERSION, ...pair)
            .all<VisitDbRow>()
        ).results;
  const seen = new Set<string>();
  const officialVisits: OfficialVisitRow[] = [];
  for (const r of [...newest, ...qualifying]) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    const ratings = {} as Ratings;
    for (const c of CATEGORY_IDS) ratings[c] = r[c];
    officialVisits.push({ id: r.id, visit_date: r.visit_date, time_band: r.time_band, framework_version: r.framework_version, public_note: r.public_note, ratings });
  }

  return {
    location,
    extras,
    facilities: facilityDetails.map((f) => ({ location_id: id, facility: f.facility, status: f.status })),
    facilityDetails,
    observations,
    officialVisits,
    officialVisitsTotal: totals?.n ?? 0,
    latestOfficialVisit: totals?.latest ?? null,
  };
}

/**
 * Repeat a database write that failed with SQLITE_BUSY (another writer held the lock for a moment). A D1 batch is atomic, so a
 * batch that failed this way committed nothing and is safe to repeat; any other failure is rethrown at once. Production D1
 * serialises writes itself; this mainly steadies the local emulator, where two Workers share one SQLite file.
 */
export async function retryBusy<T>(run: () => Promise<T>, attempts = 4): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (e) {
      const busy = e instanceof Error && /SQLITE_BUSY|database is locked/i.test(e.message);
      if (!busy || attempt >= attempts) throw e;
      await new Promise((r) => setTimeout(r, 20 * 2 ** attempt + Math.floor(Math.random() * 30)));
    }
  }
}
