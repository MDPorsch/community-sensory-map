// Fictional starter data for the STAGING database, placed on the real map of the pilot city (the owner's CITY_BOUNDS_JSON).
// The same clearly made-up places the tests and the preview use, laid out inside the real bounds so evaluators can use a real
// basemap. Names all start with "Fictional"; nothing here is, or describes, a real venue; no contact details; the visitor
// intake stays paused; dates are moved so the data looks recent on the day the file is made. Pure and unit-tested.
import { addDays, daysBetween } from '../../packages/shared/src/dates.ts';
import { buildFixtures, fixtureInserts, renderSeedSql, TEST_TODAY } from '../../tests/fixtures/index.ts';
import type { FixtureSet, Row } from '../../tests/fixtures/index.ts';

export type Bounds = readonly [west: number, south: number, east: number, north: number];

/** The fixtures live in the box [-30,10,-29,11]. Re-lay them inside the target box with a 12% margin so no pin sits on the edge. */
const FROM: Bounds = [-30, 10, -29, 11];
const MARGIN = 0.12;

function remap(lon: number, lat: number, to: Bounds): [number, number] {
  const fx = (lon - FROM[0]) / (FROM[2] - FROM[0]);
  const fy = (lat - FROM[1]) / (FROM[3] - FROM[1]);
  const x = to[0] + (MARGIN + fx * (1 - 2 * MARGIN)) * (to[2] - to[0]);
  const y = to[1] + (MARGIN + fy * (1 - 2 * MARGIN)) * (to[3] - to[1]);
  return [Number(x.toFixed(5)), Number(y.toFixed(5))];
}

export function validBounds(b: unknown): b is Bounds {
  return Array.isArray(b) && b.length === 4 && b.every((n) => typeof n === 'number' && Number.isFinite(n)) && (b[0] as number) < (b[2] as number) && (b[1] as number) < (b[3] as number) && (b[0] as number) >= -180 && (b[2] as number) <= 180 && (b[1] as number) >= -90 && (b[3] as number) <= 90;
}

export function stagingFixtures(bounds: Bounds): FixtureSet {
  const fx = buildFixtures();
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
    '-- STAGING SEED: made-up places for evaluation. Fictional names, fictional reports, no real venue or person.',
    `-- Laid out inside the bounds ${JSON.stringify(bounds)}. Generated for ${today}. Run once against an EMPTY staging database.`,
    '-- Visitor sharing stays paused until a reviewer opens it in the team area.',
  ].join('\n');
  const body = renderSeedSql(fixtureInserts(stagingFixtures(bounds)));
  const recent = `UPDATE observations SET visit_date = date(visit_date, '+${shift} days');`;
  const paused = "UPDATE intake_settings SET paused = 1 WHERE id = 1;";
  return `${header}\n${body}\n${recent}\n${paused}\n`;
}

export { addDays };
