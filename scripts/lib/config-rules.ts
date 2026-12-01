// Configuration verifier (spec 02 "Commands and operability"). Pure checks over parsed Wrangler config so
// every rule is unit-tested. Run via scripts/verify-config.mjs.
export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export interface Issue {
  where: string;
  message: string;
}

/** Wrangler configs are JSONC. Only whole-line // comments are used in this repo, so only those are stripped. */
export function parseJsonc(text: string): Json {
  return JSON.parse(
    text
      .split('\n')
      .filter((l) => !l.trim().startsWith('//'))
      .join('\n'),
  ) as Json;
}

const FLAGS = ['ENABLE_CONTRIBUTIONS', 'ENABLE_SUGGESTIONS', 'ENABLE_CORRECTIONS', 'ENABLE_COMMUNITY_LOCATIONS'];
const SECRET_NAME = /SECRET|TOKEN|PASSWORD|PRIVATE|ALLOWLIST|HMAC|API_KEY/i;
const PLACEHOLDER = 'OWNER_SUPPLIED';
const ZERO_ID = '00000000-0000-0000-0000-000000000000';

const asObj = (v: Json | undefined): Record<string, Json> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Json>) : {});

interface Block {
  where: string;
  cfg: Record<string, Json>;
  env: 'local' | 'staging' | 'production';
}

function blocks(label: string, root: Record<string, Json>): Block[] {
  const envs = asObj(root['env']);
  return [
    { where: `${label} (local)`, cfg: root, env: 'local' },
    { where: `${label} env.staging`, cfg: asObj(envs['staging']), env: 'staging' },
    { where: `${label} env.production`, cfg: asObj(envs['production']), env: 'production' },
  ];
}

export function checkWranglerConfig(label: 'public' | 'admin', root: Record<string, Json>): Issue[] {
  const issues: Issue[] = [];
  const names = new Set<string>();
  for (const { where, cfg, env } of blocks(label, root)) {
    const say = (message: string) => issues.push({ where, message });
    if (Object.keys(cfg).length === 0) {
      say('block is missing (non-inheritable bindings must be repeated per environment)');
      continue;
    }
    const name = cfg['name'];
    if (typeof name !== 'string' || name === '') say('name is required');
    else if (names.has(name)) say(`worker name ${name} is reused by another block`);
    else names.add(name);

    if (cfg['workers_dev'] !== true) say('workers_dev must be true (no purchased domain is assumed)');
    if (cfg['preview_urls'] !== false) say('preview_urls must be false (previews are unprotected by Access)');

    const assets = asObj(cfg['assets']);
    if (assets['binding'] !== 'ASSETS') say('assets.binding must be ASSETS');
    const rwf = assets['run_worker_first'];
    if (label === 'admin' && rwf !== true) say('admin assets.run_worker_first must be true so no asset is served unauthenticated');
    if (label === 'public' && !(Array.isArray(rwf) && rwf.includes('/api/*'))) say('public assets.run_worker_first must list dynamic routes including /api/*');

    const d1 = Array.isArray(cfg['d1_databases']) ? (cfg['d1_databases'] as Json[]) : [];
    const db = asObj(d1[0]);
    if (d1.length !== 1 || db['binding'] !== 'DB') say('exactly one D1 binding named DB is required');
    const dbName = String(db['database_name'] ?? '');
    if (env === 'production' && dbName !== 'sensory-map-prod') say('production must bind sensory-map-prod');
    if (env === 'staging' && dbName !== 'sensory-map-staging') say('staging must bind sensory-map-staging');
    if (env === 'local' && /prod|staging/.test(dbName)) say('the local block must not reference a staging or production database');

    const vars = asObj(cfg['vars']);
    if (vars['APP_ENV'] !== env) say(`vars.APP_ENV must be "${env}"`);
    for (const key of Object.keys(vars)) {
      if (SECRET_NAME.test(key)) say(`vars.${key} looks like a secret; use "wrangler secret put" instead`);
    }
    for (const flag of FLAGS) {
      if (vars[flag] !== 'false') say(`vars.${flag} must be the string "false" in committed config (enable deliberately at release)`);
    }
    if (env !== 'local') {
      for (const k of ['PUBLIC_ORIGIN', 'ADMIN_ORIGIN']) if (typeof vars[k] !== 'string') say(`vars.${k} is required`);
    }
  }
  return issues;
}

/** Extra rules when deploying: nothing may still be a placeholder, origins must be https. */
export function checkDeployReadiness(label: string, root: Record<string, Json>, env: 'staging' | 'production', today: string): Issue[] {
  const issues: Issue[] = [];
  const block = asObj(asObj(root['env'])[env]);
  const where = `${label} env.${env}`;
  const walk = (v: Json, path: string): void => {
    if (typeof v === 'string' && (v === PLACEHOLDER || v === ZERO_ID)) issues.push({ where, message: `${path} is still a placeholder (${v})` });
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(block as Json, env);
  const vars = asObj(block['vars']);
  for (const k of ['PUBLIC_ORIGIN', 'ADMIN_ORIGIN']) {
    const val = vars[k];
    if (typeof val === 'string' && val !== PLACEHOLDER && !/^https:\/\/[^/]+$/.test(val)) issues.push({ where, message: `${k} must be an https origin without a path` });
  }
  const date = root['compatibility_date'];
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) issues.push({ where, message: 'compatibility_date must be a real date that is not in the future' });
  return issues;
}

/** Cross-file checks that need both Workers' configs. */
export function checkCrossConfig(pub: Record<string, Json>, admin: Record<string, Json>): Issue[] {
  const issues: Issue[] = [];
  if (pub['compatibility_date'] !== admin['compatibility_date']) issues.push({ where: 'public vs admin', message: 'compatibility_date must match' });
  for (const env of ['staging', 'production'] as const) {
    const a = asObj(asObj(asObj(pub['env'])[env])['vars']);
    const b = asObj(asObj(asObj(admin['env'])[env])['vars']);
    for (const k of ['CITY_NAME', 'CITY_TIME_ZONE', 'CITY_BOUNDS_JSON', 'PUBLIC_ORIGIN', 'ADMIN_ORIGIN']) {
      if (a[k] !== b[k]) issues.push({ where: `env.${env}`, message: `vars.${k} differs between the public and admin Workers` });
    }
    const dbA = asObj((asObj(asObj(pub['env'])[env])['d1_databases'] as Json[])[0] ?? null);
    const dbB = asObj((asObj(asObj(admin['env'])[env])['d1_databases'] as Json[])[0] ?? null);
    if (dbA['database_id'] !== dbB['database_id'] || dbA['database_name'] !== dbB['database_name']) {
      issues.push({ where: `env.${env}`, message: 'both Workers in an environment must bind the same D1 database' });
    }
  }
  const pubStaging = asObj((asObj(asObj(pub['env'])['staging'])['d1_databases'] as Json[])[0] ?? null);
  const pubProd = asObj((asObj(asObj(pub['env'])['production'])['d1_databases'] as Json[])[0] ?? null);
  if (pubStaging['database_id'] !== PLACEHOLDER && pubStaging['database_id'] === pubProd['database_id']) {
    issues.push({ where: 'public', message: 'staging and production must not share a database id' });
  }
  return issues;
}
