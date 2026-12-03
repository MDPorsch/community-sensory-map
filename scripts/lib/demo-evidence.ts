// SIMULATED sensory evidence for the DEMONSTRATION environment, laid over the 15 real pilot places (pilot-places.ts).
//
// Nothing here is a real assessment, visit or report. It exists so a project team can see the finished product working: the real
// database, the real rating framework, aggregation, filtering, validation and moderation, with enough evidence to look like a
// live service. Every row is tagged so it can never be mistaken for, or migrate into, genuine data:
//  - ids start `20000000-0000-4000-8000-`; request ids start `demo-seed-`; staff ids start `demo-`;
//  - the structured assessments are source = "official" ONLY because that is the framework's name for an assessor's structured
//    visit; the places themselves stay verification = "community" (never "officially verified"), and a demonstration deployment
//    labels every observation "simulated" on the page (DEMO_MODE);
//  - structured assessments, visitor contributions and the venues' own published information stay in separate tables and sources.
// Generated deterministically from a seed per place: the same run gives the same demonstration every time.
import { addDays } from '../../packages/shared/src/dates.ts';
import { CATEGORY_IDS } from '../../packages/shared/src/framework.ts';
import type { CategoryId, RatingOrNull, TimeBand } from '../../packages/shared/src/framework.ts';
import type { FixtureSet, Row } from '../../tests/fixtures/index.ts';
import { PILOT_PLACES, pilotId } from './pilot-places.ts';

export const DEMO_ID_PREFIX = '20000000-0000-4000-8000-';
export const DEMO_REQUEST_PREFIX = 'demo-seed-';
export const DEMO_STAFF_PREFIX = 'demo-';

type Dim = (typeof CATEGORY_IDS)[number];
interface Base { sound: number; light: number; crowd: number; predict: number; quality: number; smell: number; visual: number; exit: number }
/** Sound, light, crowds, how predictable the sound is, the quality of the light, smell, visual activity, ease of leaving. */
const B = (sound: number, light: number, crowd: number, predict: number, quality: number, smell: number, visual: number, exit: number): Base => ({ sound, light, crowd, predict, quality, smell, visual, exit });
type Profile = {
  /** Typical level (1-5) for each of the eight characteristics, named so none can be mixed up. */
  base: Base;
  /** How many approved visitor reports this place has. */
  reports: number;
  /** Which times of day people tend to visit (morning, midday, afternoon, evening, late). */
  bands: readonly [number, number, number, number, number];
  /** How much busier and louder the middle of the day is (added to sound and crowds). */
  midday: number;
  /** Share of reports that differ sharply from the usual picture (an event, a school group, quiet hours). */
  conflict: number;
  /**
   * A place whose visits agree: every report is detailed (all eight characteristics rated) and each rating stays inside the range
   * (low 1-2, middle 3, high 4-5) of its usual level, though it still moves within that range across times and days. The product's
   * filters only match a place when EVERY report agrees, so consistent places are what the preference filters can find; the others
   * ("varies") are deliberately mixed and are, correctly, never matched by a narrow choice.
   */
  consistent?: boolean;
};

const PROFILES: Record<string, Profile> = {
  'city-library': { base: B(2, 2, 2, 2, 2, 1, 2, 2), reports: 12, bands: [3, 4, 4, 1, 0], midday: 0.7, conflict: 0, consistent: true },
  laing: { base: B(2, 2, 2, 2, 2, 1, 3, 2), reports: 10, bands: [3, 4, 3, 0, 0], midday: 0.5, conflict: 0, consistent: true },
  'great-north-museum': { base: B(3, 3, 3, 3, 3, 1, 4, 3), reports: 11, bands: [2, 5, 3, 0, 0], midday: 1.1, conflict: 0.5 },
  'discovery-museum': { base: B(3, 2, 3, 3, 3, 2, 4, 3), reports: 8, bands: [2, 4, 3, 0, 0], midday: 0.9, conflict: 0, consistent: true },
  'eldon-square': { base: B(4, 4, 4, 4, 4, 3, 4, 3), reports: 18, bands: [3, 5, 5, 2, 0], midday: 0.9, conflict: 0.3 },
  'grainger-market': { base: B(4, 3, 4, 3, 3, 4, 4, 3), reports: 16, bands: [3, 6, 4, 0, 0], midday: 0.8, conflict: 0.2 },
  'central-station': { base: B(4, 4, 4, 5, 4, 3, 4, 3), reports: 20, bands: [4, 4, 4, 4, 1], midday: 0.5, conflict: 0, consistent: true },
  'exhibition-park': { base: B(2, 5, 2, 3, 1, 1, 2, 1), reports: 9, bands: [3, 3, 4, 1, 0], midday: 0.6, conflict: 0, consistent: true },
  'life-science-centre': { base: B(3, 3, 3, 3, 3, 1, 4, 4), reports: 6, bands: [1, 3, 2, 0, 0], midday: 1.0, conflict: 0, consistent: true },
  baltic: { base: B(2, 4, 2, 2, 4, 1, 3, 2), reports: 10, bands: [2, 4, 3, 1, 0], midday: 0.6, conflict: 0, consistent: true },
  glasshouse: { base: B(3, 3, 3, 3, 2, 1, 3, 3), reports: 8, bands: [1, 2, 2, 4, 1], midday: 0.9, conflict: 1.0 },
  'gateshead-central-library': { base: B(2, 3, 1, 2, 3, 1, 2, 2), reports: 5, bands: [2, 2, 1, 0, 0], midday: 0.4, conflict: 0, consistent: true },
  'saltwell-park': { base: B(2, 5, 2, 3, 1, 1, 2, 1), reports: 9, bands: [3, 3, 4, 1, 0], midday: 0.6, conflict: 0.6 },
  'gateshead-interchange': { base: B(4, 3, 4, 5, 4, 4, 3, 3), reports: 5, bands: [2, 1, 1, 0, 0], midday: 0.4, conflict: 0, consistent: true },
  shipley: { base: B(1, 2, 1, 1, 2, 1, 2, 1), reports: 4, bands: [1, 2, 1, 0, 0], midday: 0.2, conflict: 0, consistent: true },
};

const BAND_ORDER = ['morning', 'midday', 'afternoon', 'evening', 'late'] as const;
const WEATHER = ['Dry', 'Dry and mild', 'Light rain', 'Cold and bright', 'Overcast', 'Windy'] as const;
const CONDITIONS = ['None', 'None', 'None', 'School holiday', 'Weekend', 'An event was on'] as const;

/** Small, fast, seedable generator (mulberry32): a given place always gets the same evidence. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BASE_OF: Record<Dim, (b: Base) => number> = {
  sound_level: (b) => b.sound, sound_predictability: (b) => b.predict, lighting_level: (b) => b.light, lighting_quality: (b) => b.quality,
  crowd_level: (b) => b.crowd, smell: (b) => b.smell, visual_stimulation: (b) => b.visual, exit_refuge: (b) => b.exit,
};

const clamp = (n: number): 1 | 2 | 3 | 4 | 5 => Math.max(1, Math.min(5, Math.round(n))) as 1 | 2 | 3 | 4 | 5;

export function demoEvidence(today: string): FixtureSet {
  let counter = 0;
  const id = (): string => `${DEMO_ID_PREFIX}${(++counter).toString(16).padStart(12, '0')}`;
  const observations: Row[] = [];
  const suggestions: Row[] = [];
  const corrections: Row[] = [];
  const names: Record<string, string> = {};
  const stamp = (date: string, hhmm = '11:00'): string => `${date}T${hhmm}:00Z`;

  const ratingsFor = (p: Profile, band: TimeBand, r: () => number, detailed: boolean, spread: number, event: 'low' | 'high' | null = null): Record<Dim, RatingOrNull> => {
    const mid = band === 'midday' || band === 'afternoon' ? p.midday : band === 'morning' ? -p.midday * 0.5 : band === 'evening' ? p.midday * 0.3 : -0.2;
    // An event, a school group, a quiet hour: the opposite end of the usual picture. A place with conflicts always has some, at fixed
    // positions, so the demonstration never depends on chance for them; the rest are random.
    const rolled = r() < p.conflict * 0.6;
    const sharp: 'low' | 'high' | null = event ?? (rolled ? (p.base.sound >= 3 ? 'low' : 'high') : null);
    const out = {} as Record<Dim, RatingOrNull>;
    CATEGORY_IDS.forEach((c: CategoryId) => {
      const base = BASE_OF[c](p.base);
      // A consistent place keeps to one range (low, middle or high) but moves clearly inside it as the day goes on.
      const amp = p.consistent === true ? 2 : 1;
      const timey = (c === 'sound_level' || c === 'crowd_level' ? mid : c === 'sound_predictability' ? mid * 0.3 : 0) * amp;
      const subjective = c === 'lighting_quality' || c === 'smell' || c === 'visual_stimulation' ? 0.35 : 0;
      const noise = (r() + r() - 1) * (spread + subjective);
      let v = base + timey + noise;
      if (sharp !== null && (c === 'sound_level' || c === 'crowd_level')) v = sharp === 'low' ? 1 + r() * 0.4 : 4.6 + r() * 0.4;
      if (p.consistent === true) {
        // stay inside the range of the usual level (low 1-2, middle 3, high 4-5)
        const lo = base <= 2 ? 1 : base === 3 ? 3 : 4;
        const hi = base <= 2 ? 2 : base === 3 ? 3 : 5;
        out[c] = clamp(Math.max(lo, Math.min(hi, Math.round(v))));
      } else out[c] = clamp(v);
    });
    if (detailed) return out;
    // A quick report answers the four main questions and may skip any of them.
    for (const c of CATEGORY_IDS) {
      const keep = c === 'sound_level' || c === 'lighting_level' || c === 'crowd_level' || c === 'exit_refuge';
      if (!keep || r() < 0.08) out[c] = null;
    }
    if (CATEGORY_IDS.every((c) => out[c] === null)) out.sound_level = clamp(p.base.sound);
    return out;
  };

  const baseRow = (locationId: string, date: string, band: TimeBand, ratings: Record<Dim, RatingOrNull>): Row => ({
    id: id(), location_id: locationId, framework_version: '1.0', visit_date: date, time_band: band, weather: '', unusual_conditions: '',
    notes_json: '{}', facilities_json: '{}', general_note: '', public_note: '', review_reason: null, reviewed_at: null, reviewer_id: null,
    payload_hash: null, request_id: null, created_at: stamp(date), updated_at: stamp(date), version: 1, last_operation_id: null, ...ratings,
  });

  PILOT_PLACES.forEach((place, index) => {
    const locationId = pilotId(index);
    names[place.key] = locationId;
    const p = PROFILES[place.key] as Profile;
    const r = rng(0x5eed + index * 7919);

    // ---- Two structured assessments: different days, different times of day, different assessors, a different reviewer each ----
    const firstBand = BAND_ORDER[Math.floor(r() * 2)] as TimeBand; // morning or midday
    const secondBand = BAND_ORDER[2 + Math.floor(r() * 2)] as TimeBand; // afternoon or evening
    const d1 = addDays(today, -(18 + Math.floor(r() * 40)));
    const d2 = addDays(d1, -(21 + Math.floor(r() * 60)));
    ([[d1, firstBand, 1], [d2, secondBand, 2]] as const).forEach(([date, band, n]) => {
      const row = baseRow(locationId, date, band, ratingsFor(p, band, r, true, 0.25));
      Object.assign(row, {
        source: 'official', mode: 'detailed', status: 'approved', assessor_id: `${DEMO_STAFF_PREFIX}assessor-${n}`, reviewer_id: `${DEMO_STAFF_PREFIX}reviewer-${3 - n}`,
        reviewed_at: stamp(addDays(date, 2)), review_reason: 'valid_observation', weather: WEATHER[Math.floor(r() * WEATHER.length)] as string, unusual_conditions: 'None',
        public_note: `Simulated assessment for the demonstration (${band}).`, notes_json: JSON.stringify({ smell: 'Simulated private note.' }),
      });
      observations.push(row);
    });

    // ---- Approved visitor reports: a realistic spread of times, days and detail ---------------------------------------------
    const weights = p.bands;
    const total = weights.reduce((s, w) => s + w, 0);
    for (let k = 0; k < p.reports; k += 1) {
      let pick = r() * total;
      let band: TimeBand = 'morning';
      for (let b = 0; b < 5; b += 1) {
        pick -= weights[b] as number;
        if (pick <= 0) {
          band = BAND_ORDER[b] as TimeBand;
          break;
        }
      }
      const date = addDays(today, -(3 + Math.floor(r() * 190)));
      const detailed = r() < 0.35 || p.consistent === true;
      const event = p.conflict > 0 ? (k % 10 === 1 ? 'low' : k % 10 === 6 ? 'high' : null) : null;
      const row = baseRow(locationId, date, band, ratingsFor(p, band, r, detailed, 0.4, event));
      Object.assign(row, {
        source: 'community', mode: detailed ? 'detailed' : 'quick', status: 'approved', assessor_id: null, reviewer_id: `${DEMO_STAFF_PREFIX}reviewer-${1 + (k % 2)}`,
        reviewed_at: stamp(addDays(date, 1 + Math.floor(r() * 3))), review_reason: 'valid_observation',
        weather: r() < 0.5 ? (WEATHER[Math.floor(r() * WEATHER.length)] as string) : '', unusual_conditions: r() < 0.25 ? (CONDITIONS[Math.floor(r() * CONDITIONS.length)] as string) : '',
        general_note: r() < 0.2 ? 'Simulated private note.' : '', request_id: `${DEMO_REQUEST_PREFIX}${counter.toString(16).padStart(6, '0')}`, payload_hash: 'demo-seed-not-real',
      });
      observations.push(row);
    }
  });

  // ---- About ten contributions waiting for a moderator: the queue is never empty in the demonstration -------------------------------
  const waiting = ['city-library', 'great-north-museum', 'eldon-square', 'grainger-market', 'central-station', 'exhibition-park', 'baltic', 'glasshouse', 'saltwell-park', 'life-science-centre'];
  waiting.forEach((key, n) => {
    const index = PILOT_PLACES.findIndex((x) => x.key === key);
    const p = PROFILES[key] as Profile;
    const r = rng(0xbeef + n * 104729);
    const band = BAND_ORDER[Math.floor(r() * 4)] as TimeBand;
    const date = addDays(today, -(1 + (n % 6)));
    const row = baseRow(pilotId(index), date, band, ratingsFor(p, band, r, n % 3 === 0, 0.5));
    Object.assign(row, {
      source: 'community', mode: n % 3 === 0 ? 'detailed' : 'quick', status: 'pending', assessor_id: null, general_note: 'Simulated contribution waiting for review.',
      request_id: `${DEMO_REQUEST_PREFIX}p${n.toString(16).padStart(5, '0')}`, payload_hash: 'demo-seed-not-real',
    });
    observations.push(row);
  });

  // ---- Three example suggestions and three example correction requests (nothing changes until a person reviews them) ------------------
  const suggestion = (n: number, name: string, address: string, category: string, note: string): void =>
    void suggestions.push({ id: id(), name, address, category, longitude: null, latitude: null, note, status: 'pending', resulting_location_id: null, reviewer_id: null, reviewed_at: null, review_reason: null, request_id: `${DEMO_REQUEST_PREFIX}s${n}`, payload_hash: 'demo-seed-not-real', created_at: stamp(addDays(today, -(n + 1))), updated_at: stamp(addDays(today, -(n + 1))), version: 1, last_operation_id: null });
  suggestion(1, 'Jesmond Dene', 'Jesmond Dene Road, Newcastle upon Tyne', 'park_garden', 'Simulated suggestion for the demonstration: a wooded valley park.');
  suggestion(2, 'Hatton Gallery', 'Newcastle University, Newcastle upon Tyne', 'museum_gallery', 'Simulated suggestion for the demonstration.');
  suggestion(3, 'Gateshead Millennium Bridge viewing area', 'Gateshead Quays, Gateshead', 'other', 'Simulated suggestion for the demonstration.');
  const correction = (n: number, key: string, field: string, note: string): void => {
    const index = PILOT_PLACES.findIndex((x) => x.key === key);
    corrections.push({ id: id(), location_id: pilotId(index), field, note, status: 'pending', reviewer_id: null, reviewed_at: null, review_reason: null, request_id: `${DEMO_REQUEST_PREFIX}c${n}`, payload_hash: 'demo-seed-not-real', created_at: stamp(addDays(today, -n)), updated_at: stamp(addDays(today, -n)), version: 1, last_operation_id: null });
  };
  correction(1, 'laing', 'facility', 'Simulated correction request for the demonstration: a facility may have changed.');
  correction(2, 'discovery-museum', 'closure', 'Simulated correction request for the demonstration: a gallery may be closed.');
  correction(3, 'eldon-square', 'sensory', 'Simulated correction request for the demonstration: the quiet hour may have changed.');

  return { today, locations: [], facilities: [], observations, suggestions, corrections, names };
}
