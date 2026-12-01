// Pure rules for official verification and duplicate detection (spec 01 "Roles", spec 03 "Transactions, state transitions").
// The Worker re-checks the same conditions in SQL at write time; this module gives the human-readable reason and is what the
// unit tests exercise exhaustively.
import { CATEGORY_IDS, FRAMEWORK_VERSION } from './framework.ts';
import type { CategoryId, Ratings, TimeBand } from './framework.ts';
import { foldForSearch } from './text.ts';

export interface PairObservation {
  id: string;
  location_id: string;
  source: 'community' | 'official';
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  framework_version: string;
  visit_date: string;
  time_band: TimeBand;
  assessor_id: string | null;
  reviewer_id: string | null;
  ratings: Ratings;
}

export type PairProblem =
  | 'two_observations_needed'
  | 'same_observation'
  | 'wrong_location'
  | 'not_official'
  | 'not_approved'
  | 'old_framework'
  | 'same_date'
  | 'same_time_band'
  | 'unknown_time_band'
  | 'publisher_is_assessor';

/** Plain-language messages for the screens (never raw codes). */
export const PAIR_PROBLEM_TEXT: Record<PairProblem, string> = {
  two_observations_needed: 'Choose two assessments.',
  same_observation: 'Choose two different assessments.',
  wrong_location: 'Both assessments must be for this place.',
  not_official: 'Both must be assessments by our team, not visitor reports.',
  not_approved: 'Both assessments must be approved first.',
  old_framework: 'Both assessments must use the current rating framework.',
  same_date: 'The two assessments must be on different days.',
  same_time_band: 'The two assessments must be at different times of day.',
  unknown_time_band: 'Both assessments need a known time of day.',
  publisher_is_assessor: 'A person who carried out one of these assessments cannot be the one to make the place official.',
};

/** Why this pair cannot make a location officially verified, or null when it can. First problem wins. */
export function pairProblem(a: PairObservation | undefined, b: PairObservation | undefined, locationId: string, publisher: string): PairProblem | null {
  if (!a || !b) return 'two_observations_needed';
  if (a.id === b.id) return 'same_observation';
  for (const o of [a, b]) {
    if (o.location_id !== locationId) return 'wrong_location';
    if (o.source !== 'official') return 'not_official';
    if (o.status !== 'approved') return 'not_approved';
    if (o.framework_version !== FRAMEWORK_VERSION) return 'old_framework';
    if (o.time_band === 'unknown') return 'unknown_time_band';
    if (o.assessor_id === publisher) return 'publisher_is_assessor';
  }
  if (a.visit_date === b.visit_date) return 'same_date';
  if (a.time_band === b.time_band) return 'same_time_band';
  return null;
}

/** Categories rated by neither assessment: an exception reason is then required (spec 01, PR-24). */
export function unratedAcrossPair(a: Pick<PairObservation, 'ratings'>, b: Pick<PairObservation, 'ratings'>): CategoryId[] {
  return CATEGORY_IDS.filter((id) => a.ratings[id] === null && b.ratings[id] === null);
}

// ---------------------------------------------------------------------------------------------
// Duplicate candidates for a suggested place: a human decides, nothing is merged automatically.
// ---------------------------------------------------------------------------------------------

export interface PlaceKey {
  id: string;
  name: string;
  address: string;
  category: string;
  latitude: number | null;
  longitude: number | null;
}

const norm = (s: string): string => foldForSearch(s).replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();

/** Great-circle distance in metres. */
export function haversineMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = (d: number): number => (d * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export type DuplicateReason = 'same_name' | 'same_address' | 'same_type_nearby';

export function duplicateCandidates(candidate: Omit<PlaceKey, 'id'>, existing: readonly PlaceKey[], nearMetres = 100): { place: PlaceKey; reason: DuplicateReason }[] {
  const out: { place: PlaceKey; reason: DuplicateReason }[] = [];
  for (const p of existing) {
    let reason: DuplicateReason | null = null;
    if (norm(p.name) !== '' && norm(p.name) === norm(candidate.name)) reason = 'same_name';
    else if (norm(p.address) !== '' && norm(p.address) === norm(candidate.address)) reason = 'same_address';
    else if (
      p.category === candidate.category && p.latitude !== null && p.longitude !== null && candidate.latitude !== null && candidate.longitude !== null &&
      haversineMetres(p.latitude, p.longitude, candidate.latitude, candidate.longitude) <= nearMetres
    ) reason = 'same_type_nearby';
    if (reason) out.push({ place: p, reason });
  }
  return out;
}

export const DUPLICATE_TEXT: Record<DuplicateReason, string> = {
  same_name: 'Same name',
  same_address: 'Same address',
  same_type_nearby: 'Same type of place within 100 metres',
};
