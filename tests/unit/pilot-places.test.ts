// The fifteen real pilot places: identity, position, sources and honesty. These checks keep the real set strict (nothing here is
// loosened to let a place through) and keep it apart from the made-up places used for rehearsals.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FACILITY_IDS } from '../../packages/shared/src/framework.ts';
import { PILOT_CHECKED_ON, PILOT_ID_PREFIX, PILOT_PLACES, pilotFixtures, pilotId, pilotInventoryMarkdown } from '../../scripts/lib/pilot-places.ts';
import { fictionalDataset } from '../../scripts/lib/fictional-dataset.ts';
import { FICTIONAL_ID_PREFIX, pilotReseedSql, pilotSeedSql, placesOutside, reseedBlockers } from '../../scripts/lib/staging-seed.ts';
import type { Bounds } from '../../scripts/lib/staging-seed.ts';

const BOUNDS: Bounds = [-1.69, 54.935, -1.55, 55.015];
const metres = (a: readonly [number, number], b: readonly [number, number]): number => {
  const rad = (d: number): number => (d * Math.PI) / 180;
  const h = Math.sin(rad(b[1] - a[1]) / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
};
const EXPECTED = [
  'Newcastle City Library', 'Laing Art Gallery', 'Great North Museum: Hancock', 'Discovery Museum', 'Eldon Square', 'Grainger Market',
  'Newcastle Central Station', 'Exhibition Park', 'Life Science Centre', 'Baltic Centre for Contemporary Art', 'The Glasshouse International Centre for Music',
  'Gateshead Central Library', 'Saltwell Park', 'Gateshead Interchange', 'Shipley Art Gallery',
];

describe('the real pilot places', () => {
  it('are the fifteen the owner approved: nine in Newcastle, six in Gateshead', () => {
    expect(PILOT_PLACES.map((p) => p.name)).toEqual(EXPECTED);
    expect(new Set(PILOT_PLACES.map((p) => p.key)).size).toBe(15);
    expect(PILOT_PLACES.filter((p) => /^NE[12] /.test(p.postcode))).toHaveLength(9);
    expect(PILOT_PLACES.filter((p) => /^NE[89] /.test(p.postcode))).toHaveLength(6);
  });
  it('sit inside the pilot boundary and away from its edge, each on its own point, none moved to fit', () => {
    for (const p of PILOT_PLACES) {
      expect(p.longitude, p.name).toBeGreaterThan(BOUNDS[0] + 0.005);
      expect(p.longitude, p.name).toBeLessThan(BOUNDS[2] - 0.005);
      expect(p.latitude, p.name).toBeGreaterThan(BOUNDS[1] + 0.003);
      expect(p.latitude, p.name).toBeLessThan(BOUNDS[3] - 0.003);
    }
    expect(new Set(PILOT_PLACES.map((p) => `${p.longitude},${p.latitude}`)).size).toBe(15);
    expect(placesOutside(BOUNDS)).toEqual([]);
    expect(placesOutside([-1.6, 54.96, -1.5, 55.0])).not.toEqual([]); // a boundary that leaves places out says so; it does not stretch them
    expect(() => pilotSeedSql([-1.6, 54.96, -1.5, 55.0], '2026-12-01')).toThrow(/outside the pilot boundary/);
    expect(() => pilotReseedSql([-1.6, 54.96, -1.5, 55.0], '2026-12-01')).toThrow(/outside the pilot boundary/);
  });
  it('have a real postcode, in the address, and a point close to where that postcode is (a wrong point would show)', () => {
    for (const p of PILOT_PLACES) {
      expect(p.postcode, p.name).toMatch(/^NE\d{1,2} \d[A-Z]{2}$/);
      expect(p.address, p.name).toContain(p.postcode);
      expect(metres([p.longitude, p.latitude], p.postcodeAt), p.name).toBeLessThan(450);
      expect(p.position.basis.length, p.name).toBeGreaterThan(10);
    }
  });
  it('fit what the database accepts, and each source is a plain https page', () => {
    for (const p of PILOT_PLACES) {
      expect(p.name.length).toBeGreaterThanOrEqual(2);
      expect(p.name.length).toBeLessThanOrEqual(120);
      expect(p.address.length).toBeLessThanOrEqual(240);
      expect(p.summary.length, p.name).toBeLessThanOrEqual(700);
      expect(p.refuge.note.length, p.name).toBeLessThanOrEqual(300);
      for (const [f, x] of Object.entries(p.facilities)) {
        expect((FACILITY_IDS as readonly string[]).includes(f), `${p.name} ${f}`).toBe(true);
        expect(x?.detail.length, `${p.name} ${f}`).toBeLessThanOrEqual(300);
      }
      for (const url of [...(p.venueUrl ? [p.venueUrl] : []), ...p.sources.map((s) => s.url), ...p.unreadable.map((u) => u.url)]) {
        expect(url, p.name).toMatch(/^https:\/\/[^\s<>"']{4,290}$/);
      }
      expect(p.sources.length + p.unreadable.length, p.name).toBeGreaterThan(0);
      expect(p.gaps.length, p.name).toBeGreaterThan(0); // every place says what it does not know
    }
  });
  it('link a page only where one was read, or say that it could not be', () => {
    for (const p of PILOT_PLACES) {
      if (p.venueUrl && p.venueRead) expect(p.sources.map((s) => s.url), p.name).toContain(p.venueUrl);
      if (p.venueUrl && !p.venueRead) expect(p.unreadable.map((u) => u.url), p.name).toContain(p.venueUrl);
      if (!p.venueUrl) expect(p.venueRead, p.name).toBe(false);
    }
    const unread = PILOT_PLACES.filter((p) => !p.venueRead).map((p) => p.name);
    expect(unread).toEqual(['Life Science Centre', 'Gateshead Central Library', 'Saltwell Park']); // the three pages that refused automated reading
    for (const name of unread) {
      const p = PILOT_PLACES.find((x) => x.name === name)!;
      expect(Object.keys(p.facilities), name).toEqual([]); // nothing is claimed about a place whose pages were not read
      expect(p.refuge.status, name).toBe('unknown');
    }
  });
});

describe('the real pilot places are venue-published information, never assessment', () => {
  it('turn no description into a number, and claim no verification, visit or report', () => {
    for (const p of PILOT_PLACES) {
      const words = `${p.summary} ${p.refuge.note} ${Object.values(p.facilities).map((f) => f?.detail).join(' ')}`;
      expect(words, p.name).not.toMatch(/\b[1-5] of 5\b|\brated?\b|\bratings?\b|\bscore[ds]?\b|\bout of 5\b/i);
      expect(words, p.name).not.toMatch(/officially verified|verified by|assessed by|our team (visited|found|recorded)|visitors (reported|told)|reviewers?\b/i);
      expect(words, p.name).not.toMatch(/fictional|made-up|made up/i);
      expect(p.summary.split(/(?<=\.)\s+/).every((s) => s.length <= 300), `${p.name}: a long sentence`).toBe(true);
    }
  });
  it('mark nothing absent or closed that a venue did not say, and leave the rest unknown', () => {
    for (const p of PILOT_PLACES) {
      expect(p.refuge.status === 'absent', p.name).toBe(false);
      for (const x of Object.values(p.facilities)) expect(x?.status === 'absent', p.name).toBe(false);
    }
  });
  it('produce rows that are published community places with no observations, suggestions, corrections or staff identities', () => {
    const fx = pilotFixtures('2026-12-01');
    expect(fx.locations).toHaveLength(15);
    expect(fx.facilities).toHaveLength(15 * FACILITY_IDS.length);
    expect(fx.observations).toEqual([]);
    expect(fx.suggestions).toEqual([]);
    expect(fx.corrections).toEqual([]);
    for (const l of fx.locations) {
      expect(l).toMatchObject({ status: 'published', verification: 'community', official_approval_by: null, official_obs_1: null, official_obs_2: null, operational_status: 'unknown' });
      expect(String(l['id'])).toMatch(new RegExp(`^${PILOT_ID_PREFIX}`));
    }
    for (const f of fx.facilities) {
      if (f['status'] === 'unknown') expect([f['verified_on'], f['source_note']]).toEqual([null, null]);
      else expect(f['verified_on']).toBe(PILOT_CHECKED_ON);
    }
    expect(pilotId(0)).toBe('10000000-0000-4000-8000-000000000001');
  });
});

describe('the real and the fictional places stay apart', () => {
  it('have different ids, and no real name appears in the made-up data or the other way round', () => {
    expect(PILOT_ID_PREFIX).not.toBe(FICTIONAL_ID_PREFIX);
    const fictional = fictionalDataset();
    const fictionalText = JSON.stringify([fictional.locations, fictional.suggestions, fictional.corrections]).toLowerCase();
    for (const p of PILOT_PLACES) expect(fictionalText, p.name).not.toContain(p.name.toLowerCase());
    for (const l of fictional.locations) expect(String(l['name'])).toMatch(/^Fictional/);
    expect(fictional.locations.every((l) => !String(l['id']).startsWith(PILOT_ID_PREFIX))).toBe(true);
  });
  it('are the only set the staging command can load into Cloudflare', () => {
    const cli = readFileSync(resolve(import.meta.dirname, '../../scripts/staging.ts'), 'utf8');
    expect(cli).toMatch(/pilotSeedSql/);
    expect(cli).toMatch(/pilotReseedSql/);
    expect(cli).not.toMatch(/fictional/i);
  });
});

describe('the seed and re-seed files', () => {
  const seed = pilotSeedSql(BOUNDS, '2026-12-01');
  const reseed = pilotReseedSql(BOUNDS, '2026-12-01');
  it('say what they are, hold only venue pages as links, no contact detail, and leave sharing paused', () => {
    expect(seed).toMatch(/^-- STAGING SEED: real places in Newcastle upon Tyne and Gateshead/);
    expect(seed).toContain('nothing is marked officially verified');
    expect(seed).toContain('UPDATE intake_settings SET paused = 1');
    expect(seed).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}|tel:|\b0191\b/i);
    expect(seed).not.toMatch(/INSERT INTO (observations|suggestions|corrections|moderation_log)/);
    expect((seed.match(/INSERT INTO locations/g) ?? []).length).toBe(15);
    for (const url of seed.match(/https?:\/\/[^\s'"]+/g) ?? []) expect(url).toMatch(/^https:\/\//);
    expect(seed).not.toMatch(/DELETE FROM/); // a plain seed only adds
  });
  it('re-seed removes only the seeded kinds of row, children first, and then adds the same fifteen', () => {
    const order = ['corrections', 'suggestions', 'observations', 'facilities', 'locations'].map((t) => reseed.indexOf(`DELETE FROM ${t};`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(order[4]).toBeLessThan(reseed.indexOf('INSERT INTO locations'));
    expect(reseed).not.toMatch(/DELETE FROM (moderation_log|intake_settings|rate_counters)/);
    expect((reseed.match(/INSERT INTO locations/g) ?? []).length).toBe(15);
  });
  it('are guarded: any visitor, staff or hand-made work blocks a re-seed', () => {
    expect(reseedBlockers({ audit: 0, other_places: 0, visitor_reports: 0, visitor_suggestions: 0, visitor_corrections: 0 })).toEqual([]);
    expect(reseedBlockers({ audit: 1, other_places: 0, visitor_reports: 0, visitor_suggestions: 0, visitor_corrections: 0 })).toHaveLength(1);
    expect(reseedBlockers({ audit: 0, other_places: 2, visitor_reports: 3, visitor_suggestions: 0, visitor_corrections: 1 })).toHaveLength(3);
    expect(reseedBlockers({})).toHaveLength(5); // an answer we cannot read is a refusal, not a pass
    expect(reseedBlockers(undefined)).toEqual(['the database could not be read']);
  });
});

describe('the source inventory', () => {
  it('is written from the data file (run npm run pilot:inventory after changing it) and names every place and its gaps', () => {
    const doc = readFileSync(resolve(import.meta.dirname, '../../docs/PILOT_PLACES.md'), 'utf8');
    expect(doc).toBe(pilotInventoryMarkdown());
    for (const p of PILOT_PLACES) expect(doc).toContain(p.name);
    expect(doc).toContain(PILOT_CHECKED_ON);
    expect(doc).toContain('could not be read');
  });
});
