// Evidence aggregation (spec 03-data-api "Aggregation algorithm", 01-product "Publication and aggregation").
// Pure functions: no I/O, no clock (callers pass `today`, the city-local date).
//
// Rules implemented here:
//  - Only approved, current-framework observations contribute; null is "not assessed", never zero.
//  - Official and community evidence are separate sets and are never combined or averaged.
//  - Summary window is inclusive [today - 365d, today]. Older rows are excluded from the summary.
//  - Medians come from histograms (no averages). Even counts yield two middle categories.
//  - Counts are contributions, not people.
import { CATEGORY_IDS, FACILITY_IDS, FRAMEWORK_VERSION, TIME_BANDS } from './framework.ts';
import type {
  CategoryId,
  FacilityId,
  FacilityStatus,
  LocationCategory,
  Rating,
  Ratings,
  Source,
  TimeBand,
} from './framework.ts';
import { isInWindow } from './dates.ts';

export const WINDOW_DAYS = 365;

export type Distribution = [number, number, number, number, number];

export interface DimensionSummary {
  /** Observations that rated this dimension (non-null). */
  count: number;
  /** Observations in the set that did not rate it. */
  unknown_count: number;
  min: Rating | null;
  max: Rating | null;
  median_low: Rating | null;
  median_high: Rating | null;
  distribution: Distribution;
  /** Bit (1 << (rating - 1)) set for every rating observed. */
  mask: number;
}

export interface BandDimension {
  mask: number;
  unknown_count: number;
}

export interface BandSummary {
  /** Observations (including partial ones) in this band. */
  count: number;
  dimensions: Record<CategoryId, BandDimension>;
}

export interface EvidenceSummary {
  /** Observations in the set (including partial ones). Distinct from per-dimension counts. */
  total_observations: number;
  latest_observed: string | null;
  overall: Record<CategoryId, DimensionSummary>;
  bands: Record<TimeBand, BandSummary>;
}

/**
 * The least the filter and the plain-language view need from an evidence set: which values were observed (a bitmask) and
 * how many observations did not rate a dimension, overall and per time of day. A full EvidenceSummary satisfies this, and
 * so does the compact list read model once expanded, so one engine serves both.
 */
export interface MaskDimension {
  mask: number;
  unknown_count: number;
}
export interface MaskEvidence {
  total_observations: number;
  overall: Record<CategoryId, MaskDimension>;
  bands: Record<TimeBand, { count: number; dimensions: Record<CategoryId, MaskDimension> }>;
}

export interface MaskCard {
  verification: Verification;
  official: MaskEvidence;
  community: MaskEvidence;
}

export type ObservationStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';

/** Minimal observation shape the aggregator needs. Never carries notes or reviewer data. */
export interface EligibleObservation {
  id: string;
  location_id: string;
  source: Source;
  framework_version: string;
  status: ObservationStatus;
  visit_date: string;
  time_band: TimeBand;
  ratings: Ratings;
}

export function ratingBit(r: Rating): number {
  return 1 << (r - 1);
}

export function maskOfRatings(values: readonly Rating[]): number {
  let m = 0;
  for (const v of values) m |= ratingBit(v);
  return m;
}

function emptyDistribution(): Distribution {
  return [0, 0, 0, 0, 0];
}

export interface MedianPair {
  low: Rating;
  high: Rating;
}

/** Walk cumulative counts to 1-based positions floor((n+1)/2) and ceil((n+1)/2). */
export function medianFromDistribution(dist: Distribution): MedianPair | null {
  const n = dist[0] + dist[1] + dist[2] + dist[3] + dist[4];
  if (n === 0) return null;
  const lowPos = Math.floor((n + 1) / 2);
  const highPos = Math.ceil((n + 1) / 2);
  const at = (pos: number): Rating => {
    let cum = 0;
    for (let i = 0; i < 5; i++) {
      cum += dist[i] as number;
      if (cum >= pos) return (i + 1) as Rating;
    }
    throw new Error('median position out of range');
  };
  return { low: at(lowPos), high: at(highPos) };
}

export function summarizeDimension(dist: Distribution, unknownCount: number): DimensionSummary {
  const count = dist[0] + dist[1] + dist[2] + dist[3] + dist[4];
  if (count === 0) {
    return {
      count: 0,
      unknown_count: unknownCount,
      min: null,
      max: null,
      median_low: null,
      median_high: null,
      distribution: emptyDistribution(),
      mask: 0,
    };
  }
  let min: Rating | null = null;
  let max: Rating | null = null;
  let mask = 0;
  for (let i = 0; i < 5; i++) {
    if ((dist[i] as number) > 0) {
      const r = (i + 1) as Rating;
      if (min === null) min = r;
      max = r;
      mask |= ratingBit(r);
    }
  }
  const med = medianFromDistribution(dist);
  return {
    count,
    unknown_count: unknownCount,
    min,
    max,
    median_low: med ? med.low : null,
    median_high: med ? med.high : null,
    distribution: [...dist] as Distribution,
    mask,
  };
}

function bandOrder(): readonly TimeBand[] {
  return TIME_BANDS;
}

function eligibleFor(
  observations: readonly EligibleObservation[],
  source: Source,
  today: string,
  windowDays: number,
): EligibleObservation[] {
  return observations.filter(
    (o) =>
      o.source === source &&
      o.status === 'approved' &&
      o.framework_version === FRAMEWORK_VERSION &&
      isInWindow(o.visit_date, today, windowDays),
  );
}

export interface BandDistribution {
  /** Observations (including partial ones) in the band. */
  total: number;
  dimensions: Record<CategoryId, Distribution>;
}

/** Per-band rating distributions for the profile page (counts only; never individual records). */
export function summarizeBandDistributions(
  observations: readonly EligibleObservation[],
  source: Source,
  today: string,
  windowDays: number = WINDOW_DAYS,
): Record<TimeBand, BandDistribution> {
  const out = {} as Record<TimeBand, BandDistribution>;
  for (const b of bandOrder()) {
    const dimensions = {} as Record<CategoryId, Distribution>;
    for (const c of CATEGORY_IDS) dimensions[c] = emptyDistribution();
    out[b] = { total: 0, dimensions };
  }
  for (const o of eligibleFor(observations, source, today, windowDays)) {
    const band = out[o.time_band];
    band.total += 1;
    for (const c of CATEGORY_IDS) {
      const r = o.ratings[c];
      if (r !== null) band.dimensions[c][r - 1] = (band.dimensions[c][r - 1] as number) + 1;
    }
  }
  return out;
}

/** Summarise one evidence set. `source` selects which observations are used. */
export function summarizeEvidence(
  observations: readonly EligibleObservation[],
  source: Source,
  today: string,
  windowDays: number = WINDOW_DAYS,
): EvidenceSummary {
  const eligible = eligibleFor(observations, source, today, windowDays);

  const dists = {} as Record<CategoryId, Distribution>;
  const unknowns = {} as Record<CategoryId, number>;
  for (const c of CATEGORY_IDS) {
    dists[c] = emptyDistribution();
    unknowns[c] = 0;
  }
  const bandCounts = {} as Record<TimeBand, number>;
  const bandMasks = {} as Record<TimeBand, Record<CategoryId, number>>;
  const bandUnknowns = {} as Record<TimeBand, Record<CategoryId, number>>;
  for (const b of bandOrder()) {
    bandCounts[b] = 0;
    bandMasks[b] = {} as Record<CategoryId, number>;
    bandUnknowns[b] = {} as Record<CategoryId, number>;
    for (const c of CATEGORY_IDS) {
      bandMasks[b][c] = 0;
      bandUnknowns[b][c] = 0;
    }
  }

  let latest: string | null = null;
  for (const o of eligible) {
    if (latest === null || o.visit_date > latest) latest = o.visit_date;
    bandCounts[o.time_band] += 1;
    for (const c of CATEGORY_IDS) {
      const r = o.ratings[c];
      if (r === null) {
        unknowns[c] += 1;
        bandUnknowns[o.time_band][c] += 1;
      } else {
        dists[c][r - 1] = (dists[c][r - 1] as number) + 1;
        bandMasks[o.time_band][c] |= ratingBit(r);
      }
    }
  }

  const overall = {} as Record<CategoryId, DimensionSummary>;
  for (const c of CATEGORY_IDS) overall[c] = summarizeDimension(dists[c], unknowns[c]);

  const bands = {} as Record<TimeBand, BandSummary>;
  for (const b of bandOrder()) {
    const dims = {} as Record<CategoryId, BandDimension>;
    for (const c of CATEGORY_IDS) dims[c] = { mask: bandMasks[b][c], unknown_count: bandUnknowns[b][c] };
    bands[b] = { count: bandCounts[b], dimensions: dims };
  }

  return { total_observations: eligible.length, latest_observed: latest, overall, bands };
}

export type EvidenceVolume = 'none' | 'limited' | 'multiple' | 'established' | 'extensive';

/** Volume labels only (spec 03): 1-4 limited, 5-14 multiple, 15-29 established, 30+ extensive. Not confidence. */
export function evidenceVolume(total: number): EvidenceVolume {
  if (total <= 0) return 'none';
  if (total <= 4) return 'limited';
  if (total <= 14) return 'multiple';
  if (total <= 29) return 'established';
  return 'extensive';
}

export const EVIDENCE_VOLUME_TEXT: Record<EvidenceVolume, string> = {
  none: 'No observations',
  limited: 'Limited number of observations',
  multiple: 'Multiple observations',
  established: 'Established volume of observations',
  extensive: 'Extensive volume of observations',
};

// ---------------------------------------------------------------------------------------------
// Location cards (public list read model)
// ---------------------------------------------------------------------------------------------

export type LocationStatus = 'draft' | 'published' | 'archived';
export type Verification = 'community' | 'official';
export type OperationalStatus = 'open' | 'temporarily_closed' | 'unknown';

export interface LocationRow {
  id: string;
  name: string;
  address: string;
  category: LocationCategory;
  longitude: number | null;
  latitude: number | null;
  status: LocationStatus;
  verification: Verification;
  operational_status: OperationalStatus;
  refuge_status: FacilityStatus;
  official_approval_at: string | null;
  /**
   * All-time latest approved current-framework visit per source, supplied by the database read so "last observed" does
   * not depend on how much history was loaded (SM-005). Optional: the pure path derives it from the observations.
   */
  last_official_visit?: string | null;
  last_community_visit?: string | null;
}

export interface FacilityRow {
  location_id: string;
  facility: FacilityId;
  status: FacilityStatus;
}

export interface LocationCard {
  id: string;
  name: string;
  address: string;
  category: LocationCategory;
  latitude: number;
  longitude: number;
  verification: Verification;
  operational_status: OperationalStatus;
  /** Latest approved current-framework visit of either source, all-time (so staleness is visit-based). */
  last_observed: string | null;
  /** Date of the location's official approval, NOT an observation date. */
  official_reviewed_at: string | null;
  refuge_status: FacilityStatus;
  facilities: Record<FacilityId, FacilityStatus>;
  official: EvidenceSummary;
  community: EvidenceSummary;
}

export function facilityMap(rows: readonly FacilityRow[]): Record<FacilityId, FacilityStatus> {
  const out = {} as Record<FacilityId, FacilityStatus>;
  for (const f of FACILITY_IDS) out[f] = 'unknown'; // absence of a row is "not confirmed", never "absent"
  for (const r of rows) out[r.facility] = r.status;
  return out;
}

function newest(...dates: (string | null)[]): string | null {
  let best: string | null = null;
  for (const d of dates) if (d !== null && (best === null || d > best)) best = d;
  return best;
}

export function latestVisit(observations: readonly EligibleObservation[]): string | null {
  let latest: string | null = null;
  for (const o of observations) {
    if (o.status !== 'approved' || o.framework_version !== FRAMEWORK_VERSION) continue;
    if (latest === null || o.visit_date > latest) latest = o.visit_date;
  }
  return latest;
}

/**
 * Build cards for PUBLISHED locations only. Observations and facilities are grouped once
 * (no N+1). Locations without coordinates are skipped defensively (the schema forbids them
 * when published).
 */
export function buildPublicCards(
  locations: readonly LocationRow[],
  facilities: readonly FacilityRow[],
  observations: readonly EligibleObservation[],
  today: string,
): LocationCard[] {
  const obsBy = new Map<string, EligibleObservation[]>();
  for (const o of observations) {
    const list = obsBy.get(o.location_id);
    if (list) list.push(o);
    else obsBy.set(o.location_id, [o]);
  }
  const facBy = new Map<string, FacilityRow[]>();
  for (const f of facilities) {
    const list = facBy.get(f.location_id);
    if (list) list.push(f);
    else facBy.set(f.location_id, [f]);
  }

  const cards: LocationCard[] = [];
  for (const loc of locations) {
    if (loc.status !== 'published') continue;
    if (loc.latitude === null || loc.longitude === null) continue;
    const obs = obsBy.get(loc.id) ?? [];
    cards.push({
      id: loc.id,
      name: loc.name,
      address: loc.address,
      category: loc.category,
      latitude: loc.latitude,
      longitude: loc.longitude,
      verification: loc.verification,
      operational_status: loc.operational_status,
      last_observed: newest(latestVisit(obs), loc.last_official_visit ?? null, loc.last_community_visit ?? null),
      official_reviewed_at: loc.verification === 'official' ? loc.official_approval_at : null,
      refuge_status: loc.refuge_status,
      facilities: facilityMap(facBy.get(loc.id) ?? []),
      official: summarizeEvidence(obs, 'official', today),
      community: summarizeEvidence(obs, 'community', today),
    });
  }
  return cards;
}

/** The same shape the database produces per (place, source, time of day): see db.ts loadPublicGroups. */
export interface EvidenceGroupLike {
  location_id: string;
  source: Source;
  time_band: TimeBand;
  n: number;
  max_date: string;
  counts: Record<CategoryId, Distribution>;
}

/** Summarise one evidence set from counts that were already grouped by the database. Equal to summarizeEvidence over the rows. */
export function summarizeGroups(groups: readonly EvidenceGroupLike[]): EvidenceSummary {
  const dists = {} as Record<CategoryId, Distribution>;
  const unknowns = {} as Record<CategoryId, number>;
  for (const c of CATEGORY_IDS) {
    dists[c] = emptyDistribution();
    unknowns[c] = 0;
  }
  const byBand = new Map<TimeBand, EvidenceGroupLike>();
  let total = 0;
  let latest: string | null = null;
  for (const g of groups) {
    byBand.set(g.time_band, g);
    total += g.n;
    if (latest === null || g.max_date > latest) latest = g.max_date;
    for (const c of CATEGORY_IDS) {
      let known = 0;
      for (let i = 0; i < 5; i++) {
        const k = g.counts[c][i] as number;
        dists[c][i] = (dists[c][i] as number) + k;
        known += k;
      }
      unknowns[c] += g.n - known;
    }
  }
  const overall = {} as Record<CategoryId, DimensionSummary>;
  for (const c of CATEGORY_IDS) overall[c] = summarizeDimension(dists[c], unknowns[c]);

  const bands = {} as Record<TimeBand, BandSummary>;
  for (const b of bandOrder()) {
    const g = byBand.get(b);
    const dims = {} as Record<CategoryId, BandDimension>;
    for (const c of CATEGORY_IDS) {
      let mask = 0;
      let known = 0;
      if (g) {
        for (let i = 0; i < 5; i++) {
          const k = g.counts[c][i] as number;
          if (k > 0) mask |= ratingBit((i + 1) as Rating);
          known += k;
        }
      }
      dims[c] = { mask, unknown_count: g ? g.n - known : 0 };
    }
    bands[b] = { count: g ? g.n : 0, dimensions: dims };
  }
  return { total_observations: total, latest_observed: latest, overall, bands };
}

/** Like buildPublicCards, from groups counted by the database instead of every observation. Same cards, a fraction of the work. */
export function buildPublicCardsFromGroups(
  locations: readonly LocationRow[],
  facilities: readonly FacilityRow[],
  groups: readonly EvidenceGroupLike[],
): LocationCard[] {
  const groupsBy = new Map<string, { official: EvidenceGroupLike[]; community: EvidenceGroupLike[] }>();
  for (const g of groups) {
    let e = groupsBy.get(g.location_id);
    if (!e) groupsBy.set(g.location_id, (e = { official: [], community: [] }));
    e[g.source].push(g);
  }
  const facBy = new Map<string, FacilityRow[]>();
  for (const f of facilities) {
    const list = facBy.get(f.location_id);
    if (list) list.push(f);
    else facBy.set(f.location_id, [f]);
  }
  const cards: LocationCard[] = [];
  for (const loc of locations) {
    if (loc.status !== 'published') continue;
    if (loc.latitude === null || loc.longitude === null) continue;
    const e = groupsBy.get(loc.id) ?? { official: [], community: [] };
    const official = summarizeGroups(e.official);
    const community = summarizeGroups(e.community);
    cards.push({
      id: loc.id,
      name: loc.name,
      address: loc.address,
      category: loc.category,
      latitude: loc.latitude,
      longitude: loc.longitude,
      verification: loc.verification,
      operational_status: loc.operational_status,
      // newest of: the newest in-window visit (either source), and the all-time newest per source
      last_observed: newest(official.latest_observed, community.latest_observed, loc.last_official_visit ?? null, loc.last_community_visit ?? null),
      official_reviewed_at: loc.verification === 'official' ? loc.official_approval_at : null,
      refuge_status: loc.refuge_status,
      facilities: facilityMap(facBy.get(loc.id) ?? []),
      official,
      community,
    });
  }
  return cards;
}

export type SourcePreference = 'auto' | 'official' | 'community';

export interface SelectedEvidence<E extends { total_observations: number } = EvidenceSummary> {
  source: Source;
  evidence: E;
}

/**
 * Evidence selection (spec 03): default is official when the location is officially verified AND
 * current official records exist; otherwise community. The two are never blended.
 */
export function selectEvidence<E extends { total_observations: number }>(
  card: { verification: Verification; official: E; community: E },
  preference: SourcePreference,
): SelectedEvidence<E> {
  if (preference === 'official') return { source: 'official', evidence: card.official };
  if (preference === 'community') return { source: 'community', evidence: card.community };
  if (card.verification === 'official' && card.official.total_observations > 0) {
    return { source: 'official', evidence: card.official };
  }
  return { source: 'community', evidence: card.community };
}

/** "Review due" banner (spec 04): official location whose last official visit is missing or > 365 days old. */
export function reviewDue(
  verification: Verification,
  officialVisitDates: readonly string[],
  today: string,
): { due: boolean; reason: 'no_official_visit' | 'older_than_365_days' | null } {
  if (verification !== 'official') return { due: false, reason: null };
  if (officialVisitDates.length === 0) return { due: true, reason: 'no_official_visit' };
  const newest = officialVisitDates.reduce((a, b) => (b > a ? b : a));
  return isInWindow(newest, today, WINDOW_DAYS)
    ? { due: false, reason: null }
    : { due: true, reason: 'older_than_365_days' };
}
