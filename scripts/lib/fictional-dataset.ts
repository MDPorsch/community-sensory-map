// FICTIONAL DATA, ALL MADE UP (local rehearsals of moderation and edge cases; NOT the staging site, which shows the real pilot places
// in pilot-places.ts). Fifteen fictional places laid out across Newcastle upon Tyne and Gateshead, with varied sensory
// pictures so the product can be judged on what it is for: official and community evidence kept apart, different times of day,
// quiet spaces present, absent and unknown, incomplete and conflicting information, a place with nothing yet, a stale
// assessment, a place that is temporarily closed, and a few things waiting to be reviewed.
//
// Names all start with "Fictional" and are not the names of any real venue or business; no assessment here describes a real
// place. The points are spread across the pilot area, not placed on any particular building. Nothing is a genuine observation.
import { addDays } from '../../packages/shared/src/dates.ts';
import { CATEGORY_IDS, FACILITY_IDS } from '../../packages/shared/src/framework.ts';
import type { CategoryId, FacilityId, FacilityStatus, RatingOrNull, TimeBand } from '../../packages/shared/src/framework.ts';
import { TEST_TODAY } from '../../tests/fixtures/index.ts';
import type { FixtureSet, Row } from '../../tests/fixtures/index.ts';

/** The box the coordinates below are written for (the owner's initial pilot boundary): [west, south, east, north]. */
export const REFERENCE_BOUNDS = [-1.69, 54.935, -1.55, 55.015] as const;

type Tuple = readonly [RatingOrNull, RatingOrNull, RatingOrNull, RatingOrNull, RatingOrNull, RatingOrNull, RatingOrNull, RatingOrNull];
const N = null;
/** The four quick questions: sound, light, crowds, how easy it was to step away. */
const quick = (sound: RatingOrNull, light: RatingOrNull, crowd: RatingOrNull, exit: RatingOrNull): Tuple => [sound, N, light, N, crowd, N, N, exit];

const d = (daysAgo: number): string => addDays(TEST_TODAY, -daysAgo);
const ts = (date: string, hhmm = '10:00'): string => `${date}T${hhmm}:00Z`;

export function fictionalDataset(): FixtureSet {
  let counter = 0;
  const id = (): string => `00000000-0000-4000-8000-${(++counter).toString(16).padStart(12, '0')}`;
  const locations: Row[] = [];
  const facilities: Row[] = [];
  const observations: Row[] = [];
  const suggestions: Row[] = [];
  const corrections: Row[] = [];
  const names: Record<string, string> = {};

  const place = (key: string, name: string, street: string, category: string, lon: number, lat: number, extra: Row = {}): string => {
    const locId = id();
    names[key] = locId;
    locations.push({
      id: locId, name, address: `${street}, ${lat > 54.966 ? 'Newcastle upon Tyne' : 'Gateshead'} (made-up address)`, category, longitude: lon, latitude: lat,
      status: 'published', verification: 'community', operational_status: 'open', public_summary: '', refuge_status: 'unknown', refuge_note: '', refuge_verified_on: null,
      official_approval_by: null, official_approval_at: null, official_approval_note: null, official_obs_1: null, official_obs_2: null,
      created_at: ts(d(120)), updated_at: ts(d(3)), version: 1, last_operation_id: null, ...extra,
    });
    return locId;
  };

  const facility = (locId: string, over: Partial<Record<FacilityId, FacilityStatus>> = {}, checked = false): void => {
    for (const f of FACILITY_IDS) {
      const status = over[f] ?? 'unknown';
      facilities.push({ location_id: locId, facility: f, status, detail: '', verified_on: checked && status !== 'unknown' ? d(30) : null, source_note: checked && status !== 'unknown' ? 'Made-up source note.' : null });
    }
  };

  const observe = (locId: string, o: { source: 'community' | 'official'; date: string; band: TimeBand; ratings: Tuple; status?: string; mode?: 'quick' | 'detailed'; weather?: string; notes?: Record<string, string>; publicNote?: string; assessor?: string; reviewer?: string; general?: string }): string => {
    const oid = id();
    const status = o.status ?? 'approved';
    const official = o.source === 'official';
    const row: Row = {
      id: oid, location_id: locId, source: o.source, framework_version: '1.0', visit_date: o.date, time_band: o.band, weather: o.weather ?? '', unusual_conditions: official ? 'None' : '',
      notes_json: JSON.stringify(o.notes ?? {}), facilities_json: '{}', general_note: o.general ?? '', mode: o.mode ?? (official ? 'detailed' : 'quick'), status,
      assessor_id: official ? (o.assessor ?? 'staging-assessor-1') : null, reviewer_id: status === 'approved' ? (o.reviewer ?? 'staging-reviewer-1') : null,
      reviewed_at: status === 'approved' ? ts(addDays(o.date, 2)) : null, review_reason: status === 'approved' ? 'valid_observation' : null, public_note: o.publicNote ?? '',
      request_id: official ? null : `staging-seed-${oid.slice(-6)}`, payload_hash: official ? null : 'staging-seed-not-real', created_at: ts(o.date), updated_at: ts(o.date), version: 1, last_operation_id: null,
    };
    CATEGORY_IDS.forEach((c: CategoryId, i) => (row[c] = o.ratings[i] as RatingOrNull));
    observations.push(row);
    return oid;
  };

  /** Two assessments by two assessors on different days at different times, approved by two reviewers, then the place made official. */
  const official = (locId: string, a: { date: string; band: TimeBand; ratings: Tuple }, b: { date: string; band: TimeBand; ratings: Tuple }, note: string, weather = ''): void => {
    const notes = { smell: 'Nothing noticeable (made-up note).', exit_refuge: 'A calmer area is easy to reach (made-up note).' };
    const first = observe(locId, { source: 'official', ...a, assessor: 'staging-assessor-1', reviewer: 'staging-reviewer-2', notes, publicNote: note, weather });
    const second = observe(locId, { source: 'official', ...b, assessor: 'staging-assessor-2', reviewer: 'staging-reviewer-1', notes, weather });
    Object.assign(locations.find((l) => l['id'] === locId) as Row, { verification: 'official', official_obs_1: first, official_obs_2: second, official_approval_by: 'staging-moderator-1', official_approval_at: ts(d(10)), official_approval_note: JSON.stringify({ v: 1, partner_reference: 'STAGING-SEED-MADE-UP', exception_reason: null }) });
  };

  // ---- Newcastle upon Tyne (north of the river) --------------------------------------------------------------------------
  const readingRoom = place('readingRoom', 'Fictional Reading Room Library', '1 Made-up Street', 'library', -1.6195, 54.9785, { refuge_status: 'present', refuge_note: 'A quiet room off the main hall (made-up).', refuge_verified_on: d(25) });
  official(readingRoom, { date: d(18), band: 'midday', ratings: [2, 1, 3, 2, 2, 1, 2, 1] }, { date: d(40), band: 'evening', ratings: [2, 2, 3, 2, 2, 1, 2, 2] }, 'Quiet reading room; a little busier near the entrance.');
  observe(readingRoom, { source: 'community', date: d(4), band: 'morning', ratings: quick(2, 3, 1, 1) });
  observe(readingRoom, { source: 'community', date: d(11), band: 'afternoon', ratings: quick(3, 3, 2, 2) });
  observe(readingRoom, { source: 'community', date: d(2), band: 'afternoon', ratings: quick(2, 3, 2, N), status: 'pending', general: 'Made-up note for review practice.' });
  facility(readingRoom, { accessible_toilet: 'present', standard_toilet: 'present', seating: 'present', step_free: 'present', quiet_hours: 'absent', staff_awareness: 'present', assistance_dogs: 'present', headphones_ok: 'present', baby_change: 'absent' }, true);

  const quietCorner = place('quietCorner', 'Fictional Quiet Corner Café', '14 Made-up Lane', 'cafe_restaurant', -1.605, 54.984, { refuge_status: 'absent', refuge_note: 'Small, open plan (made-up).', refuge_verified_on: d(40) });
  for (const [days, band, r] of [[3, 'morning', quick(2, 2, 1, 1)], [9, 'midday', quick(4, 3, 5, 3)], [15, 'midday', quick(4, 3, 4, 3)], [22, 'afternoon', quick(3, 2, 3, 2)], [30, 'morning', quick(2, 2, 2, 1)]] as const) observe(quietCorner, { source: 'community', date: d(days), band, ratings: r });
  observe(quietCorner, { source: 'community', date: d(1), band: 'midday', ratings: quick(4, N, 4, N), status: 'pending', general: 'Made-up note for review practice.' });
  facility(quietCorner, { standard_toilet: 'present', seating: 'present', step_free: 'absent' });

  const riversideGardens = place('riversideGardens', 'Fictional Riverside Gardens', 'Made-up Riverside Walk', 'park_garden', -1.642, 54.99, { refuge_status: 'present', refuge_note: 'A sheltered seating area away from the main path (made-up).', refuge_verified_on: d(20) });
  official(riversideGardens, { date: d(24), band: 'morning', ratings: [1, 1, 5, 1, 1, 2, 1, 1] }, { date: d(52), band: 'afternoon', ratings: [2, 2, 5, 1, 2, 2, 1, 2] }, 'Open and bright; quieter in the morning. Busier on dry weekends.', 'Dry, mild');
  observe(riversideGardens, { source: 'community', date: d(6), band: 'afternoon', ratings: quick(2, 5, 3, 2) });
  facility(riversideGardens, { standard_toilet: 'present', seating: 'present', step_free: 'present', accessible_toilet: 'unknown' }, true);

  const arcade = place('arcade', 'Fictional Arcade Market Hall', '3 Made-up Arcade', 'shopping', -1.614, 54.9745, { refuge_status: 'absent', refuge_note: 'No separate quiet area (made-up).', refuge_verified_on: d(35) });
  for (const [days, band, r] of [[2, 'morning', quick(2, 3, 1, 1)], [5, 'midday', quick(5, 4, 5, 4)], [8, 'midday', quick(5, 4, 4, 4)], [13, 'afternoon', quick(4, 4, 4, 3)], [17, 'evening', quick(3, 3, 3, 2)], [21, 'midday', quick(5, 4, 5, 4)], [27, 'morning', quick(2, 3, 2, 1)], [33, 'afternoon', quick(4, 3, 4, 3)]] as const) observe(arcade, { source: 'community', date: d(days), band, ratings: r });
  facility(arcade, { accessible_toilet: 'present', step_free: 'present', seating: 'absent', quiet_hours: 'absent' });

  const interchange = place('interchange', 'Fictional Central Interchange', 'Made-up Interchange Plaza', 'transport', -1.6035, 54.9715);
  for (const [days, band, rating] of [[4, 'morning', 5], [9, 'morning', 5], [14, 'midday', 2], [20, 'late', 2], [26, 'evening', 5]] as const) observe(interchange, { source: 'community', date: d(days), band, ratings: [rating, N, 4, N, rating === 5 ? 5 : 2, N, N, N], mode: 'detailed' });
  facility(interchange, { accessible_toilet: 'present', step_free: 'present', seating: 'present' });

  const gallery = place('gallery', 'Fictional Gallery of Everyday Things', '9 Made-up Square', 'museum_gallery', -1.59, 54.98, { refuge_status: 'present', refuge_note: 'A quiet room with seating (made-up).', refuge_verified_on: d(15) });
  official(gallery, { date: d(14), band: 'morning', ratings: [1, 1, 2, 1, 1, 1, 2, 1] }, { date: d(36), band: 'afternoon', ratings: [2, 1, 2, 1, 2, 1, 2, 1] }, 'Calm galleries with soft lighting; the entrance hall can echo.');
  observe(gallery, { source: 'community', date: d(7), band: 'afternoon', ratings: quick(2, 2, 2, 1) });
  facility(gallery, { accessible_toilet: 'present', standard_toilet: 'present', seating: 'present', step_free: 'present', quiet_hours: 'present', staff_awareness: 'present', assistance_dogs: 'present', headphones_ok: 'present', baby_change: 'present' }, true);

  const hub = place('hub', 'Fictional Neighbourhood Hub', '22 Made-up Close', 'community_centre', -1.66, 54.978);
  observe(hub, { source: 'community', date: d(10), band: 'evening', ratings: quick(3, N, N, N) });
  observe(hub, { source: 'community', date: d(19), band: 'unknown', ratings: quick(4, N, N, N) });
  facility(hub, { standard_toilet: 'present' });

  const swim = place('swim', 'Fictional Swim and Fitness Centre', '5 Made-up Way', 'leisure', -1.575, 54.99, { operational_status: 'temporarily_closed' });
  for (const [days, band, r] of [[12, 'morning', quick(4, 4, 3, 3)], [18, 'evening', quick(5, 4, 5, 4)], [25, 'evening', quick(2, 3, 2, 2)]] as const) observe(swim, { source: 'community', date: d(days), band, ratings: r });
  facility(swim, { accessible_toilet: 'present', step_free: 'present', baby_change: 'present' });

  place('courtyardCafe', 'Fictional Courtyard Café', '8 Made-up Yard', 'cafe_restaurant', -1.63, 54.969); // nothing recorded yet: the honest "no information" case
  facility(names['courtyardCafe'] as string);

  // ---- Gateshead (south of the river) ------------------------------------------------------------------------------------
  const southbank = place('southbank', 'Fictional Southbank Library', '2 Made-up Road', 'library', -1.6, 54.95);
  for (const [days, band, r] of [[5, 'morning', quick(1, 2, 1, 1)], [12, 'morning', quick(2, 2, 1, 1)], [19, 'afternoon', quick(2, 3, 2, 2)]] as const) observe(southbank, { source: 'community', date: d(days), band, ratings: r });
  facility(southbank, { standard_toilet: 'present', seating: 'present' });

  const hilltop = place('hilltop', 'Fictional Hilltop Park', 'Made-up Hill Road', 'park_garden', -1.635, 54.942, { refuge_status: 'absent', refuge_note: 'Open ground with no shelter (made-up).', refuge_verified_on: d(60) });
  observe(hilltop, { source: 'community', date: d(8), band: 'afternoon', ratings: quick(2, 5, 1, 2) });
  observe(hilltop, { source: 'community', date: d(23), band: 'morning', ratings: quick(1, 5, 1, 1) });
  facility(hilltop, { standard_toilet: 'absent', seating: 'present' });

  const foundry = place('foundry', 'Fictional Old Foundry Arts Space', '6 Made-up Works', 'museum_gallery', -1.585, 54.956, { refuge_status: 'present', refuge_note: 'A small quiet room, ask at the desk (made-up).', refuge_verified_on: d(45) });
  observe(foundry, { source: 'community', date: d(9), band: 'afternoon', ratings: quick(3, 2, 2, 2) });
  observe(foundry, { source: 'community', date: d(31), band: 'evening', ratings: quick(4, N, 4, N) });
  facility(foundry, { accessible_toilet: 'present', step_free: 'absent' });

  const southside = place('southside', 'Fictional Southside Community Centre', '31 Made-up Terrace', 'community_centre', -1.62, 54.947);
  for (const [days, band, r] of [[6, 'evening', quick(2, 2, 2, 1)], [14, 'evening', quick(3, 2, 3, 2)], [28, 'afternoon', quick(2, 2, 1, 1)]] as const) observe(southside, { source: 'community', date: d(days), band, ratings: r });
  facility(southside, Object.fromEntries(FACILITY_IDS.map((f) => [f, 'present'])) as Record<FacilityId, FacilityStatus>);

  const halfway = place('halfway', 'Fictional Halfway Station', 'Made-up Station Approach', 'transport', -1.605, 54.939);
  observe(halfway, { source: 'community', date: d(3), band: 'unknown', ratings: quick(4, N, 4, N) });
  observe(halfway, { source: 'community', date: d(16), band: 'morning', ratings: quick(3, 3, N, N) });
  facility(halfway, { step_free: 'present', seating: 'present' });

  const retail = place('retail', 'Fictional Retail Court', '40 Made-up Centre', 'shopping', -1.65, 54.952, { refuge_status: 'unknown' });
  official(retail, { date: d(500), band: 'morning', ratings: [3, 3, 4, 3, 3, 2, 4, 3] }, { date: d(520), band: 'afternoon', ratings: [4, 3, 4, 3, 4, 2, 4, 3] }, 'Busy shopping space with bright lighting.');
  observe(retail, { source: 'community', date: d(20), band: 'midday', ratings: quick(4, 4, 4, 3) });
  facility(retail, { accessible_toilet: 'present', step_free: 'present' }, true);

  // ---- Waiting to be reviewed (so the team area has something real to practise on) ---------------------------------------
  const pending = (n: number, r: Partial<Row>): void =>
    void suggestions.push({ id: id(), name: '', address: '', category: 'other', longitude: null, latitude: null, note: '', status: 'pending', resulting_location_id: null, reviewer_id: null, reviewed_at: null, review_reason: null, request_id: `staging-seed-s${n}`, payload_hash: 'staging-seed-not-real', created_at: ts(d(n + 1)), updated_at: ts(d(n + 1)), version: 1, last_operation_id: null, ...r });
  pending(1, { name: 'Fictional Allotment Gardens', address: 'Made-up Allotment Lane, Gateshead (made-up address)', category: 'park_garden', note: 'Made-up suggestion for review practice.' });
  pending(2, { name: 'Fictional Pop-up Reading Corner', address: 'Made-up Market Street, Newcastle upon Tyne (made-up address)', category: 'library' });
  corrections.push({ id: id(), location_id: names['swim'] as string, field: 'closure', note: 'Made-up correction for review practice: it may have reopened.', status: 'pending', reviewer_id: null, reviewed_at: null, review_reason: null, request_id: 'staging-seed-c1', payload_hash: 'staging-seed-not-real', created_at: ts(d(1)), updated_at: ts(d(1)), version: 1, last_operation_id: null });

  return { today: TEST_TODAY, locations, facilities, observations, suggestions, corrections, names };
}
