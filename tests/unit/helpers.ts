import { CATEGORY_IDS } from '../../packages/shared/src/framework.ts';
import type { Ratings, RatingOrNull, TimeBand } from '../../packages/shared/src/framework.ts';
import type { EligibleObservation, LocationCard } from '../../packages/shared/src/aggregation.ts';
import { buildPublicCards, summarizeEvidence } from '../../packages/shared/src/aggregation.ts';
import { TEST_TODAY, buildFixtures } from '../fixtures/index.ts';
import { toDomain } from '../fixtures/domain.ts';

export const TODAY = TEST_TODAY;

export function ratings(partial: Partial<Ratings> = {}): Ratings {
  const out = {} as Ratings;
  for (const c of CATEGORY_IDS) out[c] = (partial[c] ?? null) as RatingOrNull;
  return out;
}

let n = 0;
export function obs(o: Partial<EligibleObservation> & { r?: Partial<Ratings> } = {}): EligibleObservation {
  n += 1;
  const { r, ...rest } = o;
  return {
    id: `obs-${n}`,
    location_id: 'loc-1',
    source: 'community',
    framework_version: '1.0',
    status: 'approved',
    visit_date: '2026-11-20',
    time_band: 'midday' as TimeBand,
    ratings: ratings(r),
    ...rest,
  };
}

/** Cards built from the fictional fixtures at the fixed test clock, keyed by fixture short name. */
export function fixtureCards(): { cards: LocationCard[]; byKey: Record<string, LocationCard>; ids: Record<string, string> } {
  const fx = buildFixtures();
  const d = toDomain(fx);
  const cards = buildPublicCards(d.locations, d.facilities, d.observations, TODAY);
  const byKey: Record<string, LocationCard> = {};
  for (const [key, locId] of Object.entries(fx.names)) {
    const c = cards.find((x) => x.id === locId);
    if (c) byKey[key] = c;
  }
  return { cards, byKey, ids: fx.names };
}

/** A single-location card built from hand-made observations. */
export function cardFrom(observations: EligibleObservation[], verification: 'community' | 'official' = 'community'): LocationCard {
  return {
    id: 'loc-1',
    name: 'Fictional Test Place',
    address: '1 Example Street',
    category: 'library',
    latitude: 10.5,
    longitude: -29.5,
    verification,
    operational_status: 'open',
    last_observed: null,
    official_reviewed_at: null,
    refuge_status: 'unknown',
    facilities: {
      accessible_toilet: 'unknown', standard_toilet: 'unknown', baby_change: 'unknown', seating: 'unknown',
      step_free: 'unknown', quiet_hours: 'unknown', staff_awareness: 'unknown', assistance_dogs: 'unknown', headphones_ok: 'unknown',
    },
    official: summarizeEvidence(observations, 'official', TODAY),
    community: summarizeEvidence(observations, 'community', TODAY),
  };
}
