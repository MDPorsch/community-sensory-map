// Profile read model (spec 03 "Read model shape"). Pure: takes rows, returns the public shape.
// Never contains notes_json, facilities_json, raw notes, staff metadata, hashes or moderation history.
import { buildPublicCards, reviewDue, summarizeBandDistributions } from './aggregation.ts';
import type { BandDistribution, LocationCard } from './aggregation.ts';
import { FACILITY_IDS, TIME_BANDS } from './framework.ts';
import type { FacilityId, FacilityStatus, Ratings, TimeBand } from './framework.ts';
import { isInWindow } from './dates.ts';
import { OFFICIAL_VISIT_DISPLAY_LIMIT } from './db.ts';
import type { ProfileData } from './db.ts';

export { OFFICIAL_VISIT_DISPLAY_LIMIT };
const BAND_ORDER: Record<TimeBand, number> = { morning: 0, midday: 1, afternoon: 2, evening: 3, late: 4, unknown: 5 };

export interface OfficialVisit {
  visit_date: string;
  time_band: TimeBand;
  ratings: Ratings;
  public_note: string;
  framework_version: string;
  /** Older than the 365-day summary window: shown separately as history, never as current evidence. */
  historical: boolean;
  /** One of the two visits that qualified the location as officially verified. */
  qualifying: boolean;
}

export interface FacilityDetail {
  facility: FacilityId;
  status: FacilityStatus;
  detail: string;
  verified_on: string | null;
}

/** Where the published information about a place came from. Never a rating: it is a pointer to the venue's own page. */
export interface VenueSource {
  url: string;
  /** The day the venue's published information was read; null where we link the page but could not read it. */
  checked_on: string | null;
}

export interface LocationProfile extends LocationCard {
  public_summary: string;
  /** The venue's own page (a plain https link), with the day it was read when it was. Null when there is no link. */
  venue_source: VenueSource | null;
  refuge_note: string;
  refuge_verified_on: string | null;
  facility_details: FacilityDetail[];
  official_visits: OfficialVisit[];
  official_visits_total: number;
  community_by_band: Record<TimeBand, BandDistribution>;
  review_due: boolean;
  review_due_reason: 'no_official_visit' | 'older_than_365_days' | null;
  last_updated: string;
}

/** Deterministic order (GAP G-10): date desc, then time band, then id. */
function compareVisits(a: { visit_date: string; time_band: TimeBand; id: string }, b: { visit_date: string; time_band: TimeBand; id: string }): number {
  if (a.visit_date !== b.visit_date) return a.visit_date < b.visit_date ? 1 : -1;
  if (a.time_band !== b.time_band) return BAND_ORDER[a.time_band] - BAND_ORDER[b.time_band];
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Only a plain https address and a real date are ever passed on to a page (the database checks them too). */
export function venueSource(url: string | null, checkedOn: string | null): VenueSource | null {
  if (url === null || !/^https:\/\/[^\s<>"']{1,290}$/.test(url)) return null;
  return { url, checked_on: checkedOn !== null && /^\d{4}-\d{2}-\d{2}$/.test(checkedOn) ? checkedOn : null };
}

export function buildProfile(data: ProfileData, today: string): LocationProfile | null {
  const card = buildPublicCards([data.location], data.facilities, data.observations, today)[0];
  if (!card) return null;

  const pair = new Set([data.extras.official_obs_1, data.extras.official_obs_2].filter((x): x is string => x !== null));
  const sorted = [...data.officialVisits].sort(compareVisits);
  const chosen = new Map(sorted.slice(0, OFFICIAL_VISIT_DISPLAY_LIMIT).map((v) => [v.id, v]));
  for (const v of sorted) if (pair.has(v.id)) chosen.set(v.id, v); // the qualifying pair is always retained, even if older
  const visits: OfficialVisit[] = [...chosen.values()].sort(compareVisits).map((v) => ({
    visit_date: v.visit_date,
    time_band: v.time_band,
    ratings: v.ratings,
    public_note: v.public_note,
    framework_version: v.framework_version,
    historical: !isInWindow(v.visit_date, today, 365),
    qualifying: pair.has(v.id),
  }));

  const due = reviewDue(card.verification, data.latestOfficialVisit === null ? [] : [data.latestOfficialVisit], today);
  // Canonical facility order regardless of SQL ordering; a missing row is "not confirmed", never "absent".
  const facilityDetails: FacilityDetail[] = FACILITY_IDS.map((id) => {
    const f = data.facilityDetails.find((x) => x.facility === id);
    return { facility: id, status: f?.status ?? 'unknown', detail: f?.detail ?? '', verified_on: f?.verified_on ?? null };
  });

  return {
    ...card,
    public_summary: data.extras.public_summary,
    venue_source: venueSource(data.extras.venue_url, data.extras.venue_checked_on),
    refuge_note: data.extras.refuge_note,
    refuge_verified_on: data.extras.refuge_verified_on,
    facility_details: facilityDetails,
    official_visits: visits,
    official_visits_total: data.officialVisitsTotal,
    community_by_band: summarizeBandDistributions(data.observations, 'community', today),
    review_due: due.due,
    review_due_reason: due.reason,
    last_updated: data.extras.updated_at,
  };
}

/** Every band key, in display order, for templates. */
export const BAND_KEYS: readonly TimeBand[] = TIME_BANDS;
