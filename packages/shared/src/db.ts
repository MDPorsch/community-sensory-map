// Public read queries (spec 02 "Public reads and data flow"). Explicit column lists only - no SELECT * -
// and none of the private columns (notes_json, facilities_json, general_note, reviewer/assessor ids,
// request ids, hashes) are ever selected on public paths. All values are bound parameters.
import { CATEGORY_IDS, FRAMEWORK_VERSION } from './framework.ts';
import type { CategoryId, FacilityId, FacilityStatus, Ratings, RatingOrNull, Source, TimeBand } from './framework.ts';
import type { EligibleObservation, FacilityRow, LocationRow } from './aggregation.ts';

/** The subset of D1Database used here (structurally satisfied by the real binding; keeps shared free of Workers types). */
export interface D1Like {
  prepare(sql: string): D1StatementLike;
}
export interface D1StatementLike {
  bind(...values: unknown[]): D1StatementLike;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}

/** Pilot cap (spec 02): never read or publish more than this many locations. */
export const MAX_PUBLISHED_LOCATIONS = 250;

const RATING_COLUMNS = CATEGORY_IDS.map((c) => `o.${c}`).join(', ');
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

/** Everything needed for the list read model: published locations, their facilities, approved current-framework observations. */
export async function loadPublicSnapshot(db: D1Like): Promise<PublicSnapshot> {
  const locations = (
    await db
      .prepare(`SELECT ${LOCATION_COLUMNS} FROM locations l WHERE l.status = 'published' ORDER BY l.name, l.id LIMIT ?`)
      .bind(MAX_PUBLISHED_LOCATIONS)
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
         FROM observations o JOIN locations l ON l.id = o.location_id
         WHERE l.status = 'published' AND o.status = 'approved' AND o.framework_version = ?`,
      )
      .bind(FRAMEWORK_VERSION)
      .all<ObsDbRow>()
  ).results.map(toObservation);
  return { locations, facilities, observations };
}

export interface LocationExtras {
  public_summary: string;
  refuge_note: string;
  refuge_verified_on: string | null;
  updated_at: string;
  official_obs_1: string | null;
  official_obs_2: string | null;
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
  observations: EligibleObservation[];
  officialVisits: OfficialVisitRow[];
}

/** One PUBLISHED location (draft/archived/unknown => null, so callers answer 404 without revealing existence). */
export async function loadProfileData(db: D1Like, id: string): Promise<ProfileData | null> {
  const location = await db
    .prepare(`SELECT ${LOCATION_COLUMNS} FROM locations l WHERE l.id = ? AND l.status = 'published'`)
    .bind(id)
    .first<LocationRow>();
  if (!location) return null;

  const extras = await db
    .prepare(
      `SELECT l.public_summary, l.refuge_note, l.refuge_verified_on, l.updated_at, l.official_obs_1, l.official_obs_2 FROM locations l WHERE l.id = ?`,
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

  const observations = (
    await db
      .prepare(
        `SELECT o.id, o.location_id, o.source, o.framework_version, o.status, o.visit_date, o.time_band, ${RATING_COLUMNS}
         FROM observations o WHERE o.location_id = ? AND o.status = 'approved' AND o.framework_version = ?`,
      )
      .bind(id, FRAMEWORK_VERSION)
      .all<ObsDbRow>()
  ).results.map(toObservation);

  // Only the moderator-approved neutral public_note leaves the database for official visits.
  const visitRows = (
    await db
      .prepare(
        `SELECT o.id, o.visit_date, o.time_band, o.framework_version, o.public_note, ${RATING_COLUMNS}
         FROM observations o WHERE o.location_id = ? AND o.source = 'official' AND o.status = 'approved' AND o.framework_version = ?`,
      )
      .bind(id, FRAMEWORK_VERSION)
      .all<Omit<ObsDbRow, 'location_id' | 'source' | 'status'> & { public_note: string }>()
  ).results;
  const officialVisits: OfficialVisitRow[] = visitRows.map((r) => {
    const ratings = {} as Ratings;
    for (const c of CATEGORY_IDS) ratings[c] = r[c];
    return { id: r.id, visit_date: r.visit_date, time_band: r.time_band, framework_version: r.framework_version, public_note: r.public_note, ratings };
  });

  return {
    location,
    extras,
    facilities: facilityDetails.map((f) => ({ location_id: id, facility: f.facility, status: f.status })),
    facilityDetails,
    observations,
    officialVisits,
  };
}
