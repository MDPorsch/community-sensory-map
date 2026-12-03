// Strict environment parsing (spec 02 "Config, environments and bindings").
// Fail closed: placeholders, malformed values or literal "yes"/"1" never silently become true.
import { isValidTimeZone } from './dates.ts';
import { parseBounds } from './validation.ts';
import type { Bounds } from './validation.ts';

export type AppEnv = 'local' | 'staging' | 'production' | 'test';

export interface PublicConfig {
  appEnv: AppEnv;
  publicOrigin: string;
  adminOrigin: string;
  city: { name: string; country: string; timeZone: string; bounds: Bounds };
  /** The partner organisation, only once one is confirmed. Null means none: nothing may imply a partnership. */
  partnerName: string | null;
  /** null until the owner supplies a real address. Pages say so honestly; nothing is invented. */
  supportEmail: string | null;
  privacyEmail: string | null;
  turnstileSiteKey: string | null;
  maptilerKey: string | null;
  mapStyleId: string;
  flags: { contributions: boolean; suggestions: boolean; corrections: boolean; communityLocations: boolean };
  /** A demonstration deployment: real places with SIMULATED observations. Never allowed in production (see parsePublicConfig). */
  demo: boolean;
}

export type ConfigResult = { ok: true; config: PublicConfig } | { ok: false; problems: string[] };

const PLACEHOLDER = 'OWNER_SUPPLIED';

function str(env: Record<string, unknown>, key: string, problems: string[], required = true): string {
  const v = env[key];
  if (typeof v !== 'string') {
    if (required) problems.push(`${key} is missing`);
    return '';
  }
  const t = v.trim();
  if (t === PLACEHOLDER) problems.push(`${key} is still a placeholder`);
  else if (required && t === '') problems.push(`${key} is empty`);
  return t;
}

export function parseBooleanFlag(v: unknown): boolean | null {
  return v === 'true' ? true : v === 'false' ? false : null;
}

function origin(env: Record<string, unknown>, key: string, appEnv: AppEnv, problems: string[]): string {
  const v = str(env, key, problems);
  if (v === '' || v === PLACEHOLDER) return '';
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    problems.push(`${key} is not a valid URL`);
    return '';
  }
  const local = appEnv === 'local' || appEnv === 'test';
  if (u.origin !== v) problems.push(`${key} must be an origin only (scheme, host, optional port)`);
  if (!local && u.protocol !== 'https:') problems.push(`${key} must use https outside local development`);
  if (local && u.protocol !== 'https:' && u.protocol !== 'http:') problems.push(`${key} must be http(s)`);
  return u.origin;
}

function email(env: Record<string, unknown>, key: string, problems: string[]): string | null {
  const v = env[key];
  if (v === undefined || v === '') return null;
  if (typeof v !== 'string' || v === PLACEHOLDER) return null;
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v) || v.length > 254) {
    problems.push(`${key} is not a valid email address`);
    return null;
  }
  return v;
}

function optional(env: Record<string, unknown>, key: string): string | null {
  const v = env[key];
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t === '' || t === PLACEHOLDER ? null : t;
}

export function parsePublicConfig(env: Record<string, unknown>): ConfigResult {
  const problems: string[] = [];
  const appEnvRaw = env['APP_ENV'];
  if (appEnvRaw !== 'local' && appEnvRaw !== 'staging' && appEnvRaw !== 'production' && appEnvRaw !== 'test') {
    return { ok: false, problems: ['APP_ENV must be local, staging or production'] };
  }
  const appEnv: AppEnv = appEnvRaw;

  const publicOrigin = origin(env, 'PUBLIC_ORIGIN', appEnv, problems);
  const adminOrigin = origin(env, 'ADMIN_ORIGIN', appEnv, problems);

  const tz = str(env, 'CITY_TIME_ZONE', problems);
  if (tz !== '' && tz !== PLACEHOLDER && !isValidTimeZone(tz)) problems.push('CITY_TIME_ZONE is not a valid IANA time zone');
  const boundsRaw = str(env, 'CITY_BOUNDS_JSON', problems);
  const bounds = boundsRaw && boundsRaw !== PLACEHOLDER ? parseBounds(boundsRaw) : null;
  if (boundsRaw !== '' && boundsRaw !== PLACEHOLDER && !bounds) problems.push('CITY_BOUNDS_JSON must be [west,south,east,north] within valid ranges');

  const name = str(env, 'CITY_NAME', problems);
  const country = str(env, 'CITY_COUNTRY', problems);
  const partnerName = optional(env, 'PARTNER_NAME');

  const flagValues: Record<string, boolean> = {};
  for (const key of ['ENABLE_CONTRIBUTIONS', 'ENABLE_SUGGESTIONS', 'ENABLE_CORRECTIONS', 'ENABLE_COMMUNITY_LOCATIONS']) {
    const f = parseBooleanFlag(env[key]);
    if (f === null) problems.push(`${key} must be the literal string "true" or "false"`);
    flagValues[key] = f ?? false;
  }

  // Demonstration mode shows simulated sensory observations on real places: it is refused outright in production, and anything
  // other than the literal "true" or "false" is an error rather than a guess.
  const demoRaw = env['DEMO_MODE'];
  const demo = demoRaw === undefined || demoRaw === '' ? false : parseBooleanFlag(demoRaw);
  if (demo === null) problems.push('DEMO_MODE must be the literal string "true" or "false"');
  if (demo === true && appEnv === 'production') problems.push('DEMO_MODE cannot be switched on in production');

  const supportEmail = email(env, 'SUPPORT_EMAIL', problems);
  const privacyEmail = email(env, 'PRIVACY_EMAIL', problems);

  // Outside local and test there is no test double: without a real Turnstile site key nothing a visitor can send is switched
  // on, whatever the flags say, so a form can never be offered with no person check behind it. Browsing is unaffected.
  const sharingPossible = appEnv === 'local' || appEnv === 'test' || optional(env, 'TURNSTILE_SITE_KEY') !== null;
  for (const key of ['ENABLE_CONTRIBUTIONS', 'ENABLE_SUGGESTIONS', 'ENABLE_CORRECTIONS']) if (!sharingPossible) flagValues[key] = false;

  if (problems.length > 0 || !bounds) return { ok: false, problems: problems.length > 0 ? problems : ['configuration is invalid'] };

  return {
    ok: true,
    config: {
      appEnv,
      publicOrigin,
      adminOrigin,
      city: { name, country, timeZone: tz, bounds },
      partnerName,
      supportEmail,
      privacyEmail,
      turnstileSiteKey: optional(env, 'TURNSTILE_SITE_KEY'),
      maptilerKey: optional(env, 'MAPTILER_KEY'),
      mapStyleId: optional(env, 'MAP_STYLE_ID') ?? 'streets-v4',
      flags: {
        contributions: flagValues['ENABLE_CONTRIBUTIONS'] as boolean,
        suggestions: flagValues['ENABLE_SUGGESTIONS'] as boolean,
        corrections: flagValues['ENABLE_CORRECTIONS'] as boolean,
        communityLocations: flagValues['ENABLE_COMMUNITY_LOCATIONS'] as boolean,
      },
      demo: demo === true,
    },
  };
}

/** Whitelisted, secret-free view served by GET /api/v1/config. Never serialise env or the full config. */
export function publicConfigView(c: PublicConfig, frameworkVersion: string) {
  const mapEnabled = c.maptilerKey !== null;
  return {
    framework_version: frameworkVersion,
    city: { name: c.city.name, country: c.city.country, time_zone: c.city.timeZone, bounds: [c.city.bounds.west, c.city.bounds.south, c.city.bounds.east, c.city.bounds.north] },
    partner_name: c.partnerName,
    features: {
      // Write features are reported as unavailable until P3; flags alone never enable a route that does not exist.
      contributions: false,
      suggestions: false,
      corrections: false,
      community_locations: c.flags.communityLocations,
    },
    map: { enabled: mapEnabled, style_id: mapEnabled ? c.mapStyleId : null, key: mapEnabled ? c.maptilerKey : null },
    turnstile_site_key: c.turnstileSiteKey,
    contact: { support_email: c.supportEmail, privacy_email: c.privacyEmail },
  };
}

// ---------------------------------------------------------------------------------------------
// Admin Worker configuration (spec 02, 05). Fail closed: anything missing or wrong means every request is refused.
// ---------------------------------------------------------------------------------------------

export interface AdminConfig {
  appEnv: AppEnv;
  adminOrigin: string;
  publicOrigin: string;
  city: { timeZone: string; bounds: Bounds };
  flags: PublicConfig['flags'];
  /** Cloudflare Access: the exact issuer (https://<team>.cloudflareaccess.com) and the application audience tag. */
  access: { issuer: string; audience: string };
  /**
   * TEST-ONLY sign-in for local development and automated tests: a locally generated public JWKS (and, for the preview,
   * the private key that signs the fictional staff). Refused outside local and test, where the real Access is required.
   */
  testAccess: { jwks: string; privateJwk: string | null } | null;
  /** A demonstration deployment (simulated observations on real places): refused in production, as for the public Worker. */
  demo: boolean;
}

export type AdminConfigResult = { ok: true; config: AdminConfig } | { ok: false; problems: string[] };

export function parseAdminConfig(env: Record<string, unknown>): AdminConfigResult {
  const problems: string[] = [];
  const appEnvRaw = env['APP_ENV'];
  if (appEnvRaw !== 'local' && appEnvRaw !== 'staging' && appEnvRaw !== 'production' && appEnvRaw !== 'test') {
    return { ok: false, problems: ['APP_ENV must be local, staging or production'] };
  }
  const appEnv: AppEnv = appEnvRaw;
  const local = appEnv === 'local' || appEnv === 'test';

  const adminOrigin = origin(env, 'ADMIN_ORIGIN', appEnv, problems);
  const publicOrigin = origin(env, 'PUBLIC_ORIGIN', appEnv, problems);
  const tz = str(env, 'CITY_TIME_ZONE', problems);
  if (tz !== '' && tz !== PLACEHOLDER && !isValidTimeZone(tz)) problems.push('CITY_TIME_ZONE is not a valid IANA time zone');
  const boundsRaw = str(env, 'CITY_BOUNDS_JSON', problems);
  const bounds = boundsRaw && boundsRaw !== PLACEHOLDER ? parseBounds(boundsRaw) : null;
  if (boundsRaw !== '' && boundsRaw !== PLACEHOLDER && !bounds) problems.push('CITY_BOUNDS_JSON must be [west,south,east,north] within valid ranges');

  const flagValues: Record<string, boolean> = {};
  for (const key of ['ENABLE_CONTRIBUTIONS', 'ENABLE_SUGGESTIONS', 'ENABLE_CORRECTIONS', 'ENABLE_COMMUNITY_LOCATIONS']) {
    const f = parseBooleanFlag(env[key]);
    if (f === null) problems.push(`${key} must be the literal string "true" or "false"`);
    flagValues[key] = f ?? false;
  }

  const demoRaw = env['DEMO_MODE'];
  const demo = demoRaw === undefined || demoRaw === '' ? false : parseBooleanFlag(demoRaw);
  if (demo === null) problems.push('DEMO_MODE must be the literal string "true" or "false"');
  if (demo === true && appEnv === 'production') problems.push('DEMO_MODE cannot be switched on in production');

  const issuer = optional(env, 'ACCESS_ISSUER') ?? '';
  const audience = optional(env, 'ACCESS_AUD') ?? '';
  const testJwks = optional(env, 'ACCESS_TEST_JWKS');
  const testPrivate = optional(env, 'ACCESS_TEST_PRIVATE_JWK');
  if (!local && (testJwks !== null || testPrivate !== null)) problems.push('test-only sign-in settings are present but only local and test environments may use them');
  if (!local) {
    if (issuer === '' || !/^https:\/\/[a-z0-9.-]+$/i.test(issuer)) problems.push('ACCESS_ISSUER must be https://<team>.cloudflareaccess.com');
    if (audience === '') problems.push('ACCESS_AUD is required');
  } else if (testJwks === null && (issuer === '' || audience === '')) {
    problems.push('Cloudflare Access (or the local test sign-in) is not configured');
  }

  if (problems.length > 0 || !bounds) return { ok: false, problems: problems.length > 0 ? problems : ['configuration is invalid'] };
  return {
    ok: true,
    config: {
      appEnv,
      adminOrigin,
      publicOrigin,
      city: { timeZone: tz, bounds },
      flags: {
        contributions: flagValues['ENABLE_CONTRIBUTIONS'] as boolean,
        suggestions: flagValues['ENABLE_SUGGESTIONS'] as boolean,
        corrections: flagValues['ENABLE_CORRECTIONS'] as boolean,
        communityLocations: flagValues['ENABLE_COMMUNITY_LOCATIONS'] as boolean,
      },
      access: { issuer: issuer === '' ? 'https://test-access.invalid' : issuer, audience: audience === '' ? 'test-audience' : audience },
      testAccess: local && testJwks !== null ? { jwks: testJwks, privateJwk: testPrivate } : null,
      demo: demo === true,
    },
  };
}
