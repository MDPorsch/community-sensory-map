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
