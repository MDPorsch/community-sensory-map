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
