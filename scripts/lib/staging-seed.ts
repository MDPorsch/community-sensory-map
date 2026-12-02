// Fictional starter data for the STAGING database, placed on the real map of the pilot city (the owner's CITY_BOUNDS_JSON).
// The same clearly made-up places the tests and the preview use, laid out inside the real bounds so evaluators can use a real
// basemap. Names all start with "Fictional"; nothing here is, or describes, a real venue; no contact details; the visitor
// intake stays paused; dates are moved so the data looks recent on the day the file is made. Pure and unit-tested.
import { addDays, daysBetween } from '../../packages/shared/src/dates.ts';
import { fixtureInserts, renderSeedSql, TEST_TODAY } from '../../tests/fixtures/index.ts';
import type { FixtureSet, Row } from '../../tests/fixtures/index.ts';
import { REFERENCE_BOUNDS, stagingDataset } from './staging-dataset.ts';

export type Bounds = readonly [west: number, south: number, east: number, north: number];

/** Written for the Newcastle and Gateshead pilot boundary; for any other box the same layout is stretched to fit with a margin. */
function remap(lon: number, lat: number, to: Bounds): [number, number] {
  const [w, s, e, n] = REFERENCE_BOUNDS;
  if (to[0] === w && to[1] === s && to[2] === e && to[3] === n) return [lon, lat];
  const MARGIN = 0.06;
  const fx = (lon - w) / (e - w);
  const fy = (lat - s) / (n - s);
  return [Number((to[0] + (MARGIN + fx * (1 - 2 * MARGIN)) * (to[2] - to[0])).toFixed(5)), Number((to[1] + (MARGIN + fy * (1 - 2 * MARGIN)) * (to[3] - to[1])).toFixed(5))];
}

export function validBounds(b: unknown): b is Bounds {
  return Array.isArray(b) && b.length === 4 && b.every((n) => typeof n === 'number' && Number.isFinite(n)) && (b[0] as number) < (b[2] as number) && (b[1] as number) < (b[3] as number) && (b[0] as number) >= -180 && (b[2] as number) <= 180 && (b[1] as number) >= -90 && (b[3] as number) <= 90;
}

export function stagingFixtures(bounds: Bounds): FixtureSet {
  const fx = stagingDataset();
  const place = (r: Row): Row => {
    if (typeof r['longitude'] !== 'number' || typeof r['latitude'] !== 'number') return r;
    const [longitude, latitude] = remap(r['longitude'], r['latitude'], bounds);
    return { ...r, longitude, latitude };
  };
  return { ...fx, locations: fx.locations.map(place), suggestions: fx.suggestions.map(place) };
}

/** The whole seed file: inserts, recent dates, the intake left paused, and a header that says what it is. */
export function stagingSeedSql(bounds: Bounds, today: string): string {
  const shift = Math.max(0, daysBetween(TEST_TODAY, today));
  const header = [
    '-- STAGING SEED: made-up places for evaluation. Fictional names and reports: no real venue, business or person, and no genuine observation.',
    `-- Fifteen places across Newcastle upon Tyne and Gateshead, laid out inside the bounds ${JSON.stringify(bounds)}. Generated for ${today}.`,
    '-- Run once against an EMPTY staging database. Visitor sharing stays paused until a reviewer opens it in the team area.',
  ].join('\n');
  const body = renderSeedSql(fixtureInserts(stagingFixtures(bounds)));
  const recent = `UPDATE observations SET visit_date = date(visit_date, '+${shift} days');`;
  const paused = 'UPDATE intake_settings SET paused = 1 WHERE id = 1;';
  return `${header}\n${body}\n${recent}\n${paused}\n`;
}

export { addDays };
