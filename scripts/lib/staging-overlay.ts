// Staging configuration without committing anything specific to the owner's account. The committed `wrangler.jsonc` files keep
// `OWNER_SUPPLIED` in their staging blocks; the real, non-secret values (addresses, city, public keys, the database id) live in a
// git-ignored `staging.env` and are laid over a COPY of the committed configuration (apps/*/wrangler.staging.generated.jsonc,
// also ignored) that Wrangler deploys from. Secrets (Turnstile secret, rate-limit key, staff list) are never in this file:
// they are set with `wrangler secret put`. Pure and unit-tested; scripts/staging.ts is the thin command around it.
import { checkCrossConfig, checkDeployReadiness, checkWranglerConfig } from './config-rules.ts';
import type { Issue, Json } from './config-rules.ts';

export const SECRET_KEY = /SECRET|PRIVATE|ALLOWLIST|HMAC|TOKEN|PASSWORD|API_KEY|ACCESS_TEST/i;
const FLAGS = ['ENABLE_CONTRIBUTIONS', 'ENABLE_SUGGESTIONS', 'ENABLE_CORRECTIONS', 'ENABLE_COMMUNITY_LOCATIONS'] as const;
/** Settings that are about the account, not variables of a Worker. */
const ACCOUNT_KEYS = ['CLOUDFLARE_ACCOUNT_ID', 'STAGING_D1_ID', 'PUBLIC_ACCESS_RESTRICTED'] as const;
export const WORKER = { public: 'sensory-map-staging', admin: 'sensory-map-admin-staging' } as const;
export type Which = keyof typeof WORKER;

const obj = (v: Json | undefined): Record<string, Json> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Json>) : {});

/** KEY=VALUE per line; blank lines and # comments ignored; matching single or double quotes around a value are removed. */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) value = value.slice(1, -1);
    out[key] = value;
  }
  return out;
}

/** Everything wrong with the values themselves, before they are laid over anything. */
export function checkValues(values: Record<string, string>, configs: Record<Which, Record<string, Json>>, mayBeEmpty: readonly string[] = []): Issue[] {
  const issues: Issue[] = [];
  const add = (key: string, message: string): void => void issues.push({ where: 'staging.env', message: `${key}: ${message}` });
  const known = new Set<string>([...ACCOUNT_KEYS, 'DEMO_MODE']); // DEMO_MODE exists only here, never in a committed file (see overlay)
  for (const which of ['public', 'admin'] as const) for (const k of Object.keys(obj(obj(obj(configs[which]['env'])['staging'])['vars']))) known.add(k);
  for (const [k, v] of Object.entries(values)) {
    if (SECRET_KEY.test(k)) add(k, 'looks like a secret. Secrets never go in this file: set them with `wrangler secret put`.');
    else if (k === 'APP_ENV') add(k, 'cannot be set here: staging is always "staging".');
    else if (!known.has(k)) add(k, 'is not a setting of either staging Worker.');
    if (v === '' && !['TURNSTILE_SITE_KEY', 'MAPTILER_KEY', 'SUPPORT_EMAIL', 'PRIVACY_EMAIL', 'PARTNER_NAME', ...mayBeEmpty].includes(k)) add(k, 'is empty.');
  }
  for (const f of [...FLAGS, 'PUBLIC_ACCESS_RESTRICTED', 'DEMO_MODE']) if (f in values && values[f] !== 'true' && values[f] !== 'false') add(f, 'must be exactly "true" or "false".');
  const id = values['CLOUDFLARE_ACCOUNT_ID'];
  if (id !== undefined && !/^[0-9a-f]{32}$/.test(id)) add('CLOUDFLARE_ACCOUNT_ID', 'must be 32 hexadecimal characters.');
  const db = values['STAGING_D1_ID'];
  if (db !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(db)) add('STAGING_D1_ID', 'must be the database id printed by `wrangler d1 create` (a UUID).');
  // The two staging addresses must be the staging Workers' own: staging can never point at production or at each other.
  const origin = (key: 'PUBLIC_ORIGIN' | 'ADMIN_ORIGIN', which: Which): void => {
    const v = values[key];
    if (v === undefined) return;
    let host = '';
    try {
      const u = new URL(v);
      host = u.protocol === 'https:' && u.pathname === '/' && v === u.origin ? u.hostname : '';
    } catch {
      host = '';
    }
    if (host === '') return add(key, 'must be an https address with no path, for example https://' + WORKER[which] + '.<your-subdomain>.workers.dev');
    if (!host.startsWith(`${WORKER[which]}.`) || !host.endsWith('.workers.dev')) add(key, `must be the ${WORKER[which]} Worker on workers.dev (got ${host}); staging must not use production addresses.`);
  };
  origin('PUBLIC_ORIGIN', 'public');
  origin('ADMIN_ORIGIN', 'admin');
  const bounds = values['CITY_BOUNDS_JSON'];
  if (bounds !== undefined) {
    try {
      const b = JSON.parse(bounds) as unknown;
      if (!Array.isArray(b) || b.length !== 4 || !b.every((n) => typeof n === 'number') || !((b[0] as number) < (b[2] as number)) || !((b[1] as number) < (b[3] as number))) add('CITY_BOUNDS_JSON', 'must be [west,south,east,north] in degrees, west < east and south < north.');
    } catch {
      add('CITY_BOUNDS_JSON', 'must be JSON such as [-0.20,51.45,-0.05,51.55].');
    }
  }
  return issues;
}

/** A copy of one Worker's configuration with the staging block filled from the values. The committed object is never changed. */
export function overlay(config: Record<string, Json>, values: Record<string, string>): Record<string, Json> {
  const copy = JSON.parse(JSON.stringify(config)) as Record<string, Json>;
  const block = obj(obj(copy['env'])['staging']);
  const vars = obj(block['vars']);
  for (const k of Object.keys(vars)) if (k in values && !ACCOUNT_KEYS.includes(k as never)) vars[k] = values[k] as string;
  // The hosted demonstration (owner decision, 3 Dec 2026) is switched on from staging.env only. No committed file contains it, so
  // production can never inherit it (and both Workers refuse it when APP_ENV is production).
  if (values['DEMO_MODE'] === 'true') vars['DEMO_MODE'] = 'true';
  const dbs = block['d1_databases'];
  if (Array.isArray(dbs) && values['STAGING_D1_ID']) for (const d of dbs) obj(d)['database_id'] = values['STAGING_D1_ID'];
  return copy;
}

/** Every problem that would stop a staging deploy: the structure rules, the staging-specific rules, and any placeholder left. */
/**
 * `scope` says which Worker is about to be deployed. The public site can go first: the team area needs the Cloudflare Access
 * values, and until it is deployed nothing about it is required (it simply does not exist yet). `both` checks everything.
 */
export function verifyStaging(configs: Record<Which, Record<string, Json>>, values: Record<string, string>, today: string, scope: Which | 'both' = 'both', options: { awaitingAccess?: boolean } = {}): Issue[] {
  const issues = checkValues(values, configs, options.awaitingAccess ? ['ACCESS_ISSUER', 'ACCESS_AUD'] : []);
  const filled = { public: overlay(configs.public, values), admin: overlay(configs.admin, values) };
  // The committed files must still pass their own rules (every flag "false" there); the owner's values are checked on top.
  issues.push(...checkWranglerConfig('public', configs.public), ...checkWranglerConfig('admin', configs.admin), ...checkCrossConfig(filled.public, filled.admin));
  if (scope !== 'admin') issues.push(...checkDeployReadiness('public', filled.public, 'staging', today));
  if (scope !== 'public') issues.push(...checkDeployReadiness('admin', filled.admin, 'staging', today));
  for (const which of ['public', 'admin'] as const) {
    const block = obj(obj(filled[which]['env'])['staging']);
    if (block['name'] !== WORKER[which]) issues.push({ where: `${which} env.staging`, message: `the Worker name must be ${WORKER[which]}` });
    if (obj(block['vars'])['APP_ENV'] !== 'staging') issues.push({ where: `${which} env.staging`, message: 'APP_ENV must be staging' });
    const prod = obj(obj(filled[which]['env'])['production']);
    const stagingDb = obj((block['d1_databases'] as Json[] | undefined)?.[0]);
    const prodDb = obj((prod['d1_databases'] as Json[] | undefined)?.[0]);
    if (stagingDb['database_name'] === prodDb['database_name']) issues.push({ where: which, message: 'staging and production must not share a database' });
  }
  // Turnstile is a check that someone is a person, not an invitation: visitors may send things on staging only to invited testers, so
  // the three sending switches stay off until the public staging address is behind controlled access AND that has been verified.
  const sending = (['ENABLE_CONTRIBUTIONS', 'ENABLE_SUGGESTIONS', 'ENABLE_CORRECTIONS'] as const).filter((f) => values[f] === 'true');
  if (sending.length > 0 && values['PUBLIC_ACCESS_RESTRICTED'] !== 'true') {
    issues.push({ where: 'staging.env', message: `${sending.join(', ')} must stay "false" until controlled tester access exists and is verified (Turnstile alone does not say who may take part). Set PUBLIC_ACCESS_RESTRICTED=true only after \`npm run check:staging\` has passed with the restricted-access checks.` });
  }
  if (sending.length > 0 && !values['TURNSTILE_SITE_KEY']) issues.push({ where: 'staging.env', message: `${sending.join(', ')} would stay off without a TURNSTILE_SITE_KEY (there is no test double outside local).` });
  return issues.filter((i, n) => issues.findIndex((j) => j.where === i.where && j.message === i.message) === n);
}

/** The plain-language proposal: what would exist, what would be set, what is still missing. No network, no secrets. */
export function planText(configs: Record<Which, Record<string, Json>>, values: Record<string, string>): string {
  const filled = { public: overlay(configs.public, values), admin: overlay(configs.admin, values) };
  const vars = (w: Which): Record<string, Json> => obj(obj(obj(filled[w]['env'])['staging'])['vars']);
  const show = (v: Json | undefined): string => (typeof v === 'string' ? (v === 'OWNER_SUPPLIED' ? '(not set yet)' : v === '' ? '(empty)' : v) : String(v));
  const lines: string[] = [];
  const dbName = String(obj((obj(obj(filled.public['env'])['staging'])['d1_databases'] as Json[])[0])['database_name']);
  const dbId = obj((obj(obj(filled.public['env'])['staging'])['d1_databases'] as Json[])[0])['database_id'];
  lines.push('PROPOSED STAGING (nothing exists yet; nothing below has been created or deployed)', '');
  lines.push('Create, all on the free plan:');
  lines.push(`  1. D1 database  ${dbName}   (id ${show(dbId)})   one database shared by the two Workers`);
  lines.push(`  2. Worker       ${WORKER.public}   ${show(vars('public')['PUBLIC_ORIGIN'])}`);
  lines.push(`  3. Worker       ${WORKER.admin}   ${show(vars('admin')['ADMIN_ORIGIN'])}`);
  lines.push('  4. Turnstile widget (only if testers may send things; see the decisions)');
  lines.push('  5. Access application on the team-area address (you, in the dashboard)', '');
  lines.push('Public Worker settings:');
  for (const k of Object.keys(vars('public'))) lines.push(`  ${k.padEnd(28)} ${show(vars('public')[k])}`);
  lines.push('', 'Team-area Worker settings:');
  for (const k of Object.keys(vars('admin'))) lines.push(`  ${k.padEnd(28)} ${show(vars('admin')[k])}`);
  lines.push('', 'Secrets (set once with `wrangler secret put`, never written down): RATE_HMAC_SECRET, TURNSTILE_SECRET (public Worker); STAFF_ALLOWLIST_JSON (team-area Worker)');
  lines.push('Not created: production Workers, production database, custom domains, KV, R2, Queues, paid add-ons, logging products.');
  const on = FLAGS.filter((f) => values[f] === 'true');
  lines.push(on.length ? `\nSWITCHED ON for staging by your file: ${on.join(', ')}` : '\nAll visitor-facing switches stay OFF.');
  return lines.join('\n');
}

/**
 * The team area can be deployed BEFORE its Cloudflare Access values exist, but only as a Worker that refuses everything: with no
 * Access issuer or audience it fails closed (503 "not configured" for every page, asset and API call, tested). This fills those two
 * settings with nothing, never with an invented value, and leaves any value the owner has supplied alone.
 */
export function awaitingAccess(values: Record<string, string>): Record<string, string> {
  return { ACCESS_ISSUER: '', ACCESS_AUD: '', ...values };
}
