// SQL for the DEMONSTRATION database: the 15 real places (their published facts, exactly as the staging site shows them) with the
// SIMULATED evidence of demo-evidence.ts on top. A demonstration database is its own database (never staging, never production);
// it is marked by a sentinel row so the reset can recognise it and refuse anything else.
import { fixtureInserts, renderSeedSql } from '../../tests/fixtures/index.ts';
import type { FixtureSet } from '../../tests/fixtures/index.ts';
import { DEMO_ID_PREFIX, DEMO_REQUEST_PREFIX, demoEvidence } from './demo-evidence.ts';
import { PILOT_ID_PREFIX, pilotFixtures } from './pilot-places.ts';

/** The one name a demonstration database may have in Cloudflare. Anything else is refused by the reset. */
export const DEMO_DB_NAME = 'sensory-map-demo';
export const DEMO_SENTINEL = 'demo-setup';

export function demoFixtures(today: string): FixtureSet {
  const real = pilotFixtures(today);
  const sim = demoEvidence(today);
  return { today, locations: real.locations, facilities: real.facilities, observations: sim.observations, suggestions: sim.suggestions, corrections: sim.corrections, names: real.names };
}

const HEADER = (today: string): string =>
  [
    '-- DEMONSTRATION SEED: the 15 real pilot places with SIMULATED sensory observations.',
    `-- Every observation, suggestion and correction below is simulated (ids ${DEMO_ID_PREFIX}*, request ids ${DEMO_REQUEST_PREFIX}*, staff ids demo-*). Generated for ${today}.`,
    '-- For a demonstration database only: never staging, never production.',
  ].join('\n');

const OPEN =
  `UPDATE intake_settings SET paused = 0, updated_at = datetime('now'), updated_by = '${DEMO_SENTINEL}' WHERE id = 1;`;

/** The whole seed for an EMPTY demonstration database. */
export function demoSeedSql(today: string): string {
  return `${HEADER(today)}\n${renderSeedSql(fixtureInserts(demoFixtures(today)))}\n${OPEN}\n`;
}

/**
 * What the reset needs to see before it deletes anything: the database was set up as a demonstration (the sentinel), and
 * nothing is in it that the demonstration does not own (places made by hand are reported, not silently lost).
 */
export const DEMO_GUARD_SQL = `SELECT
  (SELECT COUNT(*) FROM intake_settings WHERE updated_by = '${DEMO_SENTINEL}') AS sentinel,
  (SELECT COUNT(*) FROM locations WHERE id NOT LIKE '${PILOT_ID_PREFIX}%') AS other_places`;

export function demoResetBlockers(row: Record<string, unknown> | undefined, allowOtherPlaces = false): string[] {
  if (!row) return ['the database could not be read'];
  const out: string[] = [];
  if (Number(row['sentinel']) !== 1) out.push('this database was not set up as a demonstration (no demonstration marker)');
  if (!allowOtherPlaces && Number(row['other_places']) !== 0) out.push('there are places that are not the 15 real pilot places');
  return out;
}

/** Delete everything a demonstration can accumulate (children first), then lay the simulated evidence down again. */
export function demoResetSql(today: string): string {
  const wipe = ['moderation_log', 'corrections', 'suggestions', 'observations', 'facilities', 'locations', 'rate_counters'].map((t) => `DELETE FROM ${t};`).join('\n');
  const audit = `INSERT INTO moderation_log (entity_type, entity_id, action, actor_id, reason_code, created_at, entity_version) VALUES ('settings', 'demo', 'demo_reset', '${DEMO_SENTINEL}', 'demo_reset', datetime('now'), 1);`;
  return `${HEADER(today)}\n-- RESET: removes everything in this demonstration database and loads the simulated evidence again.\n${wipe}\n${renderSeedSql(fixtureInserts(demoFixtures(today)))}\n${OPEN}\n${audit}\n`;
}

// ---- The hosted demonstration on the STAGING address (owner decision, 3 Dec 2026) ----------------------------------------------------
// The public staging site shows the 15 real places with simulated ratings on top. Only OBSERVATIONS are added (the places and their
// published facts stay exactly as the staging seed wrote them), every row carries the demonstration prefix, and nothing pending is
// added (a real moderation queue never receives simulated items). Removing them is one exact statement per table.

/** The one hosted database the simulated rows may be written to. Production has a different name and is never reachable from here. */
export const STAGING_DB_NAME = 'sensory-map-staging';

/** What the staging load needs to see first: the 15 real places and nothing else, and no genuine submission anywhere. */
export const STAGING_DEMO_GUARD_SQL = `SELECT
  (SELECT COUNT(*) FROM locations WHERE id LIKE '${PILOT_ID_PREFIX}%') AS pilot_places,
  (SELECT COUNT(*) FROM locations WHERE id NOT LIKE '${PILOT_ID_PREFIX}%') AS other_places,
  (SELECT COUNT(*) FROM observations WHERE id NOT LIKE '${DEMO_ID_PREFIX}%') AS other_observations,
  (SELECT COUNT(*) FROM suggestions WHERE id NOT LIKE '${DEMO_ID_PREFIX}%') AS other_suggestions,
  (SELECT COUNT(*) FROM corrections WHERE id NOT LIKE '${DEMO_ID_PREFIX}%') AS other_corrections`;

export function stagingDemoBlockers(row: Record<string, unknown> | undefined): string[] {
  if (!row) return ['the database could not be read'];
  const out: string[] = [];
  if (Number(row['pilot_places']) !== 15) out.push(`the 15 real places are not all there (${String(row['pilot_places'])} found)`);
  if (Number(row['other_places']) !== 0) out.push('there are places that are not the 15 real pilot places');
  for (const [k, what] of [['other_observations', 'observations'], ['other_suggestions', 'suggestions'], ['other_corrections', 'corrections']] as const) {
    if (Number(row[k]) !== 0) out.push(`there are ${what} that the demonstration did not write (genuine data must never be mixed with simulated rows)`);
  }
  return out;
}

/** The simulated, approved evidence only: team assessments and visitor reports. Safe to run again: it first removes its own earlier rows. */
export function stagingDemoSql(today: string): string {
  const sim = demoEvidence(today);
  const approved = sim.observations.filter((o) => o['status'] === 'approved');
  const fx: FixtureSet = { today, locations: [], facilities: [], observations: approved, suggestions: [], corrections: [], names: {} };
  return [
    '-- SIMULATED RATINGS for the hosted demonstration on the staging address: approved team assessments and visitor reports on the 15 real places.',
    `-- Every row is simulated (ids ${DEMO_ID_PREFIX}*, request ids ${DEMO_REQUEST_PREFIX}*, staff ids demo-*). Generated for ${today}. Staging only: never production.`,
    stagingDemoRemoveSql(),
    renderSeedSql(fixtureInserts(fx)),
    '',
  ].join('\n');
}

/** Exactly the rows the demonstration wrote, by their reserved id prefix, and nothing else. */
export function stagingDemoRemoveSql(): string {
  return ['corrections', 'suggestions', 'observations'].map((t) => `DELETE FROM ${t} WHERE id LIKE '${DEMO_ID_PREFIX}%';`).join('\n');
}
