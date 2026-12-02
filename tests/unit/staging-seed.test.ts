// The FICTIONAL data (local rehearsals of moderation and edge cases; the staging site shows the real pilot places instead, see
// pilot-places.test.ts): fifteen made-up places across Newcastle upon Tyne and Gateshead. Everything is clearly fictional, spread
// over the pilot area, varied enough to show what the product is for, and kept apart from anything real.
import { describe, expect, it } from 'vitest';
import { REFERENCE_BOUNDS, fictionalDataset } from '../../scripts/lib/fictional-dataset.ts';
import { fictionalFixtures, fictionalSeedSql, validBounds } from '../../scripts/lib/staging-seed.ts';
import type { Bounds } from '../../scripts/lib/staging-seed.ts';

const owner: Bounds = [-1.69, 54.935, -1.55, 55.015];
const other: Bounds = [170, -45, 175, -40];
const published = (b: Bounds) => fictionalFixtures(b).locations.filter((r) => r['status'] === 'published');

describe('the fictional places', () => {
  it('are fifteen, spread across both sides of the river, inside the pilot boundary and away from its edge', () => {
    const places = published(owner);
    expect(places).toHaveLength(15);
    const north = places.filter((r) => (r['latitude'] as number) > 54.966);
    const south = places.filter((r) => (r['latitude'] as number) < 54.966);
    expect(north.length).toBeGreaterThanOrEqual(6);
    expect(south.length).toBeGreaterThanOrEqual(6);
    for (const r of places) {
      expect(r['longitude'] as number).toBeGreaterThan(owner[0] + 0.005);
      expect(r['longitude'] as number).toBeLessThan(owner[2] - 0.005);
      expect(r['latitude'] as number).toBeGreaterThan(owner[1] + 0.003);
      expect(r['latitude'] as number).toBeLessThan(owner[3] - 0.003);
    }
    expect(new Set(places.map((r) => `${r['longitude']},${r['latitude']}`)).size).toBe(15); // no two on the same spot
    expect(REFERENCE_BOUNDS).toEqual(owner);
  });
  it('cover every kind of place the brief names', () => {
    const kinds = new Set(published(owner).map((r) => r['category']));
    for (const k of ['library', 'cafe_restaurant', 'park_garden', 'shopping', 'transport', 'museum_gallery', 'community_centre', 'leisure']) expect(kinds, k).toContain(k);
  });
  it('can be laid out in any other boundary with the same shape (a margin, never on the edge)', () => {
    for (const r of published(other)) {
      expect(r['longitude'] as number).toBeGreaterThan(other[0]);
      expect(r['longitude'] as number).toBeLessThan(other[2]);
      expect(r['latitude'] as number).toBeGreaterThan(other[1]);
      expect(r['latitude'] as number).toBeLessThan(other[3]);
    }
  });
});

describe('the fictional evidence is varied, honest and clearly made up', () => {
  const fx = fictionalDataset();
  const obs = (key: string) => fx.observations.filter((o) => o['location_id'] === fx.names[key]);
  it('shows official evidence next to community evidence, a stale assessment, a closure and a place with nothing yet', () => {
    const officialPlaces = fx.locations.filter((l) => l['verification'] === 'official');
    expect(officialPlaces.length).toBeGreaterThanOrEqual(4);
    for (const l of officialPlaces) {
      expect(l['official_obs_1']).toBeTruthy();
      expect(l['official_obs_2']).toBeTruthy();
      const [a, b] = [l['official_obs_1'], l['official_obs_2']].map((i) => fx.observations.find((o) => o['id'] === i) as Record<string, unknown>);
      expect(a?.['visit_date']).not.toBe(b?.['visit_date']); // two different days
      expect(a?.['time_band']).not.toBe(b?.['time_band']); // at two different times of day
      expect(a?.['assessor_id']).not.toBe(b?.['assessor_id']);
    }
    expect(fx.locations.some((l) => l['operational_status'] === 'temporarily_closed')).toBe(true);
    expect(obs('courtyardCafe')).toHaveLength(0);
    const stale = obs('retail').filter((o) => o['source'] === 'official');
    expect(stale.every((o) => String(o['visit_date']) < '2025-11-30')).toBe(true); // older than a year at the seed's own date
    expect(obs('readingRoom').some((o) => o['source'] === 'official') && obs('readingRoom').some((o) => o['source'] === 'community')).toBe(true);
  });
  it('shows a quiet space present, absent and not yet known, incomplete answers, and a real disagreement', () => {
    const statuses = new Set(fx.locations.map((l) => l['refuge_status']));
    expect(statuses).toEqual(new Set(['present', 'absent', 'unknown']));
    expect(obs('hub').every((o) => o['lighting_level'] === null && o['crowd_level'] === null)).toBe(true); // only sound answered
    const sounds = obs('interchange').map((o) => o['sound_level']);
    expect(sounds).toContain(2);
    expect(sounds).toContain(5);
  });
  it('spreads visits across the times of day, with the busy hours showing in one place', () => {
    const bands = new Set(fx.observations.map((o) => o['time_band']));
    for (const b of ['morning', 'midday', 'afternoon', 'evening']) expect(bands).toContain(b);
    const byBand = (band: string) => obs('arcade').filter((o) => o['time_band'] === band).map((o) => o['sound_level'] as number);
    expect(Math.min(...byBand('midday'))).toBeGreaterThanOrEqual(4);
    expect(Math.max(...byBand('morning'))).toBeLessThanOrEqual(2);
  });
  it('leaves things to review (private text is made up too) and uses no real staff identity', () => {
    expect(fx.observations.filter((o) => o['status'] === 'pending').length).toBeGreaterThanOrEqual(2);
    expect(fx.suggestions.filter((s) => s['status'] === 'pending')).toHaveLength(2);
    expect(fx.corrections.filter((c) => c['status'] === 'pending')).toHaveLength(1);
    for (const o of fx.observations) for (const k of ['assessor_id', 'reviewer_id'] as const) if (o[k] !== null) expect(String(o[k])).toMatch(/^staging-/);
  });
  it('names nothing real: every name says Fictional and no well-known local venue or brand appears anywhere', () => {
    for (const l of fx.locations) expect(String(l['name'])).toMatch(/^Fictional/);
    for (const s of fx.suggestions) expect(String(s['name'])).toMatch(/^Fictional/);
    const text = JSON.stringify([fx.locations, fx.suggestions, fx.corrections, fx.observations.map((o) => [o['general_note'], o['public_note'], o['notes_json']])]).toLowerCase();
    for (const real of ['laing', 'baltic', 'sage gateshead', 'metrocentre', 'grainger', 'eldon', 'central library', 'discovery museum', 'great north museum', 'jesmond', 'exhibition park', 'leazes', 'greggs', 'costa', 'starbucks', 'tesco', 'waterstones', 'quayside', 'millennium bridge', 'st james', 'northumbria', 'tyne bridge', 'angel of the north']) expect(text, real).not.toContain(real);
  });
  it('every address says it is made up', () => {
    for (const l of fx.locations) expect(String(l['address'])).toContain('(made-up address)');
  });
});

describe('the fictional seed file', () => {
  it('says what it is, moves dates to be recent, leaves sharing paused, and holds no contact detail', () => {
    const sql = fictionalSeedSql(owner, '2026-12-02');
    expect(sql).toMatch(/^-- FICTIONAL SEED \(local rehearsal only, never the staging site\): made-up places/);
    expect(sql).toContain('no genuine observation');
    expect(sql).toContain("date(visit_date, '+2 days')");
    expect(sql).toContain('UPDATE intake_settings SET paused = 1');
    expect(sql).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}/i);
    expect(sql).not.toMatch(/https?:\/\/|tel:/i);
  });
  it('accepts sensible bounds only', () => {
    expect(validBounds(owner)).toBe(true);
    for (const bad of [null, [], [1, 2, 3], [5, 0, 1, 1], [0, 5, 1, 1], [-200, 0, 1, 1], ['a', 0, 1, 1], [0, 0, 1, Number.NaN]]) expect(validBounds(bad)).toBe(false);
  });
});
