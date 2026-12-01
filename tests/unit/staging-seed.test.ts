// The staging seed: made-up places on the real map. Every place is inside the owner's bounds, everything is clearly fictional,
// dates are recent, the intake stays paused, and nothing can be mistaken for real venue information.
import { describe, expect, it } from 'vitest';
import { stagingFixtures, stagingSeedSql, validBounds } from '../../scripts/lib/staging-seed.ts';
import type { Bounds } from '../../scripts/lib/staging-seed.ts';

const london: Bounds = [-0.2, 51.45, -0.05, 51.55];
const polar: Bounds = [170, -45, 175, -40];

describe('staging seed', () => {
  it('lays every place and suggestion inside the bounds, with a margin, wherever the city is', () => {
    for (const b of [london, polar]) {
      const fx = stagingFixtures(b);
      for (const r of [...fx.locations, ...fx.suggestions]) {
        if (r['longitude'] === null) continue;
        expect(r['longitude'] as number).toBeGreaterThan(b[0] + (b[2] - b[0]) * 0.1);
        expect(r['longitude'] as number).toBeLessThan(b[2] - (b[2] - b[0]) * 0.1);
        expect(r['latitude'] as number).toBeGreaterThan(b[1] + (b[3] - b[1]) * 0.1);
        expect(r['latitude'] as number).toBeLessThan(b[3] - (b[3] - b[1]) * 0.1);
      }
    }
  });
  it('keeps the places distinct from one another (the layout is preserved, not collapsed)', () => {
    const pins = stagingFixtures(london).locations.map((r) => `${r['longitude']},${r['latitude']}`);
    expect(new Set(pins).size).toBe(pins.length);
  });
  it('everything a person would read is clearly made up, and there is no real contact detail', () => {
    const fx = stagingFixtures(london);
    for (const r of fx.locations) expect(String(r['name']), String(r['name'])).toMatch(/^Fictional/);
    for (const r of fx.suggestions) expect(String(r['name'])).toMatch(/^Fictional/);
    const sql = stagingSeedSql(london, '2026-12-01');
    expect(sql).toMatch(/^-- STAGING SEED: made-up places/);
    expect(sql).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}/i); // no email address anywhere
    expect(sql).not.toMatch(/https?:\/\//);
    expect(sql).not.toMatch(/tel:|\+\d{1,3}[ -]\d/i); // no telephone number
  });
  it('moves visit dates to be recent on the day it is made, and leaves visitor sharing paused', () => {
    expect(stagingSeedSql(london, '2026-12-01')).toContain("date(visit_date, '+1 days')");
    expect(stagingSeedSql(london, '2027-03-30')).toContain("date(visit_date, '+120 days')");
    expect(stagingSeedSql(london, '2026-12-01')).toContain('UPDATE intake_settings SET paused = 1');
  });
  it('accepts sensible bounds only', () => {
    expect(validBounds(london)).toBe(true);
    for (const bad of [null, [], [1, 2, 3], [5, 0, 1, 1], [0, 5, 1, 1], [-200, 0, 1, 1], ['a', 0, 1, 1], [0, 0, 1, Number.NaN]]) expect(validBounds(bad)).toBe(false);
  });
});
