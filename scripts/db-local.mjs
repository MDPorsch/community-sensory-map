#!/usr/bin/env node
// Local-only database tasks. Usage: node scripts/db-local.mjs <migrate|seed|reset>
//
// Safety: this script only ever passes `--local` to Wrangler. It refuses to run when anything suggests a
// remote or deployed target (a --remote/--env argument, APP_ENV other than local, or a Cloudflare API
// token in the environment) so it cannot be pointed at staging or production by accident.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureInserts, renderSeedSql } from '../tests/fixtures/index.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = 'apps/public/wrangler.jsonc';
const PERSIST = '.wrangler/state'; // shared by both local Workers so they see the same database
const FIXTURE_ID_PREFIX = '00000000-0000-4000-8000-';

function refuse(reason) {
  console.error(`Refusing to run: ${reason}`);
  process.exit(2);
}

const [command, ...rest] = process.argv.slice(2);
if (!['migrate', 'seed', 'reset'].includes(command ?? '')) {
  console.error('Usage: node scripts/db-local.mjs <migrate|seed|reset>');
  process.exit(1);
}
if (rest.some((a) => /^--(remote|env|preview)/.test(a))) refuse('remote/env flags are not allowed; this tool is local-only.');
const appEnv = process.env.APP_ENV;
if (appEnv && appEnv !== 'local' && appEnv !== 'test') refuse(`APP_ENV=${appEnv}; only local/test are allowed.`);
for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_KEY']) {
  if (process.env[name]) refuse(`${name} is set in this shell; unset it so local tasks can never reach a real account.`);
}

function wrangler(args) {
  const r = spawnSync('npx', ['wrangler', ...args], { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

// Wrangler validates that asset directories exist even for local D1 commands.
mkdirSync(resolve(root, 'dist/public'), { recursive: true });
mkdirSync(resolve(root, 'dist/admin'), { recursive: true });

function migrate() {
  wrangler(['d1', 'migrations', 'apply', 'DB', '--local', '--config', CONFIG, '--persist-to', PERSIST]);
}

function seed() {
  // Idempotent: removes only rows with fixture ids (FK-safe order), then inserts the fictional fixtures.
  const like = `'${FIXTURE_ID_PREFIX}%'`;
  const cleanup = [
    `DELETE FROM facilities WHERE location_id LIKE ${like};`,
    `DELETE FROM observations WHERE id LIKE ${like} OR location_id LIKE ${like};`,
    `DELETE FROM corrections WHERE id LIKE ${like} OR location_id LIKE ${like};`,
    `DELETE FROM suggestions WHERE id LIKE ${like};`,
    `DELETE FROM locations WHERE id LIKE ${like};`,
  ].join('\n');
  const sql = `${cleanup}\n${renderSeedSql(fixtureInserts())}\n`;
  const file = resolve(root, '.wrangler/seed.local.sql');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, sql);
  wrangler(['d1', 'execute', 'DB', '--local', '--config', CONFIG, '--persist-to', PERSIST, '--file', file]);
  console.log('Seeded FICTIONAL fixture data into the local database only.');
}

if (command === 'migrate') migrate();
if (command === 'seed') seed();
if (command === 'reset') {
  // Deletes only the local persisted state (never remote), then migrates and seeds again.
  spawnSync('rm', ['-rf', resolve(root, PERSIST)], { stdio: 'inherit' });
  migrate();
  seed();
}
