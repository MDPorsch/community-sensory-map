// Converts raw fixture rows (DB column shape) into the typed domain inputs used by shared logic.
import type { EligibleObservation, FacilityRow, LocationRow } from '../../packages/shared/src/aggregation.ts';
import { CATEGORY_IDS } from '../../packages/shared/src/framework.ts';
import type { Ratings, RatingOrNull } from '../../packages/shared/src/framework.ts';
import type { FixtureSet, Row } from './index.ts';

export function rowToRatings(row: Row): Ratings {
  const out = {} as Ratings;
  for (const c of CATEGORY_IDS) out[c] = row[c] as RatingOrNull;
  return out;
}

export function toDomain(fx: FixtureSet): {
  locations: LocationRow[];
  facilities: FacilityRow[];
  observations: EligibleObservation[];
} {
  return {
    locations: fx.locations as unknown as LocationRow[],
    facilities: fx.facilities as unknown as FacilityRow[],
    observations: fx.observations.map((o) => ({
      id: o.id as string,
      location_id: o.location_id as string,
      source: o.source as 'community' | 'official',
      framework_version: o.framework_version as string,
      status: o.status as EligibleObservation['status'],
      visit_date: o.visit_date as string,
      time_band: o.time_band as EligibleObservation['time_band'],
      ratings: rowToRatings(o),
    })),
  };
}

import type { ProfileData } from '../../packages/shared/src/db.ts';
import { FACILITY_IDS } from '../../packages/shared/src/framework.ts';
import type { FacilityId, FacilityStatus, TimeBand } from '../../packages/shared/src/framework.ts';

/** Builds the same ProfileData the database layer returns, from fixture rows (for pure read-model tests). */
export function profileDataFor(fx: FixtureSet, key: string): ProfileData {
  const id = fx.names[key] as string;
  const d = toDomain(fx);
  const loc = fx.locations.find((l) => l.id === id) as Row;
  const facilityRows = fx.facilities.filter((f) => f.location_id === id);
  const official = fx.observations
    .filter((o) => o['location_id'] === id && o['source'] === 'official' && o['status'] === 'approved' && o['framework_version'] === '1.0')
    .map((o) => ({ id: o['id'] as string, visit_date: o['visit_date'] as string, time_band: o['time_band'] as TimeBand, framework_version: '1.0', public_note: o['public_note'] as string, ratings: rowToRatings(o) }));
  return {
    location: d.locations.find((l) => l.id === id) as ProfileData['location'],
    extras: {
      public_summary: loc['public_summary'] as string,
      refuge_note: loc['refuge_note'] as string,
      refuge_verified_on: loc['refuge_verified_on'] as string | null,
      updated_at: loc['updated_at'] as string,
      official_obs_1: loc['official_obs_1'] as string | null,
      official_obs_2: loc['official_obs_2'] as string | null,
      venue_url: (loc['venue_url'] as string | null | undefined) ?? null,
      venue_checked_on: (loc['venue_checked_on'] as string | null | undefined) ?? null,
    },
    facilities: d.facilities.filter((f) => f.location_id === id),
    facilityDetails: FACILITY_IDS.map((f: FacilityId) => {
      const r = facilityRows.find((x) => x['facility'] === f) as Row;
      return { facility: f, status: r['status'] as FacilityStatus, detail: r['detail'] as string, verified_on: r['verified_on'] as string | null };
    }),
    observations: d.observations.filter((o) => o.location_id === id && o.status === 'approved' && o.framework_version === '1.0'),
    officialVisits: official,
    officialVisitsTotal: official.length,
    latestOfficialVisit: official.reduce<string | null>((a, v) => (a === null || v.visit_date > a ? v.visit_date : a), null),
  };
}
