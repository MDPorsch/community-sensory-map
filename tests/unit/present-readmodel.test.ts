// Covers: D04/D05 presentation (no decimals, no scores), D03 history separation (profile), D08 stale label,
//         profile read model rules (latest 20 + qualifying pair, band distributions are counts only).
import { describe, expect, it } from 'vitest';
import { CATEGORIES } from '../../packages/shared/src/framework.ts';
import { describeDimension, formatDateLong, pluralize, shortAnchor, sourceLabel } from '../../packages/shared/src/present.ts';
import { summarizeBandDistributions, summarizeDimension } from '../../packages/shared/src/aggregation.ts';
import { buildProfile, OFFICIAL_VISIT_DISPLAY_LIMIT } from '../../packages/shared/src/read-model.ts';
import type { ProfileData } from '../../packages/shared/src/db.ts';
import { buildFixtures, PRIVATE_MARKERS } from '../fixtures/index.ts';
import { profileDataFor, rowToRatings } from '../fixtures/domain.ts';
import { TODAY, cardFrom, obs } from './helpers.ts';

const sound = CATEGORIES.find((c) => c.id === 'sound_level')!;

describe('presentation helpers', () => {
  it('shortens anchors at the colon and strips trailing punctuation', () => {
    expect(shortAnchor('Quiet: low-volume conversation possible.')).toBe('Quiet');
    expect(shortAnchor('Natural daylight dominant; no visible flicker.')).toBe('Natural daylight dominant; no visible flicker');
    expect(shortAnchor('No noticeable smell.')).toBe('No noticeable smell');
  });
  it('describes dimensions in words and ranges, never as a decimal or score', () => {
    expect(describeDimension(sound, summarizeDimension([0, 0, 0, 0, 0], 2))).toBe('Not yet assessed');
    expect(describeDimension(sound, summarizeDimension([0, 3, 0, 0, 0], 0))).toBe('Quiet (2 of 5)');
    expect(describeDimension(sound, summarizeDimension([0, 2, 0, 0, 2], 0))).toBe('Quiet to Very loud (2 to 5 of 5)');
    expect(describeDimension(sound, summarizeDimension([0, 1, 1, 0, 0], 0))).not.toMatch(/\d\.\d/);
  });
  it('formats calendar dates without any time zone shift', () => {
    expect(formatDateLong('2026-11-20')).toBe('20 November 2026');
    expect(formatDateLong('2026-01-01')).toBe('1 January 2026');
  });
  it('labels sources exactly as specified', () => {
    expect(sourceLabel(cardFrom([], 'official'))).toBe('Officially assessed');
    expect(sourceLabel(cardFrom([obs({ r: { sound_level: 2 } })]))).toBe('Community-contributed');
    expect(sourceLabel(cardFrom([]))).toBe('Awaiting sensory observations');
    expect(pluralize(1, 'visit', 'visits')).toBe('1 visit');
    expect(pluralize(2, 'visit', 'visits')).toBe('2 visits');
  });
});

describe('profile read model', () => {
  const fx = buildFixtures();
  it('library: two qualifying official visits, current, community counts only, no private text', () => {
    const p = buildProfile(profileDataFor(fx, 'library'), TODAY)!;
    expect(p.official_visits).toHaveLength(2);
    expect(p.official_visits.every((v) => v.qualifying && !v.historical)).toBe(true);
    expect(p.official_visits[0]!.visit_date).toBe('2026-11-10'); // newest first
    expect(p.official_visits[0]!.public_note).toBe('Quiet reading room; busier near the entrance.');
    expect(p.review_due).toBe(false);
    expect(p.community_by_band.morning.total).toBe(1);
    expect(p.community_by_band.unknown.total).toBe(1);
    expect(p.community_by_band.morning.dimensions.sound_level).toEqual([0, 1, 0, 0, 0]);
    expect(p.facility_details).toHaveLength(9);
    const json = JSON.stringify(p);
    for (const marker of Object.values(PRIVATE_MARKERS)) expect(json).not.toContain(marker);
    for (const key of ['notes_json', 'facilities_json', 'general_note', 'reviewer', 'assessor', 'request_id', 'payload_hash']) expect(json).not.toContain(key);
  });
  it('stale official site: visits are flagged historical, summary has no current official evidence, review is due', () => {
    const p = buildProfile(profileDataFor(fx, 'park'), TODAY)!;
    expect(p.official_visits).toHaveLength(2);
    expect(p.official_visits.every((v) => v.historical)).toBe(true);
    expect(p.official.total_observations).toBe(0);
    expect(p.review_due).toBe(true);
    expect(p.review_due_reason).toBe('older_than_365_days');
    expect(p.official_reviewed_at).not.toBeNull(); // approval date is separate from visit dates
  });
  it('no-data venue: explicit empty state values, no invented numbers', () => {
    const p = buildProfile(profileDataFor(fx, 'leisure'), TODAY)!;
    expect(p.official_visits).toEqual([]);
    expect(p.community.total_observations).toBe(0);
    expect(p.last_observed).toBeNull();
    expect(p.review_due).toBe(false); // community location: no review banner
  });
  it('shows the latest 20 official visits but always retains the qualifying pair, and reports the total', () => {
    const base = profileDataFor(fx, 'library');
    const many: ProfileData['officialVisits'] = [];
    for (let i = 0; i < 25; i++) {
      many.push({ id: `v-${String(i).padStart(2, '0')}`, visit_date: `2026-0${(i % 9) + 1}-1${i % 9}`, time_band: 'midday', framework_version: '1.0', public_note: '', ratings: rowToRatings(fx.observations[0]!) });
    }
    many.push({ id: 'old-pair-a', visit_date: '2023-01-10', time_band: 'morning', framework_version: '1.0', public_note: '', ratings: many[0]!.ratings });
    const data: ProfileData = { ...base, officialVisits: many, officialVisitsTotal: many.length, latestOfficialVisit: many.reduce((a, v) => (v.visit_date > a ? v.visit_date : a), ''), extras: { ...base.extras, official_obs_1: 'old-pair-a', official_obs_2: 'v-03' } };
    const p = buildProfile(data, TODAY)!;
    expect(p.official_visits_total).toBe(26);
    expect(p.official_visits.length).toBe(OFFICIAL_VISIT_DISPLAY_LIMIT + 1);
    expect(p.official_visits.some((v) => v.visit_date === '2023-01-10' && v.qualifying && v.historical)).toBe(true);
    const dates = p.official_visits.map((v) => v.visit_date);
    expect(dates).toEqual([...dates].sort().reverse());
  });
  it('always lists the nine facilities in canonical order and fills a missing row as unknown', () => {
    const base = profileDataFor(fx, 'library');
    const shuffled = [...base.facilityDetails].reverse().filter((f) => f.facility !== 'seating');
    const p = buildProfile({ ...base, facilityDetails: shuffled }, TODAY)!;
    expect(p.facility_details.map((f) => f.facility)).toEqual(['accessible_toilet', 'standard_toilet', 'baby_change', 'seating', 'step_free', 'quiet_hours', 'staff_awareness', 'assistance_dogs', 'headphones_ok']);
    expect(p.facility_details.find((f) => f.facility === 'seating')).toEqual({ facility: 'seating', status: 'unknown', detail: '', verified_on: null });
  });
  it('is deterministic for visits on the same date (time band, then id)', () => {
    const base = profileDataFor(fx, 'library');
    const r = base.officialVisits[0]!.ratings;
    const visits = [
      { id: 'b', visit_date: '2026-11-01', time_band: 'evening' as const, framework_version: '1.0', public_note: '', ratings: r },
      { id: 'a', visit_date: '2026-11-01', time_band: 'morning' as const, framework_version: '1.0', public_note: '', ratings: r },
      { id: 'c', visit_date: '2026-11-01', time_band: 'morning' as const, framework_version: '1.0', public_note: '', ratings: r },
    ];
    const p = buildProfile({ ...base, officialVisits: visits, extras: { ...base.extras, official_obs_1: null, official_obs_2: null } }, TODAY)!;
    expect(p.official_visits.map((v) => v.time_band)).toEqual(['morning', 'morning', 'evening']);
  });
  it('band distributions are counts that never include other sources', () => {
    const list = [obs({ source: 'official', time_band: 'midday', r: { sound_level: 1 } }), obs({ time_band: 'midday', r: { sound_level: 3 } })];
    const d = summarizeBandDistributions(list, 'community', TODAY);
    expect(d.midday.total).toBe(1);
    expect(d.midday.dimensions.sound_level).toEqual([0, 0, 1, 0, 0]);
  });
});
