// Makes staging-seed.sql: fictional starter data laid out on the real map of the pilot city (npm run staging:seed).
// It only WRITES A FILE. You run the file yourself against the EMPTY staging database (see docs/STAGING.md); this script never
// contacts Cloudflare and refuses to run if it looks like production.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { stagingSeedSql, validBounds } from './lib/staging-seed.ts';

const fail = (m: string): never => {
  process.stderr.write(`${m}\n`);
  process.exit(2);
};
if (process.env['APP_ENV'] === 'production') fail('Refusing: APP_ENV=production. This file is for staging only.');
let bounds: unknown;
try {
  bounds = JSON.parse(process.env['CITY_BOUNDS_JSON'] ?? '');
} catch {
  bounds = null;
}
if (!validBounds(bounds)) fail('Set CITY_BOUNDS_JSON to your pilot area, [west,south,east,north] in degrees, for example:\n  CITY_BOUNDS_JSON=\'[-0.20,51.45,-0.05,51.55]\' npm run staging:seed');
const out = resolve(process.argv[2] ?? 'staging-seed.sql');
writeFileSync(out, stagingSeedSql(bounds as [number, number, number, number], new Date().toISOString().slice(0, 10)));
process.stdout.write(`Wrote ${out}\nIt is fictional data only. Run it against the EMPTY staging database, not production:\n  npx wrangler d1 execute <staging-database-name> --remote --env staging --config apps/public/wrangler.jsonc --file ${out}\n`);
