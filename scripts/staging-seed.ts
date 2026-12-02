// Makes a seed file you can read before anything touches a database (npm run staging:seed).
//   npm run staging:seed                      the REAL pilot places (what the staging site shows): staging-seed.sql
//   npm run staging:seed -- --fictional       the made-up places for LOCAL rehearsals of moderation and edge cases: never for staging
// It only WRITES A FILE and never contacts Cloudflare. The staging command (npm run staging -- seed|reseed --yes) loads the real
// places itself, with the checks that protect the database; this file is for reading and for local use.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fictionalSeedSql, pilotSeedSql, validBounds } from './lib/staging-seed.ts';

const fail = (m: string): never => {
  process.stderr.write(`${m}\n`);
  process.exit(2);
};
if (process.env['APP_ENV'] === 'production') fail('Refusing: APP_ENV=production. This file is for staging only.');
const args = process.argv.slice(2);
const fictional = args.includes('--fictional');
let bounds: unknown;
try {
  bounds = JSON.parse(process.env['CITY_BOUNDS_JSON'] ?? '');
} catch {
  bounds = null;
}
if (!validBounds(bounds)) fail('Set CITY_BOUNDS_JSON to your pilot area, [west,south,east,north] in degrees, for example:\n  CITY_BOUNDS_JSON=\'[-1.69,54.935,-1.55,55.015]\' npm run staging:seed');
const out = resolve(args.find((a) => !a.startsWith('--')) ?? (fictional ? 'fictional-seed.sql' : 'staging-seed.sql'));
const today = new Date().toISOString().slice(0, 10);
try {
  writeFileSync(out, fictional ? fictionalSeedSql(bounds as [number, number, number, number], today) : pilotSeedSql(bounds as [number, number, number, number], today));
} catch (e) {
  fail((e as Error).message);
}
process.stdout.write(`Wrote ${out}\n${fictional ? 'It is MADE-UP data for local rehearsals. Do not load it into the staging database.' : 'It holds the real pilot places: venue-published information only, no assessments.'}\n`);
