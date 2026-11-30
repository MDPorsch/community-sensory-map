// Covers: D03 (approved/framework/published/window rules, null is not zero), D04 (histogram medians),
//         D05 (source split, per-dimension vs per-submission counts), D07 (refuge/facilities not inferred),
//         D08 (stale label is visit-based; archive/closure behaviour).
import { describe, expect, it } from 'vitest';
import {
  buildPublicCards, evidenceVolume, medianFromDistribution, reviewDue, selectEvidence, summarizeDimension, summarizeEvidence,
} from '../../packages/shared/src/aggregation.ts';
import type { Distribution } from '../../packages/shared/src/aggregation.ts';
import { buildFixtures } from '../fixtures/index.ts';
import { toDomain } from '../fixtures/domain.ts';
import { TODAY, cardFrom, fixtureCards, obs } from './helpers.ts';

describe('D04: histogram medians', () => {
  it.each([
    [[0, 2, 0, 0, 2], 2, 5], // spec vector: extreme conflict, two middle categories
    [[1, 0, 0, 0, 0], 1, 1],
    [[0, 2, 2, 0, 0], 2, 3], // even count straddling two categories
    [[1, 1, 1, 0, 0], 2, 2], // odd count
    [[0, 0, 0, 0, 5], 5, 5],
    [[1, 1, 0, 1, 1], 2, 4], // n=4: positions 2 and 3
    [[2, 0, 0, 0, 1], 1, 1], // n=3: position 2 is a 1
  ] as [Distribution, number, number][])('%j has median %i..%i', (dist, low, high) => {
    expect(medianFromDistribution(dist)).toEqual({ low, high });
  });
  it('has no median when nothing was rated', () => {
    expect(medianFromDistribution([0, 0, 0, 0, 0])).toBeNull();
    const s = summarizeDimension([0, 0, 0, 0, 0], 3);
    expect(s).toEqual({ count: 0, unknown_count: 3, min: null, max: null, median_low: null, median_high: null, distribution: [0, 0, 0, 0, 0], mask: 0 });
  });
  it('reports min, max, mask and distribution without averaging', () => {
    const s = summarizeDimension([0, 2, 0, 0, 2], 1);
    expect(s).toMatchObject({ count: 4, unknown_count: 1, min: 2, max: 5, median_low: 2, median_high: 5, distribution: [0, 2, 0, 0, 2], mask: 0b10010 });
    expect(s).not.toHaveProperty('mean');
    expect(s).not.toHaveProperty('average');
  });
});

describe('D03: eligibility', () => {
  const base = { r: { sound_level: 2 as const } };
  it('counts only approved observations', () => {
    const list = ['pending', 'rejected', 'withdrawn'].map((status) => obs({ ...base, status: status as 'pending' }));
    expect(summarizeEvidence([...list, obs(base)], 'community', TODAY).total_observations).toBe(1);
  });
  it('counts only the current framework version', () => {
    const e = summarizeEvidence([obs({ ...base, framework_version: '0.9' }), obs(base)], 'community', TODAY);
    expect(e.total_observations).toBe(1);
  });
  it('applies the inclusive 365-day window at both ends', () => {
    const e = summarizeEvidence([
      obs({ ...base, visit_date: '2025-11-30' }), // first day inside
      obs({ ...base, visit_date: '2025-11-29' }), // 366 days ago: out
      obs({ ...base, visit_date: '2026-11-30' }), // today: in
      obs({ ...base, visit_date: '2026-12-01' }), // future: out
    ], 'community', TODAY);
    expect(e.total_observations).toBe(2);
    expect(e.latest_observed).toBe('2026-11-30');
  });
  it('records null as unknown, not as zero or a rating', () => {
    const e = summarizeEvidence([obs({ r: { sound_level: 3 } }), obs({ r: { sound_level: null, crowd_level: 2 } })], 'community', TODAY);
    expect(e.overall.sound_level).toMatchObject({ count: 1, unknown_count: 1, distribution: [0, 0, 1, 0, 0], min: 3, max: 3 });
    expect(e.overall.crowd_level).toMatchObject({ count: 1, unknown_count: 1 });
  });
  it('excludes draft and archived locations from public cards, keeps closure state', () => {
    const { cards, ids } = fixtureCards();
    const published = cards.map((c) => c.id);
    expect(published).not.toContain(ids['draft']);
    expect(published).not.toContain(ids['archived']);
    expect(cards).toHaveLength(9);
    expect(cards.find((c) => c.id === ids['hall'])?.operational_status).toBe('temporarily_closed');
  });
  it('never emits observations of non-published locations even if approved', () => {
    const fx = buildFixtures();
    const d = toDomain(fx);
    const cards = buildPublicCards(d.locations, d.facilities, d.observations, TODAY);
    expect(cards.find((c) => c.id === fx.names['archived'])).toBeUndefined();
  });
});

describe('D05: sources are separate; counts are contributions, not people', () => {
  it('keeps official and community apart and never blends them', () => {
    const list = [
      obs({ source: 'official', r: { sound_level: 1 } }),
      obs({ source: 'community', r: { sound_level: 5 } }),
      obs({ source: 'community', r: { sound_level: 5 } }),
    ];
    const official = summarizeEvidence(list, 'official', TODAY);
    const community = summarizeEvidence(list, 'community', TODAY);
    expect(official.overall.sound_level.distribution).toEqual([1, 0, 0, 0, 0]);
    expect(community.overall.sound_level.distribution).toEqual([0, 0, 0, 0, 2]);
    expect(official.total_observations + community.total_observations).toBe(3);
  });
  it('separates per-dimension counts from per-submission counts', () => {
    const e = summarizeEvidence([
      obs({ r: { sound_level: 2, crowd_level: 3 } }),
      obs({ r: { sound_level: 4 } }),
      obs({ r: { crowd_level: 1 } }),
    ], 'community', TODAY);
    expect(e.total_observations).toBe(3);
    expect(e.overall.sound_level).toMatchObject({ count: 2, unknown_count: 1 });
    expect(e.overall.crowd_level).toMatchObject({ count: 2, unknown_count: 1 });
    expect(e.overall.smell).toMatchObject({ count: 0, unknown_count: 3 });
  });
  it('treats an empty band as having no observations and unknown band separately', () => {
    const e = summarizeEvidence([obs({ time_band: 'unknown', r: { sound_level: 2 } }), obs({ time_band: 'morning', r: { sound_level: 3 } })], 'community', TODAY);
    expect(e.bands.evening.count).toBe(0);
    expect(e.bands.unknown.count).toBe(1);
    expect(e.bands.morning.dimensions.sound_level).toEqual({ mask: 0b100, unknown_count: 0 });
    expect(e.overall.sound_level.count).toBe(2); // unknown band is included in the overall set
  });
  it('labels evidence by volume only', () => {
    expect([0, 1, 4, 5, 14, 15, 29, 30, 200].map(evidenceVolume)).toEqual([
      'none', 'limited', 'limited', 'multiple', 'multiple', 'established', 'established', 'extensive', 'extensive',
    ]);
  });
  it('selects official evidence only when verified AND current official records exist', () => {
    const o = obs({ source: 'official', r: { sound_level: 2 } });
    expect(selectEvidence(cardFrom([o], 'official'), 'auto').source).toBe('official');
    expect(selectEvidence(cardFrom([o], 'community'), 'auto').source).toBe('community');
    expect(selectEvidence(cardFrom([], 'official'), 'auto').source).toBe('community');
    expect(selectEvidence(cardFrom([o], 'official'), 'community').source).toBe('community');
    expect(selectEvidence(cardFrom([], 'community'), 'official').source).toBe('official');
  });
});

describe('fixture-derived cards (hand-computed expectations)', () => {
  const { byKey } = fixtureCards();
  it('library: two official + two approved community (pending excluded), last observed is the newest visit of any source', () => {
    const c = byKey['library']!;
    expect(c.official.total_observations).toBe(2);
    expect(c.community.total_observations).toBe(2);
    expect(c.community.latest_observed).toBe('2026-11-25');
    expect(c.last_observed).toBe('2026-11-25');
    expect(c.official.overall.sound_level).toMatchObject({ distribution: [0, 1, 1, 0, 0], median_low: 2, median_high: 3 });
    expect(c.official.bands.midday.count).toBe(1);
    expect(c.official.bands.evening.count).toBe(1);
    expect(c.community.overall.exit_refuge).toMatchObject({ count: 1, unknown_count: 1 });
    expect(c.community.overall.smell).toMatchObject({ count: 0, unknown_count: 2 });
    expect(c.official_reviewed_at).toBe('2026-11-20T10:00:00Z');
  });
  it('museum: extreme conflict yields [0,2,0,0,2] and spans two categories; rejected record ignored', () => {
    const c = byKey['museum']!;
    expect(c.community.total_observations).toBe(4);
    expect(c.community.overall.sound_level).toMatchObject({ distribution: [0, 2, 0, 0, 2], median_low: 2, median_high: 5, mask: 0b10010 });
    expect(c.community.overall.crowd_level).toMatchObject({ distribution: [0, 4, 0, 0, 0], median_low: 2, median_high: 2 });
  });
  it('cafe: partial data and the wrong-framework row is excluded', () => {
    const c = byKey['cafe']!;
    expect(c.community.total_observations).toBe(3);
    expect(c.community.overall.sound_level).toMatchObject({ count: 2, unknown_count: 1 });
    expect(c.community.overall.lighting_level).toMatchObject({ count: 1, unknown_count: 2 });
  });
  it('station: sixteen contributions is an "established volume"; withdrawn excluded', () => {
    const c = byKey['station']!;
    expect(c.community.total_observations).toBe(16);
    expect(evidenceVolume(c.community.total_observations)).toBe('established');
  });
  it('leisure: no data means no scores and no last-observed date', () => {
    const c = byKey['leisure']!;
    expect(c.official.total_observations + c.community.total_observations).toBe(0);
    expect(c.last_observed).toBeNull();
    expect(c.community.overall.sound_level.median_low).toBeNull();
    expect(Object.values(c.facilities).every((s) => s === 'absent')).toBe(true);
  });
});

describe('D07: refuge and facilities are never inferred', () => {
  const { byKey } = fixtureCards();
  it('refuge status comes only from the maintained location fact, not from an exit rating', () => {
    expect(byKey['hub']!.community.overall.exit_refuge.min).toBe(1); // "Immediate exit and quieter area nearby"
    expect(byKey['hub']!.refuge_status).toBe('unknown');
    expect(byKey['cafe']!.refuge_status).toBe('unknown');
    expect(byKey['library']!.refuge_status).toBe('present');
  });
  it('a location without facility rows reports every facility as unknown, never absent', () => {
    const fx = buildFixtures();
    const d = toDomain(fx);
    const cards = buildPublicCards(d.locations, [], d.observations, TODAY);
    expect(Object.values(cards[0]!.facilities).every((s) => s === 'unknown')).toBe(true);
  });
  it('facilities are not derived from ratings or from quiet-hours-like data', () => {
    expect(byKey['library']!.facilities.quiet_hours).toBe('unknown');
    expect(byKey['station']!.facilities.quiet_hours).toBe('absent');
  });
});

describe('D08: staleness is based on the visit, not on the update', () => {
  it('official location approved recently but last visited >365 days ago is review-due', () => {
    const { byKey } = fixtureCards();
    const park = byKey['park']!;
    expect(park.official_reviewed_at).toBe('2026-11-20T10:00:00Z'); // approval is recent...
    expect(park.official.total_observations).toBe(0); // ...but no current official visits
    expect(reviewDue('official', ['2025-05-01', '2025-04-10'], TODAY)).toEqual({ due: true, reason: 'older_than_365_days' });
  });
  it('is due when no official visit exists, not due when the newest visit is within a year, not applicable to community', () => {
    expect(reviewDue('official', [], TODAY)).toEqual({ due: true, reason: 'no_official_visit' });
    expect(reviewDue('official', ['2025-11-30', '2024-01-01'], TODAY)).toEqual({ due: false, reason: null });
    expect(reviewDue('community', [], TODAY)).toEqual({ due: false, reason: null });
  });
  it('keeps older official history in last_observed while excluding it from the current summary', () => {
    const { byKey } = fixtureCards();
    expect(byKey['park']!.last_observed).toBe('2026-10-31'); // newest of any visit (the d30 community visit)
    const old = summarizeEvidence([obs({ source: 'official', visit_date: '2024-01-01', r: { sound_level: 2 } })], 'official', TODAY);
    expect(old.total_observations).toBe(0);
  });
});
