// FICTIONAL TEST DATA ONLY. Not real venues, people or readings. Safe to seed into local/test DBs only.
// Dates are generated relative to a fixed test clock so results never depend on the real date.
import { addDays } from '../../packages/shared/src/dates.ts';
import { CATEGORY_IDS, FACILITY_IDS } from '../../packages/shared/src/framework.ts';
import type { CategoryId, FacilityId, FacilityStatus, RatingOrNull, TimeBand } from '../../packages/shared/src/framework.ts';

export const TEST_TODAY = '2026-11-30';
export const TEST_NOW = new Date('2026-11-30T12:00:00Z');
export const TEST_TIME_ZONE = 'Europe/London';
/** Deliberately in open ocean so no real place can be mistaken for fixture data. [west,south,east,north] */
export const TEST_BOUNDS_JSON = '[-30.0,10.0,-29.0,11.0]';

/** Strings that must never appear in any public output (A10 leak tests grep for these). */
export const PRIVATE_MARKERS = {
  generalNote: 'FIXTURE-PRIVATE-GENERAL-NOTE',
  categoryNote: 'FIXTURE-PRIVATE-CATEGORY-NOTE',
  assessor: 'fixture-assessor-',
  reviewer: 'fixture-reviewer-',
  moderator: 'fixture-moderator-',
  requestIdPrefix: 'fixture-request-',
  correctionText: 'FIXTURE-PRIVATE-CORRECTION-TEXT',
  suggestionNote: 'FIXTURE-PRIVATE-SUGGESTION-NOTE',
} as const;

const d = (daysAgo: number): string => addDays(TEST_TODAY, -daysAgo);
const ts = (date: string, hhmm = '10:00'): string => `${date}T${hhmm}:00Z`;
let counter = 0;
/** Deterministic UUID-v4-shaped ids. */
function id(): string {
  counter += 1;
  return `00000000-0000-4000-8000-${counter.toString(16).padStart(12, '0')}`;
}

export type Row = Record<string, string | number | null>;

export interface FixtureSet {
  today: string;
  locations: Row[];
  facilities: Row[];
  observations: Row[];
  suggestions: Row[];
  corrections: Row[];
  names: Record<string, string>; // short key -> location id
}

type RatingTuple = readonly [
  RatingOrNull, RatingOrNull, RatingOrNull, RatingOrNull, RatingOrNull, RatingOrNull, RatingOrNull, RatingOrNull,
];
const N = null;

function ratingCols(t: RatingTuple): Row {
  const row: Row = {};
  CATEGORY_IDS.forEach((c: CategoryId, i) => {
    row[c] = t[i] as RatingOrNull;
  });
  return row;
}
const quick = (sound: RatingOrNull, light: RatingOrNull, crowd: RatingOrNull, exit: RatingOrNull): RatingTuple => [sound, N, light, N, crowd, N, N, exit];

export function buildFixtures(): FixtureSet {
  counter = 0;
  const locations: Row[] = [];
  const facilities: Row[] = [];
  const observations: Row[] = [];
  const suggestions: Row[] = [];
  const corrections: Row[] = [];
  const names: Record<string, string> = {};
  let lon = -29.95;
  let placed = 0;
  const LAT_OFFSETS = [0.06, -0.08, 0.1, -0.03, 0.01, 0.08, -0.1, 0.04, -0.05, 0.09];

  function addLocation(key: string, name: string, address: string, category: string, extra: Row = {}): string {
    const locId = id();
    names[key] = locId;
    lon += 0.04;
    const lat = Number((10.5 + (LAT_OFFSETS[placed % LAT_OFFSETS.length] as number)).toFixed(4));
    placed += 1;
    const base: Row = {
      id: locId, name, address, category,
      longitude: Number(lon.toFixed(4)), latitude: lat,
      status: 'published', verification: 'community', operational_status: 'open',
      public_summary: '', refuge_status: 'unknown', refuge_note: '', refuge_verified_on: null,
      official_approval_by: null, official_approval_at: null, official_approval_note: null,
      official_obs_1: null, official_obs_2: null,
      created_at: ts(d(400)), updated_at: ts(d(3)), version: 1, last_operation_id: null,
    };
    locations.push({ ...base, ...extra });
    return locId;
  }

  function addFacilities(locId: string, overrides: Partial<Record<FacilityId, FacilityStatus>> = {}, verified = false): void {
    for (const f of FACILITY_IDS) {
      const status = overrides[f] ?? 'unknown';
      facilities.push({
        location_id: locId, facility: f, status,
        detail: status === 'present' && verified ? 'Fictional detail for test data.' : '',
        verified_on: status !== 'unknown' && verified ? d(30) : null,
        source_note: status !== 'unknown' && verified ? 'Fictional source note.' : null,
      });
    }
  }

  function addObservation(locId: string, o: {
    source: 'community' | 'official'; date: string; band: TimeBand; ratings: RatingTuple;
    status?: string; mode?: 'quick' | 'detailed'; framework?: string;
    general?: string; notes?: Record<string, string>; weather?: string; publicNote?: string;
    assessor?: string; reviewer?: string;
  }): string {
    const oid = id();
    const status = o.status ?? 'approved';
    const official = o.source === 'official';
    const mode = o.mode ?? (official ? 'detailed' : 'quick');
    observations.push({
      id: oid, location_id: locId, source: o.source,
      framework_version: o.framework ?? '1.0', visit_date: o.date, time_band: o.band,
      weather: o.weather ?? '', unusual_conditions: official ? 'None' : '',
      ...ratingCols(o.ratings),
      notes_json: JSON.stringify(o.notes ?? {}),
      facilities_json: '{}',
      general_note: o.general ?? '',
      mode, status,
      assessor_id: official ? (o.assessor ?? 'fixture-assessor-1') : null,
      reviewer_id: status === 'approved' ? (o.reviewer ?? 'fixture-reviewer-1') : null,
      reviewed_at: status === 'approved' ? ts(addDays(o.date, 2)) : null,
      review_reason: status === 'approved' ? 'valid_observation' : status === 'rejected' ? 'spam' : null,
      public_note: o.publicNote ?? '',
      request_id: official ? null : `fixture-request-${oid.slice(-6)}`,
      payload_hash: official ? null : 'fixture-hash-not-real',
      created_at: ts(o.date), updated_at: ts(o.date), version: 1, last_operation_id: null,
    });
    return oid;
  }

  // 1. Official, current, valid qualifying pair (different dates, bands, assessors, reviewers).
  const lib = addLocation('library', 'Fictional Riverside Library', '1 Example Street, Example City', 'library', {
    verification: 'official', public_summary: 'Fictional summary: a large reading room and a smaller children area.',
    refuge_status: 'present', refuge_note: 'Fictional quiet room on the first floor.', refuge_verified_on: d(25),
  });
  const libA = addObservation(lib, { source: 'official', date: d(20), band: 'midday', ratings: [2, 1, 3, 2, 2, 1, 2, 1], assessor: 'fixture-assessor-1', reviewer: 'fixture-reviewer-2', publicNote: 'Quiet reading room; busier near the entrance.', notes: { smell: 'No noticeable smell.', exit_refuge: 'Quiet room signposted.' } });
  const libB = addObservation(lib, { source: 'official', date: d(45), band: 'evening', ratings: [3, 2, 3, 2, 3, 1, 2, 2], assessor: 'fixture-assessor-2', reviewer: 'fixture-reviewer-1', notes: { smell: 'No noticeable smell.', exit_refuge: 'Exit near the desk.' } });
  const libLoc = locations.find((l) => l.id === lib) as Row;
  Object.assign(libLoc, { official_obs_1: libA, official_obs_2: libB, official_approval_by: 'fixture-moderator-1', official_approval_at: ts(d(10)), official_approval_note: JSON.stringify({ v: 1, partner_reference: 'FIXTURE-REF-001', exception_reason: null }) });
  addObservation(lib, { source: 'community', date: d(5), band: 'morning', ratings: quick(2, 3, 1, 1), general: `${PRIVATE_MARKERS.generalNote} library` });
  addObservation(lib, { source: 'community', date: d(9), band: 'unknown', ratings: quick(3, 3, 2, N), notes: { sound_level: `${PRIVATE_MARKERS.categoryNote} library` } });
  addObservation(lib, { source: 'community', date: d(2), band: 'afternoon', ratings: quick(2, 2, 2, 2), status: 'pending', general: `${PRIVATE_MARKERS.generalNote} pending` });
  addFacilities(lib, { accessible_toilet: 'present', standard_toilet: 'present', baby_change: 'absent', seating: 'present', step_free: 'present', quiet_hours: 'unknown', staff_awareness: 'absent', assistance_dogs: 'present', headphones_ok: 'present' }, true);

  // 2. Official but STALE: last official visit more than 365 days ago (review due).
  const park = addLocation('park', 'Fictional Orchard Park', 'Orchard Road, Example City', 'park_garden', {
    verification: 'official', refuge_status: 'absent', refuge_note: 'Fictional: no covered shelter.', refuge_verified_on: d(420),
  });
  const parkA = addObservation(park, { source: 'official', date: d(500), band: 'morning', ratings: [2, 2, 5, 1, 1, 2, 1, 3], weather: 'Dry, mild', assessor: 'fixture-assessor-1', reviewer: 'fixture-reviewer-2', notes: { smell: 'Cut grass.', exit_refuge: 'Gates at both ends.', lighting_level: 'Strong sunlight, open sky.' } });
  const parkB = addObservation(park, { source: 'official', date: d(520), band: 'afternoon', ratings: [2, 3, 4, 1, 2, 2, 1, 3], weather: 'Light cloud', assessor: 'fixture-assessor-2', reviewer: 'fixture-reviewer-1', notes: { smell: 'Faint food stall smell.', exit_refuge: 'Gates at both ends.', lighting_level: 'Bright, partly cloudy.' } });
  Object.assign(locations.find((l) => l.id === park) as Row, { official_obs_1: parkA, official_obs_2: parkB, official_approval_by: 'fixture-moderator-1', official_approval_at: ts(d(10)), official_approval_note: JSON.stringify({ v: 1, partner_reference: 'FIXTURE-REF-002', exception_reason: null }) });
  addObservation(park, { source: 'community', date: d(30), band: 'midday', ratings: quick(2, 4, 1, 2) });
  addFacilities(park, { standard_toilet: 'present', seating: 'present', step_free: 'absent' }, true);

  // 3. Community-only with an EXTREME CONFLICT: sound_level histogram [0,2,0,0,2] (D04) - plus a rejected record.
  const museum = addLocation('museum', 'Fictional Harbour Museum', '2 Example Quay, Example City', 'museum_gallery', { refuge_status: 'unknown' });
  for (const [days, rating] of [[10, 2], [12, 5], [40, 2], [60, 5]] as const) {
    // sound_level histogram [0,2,0,0,2]: the D04 'extreme conflict' vector (median 2 to 5).
    addObservation(museum, { source: 'community', date: d(days), band: 'midday', mode: 'detailed', ratings: [rating, N, 3, N, 2, N, N, N] });
  }
  addObservation(museum, { source: 'community', date: d(15), band: 'midday', ratings: quick(3, 3, 3, 3), status: 'rejected', general: `${PRIVATE_MARKERS.generalNote} rejected` });
  addFacilities(museum, { accessible_toilet: 'present', step_free: 'present' });

  // 4. Community PARTIAL/UNKNOWN data: quick form (4 of 8 dimensions), unknown time band, and a wrong-framework row.
  const cafe = addLocation('cafe', 'Fictional Corner Cafe', '3 Example Lane, Example City', 'cafe_restaurant');
  addObservation(cafe, { source: 'community', date: d(3), band: 'unknown', ratings: quick(4, N, 4, N) });
  addObservation(cafe, { source: 'community', date: d(14), band: 'morning', ratings: quick(3, 2, N, N) });
  addObservation(cafe, { source: 'community', date: d(21), band: 'unknown', ratings: quick(N, N, 5, 4) });
  addObservation(cafe, { source: 'community', date: d(33), band: 'midday', ratings: quick(1, 1, 1, 1), framework: '0.9' });
  addFacilities(cafe, { standard_toilet: 'present', seating: 'present', headphones_ok: 'unknown' });

  // 5. Official, TEMPORARILY CLOSED.
  const hall = addLocation('hall', 'Fictional Market Hall', '4 Example Market, Example City', 'shopping', { verification: 'official', operational_status: 'temporarily_closed' });
  const hallA = addObservation(hall, { source: 'official', date: d(60), band: 'morning', ratings: [4, 4, 4, 4, 4, 3, 5, 4], assessor: 'fixture-assessor-1', reviewer: 'fixture-reviewer-2', notes: { sound_level: 'Loud hall.', sound_predictability: 'Frequent announcements.', lighting_level: 'Bright roof lights.', lighting_quality: 'Cool white lighting.', crowd_level: 'Busy.', smell: 'Food stalls.', visual_stimulation: 'Dense signage.', exit_refuge: 'Exit across busy floor.' } });
  const hallB = addObservation(hall, { source: 'official', date: d(75), band: 'afternoon', ratings: [4, 3, 4, 4, 5, 3, 4, 4], assessor: 'fixture-assessor-2', reviewer: 'fixture-reviewer-1', notes: { sound_level: 'Loud hall.', lighting_level: 'Bright roof lights.', lighting_quality: 'Cool white lighting.', crowd_level: 'Packed at peak.', smell: 'Food stalls.', visual_stimulation: 'Moving displays.', exit_refuge: 'Exit across busy floor.' } });
  Object.assign(locations.find((l) => l.id === hall) as Row, { official_obs_1: hallA, official_obs_2: hallB, official_approval_by: 'fixture-moderator-1', official_approval_at: ts(d(50)), official_approval_note: JSON.stringify({ v: 1, partner_reference: 'FIXTURE-REF-003', exception_reason: null }) });
  // Deliberately CONFLICTING community evidence (review finding SM-001): staff assessed the hall as loud; two visitors
  // found it quiet at other times. The two sources must never be blended or shown under each other's label.
  addObservation(hall, { source: 'community', date: d(12), band: 'morning', ratings: quick(1, 1, 1, N) });
  addObservation(hall, { source: 'community', date: d(20), band: 'evening', ratings: quick(2, 2, N, N) });
  addFacilities(hall, { accessible_toilet: 'present', step_free: 'present', seating: 'absent' }, true);

  // 6. NO DATA venue; every facility absent (variant).
  const leisure = addLocation('leisure', 'Fictional Leisure Centre', '5 Example Road, Example City', 'leisure');
  addFacilities(leisure, Object.fromEntries(FACILITY_IDS.map((f) => [f, 'absent'])) as Record<FacilityId, FacilityStatus>);

  // 7. Many community observations (>=15 => "established volume").
  const station = addLocation('station', 'Fictional Central Station', 'Example Plaza, Example City', 'transport');
  const bands: TimeBand[] = ['morning', 'midday', 'afternoon', 'evening', 'late'];
  for (let i = 0; i < 16; i++) {
    addObservation(station, { source: 'community', date: d(1 + i * 4), band: bands[i % 5] as TimeBand, mode: 'detailed', ratings: [((i % 3) + 3) as RatingOrNull, 4, 4, 3, ((i % 2) + 4) as RatingOrNull, 2, 4, 3] });
  }
  addObservation(station, { source: 'community', date: d(8), band: 'morning', ratings: quick(3, 3, 3, 3), status: 'withdrawn' });
  addFacilities(station, { accessible_toilet: 'present', step_free: 'present', seating: 'present', quiet_hours: 'absent' });

  // 8. Community hub: every facility present (variant).
  const hub = addLocation('hub', 'Fictional Community Hub', '6 Example Close, Example City', 'community_centre');
  addObservation(hub, { source: 'community', date: d(18), band: 'evening', ratings: quick(2, 2, 2, 1) });
  addFacilities(hub, Object.fromEntries(FACILITY_IDS.map((f) => [f, 'present'])) as Record<FacilityId, FacilityStatus>);

  // 9. DRAFT (from an approved suggestion): no coordinates, not public.
  const draft = addLocation('draft', 'Fictional Draft Venue', '7 Example Way, Example City', 'other', { status: 'draft', longitude: null, latitude: null });
  addFacilities(draft);

  // 10. ARCHIVED, with approved observations that must never be public.
  const archived = addLocation('archived', 'Fictional Archived Hall', '8 Example Gardens, Example City', 'community_centre', { status: 'archived' });
  addObservation(archived, { source: 'community', date: d(10), band: 'midday', ratings: quick(2, 2, 2, 2) });
  addFacilities(archived);

  // 11. Diacritics for search tests.
  const lumiere = addLocation('lumiere', 'Fictional Café Lumière','9 Example Arcade, Example City', 'cafe_restaurant');
  addObservation(lumiere, { source: 'community', date: d(7), band: 'morning', ratings: quick(2, 2, 1, 1) });
  addFacilities(lumiere, { standard_toilet: 'present' });

  // Moderation inputs.
  suggestions.push({
    id: id(), name: 'Fictional Suggested Venue', address: '10 Example Row, Example City', category: 'library',
    longitude: null, latitude: null, note: `${PRIVATE_MARKERS.suggestionNote} pending`, status: 'pending',
    resulting_location_id: null, reviewer_id: null, reviewed_at: null, review_reason: null,
    request_id: `fixture-request-s1`, payload_hash: 'fixture-hash-not-real', created_at: ts(d(4)), updated_at: ts(d(4)), version: 1, last_operation_id: null,
  });
  suggestions.push({
    id: id(), name: 'Fictional Draft Venue', address: '7 Example Way, Example City', category: 'other',
    longitude: null, latitude: null, note: '', status: 'approved',
    resulting_location_id: draft, reviewer_id: 'fixture-reviewer-1', reviewed_at: ts(d(20)), review_reason: 'verified_location',
    request_id: `fixture-request-s2`, payload_hash: 'fixture-hash-not-real', created_at: ts(d(25)), updated_at: ts(d(20)), version: 2, last_operation_id: null,
  });
  corrections.push({
    id: id(), location_id: lib, field: 'closure', note: `${PRIVATE_MARKERS.correctionText} possible closure`, status: 'pending',
    reviewer_id: null, reviewed_at: null, review_reason: null,
    request_id: 'fixture-request-c1', payload_hash: 'fixture-hash-not-real', created_at: ts(d(1)), updated_at: ts(d(1)), version: 1, last_operation_id: null,
  });

  return { today: TEST_TODAY, locations, facilities, observations, suggestions, corrections, names };
}

// ---------------------------------------------------------------------------------------------
// SQL rendering
// ---------------------------------------------------------------------------------------------

export interface Insert {
  sql: string;
  params: (string | number | null)[];
}

const ORDER: [keyof Omit<FixtureSet, 'today' | 'names'>, string][] = [
  ['locations', 'locations'],
  ['facilities', 'facilities'],
  ['observations', 'observations'],
  ['suggestions', 'suggestions'],
  ['corrections', 'corrections'],
];

/** Parameterised INSERTs in FK-safe order (locations first). Column names come from fixture keys. */
export function fixtureInserts(fx: FixtureSet = buildFixtures()): Insert[] {
  const out: Insert[] = [];
  for (const [key, table] of ORDER) {
    for (const row of fx[key]) {
      const cols = Object.keys(row);
      out.push({
        sql: `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        params: cols.map((c) => row[c] as string | number | null),
      });
    }
  }
  return out;
}

function literal(v: string | number | null): string {
  if (v === null) return 'NULL';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error('non-finite fixture number');
    return String(v);
  }
  return `'${v.replace(/'/g, "''")}'`;
}

/** Inline-literal SQL for `wrangler d1 execute --file` (local seeding only). */
export function renderSeedSql(inserts: Insert[] = fixtureInserts()): string {
  return inserts
    .map(({ sql, params }) => {
      let i = 0;
      return sql.replace(/\?/g, () => literal(params[i++] as string | number | null)) + ';';
    })
    .join('\n');
}
