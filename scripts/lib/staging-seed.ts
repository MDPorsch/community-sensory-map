// SQL for the STAGING database. Two separate sets, never mixed:
//  - the PILOT places (pilot-places.ts): fifteen real places with the venues' own published information and no assessments.
//    This is what the staging site shows, and the only set the staging command can load into Cloudflare;
//  - the FICTIONAL places (fictional-dataset.ts): clearly made-up places with made-up evidence, for local rehearsals of
//    moderation, conflicting ratings and stale assessments. Never loaded into the staging database by the command.
// Pure and unit-tested; nothing here touches the network.
import { addDays, daysBetween } from '../../packages/shared/src/dates.ts';
import { fixtureInserts, renderSeedSql, TEST_TODAY } from '../../tests/fixtures/index.ts';
import type { FixtureSet, Row } from '../../tests/fixtures/index.ts';
import { REFERENCE_BOUNDS, fictionalDataset } from './fictional-dataset.ts';
import { PILOT_ID_PREFIX, PILOT_PLACES, pilotFixtures } from './pilot-places.ts';

export type Bounds = readonly [west: number, south: number, east: number, north: number];

export function validBounds(b: unknown): b is Bounds {
  return Array.isArray(b) && b.length === 4 && b.every((n) => typeof n === 'number' && Number.isFinite(n)) && (b[0] as number) < (b[2] as number) && (b[1] as number) < (b[3] as number) && (b[0] as number) >= -180 && (b[2] as number) <= 180 && (b[1] as number) >= -90 && (b[3] as number) <= 90;
}

// ---- The pilot (real) places -------------------------------------------------------------------------------------------

/** Names of any real place whose point is not inside the boundary. Real places are never stretched or moved to fit. */
export function placesOutside(bounds: Bounds): string[] {
  return PILOT_PLACES.filter((p) => p.longitude <= bounds[0] || p.longitude >= bounds[2] || p.latitude <= bounds[1] || p.latitude >= bounds[3]).map((p) => p.name);
}

function pilotBody(bounds: Bounds, today: string, middle = ''): string {
  const outside = placesOutside(bounds);
  if (outside.length > 0) throw new Error(`These real places are outside the pilot boundary ${JSON.stringify(bounds)}: ${outside.join(', ')}. The boundary in staging.env must contain them; they are not moved.`);
  const header = [
    '-- STAGING SEED: real places in Newcastle upon Tyne and Gateshead, with each venue\'s own published information only (docs/PILOT_PLACES.md).',
    `-- ${PILOT_PLACES.length} places inside the bounds ${JSON.stringify(bounds)}. Generated for ${today}.`,
    '-- No ratings, visits, visitor reports, reviewers or approvals; nothing is marked officially verified. Visitor sharing stays paused.',
  ].join('\n');
  return `${header}\n${middle}${renderSeedSql(fixtureInserts(pilotFixtures(today)))}`;
}

const PAUSED = 'UPDATE intake_settings SET paused = 1 WHERE id = 1;';

/** Load the real places into an EMPTY staging database. */
export function pilotSeedSql(bounds: Bounds, today: string): string {
  return `${pilotBody(bounds, today)}\n${PAUSED}\n`;
}

/**
 * What a re-seed may remove: only rows the seeds themselves wrote. The check asks the database for these counts and every one
 * must be zero; any visitor submission, audit entry or place made in the team area stops the re-seed, because that is real work.
 */
export const FICTIONAL_ID_PREFIX = '00000000-0000-4000-8000-';
export const RESEED_GUARD_SQL = `SELECT
  (SELECT COUNT(*) FROM moderation_log) AS audit,
  (SELECT COUNT(*) FROM locations WHERE id NOT LIKE '${FICTIONAL_ID_PREFIX}%' AND id NOT LIKE '${PILOT_ID_PREFIX}%') AS other_places,
  (SELECT COUNT(*) FROM observations WHERE request_id IS NOT NULL AND request_id NOT LIKE 'staging-seed-%') AS visitor_reports,
  (SELECT COUNT(*) FROM suggestions WHERE COALESCE(request_id, '') NOT LIKE 'staging-seed-%') AS visitor_suggestions,
  (SELECT COUNT(*) FROM corrections WHERE COALESCE(request_id, '') NOT LIKE 'staging-seed-%') AS visitor_corrections`;

export function reseedBlockers(row: Record<string, unknown> | undefined): string[] {
  if (!row) return ['the database could not be read'];
  const labels: Record<string, string> = {
    audit: 'there are entries in the audit log (staff have used the team area)',
    other_places: 'there are places that neither seed wrote',
    visitor_reports: 'there are visitor reports',
    visitor_suggestions: 'there are visitor suggestions',
    visitor_corrections: 'there are visitor corrections',
  };
  return Object.entries(labels).filter(([k]) => Number(row[k]) !== 0).map(([, text]) => text);
}

/** Replace the seeded places with the real ones, children first (foreign keys restrict deletes). Run only after the guard passes. */
export function pilotReseedSql(bounds: Bounds, today: string): string {
  const wipe = ['corrections', 'suggestions', 'observations', 'facilities', 'locations'].map((t) => `DELETE FROM ${t};`).join('\n');
  return `${pilotBody(bounds, today, `-- RE-SEED: removes the places an earlier seed wrote (guarded: no visitor or staff work exists), then loads the real ones.\n${wipe}\n`)}\n${PAUSED}\n`;
}

// ---- The fictional places (local rehearsals only) ------------------------------------------------------------------------

/** Written for the Newcastle and Gateshead pilot boundary; for any other box the same layout is stretched to fit with a margin. */
function remap(lon: number, lat: number, to: Bounds): [number, number] {
  const [w, s, e, n] = REFERENCE_BOUNDS;
  if (to[0] === w && to[1] === s && to[2] === e && to[3] === n) return [lon, lat];
  const MARGIN = 0.06;
  const fx = (lon - w) / (e - w);
  const fy = (lat - s) / (n - s);
  return [Number((to[0] + (MARGIN + fx * (1 - 2 * MARGIN)) * (to[2] - to[0])).toFixed(5)), Number((to[1] + (MARGIN + fy * (1 - 2 * MARGIN)) * (to[3] - to[1])).toFixed(5))];
}

export function fictionalFixtures(bounds: Bounds): FixtureSet {
  const fx = fictionalDataset();
  const place = (r: Row): Row => {
    if (typeof r['longitude'] !== 'number' || typeof r['latitude'] !== 'number') return r;
    const [longitude, latitude] = remap(r['longitude'], r['latitude'], bounds);
    return { ...r, longitude, latitude };
  };
  return { ...fx, locations: fx.locations.map(place), suggestions: fx.suggestions.map(place) };
}

/** The made-up set as a file for LOCAL rehearsals. It is not loaded into the staging database by the staging command. */
export function fictionalSeedSql(bounds: Bounds, today: string): string {
  const shift = Math.max(0, daysBetween(TEST_TODAY, today));
  const header = [
    '-- FICTIONAL SEED (local rehearsal only, never the staging site): made-up places. Fictional names and reports: no real venue, business or person, and no genuine observation.',
    `-- Fifteen places across Newcastle upon Tyne and Gateshead, laid out inside the bounds ${JSON.stringify(bounds)}. Generated for ${today}.`,
    '-- Run once against an EMPTY local database. Visitor sharing stays paused until a reviewer opens it in the team area.',
  ].join('\n');
  const body = renderSeedSql(fixtureInserts(fictionalFixtures(bounds)));
  const recent = `UPDATE observations SET visit_date = date(visit_date, '+${shift} days');`;
  return `${header}\n${body}\n${recent}\n${PAUSED}\n`;
}

export { addDays };
