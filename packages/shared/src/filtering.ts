// Filtering and search (spec 03 "Conservative universal predicate", 01 "Publication and aggregation").
//
//  - OR within a dimension, AND across dimensions and facilities.
//  - Active sensory filters are evaluated against the SELECTED evidence set (official or community),
//    never blended. A dimension matches only if every eligible observation rated it (zero unknowns)
//    and every observed value is among the permitted values: (observedMask & ~allowedMask) === 0.
//    This is equivalent to matching "a single observation" without exposing individual records.
//  - A selected time band restricts evaluation to observations in that band (unknown band excluded).
//  - No applicable observations => "insufficient": excluded from matches, reported separately, and
//    never implied to be unsuitable. Known mismatch wins over unknown when both apply.
//  - With no filters every published place is returned. No ranking by "friendliness".
import { CATEGORIES, CATEGORY_IDS, LOCATION_CATEGORY_LABELS } from './framework.ts';
import type { CategoryId, FacilityId, FacilityStatus, LocationCategory, Rating, TimeBand } from './framework.ts';
import { maskOfRatings, selectEvidence } from './aggregation.ts';
import type { MaskCard, SourcePreference } from './aggregation.ts';
import { foldForSearch } from './text.ts';

export type SortOrder = 'az' | 'za';
export type FilterTime = Exclude<TimeBand, 'unknown'>;

/** What the filter reads from a place: satisfied by the full read model and by the expanded list card alike. */
export interface FilterableCard extends MaskCard {
  id: string;
  name: string;
  address: string;
  category: LocationCategory;
  refuge_status: FacilityStatus;
  facilities: Record<FacilityId, FacilityStatus>;
}

export interface FilterState {
  query: string;
  categories: readonly LocationCategory[];
  ratings: Partial<Record<CategoryId, readonly Rating[]>>;
  time: FilterTime | null;
  source: SourcePreference;
  facilities: Partial<Record<FacilityId, readonly FacilityStatus[]>>;
  /** Only places where a quiet space is confirmed. Unknown is reported as "too little information", never as absent. */
  refuge: boolean;
  sort: SortOrder;
}

export const EMPTY_FILTER: FilterState = {
  query: '',
  categories: [],
  ratings: {},
  time: null,
  source: 'auto',
  facilities: {},
  refuge: false,
  sort: 'az',
};

export type MatchKind = 'match' | 'mismatch' | 'insufficient' | 'excluded';

const collator = new Intl.Collator('en-GB', { numeric: true });

/** Stable alphabetical order: name (locale-aware, numeric), then id. */
export function compareCards(a: { name: string; id: string }, b: { name: string; id: string }): number {
  const byName = collator.compare(a.name, b.name);
  if (byName !== 0) return byName;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function sortCards<T extends { name: string; id: string }>(cards: readonly T[], order: SortOrder): T[] {
  const sorted = [...cards].sort(compareCards);
  return order === 'za' ? sorted.reverse() : sorted;
}

/** Search haystack: name, address, and place type (label and id words). Case/diacritic-insensitive. */
function haystack(card: Pick<FilterableCard, 'name' | 'address' | 'category'>): string {
  return foldForSearch(
    `${card.name} ${card.address} ${LOCATION_CATEGORY_LABELS[card.category]} ${card.category.replace(/_/g, ' ')}`,
  );
}

export function matchesQuery(card: Pick<FilterableCard, 'name' | 'address' | 'category'>, query: string): boolean {
  const q = foldForSearch(query);
  if (q === '') return true;
  const h = haystack(card);
  return q.split(' ').every((token) => h.includes(token));
}

function activeRatings(f: FilterState): CategoryId[] {
  return CATEGORY_IDS.filter((id) => (f.ratings[id]?.length ?? 0) > 0);
}

export function hasSensoryFilter(f: FilterState): boolean {
  return f.time !== null || activeRatings(f).length > 0;
}

export function evaluateCard(card: FilterableCard, f: FilterState): MatchKind {
  if (f.categories.length > 0 && !f.categories.includes(card.category)) return 'excluded';
  if (!matchesQuery(card, f.query)) return 'excluded';

  // Facilities: current maintained statuses only. "unknown" is never treated as "present".
  for (const [facility, wanted] of Object.entries(f.facilities) as [FacilityId, readonly FacilityStatus[] | undefined][]) {
    if (wanted && wanted.length > 0 && !wanted.includes(card.facilities[facility])) return 'mismatch';
  }

  // Quiet space: confirmed present matches, confirmed absent does not, not confirmed cannot be judged.
  let sawUnknown = false;
  if (f.refuge) {
    if (card.refuge_status === 'absent') return 'mismatch';
    if (card.refuge_status === 'unknown') sawUnknown = true;
  }

  if (!hasSensoryFilter(f)) return sawUnknown ? 'insufficient' : 'match';

  const { evidence } = selectEvidence(card, f.source);
  const band = f.time !== null ? evidence.bands[f.time] : null;
  const applicable = band ? band.count : evidence.total_observations;
  if (applicable === 0) return 'insufficient';

  for (const id of activeRatings(f)) {
    const allowed = maskOfRatings(f.ratings[id] ?? []);
    const observed = band
      ? band.dimensions[id]
      : { mask: evidence.overall[id].mask, unknown_count: evidence.overall[id].unknown_count };
    if ((observed.mask & ~allowed) !== 0) return 'mismatch'; // known disallowed value wins over unknown
    if (observed.unknown_count > 0 || observed.mask === 0) sawUnknown = true;
  }
  return sawUnknown ? 'insufficient' : 'match';
}

export interface FilterResult<T> {
  matches: T[];
  /** Places that could not be evaluated for the active sensory filters (not "unsuitable"). */
  insufficient: T[];
  /** Places excluded because a known observed value or facility did not match. */
  mismatchCount: number;
  /** Places remaining after search/type narrowing. */
  consideredCount: number;
}

export function applyFilters<T extends FilterableCard>(cards: readonly T[], f: FilterState): FilterResult<T> {
  const matches: T[] = [];
  const insufficient: T[] = [];
  let mismatchCount = 0;
  let consideredCount = 0;
  for (const card of cards) {
    const kind = evaluateCard(card, f);
    if (kind === 'excluded') continue;
    consideredCount++;
    if (kind === 'match') matches.push(card);
    else if (kind === 'insufficient') insufficient.push(card);
    else mismatchCount++;
  }
  return {
    matches: sortCards(matches, f.sort),
    insufficient: sortCards(insufficient, f.sort),
    mismatchCount,
    consideredCount,
  };
}

/** Category labels for filter UI, in framework order. */
export const FILTERABLE_CATEGORIES = CATEGORIES.map((c) => ({ id: c.id, label: c.label }));
