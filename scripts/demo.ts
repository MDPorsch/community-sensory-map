// The demonstration (npm run demo -- <command>): the REAL public and team-area Workers over a throw-away LOCAL database that holds
// the 15 real pilot places and SIMULATED evidence, so a project team can see and try the finished product (browse, filter, open a
// place, share an experience, suggest a place, report a problem, and, in the team area, review and approve what was shared and watch
// it appear). Nothing is deployed, nothing leaves this machine, and every observation is labelled simulated on the page.
//
//   local            start the demonstration on this computer (default)
//   sql [file]       write the demonstration seed as SQL you can read
//   plan             what a hosted demonstration needs (it needs Cloudflare Access first: see docs/DEMO.md)
//   staging --yes    load the SIMULATED ratings onto the hosted STAGING site (owner decision 3 Dec 2026), after a backup; guarded
//   staging-remove --yes   remove exactly those simulated rows again (the real places and their facts are never touched)
//   audit            read-only: production must hold no demonstration row; staging may, and says how many
//   reset --yes      empty and re-seed the hosted DEMONSTRATION database, and nothing else (guarded)
import { spawnSync } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEMO_DB_NAME, DEMO_GUARD_SQL, STAGING_DB_NAME, STAGING_DEMO_GUARD_SQL, demoResetBlockers, demoResetSql, demoSeedSql, stagingDemoBlockers, stagingDemoRemoveSql, stagingDemoSql } from './lib/demo-seed.ts';
import { DEMO_ID_PREFIX, DEMO_REQUEST_PREFIX } from './lib/demo-evidence.ts';
import { assertAccount, refuseUnsafe, values, wrangler } from './lib/staging-cli.ts';

const [command = 'local', arg] = process.argv.slice(2);
const today = new Date().toISOString().slice(0, 10);
const die = (m: string): never => {
  process.stderr.write(`${m}\n`);
  process.exit(2);
};

for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_API_KEY']) {
  if (command === 'local' && process.env[name]) die(`Refusing to run: ${name} is set in this shell. Unset it so a local demonstration can never reach a real account.`);
}

if (command === 'sql') {
  const out = resolve(arg ?? 'demo-seed.sql');
  writeFileSync(out, demoSeedSql(today));
  process.stdout.write(`Wrote ${out}\nIt is SIMULATED evidence on the real places, for a demonstration database only.\n`);
} else if (command === 'plan') {
  process.stdout.write(`A hosted demonstration needs, in order (none of it exists yet; see docs/DEMO.md):\n  1. A Cloudflare Access application protecting the demonstration address, with an Allow policy for the invited team.\n  2. A separate D1 database named ${DEMO_DB_NAME} (never the staging or production database).\n  3. A separate public Worker and team-area Worker with DEMO_MODE=true, noindex, behind that Access application.\n  4. npm run demo -- reset --yes (seeds it, and returns it to a clean state whenever you want).\nUntil then the demonstration runs on this computer: npm run demo\n`);
} else if (command === 'local') {
  const { buildAssets, startStack } = await import('../tests/integration/server.ts');
  const { PILOT_PLACES } = await import('./lib/pilot-places.ts');
  void PILOT_PLACES;
  const pubPort = Number(process.env['DEMO_PORT'] ?? '8787');
  const adminPort = Number(process.env['DEMO_ADMIN_PORT'] ?? String(pubPort + 1));
  process.stdout.write('Building and starting the demonstration (about 30 seconds)...\n');
  buildAssets();
  const city = { CITY_NAME: 'Newcastle upon Tyne & Gateshead', CITY_COUNTRY: 'United Kingdom', CITY_TIME_ZONE: 'Europe/London', CITY_BOUNDS_JSON: '[-1.69,54.935,-1.55,55.015]', DEMO_MODE: 'true', PARTNER_NAME: '' };
  const mapKey = process.env['DEMO_MAPTILER'] === '1' ? values()['MAPTILER_KEY'] : undefined;
  const map = mapKey ? { MAPTILER_KEY: mapKey, MAP_STYLE_ID: 'outdoor-v4' } : {};
  const stack = await startStack({
    signInPage: true,
    ports: { pub: pubPort, admin: adminPort },
    seedSql: demoSeedSql(today),
    pubVars: { ...city, MAP_ENGINE: process.env['MAP_ENGINE'] === 'leaflet' ? 'leaflet' : 'gl', ...map },
    adminVars: { ...city },
  });
  process.stdout.write(`\nTyne & Sense demonstration (real places, SIMULATED observations, local only)\n\n  Public site:  ${stack.pub.base}\n  Team area:    ${stack.admin.base}\n\n`);
  process.stdout.write('Open exactly these addresses (each only accepts requests from its own address, by design).\n\n');
  process.stdout.write('  Public site:  Explore (map and list, preferences), Understand (open a place), Share (an experience, a suggestion, a correction)\n');
  process.stdout.write('  Team area:    choose a made-up staff member on the sign-in page; review what was shared, approve it, and watch it appear on the public site\n\n');
  process.stdout.write(`The map is a placeholder here (a real map key works only on the staging address). Stop with Ctrl+C: everything is deleted.\n`);
  const stop = async (): Promise<void> => {
    await stack.stop();
    process.exit(0);
  };
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());
  setInterval(() => undefined, 1 << 30);
} else if (command === 'staging' || command === 'staging-remove') {
  // The hosted demonstration on the staging address. It only ever touches the database named sensory-map-staging, only adds or removes
  // rows carrying the demonstration prefix, and refuses unless the page will say "simulated" (DEMO_MODE) and nothing genuine is mixed in.
  refuseUnsafe();
  const v = values();
  assertAccount(v);
  const yes = process.argv.slice(2).includes('--yes');
  if (!yes) die(command === 'staging' ? 'This writes SIMULATED ratings into the staging database (after a backup). Add --yes.' : 'This removes the simulated ratings from the staging database. Add --yes.');
  const read = (sql: string): Record<string, unknown> | undefined => {
    const r = wrangler(['d1', 'execute', STAGING_DB_NAME, '--remote', '--json', '--command', sql], v, { capture: true });
    try {
      return (JSON.parse(r.out.slice(r.out.indexOf('['))) as { results?: Record<string, unknown>[] }[])[0]?.results?.[0];
    } catch {
      return undefined;
    }
  };
  const count = `SELECT (SELECT COUNT(*) FROM observations WHERE id LIKE '${DEMO_ID_PREFIX}%') AS observations`;
  mkdirSync(resolve('.wrangler'), { recursive: true });
  if (command === 'staging') {
    if (v['DEMO_MODE'] !== 'true') die('Refusing: DEMO_MODE=true is not set in staging.env. Deploy the public Worker with it first, so every simulated rating is labelled on the page from the moment it exists.');
    const blockers = stagingDemoBlockers(read(STAGING_DEMO_GUARD_SQL));
    if (blockers.length > 0) die(`Refusing, so nothing is written: ${blockers.join('; ')}.`);
    const backup = resolve('.wrangler', `staging-backup-before-demo-${new Date().toISOString().replace(/[:.]/g, '-')}.sql`);
    const exported = wrangler(['d1', 'export', STAGING_DB_NAME, '--remote', '--output', backup], v, { capture: true });
    if (exported.status !== 0 || statSync(backup).size < 5000) die('Refusing: the backup of the staging database could not be made, so nothing was written.');
    process.stdout.write(`Backed up the staging database first (${statSync(backup).size.toLocaleString('en-GB')} bytes, git-ignored): ${backup}\n`);
    const file = resolve('.wrangler/staging-demo.sql');
    writeFileSync(file, stagingDemoSql(today));
    const applied = wrangler(['d1', 'execute', STAGING_DB_NAME, '--remote', '--file', file], v, { capture: true });
    if (applied.status !== 0) die('The load failed; nothing else was changed. The backup above restores the database.');
  } else {
    const removed = wrangler(['d1', 'execute', STAGING_DB_NAME, '--remote', '--command', stagingDemoRemoveSql().replace(/\n/g, ' ')], v, { capture: true });
    if (removed.status !== 0) die('The removal failed.');
  }
  const after = read(count);
  process.stdout.write(`${command === 'staging' ? 'Loaded' : 'Removed'}: the staging database now holds ${String(after?.['observations'] ?? '?')} simulated observations.\n`);
} else if (command === 'audit' || command === 'reset') {
  const v = values();
  const account = v['CLOUDFLARE_ACCOUNT_ID'] ?? die('Set CLOUDFLARE_ACCOUNT_ID in staging.env.');
  const env = { ...process.env, CLOUDFLARE_ACCOUNT_ID: account, CI: '1', WRANGLER_SEND_METRICS: 'false' };
  const query = (database: string, sql: string): Record<string, unknown> | undefined => {
    const r = spawnSync('npx', ['wrangler', 'd1', 'execute', database, '--remote', '--json', '--command', sql], { encoding: 'utf8', env });
    const text = `${r.stdout}`;
    try {
      return (JSON.parse(text.slice(text.indexOf('['))) as { results?: Record<string, unknown>[] }[])[0]?.results?.[0];
    } catch {
      return undefined;
    }
  };
  if (command === 'audit') {
    const sql = `SELECT (SELECT COUNT(*) FROM observations WHERE id LIKE '${DEMO_ID_PREFIX}%' OR request_id LIKE '${DEMO_REQUEST_PREFIX}%' OR assessor_id LIKE 'demo-%' OR reviewer_id LIKE 'demo-%') AS observations, (SELECT COUNT(*) FROM suggestions WHERE id LIKE '${DEMO_ID_PREFIX}%' OR request_id LIKE '${DEMO_REQUEST_PREFIX}%') AS suggestions, (SELECT COUNT(*) FROM corrections WHERE id LIKE '${DEMO_ID_PREFIX}%' OR request_id LIKE '${DEMO_REQUEST_PREFIX}%') AS corrections, (SELECT COUNT(*) FROM intake_settings WHERE updated_by = 'demo-setup') AS sentinel`;
    let bad = 0;
    for (const database of [STAGING_DB_NAME, 'sensory-map-prod']) {
      const row = query(database, sql);
      if (!row) {
        process.stdout.write(`SKIP  ${database}: not readable (it may not exist)\n`);
        continue;
      }
      const n = Object.values(row).reduce<number>((s, x) => s + Number(x), 0);
      if (database === STAGING_DB_NAME) {
        // Staging holds the hosted demonstration by the owner's decision (3 Dec 2026): that is expected, and it is counted, not hidden.
        process.stdout.write(`INFO  ${database}: ${n} simulated row(s) (the hosted demonstration; every one carries the reserved prefix)\n`);
      } else {
        process.stdout.write(`${n === 0 ? 'PASS' : 'FAIL'}  ${database}: ${n === 0 ? 'no demonstration row' : `${n} demonstration row(s): ${JSON.stringify(row)}`}\n`);
        if (n !== 0) bad += 1;
      }
    }
    process.exit(bad === 0 ? 0 : 1);
  } else {
    if (process.argv.slice(2).includes('--yes') === false) die('This empties and re-seeds the hosted DEMONSTRATION database. Add --yes.');
    const name = v['DEMO_D1_NAME'] ?? DEMO_DB_NAME;
    if (name !== DEMO_DB_NAME) die(`Refusing: the database must be named ${DEMO_DB_NAME} (it is ${name}). A reset can only ever run against the demonstration database.`);
    if (!v['DEMO_D1_ID']) die('There is no demonstration database yet (DEMO_D1_ID is not set in staging.env). See docs/DEMO.md: it needs Cloudflare Access first.');
    const blockers = demoResetBlockers(query(name, DEMO_GUARD_SQL));
    if (blockers.length > 0) die(`Refusing to reset, so nothing is deleted: ${blockers.join('; ')}.`);
    const file = resolve('.wrangler/demo-reset.sql');
    writeFileSync(file, demoResetSql(today));
    const r = spawnSync('npx', ['wrangler', 'd1', 'execute', name, '--remote', '--file', file], { stdio: 'inherit', env });
    process.exit(r.status ?? 1);
  }
} else die('Usage: npm run demo -- local | sql | plan | staging --yes | staging-remove --yes | audit | reset --yes');
